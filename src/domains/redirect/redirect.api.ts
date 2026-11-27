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
  type LinkTarget,
  linkCacheKey,
  NEGATIVE_CACHE_MARKER,
  NEGATIVE_CACHE_TTL_SECONDS,
  type RedirectDeps,
} from '@/domains/redirect/redirect';
import { logger } from '@/lib/logger';
import { REDIS_REQUEST_TIMEOUT_MS, redis } from '@/lib/redis';
import { withTimeout } from '@/lib/timeout';

const log = logger.child({ domain: 'redirect' });

/**
 * Upper bound of XADDs awaiting a reply. withTimeout cannot cancel a command stuck on a half-open
 * connection, so past this many clicks are dropped instead of piling up promises in memory.
 */
const MAX_PENDING_PUBLISHES = 1_000;
/** Only for logging: a slow publish never delays the response anyway. */
const PUBLISH_TIMEOUT_MS = 1_000;
let pendingPublishes = 0;

async function findLinkTarget(code: string): Promise<LinkTarget | null> {
  const [row] = await db
    .select({ id: links.id, url: links.url })
    .from(links)
    .where(eq(links.code, code))
    .limit(1);
  return row ?? null;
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
  isBot: (userAgent) => isbot(userAgent),
  onError: (message, err) => log.warn(message, { err }),
};

/**
 * Called after deleting links (once the DELETE has committed): stores the negative marker so the
 * next hits are answered from Redis without a Postgres round trip. Plain SET on purpose: it must
 * overwrite any positive entry, while redirect cache fills use SET NX and so never undo it.
 */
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

/** Called after creating a link, in case its code was probed (and negative-cached) before. */
export async function clearLinkCache(code: string): Promise<void> {
  try {
    await redis.del(linkCacheKey(code));
  } catch (err) {
    log.warn('Failed to clear link cache', { err });
  }
}
