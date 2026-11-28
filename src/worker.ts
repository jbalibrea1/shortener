import { hostname } from 'node:os';
import type { RedisClient } from 'bun';
import { closeDb } from '@/db';
import { utcDay } from '@/domains/analytics/analytics';
import {
  DeliveryTracker,
  decodeEntries,
  isPoisonError,
  type StreamEntry,
} from '@/domains/analytics/ingest';
import {
  ackClicks,
  acquireRetentionLock,
  claimStaleClicks,
  deadLetterClick,
  deleteExpiredClicksBatch,
  enrichEvents,
  ensureClickGroup,
  persistClicks,
  readClicks,
} from '@/domains/analytics/ingest.api';
import { metadataJobDeps } from '@/domains/links/links.api';
import {
  drainLegacyQueue,
  fromMetadataFields,
  processMetadataJob,
} from '@/domains/links/metadata-job';
import {
  ackMetadataJob,
  claimStaleMetadataJobs,
  deadLetterMetadataJob,
  ensureMetadataGroup,
  legacyQueueDeps,
  promoteDueMetadataRetries,
  readMetadataJobs,
  scheduleMetadataRetry,
} from '@/domains/links/metadata-queue.api';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { closeRedis, connectRedis, createRedisClient, redis } from '@/lib/redis';
import { registerShutdown } from '@/lib/shutdown';

const log = logger.child({ process: 'worker' });
const consumer = `${hostname()}-${process.pid}`;

const ERROR_BACKOFF_MS = 1_000;
const CLAIM_INTERVAL_MS = 60_000;
const RETENTION_CHECK_MS = 60 * 60 * 1000;
/** Scrapes in flight per worker: they mostly wait on remote servers. */
const METADATA_CONCURRENCY = 4;
const METADATA_CLAIM_INTERVAL_MS = 15_000;
const METADATA_PROMOTE_INTERVAL_MS = 1_000;
/**
 * Touched by the click loop after every successful iteration (at most every HEARTBEAT_MS). The
 * container healthcheck fails when it gets stale: the worker has no HTTP port to probe, and a
 * live process stuck on Redis/Postgres errors is not healthy. Fixed path (not os.tmpdir(), which
 * follows TMPDIR): it must match the worker healthcheck in docker-compose.yml exactly.
 */
const HEARTBEAT_FILE = '/tmp/shortener-worker.heartbeat';
const HEARTBEAT_MS = 10_000;

let stopping = false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------------------------

const deliveries = new DeliveryTracker();

/** Decodes, enriches and stores entries in one transaction; returns how many were new. */
async function storeEntries(entries: readonly StreamEntry[]): Promise<number> {
  const { clicks, invalid } = decodeEntries(entries);
  if (invalid > 0) log.warn('Dropped malformed click entries', { invalid });
  return persistClicks(await enrichEvents(clicks));
}

/**
 * A batch failed on its content (not infrastructure): store entries one by one so only the bad
 * ones are retried, and move those that keep failing to the dead-letter stream. Transient errors
 * are rethrown so the whole batch waits for the next retry.
 */
async function isolatePoisonEntries(client: RedisClient, entries: StreamEntry[]): Promise<void> {
  let retryLater = 0;
  for (const entry of entries) {
    try {
      await storeEntries([entry]);
      await ackClicks(client, [entry.id]);
      deliveries.settle([entry.id]);
    } catch (err) {
      if (!isPoisonError(err)) throw err;
      if (!deliveries.fail(entry.id)) {
        retryLater += 1;
        continue;
      }
      const reason = err instanceof Error ? err.name : 'unknown';
      await deadLetterClick(client, entry, reason);
      deliveries.settle([entry.id]);
      log.error('Click entry moved to dead-letter stream', { id: entry.id, err });
    }
  }
  if (retryLater > 0) throw new Error(`${retryLater} click entries failed, will retry`);
}

