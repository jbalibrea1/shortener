import { describe, expect, test } from 'bun:test';
import type { MetadataStatus } from '@/domains/links/link-metadata.shared';
import {
  MetadataBlockedError,
  MetadataHttpError,
  type PageMetadata,
  UnsafeTargetError,
} from '@/domains/links/metadata';
import {
  decodeLegacyJob,
  drainLegacyQueue,
  encodeDelayedJob,
  fromMetadataFields,
  isTransientMetadataError,
  type LegacyDrainDeps,
  MAX_METADATA_ATTEMPTS,
  type MetadataJob,
  type MetadataJobDeps,
  type MetadataPatch,
  metadataPatch,
  processMetadataJob,
  retryDelayMs,
  toMetadataFields,
} from '@/domains/links/metadata-job';
import { parseBackfillArgs } from '../../scripts/backfill-metadata';

const LINK = '11111111-1111-4111-8111-111111111111';
const NOW = 1_800_000_000_000;

function job(overrides: Partial<MetadataJob> = {}): MetadataJob {
  return { linkId: LINK, url: 'https://example.com/', attempt: 1, ...overrides };
}

function withCode(code: string, name = 'Error'): Error {
  const err = new Error(code);
  err.name = name;
  return Object.assign(err, { code });
}

function fakeDeps(overrides: Partial<MetadataJobDeps> = {}) {
  const saved: MetadataPatch[] = [];
  const statuses: MetadataStatus[] = [];
  const fetched: string[] = [];
  const deps: MetadataJobDeps = {
    linkExists: async () => true,
    fetchMetadata: async (url) => {
      fetched.push(url);
      return { title: 'T', description: 'D', image: 'https://example.com/i.png' };
    },
    saveMetadata: async (_id, patch, status) => {
      saved.push(patch);
      statuses.push(status);
      return true;
    },
    now: () => NOW,
    random: () => 0.5,
    ...overrides,
  };
  return { deps, saved, statuses, fetched };
}

describe('stream encoding', () => {
  test('round-trips a job', () => {
    expect(fromMetadataFields(toMetadataFields(job({ attempt: 3 })))).toEqual(job({ attempt: 3 }));
  });

  test('a missing attempt means the first one', () => {
    expect(fromMetadataFields(['link_id', LINK, 'url', 'https://example.com/'])).toEqual(job());
  });

  test('rejects malformed entries', () => {
    expect(fromMetadataFields([])).toBeNull();
    expect(fromMetadataFields(['link_id', 'nope', 'url', 'https://example.com/'])).toBeNull();
    expect(fromMetadataFields(['link_id', LINK, 'url', ''])).toBeNull();
    expect(fromMetadataFields([...toMetadataFields(job()).slice(0, 4), 'attempt', '0'])).toBeNull();
    expect(
      fromMetadataFields([...toMetadataFields(job()).slice(0, 4), 'attempt', '99']),
    ).toBeNull();
  });

  test('delayed members use the stream field names', () => {
    expect(JSON.parse(encodeDelayedJob(job({ attempt: 2 })))).toEqual({
      link_id: LINK,
      url: 'https://example.com/',
      attempt: '2',
    });
  });
});

describe('isTransientMetadataError', () => {
  test.each([
    ['timeout (AbortSignal)', new DOMException('timed out', 'TimeoutError')],
    ['timeout (withTimeout)', withCode('', 'TimeoutError')],
    ['connection refused', Object.assign(new TypeError('ECONNREFUSED'), { code: 'ECONNREFUSED' })],
    ['connection reset', Object.assign(new TypeError('ECONNRESET'), { code: 'ECONNRESET' })],
    ['DNS try again', withCode('EAI_AGAIN', 'DNSException')],
    ['HTTP 500', new MetadataHttpError(500)],
    ['HTTP 503', new MetadataHttpError(503)],
    ['HTTP 429', new MetadataHttpError(429)],
    ['HTTP 408', new MetadataHttpError(408)],
    ['unknown error', new Error('boom')],
  ])('%s is transient', (_label, err) => {
    expect(isTransientMetadataError(err)).toBe(true);
  });

  test.each([
    ['SSRF guard', new UnsafeTargetError('private')],
    ['HTTP 404', new MetadataHttpError(404)],
    ['HTTP 403', new MetadataHttpError(403)],
    ['HTTP 410', new MetadataHttpError(410)],
    ['unknown host', withCode('ENOTFOUND', 'DNSException')],
    ['invalid URL', Object.assign(new TypeError('Invalid URL'), { code: 'ERR_INVALID_URL' })],
    ['expired certificate', withCode('CERT_HAS_EXPIRED')],
    ['self-signed certificate', withCode('DEPTH_ZERO_SELF_SIGNED_CERT')],
    ['certificate name mismatch', withCode('ERR_TLS_CERT_ALTNAME_INVALID')],
  ])('%s is permanent', (_label, err) => {
    expect(isTransientMetadataError(err)).toBe(false);
  });
});

