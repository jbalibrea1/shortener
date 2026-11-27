# Shortener

URL shortener with click analytics. Anyone can shorten a URL; registered users manage their links
from a dashboard (list, QR code, delete) and see per-link stats: clicks per day, countries,
browsers and referrers. Admins can moderate links and users.

Each visit to `https://<domain>/<code>` is a 302 served from the Redis cache; the click is
published to a Redis stream and recorded asynchronously by a separate worker, so redirects never
wait on Postgres, geo-IP or analytics.

## Stack

- **Runtime**: [Bun](https://bun.sh) (also package manager and test runner)
- **Backend**: Elysia, end-to-end typed to the client with Eden Treaty
- **Frontend**: Vite, React 19, TanStack Router + Query, Tailwind CSS v4, shadcn/ui
- **Data**: PostgreSQL + Drizzle ORM, Redis (cache, click stream, rate limits)
- **Auth**: Better Auth (httpOnly cookie sessions, email + password, admin plugin)

One app on one domain: in production Elysia serves the built SPA (`dist/`), `/api/*`, `/health`
and the `/:code` redirect. `src/worker.ts` (same image) consumes clicks, scrapes link previews and
applies click retention (90 days).

## Quick start (development)

Requirements: Bun 1.4+, Docker.

```bash
bun install
cp .env.example .env                       # then set BETTER_AUTH_SECRET
docker compose -f docker-compose.dev.yml up -d   # Postgres + Redis on 127.0.0.1
# If 5432 is taken: POSTGRES_PORT=5434 docker compose -f docker-compose.dev.yml up -d
#                   (and update DATABASE_URL in .env)
bun run db:migrate                         # create the schema (see "Migrations")
bun run dev                                # Elysia :3000 + Vite :5173
bun run worker                             # click / metadata worker, in another terminal
```

Open http://localhost:5173. Vite proxies `/api`, `/health` and short-code paths to Elysia.

Quality checks:

```bash
bun run lint && bun run format
bun run typecheck
bun run test:unit                          # no database needed (see tests/setup/test-env.ts)
INTEGRATION_DATABASE_URL=postgres://... INTEGRATION_REDIS_URL=redis://... \
  bun run test:integration                 # writes test data: dev/disposable DB only
bun run build                              # vite build -> dist/
```

## Environment variables

Validated at startup by `src/lib/env.ts`; the process exits listing the invalid keys (never
their values). Bun loads `.env` automatically.

| Variable             | Required | Default       | Description                                                                                                    |
| -------------------- | -------- | ------------- | -------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`           | no       | `development` | `development`, `production` or `test`. Production enables secure cookies, HSTS, JSON logs and SPA serving.     |
| `PORT`               | no       | `3000`        | HTTP port of the server.                                                                                       |
| `DATABASE_URL`       | yes      |               | `postgres://` URL. In Docker production it is built from `POSTGRES_*`.                                         |
| `REDIS_URL`          | yes      |               | `redis://` or `rediss://` URL.                                                                                 |
| `BETTER_AUTH_SECRET` | yes      |               | At least 32 characters (`openssl rand -base64 32`).                                                            |
| `BETTER_AUTH_URL`    | yes      |               | Public base URL of the app (auth callbacks).                                                                   |
| `PUBLIC_BASE_URL`    | yes      |               | Public origin used to build short URLs; also the only origin allowed to send mutations.                        |
| `TRUSTED_PROXIES`    | no       | empty         | Comma-separated IPs/CIDRs of reverse proxies. Only their `X-Forwarded-For` / `X-Request-Id` are believed.      |
| `ADMIN_EMAILS`       | no       | empty         | Emails promoted to admin on sign-in once verified. Inert until email verification exists: use `admin:promote`. |

Production compose only (interpolated by `docker-compose.yml`): `POSTGRES_USER` (`shortener`),
`POSTGRES_PASSWORD` (required, URL-safe), `POSTGRES_DB` (`shortener`), `APP_BIND` (`127.0.0.1`),
`APP_PORT` (`3000`), `BACKUP_DIR` (`./backups`), `BACKUP_SCHEDULE` (`@daily`), `SHORTENER_IMAGE`.

### Client IP behind a proxy

Rate limits, analytics and logs use the client IP from `src/lib/client-ip.ts`. Without
`TRUSTED_PROXIES` that is the socket peer, so **behind a reverse proxy every visitor would look
like the proxy** (and share one rate-limit bucket). Set it to the address(es) the proxy connects
from:

- Traefik on a Docker network: that network's subnet (`docker network inspect web`).
- A proxy on the host (Nginx Proxy Manager, Caddy...) reaching the published `127.0.0.1:3000`:
  the Docker bridge gateway the connection arrives from (e.g. `172.17.0.1`, or the compose
  network's gateway).

Then the right-most untrusted address in `X-Forwarded-For` is used; anything a client writes to
the left of it is ignored.

## Migrations

Migrations live in `src/db/drizzle/` and are generated from `src/db/schema.ts`:

```bash
bun run db:generate --name=descriptive-name   # after editing the schema
bun run db:migrate                            # apply (operator-run, never automatic)
```

They are never applied automatically, not even on container start: an operator runs them
deliberately (and takes a backup first in production).

## Admin bootstrap

Sign up normally, then, against the target database:

```bash
bun run admin:promote you@example.com
# production:
docker compose exec app bun run admin:promote you@example.com
```

## Production deploy (Docker Compose)

`docker-compose.yml` runs `app`, `worker`, `postgres` (17, named volume, internal network, **no
published ports**), `redis` (AOF, internal) and `pg-backup`. All services have healthchecks and
start in dependency order. The app publishes `127.0.0.1:3000` by default, for a reverse proxy on
the same host; a commented example in the compose file shows Traefik labels instead.

```bash
cp .env.example .env        # production values: NODE_ENV is forced to production by compose
#   POSTGRES_PASSWORD=$(openssl rand -hex 24)
#   BETTER_AUTH_SECRET=$(openssl rand -base64 32)
#   BETTER_AUTH_URL / PUBLIC_BASE_URL = https://your.domain
#   TRUSTED_PROXIES = your proxy's address(es)
mkdir -p backups && sudo chown -R 999:999 backups

docker compose build
docker compose up -d postgres redis
docker compose --profile migrate run --rm migrate   # apply migrations (operator step)
docker compose up -d
docker compose ps                                   # everything (healthy)
```

Updating: `git pull && docker compose build`, take a backup, run the `migrate` service if there
are new migrations, then `docker compose up -d`.

The worker has no HTTP port: its healthcheck reads a heartbeat file that the click loop touches
every ~10 s.

### Security defaults

- CSP `script-src 'self'` (no inline scripts), `frame-ancestors 'none'`, HSTS (production),
  `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, COOP. `style-src` allows
  `'unsafe-inline'` because the charts and toasts set inline styles. See
  `src/api/infra/security-headers.ts`.
- State-changing API routes reject foreign `Origin`/`Referer` (`403 BAD_ORIGIN`); cookies are
  `HttpOnly`, `SameSite=Lax`, `Secure` in production.
- Rate limits (Redis, fail open): link creation 20/min per IP or 60/min per user, redirects
  600/min per IP, admin API 120/min per admin, plus Better Auth's own limits on sign-in/up.
- Link preview scraping blocks private/loopback/metadata addresses on every redirect hop and
  connects to the exact IP it validated (no DNS rebinding).

## Backups and restore

`pg-backup` ([postgres-backup-local](https://github.com/prodrigestivill/docker-postgres-backup-local))
runs `pg_dump` on `BACKUP_SCHEDULE` (daily by default) into `BACKUP_DIR` as compressed plain SQL
and keeps 7 daily and 4 weekly dumps:

```text
backups/
├── last/     shortener-YYYYMMDD-HHMMSS.sql.gz   (last 24 h)
├── daily/    shortener-YYYYMMDD.sql.gz          (7 days)
└── weekly/   shortener-YYYYWW.sql.gz            (4 weeks)
```

Take a backup now (e.g. before a migration):

```bash
docker compose exec pg-backup /backup.sh
```

Copy `backups/` off the server regularly (rsync, restic...): a dump on the same disk does not
survive losing the disk.

### Restore

Check a dump in a scratch database first, then restore into the real one:

```bash
DUMP=backups/daily/shortener-20260101.sql.gz

# 1. Verify into a scratch database
docker compose exec postgres createdb -U shortener restore_check
gunzip -c "$DUMP" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U shortener -d restore_check
docker compose exec postgres psql -U shortener -d restore_check -c 'select count(*) from links'
docker compose exec postgres dropdb -U shortener restore_check

# 2. Replace the live database (destructive: stops the app first)
docker compose stop app worker
docker compose exec postgres dropdb -U shortener shortener
docker compose exec postgres createdb -U shortener shortener
gunzip -c "$DUMP" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U shortener -d shortener
docker compose start app worker
```

Redis only holds caches, rate-limit counters and clicks not yet processed; it does not need a
backup (its AOF volume survives restarts).
