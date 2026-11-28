import type { RedisClient } from 'bun';
import { parseStreamEntries, type StreamEntry, toEntries } from '@/domains/analytics/ingest';
import {
  encodeDelayedJob,
  LEGACY_METADATA_QUEUE,
  type LegacyDrainDeps,
  METADATA_DEAD_STREAM,
  METADATA_DEAD_STREAM_MAX_LEN,
  METADATA_DELAYED,
  METADATA_GROUP,
  METADATA_STREAM,
  METADATA_STREAM_MAX_LEN,
  type MetadataJob,
  toMetadataFields,
} from '@/domains/links/metadata-job';
import { logger } from '@/lib/logger';
import { redis } from '@/lib/redis';
import { withTimeout } from '@/lib/timeout';

const log = logger.child({ domain: 'links' });

const BLOCK_MS = 1_000;
/**
 * Pending entries idle this long are taken over (from a crashed worker, or our own after a
 * database error). Well above a job's time budget, so live jobs are never stolen.
 */
const CLAIM_MIN_IDLE_MS = 30_000;
const PROMOTE_BATCH = 100;
/** Same budget and cap as the click publish: enqueueing must never slow link creation down. */
const ENQUEUE_TIMEOUT_MS = 1_000;
const MAX_PENDING_ENQUEUES = 1_000;
let pendingEnqueues = 0;

function xaddArgs(job: MetadataJob): string[] {
  return [
    METADATA_STREAM,
    'MAXLEN',
    '~',
    String(METADATA_STREAM_MAX_LEN),
    '*',
    ...toMetadataFields(job),
  ];
}

// ---------------------------------------------------------------------------------------------
// Producer (request path)
// ---------------------------------------------------------------------------------------------

/**
 * Fire-and-forget XADD of a first attempt. Never throws and is never awaited by link creation:
 * metadata is cosmetic, and a link without it can be backfilled (`bun run metadata:backfill`).
 */
export function enqueueMetadataJob(linkId: string, url: string): void {
  if (pendingEnqueues >= MAX_PENDING_ENQUEUES) {
    log.warn('Metadata job dropped: too many pending enqueues', { linkId });
    return;
  }
  pendingEnqueues += 1;
  const command = redis.send('XADD', xaddArgs({ linkId, url, attempt: 1 }));
  // The counter follows the command itself (not the timeout) so stuck commands stay counted.
  const release = () => {
    pendingEnqueues -= 1;
  };
  void command.then(release, release);
  withTimeout(command, ENQUEUE_TIMEOUT_MS, 'redis metadata enqueue').catch((err: unknown) =>
    log.warn('Failed to enqueue metadata job', { err, linkId }),
  );
}

/** Awaited XADD, for the worker (legacy drain) and the backfill script. */
export async function addMetadataJob(client: RedisClient, job: MetadataJob): Promise<void> {
  await client.send('XADD', xaddArgs(job));
}

// ---------------------------------------------------------------------------------------------
// Consumer (worker). Reads use their own client: XREADGROUP BLOCK holds the connection.
// ---------------------------------------------------------------------------------------------

export async function ensureMetadataGroup(client: RedisClient): Promise<void> {
  try {
    // From the start: jobs enqueued before the group existed are not lost.
    await client.send('XGROUP', ['CREATE', METADATA_STREAM, METADATA_GROUP, '0', 'MKSTREAM']);
  } catch (err) {
    if (err instanceof Error && err.message.includes('BUSYGROUP')) return;
    throw err;
  }
}

/** New entries for `consumer`, blocking up to 1 s. */
export async function readMetadataJobs(
  client: RedisClient,
  consumer: string,
  count: number,
): Promise<StreamEntry[]> {
  const reply: unknown = await client.send('XREADGROUP', [
    'GROUP',
    METADATA_GROUP,
    consumer,
    'COUNT',
    String(count),
    'BLOCK',
    String(BLOCK_MS),
    'STREAMS',
    METADATA_STREAM,
    '>',
  ]);
  return parseStreamEntries(reply, METADATA_STREAM);
}

