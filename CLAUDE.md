# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Visión general

Acortador de URLs con dos paquetes independientes. No hay un workspace raíz: cada uno tiene su propio `package.json`, su lockfile de pnpm y su Dockerfile.

- `api/`: Express 5 + Mongoose + TypeScript (Node 22). Expone `/api/v1/*` y `/health`.
- `front/`: Next.js 15 (App Router, Turbopack) + React 19 + NextAuth v5 (beta) + Tailwind v4 + shadcn/ui.

No hay servicio de MongoDB en los compose (está comentado). La API se conecta a una MongoDB externa definida en `MONGODB_URI`.

## Comandos

Los comandos se ejecutan dentro de `api/` o de `front/`, siempre con pnpm.

```bash
# API
pnpm dev                # ts-node-dev con recarga y tsconfig-paths
pnpm build              # tsc -> build/
pnpm start              # node build/index.js
pnpm lint               # eslint
pnpm seed:analytics     # ESCRIBE en la BD: pedir permiso antes de ejecutarlo

# Front
pnpm dev                # next dev --turbopack (puerto 3000)
pnpm build / pnpm start
pnpm lint               # next lint

# Stack completo con Docker (desde la raíz)
docker compose -f docker-compose.dev.yml up   # dev con volúmenes montados (front lee .env.local)
docker compose up --build -d                  # prod (front lee .env.production)
```

Los dos paquetes tienen también Biome 2.1.1 (`biome.json`) como formateador y linter: `pnpm biome check src`. En el front, Biome ignora `src/components/ui/**` porque son componentes generados por shadcn.

**No hay tests.** En la API, `pnpm test` es un placeholder que termina con error, y el front no tiene script de test.

## Arquitectura de la API (`api/src`)

- Arranque: `index.ts` registra `module-alias` (el alias `@` apunta a `src`) y llama a `app.listen`. `app.ts` monta CORS, helmet, morgan, la conexión a la BD, `/api` y `/health`. Los imports usan siempre `@/...`.
- Configuración: `config/index.ts` valida `process.env` con zod al arrancar. Si falta una variable, la API no arranca. Son obligatorias `SECRET`, `REFRESH_SECRET` y `MONGODB_URI`. La URI de Mongo se elige según `NODE_ENV`: `MONGODB_URI`, `MONGODB_URI_PROD` o `MONGODB_URI_TEST`.
- Capas en `api/v1/`: `routes` → `middleware` (validación con zod, `authenticate`, `requireRole`) → `controllers` → `services` → `models` (Mongoose: `User`, `ShortURL`, `Analytics`).
- Carga dinámica de rutas: `api/v1/routes/index.ts` lee su propio directorio e importa cada fichero. El nombre del fichero es la ruta de montaje: `urls.ts` queda en `/api/v1/urls`. Para crear un endpoint nuevo basta con añadir un fichero en `routes/`, sin registrarlo en ningún sitio.
- Errores: los controllers y services lanzan subclases de `AppError` (`utils/errors.ts`), que llevan su `status`. Express 5 propaga solo los rechazos de las funciones async, así que los controllers no usan try/catch. `middleware/errorHandler.ts` traduce los errores de Mongoose, JWT y `AppError` a respuestas HTTP.
- Respuestas: se usa siempre `successResponse` / `errorResponse` de `utils/responses.ts`. El payload va dentro de `data`, y por eso el front lee `res.data.data`.
- Autenticación: JWT de acceso más refresh token (`utils/token.ts`), con rutas `/auth/login|register|me|logout|refreshToken`. Los roles son `user` y `admin`. Crear una URL (`POST /urls`) funciona sin autenticar: si llega un token, la URL se asocia al usuario.
- Redirección: `GET /api/v1/redirect/:shortCode` resuelve la URL, registra la analítica (geo por IP y user-agent en `utils/metrics.ts`) y redirige. Si el código no existe, sirve `static/notfound.html`. Los códigos cortos se generan con nanoid, con reintentos si hay colisión, dentro de una transacción de Mongoose.

## Arquitectura del front (`front/src`)

- Grupos de rutas: `(app)` contiene las páginas públicas (home, login, register, about) y `(dashboard)/dashboard` el área privada (crear, analytics). `app/[short]/page.tsx` redirige `dominio/<code>` a `${NEXT_PUBLIC_API_URL}/redirect/<code>`.
- Autenticación con NextAuth v5 y Credentials repartida en dos ficheros:
  - `auth.config.ts` es compatible con edge y lo usa `middleware.ts`. Contiene el callback `authorized`, que protege `/dashboard`, y los callbacks `jwt`/`session`. El callback `jwt` refresca el access token llamando a `/auth/refreshToken` con `fetch` nativo; no usa axios porque tiene que funcionar en el runtime edge. Si falla, deja `session.error = 'RefreshTokenError'`.
  - `auth.ts` añade el provider, que llama a `POST /auth/login` de la API. Se importa desde `@/auth`.
- Para llamar a la API se usa `lib/axios.ts`, y las rutas protegidas añaden `Authorization: Bearer ${session.accessToken}`. La base URL es `API_URL` en el servidor y `NEXT_PUBLIC_API_URL` en el cliente.- UI: los primitivos de shadcn están en `components/ui`. Los componentes propios se reparten en `components/{features,forms,layout,navigation,common,charts,providers}`. Los formularios usan react-hook-form con zod (`src/schemas`). Para obtener datos se usa SWR y para las gráficas Recharts.
- `next.config.ts` usa `output: 'standalone'`, que es lo que necesita el Dockerfile de producción.

## Puertos y entorno

En Docker, la API escucha en el 3001 y el front en el 3000. Si no se define `PORT`, la API usa por defecto el 3000, que choca con el del front cuando se ejecutan los dos en local fuera de Docker. Las plantillas de variables de entorno son `api/.env.example` y `front/.env.example`.
