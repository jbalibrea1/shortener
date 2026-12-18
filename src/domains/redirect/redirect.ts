import type { ClickEvent } from '@/domains/analytics/click-event';
import { isValidLinkCode } from '@/domains/links/link-code';

export const LINK_CACHE_TTL_SECONDS = 24 * 60 * 60;
export const NEGATIVE_CACHE_TTL_SECONDS = 60;
export const NEGATIVE_CACHE_MARKER = '__none__';
export const GONE_CACHE_MARKER = '__gone__';

export function linkCacheKey(code: string): string {
  return `link:${code}`;
}

/** Clicks served so far for a link with a click limit (authoritative while the key exists). */
export function linkHitsKey(code: string): string {
  return `link:${code}:hits`;
}

export interface LinkTarget {
  id: string;
  url: string;
  isActive?: boolean;
  expiresAtMs?: number | null;
  maxClicks?: number | null;
  /** Seeds the hit counter when its key is missing. */
  totalClicks?: number;
}

// Cache fills after a Postgres read use `if-absent` (SET NX): a stale read must never replace
// a concurrent deletion's `__none__` marker nor a fresher entry.
export type CacheWriteMode = 'if-absent' | 'overwrite';

export interface LinkCacheStore {
  get: (key: string) => Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number, mode: CacheWriteMode): Promise<void>;
}

export interface RedirectDeps {
  cache: LinkCacheStore;
  findLink(code: string): Promise<LinkTarget | null>;
  /** Fire-and-forget: must not throw nor be awaited by the caller. */
  publishClick(event: ClickEvent): void;
  isBot(userAgent: string | null): boolean;
  /** Takes one click of a limited link (`consume: false` only checks); false at the limit. Fails open. */
  claimClick(code: string, link: LinkTarget, consume: boolean): Promise<boolean>;
  onError(message: string, err: unknown): void;
  now?: () => number;
}

/** Resolves to the seconds to wait when over the limit, or null. Must not reject (fail open). */
export type RedirectAdmission = () => Promise<number | null>;

export interface RedirectRequest {
  code: string;
  ip: string | null;
  userAgent: string | null;
  referrer: string | null;
  /** Only started for code-shaped paths, concurrently with the cache read. */
  admit?: RedirectAdmission;
}

export type RedirectOutcome =
  | { kind: 'redirect'; url: string }
  | { kind: 'not-found' }
  | { kind: 'gone' }
  | { kind: 'rate-limited'; retryAfterSec: number }
  /** Not shaped like a short code (or reserved): belongs to the SPA. */
  | { kind: 'not-a-code' };

export function encodeCachedLink(link: LinkTarget): string {
  return JSON.stringify({
    id: link.id,
    url: link.url,
    ...(typeof link.expiresAtMs === 'number' ? { expiresAtMs: link.expiresAtMs } : {}),
    ...(typeof link.maxClicks === 'number'
      ? { maxClicks: link.maxClicks, totalClicks: link.totalClicks ?? 0 }
      : {}),
  });
}

export type CachedLinkEntry =
  | { status: 'active'; link: LinkTarget }
  | { status: 'not-found' }
  | { status: 'gone' };

/** Cached value -> entry, or `undefined` if unusable (treated as a miss). */
export function decodeCachedLink(raw: string): CachedLinkEntry | undefined {
  if (raw === NEGATIVE_CACHE_MARKER) return { status: 'not-found' };
  if (raw === GONE_CACHE_MARKER) return { status: 'gone' };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'id' in parsed &&
      'url' in parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.url === 'string'
    ) {
      const expiresAtMs =
        'expiresAtMs' in parsed && typeof parsed.expiresAtMs === 'number'
          ? parsed.expiresAtMs
          : null;
      const maxClicks =
        'maxClicks' in parsed && typeof parsed.maxClicks === 'number' ? parsed.maxClicks : null;
      const totalClicks =
        'totalClicks' in parsed && typeof parsed.totalClicks === 'number' ? parsed.totalClicks : 0;
      return {
        status: 'active',
        link: { id: parsed.id, url: parsed.url, expiresAtMs, maxClicks, totalClicks },
      };
    }
  } catch {
    // Fall through: a corrupt entry is just a cache miss.
  }
  return undefined;
}