async function processClickEntries(client: RedisClient, entries: StreamEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const ids = entries.map((entry) => entry.id);
  try {
    const stored = await storeEntries(entries);
    log.debug('Click batch stored', { read: entries.length, stored });
  } catch (err) {
    if (!isPoisonError(err)) throw err;
    log.warn('Click batch rejected by the database, isolating entries', { err });
    await isolatePoisonEntries(client, entries);
    return;
  }
  // Ack everything read, including malformed entries and clicks of deleted links (dropped).
  // After commit: a crash in between redelivers the batch, which ON CONFLICT makes harmless.
  await ackClicks(client, ids);
  deliveries.settle(ids);
}

/**
 * Own error handling: a failed write (e.g. read-only /tmp) must not be mistaken for a failed click
 * batch, which would reset the consumer and re-read pending entries. The stale file then makes
 * the healthcheck report the problem.
 */
async function writeHeartbeat(now: number): Promise<void> {
  try {
    await Bun.write(HEARTBEAT_FILE, String(now));
  } catch (err) {
    log.warn('Worker heartbeat write failed', { file: HEARTBEAT_FILE, err });
  }
}

async function runClickConsumer(client: RedisClient): Promise<void> {
  // Our own pending entries first (unacked from a previous crash), then new ones.
  let from: '>' | '0' = '0';
  let lastClaim = 0;
  let groupReady = false;
  let lastHeartbeat = 0;

  while (!stopping) {
    try {
      if (!groupReady) {
        await ensureClickGroup(client);
        groupReady = true;
      }

      if (Date.now() - lastClaim >= CLAIM_INTERVAL_MS) {
        lastClaim = Date.now();
        await processClickEntries(client, await claimStaleClicks(client, consumer));
      }

      const entries = await readClicks(client, consumer, from);
      if (from === '0' && entries.length === 0) from = '>';
      await processClickEntries(client, entries);

      if (Date.now() - lastHeartbeat >= HEARTBEAT_MS) {
        lastHeartbeat = Date.now();
        await writeHeartbeat(lastHeartbeat);
      }
    } catch (err) {
      log.error('Click batch failed, retrying pending entries', { err });
      // Unacked entries stay in our pending list: re-read them after a pause. The group is
      // re-ensured too, in case Redis lost it (restart without persistence).
      from = '0';
      groupReady = false;
      await sleep(ERROR_BACKOFF_MS);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------------------------

/**
 * Runs one entry to completion and acks it according to the outcome, through `ops` (the reader
 * client is busy with XREADGROUP BLOCK). Never rejects: on an infrastructure error the entry is
 * left pending and gets claimed again once idle.
 */
async function handleMetadataEntry(ops: RedisClient, entry: StreamEntry): Promise<void> {
  const job = fromMetadataFields(entry.fields);
  try {
    if (!job) {
      log.warn('Dropped malformed metadata job', { id: entry.id });
      await ackMetadataJob(ops, entry.id);
      return;
    }
    const startedAt = Date.now();
    const outcome = await processMetadataJob(job, metadataJobDeps);
    const fields = { id: entry.id, linkId: job.linkId, attempt: job.attempt };
    const ms = Date.now() - startedAt;

    switch (outcome.kind) {
      case 'updated':
        await ackMetadataJob(ops, entry.id);
        log.info('Link metadata stored', { ...fields, fields: outcome.fields, ms });
        break;
      case 'skipped':
        await ackMetadataJob(ops, entry.id);
        log.info('Link metadata skipped', {
          ...fields,
          reason: outcome.reason,
          error: outcome.error,
        });
        break;
      case 'retry':
        await scheduleMetadataRetry(ops, entry.id, outcome.next, outcome.notBefore);
        log.info('Link metadata fetch failed, retry scheduled', {
          ...fields,
          error: outcome.error,
          retryInMs: outcome.notBefore - Date.now(),
        });
        break;
      case 'dead':
        await deadLetterMetadataJob(ops, entry.id, job, outcome.error);
        log.warn('Metadata job moved to dead-letter stream', { ...fields, error: outcome.error });
        break;
    }
  } catch (err) {
    log.error('Metadata job failed, left pending for a later claim', { id: entry.id, err });
  }
}

async function runMetadataConsumer(reader: RedisClient, ops: RedisClient): Promise<void> {
  const inFlight = new Map<string, Promise<void>>();
  let groupReady = false;
  let legacyDrained = false;
  let lastClaim = 0;
  let lastPromote = 0;

  const start = (entries: readonly StreamEntry[]) => {
    for (const entry of entries) {
      // A claim can return an entry we are still working on only if it hung past the idle time.
      if (inFlight.has(entry.id)) continue;
      const task = handleMetadataEntry(ops, entry).finally(() => inFlight.delete(entry.id));
      inFlight.set(entry.id, task);
    }
  };

  while (!stopping) {
    try {
      if (!groupReady) {
        await ensureMetadataGroup(ops);
        groupReady = true;
      }

      if (!legacyDrained) {
        const drained = await drainLegacyQueue(legacyQueueDeps(ops));
        if (drained.moved + drained.invalid > 0)
          log.info('Legacy metadata queue drained', { ...drained });
        legacyDrained = true;
      }

      if (Date.now() - lastPromote >= METADATA_PROMOTE_INTERVAL_MS) {
        lastPromote = Date.now();
        const promoted = await promoteDueMetadataRetries(ops, lastPromote);
        if (promoted > 0) log.debug('Metadata retries due', { promoted });
      }

      const free = METADATA_CONCURRENCY - inFlight.size;
      if (free <= 0) {
        await Promise.race(inFlight.values());
        continue;
      }

      if (Date.now() - lastClaim >= METADATA_CLAIM_INTERVAL_MS) {
        lastClaim = Date.now();
        const claimed = await claimStaleMetadataJobs(ops, consumer, free);
        if (claimed.length > 0) log.info('Claimed stale metadata jobs', { count: claimed.length });
        start(claimed);
        continue;
      }

      start(await readMetadataJobs(reader, consumer, free));
    } catch (err) {
      log.error('Metadata loop failed, retrying', { err });
      // Re-ensure the group too, in case Redis lost it (restart without persistence).
      groupReady = false;
      await sleep(ERROR_BACKOFF_MS);
    }
  }

  // Let running jobs finish (each has a time budget); unfinished ones stay pending.
  await Promise.all(inFlight.values());
}

// ---------------------------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------------------------

async function runRetentionOnce(): Promise<void> {
  if (!(await acquireRetentionLock(utcDay(new Date()), consumer))) return;

  let total = 0;
  for (;;) {
    if (stopping) break;
    const deleted = await deleteExpiredClicksBatch();
    total += deleted;
    if (deleted === 0) break;
  }
  log.info('Click retention finished', { deleted: total });
}

async function runRetentionScheduler(): Promise<void> {
  while (!stopping) {
    try {
      await runRetentionOnce();
    } catch (err) {
      log.error('Click retention failed', { err });
    }
    // Sleep in short steps so shutdown is not delayed by the hourly interval.
    for (let waited = 0; waited < RETENTION_CHECK_MS && !stopping; waited += ERROR_BACKOFF_MS) {
      await sleep(ERROR_BACKOFF_MS);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------------------------

// The shared client (salts, retention lock) has no offline queue: connect it before the loops.
// Failures are retried by the loops themselves.
await connectRedis().catch((err: unknown) => log.warn('Redis unavailable at startup', { err }));

// Dedicated clients keep the offline queue: the worker would rather wait than drop a batch.
const clickClient = createRedisClient();
const metadataReader = createRedisClient();
const metadataOps = createRedisClient();

const loops = Promise.all([
  runClickConsumer(clickClient),
  runMetadataConsumer(metadataReader, metadataOps),
  runRetentionScheduler(),
]).catch((err: unknown) => {
  log.error('Worker loop crashed', { err });
  process.exit(1);
});

log.info('Worker started', { env: env.NODE_ENV, consumer });

registerShutdown('worker', async () => {
  // Loops finish their current batch/job (blocking reads time out within ~1 s), then exit.
  stopping = true;
  await loops;
  closeRedis(clickClient);
  closeRedis(metadataReader);
  closeRedis(metadataOps);
  closeRedis(redis);
  await closeDb();
});
