import { type Static, t } from 'elysia';
import { METADATA_STATUSES } from '@/domains/links/link-metadata.shared';
import { TagItem } from '@/domains/links/tags.schema';
import { MAX_URL_LENGTH, URL_REJECTIONS } from '@/domains/links/url-rules.shared';
import { SHORT_CODE_PATTERN } from '@/lib/reserved-paths';

export const MAX_CLICKS_LIMIT = 1_000_000;
const MaxClicks = t.Optional(t.Nullable(t.Integer({ minimum: 1, maximum: MAX_CLICKS_LIMIT })));

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export const LinkCodeParams = t.Object({
  code: t.String({ pattern: `^${SHORT_CODE_PATTERN}$` }),
});

export const CreateLinkBody = t.Object({
  url: t.String({ minLength: 1, maxLength: MAX_URL_LENGTH }),
  customCode: t.Optional(
    t.String({ minLength: 4, maxLength: 16, pattern: `^${SHORT_CODE_PATTERN}$` }),
  ),
  expiresAt: t.Optional(t.Nullable(t.String())),
  maxClicks: MaxClicks,
  tagIds: t.Optional(t.Array(t.String())),
});

export type CreateLinkBody = Static<typeof CreateLinkBody>;

export const UpdateLinkBody = t.Object({
  url: t.Optional(t.String({ minLength: 1, maxLength: MAX_URL_LENGTH })),
  title: t.Optional(t.Nullable(t.String({ maxLength: 200 }))),
  isActive: t.Optional(t.Boolean()),
  expiresAt: t.Optional(t.Nullable(t.String())),
  maxClicks: MaxClicks,
  tagIds: t.Optional(t.Array(t.String())),
});

export type UpdateLinkBody = Static<typeof UpdateLinkBody>;

const Cursor = t.String({ minLength: 1, maxLength: 200 });
const PageSize = t.Integer({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE });

export const LINK_SORT_OPTIONS = ['recent', 'clicks'] as const;
export type LinkSort = (typeof LINK_SORT_OPTIONS)[number];

export const ListLinksQuery = t.Object({
  cursor: t.Optional(Cursor),
  limit: t.Optional(PageSize),
  q: t.Optional(t.String({ maxLength: 200 })),
  sort: t.Optional(t.UnionEnum(LINK_SORT_OPTIONS)),
  tagId: t.Optional(
    t.String({
      pattern: '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
    }),
  ),
});

export type ListLinksQuery = Static<typeof ListLinksQuery>;

export const AdminListLinksQuery = t.Object({
  cursor: t.Optional(Cursor),
  limit: t.Optional(PageSize),
  /** Case-insensitive substring match on code or destination URL. */
  q: t.Optional(t.String({ maxLength: 200 })),
});

export type AdminListLinksQuery = Static<typeof AdminListLinksQuery>;

export const LinkItem = t.Object({
  code: t.String(),
  url: t.String(),
  /** Full public short URL, e.g. https://example.com/aB3xY_9 */
  shortUrl: t.String(),
  title: t.Nullable(t.String()),
  description: t.Nullable(t.String()),
  image: t.Nullable(t.String()),
  metadataStatus: t.Nullable(t.UnionEnum([...METADATA_STATUSES])),
  totalClicks: t.Number(),
  isActive: t.Boolean(),
  /** ISO 8601 */
  expiresAt: t.Nullable(t.String()),
  maxClicks: t.Nullable(t.Integer()),
  tags: t.Array(TagItem),
  /** ISO 8601 */
  lastClickAt: t.Nullable(t.String()),
  /** ISO 8601 */
  createdAt: t.String(),
});

export type LinkItem = Static<typeof LinkItem>;

export const LinkOwner = t.Object({
  id: t.String(),
  email: t.String(),
  name: t.String(),
});

export const AdminLinkItem = t.Composite([LinkItem, t.Object({ owner: t.Nullable(LinkOwner) })]);

export type AdminLinkItem = Static<typeof AdminLinkItem>;

export const LinkPage = t.Object({
  items: t.Array(LinkItem),
  /** Opaque; pass back as `cursor` to get the next page. Null on the last page. */
  nextCursor: t.Nullable(t.String()),
});

export type LinkPage = Static<typeof LinkPage>;

export const AdminLinkPage = t.Object({
  items: t.Array(AdminLinkItem),
  nextCursor: t.Nullable(t.String()),
});

export type AdminLinkPage = Static<typeof AdminLinkPage>;

export const InvalidUrlBody = t.Object({
  error: t.String(),
  code: t.Literal('INVALID_URL'),
  reason: t.UnionEnum(URL_REJECTIONS),
});

export const DeletedBody = t.Object({ success: t.Literal(true) });
