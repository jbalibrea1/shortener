/**
 * Writes the dev seed. Only imported by scripts/seed-dev.ts once the safety checks have passed,
 * so nothing (db, redis, auth) is even constructed for a refused target.
 */
import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { clicks, linkDailyDims, linkDailyStats, links, user } from '@/db/schema';
import { CLICK_BATCH_SIZE, persistClicks, RETENTION_DAYS } from '@/domains/analytics/ingest.api';
import { auth } from '@/domains/auth/auth.api';
import { isValidLinkCode } from '@/domains/links/link-code';
import { checkDestinationUrl } from '@/domains/links/url-safety';
import { clearLinkCache } from '@/domains/redirect/redirect.api';
import { env } from '@/lib/env';
import { connectRedis } from '@/lib/redis';
import { createVisitors, enrichSeedClicks, planStreamClicks } from './seed-clicks';
import {
  SEED_LINKS,
  SEED_USERS,
  SEED_VISITORS,
  type SeedLink,
  type SeedOwner,
  type SeedUser,
} from './seed-fixtures';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeedOptions {
  resetClicks: boolean;
  passwords: Record<SeedOwner, string>;
}

export interface SeedSummary {
  usersCreated: number;
  linksCreated: number;
  linksSeeded: number;
  clicksInserted: number;
  cacheCleared: boolean;
}

interface SeededLinkRow {
  fixture: SeedLink;
  id: string;
  createdAt: Date;
  totalClicks: number;
}

// ---------------------------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------------------------

