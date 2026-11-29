import { treaty } from '@elysiajs/eden';
// Type-only: erased at build time, so no server code reaches the client bundle.
import type { App } from '@/server';

// Same origin as the SPA (Vite proxies /api in dev), so session cookies travel without CORS.
export const api = treaty<App>(window.location.origin, {
  fetch: { credentials: 'include' },
  // Eden would revive date-like strings into Date while the inferred types say `string`.
  parseDate: false,
});

export class ApiError extends Error {
  override readonly name = 'ApiError';

  readonly status: number;
  readonly value: unknown;

  constructor(status: number, value: unknown) {
    super(`API request failed with status ${status}`);
    this.status = status;
    this.value = value;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}
