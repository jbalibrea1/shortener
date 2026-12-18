import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { linkTags, tags } from '@/db/schema';
import type { CreateTagBody, TagItem } from '@/domains/links/tags.schema';

export async function listUserTags(userId: string): Promise<TagItem[]> {
  return db
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(tags)
    .where(eq(tags.userId, userId))
    .orderBy(asc(tags.name));
}

export type CreateTagResult =
  | { ok: true; tag: TagItem }
  | { ok: false; kind: 'invalid' | 'duplicate' };

export async function createUserTag(
  userId: string,
  input: CreateTagBody,
): Promise<CreateTagResult> {
  const name = input.name.trim();
  if (!name) return { ok: false, kind: 'invalid' };

  const [row] = await db
    .insert(tags)
    .values({ userId, name, color: input.color ?? 'slate' })
    .onConflictDoNothing()
    .returning({ id: tags.id, name: tags.name, color: tags.color });

  return row ? { ok: true, tag: row } : { ok: false, kind: 'duplicate' };
}

export async function deleteUserTag(userId: string, tagId: string): Promise<boolean> {
  const deleted = await db
    .delete(tags)
    .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
    .returning({ id: tags.id });
  return deleted.length > 0;
}

export async function getTagsForLinkIds(
  linkIds: readonly string[],
): Promise<Map<string, TagItem[]>> {
  const result = new Map<string, TagItem[]>();
  if (linkIds.length === 0) return result;

  const rows = await db
    .select({
      linkId: linkTags.linkId,
      id: tags.id,
      name: tags.name,
      color: tags.color,
    })
    .from(linkTags)
    .innerJoin(tags, eq(tags.id, linkTags.tagId))
    .where(inArray(linkTags.linkId, [...linkIds]))
    .orderBy(asc(tags.name));

  for (const row of rows) {
    const list = result.get(row.linkId) ?? [];
    list.push({ id: row.id, name: row.name, color: row.color });
    result.set(row.linkId, list);
  }
  return result;
}

export async function setLinkTags(
  userId: string,
  linkId: string,
  tagIds: readonly string[],
): Promise<TagItem[]> {
  const uniqueIds = [...new Set(tagIds)];
  return db.transaction(async (tx) => {
    const owned =
      uniqueIds.length > 0
        ? await tx
            .select({ id: tags.id, name: tags.name, color: tags.color })
            .from(tags)
            .where(and(eq(tags.userId, userId), inArray(tags.id, uniqueIds)))
            .orderBy(asc(tags.name))
        : [];

    await tx.delete(linkTags).where(eq(linkTags.linkId, linkId));
    if (owned.length > 0) {
      await tx.insert(linkTags).values(owned.map((tag) => ({ linkId, tagId: tag.id })));
    }
    return owned;
  });
}
