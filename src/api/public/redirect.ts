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

const GONE_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light dark" />
    <title>Enlace no disponible · Shortener</title>
    <style>
      body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#fafafa;color:#111;padding:1.5rem;text-align:center}
      @media(prefers-color-scheme:dark){body{background:#0a0a0a;color:#f5f5f5}.muted{color:#a3a3a3}.btn{background:#f5f5f5;color:#111}}
      main{max-width:26rem}h1{font-size:1.5rem;margin:0 0 .5rem}.muted{color:#525252;margin:0 0 1.5rem;line-height:1.5}
      .btn{display:inline-block;padding:.625rem 1.125rem;border-radius:.5rem;background:#111;color:#fff;text-decoration:none;font-size:.875rem;font-weight:500}
    </style>
  </head>
  <body>
    <main>
      <h1>Este enlace ya no está disponible</h1>
      <p class="muted">El enlace ha sido pausado por su propietario o ha alcanzado su fecha de caducidad.</p>
      <a class="btn" href="/">Ir a Shortener</a>
    </main>
  </body>
</html>`;

// Not the `rateLimit` macro: SPA paths must not spend a Redis round trip, and for codes the
// check runs concurrently with the cache read.
const REDIRECT_RATE_LIMIT: RateLimitRule = { name: 'redirect', windowSec: 60, ip: 600 };

function admission(request: Request, ip: string | null): RedirectAdmission {
  return async () => {
    const bucket = rateLimitBucket(REDIRECT_RATE_LIMIT, null, ip);
    return bucket ? hitRateLimit(consumeRateLimit, REDIRECT_RATE_LIMIT, bucket, request) : null;
  };
}

// Mount after /api and /health, before the SPA fallback; static assets win over params.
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
      case 'gone':
        return new Response(GONE_HTML, {
          status: 410,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'private, no-store',
          },
        });
      case 'not-a-code':
        return spaIndexResponse(200);
    }
  },
  { detail: { hide: true } },
);
