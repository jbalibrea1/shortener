import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { CONTENT_SECURITY_POLICY, createSecurityHeaders } from '@/api/infra/security-headers';
import { createSpa } from '@/api/infra/spa';

const BASE = 'http://localhost:3000';
const INDEX_HTML = '<!doctype html><title>fixture</title><div id="root"></div>';
const ASSET_JS = 'console.log("fixture");';

let distDir = '';

beforeAll(() => {
  distDir = mkdtempSync(join(tmpdir(), 'shortener-spa-'));
  mkdirSync(join(distDir, 'assets'));
  writeFileSync(join(distDir, 'index.html'), INDEX_HTML);
  writeFileSync(join(distDir, 'assets', 'app-abc123.js'), ASSET_JS);
  writeFileSync(join(distDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
});

afterAll(() => {
  if (distDir) rmSync(distDir, { recursive: true, force: true });
});

/** Production-like app: headers (HSTS on), the fixture SPA and an /api route. */
async function productionApp() {
  const spa = await createSpa({ distDir, production: true });
  const app = new Elysia()
    .use(createSecurityHeaders(true))
    .get('/api/ping', () => ({ ok: true }))
    .use(spa.plugin);
  return { app, spa };
}

const get = (app: { handle(request: Request): Promise<Response> }, path: string) =>
  app.handle(new Request(`${BASE}${path}`));

describe('createSpa (production, fixture dist/)', () => {
  test('serves index.html for / and multi-segment client routes, uncached', async () => {
    const { app } = await productionApp();
    for (const path of ['/', '/dashboard/links', '/dashboard/links/abcd123']) {
      const res = await get(app, path);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      expect(res.headers.get('cache-control')).toBe('no-cache');
      expect(await res.text()).toBe(INDEX_HTML);
    }
  });

  test('serves static assets from dist/', async () => {
    const { app } = await productionApp();
    const res = await get(app, '/assets/app-abc123.js');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(ASSET_JS);
    expect((await get(app, '/favicon.svg')).status).toBe(200);
  });

  test('unknown /api paths are a JSON 404, not the SPA shell', async () => {
    const { app } = await productionApp();
    const res = await get(app, '/api/nope/deeper');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  test('indexResponse keeps the requested status (404 for unknown codes)', async () => {
    const { spa } = await productionApp();
    expect(spa.enabled).toBe(true);
    const res = spa.indexResponse(404);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe(INDEX_HTML);
  });

  test('security headers, HSTS included, on the shell, assets and API', async () => {
    const { app } = await productionApp();
    for (const path of ['/', '/dashboard/links', '/assets/app-abc123.js', '/api/ping']) {
      const res = await get(app, path);
      expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('strict-transport-security')).toContain('max-age=');
    }
  });
});

describe('createSpa (disabled)', () => {
  test('outside production: plain-text 404 even when dist/ exists', async () => {
    const spa = await createSpa({ distDir, production: false });
    expect(spa.enabled).toBe(false);
    const res = spa.indexResponse(200);
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/plain');
  });

  test('production without a build: disabled instead of crashing', async () => {
    const spa = await createSpa({ distDir: join(distDir, 'missing'), production: true });
    expect(spa.enabled).toBe(false);
    expect(spa.indexResponse(200).status).toBe(404);
  });
});
