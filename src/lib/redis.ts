import { RedisClient } from 'bun';
import { env } from '@/lib/env';
import { withTimeout } from '@/lib/timeout';

// Bun connects lazily on the first command and reconnects automatically.
export const redis = new RedisClient(env.REDIS_URL, {
  connectionTimeout: 5_000,
  autoReconnect: true,
  maxRetries: 20,
});

export async function pingRedis(timeoutMs = 2_000): Promise<void> {
  const reply: unknown = await withTimeout(redis.send('PING', []), timeoutMs, 'redis ping');
  if (reply !== 'PONG') throw new Error('Unexpected PING reply from Redis');
}

export function closeRedis(): void {
  if (redis.connected) redis.close();
}
