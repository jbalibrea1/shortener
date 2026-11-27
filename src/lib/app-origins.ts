import { env } from '@/lib/env';
import type { Env } from '@/lib/env.schema';

/** Vite dev server: it proxies /api to Elysia without rewriting Origin. */
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

/** Pure: the origin list for a given environment (tested with production values). */
export function buildAppOrigins(
  config: Pick<Env, 'NODE_ENV' | 'PUBLIC_BASE_URL' | 'BETTER_AUTH_URL'>,
): readonly string[] {
  return [
    ...new Set([
      new URL(config.PUBLIC_BASE_URL).origin,
      new URL(config.BETTER_AUTH_URL).origin,
      ...(config.NODE_ENV === 'production' ? [] : DEV_ORIGINS),
    ]),
  ];
}

/**
 * Origins allowed to send state-changing requests with the user's cookies: the public site (and
 * the auth URL, normally the same) plus the Vite dev server outside production. Shared by Better
 * Auth's `trustedOrigins` and the origin guard of the app's own routes.
 */
export const APP_ORIGINS: readonly string[] = buildAppOrigins(env);
