import { closeDb } from '@/db';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { closeRedis } from '@/lib/redis';
import { registerShutdown } from '@/lib/shutdown';

const log = logger.child({ process: 'worker' });

// Placeholder loop: the clicks stream consumer, metadata jobs and retention arrive in Phase 1.
const HEARTBEAT_MS = 30_000;
const heartbeat = setInterval(() => log.debug('Worker idle'), HEARTBEAT_MS);

log.info('Worker started', { env: env.NODE_ENV });

registerShutdown('worker', async () => {
  clearInterval(heartbeat);
  closeRedis();
  await closeDb();
});
