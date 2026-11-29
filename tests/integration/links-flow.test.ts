import { afterAll, describe, expect, test } from 'bun:test';
import { Value } from '@sinclair/typebox/value';
import { t } from 'elysia';
import { app } from '@/app';
import { closeDb } from '@/db';
import { closeRedis, connectRedis } from '@/lib/redis';

// Runs against real Postgres + Redis (INTEGRATION_DATABASE_URL / INTEGRATION_REDIS_URL, migrated).
// Writes test users and links: point it at a disposable or dev database only.
const BASE = 'http://localhost:3000';
const ORIGIN = { origin: BASE };

await connectRedis();

afterAll(async () => {
  closeRedis();
  await closeDb();
});

const json = (method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.handle(
    new Request(`${BASE}${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...ORIGIN, ...headers },
      body: JSON.stringify(body),
    }),
  );

async function signUp(): Promise<string> {
  const email = `it-${crypto.randomUUID()}@test.local`;
  const res = await json('POST', '/api/auth/sign-up/email', {
    name: 'Integration',
    email,
    password: 'Password123!',
  });
  expect(res.status).toBe(200);
  const cookie = res.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  expect(cookie).toContain('session_token');
  return cookie;
}

const CreatedBody = t.Object({ code: t.String() });

describe('links flow (Postgres + Redis)', () => {
  test('anonymous create -> 302 redirect', async () => {
    const created = await json('POST', '/api/links', { url: 'https://example.com/it-anon' });
    expect(created.status).toBe(201);
    const { code } = Value.Parse(CreatedBody, await created.json());

    const res = await app.handle(new Request(`${BASE}/${code}`, { redirect: 'manual' }));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://example.com/it-anon');
    // Redirects carry only the base headers.
    expect(res.headers.get('content-security-policy')).toBeNull();
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  test('owner deletes a link: it 404s and the cache is invalidated', async () => {
    const cookie = await signUp();
    const created = await json(
      'POST',
      '/api/links',
      { url: 'https://example.com/it-own' },
      { cookie },
    );
    expect(created.status).toBe(201);
    const { code } = Value.Parse(CreatedBody, await created.json());

    // Warm the cache, then delete.
    expect((await app.handle(new Request(`${BASE}/${code}`))).status).toBe(302);

    const foreign = await signUp();
    const notMine = await app.handle(
      new Request(`${BASE}/api/links/${code}`, {
        method: 'DELETE',
        headers: { ...ORIGIN, cookie: foreign },
      }),
    );
    expect(notMine.status).toBe(404);

    const deleted = await app.handle(
      new Request(`${BASE}/api/links/${code}`, {
        method: 'DELETE',
        headers: { ...ORIGIN, cookie },
      }),
    );
    expect(deleted.status).toBe(200);

    const gone = await app.handle(new Request(`${BASE}/${code}`));
    expect(gone.status).toBe(404);
  });

  test('cross-origin delete with a valid session is rejected', async () => {
    const cookie = await signUp();
    const res = await app.handle(
      new Request(`${BASE}/api/links/abcdef`, {
        method: 'DELETE',
        headers: { origin: 'https://evil.example', cookie },
      }),
    );
    expect(res.status).toBe(403);
  });

  test('non-admin gets 403 on admin routes', async () => {
    const cookie = await signUp();
    const res = await app.handle(new Request(`${BASE}/api/admin/links`, { headers: { cookie } }));
    expect(res.status).toBe(403);
  });
});
