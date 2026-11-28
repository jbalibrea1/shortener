# syntax=docker/dockerfile:1
# One image for the web app (default CMD) and the worker (`bun src/worker.ts`). The `migrate`
# target adds dev dependencies (drizzle-kit) for the one-off migration service.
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

# One-off migrations: `docker compose --profile migrate run --rm --build migrate` (operator-run).
FROM deps AS migrate
ENV NODE_ENV=production
COPY package.json drizzle.config.ts tsconfig.json ./
COPY src/db ./src/db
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
