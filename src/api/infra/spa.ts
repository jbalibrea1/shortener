import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { staticPlugin } from '@elysiajs/static';
import { type Context, Elysia } from 'elysia';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

export interface SpaOptions {
  distDir: string;
  /** Only production serves the SPA: in dev Vite does, and dist/ may be missing or stale. */
  production: boolean;
}

// A factory so tests can serve a fixture directory.
export async function createSpa({ distDir, production }: SpaOptions) {
  const indexPath = join(distDir, 'index.html');
  // Never let the server crash over a missing build.
  const enabled = production && existsSync(indexPath);

  if (production && !enabled) {
    logger.warn('dist/index.html not found, SPA serving disabled', { dist: distDir });
  }

  const assets = enabled
    ? await staticPlugin({
        assets: distDir,
        prefix: '/',
        alwaysStatic: true,
        // index.html is served by the fallback with no-cache, so deploys are picked up at once.
        ignorePatterns: ['.DS_Store', '.git', '.env', /(^|\/)index\.html$/],
      })
    : new Elysia();

  // 404 for unknown short codes: the client renders not-found while crawlers see a real 404.
  function indexResponse(statusCode: 200 | 404 = 200): Response {
    if (!enabled) {
      return new Response('Not Found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
    return new Response(Bun.file(indexPath), {
      status: statusCode,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' },
    });
  }

  const serveIndex = ({ path, status }: Context) => {
    if (path === '/api' || path.startsWith('/api/')) {
      return status(404, { error: 'Not found', code: 'NOT_FOUND' });
    }
    return indexResponse(200);
  };

  // Must be mounted last. Single-segment paths belong to /:code, which falls back to indexResponse.
  const plugin = new Elysia({ name: 'infra.spa', seed: distDir })
    .use(assets)
    .get('/', serveIndex, { detail: { hide: true } })
    .get('/*', serveIndex, { detail: { hide: true } });

  return { plugin, indexResponse, enabled };
}

const appSpa = await createSpa({
  distDir: resolve(import.meta.dir, '../../../dist'),
  production: env.NODE_ENV === 'production',
});

export const spa = appSpa.plugin;
export const spaIndexResponse = appSpa.indexResponse;
