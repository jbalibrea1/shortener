import type { ClickEvent } from '@/domains/analytics/click-event';
import { isValidLinkCode } from '@/domains/links/link-code';

export const LINK_CACHE_TTL_SECONDS = 24 * 60 * 60;
export const NEGATIVE_CACHE_TTL_SECONDS = 60;
export const NEGATIVE_CACHE_MARKER = '__none__';

export function linkCacheKey(code: string): string {
  return `link:${code}`;
}

export interface LinkTarget {
  id: string;
  url: string;
}

/**
 * `if-absent` (SET NX) is used when filling the cache after a Postgres read: that read may be
 * stale by the time the write lands, and must never replace the `__none__` marker a concurrent
 * deletion stored (plain SET), nor a fresher entry written by another request.
 */
export type CacheWriteMode = 'if-absent' | 'overwrite';

export interface LinkCacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number, mode: CacheWriteMode): Promise<void>;
}

export interface RedirectDeps {
  cache: LinkCacheStore;
  findLink(code: string): Promise<LinkTarget | null>;
  /** Fire-and-forget: must not throw nor be awaited by the caller. */
  publishClick(event: ClickEvent): void;
  isBot(userAgent: string | null): boolean;
  onError(message: string, err: unknown): void;
  now?: () => number;
}

export interface RedirectRequest {
  code: string;
  ip: string | null;
  userAgent: string | null;
  referrer: string | null;
}

export type RedirectOutcome =
  | { kind: 'redirect'; url: string }
  | { kind: 'not-found' }
  /** Not shaped like a short code (or reserved): belongs to the SPA. */
  | { kind: 'not-a-code' };

export function encodeCachedLink(link: LinkTarget): string {
  return JSON.stringify({ id: link.id, url: link.url });
}

/** Cached value -> target, `null` for a cached miss, `undefined` if unusable (treated as a miss). */
export function decodeCachedLink(raw: string): LinkTarget | null | undefined {
  if (raw === NEGATIVE_CACHE_MARKER) return null;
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
      return { id: parsed.id, url: parsed.url };
    }
  } catch {
    // Fall through: a corrupt entry is just a cache miss.
  }
  return undefined;
}

/** Cache-first lookup. Redis failures degrade to Postgres; cache writes never block the caller. */
export async function resolveLinkTarget(
  code: string,
  deps: RedirectDeps,
): Promise<LinkTarget | null> {
  const key = linkCacheKey(code);
  // A corrupt entry would block every SET NX until it expires, so that one is replaced.
  let mode: CacheWriteMode = 'if-absent';

  try {
    const cached = await deps.cache.get(key);
    if (cached !== null) {
      const decoded = decodeCachedLink(cached);
      if (decoded !== undefined) return decoded;
      mode = 'overwrite';
    }
  } catch (err) {
    deps.onError('Link cache read failed', err);
  }

  const link = await deps.findLink(code);
  const value = link ? encodeCachedLink(link) : NEGATIVE_CACHE_MARKER;
  const ttl = link ? LINK_CACHE_TTL_SECONDS : NEGATIVE_CACHE_TTL_SECONDS;
  deps.cache
    .set(key, value, ttl, mode)
    .catch((err: unknown) => deps.onError('Link cache write failed', err));
  return link;
}

export async function handleRedirect(
  request: RedirectRequest,
  deps: RedirectDeps,
): Promise<RedirectOutcome> {
  if (!isValidLinkCode(request.code)) return { kind: 'not-a-code' };

  const link = await resolveLinkTarget(request.code, deps);
  if (!link) return { kind: 'not-found' };

  if (!deps.isBot(request.userAgent)) {
    deps.publishClick({
      linkId: link.id,
      ts: (deps.now ?? Date.now)(),
      ip: request.ip,
      ua: request.userAgent,
      referrer: request.referrer,
    });
  }

  return { kind: 'redirect', url: link.url };
}
