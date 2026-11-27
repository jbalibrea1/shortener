import { describe, expect, test } from 'bun:test';
import type { ClickEvent } from '@/domains/analytics/click-event';
import {
  handleRedirect,
  LINK_CACHE_TTL_SECONDS,
  type LinkTarget,
  NEGATIVE_CACHE_MARKER,
  NEGATIVE_CACHE_TTL_SECONDS,
  type RedirectDeps,
} from '@/domains/redirect/redirect';

const LINK: LinkTarget = {
  id: '11111111-1111-4111-8111-111111111111',
  url: 'https://example.com/',
};

function setup(options: { db?: Record<string, LinkTarget>; cacheFails?: boolean } = {}) {
  const store = new Map<string, { value: string; ttl: number }>();
  const published: ClickEvent[] = [];
  const dbCalls: string[] = [];
  const errors: string[] = [];

  const deps: RedirectDeps = {
    cache: {
      get: async (key) => {
        if (options.cacheFails) throw new Error('redis down');
        return store.get(key)?.value ?? null;
      },
      set: async (key, value, ttl) => {
        if (options.cacheFails) throw new Error('redis down');
        store.set(key, { value, ttl });
      },
    },
    findLink: async (code) => {
      dbCalls.push(code);
      return options.db?.[code] ?? null;
    },
    publishClick: (event) => published.push(event),
    isBot: (ua) => ua?.includes('Googlebot') ?? false,
    onError: (message) => errors.push(message),
    now: () => 1_000,
  };

  return { deps, store, published, dbCalls, errors };
}

const request = (code: string, userAgent: string | null = 'Mozilla/5.0') => ({
  code,
  ip: '203.0.113.9',
  userAgent,
  referrer: 'https://t.co/x',
});

describe('handleRedirect', () => {
  test('cache miss: reads Postgres, caches for 24h, publishes the click', async () => {
    const { deps, store, published, dbCalls } = setup({ db: { abcd123: LINK } });

    expect(await handleRedirect(request('abcd123'), deps)).toEqual({
      kind: 'redirect',
      url: LINK.url,
    });
    expect(dbCalls).toEqual(['abcd123']);
    expect(store.get('link:abcd123')).toEqual({
      value: JSON.stringify(LINK),
      ttl: LINK_CACHE_TTL_SECONDS,
    });
    expect(published).toEqual([
      {
        linkId: LINK.id,
        ts: 1_000,
        ip: '203.0.113.9',
        ua: 'Mozilla/5.0',
        referrer: 'https://t.co/x',
      },
    ]);
  });

  test('cache hit never touches Postgres', async () => {
    const { deps, store, dbCalls } = setup();
    store.set('link:abcd123', { value: JSON.stringify(LINK), ttl: 1 });

    expect(await handleRedirect(request('abcd123'), deps)).toEqual({
      kind: 'redirect',
      url: LINK.url,
    });
    expect(dbCalls).toEqual([]);
  });

  test('unknown codes are negative-cached for 60s', async () => {
    const { deps, store, dbCalls, published } = setup();

    expect(await handleRedirect(request('nope123'), deps)).toEqual({ kind: 'not-found' });
    expect(store.get('link:nope123')).toEqual({
      value: NEGATIVE_CACHE_MARKER,
      ttl: NEGATIVE_CACHE_TTL_SECONDS,
    });

    expect(await handleRedirect(request('nope123'), deps)).toEqual({ kind: 'not-found' });
    expect(dbCalls).toEqual(['nope123']);
    expect(published).toEqual([]);
  });

  test('reserved and malformed paths are left to the SPA without lookups', async () => {
    const { deps, dbCalls } = setup();
    for (const code of ['login', 'Dashboard', 'abc', 'favicon.svg']) {
      expect(await handleRedirect(request(code), deps)).toEqual({ kind: 'not-a-code' });
    }
    expect(dbCalls).toEqual([]);
  });

  test('bots are redirected but not counted', async () => {
    const { deps, published } = setup({ db: { abcd123: LINK } });
    const outcome = await handleRedirect(request('abcd123', 'Googlebot/2.1'), deps);
    expect(outcome.kind).toBe('redirect');
    expect(published).toEqual([]);
  });

  test('Redis failures degrade to Postgres instead of failing the redirect', async () => {
    const { deps, errors } = setup({ db: { abcd123: LINK }, cacheFails: true });
    expect(await handleRedirect(request('abcd123'), deps)).toEqual({
      kind: 'redirect',
      url: LINK.url,
    });
    await Bun.sleep(0);
    expect(errors).toEqual(['Link cache read failed', 'Link cache write failed']);
  });

  test('corrupt cache entries are treated as a miss', async () => {
    const { deps, store, dbCalls } = setup({ db: { abcd123: LINK } });
    store.set('link:abcd123', { value: '{not json', ttl: 1 });
    expect(await handleRedirect(request('abcd123'), deps)).toEqual({
      kind: 'redirect',
      url: LINK.url,
    });
    expect(dbCalls).toEqual(['abcd123']);
  });
});