type CacheRead =
  | { hit: true; entry: CachedLinkEntry }
  /** Nothing usable: look it up in Postgres and fill with `mode`. */
  | { hit: false; mode: CacheWriteMode };

/** Never rejects: Redis failures degrade to a miss (and so to Postgres). */
async function readCachedLink(key: string, deps: RedirectDeps): Promise<CacheRead> {
  try {
    const cached = await deps.cache.get(key);
    if (cached === null) return { hit: false, mode: 'if-absent' };
    const decoded = decodeCachedLink(cached);
    if (decoded !== undefined) return { hit: true, entry: decoded };
    // A corrupt entry would block every SET NX until it expires, so that one is replaced.
    return { hit: false, mode: 'overwrite' };
  } catch (err) {
    deps.onError('Link cache read failed', err);
    return { hit: false, mode: 'if-absent' };
  }
}

function isLinkGone(link: LinkTarget, nowMs: number): boolean {
  if (link.isActive === false) return true;
  return link.expiresAtMs != null && link.expiresAtMs <= nowMs;
}

function activeCacheTtl(expiresAtMs: number | null | undefined, nowMs: number): number {
  if (expiresAtMs == null) return LINK_CACHE_TTL_SECONDS;
  const remainingSec = Math.ceil((expiresAtMs - nowMs) / 1000);
  return Math.max(1, Math.min(LINK_CACHE_TTL_SECONDS, remainingSec));
}

/** Postgres lookup; the cache fill never blocks the caller. */
async function loadLinkTarget(
  code: string,
  mode: CacheWriteMode,
  deps: RedirectDeps,
  nowMs: number,
): Promise<CachedLinkEntry> {
  const link = await deps.findLink(code);
  if (!link) {
    deps.cache
      .set(linkCacheKey(code), NEGATIVE_CACHE_MARKER, NEGATIVE_CACHE_TTL_SECONDS, mode)
      .catch((err: unknown) => deps.onError('Link cache write failed', err));
    return { status: 'not-found' };
  }

  if (isLinkGone(link, nowMs)) {
    deps.cache
      .set(linkCacheKey(code), GONE_CACHE_MARKER, NEGATIVE_CACHE_TTL_SECONDS, mode)
      .catch((err: unknown) => deps.onError('Link cache write failed', err));
    return { status: 'gone' };
  }

  const ttl = activeCacheTtl(link.expiresAtMs, nowMs);
  deps.cache
    .set(linkCacheKey(code), encodeCachedLink(link), ttl, mode)
    .catch((err: unknown) => deps.onError('Link cache write failed', err));
  return { status: 'active', link };
}

const admitAll: RedirectAdmission = async () => null;

export async function handleRedirect(
  request: RedirectRequest,
  deps: RedirectDeps,
): Promise<RedirectOutcome> {
  if (!isValidLinkCode(request.code)) return { kind: 'not-a-code' };

  // Run concurrently so the limit adds no latency to a cache hit; settled before Postgres is
  // touched, so a limited caller cannot make the database work.
  const admit = request.admit ?? admitAll;
  const [retryAfterSec, cached] = await Promise.all([
    admit().catch(() => null),
    readCachedLink(linkCacheKey(request.code), deps),
  ]);
  if (retryAfterSec !== null) return { kind: 'rate-limited', retryAfterSec };

  const nowMs = (deps.now ?? Date.now)();
  const entry = cached.hit
    ? cached.entry
    : await loadLinkTarget(request.code, cached.mode, deps, nowMs);

  if (entry.status === 'not-found') return { kind: 'not-found' };
  if (entry.status === 'gone' || isLinkGone(entry.link, nowMs)) return { kind: 'gone' };

  const isBot = deps.isBot(request.userAgent);
  // Bots (link previews) never use up a click, but they do not get past an exhausted limit.
  if (entry.link.maxClicks != null && !(await deps.claimClick(request.code, entry.link, !isBot))) {
    return { kind: 'gone' };
  }

  if (!isBot) {
    deps.publishClick({
      linkId: entry.link.id,
      ts: nowMs,
      ip: request.ip,
      ua: request.userAgent,
      referrer: request.referrer,
    });
  }

  return { kind: 'redirect', url: entry.link.url };
}
