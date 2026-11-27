/**
 * Top-level path segments owned by the app (SPA routes, API, static assets). Short codes must
 * never collide with them, and the Vite dev proxy uses the same list to decide what to forward.
 */
export const RESERVED_PATHS = [
  'api',
  'login',
  'register',
  'dashboard',
  'admin',
  'settings',
  'about',
  'assets',
  'health',
] as const;

export type ReservedPath = (typeof RESERVED_PATHS)[number];

/** Shape of a short code as accepted by the `/:code` redirect. */
export const SHORT_CODE_PATTERN = '[A-Za-z0-9_-]{4,16}';

/**
 * Matches a request URL (path + optional query) that is a single segment shaped like a short
 * code and is not a reserved path. Used by the Vite dev proxy to forward redirects to Elysia.
 */
export const SHORT_CODE_URL_REGEX_SOURCE = `^/(?!(?:${RESERVED_PATHS.join('|')})(?:[/?]|$))${SHORT_CODE_PATTERN}(?:\\?.*)?$`;
