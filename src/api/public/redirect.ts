import { Elysia } from 'elysia';
import { rateLimitPlugin } from '@/api/infra/rate-limit';
import { stripDocumentSecurityHeaders } from '@/api/infra/security-headers';
import { spaIndexResponse } from '@/api/infra/spa';
import { handleRedirect } from '@/domains/redirect/redirect';
import { redirectDeps } from '@/domains/redirect/redirect.api';
import { getClientIp } from '@/lib/client-ip';

/**
 * GET /:code. Mounted at the root after /api and /health and before the SPA fallback. Static
 * asset routes (e.g. /favicon.svg) still win because Elysia prefers static paths over params.
 */
export const redirectRoute = new Elysia({ name: 'public.redirect' }).use(rateLimitPlugin).get(
  '/:code',
  async ({ params, request, server, set }) => {
    const outcome = await handleRedirect(
      {
        code: params.code,
        ip: getClientIp(request, server),
        userAgent: request.headers.get('user-agent'),
        referrer: request.headers.get('referer'),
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
      case 'not-found':
        return spaIndexResponse(404);
      case 'not-a-code':
        return spaIndexResponse(200);
    }
  },
  {
    // Generous anti-abuse ceiling (one Redis round trip, fails open): real visitors never get
    // near it, a single address hammering codes does.
    rateLimit: { name: 'redirect', windowSec: 60, ip: 600 },
    detail: { hide: true },
  },
);
