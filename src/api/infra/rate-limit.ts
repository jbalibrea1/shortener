import { Elysia } from 'elysia';
import ipaddr from 'ipaddr.js';
import { requestLogger } from '@/api/infra/request-log';
import { getClientIp, type RequestIpSource } from '@/lib/client-ip';
import { parseIp } from '@/lib/ip-ranges';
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

/**
 * What an anonymous caller is counted as. IPv6 is keyed by its /64: a single subscriber or VM
 * normally gets a whole /64 and can rotate through it freely, so per-/128 counters would never
 * fill. IPv4 (including IPv4-mapped IPv6, unwrapped by parseIp) stays per address.
 */
export function rateLimitIpSubject(ip: string): string {
  const parsed = parseIp(ip);
  if (!parsed) return ip;
  if (parsed.kind() === 'ipv4') return parsed.toString();
  const prefix = ipaddr.IPv6.networkAddressFromCIDR(`${parsed.toString()}/64`);
  return `${prefix.toString()}/64`;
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
  return { key: `rl:${rule.name}:ip:${rateLimitIpSubject(ip)}`, limit: rule.ip };
}

export const RATE_LIMITED_BODY = { error: 'Too many requests', code: 'RATE_LIMITED' } as const;

/**
 * Records one hit on `bucket`. Returns the seconds to wait when it is over the limit, or null when
 * allowed. On store errors (Redis down, ~100 ms timeout) it fails open and returns null: an
 * outage must not take the site down with it.
 */
export async function hitRateLimit(
  store: RateLimitStore,
  rule: RateLimitRule,
  bucket: RateLimitBucket,
  request: Request,
): Promise<number | null> {
  let result: RateLimitResult;
  try {
    result = await store(bucket.key, rule.windowSec, bucket.limit);
  } catch (err) {
    requestLogger(request).warn('Rate limit store failed, allowing request', {
      rule: rule.name,
      err,
    });
    return null;
  }
  return result.allowed ? null : (result.retryAfter ?? rule.windowSec);
}

export type ClientIpResolver = (
  request: Request,
  server: RequestIpSource | null | undefined,
) => string | null;

/**
 * Elysia macro `rateLimit: RateLimitRule`. Runs after the auth macros' resolve (Elysia orders
 * resolve before beforeHandle), so it sees `user`. One Redis round trip per request, fails open.
 */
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

          const retryAfter = await hitRateLimit(store, rule, bucket, request);
          if (retryAfter === null) return;

          set.headers['retry-after'] = String(retryAfter);
          return status(429, RATE_LIMITED_BODY);
        },
      };
    },
  });
}

/** Every /api/admin route shares one per-admin budget. */
export const ADMIN_RATE_LIMIT: RateLimitRule = { name: 'admin', windowSec: 60, user: 120 };

export const rateLimitPlugin = createRateLimitPlugin(consumeRateLimit);
