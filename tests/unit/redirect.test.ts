import { describe, expect, test } from 'bun:test';
import type { ClickEvent } from '@/domains/analytics/click-event';
import {
  GONE_CACHE_MARKER,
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

interface SetupOptions {
  db?: Record<string, LinkTarget>;
  cacheFails?: boolean;
  /** Redis down for the click limit only: it must fail open. */
  limitFails?: boolean;
  /** Runs while the Postgres lookup is in flight, to interleave concurrent writers. */
  duringFind?: (store: Map<string, { value: string; ttl: number }>) => void;
}

function setup(options: SetupOptions = {}) {
  const store = new Map<string, { value: string; ttl: number }>();
  const published: ClickEvent[] = [];
  const dbCalls: string[] = [];
  const errors: string[] = [];
  const hits = new Map<string, number>();

  const deps: RedirectDeps = {
    cache: {
      get: async (key) => {
        if (options.cacheFails) throw new Error('redis down');
        return store.get(key)?.value ?? null;
      },
      // Mirrors SET ... EX ttl [NX].
      set: async (key, value, ttl, mode) => {
        if (options.cacheFails) throw new Error('redis down');
        if (mode === 'if-absent' && store.has(key)) return;
        store.set(key, { value, ttl });
      },
    },
    findLink: async (code) => {
      dbCalls.push(code);
      const found = options.db?.[code] ?? null;
      options.duringFind?.(store);
      return found;
    },
    publishClick: (event) => published.push(event),
    isBot: (ua) => ua?.includes('Googlebot') ?? false,
    // Mirrors the Lua script: counter seeded from totalClicks, `consume` false only checks.
    claimClick: async (code, link, consume) => {
      if (options.limitFails) return true;
      const used = hits.get(code) ?? link.totalClicks ?? 0;
      if (used >= (link.maxClicks ?? 0)) return false;
      if (consume) hits.set(code, used + 1);
      return true;
    },
    onError: (message) => errors.push(message),
    now: () => 1_000,
  };

  return { deps, store, published, dbCalls, errors, hits };
}

const request = (code: string, userAgent: string | null = 'Mozilla/5.0') => ({
  code,
  ip: '203.0.113.9',
  userAgent,
  referrer: 'https://t.co/x',
});

describe('handleRedirect', () => {
  test('paused link returns gone, caches gone marker, and publishes no click', async () => {
    const { deps, store, published } = setup({
      db: { abcd123: { ...LINK, isActive: false } },
    });

    expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'gone' });
    expect(store.get('link:abcd123')).toEqual({
      value: GONE_CACHE_MARKER,
      ttl: NEGATIVE_CACHE_TTL_SECONDS,
    });
    expect(published).toHaveLength(0);
  });

  test('expired link returns gone and future expiry caps cache TTL', async () => {
    const expired = setup({ db: { abcd123: { ...LINK, expiresAtMs: 500 } } });
    expect(await handleRedirect(request('abcd123'), expired.deps)).toEqual({ kind: 'gone' });
    expect(expired.published).toHaveLength(0);

    const soon = setup({ db: { abcd123: { ...LINK, expiresAtMs: 31_000 } } });
    expect(await handleRedirect(request('abcd123'), soon.deps)).toEqual({
      kind: 'redirect',
      url: LINK.url,
    });
    expect(soon.store.get('link:abcd123')?.ttl).toBe(30);
  });

  test('cached gone marker returns gone without hitting Postgres', async () => {
    const { deps, store, dbCalls } = setup();
    store.set('link:abcd123', { value: GONE_CACHE_MARKER, ttl: 60 });

    expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'gone' });
    expect(dbCalls).toEqual([]);
  });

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
    expect(store.get('link:abcd123')?.value).toBe(JSON.stringify(LINK));
  });
});

describe('cache fill ordering', () => {
  // Plays the role of invalidateLinkCache: plain SET of the marker, always wins.
  const deleteLink = (store: Map<string, { value: string; ttl: number }>) =>
    store.set('link:abcd123', { value: NEGATIVE_CACHE_MARKER, ttl: NEGATIVE_CACHE_TTL_SECONDS });

  test('a stale Postgres read cannot overwrite the marker of a deletion that landed meanwhile', async () => {
    // The lookup still sees the link, but it is deleted (and invalidated) before the fill.
    const { deps, store } = setup({ db: { abcd123: LINK }, duringFind: deleteLink });

    expect(await handleRedirect(request('abcd123'), deps)).toEqual({
      kind: 'redirect',
      url: LINK.url,
    });
    expect(store.get('link:abcd123')?.value).toBe(NEGATIVE_CACHE_MARKER);
    expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'not-found' });
  });

  test('a deletion after the fill replaces the cached link', async () => {
    const { deps, store } = setup({ db: { abcd123: LINK } });
    await handleRedirect(request('abcd123'), deps);
    expect(store.get('link:abcd123')?.value).toBe(JSON.stringify(LINK));

    deleteLink(store);
    expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'not-found' });
  });

  test('a stale miss does not overwrite a link cached by a fresher read', async () => {
    // Request A sees no link; meanwhile the link is created and request B caches it.
    const { deps, store } = setup({
      duringFind: (cache) =>
        cache.set('link:abcd123', { value: JSON.stringify(LINK), ttl: LINK_CACHE_TTL_SECONDS }),
    });

    expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'not-found' });
    expect(store.get('link:abcd123')?.value).toBe(JSON.stringify(LINK));
  });
});

