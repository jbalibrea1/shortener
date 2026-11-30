import { app } from '@/app';
import { closeDb } from '@/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { closeRedis, connectRedis } from '@/lib/redis';
import { registerShutdown } from '@/lib/shutdown';

export type { App } from '@/app';

try {
  await connectRedis();
} catch (err) {
  // Not fatal: request paths degrade without Redis and the client keeps reconnecting.
  logger.warn('Redis unavailable at startup', { err });
}

app.listen({ port: env.PORT, hostname: env.HOST });

logger.info('Server listening', {
  url: `http://${app.server?.hostname ?? 'localhost'}:${app.server?.port ?? env.PORT}`,
  env: env.NODE_ENV,
});

registerShutdown('server', async () => {
  // Stop accepting connections and let in-flight requests finish before closing pools.
  await app.stop();
  closeRedis();
  await closeDb();
});
