import { RedisClient } from 'bun';
import { env } from '@/lib/env';
import { withTimeout } from '@/lib/timeout';

/**
 * Budget for Redis calls on the request path (redirect cache, rate limit, click publish). Past it
 * the caller degrades (Postgres fallback, fail-open) instead of waiting on a sick Redis.
 */
export const REDIS_REQUEST_TIMEOUT_MS = 100;

export interface RedisClientOptions {
  /**
   * Queue commands while disconnected (default true). Request-serving clients turn it off so an
   * outage fails commands immediately instead of piling up pending promises per request.
   */
  offlineQueue?: boolean;
}

/**
 * New client to the configured Redis. Blocking commands (XREADGROUP BLOCK, BRPOP) must use their
 * own client: they hold the connection and would stall every other command queued behind them.
 */
export function createRedisClient(options: RedisClientOptions = {}): RedisClient {
  // Bun connects lazily on the first command and reconnects automatically.
  return new RedisClient(env.REDIS_URL, {
    connectionTimeout: 5_000,
    autoReconnect: true,
    maxRetries: 20,
    enableOfflineQueue: options.offlineQueue ?? true,
  });
}

/** Shared client for non-blocking commands. Fails fast while Redis is unreachable. */
export const redis = createRedisClient({ offlineQueue: false });

/**
 * Opens the shared client's connection up front. Without an offline queue, the first commands of
 * a lazily connecting client would fail instead of waiting for it.
 */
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
  /** Seconds until the window resets, only when the request was rejected. */
  retryAfter: number | null;
}

/**
 * Fixed-window rate limit counter: records one hit on `key` and reports whether it is allowed.
 * Rejects with TimeoutError after REDIS_REQUEST_TIMEOUT_MS; callers decide whether to fail open.
 */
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
