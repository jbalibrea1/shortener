import { describe, expect, test } from 'bun:test';
import { inboundRequestIdHeader, pickRequestId } from '@/api/infra/request-log';
import {
  baseSecurityHeaders,
  CONTENT_SECURITY_POLICY,
  stripDocumentSecurityHeaders,
} from '@/api/infra/security-headers';
import { app } from '@/app';

// Drives the real app without a socket. Only paths that never reach Postgres or Redis (they
// point at a closed port under the unit-test preload, tests/setup/test-env.ts).
const BASE = 'http://localhost:3000';

const postLink = (body: string, headers: Record<string, string> = {}) =>
  app.handle(
    new Request(`${BASE}/api/links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body,
    }),
  );

describe('security headers', () => {
  test('are set on API errors, with CSP and without HSTS outside production', async () => {
    const res = await app.handle(new Request(`${BASE}/api/does-not-exist`));
    expect(res.status).toBe(404);
    expect(res.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(res.headers.get('permissions-policy')).toContain('camera=()');
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });

  test('HSTS only in production', () => {
    expect(baseSecurityHeaders(true)['strict-transport-security']).toContain('max-age=');
    expect(baseSecurityHeaders(false)).not.toHaveProperty('strict-transport-security');
  });

  test('CSP has no unsafe script sources', () => {
    expect(CONTENT_SECURITY_POLICY).toContain("script-src 'self';");
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-eval');
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'none'");
  });

  test('redirects keep only the base headers', () => {
    const headers: Record<string, unknown> = {
      'x-content-type-options': 'nosniff',
      'content-security-policy': CONTENT_SECURITY_POLICY,
      'x-frame-options': 'DENY',
      location: '/x',
    };
    stripDocumentSecurityHeaders(headers);
    expect(Object.keys(headers).sort()).toEqual(['location', 'x-content-type-options']);
  });
});

describe('request id', () => {
  test('generated per request and echoed; inbound ignored without a trusted proxy', async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/does-not-exist`, { headers: { 'x-request-id': 'forged' } }),
    );
    const id = res.headers.get('x-request-id');
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('pickRequestId trusts only valid ids from trusted proxies', () => {
    expect(pickRequestId('abc-123', true)).toBe('abc-123');
    expect(pickRequestId('abc-123', false)).not.toBe('abc-123');
    expect(pickRequestId('bad id\n', true)).not.toBe('bad id\n');
    expect(pickRequestId('x'.repeat(200), true)).toHaveLength(36);
  });

  test('behind an edge the inbound id comes from cf-ray, never X-Request-Id', () => {
    expect(inboundRequestIdHeader('')).toBe('x-request-id');
    expect(inboundRequestIdHeader('cf-connecting-ip')).toBe('cf-ray');
    expect(pickRequestId('8f1a2b3c4d5e6f70-MAD', true)).toBe('8f1a2b3c4d5e6f70-MAD');
    expect(pickRequestId('8f1a2b3c4d5e6f70-MAD', false)).toHaveLength(36);
    expect(pickRequestId(null, true)).toHaveLength(36);
  });
});

describe('error shape', () => {
  test('unknown /api GET is a JSON 404', async () => {
    const res = await app.handle(new Request(`${BASE}/api/nope`));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  test('unknown /api POST is a JSON 404', async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/nope`, { method: 'POST', headers: { origin: BASE } }),
    );
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' });
  });

  test('schema violations are 400 VALIDATION with details and no echoed values', async () => {
    const res = await postLink(JSON.stringify({ url: 42, secret: 'hunter2' }), { origin: BASE });
    expect(res.status).toBe(400);
    const body: unknown = await res.json();
    expect(body).toMatchObject({ error: 'Invalid request', code: 'VALIDATION' });
    expect(JSON.stringify(body)).not.toContain('hunter2');
  });

  test('malformed JSON is 400 PARSE', async () => {
    const res = await postLink('{"url":', { origin: BASE });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Malformed request body', code: 'PARSE' });
  });
});

describe('origin check', () => {
  test('cross-origin POST /api/links is 403 BAD_ORIGIN before anything else runs', async () => {
    const res = await postLink('{"url":', { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: 'Cross-origin request rejected',
      code: 'BAD_ORIGIN',
    });
    expect(res.headers.get('x-request-id')).not.toBeNull();
  });

  test('cookie-bearing mutation without Origin/Referer is rejected', async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/links/abcd`, {
        method: 'DELETE',
        headers: { cookie: 'shortener.session_token=x' },
      }),
    );
    expect(res.status).toBe(403);
  });

  test('cross-origin admin DELETE is rejected', async () => {
    const res = await app.handle(
      new Request(`${BASE}/api/admin/links/abcd`, {
        method: 'DELETE',
        headers: { referer: 'https://evil.example/page' },
      }),
    );
    expect(res.status).toBe(403);
  });

  test('anonymous client without Origin and cookies passes the check', async () => {
    const res = await postLink('{"url":');
    expect(res.status).toBe(400);
  });

  test('the Vite dev origin is accepted outside production', async () => {
    const res = await postLink('{"url":', { origin: 'http://localhost:5173' });
    expect(res.status).toBe(400);
  });
  test('POST /api/links rejects anonymous customCode with 401 and invalid customCode with 400', async () => {
    const unauth = await postLink(
      JSON.stringify({ url: 'https://example.com', customCode: 'my-alias' }),
    );
    expect(unauth.status).toBe(401);

    const invalid = await postLink(
      JSON.stringify({ url: 'https://example.com', customCode: 'bad' }),
    );
    expect(invalid.status).toBe(400);
  });
});

describe('auth providers', () => {
  test('GET /api/auth-providers returns 200 with empty list when no OAuth env vars are set', async () => {
    const res = await app.handle(new Request(`${BASE}/api/auth-providers`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ providers: [] });
  });
});
