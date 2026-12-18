import { and, desc, eq, exists, ilike, or, type SQL, sql } from 'drizzle-orm';
import { db } from '@/db';
import { type Link, links, linkTags, user } from '@/db/schema';
import { generateLinkCode, isValidLinkCode } from '@/domains/links/link-code';
import {
  decodeClicksCursor,
  decodeLinkCursor,
  encodeClicksCursor,
  encodeLinkCursor,
} from '@/domains/links/link-cursor';
import type {
  AdminLinkItem,
  AdminLinkPage,
  AdminListLinksQuery,
  LinkItem,
  LinkPage,
  ListLinksQuery,
  UpdateLinkBody,
} from '@/domains/links/links.schema';
import { DEFAULT_PAGE_SIZE } from '@/domains/links/links.schema';
import { fetchPageMetadata } from '@/domains/links/metadata';
import type { MetadataStatus } from '@/domains/links/link-metadata.shared';
import type { MetadataJobDeps, MetadataPatch } from '@/domains/links/metadata-job';
import { enqueueMetadataJob } from '@/domains/links/metadata-queue.api';
import { getTagsForLinkIds, setLinkTags } from '@/domains/links/tags.api';
import type { TagItem } from '@/domains/links/tags.schema';
import type { UrlRejection } from '@/domains/links/url-rules.shared';
import { checkDestinationUrl } from '@/domains/links/url-safety';
import {
  clearLinkCache,
  invalidateLinkCache,
  markLinkGoneCache,
} from '@/domains/redirect/redirect.api';
import { env } from '@/lib/env';
import { withTimeout } from '@/lib/timeout';

const MAX_CODE_ATTEMPTS = 5;
// On top of fetchPageMetadata's own 5 s (which does not cover DNS); stays under the worker's
// shutdown budget.
const METADATA_JOB_TIMEOUT_MS = 8_000;
const PUBLIC_BASE_URL = env.PUBLIC_BASE_URL.replace(/\/+$/, '');
// Short links to the app itself would loop or lend our domain to phishing.
const OWN_HOSTS = [
  ...new Set([env.PUBLIC_BASE_URL, env.BETTER_AUTH_URL].map((url) => new URL(url).hostname)),
];

