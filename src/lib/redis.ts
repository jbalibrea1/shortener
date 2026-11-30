import { RedisClient } from 'bun';
import { env } from '@/lib/env';
import { withTimeout } from '@/lib/timeout';

/** Request-path budget: past it callers degrade (Postgres fallback, fail-open) instead of waiting. */
export const REDIS_REQUEST_TIMEOUT_MS = 100;

export interface RedisClientOptions {
  /** Off for request-serving clients so an outage fails fast instead of piling up promises. */
  offlineQueue?: boolean;
}

// Blocking commands (XREADGROUP BLOCK) need their own client: they stall everything queued behind.
export function createRedisClient(options: RedisClientOptions = {}): RedisClient {
  return new RedisClient(env.REDIS_URL, {
    connectionTimeout: 5_000,
    autoReconnect: true,
    maxRetries: 20,
    enableOfflineQueue: options.offlineQueue ?? true,
  });
}

export const redis = createRedisClient({ offlineQueue: false });

// Without an offline queue, the first commands of a lazily connecting client would fail.
export async function connectRedis(timeoutMs = 2_000): Promise<void> {
  await withTimeout(redis.connect(), timeoutMs, 'redis connect');
}

export async function pingRedis(timeoutMs = 2_000): Promise<void> {
  const reply: unknown = await withTimeout(redis.send('PING', []), timeoutMs, 'redis ping');
  if (reply !== 'PONG') throw new Error('Unexpected PING reply from Redis');
}

export function closeRedis(client: RedisClient = redis): void {
  if (client.connected) client.close();
}

// INCR + EXPIRE in one round trip and atomically, so a crash can never leave a counter without TTL.
const FIXED_WINDOW_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('TTL', KEYS[1]) }
`;

export interface RateLimitResult {
  allowed: boolean;
  retryAfter: number | null;
}

/** Rejects with TimeoutError after REDIS_REQUEST_TIMEOUT_MS; callers decide whether to fail open. */
export async function consumeRateLimit(
  key: string,
  windowSeconds: number,
  max: number,
): Promise<RateLimitResult> {
  const reply: unknown = await withTimeout(
    redis.send('EVAL', [
      FIXED_WINDOW_SCRIPT,
      '1',
      key,
      String(Math.max(1, Math.ceil(windowSeconds))),
    ]),
    REDIS_REQUEST_TIMEOUT_MS,
    'redis rate limit',
  );
  if (!Array.isArray(reply)) throw new Error('Unexpected rate limit reply from Redis');

  const count = Number(reply[0]);
  const ttl = Number(reply[1]);
  if (count <= max) return { allowed: true, retryAfter: null };
  return { allowed: false, retryAfter: ttl > 0 ? ttl : windowSeconds };
}
