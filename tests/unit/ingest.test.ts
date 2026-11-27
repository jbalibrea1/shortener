import { describe, expect, test } from 'bun:test';
import { type ClickEvent, fromStreamFields, toStreamFields } from '@/domains/analytics/click-event';
import {
  aggregateClicks,
  DeliveryTracker,
  decodeEntries,
  type EnrichDeps,
  type EnrichedClick,
  enrichClick,
  isPoisonError,
  parseStreamEntries,
  referrerHost,
} from '@/domains/analytics/ingest';

const LINK_A = '11111111-1111-4111-8111-111111111111';
const LINK_B = '22222222-2222-4222-8222-222222222222';

function click(overrides: Partial<EnrichedClick> = {}): EnrichedClick {
  return {
    streamId: '1-0',
    linkId: LINK_A,
    ts: new Date('2026-11-27T10:00:00Z'),
    country: 'ES',
    city: 'Madrid',
    browser: 'Firefox',
    os: 'Linux',
    device: 'desktop',
    referrerHost: 'news.ycombinator.com',
    visitorHash: 'h',
    ...overrides,
  };
}

describe('aggregateClicks', () => {
  test('collapses a batch into one row per key with summed clicks', () => {
    const batch = [
      click(),
      click({ ts: new Date('2026-11-27T23:59:59Z'), browser: 'Chrome' }),
      click({ ts: new Date('2026-11-28T00:00:01Z') }),
      click({ linkId: LINK_B, country: null, referrerHost: null }),
    ];

    const { totals, daily, dims } = aggregateClicks(batch);

    expect(totals).toEqual([
      { linkId: LINK_A, clicks: 3, lastClickAt: new Date('2026-11-28T00:00:01Z') },
      { linkId: LINK_B, clicks: 1, lastClickAt: new Date('2026-11-27T10:00:00Z') },
    ]);

    expect(daily).toEqual([
      { linkId: LINK_A, day: '2026-11-27', clicks: 2 },
      { linkId: LINK_A, day: '2026-11-28', clicks: 1 },
      { linkId: LINK_B, day: '2026-11-27', clicks: 1 },
    ]);

    const find = (linkId: string, day: string, dim: string, value: string) =>
      dims.find((d) => d.linkId === linkId && d.day === day && d.dim === dim && d.value === value)
        ?.clicks;

    expect(find(LINK_A, '2026-11-27', 'country', 'ES')).toBe(2);
    expect(find(LINK_A, '2026-11-27', 'browser', 'Firefox')).toBe(1);
    expect(find(LINK_A, '2026-11-27', 'browser', 'Chrome')).toBe(1);
    expect(find(LINK_B, '2026-11-27', 'country', 'unknown')).toBe(1);
    expect(find(LINK_B, '2026-11-27', 'referrer', 'direct')).toBe(1);

    // Every click contributes exactly once to each dimension.
    const perDim = (dim: string) =>
      dims.filter((d) => d.dim === dim).reduce((sum, d) => sum + d.clicks, 0);
    for (const dim of ['country', 'browser', 'os', 'device', 'referrer']) {
      expect(perDim(dim)).toBe(batch.length);
    }
  });

  test('empty batch yields no rows', () => {
    expect(aggregateClicks([])).toEqual({ totals: [], daily: [], dims: [] });
  });
});

describe('enrichClick', () => {
  const deps: EnrichDeps = {
    geo: (ip) => (ip ? { country: 'DE', city: 'Berlin' } : { country: null, city: null }),
    ua: () => ({ browser: 'Safari', os: 'iOS', device: 'mobile' }),
    salt: (day) => `salt-${day}`,
  };

  test('derives geo, UA, referrer host and a salted visitor hash', () => {
    const enriched = enrichClick(
      {
        streamId: '1700000000000-0',
        event: {
          linkId: LINK_A,
          ts: Date.parse('2026-11-27T10:00:00Z'),
          ip: '203.0.113.7',
          ua: 'Mozilla/5.0',
          referrer: 'https://www.Google.com/search?q=x',
        },
      },
      deps,
    );

    expect(enriched).toMatchObject({
      streamId: '1700000000000-0',
      country: 'DE',
      city: 'Berlin',
      browser: 'Safari',
      os: 'iOS',
      device: 'mobile',
      referrerHost: 'google.com',
    });
    expect(enriched.visitorHash).toMatch(/^[0-9a-f]{32}$/);
    expect(enriched).not.toHaveProperty('ip');
  });

  test('hash changes with the daily salt and is null without IP', () => {
    const base = { linkId: LINK_A, ip: '203.0.113.7', ua: null, referrer: null };
    const at = (event: ClickEvent) => enrichClick({ streamId: '1-0', event }, deps);
    const day1 = at({ ...base, ts: Date.parse('2026-11-27T10:00:00Z') });
    const day2 = at({ ...base, ts: Date.parse('2026-11-28T10:00:00Z') });
    expect(day1.visitorHash).not.toBe(day2.visitorHash);
    expect(at({ ...base, ip: null, ts: 1 }).visitorHash).toBeNull();
  });
});

