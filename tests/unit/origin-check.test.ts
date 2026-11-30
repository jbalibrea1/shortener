import { describe, expect, test } from 'bun:test';
import { isAllowedOrigin, type OriginCheckInput } from '@/api/infra/origin-check';
import { buildAppOrigins } from '@/lib/app-origins';

const ALLOWED = ['https://sho.rt'];

const input = (overrides: Partial<OriginCheckInput>): OriginCheckInput => ({
  method: 'POST',
  path: '/api/links',
  origin: null,
  referer: null,
  hasCookie: false,
  ...overrides,
});

describe('isAllowedOrigin', () => {
  test('same origin passes, cross origin and "null" are rejected', () => {
    expect(isAllowedOrigin(input({ origin: 'https://sho.rt' }), ALLOWED)).toBe(true);
    expect(isAllowedOrigin(input({ origin: 'https://evil.example' }), ALLOWED)).toBe(false);
    expect(isAllowedOrigin(input({ origin: 'null' }), ALLOWED)).toBe(false);
  });

  test('falls back to the Referer origin', () => {
    expect(isAllowedOrigin(input({ referer: 'https://sho.rt/dashboard?x=1' }), ALLOWED)).toBe(true);
    expect(isAllowedOrigin(input({ referer: 'https://evil.example/' }), ALLOWED)).toBe(false);
    expect(isAllowedOrigin(input({ referer: 'not a url' }), ALLOWED)).toBe(false);
  });

  test('missing both: only allowed without cookies', () => {
    expect(isAllowedOrigin(input({}), ALLOWED)).toBe(true);
    expect(isAllowedOrigin(input({ hasCookie: true }), ALLOWED)).toBe(false);
  });

  test('safe methods, non-API paths and Better Auth are not guarded', () => {
    const evil = { origin: 'https://evil.example', hasCookie: true };
    expect(isAllowedOrigin(input({ ...evil, method: 'GET' }), ALLOWED)).toBe(true);
    expect(isAllowedOrigin(input({ ...evil, path: '/abcd' }), ALLOWED)).toBe(true);
    expect(isAllowedOrigin(input({ ...evil, path: '/api/auth/sign-in/email' }), ALLOWED)).toBe(
      true,
    );
    expect(
      isAllowedOrigin(input({ ...evil, method: 'DELETE', path: '/api/admin/links/abcd' }), ALLOWED),
    ).toBe(false);
  });
});

describe('production origin list', () => {
  const production = buildAppOrigins({
    NODE_ENV: 'production',
    PUBLIC_BASE_URL: 'https://sho.rt/',
    BETTER_AUTH_URL: 'https://sho.rt',
  });

  test('is only the public origin: no Vite dev server, no duplicates', () => {
    expect(production).toEqual(['https://sho.rt']);
  });

  test('outside production the Vite dev origins are added', () => {
    const dev = buildAppOrigins({
      NODE_ENV: 'development',
      PUBLIC_BASE_URL: 'http://localhost:3000',
      BETTER_AUTH_URL: 'http://localhost:3000',
    });
    expect(dev).toContain('http://localhost:5173');
    expect(dev).toContain('http://127.0.0.1:5173');
  });

  test('rejects the Vite origins and accepts the public one', () => {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://sho.rt']) {
      expect(isAllowedOrigin(input({ origin, hasCookie: true }), production)).toBe(false);
    }
    expect(isAllowedOrigin(input({ origin: 'https://sho.rt', hasCookie: true }), production)).toBe(
      true,
    );
    expect(
      isAllowedOrigin(
        input({ referer: 'http://localhost:5173/dashboard', hasCookie: true }),
        production,
      ),
    ).toBe(false);
  });
});
