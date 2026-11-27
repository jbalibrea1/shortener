import { Elysia } from 'elysia';
import { authHandler } from '@/api/infra/auth';

// Cross-cutting routes under /api (Better Auth). Global hooks (request id, security headers,
// origin check, errors) are mounted at the root in src/app.ts.
export const infraApi = new Elysia({ name: 'api.infra' }).use(authHandler);
