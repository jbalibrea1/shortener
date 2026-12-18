# AGENTS.md

## Project Overview

**Shortener** is a URL shortener with click analytics. Anyone can shorten a URL. Registered users manage their links from a dashboard (list, QR, delete) and see per-link stats (clicks per day, countries, browsers, referrers). Core flow: paste a URL → get `https://<domain>/<code>` → each visit is a 302 redirect served from the Redis cache, and the click is recorded asynchronously by the worker.

## Tech Stack

- **Runtime / package manager**: Bun (`bun install`, `bun run`, `bun test`)
- **Frontend**: Vite, React 19, TanStack Router (file-based), TanStack Query, Tailwind CSS v4, shadcn/ui (Radix)
- **Backend**: Elysia on Bun, with end-to-end types to the client via Eden Treaty
- **Database**: PostgreSQL, Drizzle ORM (`drizzle-orm/bun-sql`, `casing: 'snake_case'`)
- **Cache / queue**: Redis (Bun's built-in `RedisClient`): redirect cache, `clicks` and `metadata` streams, rate limit
- **Auth**: Better Auth (httpOnly cookie sessions, email + password, `admin` plugin)
- **Validation**: TypeBox only (`t` from `elysia`, `Value` from `@sinclair/typebox/value`). Do not use Zod.
- **Lint / format**: Vite+ (`vp fmt` = Oxfmt, `vp lint` = Oxlint); config in the `fmt`/`lint` blocks of `vite.config.ts`

## Architecture

A single app on a single domain:

- `src/app.ts` builds the Elysia app without `listen`, so it can be tested with `app.handle(new Request(...))`.
- `src/server.ts` starts it, handles graceful shutdown and exports `type App` for Eden.
- In production Elysia serves `dist/` (the Vite build) with an SPA fallback (`src/api/infra/spa.ts`), plus `/api/*`, `/health` and `/:code` (the redirect).
- In dev, Vite (`:5173`) proxies `/api`, `/health` and paths shaped like a short code to Elysia (`:3000`). The list of reserved paths that can never be codes lives in `src/lib/reserved-paths.ts`.
- `src/worker.ts` is a separate process (same image) that consumes the click stream, scrapes link metadata, runs click retention and trims consumed entries from the `clicks` and `metadata` streams every minute (`src/lib/stream-trim.ts`: `XACK` does not delete, and production Redis has `maxmemory`). Never trim below a group's oldest pending entry.
- Link metadata: link creation XADDs `{ link_id, url, attempt }` to the `metadata` stream (fire-and-forget, never fails creation). The worker reads it with consumer group `workers` (up to 4 jobs in parallel, own Redis clients), acks only after the DB update commits, retries transient failures (timeouts, network, 408/429/5xx) through the `metadata:delayed` ZSET with backoff 15 s → 1 min → 4 min → 16 min, and moves jobs to `metadata:dead` after 5 attempts. Permanent outcomes (other 4xx, non-HTML, SSRF guard, deleted link) are acked without retry. Updates only set fields that were found (never null out a title). Pure logic and tests: `src/domains/links/metadata-job.ts`; Redis commands: `metadata-queue.api.ts`.

## Project Structure

```text
src/
├── app.ts / server.ts / worker.ts / main.tsx
├── api/              # Route wiring only (no business logic or schemas here)
│   ├── public/       # Unauthenticated endpoints (+ GET /:code)
│   ├── protected/    # Authenticated endpoints (+ admin/)
│   └── infra/        # Cross-cutting infra (auth, health, spa, error-handler, rate-limit,
│                     #   request-log, security-headers, origin-check)
├── routes/           # Frontend routes (TanStack Router; routeTree.gen.ts is generated)
├── components/
│   ├── ui/           # Base UI components (shadcn, generated)
│   └── shared/       # Reusable app components
├── db/
│   ├── schema.ts     # Database schema (snake_case)
│   └── drizzle/      # Generated migrations
├── domains/          # Business logic grouped by domain: auth, links, redirect, analytics
├── hooks/            # Shared React hooks
├── lib/              # env, redis, logger, api-client (Eden), query-client, utils
└── styles/

tests/
├── setup/test-env.ts # Preloaded by bunfig.toml: forces test env, unit tests never reach a real DB
├── unit/             # Unit + route tests via app.handle (no Postgres/Redis)
└── integration/      # Against real Postgres/Redis (opt-in, writes test data)

Dockerfile            # Multi-stage: runner (app + worker) and slim migrate (drizzle-kit only) targets
docker-compose.yml    # Production (VPS, Traefik, GHCR images): app, worker, postgres, redis, pg-backup, migrate (profile)
docker-compose.build.yml # Override to build those images locally instead of pulling them
docker-compose.dev.yml # Dev dependencies only (Postgres + Redis)
.github/workflows/    # ci.yml (quality gate), deploy.yml (CI green on main -> GHCR -> VPS, auto-backup & migrate)
```

### Domain File Conventions

Each directory in `src/domains/` owns all code for that domain (business logic, schemas, UI components and API handlers):

| Suffix         | Meaning                            | Example               |
| -------------- | ---------------------------------- | --------------------- |
| `*.shared.ts`  | Imported by both server and client | `url-rules.shared.ts` |
| `*.schema.ts`  | Validation schemas & types         | `links.schema.ts`     |
| `*.api.ts`     | Server-only API logic              | `links.api.ts`        |
| `*.tsx`        | React components (client-only)     | `links-table.tsx`     |
| `*.ts` (plain) | Domain-internal logic              | `link-code.ts`        |

`src/api/` contains **only route wiring**: endpoint files that import from `src/domains/`. Keep business logic and schemas out of route files.

The client never imports server code. It only uses `import type { App } from '@/server'` for Eden, and `*.shared.ts` / `*.schema.ts` files that do not import server modules.

## Commands

Bun may not be on your `PATH`. If it isn't: `export PATH="$HOME/.bun/bin:$PATH"`.

```bash
# Infra (Postgres + Redis). If 5432 is taken: POSTGRES_PORT=5434 docker compose -f docker-compose.dev.yml up -d
docker compose -f docker-compose.dev.yml up -d

# Development (Elysia :3000 + Vite :5173 + worker, all in parallel and in watch mode)
bun run dev
bun run worker                 # worker alone, no watch (prod-like; don't run it next to `dev`)

# Quality (run after every coding task)
bun run lint && bun run format
bun run typecheck
bun run check:push-gates       # Everything the pre-push hook runs (also: bun run hooks:install, once per clone)
bun run check:use-effect --update  # Accept a justified new useEffect in the baseline

# Build / production
bun run build                  # vite build -> dist/
NODE_ENV=production bun run start

# Database
bun run db:generate --name=descriptive-name          # Generate migration from schema changes
bun run db:generate --name=my-migration --custom     # Empty migration for manual SQL
bun run db:migrate                                    # Apply migrations (USER ONLY)
bun run db:seed [--reset-clicks] [--force]            # Demo data in the LOCAL dev DB (USER ONLY)

# Admin bootstrap (USER ONLY: writes to the database in DATABASE_URL)
bun run admin:promote <email>                         # Give an existing user the admin role

# Metadata backfill (USER ONLY: reads DATABASE_URL, enqueues jobs in REDIS_URL)
bun run metadata:backfill [--limit=N] [--dry-run]     # Re-scrape links with title IS NULL

# Testing
bun run test:unit
bun test tests/unit/env.test.ts                       # A single file
# Integration (writes test users/links: dev or disposable DB only, migrations applied)
INTEGRATION_DATABASE_URL=postgres://... INTEGRATION_REDIS_URL=redis://... bun run test:integration

# Production (see README.md "Deploy to the VPS"): deploy.yml backs up Postgres, applies pending
# migrations, pulls/recreates shortener-app/worker, tags :deployed, rolls back if unhealthy, and
# runs a smoke test against /health. Manual migrate (if needed):
SHORTENER_MIGRATE_IMAGE=ghcr.io/jbalibrea1/shortener-migrate:<sha> docker compose --profile migrate run --rm migrate   # USER ONLY
# Local prod-like stack built from the checkout:
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

`ADMIN_EMAILS` only promotes users whose email is **verified**, and email verification is not implemented yet (sign-up creates unverified users, change-email is disabled), so today it has no effect: the first admin is created with `bun run admin:promote <email>`. Once it applies, an admin listed there who is demoted gets the role back at their next sign-in; remove them from the list first.

`bun run db:seed` (`scripts/seed-dev.ts`) writes users, links and clicks to the database in `DATABASE_URL`: agents never run it unless the user approves, except against a throwaway database they started themselves. It refuses `NODE_ENV=production` and non-local hosts without `--force`; seed clicks go through `persistClicks` with stream ids `seed:<code>:<n>`. Credentials and details are in README.md ("Demo data").

Environment: copy `.env.example` to `.env` (Bun loads it automatically). `src/lib/env.ts` validates the environment at startup and exits if anything is missing. To try something out without a `.env`, pass the variables inline on the command line.

## Critical Rules & Best Practices

### NEVER Touch `.env` Files

Never create, modify or delete `.env` or its variants with secrets. `.env.example` is the template and can be edited. If a variable is missing, tell the user what to add.

### NEVER Run Destructive Commands Without Explicit Approval

Before running any of the following, explain what will be lost or changed, ask for explicit confirmation, and wait for user approval:

- `git checkout -- .` / `git restore .` (discards uncommitted work)
- `git reset --hard` (discards commits and changes)
- `git clean -fd` (deletes untracked files)
- `git stash` (can hide WIP and cause lost changes)
- Global autofixers across the entire codebase (e.g. `bun run format` on the whole repo)

### NEVER Run Migrations or Write to a Database Autonomously

You may generate migration files (`bun run db:generate`), but **never apply them** (`db:migrate`, `drizzle-kit push`). Migrations are always executed manually by the user. The same goes for seeds, scripts that write to the database, and `INSERT/UPDATE/DELETE/DROP/ALTER`, including on the local database. Read-only queries are allowed.

- For custom SQL migrations (triggers, functions, data transforms), always use `bun run db:generate --name=my-migration --custom`. Never create migration files manually.

### Don't Touch Unrelated Files

Never modify files unrelated to the current task. Leave pre-existing lint or type errors in other files untouched.

### Dependencies: Runtime vs Build

`dependencies` holds only what the server, the worker and `scripts/` import at runtime (the production image installs `--production`). Anything used only by the Vite build (React, TanStack Router/Query, Radix, icons, charts, fonts, Eden...) goes to `devDependencies`: `bun add -d <pkg>` (and move it there if `bunx shadcn add` put it in `dependencies`). CI fails if the runner image grows past its size budget (`.github/workflows/ci.yml`).

### shadcn Components

`bunx shadcn add <component>` installs the `cn` package and imports it from `"cn"`. After every `add`, point the imports at `@/lib/utils` and run `bun remove cn`. Likewise, do not add `next-themes`: the theme is handled by `@/hooks/use-theme`.

### Imports & Re-exports

Never re-export types or values "for backward compatibility". When moving code, update all imports to point directly to the new source.

```typescript
// DON'T: Re-export from another file
export { LinkSchema, type Link } from './links.schema'; // WRONG!

// DO: Import directly from the source
import { LinkSchema, type Link } from '@/domains/links/links.schema';
```

#### Avoid Barrel File Imports

Import directly from source files instead of barrel files (`index.js` re-exports) to avoid loading entire libraries. Affected: `lodash`, `date-fns`, `@radix-ui/*`.

**Exception**: `lucide-react`. Use barrel imports (`from 'lucide-react'`): direct imports lack TypeScript declarations and cause `TS7016` errors.

### Type Safety

```typescript
// DON'T: Mix validation libraries
import { z } from 'zod'; // WRONG! This project uses TypeBox

// DO: Use the project's single validation library
import { t } from 'elysia';

// NEVER: Use `as any` or unsafe `as Type` assertions to bypass type checking
const response = await (api as any).links.get(); // FORBIDDEN!
return response.data as SomeType; // FORBIDDEN!

// DO: Define explicit interfaces and transform data cleanly
interface LinkItem {
  code: string;
  url: string;
}

async function fetchLinks(): Promise<LinkItem[]> {
  const response = await api.api.links.get();
  if (response.error) throw response.error;

  return response.data.items.map((item) => ({ code: item.code, url: item.url }));
}
```

**API types flow automatically** from routes registered in `src/app.ts` through `type App` and Eden. Never claim they "need regeneration". If types are wrong, check the route registration.

### Database Transactions

```typescript
// DON'T: Use root `db` inside a transaction
await db.transaction(async (tx) => {
  await db.insert(clicks).values(...); // WRONG! Runs outside the transaction
});

// DO: Pass and use `tx` everywhere inside the transaction
await db.transaction(async (tx) => {
  await tx.insert(clicks).values(...);
  await incrementLinkCounters(tx, ...);
});
```

### Counters: Atomic Increments or `FOR UPDATE`

Counters (`links.total_clicks`, `link_daily_*`) are updated with atomic increments (`set({ totalClicks: sql\`${links.totalClicks} + ${n}\` })`or`ON CONFLICT DO UPDATE SET clicks = clicks + excluded.clicks`), never read-then-write.

If a `SELECT` of a mutable row is truly followed by an `UPDATE`/`DELETE` based on what was read, lock it with `.for('update')` inside a transaction:

```typescript
const [record] = await tx.select().from(user).where(eq(user.id, id)).for('update');
await tx
  .update(user)
  .set({ role: nextRole(record) })
  .where(eq(user.id, id));
```

### Redirect Hot Path

`GET /:code` must not query Postgres when the code is in the Redis cache, and must never wait on external work (geo-IP, metadata, writing the click). It responds with a 302 and publishes the click to the `clicks` stream without awaiting it. Deleting or modifying a link invalidates `link:{code}` in Redis. Cache fills after a Postgres read use `SET ... NX` (a stale read must never overwrite newer state); invalidation after a committed delete uses a plain `SET` of `__none__`, so it always wins. Redis calls on the request path have a ~100 ms timeout and fail open.

### Client IP, Proxies and Request Security

- The client IP comes **only** from `getClientIp()` in `src/lib/client-ip.ts`. Never read `X-Forwarded-For`, the `CLIENT_IP_HEADER` header (e.g. `cf-connecting-ip`) or `server.requestIP` anywhere else. Forwarded headers count only when the socket peer is in `TRUSTED_PROXIES` (IPs/CIDRs): then a valid single IP in `CLIENT_IP_HEADER` wins, else the right-most untrusted `X-Forwarded-For` hop. Inbound `X-Request-Id` is accepted only from `TRUSTED_PROXIES`, and not at all when `CLIENT_IP_HEADER` is set (then `cf-ray` is used, see `inboundRequestIdHeader()`). Production: client -> Cloudflare -> Traefik -> app, `TRUSTED_PROXIES` = the `web` subnet, `CLIENT_IP_HEADER=cf-connecting-ip`, and a Traefik `ipAllowList` of Cloudflare's ranges on the app router (`docker-compose.yml`) so the header cannot be forged.
- Global hooks in `src/app.ts`: `requestLog` (request id + one access log line; use `requestLogger(request)` for request-scoped logs), `securityHeaders` (CSP and friends on every response; redirects strip the document-only ones), `originCheck` (state-changing `/api/*` routes outside `/api/auth` reject a foreign `Origin`/`Referer` with `403 BAD_ORIGIN`; cookie-bearing requests without either are rejected too) and `errorHandler` (every error is `{ error, code }`).
- CSP is `script-src 'self'`: never add inline `<script>` to `index.html` or inline event handlers; load scripts from `public/` instead. `style-src` keeps `'unsafe-inline'` only because Recharts/shadcn chart, Sonner and Radix set inline styles.
- Rate limits: the `rateLimit: { name, windowSec, ip?, user? }` macro from `src/api/infra/rate-limit.ts` (one Redis round trip, fails open). Authenticated callers are counted per user, anonymous ones per IP. Apply it to new mutation or expensive routes, and add `429: ErrorBody` to the route's `response`. Anonymous IPv6 callers are keyed by /64. The redirect does not use the macro: it calls `hitRateLimit` only for code-shaped paths, concurrently with the cache read.
- URL rules: `src/domains/links/url-rules.shared.ts` holds the dependency-free constants/types (client-safe); the checks that need `ipaddr.js` live in the server-only `url-safety.ts`.
- Link metadata scraping (`metadata.ts`) validates every hop and connects to the validated IP (Host header + `tls.serverName` for https), so DNS rebinding cannot reach internal hosts. Keep that pinning if you touch the fetch.

### Parallel Async Operations

When async operations have no interdependencies, run them concurrently with `Promise.all()`:

```typescript
const [stats, topCountries, topReferrers] = await Promise.all([
  getDailyStats(linkId, days),
  getTopDim(linkId, 'country', days),
  getTopDim(linkId, 'referrer', days),
]);
```

### UI Styling

- Base components always come from `@/components/ui` (shadcn); do not restyle primitives ad hoc. App components go in `components/shared` or in their domain.
- Spacing and sizes use only Tailwind's scale and the theme tokens (`bg-background`, `text-muted-foreground`, etc.); no hardcoded colors. Everything must work in light and dark mode.
- Async action buttons are disabled and show a spinner while the mutation is pending (`isPending` from TanStack Query); destructive actions ask for confirmation with `AlertDialog`.

## API Development

**Route Pattern**:

```typescript
// src/api/protected/links/delete-link.ts
import { Elysia, t } from 'elysia';
import { deleteUserLink } from '@/domains/links/links.api';
import { authPlugin } from '@/api/infra/auth';

export const deleteLinkRoute = new Elysia().use(authPlugin).delete(
  '/links/:code',
  async ({ user, params, status }) => {
    const deleted = await deleteUserLink(user.id, params.code);
    if (!deleted) return status(404, { error: 'Link not found' });
    return { success: true };
  },
  {
    auth: true,
    params: t.Object({ code: t.String({ pattern: '^[A-Za-z0-9_-]{4,16}$' }) }),
    response: {
      200: t.Object({ success: t.Boolean() }),
      404: t.Object({ error: t.String() }),
    },
  },
);
```

**Register Route**:

```typescript
// In src/api/protected/links/index.ts
import { Elysia } from 'elysia';
import { deleteLinkRoute } from './delete-link';

export const linksProtectedRoutes = new Elysia().use(deleteLinkRoute);
```

Then add it in `src/api/protected/index.ts`, which `src/app.ts` mounts under `/api`.

## Database Workflow

1. Modify `src/db/schema.ts`
2. Run `bun run db:generate --name=descriptive-name`
3. Review generated SQL in `src/db/drizzle/`
4. **User runs** `bun run db:migrate` locally to verify
5. Commit schema + migration files

## Git

- Never mention "claude" in branch names or commit messages.
- Always quote paths containing brackets or `$` in shell commands: `"src/routes/dashboard/links/\$code.tsx"`.
- Worktrees do not share `node_modules`: run `bun install` in each one.
