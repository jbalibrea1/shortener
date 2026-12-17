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

| Variable               | Required | Default       | Description                                                                                                         |
| ---------------------- | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`             | no       | `development` | `development`, `production` or `test`. Production enables secure cookies, HSTS, JSON logs and SPA serving.          |
| `PORT`                 | no       | `3000`        | HTTP port of the server.                                                                                            |
| `DATABASE_URL`         | yes      |               | `postgres://` URL. In Docker production it is built from `POSTGRES_*`.                                              |
| `REDIS_URL`            | yes      |               | `redis://` or `rediss://` URL.                                                                                      |
| `BETTER_AUTH_SECRET`   | yes      |               | At least 32 characters (`openssl rand -base64 32`).                                                                 |
| `BETTER_AUTH_URL`      | yes      |               | Public base URL of the app (auth callbacks).                                                                        |
| `PUBLIC_BASE_URL`      | yes      |               | Public origin used to build short URLs; also the only origin allowed to send mutations.                             |
| `TRUSTED_PROXIES`      | no       | empty         | Comma-separated IPs/CIDRs of reverse proxies. Only their `X-Forwarded-For` / `X-Request-Id` are believed.           |
| `CLIENT_IP_HEADER`     | no       | empty         | Single-IP header set by the edge (`cf-connecting-ip`), believed only from `TRUSTED_PROXIES` (required).             |
| `ADMIN_EMAILS`         | no       | empty         | Emails promoted to admin on sign-in once verified (applies to Google/GitHub OAuth; password sign-up is unverified). |
| `GOOGLE_CLIENT_ID`     | no       | empty         | Google OAuth client ID (requires `GOOGLE_CLIENT_SECRET`). Callback: `{BETTER_AUTH_URL}/api/auth/callback/google`.   |
| `GOOGLE_CLIENT_SECRET` | no       | empty         | Google OAuth client secret (requires `GOOGLE_CLIENT_ID`).                                                           |
| `GITHUB_CLIENT_ID`     | no       | empty         | GitHub OAuth client ID (requires `GITHUB_CLIENT_SECRET`). Callback: `{BETTER_AUTH_URL}/api/auth/callback/github`.   |
| `GITHUB_CLIENT_SECRET` | no       | empty         | GitHub OAuth client secret (requires `GITHUB_CLIENT_ID`).                                                           |

Production compose only (interpolated by `docker-compose.yml`): `POSTGRES_USER` (`shortener`),
`POSTGRES_PASSWORD` (required, URL-safe), `POSTGRES_DB` (`shortener`), `DOMAIN`
(`sh.jbalibrea.dev`, the Traefik `Host()` rule), `CF_IP_RANGES` (Traefik allowlist, default
Cloudflare's published ranges), `BACKUP_DIR` (`./backups`), `BACKUP_SCHEDULE` (`@daily`),
`BACKUP_MAX_AGE_MINUTES` (`1560`, see "Backups"), `SHORTENER_IMAGE` /
`SHORTENER_MIGRATE_IMAGE` (`ghcr.io/jbalibrea1/shortener[-migrate]:latest`), `APP_ENV_FILE`
(`.env`). `APP_PORT` (`3000`) is only used by `docker-compose.build.yml`.

### Client IP behind a proxy

Rate limits, analytics and logs use the client IP from `src/lib/client-ip.ts`. Without
`TRUSTED_PROXIES` that is the socket peer, so **behind a reverse proxy every visitor would look
like the proxy** (and share one rate-limit bucket). Only when the socket peer is in
`TRUSTED_PROXIES` are forwarded headers believed:

1. `CLIENT_IP_HEADER`, if set and the header holds one valid IP (IPv4 or IPv6);
2. otherwise `X-Forwarded-For`: the right-most untrusted address (anything a client writes to the
   left of it is ignored);
3. otherwise the peer itself.

Production chain: **client -> Cloudflare (proxied DNS) -> Traefik -> app**. Traefik trusts no
forwarded headers (its global config is left untouched), so the `X-Forwarded-For` it sends only
names the Cloudflare edge. Cloudflare puts the real visitor in `CF-Connecting-IP`, hence:

```bash
TRUSTED_PROXIES=172.22.0.0/16        # the `web` subnet: Traefik's IP on it is dynamic
CLIENT_IP_HEADER=cf-connecting-ip
```

Get the subnet with `docker network inspect web --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'`.
The header is only as trustworthy as the path to the app. What protects it, with no Traefik
change at all:

- The app's router has a `shortener-cf-only` `ipAllowList` middleware (labels in
  `docker-compose.yml`) that checks the TCP peer against Cloudflare's ranges, so requests sent
  straight to the VPS IP get `403`, forged `CF-Connecting-IP` included. Other Cloudflare
  customers share those ranges, so it does not prove the request came through **this** zone;
  Cloudflare Authenticated Origin Pulls (mTLS) or a Cloudflare Tunnel would close that gap.
  Cloudflare's ranges (https://www.cloudflare.com/ips/) change rarely; override them with
  `CF_IP_RANGES`.
