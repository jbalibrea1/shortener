import { createHash } from 'node:crypto';
import { utcDay } from '@/domains/analytics/analytics';
import { type ClickEvent, fromStreamFields } from '@/domains/analytics/click-event';
import {
  DIRECT_REFERRER,
  LINK_DIMENSIONS,
  type LinkDimension,
  UNKNOWN_DIM_VALUE,
} from '@/domains/analytics/dimensions.shared';
import type { GeoInfo } from '@/domains/analytics/geo';
import type { UaInfo } from '@/domains/analytics/ua';

export interface EnrichedClick {
  /** Redis stream entry id: unique per click, makes redelivered entries idempotent. */
  streamId: string;
  linkId: string;
  ts: Date;
  country: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
  referrerHost: string | null;
  visitorHash: string | null;
}

export interface EnrichDeps {
  geo(ip: string | null): GeoInfo;
  ua(userAgent: string | null): UaInfo;
  /** Daily salt for `day` (YYYY-MM-DD); rotating it makes visitor hashes unlinkable across days. */
  salt(day: string): string;
}

const MAX_DIM_VALUE = 200;

/** Lowercased host of an http(s) referrer without `www.`; null for direct/invalid. */
export function referrerHost(referrer: string | null): string | null {
  if (!referrer || !URL.canParse(referrer)) return null;
  const url = new URL(referrer);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  return host || null;
}

