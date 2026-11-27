import { Elysia } from 'elysia';

// Cross-cutting plugins (Better Auth mount + `auth` macro, error handler, rate limit, request id).
export const infraApi = new Elysia({ name: 'api.infra' });
