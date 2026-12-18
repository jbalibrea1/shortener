import { eq } from 'drizzle-orm';
import { isbot } from 'isbot';
import { db } from '@/db';
import { links } from '@/db/schema';
import {
  CLICKS_STREAM,
  CLICKS_STREAM_MAX_LEN,
  type ClickEvent,
  toStreamFields,
} from '@/domains/analytics/click-event';
import {
  GONE_CACHE_MARKER,
  type LinkTarget,
  linkCacheKey,
  linkHitsKey,
  NEGATIVE_CACHE_MARKER,
  NEGATIVE_CACHE_TTL_SECONDS,
  type RedirectDeps,
} from '@/domains/redirect/redirect';
import { logger } from '@/lib/logger';
import { REDIS_REQUEST_TIMEOUT_MS, redis } from '@/lib/redis';
import { withTimeout } from '@/lib/timeout';

const log = logger.child({ domain: 'redirect' });

// withTimeout cannot cancel a command stuck on a half-open connection, so past this many
// pending XADDs clicks are dropped instead of piling up promises.
const MAX_PENDING_PUBLISHES = 1_000;
/** Only for logging: a slow publish never delays the response anyway. */
const PUBLISH_TIMEOUT_MS = 1_000;
let pendingPublishes = 0;

async function findLinkTarget(code: string): Promise<LinkTarget | null> {
  const [row] = await db
    .select({
      id: links.id,
      url: links.url,
      isActive: links.isActive,
      expiresAt: links.expiresAt,
      maxClicks: links.maxClicks,
      totalClicks: links.totalClicks,
    })
    .from(links)
    .where(eq(links.code, code))
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    url: row.url,
    isActive: row.isActive,
    expiresAtMs: row.expiresAt?.getTime() ?? null,
    maxClicks: row.maxClicks,
    totalClicks: row.totalClicks,
  };
}

const HITS_TTL_SECONDS = 90 * 24 * 60 * 60;
// KEYS[1] hits; ARGV: max, seed (when the key is missing), consume (1/0), ttl. 1 = allowed.
const CLAIM_CLICK_SCRIPT = `
local n = tonumber(redis.call('GET', KEYS[1]))
if n == nil then n = tonumber(ARGV[2]) end
if n >= tonumber(ARGV[1]) then return 0 end
if ARGV[3] == '1' then redis.call('SET', KEYS[1], n + 1, 'EX', ARGV[4]) end
return 1
`;

async function claimClick(code: string, link: LinkTarget, consume: boolean): Promise<boolean> {
  try {
    const reply: unknown = await withTimeout(
      redis.send('EVAL', [
        CLAIM_CLICK_SCRIPT,
        '1',
        linkHitsKey(code),
        String(link.maxClicks ?? 0),
        String(link.totalClicks ?? 0),
        consume ? '1' : '0',
        String(HITS_TTL_SECONDS),
      ]),
      REDIS_REQUEST_TIMEOUT_MS,
      'redis click limit',
    );
    return Number(reply) !== 0;
  } catch (err) {
    log.warn('Click limit check failed, allowing', { err });
    return true;
  }
}

function publishClick(event: ClickEvent): void {
  if (pendingPublishes >= MAX_PENDING_PUBLISHES) {
    log.warn('Click dropped: too many pending publishes', { pending: pendingPublishes });
    return;
  }
  pendingPublishes += 1;
  const command = redis.send('XADD', [
    CLICKS_STREAM,
    'MAXLEN',
    '~',
    String(CLICKS_STREAM_MAX_LEN),
    '*',
    ...toStreamFields(event),
  ]);
  // The counter follows the command itself (not the timeout) so stuck commands stay counted.
  const release = () => {
    pendingPublishes -= 1;
  };
  void command.then(release, release);
  // Not awaited: the redirect never waits on analytics.
  withTimeout(command, PUBLISH_TIMEOUT_MS, 'redis click publish').catch((err: unknown) =>
    log.error('Failed to publish click', { err }),
  );
}

export const redirectDeps: RedirectDeps = {
  cache: {
    get: (key) => withTimeout(redis.get(key), REDIS_REQUEST_TIMEOUT_MS, 'redis link cache read'),
    set: async (key, value, ttlSeconds, mode) => {
      const args =
        mode === 'if-absent' ? ['EX', String(ttlSeconds), 'NX'] : ['EX', String(ttlSeconds)];
      await withTimeout(
        redis.set(key, value, ...args),
        REDIS_REQUEST_TIMEOUT_MS,
        'redis link cache write',
      );
    },
  },
  findLink: findLinkTarget,
  publishClick,
  claimClick,
  isBot: (userAgent) => isbot(userAgent),
  onError: (message, err) => log.warn(message, { err }),
};

// Call after the DELETE commits. Plain SET on purpose: it must overwrite any positive entry,
// while cache fills use SET NX and so never undo it.
export async function invalidateLinkCache(codes: readonly string[]): Promise<void> {
  if (codes.length === 0) return;
  try {
    await Promise.all(
      codes.map((code) =>
        redis.set(linkCacheKey(code), NEGATIVE_CACHE_MARKER, 'EX', NEGATIVE_CACHE_TTL_SECONDS),
      ),
    );
  } catch (err) {
    log.error('Failed to invalidate link cache', { err, count: codes.length });
  }
}

/** Called when pausing a link so cached redirects stop immediately. */
export async function markLinkGoneCache(code: string): Promise<void> {
  try {
    await redis.set(linkCacheKey(code), GONE_CACHE_MARKER, 'EX', NEGATIVE_CACHE_TTL_SECONDS);
  } catch (err) {
    log.error('Failed to mark link gone in cache', { err });
  }
}

/** Called after creating or reactivating a link, in case its code was negative/gone-cached. */
export async function clearLinkCache(code: string): Promise<void> {
  try {
    await redis.del(linkCacheKey(code), linkHitsKey(code));
  } catch (err) {
    log.warn('Failed to clear link cache', { err });
  }
}
