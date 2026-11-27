import { Elysia } from 'elysia';
import { healthRoutes } from '@/api/infra/health';
import { infraApi } from '@/api/infra/index';
import { spa } from '@/api/infra/spa';
import { protectedApi } from '@/api/protected/index';
import { publicApi } from '@/api/public/index';

const api = new Elysia({ prefix: '/api' }).use(infraApi).use(publicApi).use(protectedApi);

// Built without listen() so tests can drive it via app.handle(new Request(...)).
export const app = new Elysia().use(healthRoutes).use(api);

// Captured before the SPA fallback so the catch-all route stays out of the Eden client type.
export type App = typeof app;

app.use(spa);
