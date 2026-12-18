import { isPoisonError } from '@/domains/analytics/ingest';
import type { MetadataStatus } from '@/domains/links/link-metadata.shared';
import {
  MetadataBlockedError,
  MetadataHttpError,
  type PageMetadata,
  UnsafeTargetError,
} from '@/domains/links/metadata';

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

// Stream field names so the promotion script can XADD it as is; identical retries collapse into
// one ZSET member, which is harmless.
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

const PERMANENT_ERROR_CODES = new Set(['ENOTFOUND', 'ERR_INVALID_URL']);
const PERMANENT_ERROR_CODE_PATTERN = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/;

function errorCode(err: Error): string {
  return 'code' in err && typeof err.code === 'string' ? err.code : '';
}

// Permanent: SSRF guard, other 4xx, invalid URLs, TLS errors. Unknown errors are retried, since
// MAX_METADATA_ATTEMPTS bounds the cost of a wrong guess.
export function isTransientMetadataError(err: unknown): boolean {
  if (err instanceof UnsafeTargetError || err instanceof MetadataBlockedError) return false;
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

// 15 s, 1 min, 4 min, 16 min (capped at 1 h); jitter keeps jobs that failed together from
// retrying together. A longer `Retry-After` wins, within the same cap.
export function retryDelayMs(failedAttempt: number, err: unknown, random: () => number): number {
  const base = Math.min(RETRY_BASE_MS * RETRY_FACTOR ** (failedAttempt - 1), RETRY_MAX_MS);
  const jittered = base * (1 - RETRY_JITTER + 2 * RETRY_JITTER * random());
  const retryAfterMs =
    err instanceof MetadataHttpError && err.retryAfterSeconds !== null
      ? err.retryAfterSeconds * 1000
      : 0;
  return Math.round(Math.min(Math.max(jittered, retryAfterMs), RETRY_MAX_MS));
}

export function summarizeError(err: unknown): string {
  if (!(err instanceof Error)) return 'unknown error';
  const code = errorCode(err);
  const summary = `${err.name}${code ? ` ${code}` : ''}: ${err.message}`;
  return summary.slice(0, MAX_ERROR_LENGTH);
}

export type MetadataPatch = Partial<Record<keyof PageMetadata, string>>;

// Only found fields, so a later scrape never erases a stored title and redelivery is harmless.
// NUL is stripped because Postgres text cannot hold it.
export function metadataPatch(metadata: PageMetadata): MetadataPatch {
  const patch: MetadataPatch = {};
  for (const key of ['title', 'description', 'image'] as const) {
    const value = metadata[key]?.replaceAll('\u0000', '').trim();
    if (value) patch[key] = value;
  }
  return patch;
}

export interface MetadataJobDeps {
  linkExists(linkId: string): Promise<boolean>;
  /** Scrape with the job's own time budget. Null: the page has no usable metadata. */
  fetchMetadata(url: string): Promise<PageMetadata | null>;
  /** Applies the patch (possibly empty) and records the scrape outcome; false when the link is gone. */
  saveMetadata(linkId: string, patch: MetadataPatch, status: MetadataStatus): Promise<boolean>;
  now(): number;
  random: () => number;
}

export type MetadataOutcome =
  | { kind: 'updated'; fields: (keyof PageMetadata)[] }
  | {
      kind: 'skipped';
      reason: 'link-missing' | 'no-metadata' | 'permanent-error' | 'blocked';
      error?: string;
    }
  | { kind: 'retry'; next: MetadataJob; notBefore: number; error: string }
  | { kind: 'dead'; error: string };

// 401/403 mean the page exists but refuses bots, same as an explicit challenge page.
function isBlockedError(err: unknown): boolean {
  return (
    err instanceof MetadataBlockedError ||
    (err instanceof MetadataHttpError && (err.status === 401 || err.status === 403))
  );
}

function failureOutcome(job: MetadataJob, err: unknown, deps: MetadataJobDeps): MetadataOutcome {
  const error = summarizeError(err);
  if (!isTransientMetadataError(err)) {
    return { kind: 'skipped', reason: isBlockedError(err) ? 'blocked' : 'permanent-error', error };
  }
  if (job.attempt >= MAX_METADATA_ATTEMPTS) return { kind: 'dead', error };
  return {
    kind: 'retry',
    next: { ...job, attempt: job.attempt + 1 },
    notBefore: deps.now() + retryDelayMs(job.attempt, err, deps.random),
    error,
  };
}

// DB errors other than bad data are rethrown: the entry stays pending and is reclaimed later, so
// an outage never burns attempts.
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
    const outcome = failureOutcome(job, err, deps);
    // Final outcomes are recorded so the UI stops waiting; retries stay pending (null).
    if (outcome.kind === 'skipped') {
      const status = outcome.reason === 'blocked' ? 'blocked' : 'none';
      return (await saveStatus(job, {}, status, deps)) ?? outcome;
    }
    if (outcome.kind === 'dead') return (await saveStatus(job, {}, 'none', deps)) ?? outcome;
    return outcome;
  }

  const patch = metadata ? metadataPatch(metadata) : {};
  const fields = Object.keys(patch).filter((key): key is keyof PageMetadata => key in patch);
  const status = fields.length === 0 ? 'none' : 'ok';

  const failed = await saveStatus(job, patch, status, deps);
  if (failed) return failed;
  return fields.length === 0
    ? { kind: 'skipped', reason: 'no-metadata' }
    : { kind: 'updated', fields };
}

// Null when the write went through. A deleted link is a skip; a poison write is dead-lettered.
async function saveStatus(
  job: MetadataJob,
  patch: MetadataPatch,
  status: MetadataStatus,
  deps: MetadataJobDeps,
): Promise<MetadataOutcome | null> {
  try {
    const saved = await deps.saveMetadata(job.linkId, patch, status);
    return saved ? null : { kind: 'skipped', reason: 'link-missing' };
  } catch (err) {
    if (isPoisonError(err)) return { kind: 'dead', error: summarizeError(err) };
    throw err;
  }
}

export interface LegacyDrainDeps {
  pop(): Promise<string | null>;
  enqueue(job: MetadataJob): Promise<void>;
  /** Puts an item back (oldest end) when enqueueing it failed. */
  restore(raw: string): Promise<void>;
}

export interface LegacyDrainResult {
  moved: number;
  invalid: number;
}

// An enqueue failure restores the item and rethrows, so a Redis hiccup loses nothing and the
// next worker start resumes.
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
