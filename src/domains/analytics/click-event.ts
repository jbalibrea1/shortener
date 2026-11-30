/** Redis stream the redirect publishes to and the worker consumes. */
export const CLICKS_STREAM = 'clicks';
export const CLICKS_GROUP = 'workers';
/** Safety cap (XADD MAXLEN ~) for a stalled worker; the worker trims consumed entries itself. */
export const CLICKS_STREAM_MAX_LEN = 100_000;

/** Raw click as published by the redirect. Everything else is derived later by the worker. */
export interface ClickEvent {
  linkId: string;
  /** Epoch milliseconds. */
  ts: number;
  ip: string | null;
  ua: string | null;
  referrer: string | null;
}

// Bounded so a hostile User-Agent/Referer cannot bloat the stream.
const MAX_FIELD_LENGTH = 1024;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Largest epoch ms a JS Date can hold; beyond it `toISOString()` throws (and utcDay with it). */
const MAX_DATE_MS = 8.64e15;

/** Positive epoch ms that maps to a valid Date (so utcDay/enrichment can never throw on it). */
export function isValidTimestamp(ts: number): boolean {
  return Number.isFinite(ts) && ts > 0 && ts <= MAX_DATE_MS;
}

function clip(value: string | null): string {
  return value ? value.slice(0, MAX_FIELD_LENGTH) : '';
}

/** Flat field/value list for XADD. Empty string encodes "absent". */
export function toStreamFields(event: ClickEvent): string[] {
  return [
    'link_id',
    event.linkId,
    'ts',
    String(event.ts),
    'ip',
    clip(event.ip),
    'ua',
    clip(event.ua),
    'referrer',
    clip(event.referrer),
  ];
}

/** Parses XADD fields back into an event; null for malformed entries (they are acked and dropped). */
export function fromStreamFields(fields: readonly unknown[]): ClickEvent | null {
  const map = new Map<string, string>();
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const key = fields[i];
    const value = fields[i + 1];
    if (typeof key === 'string' && typeof value === 'string') map.set(key, value);
  }

  const linkId = map.get('link_id');
  const ts = Number(map.get('ts'));
  if (!linkId || !UUID_REGEX.test(linkId) || !isValidTimestamp(ts)) return null;

  return {
    linkId,
    ts,
    ip: map.get('ip') || null,
    ua: map.get('ua') || null,
    referrer: map.get('referrer') || null,
  };
}