- Only an A record (no AAAA): the allowlist needs the real peer address, and IPv6 connections
  forwarded by Docker without IPv6 enabled arrive from the bridge gateway (and would get 403).
- **If the Cloudflare proxy (orange cloud) is ever turned off, remove that middleware** (or the
  site answers 403 to everyone) and unset `CLIENT_IP_HEADER`.
- Residual risk: `TRUSTED_PROXIES` is the whole `web` subnet, so **any container on `web`** (other
  projects behind the same Traefik) can reach `shortener-app:3000` directly and set
  `CF-Connecting-IP` / `X-Forwarded-For` to anything, i.e. pick its rate-limit bucket and the IP
  recorded in analytics. It cannot bypass auth. To tighten it later: pin Traefik's address on
  `web` (`ipv4_address` in Traefik's compose) and trust only that `/32`, or put Traefik and the app
  on a dedicated network.

Behind an edge (`CLIENT_IP_HEADER` set) the inbound `X-Request-Id` is ignored, since clients can
send it through Cloudflare and Traefik; the request id is Cloudflare's `cf-ray` (from a trusted
peer, bounded charset and length) or a fresh UUID.

Without Cloudflare, `TRUSTED_PROXIES` alone (the proxy's address or its network's subnet) and
`X-Forwarded-For` do the job. In production the app logs one warning per process
(`X-Forwarded-For ignored: the peer is not in TRUSTED_PROXIES`, with the peer address) the first
time a request carries `X-Forwarded-For` from an untrusted peer: if that peer is your proxy, add it.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request (a newer push cancels the running
checks for the same ref). It needs no secrets and only reads the repository:

- **check**: `bun install --frozen-lockfile`, `bun run check`, `bun run typecheck`,
  `bun run test:unit`, `bun run build`.
- **integration**: throwaway Postgres 17 + Redis 7 service containers, `bun run db:migrate`
  against them, then `bun run test:integration`.
- **docker**: builds the `runner` and the slim `migrate` targets (not pushed, GitHub Actions layer
  cache), smoke-tests the migrate image (`drizzle-kit --version`, journal readable) and fails if
  the runner image exceeds its size budget (`RUNNER_IMAGE_BUDGET_MB`).

Runtime packages live in `dependencies` and the production image installs only those; frontend
packages are `devDependencies` because Vite bundles them into `dist/`. The `migrate` image
installs only `drizzle-kit`, `drizzle-orm` and `postgres` at their `bun.lock` versions (~250 MB
instead of ~1 GB).

`.github/workflows/deploy.yml` deploys to production, see "Deploy to the VPS".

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
# production (on the VPS, in the project directory):
docker compose exec shortener-app bun run admin:promote you@example.com
```

## Deploy to the VPS

Production runs on a VPS behind Traefik v3 (external `web` network, `websecure` entrypoint,
`cloudflare` cert resolver) at `https://sh.jbalibrea.dev`, from prebuilt images:

- `ghcr.io/jbalibrea1/shortener:<tag>`: the `runner` target (app and worker).
- `ghcr.io/jbalibrea1/shortener-migrate:<tag>`: the slim `migrate` target.

Both are pushed as `latest` and with the full commit SHA. On the server the deploy also tags the
release it brought up healthy as `:deployed` (local only), which is what `docker-compose.yml` runs
by default: a manual `docker compose up -d` always starts exactly the deployed release.

`docker-compose.yml` runs `shortener-app` (on `web` + `backend`, `expose: 3000`, no published
ports, Traefik labels with `Host(${DOMAIN})` and the Cloudflare-only allowlist; not called `app`
because service names are DNS aliases on the shared `web` network), `worker` (`backend` +
`egress` for link-preview scraping), `postgres` and `redis` (both only on the internal `backend`
network), `pg-backup` and the `migrate` profile. Third-party images are pinned to an exact version
and digest, so a deploy never recreates the database unexpectedly. Every service has a restart
policy, a healthcheck and CPU/memory limits:

| Service         | CPU  | Memory | Notes                                     |
| --------------- | ---- | ------ | ----------------------------------------- |
| `shortener-app` | 0.5  | 384M   | ~80 MB RSS idle                           |
| `worker`        | 0.5  | 320M   | geoip-lite keeps ~120 MB of tables in RAM |
| `postgres`      | 0.5  | 384M   |                                           |
| `redis`         | 0.25 | 256M   | `maxmemory 160mb` + room for the AOF fork |
| `pg-backup`     | 0.25 | 128M   |                                           |
| `migrate`       | 0.5  | 256M   | one-off, `--profile migrate` only         |

