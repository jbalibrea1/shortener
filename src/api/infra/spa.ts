import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { staticPlugin } from '@elysiajs/static';
import { type Context, Elysia } from 'elysia';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

const DIST_DIR = resolve(import.meta.dir, '../../../dist');
const INDEX_PATH = join(DIST_DIR, 'index.html');

const isProduction = env.NODE_ENV === 'production';
// In dev Vite serves the client, and dist/ may not exist: never let the server crash over it.
const enabled = isProduction && existsSync(INDEX_PATH);

if (isProduction && !enabled) {
  logger.warn('dist/index.html not found, SPA serving disabled', { dist: DIST_DIR });
}

const assets = enabled
  ? await staticPlugin({
      assets: DIST_DIR,
      prefix: '/',
      alwaysStatic: true,
      // index.html is served by the fallback below with no-cache, so deploys are picked up at once.
      ignorePatterns: ['.DS_Store', '.git', '.env', /(^|\/)index\.html$/],
    })
  : new Elysia();

/**
 * The SPA shell with the given status (200 for client routes, 404 for unknown short codes so the
 * client renders its not-found page while crawlers see a real 404). Plain-text 404 when the SPA
 * is not served (dev: Vite serves the client).
 */
export function spaIndexResponse(statusCode: 200 | 404 = 200): Response {
  if (!enabled) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  return new Response(Bun.file(INDEX_PATH), {
    status: statusCode,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' },
  });
}

const serveIndex = ({ path, status }: Context) => {
  if (path === '/api' || path.startsWith('/api/')) {
    return status(404, { error: 'Not found', code: 'NOT_FOUND' });
  }
  return spaIndexResponse(200);
};

/**
 * Production static assets from dist/ plus SPA fallback to index.html for multi-segment client
 * routes. Single-segment paths are owned by the /:code redirect, which hands non-code paths
 * (e.g. /login) back via spaIndexResponse. Must be mounted last.
 */
export const spa = new Elysia({ name: 'infra.spa' })
  .use(assets)
  .get('/', serveIndex, { detail: { hide: true } })
  .get('/*', serveIndex, { detail: { hide: true } });