export function toLinkItem(row: Link, tagsList: TagItem[] = []): LinkItem {
  return {
    code: row.code,
    url: row.url,
    shortUrl: `${PUBLIC_BASE_URL}/${row.code}`,
    title: row.title,
    description: row.description,
    image: row.image,
    metadataStatus: row.metadataStatus,
    totalClicks: row.totalClicks,
    isActive: row.isActive,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    maxClicks: row.maxClicks,
    tags: tagsList,
    lastClickAt: row.lastClickAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function parseExpiry(
  raw: string | null | undefined,
): { ok: true; value: Date | null | undefined } | { ok: false } {
  if (raw === undefined) return { ok: true, value: undefined };
  if (raw === null || raw.trim() === '') return { ok: true, value: null };
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return { ok: false };
  return { ok: true, value: new Date(ms) };
}

export type CreateLinkResult =
  | { ok: true; link: LinkItem }
  | { ok: false; kind: 'invalid_url'; reason: UrlRejection }
  | { ok: false; kind: 'invalid_code' | 'code_taken' | 'auth_required' | 'invalid_expiry' };

/** Creates a link for `userId` (null = anonymous). Custom codes, expiry, click limit and tags require auth. */
export async function createLink(input: {
  url: string;
  userId: string | null;
  customCode?: string;
  expiresAt?: string | null;
  maxClicks?: number | null;
  tagIds?: string[];
}): Promise<CreateLinkResult> {
  const check = checkDestinationUrl(input.url, { blockedHosts: OWN_HOSTS });
  if (!check.ok) return { ok: false, kind: 'invalid_url', reason: check.reason };

  const expiry = parseExpiry(input.expiresAt);
  if (!expiry.ok) return { ok: false, kind: 'invalid_expiry' };

  const customCode = input.customCode?.trim();
  const hasUserFeatures = Boolean(
    customCode || expiry.value || input.maxClicks || input.tagIds?.length,
  );
  if (hasUserFeatures && input.userId === null) return { ok: false, kind: 'auth_required' };

  const insertAndFinalize = async (code: string): Promise<LinkItem | null> => {
    const [row] = await db
      .insert(links)
      .values({
        code,
        url: check.url,
        userId: input.userId,
        ...(expiry.value ? { expiresAt: expiry.value } : {}),
        ...(input.maxClicks ? { maxClicks: input.maxClicks } : {}),
      })
      .onConflictDoNothing({ target: links.code })
      .returning();

    if (!row) return null;
    enqueueMetadataJob(row.id, row.url);
    await clearLinkCache(row.code);
    const assignedTags =
      input.userId && input.tagIds?.length
        ? await setLinkTags(input.userId, row.id, input.tagIds)
        : [];
    return toLinkItem(row, assignedTags);
  };

  if (customCode) {
    if (!isValidLinkCode(customCode)) return { ok: false, kind: 'invalid_code' };
    const link = await insertAndFinalize(customCode);
    return link ? { ok: true, link } : { ok: false, kind: 'code_taken' };
  }

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const link = await insertAndFinalize(generateLinkCode());
    if (link) return { ok: true, link };
  }

  throw new Error(`Could not allocate a unique link code after ${MAX_CODE_ATTEMPTS} attempts`);
}

export type UpdateLinkResult =
  | { ok: true; link: LinkItem }
  | { ok: false; kind: 'not_found' | 'invalid_expiry' }
  | { ok: false; kind: 'invalid_url'; reason: UrlRejection };

export async function updateUserLink(
  userId: string,
  code: string,
  patch: UpdateLinkBody,
): Promise<UpdateLinkResult> {
  const updates: {
    url?: string;
    title?: string | null;
    metadataStatus?: null;
    isActive?: boolean;
    expiresAt?: Date | null;
    maxClicks?: number | null;
  } = {};

  if (patch.url !== undefined) {
    const check = checkDestinationUrl(patch.url, { blockedHosts: OWN_HOSTS });
    if (!check.ok) return { ok: false, kind: 'invalid_url', reason: check.reason };
    updates.url = check.url;
  }

  if (patch.title !== undefined) {
    const trimmed = patch.title?.trim() ?? '';
    updates.title = trimmed.length > 0 ? trimmed : null;
  }

  if (patch.isActive !== undefined) updates.isActive = patch.isActive;

  const expiry = parseExpiry(patch.expiresAt);
  if (!expiry.ok) return { ok: false, kind: 'invalid_expiry' };
  if (expiry.value !== undefined) updates.expiresAt = expiry.value;
  if (patch.maxClicks !== undefined) updates.maxClicks = patch.maxClicks;

  // A new destination is scraped again: the previous outcome no longer applies.
  if (updates.url !== undefined && updates.title === undefined) updates.metadataStatus = null;

  const hasFieldUpdates = Object.keys(updates).length > 0;
  let row: Link | undefined;

  if (hasFieldUpdates) {
    [row] = await db
      .update(links)
      .set(updates)
      .where(and(eq(links.code, code), eq(links.userId, userId)))
      .returning();
  } else {
    [row] = await db
      .select()
      .from(links)
      .where(and(eq(links.code, code), eq(links.userId, userId)))
      .limit(1);
  }

  if (!row) return { ok: false, kind: 'not_found' };

  if (updates.isActive === false) {
    await markLinkGoneCache(row.code);
  } else if (
    updates.url !== undefined ||
    updates.isActive === true ||
    updates.expiresAt !== undefined ||
    updates.maxClicks !== undefined
  ) {
    await clearLinkCache(row.code);
  }

  if (updates.url !== undefined && updates.title === undefined) {
    enqueueMetadataJob(row.id, row.url);
  }

  const tagsList =
    patch.tagIds !== undefined
      ? await setLinkTags(userId, row.id, patch.tagIds)
      : ((await getTagsForLinkIds([row.id])).get(row.id) ?? []);

  return { ok: true, link: toLinkItem(row, tagsList) };
}

/** Row-value comparison so Postgres can walk the (…, created_at desc, id desc) index directly. */
function beforeCursor(rawCursor: string | undefined): SQL | undefined | null {
  if (rawCursor === undefined) return undefined;
  const cursor = decodeLinkCursor(rawCursor);
  if (!cursor) return null;
  return sql`(${links.createdAt}, ${links.id}) < (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`;
}

function beforeClicksCursor(rawCursor: string | undefined): SQL | undefined | null {
  if (rawCursor === undefined) return undefined;
  const cursor = decodeClicksCursor(rawCursor);
  if (!cursor) return null;
  return sql`(${links.totalClicks}, ${links.id}) < (${cursor.totalClicks}, ${cursor.id}::uuid)`;
}

function pageOf<T>(
  rows: T[],
  limit: number,
  encode: (tail: T) => string,
): { items: T[]; next: string | null } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const tail = items.at(-1);
  const next = hasMore && tail ? encode(tail) : null;
  return { items, next };
}

