import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import {
  createRateLimitPlugin,
  type RateLimitStore,
  rateLimitBucket,
  rateLimitIpSubject,
} from '@/api/infra/rate-limit';

const RULE = { name: 'test', windowSec: 60, ip: 2, user: 3 };

describe('rateLimitBucket', () => {
  test('keys by user when authenticated, by IP otherwise', () => {
    expect(rateLimitBucket(RULE, 'u1', '1.2.3.4')).toEqual({ key: 'rl:test:u:u1', limit: 3 });
    expect(rateLimitBucket(RULE, null, '1.2.3.4')).toEqual({ key: 'rl:test:ip:1.2.3.4', limit: 2 });
  });

  test('no limit for that kind of caller, or no IP, means not limited', () => {
    expect(rateLimitBucket({ name: 'a', windowSec: 60, user: 1 }, null, '1.2.3.4')).toBeNull();
    expect(rateLimitBucket({ name: 'a', windowSec: 60, ip: 1 }, 'u1', '1.2.3.4')).toBeNull();
    expect(rateLimitBucket(RULE, null, null)).toBeNull();
  });
});

describe('rateLimitIpSubject', () => {
  test('IPv4 (and IPv4-mapped IPv6) is keyed per address', () => {
    expect(rateLimitIpSubject('198.51.100.7')).toBe('198.51.100.7');
    expect(rateLimitIpSubject('::ffff:198.51.100.7')).toBe('198.51.100.7');
  });

  test('IPv6 is keyed by its /64', () => {
    expect(rateLimitIpSubject('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(rateLimitIpSubject('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64');
    expect(rateLimitIpSubject('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64');
    expect(rateLimitIpSubject('::1')).toBe('::/64');
  });

  test('addresses rotating inside one /64 share a bucket, other /64s do not', () => {
    const key = (ip: string) => rateLimitBucket(RULE, null, ip)?.key;
    expect(key('2001:db8:1:2::1')).toBe('rl:test:ip:2001:db8:1:2::/64');
    expect(key('2001:db8:1:2:ffff::9')).toBe(key('2001:db8:1:2::1'));
    expect(key('2001:db8:1:3::1')).not.toBe(key('2001:db8:1:2::1'));
  });
});

/** In-memory twin of the Redis fixed window. */
function memoryStore(): { store: RateLimitStore; keys: string[] } {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  const store: RateLimitStore = async (key, windowSec, limit) => {
    keys.push(key);
    const count = (counts.get(key) ?? 0) + 1;
    counts.set(key, count);
    return count <= limit
      ? { allowed: true, retryAfter: null }
      : { allowed: false, retryAfter: windowSec };
  };
  return { store, keys };
}

function buildApp(store: RateLimitStore) {
  // Stand-in for authPlugin: `x-user` header -> resolved user.
  const fakeAuth = new Elysia({ name: 'fake-auth' }).macro({
    optionalAuth: {
      resolve({ request }) {
        const id = request.headers.get('x-user');
        return { user: id ? { id } : null };
      },
    },
  });
  // app.handle has no socket: a fixed client IP so IP-keyed rules apply.
  return new Elysia()
    .use(fakeAuth)
    .use(createRateLimitPlugin(store, () => '198.51.100.1'))
    .get('/x', () => 'ok', { optionalAuth: true, rateLimit: RULE });
}

const call = (app: ReturnType<typeof buildApp>, user?: string) =>
  app.handle(new Request('http://localhost/x', { headers: user ? { 'x-user': user } : {} }));

describe('rateLimit macro', () => {
  test('429 with Retry-After and RATE_LIMITED past the IP limit', async () => {
    const { store, keys } = memoryStore();
    const app = buildApp(store);
    expect((await call(app)).status).toBe(200);
    expect((await call(app)).status).toBe(200);
    const limited = await call(app);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('60');
    expect(await limited.json()).toEqual({ error: 'Too many requests', code: 'RATE_LIMITED' });
    expect(keys[0]).toBe('rl:test:ip:198.51.100.1');
  });

  test('authenticated users get their own, larger budget', async () => {
    const { store, keys } = memoryStore();
    const app = buildApp(store);
    const statuses = [];
    for (let i = 0; i < 4; i++) statuses.push((await call(app, 'u1')).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    expect(keys.every((key) => key === 'rl:test:u:u1')).toBe(true);
  });

  test('fails open when the store errors', async () => {
    const app = buildApp(async () => {
      throw new Error('redis down');
    });
    for (let i = 0; i < 5; i++) expect((await call(app)).status).toBe(200);
  });
});
