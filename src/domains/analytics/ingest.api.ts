import type { RedisClient } from 'bun';
import { inArray, lt, sql } from 'drizzle-orm';
import { db } from '@/db';
import { clicks, linkDailyDims, linkDailyStats, links } from '@/db/schema';
import { utcDay } from '@/domains/analytics/analytics';
import {
  CLICKS_GROUP,
  CLICKS_STREAM,
  type ClickEvent,
  fromStreamFields,
} from '@/domains/analytics/click-event';
import { lookupGeo } from '@/domains/analytics/geo';
import {
  aggregateClicks,
  type EnrichedClick,
  enrichClick,
  parseStreamEntries,
  type StreamEntry,
  toEntries,
} from '@/domains/analytics/ingest';
import { parseUserAgent } from '@/domains/analytics/ua';
import { redis } from '@/lib/redis';

export const CLICK_BATCH_SIZE = 500;
const BLOCK_MS = 1_000;
/** Pending entries idle this long belong to a dead consumer and are taken over. */
const CLAIM_MIN_IDLE_MS = 60_000;
const SALT_TTL_SECONDS = 48 * 60 * 60;
export const RETENTION_DAYS = 90;
const RETENTION_BATCH = 5_000;

// ---------------------------------------------------------------------------------------------
// Stream access (each consumer uses its own client: XREADGROUP BLOCK holds the connection)
// ---------------------------------------------------------------------------------------------

export async function ensureClickGroup(client: RedisClient): Promise<void> {
  try {
    // From the start of the stream: clicks published before the group existed are not lost.
    await client.send('XGROUP', ['CREATE', CLICKS_STREAM, CLICKS_GROUP, '0', 'MKSTREAM']);
  } catch (err) {
    if (err instanceof Error && err.message.includes('BUSYGROUP')) return;
    throw err;
  }
}

/** `'>'` reads new entries (blocking up to 1 s); `'0'` re-reads this consumer's pending ones. */
export async function readClicks(
  client: RedisClient,
  consumer: string,
  from: '>' | '0',
): Promise<StreamEntry[]> {
  const block = from === '>' ? ['BLOCK', String(BLOCK_MS)] : [];
  const reply: unknown = await client.send('XREADGROUP', [
    'GROUP',
    CLICKS_GROUP,
    consumer,
    'COUNT',
    String(CLICK_BATCH_SIZE),
    ...block,
    'STREAMS',
    CLICKS_STREAM,
    from,
  ]);
  return parseStreamEntries(reply, CLICKS_STREAM);
}

/** Takes over one page of entries left pending by crashed consumers. */
export async function claimStaleClicks(
  client: RedisClient,
  consumer: string,
): Promise<StreamEntry[]> {
  const reply: unknown = await client.send('XAUTOCLAIM', [
    CLICKS_STREAM,
    CLICKS_GROUP,
    consumer,
    String(CLAIM_MIN_IDLE_MS),
    '0-0',
    'COUNT',
    String(CLICK_BATCH_SIZE),
  ]);
  return Array.isArray(reply) ? toEntries(reply[1]) : [];
}

export async function ackClicks(client: RedisClient, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await client.send('XACK', [CLICKS_STREAM, CLICKS_GROUP, ...ids]);
}

// ---------------------------------------------------------------------------------------------
// Enrichment
// ---------------------------------------------------------------------------------------------

const saltCache = new Map<string, string>();

/** One random salt per UTC day shared by all workers (first writer wins via SET NX). */
async function dailySalt(day: string): Promise<string> {
  const cached = saltCache.get(day);
  if (cached) return cached;

  const key = `salt:${day}`;
  await redis.set(key, crypto.randomUUID(), 'NX', 'EX', String(SALT_TTL_SECONDS));
  const salt = await redis.get(key);
  if (!salt) throw new Error('Daily salt missing after SET NX');

  if (saltCache.size > 4) saltCache.clear();
  saltCache.set(day, salt);
  return salt;
}

