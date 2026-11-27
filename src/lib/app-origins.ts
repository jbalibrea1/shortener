import { env } from '@/lib/env';

/** Vite dev server: it proxies /api to Elysia without rewriting Origin. */
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

/**
 * Origins allowed to send state-changing requests with the user's cookies: the public site (and
 * the auth URL, normally the same) plus the Vite dev server outside production. Shared by Better
 * Auth's `trustedOrigins` and the origin guard of the app's own routes.
 */
export const APP_ORIGINS: readonly string[] = [
  ...new Set([
    new URL(env.PUBLIC_BASE_URL).origin,
    new URL(env.BETTER_AUTH_URL).origin,
    ...(env.NODE_ENV === 'production' ? [] : DEV_ORIGINS),
  ]),
];
