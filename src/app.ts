import { Elysia } from 'elysia';
import { errorHandler } from '@/api/infra/error-handler';
import { healthRoutes } from '@/api/infra/health';
import { infraApi } from '@/api/infra/index';
import { originCheck } from '@/api/infra/origin-check';
import { requestLog } from '@/api/infra/request-log';
import { securityHeaders } from '@/api/infra/security-headers';
import { spa } from '@/api/infra/spa';
import { protectedApi } from '@/api/protected/index';
import { publicApi } from '@/api/public/index';
import { redirectRoute } from '@/api/public/redirect';

const api = new Elysia({ prefix: '/api' }).use(infraApi).use(publicApi).use(protectedApi);

// Built without listen() so tests can drive it via app.handle(new Request(...)).
// Global hooks first: request id and headers must be set before the origin check can reject.
export const app = new Elysia()
  .use(requestLog)
  .use(securityHeaders)
  .use(originCheck)
  .use(errorHandler)
  .use(healthRoutes)
  .use(api);

// Captured before the redirect and SPA fallback so catch-all routes stay out of the Eden type.
export type App = typeof app;

// Order matters: /:code after /api and /health, SPA fallback last.
app.use(redirectRoute).use(spa);
