import { Elysia, t } from 'elysia';
import { pingDb } from '@/db';
import { logger } from '@/lib/logger';
import { pingRedis } from '@/lib/redis';

const CheckStatus = t.Union([t.Literal('ok'), t.Literal('down')]);

const HealthResponse = t.Object({
  status: t.Union([t.Literal('ok'), t.Literal('error')]),
  db: CheckStatus,
  redis: CheckStatus,
  uptime: t.Number({ description: 'Process uptime in seconds' }),
});

function toCheck(result: PromiseSettledResult<void>, name: string): 'ok' | 'down' {
  if (result.status === 'fulfilled') return 'ok';
  logger.warn('Health check failed', { check: name, err: result.reason });
  return 'down';
}

export const healthRoutes = new Elysia({ name: 'infra.health' }).get(
  '/health',
  async ({ status }) => {
    const [dbResult, redisResult] = await Promise.allSettled([pingDb(), pingRedis()]);
    const db = toCheck(dbResult, 'db');
    const redis = toCheck(redisResult, 'redis');
    const healthy = db === 'ok' && redis === 'ok';

    const body = {
      status: healthy ? ('ok' as const) : ('error' as const),
      db,
      redis,
      uptime: Math.round(process.uptime()),
    };
    return healthy ? body : status(503, body);
  },
  { response: { 200: HealthResponse, 503: HealthResponse } },
);
