import { Elysia } from 'elysia';
import {
  hitRateLimit,
  RATE_LIMITED_BODY,
  type RateLimitRule,
  rateLimitBucket,
} from '@/api/infra/rate-limit';
import { stripDocumentSecurityHeaders } from '@/api/infra/security-headers';
import { spaIndexResponse } from '@/api/infra/spa';
import { handleRedirect, type RedirectAdmission } from '@/domains/redirect/redirect';
import { redirectDeps } from '@/domains/redirect/redirect.api';
import { getClientIp } from '@/lib/client-ip';
import { consumeRateLimit } from '@/lib/redis';

/**
 * Generous anti-abuse ceiling: real visitors never get near it, a single address hammering codes
 * does. Not the `rateLimit` macro: SPA paths (/login, /dashboard/...) must not spend a Redis round
 * trip, and for codes the check runs concurrently with the cache read (see handleRedirect).
 */
const REDIRECT_RATE_LIMIT: RateLimitRule = { name: 'redirect', windowSec: 60, ip: 600 };

function admission(request: Request, ip: string | null): RedirectAdmission {
  return async () => {
    const bucket = rateLimitBucket(REDIRECT_RATE_LIMIT, null, ip);
    return bucket ? hitRateLimit(consumeRateLimit, REDIRECT_RATE_LIMIT, bucket, request) : null;
  };
}

/**
 * GET /:code. Mounted at the root after /api and /health and before the SPA fallback. Static
 * asset routes (e.g. /favicon.svg) still win because Elysia prefers static paths over params.
 */
export const redirectRoute = new Elysia({ name: 'public.redirect' }).get(
  '/:code',
  async ({ params, request, server, set, status }) => {
    const ip = getClientIp(request, server);
    const outcome = await handleRedirect(
      {
        code: params.code,
        ip,
        userAgent: request.headers.get('user-agent'),
        referrer: request.headers.get('referer'),
        admit: admission(request, ip),
      },
      redirectDeps,
    );

    switch (outcome.kind) {
      case 'redirect':
        stripDocumentSecurityHeaders(set.headers);
        return new Response(null, {
          status: 302,
          headers: { location: outcome.url, 'cache-control': 'private, no-store' },
        });
      case 'rate-limited':
        set.headers['retry-after'] = String(outcome.retryAfterSec);
        return status(429, RATE_LIMITED_BODY);
      case 'not-found':
        return spaIndexResponse(404);
      case 'not-a-code':
        return spaIndexResponse(200);
    }
  },
  { detail: { hide: true } },
);
