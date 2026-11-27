import { describe, expect, test } from 'bun:test';
import { parseUserAgent } from '@/domains/analytics/ua';
import { isValidLinkCode } from '@/domains/links/link-code';
import { checkDestinationUrl } from '@/domains/links/url-safety';
import {
  COUNTRIES,
  createVisitors,
  enrichSeedClicks,
  planStreamClicks,
  USER_AGENTS,
  weekdayFactor,
} from '../../scripts/seed/seed-clicks';
import { SEED_LINKS, SEED_USERS } from '../../scripts/seed/seed-fixtures';
import {
  checkSeedTarget,
  isLocalDatabaseHost,
  parseSeedArgs,
  seedPassword,
} from '../../scripts/seed/seed-guard';
import { createRng, hashSeed, pickWeighted } from '../../scripts/seed/seed-random';

const DAY_MS = 24 * 60 * 60 * 1000;
const LINK_ID = '00000000-0000-4000-8000-000000000001';

describe('seed guard', () => {
  test.each(['localhost', '127.0.0.1', '::1', '[::1]', 'postgres', 'db', 'LOCALHOST'])(
    '%s is local',
    (host) => expect(isLocalDatabaseHost(host)).toBe(true),
  );

  test.each(['db.example.com', '10.0.0.5', '127.0.0.2', 'postgres.prod.internal', ''])(
    '%s is not local',
    (host) => expect(isLocalDatabaseHost(host)).toBe(false),
  );

  test('refuses production even with --force', () => {
    const result = checkSeedTarget({
      nodeEnv: 'production',
      databaseUrl: 'postgres://u:p@localhost:5432/db',
      force: true,
    });
    expect(result.ok).toBe(false);
  });

  test('refuses a remote host unless forced', () => {
    const input = { nodeEnv: 'development', databaseUrl: 'postgres://u:secret@db.example.com/app' };
    expect(checkSeedTarget({ ...input, force: false }).ok).toBe(false);
    const forced = checkSeedTarget({ ...input, force: true });
    expect(forced.ok && forced.target.local).toBe(false);
  });

  test('refuses a missing or malformed DATABASE_URL', () => {
    expect(checkSeedTarget({ nodeEnv: undefined, databaseUrl: undefined, force: false }).ok).toBe(
      false,
    );
    expect(checkSeedTarget({ nodeEnv: undefined, databaseUrl: 'nope', force: false }).ok).toBe(
      false,
    );
  });

  test('describes the target without the password', () => {
    const result = checkSeedTarget({
      nodeEnv: 'development',
      databaseUrl: 'postgres://shortener:s3cr3t@localhost:5434/shortener',
      force: false,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.target.label).toBe('shortener@localhost:5434/shortener');
    expect(result.target.label).not.toContain('s3cr3t');
  });

  test('parses flags and rejects unknown ones', () => {
    expect(parseSeedArgs([])).toEqual({ ok: true, args: { force: false, resetClicks: false } });
    expect(parseSeedArgs(['--reset-clicks', '--force'])).toEqual({
      ok: true,
      args: { force: true, resetClicks: true },
    });
    expect(parseSeedArgs(['--prod']).ok).toBe(false);
  });

  test('seed passwords default and respect Better Auth limits', () => {
    expect(seedPassword(undefined, 'Password123!')).toBe('Password123!');
    expect(seedPassword('', 'Password123!')).toBe('Password123!');
    expect(seedPassword('another-pass', 'Password123!')).toBe('another-pass');
    expect(() => seedPassword('short', 'Password123!')).toThrow();
  });
});

describe('seed random', () => {
  test('same seed, same sequence, values in [0, 1)', () => {
    const a = createRng(42);
    const b = createRng(42);
    const values = Array.from({ length: 1_000 }, () => a());
    expect(values).toEqual(Array.from({ length: 1_000 }, () => b()));
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(createRng(43)()).not.toBe(values[0]);
  });

  test('hashSeed is stable and differs per input', () => {
    expect(hashSeed('demo001')).toBe(hashSeed('demo001'));
    expect(hashSeed('demo001')).not.toBe(hashSeed('demo002'));
  });

  test('pickWeighted follows the weights', () => {
    const rng = createRng(7);
    const counts = { a: 0, b: 0, never: 0 };
    const items = [
      { value: 'a' as const, weight: 3 },
      { value: 'b' as const, weight: 1 },
      { value: 'never' as const, weight: 0 },
    ];
    for (let i = 0; i < 4_000; i++) counts[pickWeighted(rng, items)] += 1;
    expect(counts.never).toBe(0);
    expect(counts.a / counts.b).toBeGreaterThan(2.5);
    expect(counts.a / counts.b).toBeLessThan(3.5);
    expect(() => pickWeighted(rng, [])).toThrow();
  });
});

describe('seed fixtures', () => {
  test('codes are valid, unique and URLs pass the link rules', () => {
    const codes = SEED_LINKS.map((link) => link.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const link of SEED_LINKS) {
      expect(isValidLinkCode(link.code)).toBe(true);
      expect(checkDestinationUrl(link.url, { blockedHosts: ['localhost'] }).ok).toBe(true);
      // Clicks are generated after creation and must survive the 90-day retention.
      expect(link.daysAgo).toBeLessThan(89);
    }
  });

  test('the demo account has a dozen links and the empty account none', () => {
    expect(SEED_LINKS.filter((link) => link.owner === 'user')).toHaveLength(12);
    expect(SEED_LINKS.filter((link) => link.owner === 'admin')).toHaveLength(3);
    expect(SEED_LINKS.filter((link) => link.owner === null)).toHaveLength(2);
    expect(SEED_USERS.map((seed) => seed.email)).toContain('empty@test.local');
  });
});

describe('seed clicks', () => {
  const visitors = createVisitors(300);
  const now = Date.parse('2026-11-28T12:00:00Z');
  const from = now - 80 * DAY_MS;
  const plan = () =>
    planStreamClicks({ code: 'demo001', linkId: LINK_ID, count: 600, from, to: now, visitors });

  test('user agents parse to the bowser names they declare', () => {
    for (const { value } of USER_AGENTS) {
      expect(parseUserAgent(value.ua)).toEqual(value.expected);
    }
  });

  test('visitors use documentation IPs and known countries', () => {
    const countries = new Set(COUNTRIES.map((item) => item.value.country));
    for (const visitor of visitors) {
      expect(visitor.ip.startsWith('2001:db8::')).toBe(true);
      expect(countries.has(visitor.geo.country)).toBe(true);
    }
  });

  test('exact count, in the window, deterministic seed stream ids', () => {
    const clicks = plan();
    expect(clicks).toHaveLength(600);
    expect(clicks).toEqual(plan());
    expect(new Set(clicks.map((click) => click.streamId)).size).toBe(600);
    expect(clicks[0]?.streamId).toBe('seed:demo001:1');
    for (const click of clicks) {
      expect(click.event.ts).toBeGreaterThanOrEqual(from);
      expect(click.event.ts).toBeLessThanOrEqual(now);
      expect(click.event.linkId).toBe(LINK_ID);
    }
  });

  test('weekdays get more traffic than weekends', () => {
    expect(weekdayFactor(Date.parse('2026-11-25T00:00:00Z'))).toBe(1); // Wednesday
    expect(weekdayFactor(Date.parse('2026-11-29T00:00:00Z'))).toBeLessThan(1); // Sunday

    const perDay = new Map<number, number>();
    for (const click of plan()) {
      const weekday = new Date(click.event.ts).getUTCDay();
      perDay.set(weekday, (perDay.get(weekday) ?? 0) + 1);
    }
    const weekend = ((perDay.get(0) ?? 0) + (perDay.get(6) ?? 0)) / 2;
    const weekdays = [1, 2, 3, 4, 5].reduce((sum, day) => sum + (perDay.get(day) ?? 0), 0) / 5;
    expect(weekdays).toBeGreaterThan(weekend);
  });

  test('a short window and zero count are handled', () => {
    expect(
      planStreamClicks({ code: 'demo011', linkId: LINK_ID, count: 0, from, to: now, visitors }),
    ).toEqual([]);
    const recent = planStreamClicks({
      code: 'demo011',
      linkId: LINK_ID,
      count: 12,
      from: now - 2 * 60 * 60 * 1000,
      to: now,
      visitors,
    });
    expect(recent).toHaveLength(12);
    expect(recent.every((click) => click.event.ts >= now - 2 * 60 * 60 * 1000)).toBe(true);
  });

  test('enrichment uses the worker pipeline: hosts, bowser names, visitor hashes', () => {
    const enriched = enrichSeedClicks(plan(), visitors);
    const referrers = new Set(enriched.map((click) => click.referrerHost));
    expect(referrers.has(null)).toBe(true);
    expect(referrers.has('google.com')).toBe(true);
    expect(referrers.has('news.ycombinator.com')).toBe(true);
    const browsers = new Set(enriched.map((click) => click.browser));
    expect(browsers.has('Chrome')).toBe(true);
    expect(browsers.has('Microsoft Edge')).toBe(true);
    for (const click of enriched) {
      expect(click.streamId.startsWith('seed:demo001:')).toBe(true);
      expect(click.visitorHash).toHaveLength(32);
      expect(['desktop', 'mobile', 'tablet']).toContain(click.device ?? '');
    }
  });
});