describe('redirect rate limit', () => {
  const limitedAfter = (allowed: number) => {
    let calls = 0;
    const admit = async () => {
      calls += 1;
      return calls > allowed ? 42 : null;
    };
    return { admit, calls: () => calls };
  };

  test('over the limit: 429 outcome, no Postgres lookup and no click', async () => {
    const { deps, dbCalls, published } = setup({ db: { abcd123: LINK } });
    const outcome = await handleRedirect({ ...request('abcd123'), admit: async () => 30 }, deps);
    expect(outcome).toEqual({ kind: 'rate-limited', retryAfterSec: 30 });
    expect(dbCalls).toEqual([]);
    expect(published).toEqual([]);
  });

  test('within the limit the redirect proceeds', async () => {
    const { deps } = setup({ db: { abcd123: LINK } });
    const limiter = limitedAfter(1);
    const req = { ...request('abcd123'), admit: limiter.admit };
    expect((await handleRedirect(req, deps)).kind).toBe('redirect');
    expect((await handleRedirect(req, deps)).kind).toBe('rate-limited');
  });

  test('SPA paths never spend a rate-limit hit', async () => {
    const { deps } = setup();
    const limiter = limitedAfter(0);
    for (const code of ['login', 'dashboard', 'abc']) {
      const outcome = await handleRedirect({ ...request(code), admit: limiter.admit }, deps);
      expect(outcome).toEqual({ kind: 'not-a-code' });
    }
    expect(limiter.calls()).toBe(0);
  });

  test('runs concurrently with the cache read', async () => {
    const order: string[] = [];
    const { deps, store } = setup();
    store.set('link:abcd123', { value: JSON.stringify(LINK), ttl: 1 });
    const get = deps.cache.get;
    deps.cache.get = async (key) => {
      order.push('cache:start');
      const value = await get(key);
      order.push('cache:end');
      return value;
    };
    const admit = async () => {
      order.push('limit:start');
      await Bun.sleep(5);
      order.push('limit:end');
      return null;
    };
    expect((await handleRedirect({ ...request('abcd123'), admit }, deps)).kind).toBe('redirect');
    // Both started before either finished.
    expect(order.slice(0, 2).sort()).toEqual(['cache:start', 'limit:start']);
  });

  test('a rejecting admission fails open', async () => {
    const { deps } = setup({ db: { abcd123: LINK } });
    const admit = async (): Promise<number | null> => {
      throw new Error('redis down');
    };
    expect((await handleRedirect({ ...request('abcd123'), admit }, deps)).kind).toBe('redirect');
  });

  describe('click limit', () => {
    const limited = (maxClicks: number, totalClicks = 0): LinkTarget => ({
      ...LINK,
      maxClicks,
      totalClicks,
    });

    test('a single-use link redirects once, then is gone (also from the cache)', async () => {
      const { deps, published } = setup({ db: { abcd123: limited(1) } });

      expect((await handleRedirect(request('abcd123'), deps)).kind).toBe('redirect');
      expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'gone' });
      expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'gone' });
      expect(published).toHaveLength(1);
    });

    test('the counter starts from the clicks the link already has', async () => {
      const { deps } = setup({ db: { abcd123: limited(5, 4) } });

      expect((await handleRedirect(request('abcd123'), deps)).kind).toBe('redirect');
      expect(await handleRedirect(request('abcd123'), deps)).toEqual({ kind: 'gone' });
    });

    test('bots do not use up a click but cannot pass an exhausted link', async () => {
      const { deps, hits, published } = setup({ db: { abcd123: limited(1) } });
      const bot = request('abcd123', 'Googlebot/2.1');

      expect((await handleRedirect(bot, deps)).kind).toBe('redirect');
      expect(hits.get('abcd123')).toBeUndefined();
      expect((await handleRedirect(request('abcd123'), deps)).kind).toBe('redirect');
      expect(await handleRedirect(bot, deps)).toEqual({ kind: 'gone' });
      expect(published).toHaveLength(1);
    });

    test('fails open when the limit store is down', async () => {
      const { deps } = setup({ db: { abcd123: limited(1) }, limitFails: true });

      expect((await handleRedirect(request('abcd123'), deps)).kind).toBe('redirect');
      expect((await handleRedirect(request('abcd123'), deps)).kind).toBe('redirect');
    });

    test('unlimited links never call the limit store', async () => {
      const { deps, hits } = setup({ db: { abcd123: LINK } });
      await handleRedirect(request('abcd123'), deps);
      expect(hits.size).toBe(0);
    });
  });
});
