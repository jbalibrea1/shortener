import { isPoisonError } from '@/domains/analytics/ingest';
import { MetadataHttpError, type PageMetadata, UnsafeTargetError } from '@/domains/links/metadata';

// ---------------------------------------------------------------------------------------------
// Keys and limits
// ---------------------------------------------------------------------------------------------

/** Stream of pending scrape jobs (fields `link_id`, `url`, `attempt`), consumed by METADATA_GROUP. */
export const METADATA_STREAM = 'metadata';
export const METADATA_GROUP = 'workers';
/** Approximate cap (XADD MAXLEN ~): metadata is cosmetic, a stalled worker must not fill Redis. */
export const METADATA_STREAM_MAX_LEN = 100_000;
/** ZSET of jobs waiting for their retry (score = epoch ms when they become due). */
export const METADATA_DELAYED = 'metadata:delayed';
/** Jobs that exhausted their attempts, with the last error, for inspection / manual replay. */
export const METADATA_DEAD_STREAM = 'metadata:dead';
export const METADATA_DEAD_STREAM_MAX_LEN = 10_000;
/** Redis list of the previous best-effort queue (LPUSH/BRPOP). Only drained at worker start. */
export const LEGACY_METADATA_QUEUE = 'jobs:metadata';

/** Attempts per job (the first try included) before it is dead-lettered. */
export const MAX_METADATA_ATTEMPTS = 5;
const RETRY_BASE_MS = 15_000;
const RETRY_FACTOR = 4;
const RETRY_MAX_MS = 60 * 60 * 1000;
const RETRY_JITTER = 0.2;
const MAX_URL_LENGTH = 4096;
const MAX_ERROR_LENGTH = 300;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------------------------

export interface MetadataJob {
  linkId: string;
  url: string;
  /** 1-based; the first try is attempt 1. */
  attempt: number;
}

function isValidJob(linkId: unknown, url: unknown): linkId is string {
  return (
    typeof linkId === 'string' &&
    UUID_REGEX.test(linkId) &&
    typeof url === 'string' &&
    url.length > 0 &&
    url.length <= MAX_URL_LENGTH
  );
}

function parseAttempt(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return 1;
  const attempt = Number(raw);
  return Number.isInteger(attempt) && attempt >= 1 && attempt <= MAX_METADATA_ATTEMPTS
    ? attempt
    : null;
}

/** Flat field/value list for XADD. */
export function toMetadataFields(job: MetadataJob): string[] {
  return ['link_id', job.linkId, 'url', job.url, 'attempt', String(job.attempt)];
}

/** Decodes a stream entry; null for malformed ones (acked and dropped by the worker). */
export function fromMetadataFields(fields: readonly unknown[]): MetadataJob | null {
  const values = new Map<string, unknown>();
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const key = fields[i];
    if (typeof key === 'string') values.set(key, fields[i + 1]);
  }
  const linkId = values.get('link_id');
  const url = values.get('url');
  const attempt = parseAttempt(values.get('attempt'));
  if (!isValidJob(linkId, url) || attempt === null || typeof url !== 'string') return null;
  return { linkId, url, attempt };
}

/**
 * Member of the delayed ZSET. JSON with the stream field names so the promotion script can XADD
 * it as is; identical retries collapse into one member, which is harmless.
 */
export function encodeDelayedJob(job: MetadataJob): string {
  return JSON.stringify({ link_id: job.linkId, url: job.url, attempt: String(job.attempt) });
}

/** Payload of the old list queue: `{"linkId","url"}`. */
export function decodeLegacyJob(raw: string): MetadataJob | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const linkId = 'linkId' in parsed ? parsed.linkId : undefined;
    const url = 'url' in parsed ? parsed.url : undefined;
    if (!isValidJob(linkId, url) || typeof url !== 'string') return null;
    return { linkId, url, attempt: 1 };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Retry policy
// ---------------------------------------------------------------------------------------------

/** Error codes for which retrying the same URL cannot help (bad URL, name does not exist, TLS). */
const PERMANENT_ERROR_CODES = new Set(['ENOTFOUND', 'ERR_INVALID_URL']);
const PERMANENT_ERROR_CODE_PATTERN = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/;

function errorCode(err: Error): string {
  return 'code' in err && typeof err.code === 'string' ? err.code : '';
}

/**
 * True for failures worth retrying: timeouts, network/DNS errors, 408/429/5xx. Blocked targets
 * (SSRF guard), other 4xx, invalid URLs and certificate errors are permanent. Unknown errors are
 * retried: MAX_METADATA_ATTEMPTS bounds the cost of a wrong guess.
 */
export function isTransientMetadataError(err: unknown): boolean {
  if (err instanceof UnsafeTargetError) return false;
  if (err instanceof MetadataHttpError) {
    return err.status === 408 || err.status === 429 || err.status >= 500;
  }
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') return true;
    const code = errorCode(err);
    if (PERMANENT_ERROR_CODES.has(code) || PERMANENT_ERROR_CODE_PATTERN.test(code)) return false;
  }
  return true;
}

/**
 * Delay before attempt `failedAttempt + 1`: 15 s, 1 min, 4 min, 16 min (x4, capped at 1 h), with
 * +-20 % jitter so jobs that failed together do not retry together. A `Retry-After` from a
 * 429/503 is honoured when it is longer, within the same cap.
 */
