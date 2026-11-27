import { describe, expect, test } from 'bun:test';
import { isAllowedOrigin, type OriginCheckInput } from '@/api/infra/origin-check';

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
