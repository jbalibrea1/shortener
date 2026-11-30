import { describe, expect, test } from 'bun:test';
import { RESERVED_PATHS, SHORT_CODE_URL_REGEX_SOURCE } from '@/lib/reserved-paths';

const shortCodeUrl = new RegExp(SHORT_CODE_URL_REGEX_SOURCE);

describe('SHORT_CODE_URL_REGEX_SOURCE', () => {
  test.each(['/abcd', '/aB3_-xY', '/abc1234?utm_source=x', '/abcdefghijklmnop'])(
    'matches short code url %s',
    (url) => {
      expect(shortCodeUrl.test(url)).toBe(true);
    },
  );

  test.each(RESERVED_PATHS.map((path) => `/${path}`))('does not match reserved path %s', (url) => {
    expect(shortCodeUrl.test(url)).toBe(false);
  });

  test.each([
    '/',
    '/abc',
    '/abcdefghijklmnopq',
    '/dashboard/links',
    '/login?redirect=%2Fdashboard',
    '/src/main.tsx',
    '/favicon.svg',
    '/@vite/client',
    '/no-existe-route-xyz',
  ])('does not match %s', (url) => {
    expect(shortCodeUrl.test(url)).toBe(false);
  });

  test('a reserved word is only excluded as the whole segment', () => {
    expect(shortCodeUrl.test('/loginx')).toBe(true);
    expect(shortCodeUrl.test('/adminpanel')).toBe(true);
  });
});
