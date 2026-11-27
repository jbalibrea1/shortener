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
import { redis } from '@/lib/redis';

const log = logger.child({ domain: 'redirect' });

async function findLinkTarget(code: string): Promise<LinkTarget | null> {
  const [row] = await db
    .select({ id: links.id, url: links.url })
    .from(links)
    .where(eq(links.code, code))
    .limit(1);
  return row ?? null;
}

function publishClick(event: ClickEvent): void {
  // Not awaited: the redirect never waits on analytics.
  redis
    .send('XADD', [
      CLICKS_STREAM,
      'MAXLEN',
      '~',
      String(CLICKS_STREAM_MAX_LEN),
      '*',
      ...toStreamFields(event),
    ])
    .catch((err: unknown) => log.error('Failed to publish click', { err }));
}

export const redirectDeps: RedirectDeps = {
  cache: {
    get: (key) => redis.get(key),
    set: async (key, value, ttlSeconds) => {
      await redis.set(key, value, 'EX', ttlSeconds);
    },
  },
  findLink: findLinkTarget,
  publishClick,
  isBot: (userAgent) => isbot(userAgent),
  onError: (message, err) => log.warn(message, { err }),
};

/**
 * Called after deleting links: stores the negative marker (the codes are gone) so the next hits
 * are answered from Redis without a Postgres round trip.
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
