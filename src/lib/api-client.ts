import { treaty } from '@elysiajs/eden';
// Type-only: erased at build time, so no server code reaches the client bundle.
import type { App } from '@/server';

/**
 * End-to-end typed client for the Elysia API. Same origin as the SPA (Vite proxies /api in dev),
 * so session cookies travel without CORS.
 */
export const api = treaty<App>(window.location.origin, {
  fetch: { credentials: 'include' },
  // Eden revives date-looking strings ("2026-11-27", ISO timestamps) into Date objects by default,
  // while the inferred types say `string`. Keep the wire format so runtime values match the types.
  parseDate: false,
});

/** Non-2xx response from the API, thrown by query/mutation functions so TanStack Query sees it. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    readonly value: unknown,
  ) {
    super(`API request failed with status ${status}`);
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