export function retryDelayMs(failedAttempt: number, err: unknown, random: () => number): number {
  const base = Math.min(RETRY_BASE_MS * RETRY_FACTOR ** (failedAttempt - 1), RETRY_MAX_MS);
  const jittered = base * (1 - RETRY_JITTER + 2 * RETRY_JITTER * random());
  const retryAfterMs =
    err instanceof MetadataHttpError && err.retryAfterSeconds !== null
      ? err.retryAfterSeconds * 1000
      : 0;
  return Math.round(Math.min(Math.max(jittered, retryAfterMs), RETRY_MAX_MS));
}

/** Short, log/Redis-safe description of a failure. */
export function summarizeError(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown error';
  const code = errorCode(err);
  const summary = `${err.name}${code ? ` ${code}` : ''}: ${err.message}`;
  return summary.slice(0, MAX_ERROR_LENGTH);
}

// ---------------------------------------------------------------------------------------------
// Idempotent update
// ---------------------------------------------------------------------------------------------

export type MetadataPatch = Partial<Record<keyof PageMetadata, string>>;

/**
 * Only the fields that were found: a scrape that misses the title never erases one stored by an
 * earlier run, so applying a job twice (redelivery, backfill) is harmless. NUL is stripped because
 * Postgres text cannot hold it.
 */
export function metadataPatch(metadata: PageMetadata): MetadataPatch {
  const patch: MetadataPatch = {};
  for (const key of ['title', 'description', 'image'] as const) {
    const value = metadata[key]?.replaceAll('\u0000', '').trim();
    if (value) patch[key] = value;
  }
  return patch;
}

// ---------------------------------------------------------------------------------------------
// Processing
// ---------------------------------------------------------------------------------------------

export interface MetadataJobDeps {
  linkExists(linkId: string): Promise<boolean>;
  /** Scrape with the job's own time budget. Null: the page has no usable metadata. */
  fetchMetadata(url: string): Promise<PageMetadata | null>;
  /** Applies a non-empty patch; false when the link no longer exists. */
  saveMetadata(linkId: string, patch: MetadataPatch): Promise<boolean>;
  now(): number;
  random(): number;
}

export type MetadataOutcome =
  | { kind: 'updated'; fields: (keyof PageMetadata)[] }
  | { kind: 'skipped'; reason: 'link-missing' | 'no-metadata' | 'permanent-error'; error?: string }
  | { kind: 'retry'; next: MetadataJob; notBefore: number; error: string }
  | { kind: 'dead'; error: string };

function failureOutcome(job: MetadataJob, err: unknown, deps: MetadataJobDeps): MetadataOutcome {
  const error = summarizeError(err);
  if (!isTransientMetadataError(err)) return { kind: 'skipped', reason: 'permanent-error', error };
  if (job.attempt >= MAX_METADATA_ATTEMPTS) return { kind: 'dead', error };
  return {
    kind: 'retry',
    next: { ...job, attempt: job.attempt + 1 },
    notBefore: deps.now() + retryDelayMs(job.attempt, err, deps.random),
    error,
  };
}

/**
 * Runs one attempt and says what to do with the entry; the caller acks it accordingly. Database
 * errors other than bad data are rethrown: the entry stays pending and is claimed again later, so
 * an outage never burns attempts.
 */
export async function processMetadataJob(
  job: MetadataJob,
  deps: MetadataJobDeps,
): Promise<MetadataOutcome> {
  // Checked first so deleted links are never fetched.
  if (!(await deps.linkExists(job.linkId))) return { kind: 'skipped', reason: 'link-missing' };

  let metadata: PageMetadata | null;
  try {
    metadata = await deps.fetchMetadata(job.url);
  } catch (err) {
    return failureOutcome(job, err, deps);
  }

  const patch = metadata ? metadataPatch(metadata) : {};
  const fields = Object.keys(patch) as (keyof PageMetadata)[];
  if (fields.length === 0) return { kind: 'skipped', reason: 'no-metadata' };

  try {
    const saved = await deps.saveMetadata(job.linkId, patch);
    return saved ? { kind: 'updated', fields } : { kind: 'skipped', reason: 'link-missing' };
  } catch (err) {
    if (isPoisonError(err)) return { kind: 'dead', error: summarizeError(err) };
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// Legacy list migration
// ---------------------------------------------------------------------------------------------

export interface LegacyDrainDeps {
  /** Pops the oldest raw item of the old list, null when it is empty. */
  pop(): Promise<string | null>;
  enqueue(job: MetadataJob): Promise<void>;
  /** Puts an item back (oldest end) when enqueueing it failed. */
  restore(raw: string): Promise<void>;
}

export interface LegacyDrainResult {
  moved: number;
  invalid: number;
}

/**
 * Moves every job of the old list into the stream, once per worker start. An enqueue failure
 * restores the item and rethrows, so a Redis hiccup loses nothing and the next start resumes.
 */
export async function drainLegacyQueue(
  deps: LegacyDrainDeps,
  maxItems = 100_000,
): Promise<LegacyDrainResult> {
  const result: LegacyDrainResult = { moved: 0, invalid: 0 };
  for (let i = 0; i < maxItems; i++) {
    const raw = await deps.pop();
    if (raw === null) break;
    const job = decodeLegacyJob(raw);
    if (!job) {
      result.invalid += 1;
      continue;
    }
    try {
      await deps.enqueue(job);
    } catch (err) {
      await deps.restore(raw);
      throw err;
    }
    result.moved += 1;
  }
  return result;
}