/** Takes over up to `count` entries pending for longer than CLAIM_MIN_IDLE_MS. */
export async function claimStaleMetadataJobs(
  client: RedisClient,
  consumer: string,
  count: number,
): Promise<StreamEntry[]> {
  const reply: unknown = await client.send('XAUTOCLAIM', [
    METADATA_STREAM,
    METADATA_GROUP,
    consumer,
    String(CLAIM_MIN_IDLE_MS),
    '0-0',
    'COUNT',
    String(count),
  ]);
  return Array.isArray(reply) ? toEntries(reply[1]) : [];
}

export async function ackMetadataJob(client: RedisClient, id: string): Promise<void> {
  await client.send('XACK', [METADATA_STREAM, METADATA_GROUP, id]);
}

// Schedule + ack in one script: a crash can neither lose the retry nor leave both copies.
const RETRY_SCRIPT = `
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[2])
return redis.call('XACK', KEYS[2], ARGV[3], ARGV[4])
`;

export async function scheduleMetadataRetry(
  client: RedisClient,
  id: string,
  next: MetadataJob,
  notBefore: number,
): Promise<void> {
  await client.send('EVAL', [
    RETRY_SCRIPT,
    '2',
    METADATA_DELAYED,
    METADATA_STREAM,
    String(notBefore),
    encodeDelayedJob(next),
    METADATA_GROUP,
    id,
  ]);
}

const DEAD_LETTER_SCRIPT = `
redis.call('XADD', KEYS[1], 'MAXLEN', '~', ARGV[1], '*',
  'link_id', ARGV[2], 'url', ARGV[3], 'attempt', ARGV[4], 'source_id', ARGV[5], 'error', ARGV[6])
return redis.call('XACK', KEYS[2], ARGV[7], ARGV[5])
`;

export async function deadLetterMetadataJob(
  client: RedisClient,
  id: string,
  job: MetadataJob,
  error: string,
): Promise<void> {
  await client.send('EVAL', [
    DEAD_LETTER_SCRIPT,
    '2',
    METADATA_DEAD_STREAM,
    METADATA_STREAM,
    String(METADATA_DEAD_STREAM_MAX_LEN),
    job.linkId,
    job.url,
    String(job.attempt),
    id,
    error,
    METADATA_GROUP,
  ]);
}

// Atomic per call, so several workers promoting at once never duplicate or drop a job.
const PROMOTE_SCRIPT = `
local due = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, tonumber(ARGV[2]))
local moved = 0
for _, member in ipairs(due) do
  local ok, job = pcall(cjson.decode, member)
  if ok and type(job) == 'table' and type(job.link_id) == 'string' and type(job.url) == 'string' then
    redis.call('XADD', KEYS[2], 'MAXLEN', '~', ARGV[3], '*',
      'link_id', job.link_id, 'url', job.url, 'attempt', tostring(job.attempt or '1'))
    moved = moved + 1
  end
  redis.call('ZREM', KEYS[1], member)
end
return moved
`;

/** Moves due retries from the delayed ZSET back to the stream; returns how many moved. */
export async function promoteDueMetadataRetries(client: RedisClient, now: number): Promise<number> {
  const reply: unknown = await client.send('EVAL', [
    PROMOTE_SCRIPT,
    '2',
    METADATA_DELAYED,
    METADATA_STREAM,
    String(now),
    String(PROMOTE_BATCH),
    String(METADATA_STREAM_MAX_LEN),
  ]);
  return Number(reply) || 0;
}

/** The old list queue: LPUSH producer, so the oldest item is at the right end. */
export function legacyQueueDeps(client: RedisClient): LegacyDrainDeps {
  return {
    pop: async () => {
      const raw: unknown = await client.send('RPOP', [LEGACY_METADATA_QUEUE]);
      return typeof raw === 'string' ? raw : null;
    },
    enqueue: (job) => addMetadataJob(client, job),
    restore: async (raw) => {
      await client.send('RPUSH', [LEGACY_METADATA_QUEUE, raw]);
    },
  };
}
