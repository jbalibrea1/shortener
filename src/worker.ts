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
import { runMetadataJob } from '@/domains/links/links.api';
import { decodeMetadataJob, METADATA_QUEUE } from '@/domains/links/metadata-job';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { closeRedis, connectRedis, createRedisClient, redis } from '@/lib/redis';
import { registerShutdown } from '@/lib/shutdown';

const log = logger.child({ process: 'worker' });
const consumer = `${hostname()}-${process.pid}`;

const ERROR_BACKOFF_MS = 1_000;
const CLAIM_INTERVAL_MS = 60_000;
const RETENTION_CHECK_MS = 60 * 60 * 1000;
const METADATA_BLOCK_SECONDS = '1';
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

async function runMetadataConsumer(client: RedisClient): Promise<void> {
  while (!stopping) {
    try {
      const reply: unknown = await client.send('BRPOP', [METADATA_QUEUE, METADATA_BLOCK_SECONDS]);
      if (!Array.isArray(reply) || typeof reply[1] !== 'string') continue;
      const job = decodeMetadataJob(reply[1]);
      if (job) await runMetadataJob(job);
    } catch (err) {
      log.error('Metadata job failed', { err });
      await sleep(ERROR_BACKOFF_MS);
    }
  }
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
const metadataClient = createRedisClient();

const loops = Promise.all([
  runClickConsumer(clickClient),
  runMetadataConsumer(metadataClient),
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
  closeRedis(metadataClient);
  closeRedis(redis);
  await closeDb();
});
