/** Never valid short codes; the Vite dev proxy uses the same list to decide what to forward. */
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

/** Vite dev proxy: a single code-shaped, non-reserved segment (plus optional query). */
export const SHORT_CODE_URL_REGEX_SOURCE = `^/(?!(?:${RESERVED_PATHS.join('|')})(?:[/?]|$))${SHORT_CODE_PATTERN}(?:\\?.*)?$`;