The production compose file has no `build:` sections, so `docker compose pull` / `up` on the
server never build. To build and run the same stack locally (published on `127.0.0.1:3000`, with
a project-local `web` network instead of Traefik's):

```bash
APP_ENV_FILE=.env.local-prod docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
APP_ENV_FILE=.env.local-prod docker compose -f docker-compose.yml -f docker-compose.build.yml \
  --profile migrate run --rm migrate
```

That env file is yours to create (http://localhost URLs, `POSTGRES_PASSWORD`, a secret); the
Traefik labels are inert there.

Redis memory: `XACK` does not delete stream entries, so the worker trims what every consumer
group has consumed (`XTRIM MINID` at the oldest pending entry, every minute, `src/lib/stream-trim.ts`).
Streams also have a `MAXLEN ~ 100000` safety cap for a stalled worker (~30-40 MB of typical clicks;
past it the oldest unprocessed clicks are dropped). `maxmemory 160mb` with `volatile-lru` is the
last resort: TTL keys (redirect cache, rate limits, daily salt, retention lock) are evicted first,
then writes fail with OOM. The 256M container limit leaves room for allocator overhead and the
copy-on-write pages of the AOF rewrite fork.

### How a deploy works (`.github/workflows/deploy.yml`)

- **Triggers**: `workflow_run` of `CI` on `main` (only when that run succeeded and came from a push
  to this repository), and `workflow_dispatch` with a `tag` input (default `latest`) for manual
  redeploys and rollbacks. The workflow only reacts to `workflow_run` once it is on `main`.
- **build-push** (CI runs only): checks out the exact commit CI tested, builds both targets with
  the GitHub Actions layer cache and pushes `latest` + `<sha>` with `GITHUB_TOKEN`.
- **deploy** (environment `production`): fails early if `VPS_SSH_FINGERPRINT`,
  `GHCR_READ_TOKEN` or `VPS_PROJECT_PATH` is missing. Over SSH, in `VPS_PROJECT_PATH`: logs in to
  GHCR with the read-only token, pulls only `shortener-app`, `worker` and `migrate` for the tag
  (the commit SHA on CI runs), runs `up -d --wait postgres redis` and `up -d pg-backup` (started
  if missing, recreated only if their config changed), the **migrations guard**, then
  `up -d --no-deps --force-recreate --wait shortener-app worker`.
  - Healthy: tags the release `:deployed`, removes older SHA tags of our two repositories
    (keeping `:deployed`, this release and the previous one) and untagged images carrying this
    repository's OCI source label. Other projects' images and all volumes are never touched.
  - Unhealthy: prints `ps` and logs, **recreates app and worker with the previous `:deployed`
    release** (automatic rollback) and fails. On the very first deploy there is nothing to roll
    back to: it just fails with the logs.
  - Always ends with `docker logout ghcr.io`. Logins are per registry, so other projects that pull
    from ghcr.io must log in again in their own deploys (which deploy workflows normally do).
- **Migrations guard**: reads `src/db/drizzle/meta/_journal.json` from the new migrate image and
  `count(*)` / `max(created_at)` of `drizzle.__drizzle_migrations` (read-only `psql`; a missing
  table counts as nothing applied). Pending = journal entries newer than the last applied one,
  drizzle's own rule. If anything is pending, **app and worker are not touched**: the job fails
  and prints the exact commands for that tag (below). **The workflow never runs migrations.** If
  the database has more migrations than the image (a rollback), it only warns.

### One-time server setup

1. **DNS**: `sh` A record to the VPS IP in Cloudflare, proxied (orange cloud). Cloudflare's
   "Always Use HTTPS" is fine. Its default caching is too: it does not cache HTML or `/api`, and
   the 302 redirects carry `Cache-Control: private, no-store`, so keep that.
2. **Stop and archive the legacy shortener** (its `shortener-front` / `shortener-back` routers
   use the same host: while they exist Traefik has two conflicting rules for it):

   ```bash
   cd ~/docker/projects/shortener
   docker compose down                      # WITHOUT -v: keeps its volumes
   cd .. && mv shortener shortener-v1
   ```

3. **Project directory** with only the compose file and the backups directory:

   ```bash
   mkdir -p ~/docker/projects/shortener && cd ~/docker/projects/shortener
   # copy docker-compose.yml from this repository here (scp, or curl the raw file)
   mkdir -p backups && sudo chown -R 70:70 backups   # pg-backup runs as uid/gid 70
   docker network inspect web --format '{{range .IPAM.Config}}{{.Subnet}}{{end}}'   # 172.22.0.0/16
   ```

4. **`.env`** in that directory (`chmod 600 .env`). NODE_ENV, DATABASE_URL and REDIS_URL are set
   by the compose file (DATABASE_URL is built from the POSTGRES_* values):

   ```bash
   BETTER_AUTH_SECRET=<openssl rand -base64 32>
   BETTER_AUTH_URL=https://sh.jbalibrea.dev
   PUBLIC_BASE_URL=https://sh.jbalibrea.dev
   TRUSTED_PROXIES=172.22.0.0/16
   CLIENT_IP_HEADER=cf-connecting-ip
   POSTGRES_USER=shortener
   POSTGRES_PASSWORD=<openssl rand -hex 24>
   POSTGRES_DB=shortener
   ```

5. **GitHub**: environment `production`, restricted to the `main` branch (Settings ->
   Environments -> Deployment branches: selected branches, `main`), optionally with required
   reviewers so every production deploy waits for an approval. Its secrets:
   - `GHCR_READ_TOKEN`: PAT (classic) with **only** `read:packages`, used by the server to pull.
   - `VPS_HOST`, `VPS_PORT`, `VPS_USER` (must be able to run `docker`; login shell bash or zsh).
   - `VPS_SSH_KEY`: private key of a deploy key authorized for `VPS_USER`.
   - `VPS_SSH_FINGERPRINT` (required): the SHA256 fingerprint of the host key the deploy
     action negotiates. Its Go SSH client prefers ECDSA when the server has one (Ubuntu does),
     so use `ssh-keyscan -p <port> -t ecdsa <host> | ssh-keygen -lf -` and keep only the
     `SHA256:...` part. A `host key fingerprint mismatch` error means the wrong key type.
   - `VPS_PROJECT_PATH`: absolute path of the directory above.

   Images are pushed with the workflow's own `GITHUB_TOKEN`. If the GHCR packages already exist
   and were created by something else, give this repository write access to them (package
   settings -> Manage Actions access).

### First deploy

Merge to `main`; once CI is green the deploy builds the images, starts postgres/redis/pg-backup
and **stops at the guard** (fresh database: every migration is pending). Then, on the server:

```bash
cd ~/docker/projects/shortener
docker compose exec pg-backup /backup.sh                    # habit: backup first (empty here)
SHORTENER_MIGRATE_IMAGE=ghcr.io/jbalibrea1/shortener-migrate:<sha> \
  docker compose --profile migrate run --rm migrate         # operator step: creates the schema
```

`<sha>` is the commit the guard printed (the deploy already pulled that image; an immutable tag,
so it can never be a stale local `latest`). Re-run the failed deploy job and it brings up app and
worker. Check `docker compose ps` (all `healthy`) and `https://sh.jbalibrea.dev/health`. Sign up
in the UI, then:

```bash
docker compose exec shortener-app bun run admin:promote you@example.com
```

### Updates, migrations and rollbacks

- **Normal update**: merge to `main`. With no new migrations it deploys end to end.
- **New migrations**: the deploy stops before touching app/worker and prints, for that tag:

  ```bash
  docker compose exec pg-backup /backup.sh                                  # backup first
  SHORTENER_MIGRATE_IMAGE=ghcr.io/jbalibrea1/shortener-migrate:<sha> \
    docker compose --profile migrate run --rm migrate
  ```

  Then re-run the deploy job. Migrations must stay backwards compatible with the release still
  running (additive first, destructive changes in a later release): the automatic rollback, too,
  runs the previous release against the migrated schema.

- **Rollback**: Actions -> Deploy -> Run workflow with `tag` = the commit SHA of a previous
  build (GHCR keeps every tag). It skips the build and deploys those images; once healthy they
  become `:deployed`, so a manual `docker compose up -d` keeps running them. Migrations are not
  reverted.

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
- Behind Cloudflare, the app's Traefik router only accepts connections from Cloudflare's ranges
  (`shortener-cf-only` allowlist), so `CF-Connecting-IP` cannot be forged by bypassing the CDN.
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
docker compose stop shortener-app worker pg-backup
docker compose exec postgres dropdb -U shortener shortener
docker compose exec postgres createdb -U shortener shortener
gunzip -c "$DUMP" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U shortener -d shortener

# 3. Drop cached redirects: they describe the old database (links deleted or created since the
#    dump would keep redirecting, or 404ing, for up to 24 h).
docker compose exec redis sh -c "redis-cli --scan --pattern 'link:*' | xargs -r redis-cli del"

docker compose start shortener-app worker pg-backup
```

Redis only holds caches, rate-limit counters and clicks not yet processed; it does not need a
backup (its AOF volume survives restarts).
