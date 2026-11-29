// Dev seed. WRITES TO THE DATABASE in DATABASE_URL: local databases only, never automatic or prod.
// Idempotent: existing users/codes are skipped; clicks only go to seeded links that have none.

import {
  DEFAULT_SEED_ADMIN_PASSWORD,
  DEFAULT_SEED_PASSWORD,
  SEED_USERS,
} from './seed/seed-fixtures';
import { checkSeedTarget, parseSeedArgs, seedPassword } from './seed/seed-guard';

async function main(): Promise<number> {
  const parsed = parseSeedArgs(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(`${parsed.error}\nUsage: bun run db:seed [--reset-clicks] [--force]`);
    return 2;
  }

  // Checked on the raw environment, before any module that could connect is even loaded.
  const target = checkSeedTarget({
    nodeEnv: process.env.NODE_ENV,
    databaseUrl: process.env.DATABASE_URL,
    force: parsed.args.force,
  });
  if (!target.ok) {
    console.error(target.error);
    return 1;
  }

  const userPassword = seedPassword(process.env.SEED_PASSWORD, DEFAULT_SEED_PASSWORD);
  const adminPassword = seedPassword(process.env.SEED_ADMIN_PASSWORD, DEFAULT_SEED_ADMIN_PASSWORD);

  console.log(`Seeding ${target.target.label}${target.target.local ? '' : ' (--force)'}`);

  const { runSeed } = await import('./seed/seed-runner');
  const { closeDb } = await import('@/db');
  const { closeRedis } = await import('@/lib/redis');
  try {
    const summary = await runSeed({
      resetClicks: parsed.args.resetClicks,
      passwords: { admin: adminPassword, user: userPassword, empty: userPassword },
    });

    console.log(
      `\nDone: ${summary.usersCreated} users, ${summary.linksCreated} links and ` +
        `${summary.clicksInserted} clicks created (${summary.linksSeeded} links got clicks).\n`,
    );
    console.table(
      SEED_USERS.map((seed) => ({
        email: seed.email,
        password: seed.key === 'admin' ? adminPassword : userPassword,
        role: seed.role,
      })),
    );
    console.log('Passwords only apply to accounts created by this run.');
    return 0;
  } finally {
    closeRedis();
    await closeDb();
  }
}

try {
  process.exitCode = await main();
} catch (err) {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
