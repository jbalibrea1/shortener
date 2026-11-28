# Shortener

[![CI](https://github.com/jbalibrea1/shortener/actions/workflows/ci.yml/badge.svg)](https://github.com/jbalibrea1/shortener/actions/workflows/ci.yml)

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
- **Data**: PostgreSQL + Drizzle ORM, Redis (cache, click and metadata streams, rate limits)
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
bun run dev                                # Elysia :3000 + Vite :5173 + worker (watch mode)
```

Open http://localhost:5173. Vite proxies `/api`, `/health` and short-code paths to Elysia.
`bun run dev` also starts the worker (clicks, link previews, retention); `bun run worker` runs it
alone without watch mode, as in production (don't run both at once).

### Link previews

Creating a link enqueues a job in the `metadata` Redis stream; the worker fetches the page and
fills `title`, `description` and `image`, usually within 1-2 s. Transient failures (timeouts,
network errors, 408/429/5xx) are retried after ~15 s, 1 min, 4 min and 16 min; after 5 attempts
the job lands in the `metadata:dead` stream (`XRANGE metadata:dead - +` shows the error). Other
4xx, non-HTML pages and private targets are not retried.

```bash
bun run metadata:backfill --dry-run        # how many links have no title
bun run metadata:backfill --limit=200      # enqueue them (reads the DB, writes to Redis)
```

### Demo data (optional)

```bash
bun run db:seed                  # after db:migrate, on a local database
bun run db:seed --reset-clicks   # regenerate the clicks of the seeded links
```

Fills a fresh dev database so the dashboard and admin are not empty: 3 users, 17 links (12 for
the demo user, 3 for the admin, 2 anonymous, with titles and creation dates over the last 90 days)
and about 2,400 clicks spread over those 90 days (weekday/weekend pattern, a few spikes, countries,
browsers, devices and referrers). Clicks go through the worker's own ingestion code, so `clicks`,
the daily rollups and the link counters are consistent. Afterwards it drops the cached redirects
(`link:{code}`) of the seeded codes if Redis is reachable.

| Email              | Password        | Role  | Notes                   |
| ------------------ | --------------- | ----- | ----------------------- |
| `admin@test.local` | `AdminPass123!` | admin | 3 links                 |
| `user@test.local`  | `Password123!`  | user  | 12 links, most clicks   |
| `empty@test.local` | `Password123!`  | user  | no links (empty states) |

Passwords can be changed with `SEED_PASSWORD` / `SEED_ADMIN_PASSWORD`; they only apply to
accounts the run creates. All three are created with a verified email.

Safety and re-runs:

- Refuses to run with `NODE_ENV=production`, and against any `DATABASE_URL` host other than
  `localhost`, `127.0.0.1`, `::1`, `postgres` or `db` unless `--force` is passed. It prints the
  target (`user@host:port/db`, never the password) before writing.
- Idempotent: existing emails and link codes (`demo001`...`demo012`, `demo101`...`demo103`,
  `demo201`, `demo202`) are skipped, and clicks are only generated for seeded links that have
  none. `--reset-clicks` deletes the clicks and rollups of the seeded links only, then generates
  them again. A seed code already used by another user's link is reported and left alone.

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
`APP_PORT` (`3000`), `BACKUP_DIR` (`./backups`), `BACKUP_SCHEDULE` (`@daily`),
`BACKUP_MAX_AGE_MINUTES` (`1560`, see "Backups"), `EGRESS_SUBNET` / `EGRESS_GATEWAY`
(`172.31.250.0/24` / `172.31.250.1`, see below), `SHORTENER_IMAGE`, `SHORTENER_MIGRATE_IMAGE`.

### Client IP behind a proxy

Rate limits, analytics and logs use the client IP from `src/lib/client-ip.ts`. Without
`TRUSTED_PROXIES` that is the socket peer, so **behind a reverse proxy every visitor would look
like the proxy** (and share one rate-limit bucket). Set it to the address(es) the proxy connects
from:

- **A proxy on the host** (Nginx Proxy Manager, Caddy...) reaching the published
  `127.0.0.1:3000`: `TRUSTED_PROXIES=172.31.250.1`. The app publishes its port through the
  `egress` network, whose subnet is pinned in `docker-compose.yml` (`EGRESS_SUBNET`, default
  `172.31.250.0/24`), and those connections reach the container from that network's gateway
  (`EGRESS_GATEWAY`, default `172.31.250.1`), not from `172.17.0.1`. If you override the subnet,
  use your gateway here.
- **Traefik in Docker** on a shared external network (e.g. `web`, see the commented block in
  `docker-compose.yml`): Traefik's own address on that network. Pin it in Traefik's compose
  (`networks: { web: { ipv4_address: 172.30.0.2 } }`, with an `ipam` subnet on `web`) and use that
  IP, or trust the whole `web` subnet (`docker network inspect web`) if only proxies live on it.

Then the right-most untrusted address in `X-Forwarded-For` is used; anything a client writes to
the left of it is ignored. In production the app logs one warning per process (`X-Forwarded-For
ignored: the peer is not in TRUSTED_PROXIES`, with the peer address) the first time a request
carries `X-Forwarded-For` from an untrusted peer: if that peer is your proxy, add it.

The `egress` subnet only takes effect when the network is created: on an existing deployment,
`docker compose down` (without `-v`) and `up -d` once to recreate it.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request (a newer push cancels the running
checks for the same ref). It needs no secrets and only reads the repository:

- **check**: `bun install --frozen-lockfile`, `bunx biome ci .`, `bun run typecheck`,
  `bun run test:unit`, `bun run build`.
- **integration**: throwaway Postgres 17 + Redis 7 service containers, `bun run db:migrate`
  against them, then `bun run test:integration`.
- **docker**: builds the `runner` and `migrate` targets (not pushed, GitHub Actions layer cache)
  and fails if the runner image exceeds its size budget (`RUNNER_IMAGE_BUDGET_MB`).

Runtime packages live in `dependencies` and the production image installs only those; frontend
packages are `devDependencies` because Vite bundles them into `dist/`.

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
mkdir -p backups && sudo chown -R 70:70 backups   # pg-backup runs as uid/gid 70

docker compose build
docker compose up -d postgres redis
docker compose --profile migrate run --rm --build migrate   # apply migrations (operator step)
docker compose up -d
docker compose ps                                           # everything (healthy)
```

Updating:

```bash
git pull
docker compose build                                        # app + worker
docker compose exec pg-backup /backup.sh                    # backup before migrating
docker compose --profile migrate run --rm --build migrate   # if there are new migrations
docker compose up -d
```

`migrate` lives behind a profile, so `docker compose build` / `up --build` never rebuild it. It
has `pull_policy: build` and the command passes `--build`, so every run rebuilds it from the
current checkout (cached layers make that quick) and never applies an old image's SQL.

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
  600/min per IP (short-code paths only, checked concurrently with the cache read), admin API
  120/min per admin, plus Better Auth's own limits on sign-in/up. Anonymous IPv6 clients are
  counted per /64, IPv4 per address.
- Link preview scraping blocks private/loopback/metadata addresses on every redirect hop and
  connects to the exact IP it validated (no DNS rebinding).

## Backups and restore

`pg-backup` ([postgres-backup-local](https://github.com/prodrigestivill/docker-postgres-backup-local))
runs `pg_dump` on `BACKUP_SCHEDULE` (daily by default) into `BACKUP_DIR` as compressed plain SQL
and keeps 7 daily and 4 weekly dumps. It runs as uid/gid `70` (`postgres` in the pinned Alpine
image), so `BACKUP_DIR` must be owned by `70:70`; dumps land as `70:70`, mode `644`.

```text
backups/
├── last/     shortener-YYYYMMDD-HHMMSS.sql.gz   (last 24 h)
├── daily/    shortener-YYYYMMDD.sql.gz          (7 days)
├── weekly/   shortener-YYYYWW.sql.gz            (4 weeks)
└── monthly/  (created by the image, unused: BACKUP_KEEP_MONTHS=0)
```

Monitoring: a dump is taken when the container starts and then on `BACKUP_SCHEDULE`. Its
healthcheck fails when the scheduler is down **or** the newest file in `backups/last/` is older
than `BACKUP_MAX_AGE_MINUTES` (default 1560 = 26 h, for the daily schedule; raise it if you
schedule less often). So a backup that keeps failing (wrong password, full disk, unwritable
directory) shows up as `unhealthy` in `docker compose ps`. Alert on it, e.g. from host cron:

```bash
docker inspect -f '{{.State.Health.Status}}' shortener-pg-backup-1 | grep -qx healthy \
  || echo "shortener backups are stale" | mail -s "backup alert" you@example.com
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

# 2. Replace the live database (destructive). Stop everything that talks to it, pg-backup
#    included, so no scheduled dump runs against a half-restored database.
docker compose stop app worker pg-backup
docker compose exec postgres dropdb -U shortener shortener
docker compose exec postgres createdb -U shortener shortener
gunzip -c "$DUMP" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U shortener -d shortener

# 3. Drop cached redirects: they describe the old database (links deleted or created since the
#    dump would keep redirecting, or 404ing, for up to 24 h).
docker compose exec redis sh -c "redis-cli --scan --pattern 'link:*' | xargs -r redis-cli del"

docker compose start app worker pg-backup
```

Redis only holds caches, rate-limit counters and clicks not yet processed; it does not need a
backup (its AOF volume survives restarts).