async function findUserId(email: string): Promise<string | null> {
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = lower(${email})`)
    .limit(1);
  return row?.id ?? null;
}

/** Signs the user up through Better Auth (correct password hashing) unless the email exists. */
async function ensureUser(
  seed: SeedUser,
  password: string,
): Promise<{ id: string; created: boolean }> {
  const existing = await findUserId(seed.email);
  const id =
    existing ??
    (await auth.api.signUpEmail({ body: { name: seed.name, email: seed.email, password } })).user
      .id;

  // Single UPDATE, no read-then-write. Sign-up always creates unverified users with role `user`.
  await db.update(user).set({ role: seed.role, emailVerified: true }).where(eq(user.id, id));
  return { id, created: existing === null };
}

async function ensureUsers(
  passwords: SeedOptions['passwords'],
): Promise<{ ids: Map<SeedOwner, string>; created: number }> {
  const ids = new Map<SeedOwner, string>();
  let created = 0;
  // Sequential on purpose: tiny list, and clearer progress output.
  for (const seed of SEED_USERS) {
    const result = await ensureUser(seed, passwords[seed.key]);
    ids.set(seed.key, result.id);
    if (result.created) created += 1;
    console.log(
      `  user ${seed.email}: ${result.created ? 'created' : 'exists (password unchanged)'}`,
    );
  }
  return { ids, created };
}

// ---------------------------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------------------------

function ownerId(fixture: SeedLink, userIds: Map<SeedOwner, string>): string | null {
  if (fixture.owner === null) return null;
  const id = userIds.get(fixture.owner);
  if (!id) throw new Error(`Seed user ${fixture.owner} is missing`);
  return id;
}

function normalizedUrl(fixture: SeedLink): string {
  if (!isValidLinkCode(fixture.code)) throw new Error(`Invalid seed code ${fixture.code}`);
  const blockedHosts = [env.PUBLIC_BASE_URL, env.BETTER_AUTH_URL].map(
    (url) => new URL(url).hostname,
  );
  const check = checkDestinationUrl(fixture.url, { blockedHosts });
  if (!check.ok) throw new Error(`Seed URL for ${fixture.code} rejected: ${check.reason}`);
  return check.url;
}

/**
 * Inserts the fixed links (existing codes are left alone) and returns those the seed owns: same
 * code, owner and URL. A code taken by someone else's link is reported and never touched.
 */
async function ensureLinks(
  userIds: Map<SeedOwner, string>,
  now: number,
): Promise<{ rows: SeededLinkRow[]; created: number }> {
  const values = SEED_LINKS.map((fixture, index) => ({
    code: fixture.code,
    url: normalizedUrl(fixture),
    userId: ownerId(fixture, userIds),
    title: fixture.title,
    description: fixture.description,
    // Spread across the day too, so the list does not look generated at the same second.
    createdAt: new Date(now - fixture.daysAgo * DAY_MS - (index % 7) * 3_600_000),
  }));

  const inserted = await db
    .insert(links)
    .values(values)
    .onConflictDoNothing({ target: links.code })
    .returning({ id: links.id });

  const stored = await db
    .select({
      id: links.id,
      code: links.code,
      url: links.url,
      userId: links.userId,
      createdAt: links.createdAt,
      totalClicks: links.totalClicks,
    })
    .from(links)
    .where(
      inArray(
        links.code,
        values.map((value) => value.code),
      ),
    );

  const byCode = new Map(stored.map((row) => [row.code, row]));
  const rows: SeededLinkRow[] = [];
  for (const [index, fixture] of SEED_LINKS.entries()) {
    const expected = values[index];
    const row = byCode.get(fixture.code);
    if (!row || !expected || row.userId !== expected.userId || row.url !== expected.url) {
      console.warn(`  link ${fixture.code}: code taken by a non-seed link, skipped`);
      continue;
    }
    rows.push({ fixture, id: row.id, createdAt: row.createdAt, totalClicks: row.totalClicks });
  }
  return { rows, created: inserted.length };
}

// ---------------------------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------------------------

/** Wipes clicks and rollups of the seed's own links (and only those) in one transaction. */
async function resetClicks(rows: readonly SeededLinkRow[]): Promise<void> {
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return;
  await db.transaction(async (tx) => {
    await tx.delete(clicks).where(inArray(clicks.linkId, ids));
    await tx.delete(linkDailyStats).where(inArray(linkDailyStats.linkId, ids));
    await tx.delete(linkDailyDims).where(inArray(linkDailyDims.linkId, ids));
    await tx.update(links).set({ totalClicks: 0, lastClickAt: null }).where(inArray(links.id, ids));
  });
  for (const row of rows) row.totalClicks = 0;
  console.log(`  reset clicks of ${ids.length} seeded links`);
}

/**
 * Generates clicks for seeded links that have none yet and stores them through the worker's
 * `persistClicks`, so raw clicks, daily rollups and link counters stay consistent.
 */
async function seedClicks(
  rows: readonly SeededLinkRow[],
  now: number,
): Promise<{ links: number; inserted: number }> {
  const visitors = createVisitors(SEED_VISITORS);
  // One day of margin so the retention job never trims freshly seeded clicks.
  const oldest = now - (RETENTION_DAYS - 1) * DAY_MS;
  let seededLinks = 0;
  let inserted = 0;
  const skipped: string[] = [];

  for (const row of rows) {
    if (row.fixture.clicks === 0) continue;
    // Never mixes seed clicks into a link that already has some (a previous run or real visits).
    if (row.totalClicks > 0) {
      skipped.push(row.fixture.code);
      continue;
    }

    const planned = planStreamClicks({
      code: row.fixture.code,
      linkId: row.id,
      count: row.fixture.clicks,
      from: Math.max(row.createdAt.getTime(), oldest),
      to: now,
      visitors,
    });
    const enriched = enrichSeedClicks(planned, visitors);

    let stored = 0;
    for (let start = 0; start < enriched.length; start += CLICK_BATCH_SIZE) {
      stored += await persistClicks(enriched.slice(start, start + CLICK_BATCH_SIZE));
    }
    seededLinks += 1;
    inserted += stored;
    console.log(`  clicks ${row.fixture.code}: +${stored}`);
  }
  if (skipped.length > 0) {
    console.log(
      `  ${skipped.length} links already have clicks, skipped (--reset-clicks regenerates them)`,
    );
  }
  return { links: seededLinks, inserted };
}

// ---------------------------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------------------------

async function tryConnectRedis(): Promise<boolean> {
  try {
    await connectRedis();
    return true;
  } catch {
    return false;
  }
}

export async function runSeed(options: SeedOptions): Promise<SeedSummary> {
  const now = Date.now();
  // Optional: only used to drop cached redirects (and by Better Auth's fail-open rate limit).
  const redisUp = await tryConnectRedis();

  console.log('Users');
  const users = await ensureUsers(options.passwords);

  console.log('Links');
  const seeded = await ensureLinks(users.ids, now);
  console.log(`  ${seeded.created} created, ${seeded.rows.length - seeded.created} already there`);

  console.log('Clicks');
  if (options.resetClicks) await resetClicks(seeded.rows);
  const clickResult = await seedClicks(seeded.rows, now);

  if (redisUp) {
    await Promise.all(seeded.rows.map((row) => clearLinkCache(row.fixture.code)));
  } else {
    console.warn('Redis unreachable: cached redirects (link:{code}) were not cleared');
  }

  return {
    usersCreated: users.created,
    linksCreated: seeded.created,
    linksSeeded: clickResult.links,
    clicksInserted: clickResult.inserted,
    cacheCleared: redisUp,
  };
}
