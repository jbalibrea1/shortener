/**
 * Bootstrap the first admin: `bun run admin:promote <email>`.
 * WRITES TO THE DATABASE in DATABASE_URL. Meant to be run by an operator, never automatically.
 * ADMIN_EMAILS cannot do this today because it only applies to verified emails and email
 * verification is not implemented.
 */
import { sql } from 'drizzle-orm';
import { closeDb, db } from '@/db';
import { user } from '@/db/schema';
import { ADMIN_ROLE } from '@/domains/auth/roles.shared';

async function main(): Promise<number> {
  const email = process.argv[2]?.trim();
  if (!email || process.argv.length > 3) {
    console.error('Usage: bun run admin:promote <email>');
    return 2;
  }

  // Single UPDATE: no read-then-write race with a concurrent role change.
  const promoted = await db
    .update(user)
    .set({ role: ADMIN_ROLE })
    .where(sql`lower(${user.email}) = lower(${email})`)
    .returning({ id: user.id, email: user.email });

  const [row] = promoted;
  if (!row) {
    console.error(`No user with email ${email}. They must sign up first.`);
    return 1;
  }
  console.log(`Promoted ${row.email} (${row.id}) to ${ADMIN_ROLE}.`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (err) {
  console.error('Promotion failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await closeDb();
}
