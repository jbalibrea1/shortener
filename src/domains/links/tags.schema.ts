import { type Static, t } from 'elysia';
import { TAG_COLORS } from '@/domains/links/tags.shared';

export const TagColorSchema = t.UnionEnum(TAG_COLORS);

export const TagItem = t.Object({
  id: t.String(),
  name: t.String(),
  color: TagColorSchema,
});

export type TagItem = Static<typeof TagItem>;

export const CreateTagBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 32 }),
  color: t.Optional(TagColorSchema),
});

export type CreateTagBody = Static<typeof CreateTagBody>;

export const TagIdParams = t.Object({
  id: t.String({
    pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  }),
});
