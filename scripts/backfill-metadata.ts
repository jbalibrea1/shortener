/**
 * Re-enqueues metadata scraping for links without a title:
 * `bun run metadata:backfill [--limit=N] [--dry-run]`.
 * READS the database in DATABASE_URL and WRITES jobs to the `metadata` stream in REDIS_URL (the
 * worker then updates the links). Meant to be run by an operator, never automatically.
 *
 * Newest links first, at most --limit (default 500, max 10000) per run. Safe to repeat: jobs are
 * idempotent and never erase stored metadata. Links whose page has no title (non-HTML, 404...)
 * stay without one and are picked again on every run.
 */

const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 10_000;

export type BackfillArgs = { limit: number; dryRun: boolean };

export function parseBackfillArgs(
  argv: readonly string[],
): { ok: true; args: BackfillArgs } | { ok: false; error: string } {
  const args: BackfillArgs = { limit: DEFAULT_LIMIT, dryRun: false };
  for (const arg of argv) {
    if (arg === '--dry-run') {
      args.dryRun = true;
      continue;
    }
    const match = /^--limit=(\d+)$/.exec(arg);
    const limit = match ? Number(match[1]) : Number.NaN;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return { ok: false, error: `Invalid argument: ${arg} (--limit must be 1..${MAX_LIMIT})` };
    }
    args.limit = limit;
  }
  return { ok: true, args };
}

async function main(): Promise<number> {
  const parsed = parseBackfillArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`${parsed.error}\nUsage: bun run metadata:backfill [--limit=N] [--dry-run]`);
    return 2;
  }
  const { limit, dryRun } = parsed.args;

  // Loaded here so a bad argument never validates the environment or opens connections.
  const { desc, isNull } = await import('drizzle-orm');
  const { closeDb, db } = await import('@/db');
  const { links } = await import('@/db/schema');
  const { addMetadataJob } = await import('@/domains/links/metadata-queue.api');
  const { closeRedis, createRedisClient } = await import('@/lib/redis');

  const client = createRedisClient();
  try {
    const rows = await db
      .select({ id: links.id, url: links.url })
      .from(links)
      .where(isNull(links.title))
      .orderBy(desc(links.createdAt))
      .limit(limit);

    if (dryRun) {
      console.log(`${rows.length} links without title would be enqueued (dry run).`);
      return 0;
    }
    for (const row of rows)
      await addMetadataJob(client, { linkId: row.id, url: row.url, attempt: 1 });
    console.log(
      `Enqueued ${rows.length} metadata jobs. The worker processes them in the background.`,
    );
    return 0;
  } finally {
    closeRedis(client);
    await closeDb();
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (err) {
    console.error('Backfill failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}