describe('retryDelayMs', () => {
  const noJitter = () => 0.5;

  test('grows x4 from 15 s', () => {
    const err = new Error('x');
    expect([1, 2, 3, 4].map((attempt) => retryDelayMs(attempt, err, noJitter))).toEqual([
      15_000, 60_000, 240_000, 960_000,
    ]);
  });

  test('jitter stays within +-20 %', () => {
    const err = new Error('x');
    expect(retryDelayMs(2, err, () => 0)).toBe(48_000);
    expect(retryDelayMs(2, err, () => 1)).toBe(72_000);
  });

  test('is capped at one hour', () => {
    expect(retryDelayMs(10, new Error('x'), noJitter)).toBe(60 * 60 * 1000);
  });

  test('honours a longer Retry-After, within the cap', () => {
    expect(retryDelayMs(1, new MetadataHttpError(429, 120), noJitter)).toBe(120_000);
    expect(retryDelayMs(3, new MetadataHttpError(503, 5), noJitter)).toBe(240_000);
    expect(retryDelayMs(1, new MetadataHttpError(429, 999_999), noJitter)).toBe(3_600_000);
  });
});

describe('metadataPatch', () => {
  test('keeps only the fields that were found', () => {
    const metadata: PageMetadata = { title: 'Hello', description: null, image: '  ' };
    expect(metadataPatch(metadata)).toEqual({ title: 'Hello' });
  });

  test('an empty scrape yields an empty patch (nothing is nulled out)', () => {
    expect(metadataPatch({ title: null, description: null, image: null })).toEqual({});
  });

  test('strips NUL, which Postgres text rejects', () => {
    expect(metadataPatch({ title: 'a\u0000b', description: '\u0000', image: null })).toEqual({
      title: 'ab',
    });
  });
});

describe('processMetadataJob', () => {
  test('stores the scraped fields', async () => {
    const { deps, saved, statuses } = fakeDeps();
    expect(await processMetadataJob(job(), deps)).toEqual({
      kind: 'updated',
      fields: ['title', 'description', 'image'],
    });
    expect(saved).toEqual([{ title: 'T', description: 'D', image: 'https://example.com/i.png' }]);
    expect(statuses).toEqual(['ok']);
  });

  test('is idempotent: running it twice applies the same patch', async () => {
    const { deps, saved } = fakeDeps();
    await processMetadataJob(job(), deps);
    await processMetadataJob(job(), deps);
    expect(saved[0]).toEqual(saved[1] ?? {});
  });

  test('records "none" without touching fields when the scrape found nothing', async () => {
    const { deps, saved, statuses } = fakeDeps({
      fetchMetadata: async () => ({ title: null, description: null, image: null }),
    });
    expect(await processMetadataJob(job(), deps)).toEqual({
      kind: 'skipped',
      reason: 'no-metadata',
    });
    expect(saved).toEqual([{}]);
    expect(statuses).toEqual(['none']);
  });

  test('anti-bot walls and 401/403 are recorded as "blocked" and never retried', async () => {
    for (const err of [
      new MetadataBlockedError('bunny'),
      new MetadataHttpError(403),
      new MetadataHttpError(401),
    ]) {
      const { deps, statuses } = fakeDeps({
        fetchMetadata: async () => {
          throw err;
        },
      });
      const outcome = await processMetadataJob(job(), deps);
      expect(outcome).toMatchObject({ kind: 'skipped', reason: 'blocked' });
      expect(statuses).toEqual(['blocked']);
    }
  });

  test('other permanent failures are recorded as "none"', async () => {
    const { deps, statuses } = fakeDeps({
      fetchMetadata: async () => {
        throw new MetadataHttpError(404);
      },
    });
    expect(await processMetadataJob(job(), deps)).toMatchObject({
      kind: 'skipped',
      reason: 'permanent-error',
    });
    expect(statuses).toEqual(['none']);
  });

  test('retries leave the status pending', async () => {
    const { deps, statuses } = fakeDeps({
      fetchMetadata: async () => {
        throw new MetadataHttpError(503);
      },
    });
    expect((await processMetadataJob(job(), deps)).kind).toBe('retry');
    expect(statuses).toEqual([]);
  });

  test('a page without metadata (non-HTML) is skipped', async () => {
    const { deps } = fakeDeps({ fetchMetadata: async () => null });
    expect((await processMetadataJob(job(), deps)).kind).toBe('skipped');
  });

  test('deleted links are not fetched', async () => {
    const { deps, fetched } = fakeDeps({ linkExists: async () => false });
    expect(await processMetadataJob(job(), deps)).toEqual({
      kind: 'skipped',
      reason: 'link-missing',
    });
    expect(fetched).toEqual([]);
  });

  test('a link deleted during the fetch is skipped', async () => {
    const { deps } = fakeDeps({ saveMetadata: async () => false });
    expect(await processMetadataJob(job(), deps)).toEqual({
      kind: 'skipped',
      reason: 'link-missing',
    });
  });

  test('transient failures schedule the next attempt with backoff', async () => {
    const { deps } = fakeDeps({
      fetchMetadata: async () => {
        throw new MetadataHttpError(503);
      },
    });
    expect(await processMetadataJob(job({ attempt: 2 }), deps)).toEqual({
      kind: 'retry',
      next: job({ attempt: 3 }),
      notBefore: NOW + 60_000,
      error: 'MetadataHttpError: HTTP 503',
    });
  });

  test('permanent failures are not retried', async () => {
    const { deps } = fakeDeps({
      fetchMetadata: async () => {
        throw new UnsafeTargetError('Target resolves to a non-public address');
      },
    });
    expect(await processMetadataJob(job(), deps)).toEqual({
      kind: 'skipped',
      reason: 'permanent-error',
      error: 'UnsafeTargetError: Target resolves to a non-public address',
    });
  });

  test(`dead-letters after ${MAX_METADATA_ATTEMPTS} attempts`, async () => {
    const { deps, statuses } = fakeDeps({
      fetchMetadata: async () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      },
    });
    const outcomes: string[] = [];
    let current: MetadataJob | null = job();
    while (current) {
      const outcome = await processMetadataJob(current, deps);
      outcomes.push(outcome.kind);
      current = outcome.kind === 'retry' ? outcome.next : null;
    }
    expect(outcomes).toEqual(['retry', 'retry', 'retry', 'retry', 'dead']);
    expect(statuses).toEqual(['none']);
  });

  test('database outages propagate (entry stays pending), bad data is dead-lettered', async () => {
    const outage = fakeDeps({
      saveMetadata: async () => {
        throw new Error('Connection closed');
      },
    });
    await expect(processMetadataJob(job(), outage.deps)).rejects.toThrow('Connection closed');

    const poison = fakeDeps({
      saveMetadata: async () => {
        throw Object.assign(new Error('invalid byte sequence'), { errno: '22021' });
      },
    });
    expect((await processMetadataJob(job(), poison.deps)).kind).toBe('dead');
  });
});

