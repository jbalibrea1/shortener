import { and, desc, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { db } from '@/db';
import { type Link, links, user } from '@/db/schema';
import { generateLinkCode } from '@/domains/links/link-code';
import { decodeLinkCursor, encodeLinkCursor } from '@/domains/links/link-cursor';
import type {
  AdminLinkItem,
  AdminLinkPage,
  AdminListLinksQuery,
  LinkItem,
  LinkPage,
  ListLinksQuery,
} from '@/domains/links/links.schema';
import { DEFAULT_PAGE_SIZE } from '@/domains/links/links.schema';
import { fetchPageMetadata, type PageMetadata } from '@/domains/links/metadata';
import { encodeMetadataJob, METADATA_QUEUE, type MetadataJob } from '@/domains/links/metadata-job';
import type { UrlRejection } from '@/domains/links/url-rules.shared';
import { checkDestinationUrl } from '@/domains/links/url-safety';
import { clearLinkCache, invalidateLinkCache } from '@/domains/redirect/redirect.api';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';
import { redis } from '@/lib/redis';

const log = logger.child({ domain: 'links' });

const MAX_CODE_ATTEMPTS = 5;
const PUBLIC_BASE_URL = env.PUBLIC_BASE_URL.replace(/\/+$/, '');
// Short links to the app itself would loop or lend our domain to phishing.
const OWN_HOSTS = [
  ...new Set([env.PUBLIC_BASE_URL, env.BETTER_AUTH_URL].map((url) => new URL(url).hostname)),
];

export function toLinkItem(row: Link): LinkItem {
  return {
    code: row.code,
    url: row.url,
    shortUrl: `${PUBLIC_BASE_URL}/${row.code}`,
    title: row.title,
    description: row.description,
    image: row.image,
    totalClicks: row.totalClicks,
    lastClickAt: row.lastClickAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function enqueueMetadataJob(linkId: string, url: string): Promise<void> {
  try {
    await redis.lpush(METADATA_QUEUE, encodeMetadataJob({ linkId, url }));
  } catch (err) {
    // Metadata is cosmetic: never fail link creation over it.
    log.warn('Failed to enqueue metadata job', { err, linkId });
  }
}

export type CreateLinkResult = { ok: true; link: LinkItem } | { ok: false; reason: UrlRejection };

/** Creates a link for `userId` (null = anonymous). Code collisions are retried, nothing else. */
export async function createLink(input: {
  url: string;
  userId: string | null;
}): Promise<CreateLinkResult> {
  const check = checkDestinationUrl(input.url, { blockedHosts: OWN_HOSTS });
  if (!check.ok) return check;

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const [row] = await db
      .insert(links)
      .values({ code: generateLinkCode(), url: check.url, userId: input.userId })
      .onConflictDoNothing({ target: links.code })
      .returning();

    if (row) {
      await Promise.all([clearLinkCache(row.code), enqueueMetadataJob(row.id, row.url)]);
      return { ok: true, link: toLinkItem(row) };
    }
  }

  throw new Error(`Could not allocate a unique link code after ${MAX_CODE_ATTEMPTS} attempts`);
}

/** Row-value comparison so Postgres can walk the (…, created_at desc, id desc) index directly. */
function beforeCursor(rawCursor: string | undefined): SQL | undefined | null {
  if (rawCursor === undefined) return undefined;
  const cursor = decodeLinkCursor(rawCursor);
  if (!cursor) return null;
  return sql`(${links.createdAt}, ${links.id}) < (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`;
}

function pageOf<T>(
  rows: T[],
  limit: number,
  last: (row: T) => Link,
): { items: T[]; next: string | null } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const tail = items.at(-1);
  const next =
    hasMore && tail
      ? encodeLinkCursor({ createdAt: last(tail).createdAt, id: last(tail).id })
      : null;
  return { items, next };
}

/** The user's links, newest first. Null when `cursor` is malformed. */
export async function listUserLinks(
  userId: string,
  query: ListLinksQuery,
): Promise<LinkPage | null> {
  const cursorCondition = beforeCursor(query.cursor);
  if (cursorCondition === null) return null;
  const limit = query.limit ?? DEFAULT_PAGE_SIZE;

  const rows = await db
    .select()
    .from(links)
    .where(and(eq(links.userId, userId), cursorCondition))
    .orderBy(desc(links.createdAt), desc(links.id))
    .limit(limit + 1);

  const { items, next } = pageOf(rows, limit, (row) => row);
  return { items: items.map(toLinkItem), nextCursor: next };
}

export async function getUserLink(userId: string, code: string): Promise<LinkItem | null> {
  const [row] = await db
    .select()
    .from(links)
    .where(and(eq(links.code, code), eq(links.userId, userId)))
    .limit(1);
  return row ? toLinkItem(row) : null;
}

/** Link id and counter if it exists and belongs to `userId` (ownership check for analytics). */
export async function findOwnedLink(
  userId: string,
  code: string,
): Promise<{ id: string; totalClicks: number } | null> {
  const [row] = await db
    .select({ id: links.id, totalClicks: links.totalClicks })
    .from(links)
    .where(and(eq(links.code, code), eq(links.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Deletes the link only if `userId` owns it. False means "not found" (no ownership leak). */
export async function deleteUserLink(userId: string, code: string): Promise<boolean> {
  const deleted = await db
    .delete(links)
    .where(and(eq(links.code, code), eq(links.userId, userId)))
    .returning({ code: links.code });
  await invalidateLinkCache(deleted.map((row) => row.code));
  return deleted.length > 0;
}

/** Codes of every link of a user, to invalidate their cache once the user is deleted. */
export async function listUserLinkCodes(userId: string): Promise<string[]> {
  const rows = await db.select({ code: links.code }).from(links).where(eq(links.userId, userId));
  return rows.map((row) => row.code);
}

export async function updateLinkMetadata(linkId: string, metadata: PageMetadata): Promise<void> {
  await db
    .update(links)
    .set({ title: metadata.title, description: metadata.description, image: metadata.image })
    .where(eq(links.id, linkId));
}

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Every link (newest first), optionally filtered by code/URL substring. Null on bad cursor. */
export async function listAllLinks(query: AdminListLinksQuery): Promise<AdminLinkPage | null> {
  const cursorCondition = beforeCursor(query.cursor);
  if (cursorCondition === null) return null;
  const limit = query.limit ?? DEFAULT_PAGE_SIZE;

  const term = query.q?.trim();
  const pattern = term ? `%${escapeLike(term)}%` : undefined;
  const search = pattern ? or(ilike(links.code, pattern), ilike(links.url, pattern)) : undefined;

  const rows = await db
    .select({
      link: links,
      owner: { id: user.id, email: user.email, name: user.name },
    })
    .from(links)
    .leftJoin(user, eq(links.userId, user.id))
    .where(and(search, cursorCondition))
    .orderBy(desc(links.createdAt), desc(links.id))
    .limit(limit + 1);

  const { items, next } = pageOf(rows, limit, (row) => row.link);
  const mapped: AdminLinkItem[] = items.map((row) => ({
    ...toLinkItem(row.link),
    owner: row.owner,
  }));
  return { items: mapped, nextCursor: next };
}

export async function deleteAnyLink(code: string): Promise<boolean> {
  const deleted = await db
    .delete(links)
    .where(eq(links.code, code))
    .returning({ code: links.code });
  await invalidateLinkCache(deleted.map((row) => row.code));
  return deleted.length > 0;
}

// ---------------------------------------------------------------------------------------------
// Metadata (worker)
// ---------------------------------------------------------------------------------------------

/** Scrapes preview metadata for a link and stores it. Failures only leave the fields empty. */
export async function runMetadataJob(job: MetadataJob): Promise<void> {
  try {
    const metadata = await fetchPageMetadata(job.url);
    if (metadata) await updateLinkMetadata(job.linkId, metadata);
  } catch (err) {
    const reason = err instanceof Error ? err.name : 'unknown';
    log.info('Metadata fetch skipped', { linkId: job.linkId, reason });
  }
}
