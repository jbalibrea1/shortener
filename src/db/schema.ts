import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
// Relative import: drizzle-kit loads this file without the `@/` path alias.
import { LINK_DIMENSIONS } from '../domains/analytics/dimensions.shared';
import type { MetadataStatus } from '../domains/links/link-metadata.shared';
import { TAG_COLORS } from '../domains/links/tags.shared';

// Column names come from the keys via `casing: 'snake_case'` (see src/db/index.ts).

const timestamptz = () => timestamp({ withTimezone: true });

// Better Auth tables: shape matches `@better-auth/cli generate` for 'pg', but with timestamptz.

export const user = pgTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().default(false).notNull(),
  image: text(),
  createdAt: timestamptz().defaultNow().notNull(),
  updatedAt: timestamptz()
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  // admin plugin
  role: text(),
  banned: boolean().default(false),
  banReason: text(),
  banExpires: timestamptz(),
});

export const session = pgTable(
  'session',
  {
    id: text().primaryKey(),
    expiresAt: timestamptz().notNull(),
    token: text().notNull().unique(),
    createdAt: timestamptz().defaultNow().notNull(),
    updatedAt: timestamptz()
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // admin plugin
    impersonatedBy: text(),
  },
  (table) => [index('session_user_id_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamptz(),
    refreshTokenExpiresAt: timestamptz(),
    scope: text(),
    password: text(),
    createdAt: timestamptz().defaultNow().notNull(),
    updatedAt: timestamptz()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('account_user_id_idx').on(table.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamptz().notNull(),
    createdAt: timestamptz().defaultNow().notNull(),
    updatedAt: timestamptz()
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
);

export const links = pgTable(
  'links',
  {
    id: uuid().primaryKey().defaultRandom(),
    code: text().notNull().unique(),
    url: text().notNull(),
    // Null for anonymous links. Deleting the user removes their links (and, by cascade, clicks).
    userId: text().references(() => user.id, { onDelete: 'cascade' }),
    title: text(),
    description: text(),
    image: text(),
    // Outcome of the last metadata scrape; null while pending (or never scraped).
    metadataStatus: text().$type<MetadataStatus>(),
    totalClicks: bigint({ mode: 'number' }).default(0).notNull(),
    lastClickAt: timestamptz(),
    isActive: boolean().default(true).notNull(),
    expiresAt: timestamptz(),
    // Null = unlimited. Enforced on the redirect by a Redis counter, not by this column.
    maxClicks: integer(),
    // Millisecond precision so keyset cursors built from JS Dates compare exactly.
    createdAt: timestamp({ withTimezone: true, precision: 3 }).defaultNow().notNull(),
  },
  (table) => [
    index('links_user_id_created_at_idx').on(table.userId, table.createdAt.desc(), table.id.desc()),
    index('links_created_at_idx').on(table.createdAt.desc(), table.id.desc()),
  ],
);

/** Raw clicks, kept for 90 days (worker retention job). The IP is never stored. */
export const clicks = pgTable(
  'clicks',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    linkId: uuid()
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    ts: timestamptz().notNull(),
    country: text(),
    city: text(),
    browser: text(),
    os: text(),
    device: text(),
    referrerHost: text(),
    visitorHash: text(),
    // Redis stream entry id: makes ingestion idempotent (ON CONFLICT DO NOTHING). Nullable only
    // for rows stored before it existed; the worker always sets it. NULLs never conflict.
    streamId: text().unique('clicks_stream_id_unique'),
  },
  (table) => [
    index('clicks_link_id_ts_idx').on(table.linkId, table.ts.desc()),
    // Append-only and roughly ordered by ts: BRIN keeps the retention scan cheap.
    index('clicks_ts_brin_idx').using('brin', table.ts),
  ],
);

export const linkDailyStats = pgTable(
  'link_daily_stats',
  {
    linkId: uuid()
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    clicks: bigint({ mode: 'number' }).default(0).notNull(),
  },
  (table) => [primaryKey({ columns: [table.linkId, table.day] })],
);

export const linkDailyDims = pgTable(
  'link_daily_dims',
  {
    linkId: uuid()
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    dim: text({ enum: LINK_DIMENSIONS }).notNull(),
    value: text().notNull(),
    clicks: bigint({ mode: 'number' }).default(0).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.linkId, table.day, table.dim, table.value] }),
    check(
      'link_daily_dims_dim_check',
      sql.raw(`dim in (${LINK_DIMENSIONS.map((dim) => `'${dim}'`).join(', ')})`),
    ),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    color: text({ enum: TAG_COLORS }).default('slate').notNull(),
    createdAt: timestamptz().defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('tags_user_id_name_idx').on(table.userId, sql`lower(${table.name})`),
    index('tags_user_id_idx').on(table.userId),
  ],
);

export const linkTags = pgTable(
  'link_tags',
  {
    linkId: uuid()
      .notNull()
      .references(() => links.id, { onDelete: 'cascade' }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.linkId, table.tagId] }),
    index('link_tags_tag_id_idx').on(table.tagId),
  ],
);

export type User = typeof user.$inferSelect;
export type Link = typeof links.$inferSelect;
export type Tag = typeof tags.$inferSelect;
export type NewClick = typeof clicks.$inferInsert;