describe('drainLegacyQueue', () => {
  function legacyList(items: string[], failEnqueueAt = -1) {
    const list = [...items];
    const enqueued: MetadataJob[] = [];
    const deps: LegacyDrainDeps = {
      pop: async () => list.shift() ?? null,
      enqueue: async (item) => {
        if (enqueued.length === failEnqueueAt) throw new Error('redis down');
        enqueued.push(item);
      },
      restore: async (raw) => {
        list.unshift(raw);
      },
    };
    return { list, enqueued, deps };
  }

  const legacy = (url: string) => JSON.stringify({ linkId: LINK, url });

  test('moves every valid job as a first attempt and drops malformed ones', async () => {
    const { list, enqueued, deps } = legacyList([
      legacy('https://a.example/'),
      'not json',
      JSON.stringify({ linkId: 'x', url: 'https://b.example/' }),
      legacy('https://c.example/'),
    ]);
    expect(await drainLegacyQueue(deps)).toEqual({ moved: 2, invalid: 2 });
    expect(enqueued).toEqual([
      job({ url: 'https://a.example/' }),
      job({ url: 'https://c.example/' }),
    ]);
    expect(list).toEqual([]);
  });

  test('an enqueue failure restores the item and stops', async () => {
    const { list, deps } = legacyList(
      [legacy('https://a.example/'), legacy('https://b.example/')],
      1,
    );
    await expect(drainLegacyQueue(deps)).rejects.toThrow('redis down');
    expect(list).toEqual([legacy('https://b.example/')]);
  });

  test('decodeLegacyJob reads the old payload', () => {
    expect(decodeLegacyJob(legacy('https://a.example/'))).toEqual(
      job({ url: 'https://a.example/' }),
    );
    expect(decodeLegacyJob('null')).toBeNull();
  });
});

describe('parseBackfillArgs', () => {
  test('defaults and flags', () => {
    expect(parseBackfillArgs([])).toEqual({ ok: true, args: { limit: 500, dryRun: false } });
    expect(parseBackfillArgs(['--limit=20', '--dry-run'])).toEqual({
      ok: true,
      args: { limit: 20, dryRun: true },
    });
  });

  test('rejects bad input', () => {
    expect(parseBackfillArgs(['--limit=0']).ok).toBe(false);
    expect(parseBackfillArgs(['--limit=100000']).ok).toBe(false);
    expect(parseBackfillArgs(['--force']).ok).toBe(false);
  });
});
