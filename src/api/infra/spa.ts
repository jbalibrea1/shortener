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

const serveIndex = ({ path, status, set }: Context) => {
  if (!enabled || path === '/api' || path.startsWith('/api/')) return status(404, 'Not Found');
  set.headers['cache-control'] = 'no-cache';
  return Bun.file(INDEX_PATH);
};

/**
 * Production static assets from dist/ plus SPA fallback to index.html. Must be mounted
 * last so /api, /health and the /:code redirect take precedence.
 */
export const spa = new Elysia({ name: 'infra.spa' })
  .use(assets)
  .get('/', serveIndex, { detail: { hide: true } })
  .get('/*', serveIndex, { detail: { hide: true } });