export async function enrichEvents(events: readonly ClickEvent[]): Promise<EnrichedClick[]> {
  const days = [...new Set(events.map((event) => utcDay(new Date(event.ts))))];
  const salts = new Map(
    await Promise.all(days.map(async (day) => [day, await dailySalt(day)] as const)),
  );

  return events.map((event) =>
    enrichClick(event, {
      geo: lookupGeo,
      ua: parseUserAgent,
      salt: (day) => salts.get(day) ?? '',
    }),
  );
}

export function decodeEntries(entries: readonly StreamEntry[]): ClickEvent[] {
  const events: ClickEvent[] = [];
  for (const entry of entries) {
    const event = fromStreamFields(entry.fields);
    if (event) events.push(event);
  }
  return events;
}

// ---------------------------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------------------------

const byKey =
  <T>(key: (row: T) => string) =>
  (a: T, b: T) =>
    key(a).localeCompare(key(b));

/**
 * Writes a batch in a single transaction: raw clicks, atomic counter increments on `links` and
 * upserts of the daily aggregates. Rows are sorted so concurrent workers lock keys in the same
 * order (no deadlocks). Returns the number of clicks stored.
 */
export async function persistClicks(batch: readonly EnrichedClick[]): Promise<number> {
  if (batch.length === 0) return 0;
  const linkIds = [...new Set(batch.map((click) => click.linkId))];

  return db.transaction(async (tx) => {
    // Links deleted after the click was published would fail the FK. KEY SHARE blocks their
    // deletion until commit without blocking the counter UPDATE below.
    const existing = await tx
      .select({ id: links.id })
      .from(links)
      .where(inArray(links.id, linkIds))
      .for('key share');
    const alive = new Set(existing.map((row) => row.id));
    const kept = batch.filter((click) => alive.has(click.linkId));
    if (kept.length === 0) return 0;

    const { totals, daily, dims } = aggregateClicks(kept);
    totals.sort(byKey((row) => row.linkId));
    daily.sort(byKey((row) => `${row.linkId}|${row.day}`));
    dims.sort(byKey((row) => `${row.linkId}|${row.day}|${row.dim}|${row.value}`));

    await tx.insert(clicks).values(kept);

    const values = sql.join(
      totals.map(
        (row) =>
          sql`(${row.linkId}::uuid, ${row.clicks}::bigint, ${row.lastClickAt.toISOString()}::timestamptz)`,
      ),
      sql`, `,
    );
    await tx.execute(sql`
      update ${links}
      set total_clicks = ${links}.total_clicks + v.clicks,
          last_click_at = greatest(${links}.last_click_at, v.last_click_at)
      from (values ${values}) as v(link_id, clicks, last_click_at)
      where ${links}.id = v.link_id
    `);

    await tx
      .insert(linkDailyStats)
      .values(daily)
      .onConflictDoUpdate({
        target: [linkDailyStats.linkId, linkDailyStats.day],
        set: { clicks: sql`${linkDailyStats.clicks} + excluded.clicks` },
      });

    await tx
      .insert(linkDailyDims)
      .values(dims)
      .onConflictDoUpdate({
        target: [linkDailyDims.linkId, linkDailyDims.day, linkDailyDims.dim, linkDailyDims.value],
        set: { clicks: sql`${linkDailyDims.clicks} + excluded.clicks` },
      });

    return kept.length;
  });
}

// ---------------------------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------------------------

/** Lock so only one worker per UTC day runs retention. Held for 48 h: it is a once-a-day job. */
export async function acquireRetentionLock(day: string, owner: string): Promise<boolean> {
  const reply = await redis.set(
    `lock:retention:${day}`,
    owner,
    'NX',
    'EX',
    String(SALT_TTL_SECONDS),
  );
  return reply === 'OK';
}

/** Deletes one batch of raw clicks older than RETENTION_DAYS; returns how many were removed. */
export async function deleteExpiredClicksBatch(): Promise<number> {
  const expired = db
    .select({ id: clicks.id })
    .from(clicks)
    .where(lt(clicks.ts, sql`now() - make_interval(days => ${RETENTION_DAYS})`))
    .limit(RETENTION_BATCH);

  const deleted = await db
    .delete(clicks)
    .where(inArray(clicks.id, expired))
    .returning({ id: clicks.id });
  return deleted.length;
}
