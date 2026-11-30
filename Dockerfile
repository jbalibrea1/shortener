# syntax=docker/dockerfile:1
# One image for the web app (default CMD) and the worker (`bun src/worker.ts`). The `migrate`
# target is a separate slim image with only drizzle-kit and the SQL in src/db/drizzle.
ARG BUN_VERSION=1.4.5

FROM oven/bun:${BUN_VERSION}-alpine AS base
WORKDIR /app

# All dependencies (build + drizzle-kit).
FROM base AS deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Runtime dependencies only (what src/server.ts, src/worker.ts and scripts/ import). Frontend
# packages are devDependencies: Vite bundles them into dist/ in the build stage.
# --omit=peer: Bun otherwise also installs *optional* peers that the lockfile resolves for dev
# (typescript, drizzle-kit, react... via elysia/better-auth). Required peers of the runtime
# packages are already their regular dependencies; elysia's `file-type` peer is only loaded lazily
# for t.File() validation, which the app does not use.
FROM base AS prod-deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --omit=peer

FROM deps AS build
COPY . .
RUN bun run build

# Only what `drizzle-kit migrate` loads: drizzle-kit (+ its esbuild/tsx config loader), drizzle-orm's
# migrator and the postgres.js driver (~250 MB image instead of ~1 GB with every dev dependency).
# package.json is cut down to those three (same ranges) next to the full bun.lock, so Bun keeps the
# locked versions while pruning the rest; the check fails the build if any installed package
# (transitive ones included) is not exactly a version from the original lockfile.
FROM base AS migrate-deps
COPY package.json bun.lock ./
RUN cp bun.lock /tmp/full.lock \
  && bun -e ' \
  const pkg = await Bun.file("package.json").json(); \
  const ranges = { ...pkg.dependencies, ...pkg.devDependencies }; \
  const keep = ["drizzle-kit", "drizzle-orm", "postgres"]; \
  await Bun.write("package.json", JSON.stringify({ \
    name: pkg.name, private: true, type: pkg.type, \
    scripts: { "db:migrate": pkg.scripts["db:migrate"] }, \
    dependencies: Object.fromEntries(keep.map((name) => [name, ranges[name]])), \
  }, null, 2));' \
  && bun install --omit=dev --omit=peer \
  && bun -e ' \
  const full = await Bun.file("/tmp/full.lock").text(); \
  const pruned = await Bun.file("bun.lock").text(); \
  const resolved = [...pruned.matchAll(/: \["([^"]+@[^"]+)",/g)].map((match) => match[1]); \
  const drifted = resolved.filter((id) => !full.includes(`["${id}",`)); \
  if (resolved.length === 0 || drifted.length > 0) throw new Error(`not in bun.lock: ${drifted}`); \
  console.log(`migrate deps: ${resolved.length} packages, all from bun.lock`);' \
  && rm -f bun.lock /tmp/full.lock

# One-off migrations: `docker compose --profile migrate run --rm migrate` (operator-run, never
# automatic). Same `bun run db:migrate` as in development, against DATABASE_URL.
FROM base AS migrate
ENV NODE_ENV=production
COPY --from=migrate-deps /app/node_modules ./node_modules
COPY --from=migrate-deps /app/package.json ./package.json
COPY drizzle.config.ts ./
COPY src/db/drizzle ./src/db/drizzle
USER bun
CMD ["bun", "run", "db:migrate"]

FROM base AS runner
ENV NODE_ENV=production \
    PORT=3000
COPY --from=prod-deps /app/node_modules ./node_modules
# tsconfig.json is read at runtime by Bun for the `@/` path alias.
COPY package.json tsconfig.json drizzle.config.ts ./
COPY src ./src
COPY scripts ./scripts
COPY --from=build /app/dist ./dist
USER bun
EXPOSE 3000
# /health checks Postgres and Redis too: 503 (and so unhealthy) when either is down.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health" || exit 1
CMD ["bun", "src/server.ts"]
