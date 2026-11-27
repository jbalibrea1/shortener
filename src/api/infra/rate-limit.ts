import { Elysia } from 'elysia';
import { requestLogger } from '@/api/infra/request-log';
import { getClientIp, type RequestIpSource } from '@/lib/client-ip';
import { consumeRateLimit, type RateLimitResult } from '@/lib/redis';

/**
 * Fixed-window rule. Authenticated requests (a `user` resolved by an auth macro) are counted per
 * user with `user`; anonymous ones per client IP with `ip`. A missing limit means "not limited"
 * for that kind of caller (e.g. admin routes only set `user`: they always have one).
 */
export interface RateLimitRule {
  /** Bucket name, part of the Redis key: rules with the same name share counters. */
  name: string;
  windowSec: number;
  ip?: number;
  user?: number;
}

/** Records one hit; rejects (e.g. TimeoutError) when the backend is unavailable. */
export type RateLimitStore = (
  key: string,
  windowSec: number,
  limit: number,
) => Promise<RateLimitResult>;

export interface RateLimitBucket {
  key: string;
  limit: number;
}

function userIdOf(context: object): string | null {
  if (!('user' in context)) return null;
  const { user } = context;
  if (typeof user !== 'object' || user === null || !('id' in user)) return null;
  return typeof user.id === 'string' ? user.id : null;
}

/** Which counter a request hits under `rule`, or null when it is not limited. */
export function rateLimitBucket(
  rule: RateLimitRule,
  userId: string | null,
  ip: string | null,
): RateLimitBucket | null {
  if (userId !== null) {
    return rule.user === undefined
      ? null
      : { key: `rl:${rule.name}:u:${userId}`, limit: rule.user };
  }
  // No IP only happens without a socket (app.handle in tests): nothing meaningful to key on.
  if (rule.ip === undefined || ip === null) return null;
  return { key: `rl:${rule.name}:ip:${ip}`, limit: rule.ip };
}

/**
 * Elysia macro `rateLimit: RateLimitRule`. Runs after the auth macros' resolve (Elysia orders
 * resolve before beforeHandle), so it sees `user`. One Redis round trip per request; on Redis
 * errors or the ~100 ms timeout it fails open: an outage must not take the site down with it.
 */
export type ClientIpResolver = (
  request: Request,
  server: RequestIpSource | null | undefined,
) => string | null;

export function createRateLimitPlugin(
  store: RateLimitStore,
  clientIp: ClientIpResolver = getClientIp,
) {
  return new Elysia({ name: 'infra.rate-limit', seed: store }).macro({
    rateLimit(rule: RateLimitRule) {
      return {
        async beforeHandle(context) {
          const { request, server, set, status } = context;
          const bucket = rateLimitBucket(rule, userIdOf(context), clientIp(request, server));
          if (!bucket) return;

          let result: RateLimitResult;
          try {
            result = await store(bucket.key, rule.windowSec, bucket.limit);
          } catch (err) {
            requestLogger(request).warn('Rate limit store failed, allowing request', {
              rule: rule.name,
              err,
            });
            return;
          }
          if (result.allowed) return;

          set.headers['retry-after'] = String(result.retryAfter ?? rule.windowSec);
          return status(429, { error: 'Too many requests', code: 'RATE_LIMITED' });
        },
      };
    },
  });
}

/** Every /api/admin route shares one per-admin budget. */
export const ADMIN_RATE_LIMIT: RateLimitRule = { name: 'admin', windowSec: 60, user: 120 };

export const rateLimitPlugin = createRateLimitPlugin(consumeRateLimit);
