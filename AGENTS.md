# AGENTS.md

## Project Overview

**Shortener** is a URL shortener with click analytics. Anyone can shorten a URL. Registered users manage their links from a dashboard (list, QR, delete) and see per-link stats (clicks per day, countries, browsers, referrers). Core flow: paste a URL → get `https://<domain>/<code>` → each visit is a 302 redirect served from the Redis cache, and the click is recorded asynchronously by the worker.

> Migration in progress: the new app lives at the repo root (`src/`). `api/` (Express + Mongo) and `front/` (Next.js) are the **legacy** version, kept only until the new one reaches parity. Do not modify them and do not port their patterns.

## Tech Stack

- **Runtime / package manager**: Bun (`bun install`, `bun run`, `bun test`)
- **Frontend**: Vite, React 19, TanStack Router (file-based), TanStack Query, Tailwind CSS v4, shadcn/ui (Radix)
- **Backend**: Elysia on Bun, with end-to-end types to the client via Eden Treaty
- **Database**: PostgreSQL, Drizzle ORM (`drizzle-orm/bun-sql`, `casing: 'snake_case'`)
- **Cache / queue**: Redis (Bun's built-in `RedisClient`): redirect cache, `clicks` stream, rate limit
- **Auth**: Better Auth (httpOnly cookie sessions, email + password, `admin` plugin)
- **Validation**: TypeBox only (`t` from `elysia`, `Value` from `@sinclair/typebox/value`). Do not use Zod.
- **Lint / format**: Biome

## Architecture

A single app on a single domain:

- `src/app.ts` builds the Elysia app without `listen`, so it can be tested with `app.handle(new Request(...))`.
- `src/server.ts` starts it, handles graceful shutdown and exports `type App` for Eden.
- In production Elysia serves `dist/` (the Vite build) with an SPA fallback (`src/api/infra/spa.ts`), plus `/api/*`, `/health` and `/:code` (the redirect).
- In dev, Vite (`:5173`) proxies `/api`, `/health` and paths shaped like a short code to Elysia (`:3000`). The list of reserved paths that can never be codes lives in `src/lib/reserved-paths.ts`.
- `src/worker.ts` is a separate process (same image) that consumes the click stream, scrapes link metadata and runs click retention.

## Project Structure

```text
src/
├── app.ts / server.ts / worker.ts / main.tsx
├── api/              # Route wiring only (no business logic or schemas here)
│   ├── public/       # Unauthenticated endpoints (+ GET /:code)
│   ├── protected/    # Authenticated endpoints (+ admin/)
│   └── infra/        # Cross-cutting infra (auth, health, spa, error-handler, rate-limit)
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

tests/unit/           # Unit tests (bun test)
```

### Domain File Conventions

Each directory in `src/domains/` owns all code for that domain (business logic, schemas, UI components and API handlers):

| Suffix         | Meaning                            | Example              |
| -------------- | ---------------------------------- | -------------------- |
| `*.shared.ts`  | Imported by both server and client | `link-url.shared.ts` |
| `*.schema.ts`  | Validation schemas & types         | `links.schema.ts`    |
| `*.api.ts`     | Server-only API logic              | `links.api.ts`       |
| `*.tsx`        | React components (client-only)     | `links-table.tsx`    |
| `*.ts` (plain) | Domain-internal logic              | `link-code.ts`       |

`src/api/` contains **only route wiring**: endpoint files that import from `src/domains/`. Keep business logic and schemas out of route files.

The client never imports server code. It only uses `import type { App } from '@/server'` for Eden, and `*.shared.ts` / `*.schema.ts` files that do not import server modules.

## Commands

Bun may not be on your `PATH`. If it isn't: `export PATH="$HOME/.bun/bin:$PATH"`.

```bash
# Infra (Postgres + Redis). If 5432 is taken: POSTGRES_PORT=5434 docker compose -f docker-compose.dev.yml up -d
docker compose -f docker-compose.dev.yml up -d

# Development (Elysia :3000 + Vite :5173 in parallel)
bun run dev
bun run worker                 # click stream consumer (separate process)

# Quality (run after every coding task)
bun run lint && bun run format
bun run typecheck

# Build / production
bun run build                  # vite build -> dist/
NODE_ENV=production bun run start

# Database
bun run db:generate --name=descriptive-name          # Generate migration from schema changes
bun run db:generate --name=my-migration --custom     # Empty migration for manual SQL
bun run db:migrate                                    # Apply migrations (USER ONLY)

# Admin bootstrap (USER ONLY: writes to the database in DATABASE_URL)
bun run admin:promote <email>                         # Give an existing user the admin role

# Testing
bun run test:unit
bun test tests/unit/env.test.ts                       # A single file
```

`ADMIN_EMAILS` only promotes users whose email is **verified**, and email verification is not implemented yet (sign-up creates unverified users, change-email is disabled), so today it has no effect: the first admin is created with `bun run admin:promote <email>`. Once it applies, an admin listed there who is demoted gets the role back at their next sign-in; remove them from the list first.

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
- Global autofixers across the entire codebase (e.g. `bunx biome check --write .`)

### NEVER Run Migrations or Write to a Database Autonomously

You may generate migration files (`bun run db:generate`), but **never apply them** (`db:migrate`, `drizzle-kit push`). Migrations are always executed manually by the user. The same goes for seeds, scripts that write to the database, and `INSERT/UPDATE/DELETE/DROP/ALTER`, including on the local database. Read-only queries are allowed.

- For custom SQL migrations (triggers, functions, data transforms), always use `bun run db:generate --name=my-migration --custom`. Never create migration files manually.

### Don't Touch Unrelated Files

Never modify files unrelated to the current task. Leave pre-existing lint or type errors in other files untouched.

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
