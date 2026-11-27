import { SQL } from 'bun';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sql';
import * as schema from '@/db/schema';
import { env } from '@/lib/env';
import { withTimeout } from '@/lib/timeout';

// Bun SQL opens connections lazily; timeouts are in seconds.
const client = new SQL({
  url: env.DATABASE_URL,
  max: 10,
  idleTimeout: 30,
  connectionTimeout: 10,
});

// casing must match drizzle.config.ts so camelCase fields map to snake_case columns.
export const db = drizzle({ client, schema, casing: 'snake_case' });

export type Database = typeof db;

export async function pingDb(timeoutMs = 2_000): Promise<void> {
  await withTimeout(db.execute(sql`select 1`), timeoutMs, 'db ping');
}

export async function closeDb(): Promise<void> {
  await client.close({ timeout: 5 });
}