describe('referrerHost', () => {
  test.each([
    ['https://www.example.com/a', 'example.com'],
    ['http://Sub.Example.org', 'sub.example.org'],
    ['android-app://com.slack', null],
    ['garbage', null],
    [null, null],
  ])('%p -> %p', (input, expected) => {
    expect(referrerHost(input)).toBe(expected);
  });
});

describe('click stream encoding', () => {
  test('round-trips through stream fields', () => {
    const event = { linkId: LINK_A, ts: 1_795_000_000_000, ip: '::1', ua: 'UA', referrer: null };
    expect(fromStreamFields(toStreamFields(event))).toEqual(event);
  });

  test.each([
    [['link_id', 'not-a-uuid', 'ts', '1']],
    [['link_id', LINK_A, 'ts', 'NaN']],
    [['link_id', LINK_A, 'ts', '-5']],
    // Finite but beyond the Date range: would make utcDay/toISOString throw downstream.
    [['link_id', LINK_A, 'ts', '1e20']],
    [['ts', '1']],
  ])('drops malformed entries %j', (fields) => {
    expect(fromStreamFields(fields)).toBeNull();
  });

  test('clips oversized user agents', () => {
    const fields = toStreamFields({
      linkId: LINK_A,
      ts: 1,
      ip: null,
      ua: 'x'.repeat(5000),
      referrer: null,
    });
    expect(fields[7]).toHaveLength(1024);
  });
});

describe('parseStreamEntries', () => {
  const entries = [
    ['1-0', ['link_id', LINK_A]],
    ['1-1', null],
  ];

  test('reads the RESP3 map shape returned by Bun', () => {
    expect(parseStreamEntries({ clicks: entries }, 'clicks')).toEqual([
      { id: '1-0', fields: ['link_id', LINK_A] },
      { id: '1-1', fields: [] },
    ]);
  });

  test('reads the RESP2 array shape', () => {
    expect(parseStreamEntries([['clicks', entries]], 'clicks')).toHaveLength(2);
  });

  test('null (BLOCK timeout) yields nothing', () => {
    expect(parseStreamEntries(null, 'clicks')).toEqual([]);
  });
});

describe('decodeEntries', () => {
  test('keeps the stream id of each click and counts malformed entries', () => {
    const good = toStreamFields({ linkId: LINK_A, ts: 1_000, ip: null, ua: null, referrer: null });
    const { clicks, invalid } = decodeEntries([
      { id: '5-0', fields: good },
      { id: '5-1', fields: ['link_id', LINK_A, 'ts', '1e20'] },
      { id: '5-2', fields: [] },
    ]);
    expect(clicks).toEqual([
      { streamId: '5-0', event: { linkId: LINK_A, ts: 1_000, ip: null, ua: null, referrer: null } },
    ]);
    expect(invalid).toBe(2);
  });
});

/** Shape of Bun's PostgresError: SQLSTATE in `errno`. */
function pgError(errno: string): Error {
  return Object.assign(new Error('pg'), { code: 'ERR_POSTGRES_SERVER_ERROR', errno });
}

describe('isPoisonError', () => {
  test.each([
    ['data exception', pgError('22007'), true],
    ['integrity violation', pgError('23503'), true],
    ['wrapped by drizzle', new Error('Failed query', { cause: pgError('22P02') }), true],
    ['invalid Date in our code', new RangeError('Invalid time value'), true],
    ['deadlock (retryable)', pgError('40P01'), false],
    [
      'connection lost',
      Object.assign(new Error('closed'), { code: 'ERR_POSTGRES_CONNECTION_CLOSED' }),
      false,
    ],
    ['redis down', new Error('Connection closed'), false],
    ['not an error', 'boom', false],
  ])('%s -> %p', (_, err, expected) => {
    expect(isPoisonError(err)).toBe(expected);
  });
});

describe('DeliveryTracker', () => {
  test('reports the limit on the Nth failure of the same id', () => {
    const tracker = new DeliveryTracker(3);
    expect(tracker.fail('1-0')).toBe(false);
    expect(tracker.fail('1-0')).toBe(false);
    expect(tracker.fail('2-0')).toBe(false);
    expect(tracker.fail('1-0')).toBe(true);
  });

  test('settled ids start over and are not retained', () => {
    const tracker = new DeliveryTracker(2);
    tracker.fail('1-0');
    tracker.settle(['1-0']);
    expect(tracker.size).toBe(0);
    expect(tracker.fail('1-0')).toBe(false);
  });
});
