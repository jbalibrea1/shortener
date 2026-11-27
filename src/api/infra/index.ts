import { Elysia } from 'elysia';
import { authHandler } from '@/api/infra/auth';

// Cross-cutting routes under /api (Better Auth). Rate limit and request id arrive in Phase 2.
export const infraApi = new Elysia({ name: 'api.infra' }).use(authHandler);
