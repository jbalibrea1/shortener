import { hostname } from 'node:os';
import type { RedisClient } from 'bun';
import { closeDb } from '@/db';
import { utcDay } from '@/domains/analytics/analytics';
import type { StreamEntry } from '@/domains/analytics/ingest';
import {
  ackClicks,
  acquireRetentionLock,
  claimStaleClicks,
  decodeEntries,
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
import { closeRedis, createRedisClient, redis } from '@/lib/redis';
import { registerShutdown } from '@/lib/shutdown';

const log = logger.child({ process: 'worker' });
const consumer = `${hostname()}-${process.pid}`;

const ERROR_BACKOFF_MS = 1_000;
const CLAIM_INTERVAL_MS = 60_000;
const RETENTION_CHECK_MS = 60 * 60 * 1000;
const METADATA_BLOCK_SECONDS = '1';

let stopping = false;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------------------------

async function processClickEntries(client: RedisClient, entries: StreamEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const events = decodeEntries(entries);
  const stored = await persistClicks(await enrichEvents(events));
  // Ack everything read, including malformed entries and clicks of deleted links (dropped).
  await ackClicks(
    client,
    entries.map((entry) => entry.id),
  );
  log.debug('Click batch stored', { read: entries.length, stored });
}

async function runClickConsumer(client: RedisClient): Promise<void> {
  // Our own pending entries first (unacked from a previous crash), then new ones.
  let from: '>' | '0' = '0';
  let lastClaim = 0;
  let groupReady = false;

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