export function visitorHash(ip: string, salt: string): string {
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

/** A decoded click and the id of the stream entry it came from. */
export interface StreamClick {
  streamId: string;
  event: ClickEvent;
}

export function enrichClick({ streamId, event }: StreamClick, deps: EnrichDeps): EnrichedClick {
  const ts = new Date(event.ts);
  const geo = deps.geo(event.ip);
  const ua = deps.ua(event.ua);
  return {
    streamId,
    linkId: event.linkId,
    ts,
    country: geo.country,
    city: geo.city,
    browser: ua.browser,
    os: ua.os,
    device: ua.device,
    referrerHost: referrerHost(event.referrer),
    visitorHash: event.ip ? visitorHash(event.ip, deps.salt(utcDay(ts))) : null,
  };
}

export interface LinkTotalRow {
  linkId: string;
  clicks: number;
  lastClickAt: Date;
}

export interface DailyStatRow {
  linkId: string;
  day: string;
  clicks: number;
}

export interface DailyDimRow {
  linkId: string;
  day: string;
  dim: LinkDimension;
  value: string;
  clicks: number;
}

export interface ClickAggregate {
  totals: LinkTotalRow[];
  daily: DailyStatRow[];
  dims: DailyDimRow[];
}

/** What aggregation needs from a stored click. */
export type AggregatableClick = Pick<
  EnrichedClick,
  'linkId' | 'ts' | 'country' | 'browser' | 'os' | 'device' | 'referrerHost'
>;

function dimValue(click: AggregatableClick, dim: LinkDimension): string {
  const raw: Record<LinkDimension, string | null> = {
    country: click.country,
    browser: click.browser,
    os: click.os,
    device: click.device,
    referrer: click.referrerHost ?? DIRECT_REFERRER,
  };
  return (raw[dim] ?? UNKNOWN_DIM_VALUE).slice(0, MAX_DIM_VALUE);
}

/**
 * Collapses a batch into one row per link (counter increment), per link+day and per
 * link+day+dimension+value, so each upsert touches every key exactly once.
 */
export function aggregateClicks(batch: readonly AggregatableClick[]): ClickAggregate {
  const totals = new Map<string, LinkTotalRow>();
  const daily = new Map<string, DailyStatRow>();
  const dims = new Map<string, DailyDimRow>();

  for (const click of batch) {
    const total = totals.get(click.linkId);
    if (total) {
      total.clicks += 1;
      if (click.ts > total.lastClickAt) total.lastClickAt = click.ts;
    } else {
      totals.set(click.linkId, { linkId: click.linkId, clicks: 1, lastClickAt: click.ts });
    }

    const day = utcDay(click.ts);
    const dayKey = `${click.linkId}|${day}`;
    const stat = daily.get(dayKey);
    if (stat) stat.clicks += 1;
    else daily.set(dayKey, { linkId: click.linkId, day, clicks: 1 });

    for (const dim of LINK_DIMENSIONS) {
      const value = dimValue(click, dim);
      const dimKey = `${dayKey}|${dim}|${value}`;
      const row = dims.get(dimKey);
      if (row) row.clicks += 1;
      else dims.set(dimKey, { linkId: click.linkId, day, dim, value, clicks: 1 });
    }
  }

  return { totals: [...totals.values()], daily: [...daily.values()], dims: [...dims.values()] };
}

export interface StreamEntry {
  id: string;
  fields: unknown[];
}

/**
 * Normalizes XREADGROUP / XAUTOCLAIM entry lists. Bun speaks RESP3, so XREADGROUP returns
 * `{ stream: [[id, fields], ...] }`; RESP2-style `[[stream, entries]]` is accepted too.
 */
export function parseStreamEntries(reply: unknown, stream: string): StreamEntry[] {
  if (reply === null || reply === undefined) return [];

  let entries: unknown;
  if (Array.isArray(reply)) {
    const match = reply.find((item) => Array.isArray(item) && item[0] === stream);
    entries = Array.isArray(match) ? match[1] : undefined;
  } else if (typeof reply === 'object') {
    entries = new Map(Object.entries(reply)).get(stream);
  }

  return toEntries(entries);
}

export function toEntries(entries: unknown): StreamEntry[] {
  if (!Array.isArray(entries)) return [];
  const result: StreamEntry[] = [];
  for (const entry of entries) {
    // Deleted (trimmed) entries come back as [id, null]: keep the id so they get acked.
    if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
    result.push({ id: entry[0], fields: Array.isArray(entry[1]) ? entry[1] : [] });
  }
  return result;
}

export interface DecodedEntries {
  clicks: StreamClick[];
  /** Malformed entries (bad link id, missing or out-of-range ts...): acked and dropped. */
  invalid: number;
}

export function decodeEntries(entries: readonly StreamEntry[]): DecodedEntries {
  const clicks: StreamClick[] = [];
  let invalid = 0;
  for (const entry of entries) {
    const event = fromStreamFields(entry.fields);
    if (event) clicks.push({ streamId: entry.id, event });
    else invalid += 1;
  }
  return { clicks, invalid };
}

// ---------------------------------------------------------------------------------------------
// Retry policy
// ---------------------------------------------------------------------------------------------

/** Failures after which an entry is moved to the dead-letter stream and acked. */
export const MAX_CLICK_DELIVERIES = 5;

// SQLSTATE classes caused by the data itself (22 data exception, 23 integrity violation):
// retrying the same entry can never succeed. Anything else (connection loss, deadlock, Redis
// down...) is treated as transient and retried forever, so an outage never dead-letters clicks.
const POISON_SQLSTATE_CLASSES = new Set(['22', '23']);
const MAX_CAUSE_DEPTH = 5;

function sqlState(err: Error): string | undefined {
  // Bun's PostgresError keeps the SQLSTATE in `errno` (`code` is Bun's own ERR_POSTGRES_*).
  return 'errno' in err && typeof err.errno === 'string' ? err.errno : undefined;
}

/** True when `err` (or its cause chain) means the batch content is bad, not the infrastructure. */
export function isPoisonError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current instanceof Error; depth++) {
    const state = sqlState(current);
    if (state && POISON_SQLSTATE_CLASSES.has(state.slice(0, 2))) return true;
    // Thrown by our own code on unexpected input (e.g. an invalid Date).
    if (current instanceof RangeError || current instanceof TypeError) return true;
    current = current.cause;
  }
  return false;
}

/**
 * Per-entry failure counter of one consumer. In memory on purpose: a restart grants a fresh set
 * of attempts, which only delays dead-lettering.
 */
export class DeliveryTracker {
  readonly #failures = new Map<string, number>();
  readonly #maxFailures: number;

  constructor(maxFailures: number = MAX_CLICK_DELIVERIES) {
    this.#maxFailures = maxFailures;
  }

  /** Records one failure of `id`; true once it has reached the limit. */
  fail(id: string): boolean {
    const failures = (this.#failures.get(id) ?? 0) + 1;
    this.#failures.set(id, failures);
    return failures >= this.#maxFailures;
  }

  /** Forgets ids that were acked (stored or dead-lettered). */
  settle(ids: readonly string[]): void {
    for (const id of ids) this.#failures.delete(id);
  }

  get size(): number {
    return this.#failures.size;
  }
}