/** The user's links, newest or most clicked first. Null when `cursor` is malformed. */
export async function listUserLinks(
  userId: string,
  query: ListLinksQuery,
): Promise<LinkPage | null> {
  const sort = query.sort ?? 'recent';
  const cursorCondition =
    sort === 'clicks' ? beforeClicksCursor(query.cursor) : beforeCursor(query.cursor);
  if (cursorCondition === null) return null;
  const limit = query.limit ?? DEFAULT_PAGE_SIZE;

  const term = query.q?.trim();
  const pattern = term ? `%${escapeLike(term)}%` : undefined;
  const search = pattern
    ? or(ilike(links.code, pattern), ilike(links.url, pattern), ilike(links.title, pattern))
    : undefined;

  const tagFilter = query.tagId
    ? exists(
        db
          .select({ one: sql`1` })
          .from(linkTags)
          .where(and(eq(linkTags.linkId, links.id), eq(linkTags.tagId, query.tagId))),
      )
    : undefined;

  const orderBy =
    sort === 'clicks'
      ? [desc(links.totalClicks), desc(links.id)]
      : [desc(links.createdAt), desc(links.id)];

  const rows = await db
    .select()
    .from(links)
    .where(and(eq(links.userId, userId), search, tagFilter, cursorCondition))
    .orderBy(...orderBy)
    .limit(limit + 1);

  const { items, next } = pageOf(rows, limit, (tail) =>
    sort === 'clicks'
      ? encodeClicksCursor({ totalClicks: tail.totalClicks, id: tail.id })
      : encodeLinkCursor({ createdAt: tail.createdAt, id: tail.id }),
  );
  const tagsMap = await getTagsForLinkIds(items.map((item) => item.id));
  return { items: items.map((item) => toLinkItem(item, tagsMap.get(item.id))), nextCursor: next };
}

export async function getUserLink(userId: string, code: string): Promise<LinkItem | null> {
  const [row] = await db
    .select()
    .from(links)
    .where(and(eq(links.code, code), eq(links.userId, userId)))
    .limit(1);
  if (!row) return null;
  const tagsMap = await getTagsForLinkIds([row.id]);
  return toLinkItem(row, tagsMap.get(row.id));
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

  const { items, next } = pageOf(rows, limit, (row) =>
    encodeLinkCursor({ createdAt: row.link.createdAt, id: row.link.id }),
  );
  const tagsMap = await getTagsForLinkIds(items.map((item) => item.link.id));
  const mapped: AdminLinkItem[] = items.map((row) => ({
    ...toLinkItem(row.link, tagsMap.get(row.link.id)),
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

async function linkExists(linkId: string): Promise<boolean> {
  const [row] = await db.select({ id: links.id }).from(links).where(eq(links.id, linkId)).limit(1);
  return row !== undefined;
}

// Sets only the fields in `patch` plus the outcome; false when the link is gone. A failed
// re-scrape never downgrades an 'ok' link.
async function saveLinkMetadata(
  linkId: string,
  patch: MetadataPatch,
  status: MetadataStatus,
): Promise<boolean> {
  const updated = await db
    .update(links)
    .set({
      ...patch,
      metadataStatus:
        status === 'ok'
          ? status
          : sql`CASE WHEN ${links.metadataStatus} = 'ok' THEN 'ok' ELSE ${status} END`,
    })
    .where(eq(links.id, linkId))
    .returning({ id: links.id });
  return updated.length > 0;
}

export const metadataJobDeps: MetadataJobDeps = {
  linkExists,
  fetchMetadata: (url) =>
    withTimeout(fetchPageMetadata(url), METADATA_JOB_TIMEOUT_MS, 'metadata fetch'),
  saveMetadata: saveLinkMetadata,
  now: () => Date.now(),
  random: () => Math.random(),
};
