import { describe, expect, test } from 'bun:test';
import {
  dedupeInFlight,
  safeRedirect,
  unauthorizedRedirect,
  validateAuthSearch,
} from '@/domains/auth/auth-guards';

describe('safeRedirect', () => {
  test.each([
    ['/dashboard', '/dashboard'],
    ['/dashboard/links/abc?days=7#top', '/dashboard/links/abc?days=7#top'],
    ['/', '/'],
  ])('accepts same-origin path %p', (value, expected) => {
    expect(safeRedirect(value)).toBe(expected);
  });

  test.each([
    ['//evil.com'],
    ['/\\evil.com'],
    ['https://evil.com'],
    ['javascript:alert(1)'],
    ['dashboard'],
    [''],
    [42],
    [null],
    [undefined],
    [['/dashboard']],
  ])('rejects %p', (value) => {
    expect(safeRedirect(value)).toBeUndefined();
  });
});

describe('validateAuthSearch', () => {
  test('keeps a safe redirect', () => {
    expect(validateAuthSearch({ redirect: '/dashboard' })).toEqual({ redirect: '/dashboard' });
  });

  test('drops unsafe or missing redirects', () => {
    expect(validateAuthSearch({ redirect: '//evil.com' })).toEqual({});
    expect(validateAuthSearch({})).toEqual({});
  });
});

describe('unauthorizedRedirect', () => {
  test.each([
    ['/dashboard', { redirect: '/dashboard' }],
    ['/dashboard/links/abc?days=7', { redirect: '/dashboard/links/abc?days=7' }],
    ['/admin', { redirect: '/admin' }],
    ['/', { redirect: '/' }],
    ['/login-help', { redirect: '/login-help' }],
  ])('%p -> %j', (href, expected) => {
    expect(unauthorizedRedirect(href)).toEqual(expected);
  });

  test.each([
    ['/login'],
    ['/login?redirect=%2Fdashboard'],
    ['/login/'],
    ['/register'],
    ['/register#form'],
  ])('returns null on auth page %p', (href) => {
    expect(unauthorizedRedirect(href)).toBeNull();
  });

  test('omits an unsafe current href', () => {
    expect(unauthorizedRedirect('//evil.com')).toEqual({});
  });
});

describe('dedupeInFlight', () => {
  test('runs the task once while it is in flight', async () => {
    let runs = 0;
    let finish = () => {};
    const run = dedupeInFlight(() => {
      runs += 1;
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    });

    const calls = [run(), run(), run()];
    expect(runs).toBe(1);
    finish();
    await Promise.all(calls);
    expect(runs).toBe(1);
  });

  test('runs again once the previous run settled, even if it failed', async () => {
    let runs = 0;
    const run = dedupeInFlight(async () => {
      runs += 1;
      if (runs === 1) throw new Error('navigation failed');
    });

    await expect(run()).rejects.toThrow('navigation failed');
    await run();
    expect(runs).toBe(2);
  });
});
