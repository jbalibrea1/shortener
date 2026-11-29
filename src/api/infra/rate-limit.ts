import { Elysia } from 'elysia';
import ipaddr from 'ipaddr.js';
import { requestLogger } from '@/api/infra/request-log';
import { getClientIp, type RequestIpSource } from '@/lib/client-ip';
import { parseIp } from '@/lib/ip-ranges';
import { consumeRateLimit, type RateLimitResult } from '@/lib/redis';

/** Authenticated callers count against `user`, anonymous ones against `ip`; unset means unlimited. */
export interface RateLimitRule {
  /** Rules with the same name share counters. */
  name: string;
  windowSec: number;
  ip?: number;
  user?: number;
}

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

// IPv6 is keyed by /64: one subscriber usually owns a whole /64 and can rotate through it.
export function rateLimitIpSubject(ip: string): string {
  const parsed = parseIp(ip);
  if (!parsed) return ip;
  if (parsed.kind() === 'ipv4') return parsed.toString();
  const prefix = ipaddr.IPv6.networkAddressFromCIDR(`${parsed.toString()}/64`);
  return `${prefix.toString()}/64`;
}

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

/** Seconds to wait when over the limit, else null. Fails open: a Redis outage must not block. */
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

// beforeHandle runs after the auth macros' resolve, so `user` is already set.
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
