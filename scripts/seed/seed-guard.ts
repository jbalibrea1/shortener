/**
 * Pure safety checks for the dev seed: which database it may write to, and its CLI flags.
 * Kept free of DB/env imports so it can be unit-tested and run before anything connects.
 */

/**
 * Hosts accepted without `--force`: loopback, plus the Postgres service names used by Docker
 * Compose files (a seed run inside a dev container). Production runs with NODE_ENV=production,
 * which is refused on its own.
 */
const LOCAL_DB_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  'postgres',
  'db',
]);

export function isLocalDatabaseHost(host: string): boolean {
  const normalized = host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1');
  return LOCAL_DB_HOSTS.has(normalized);
}

export interface SeedArgs {
  force: boolean;
  resetClicks: boolean;
}

export type ParsedArgs = { ok: true; args: SeedArgs } | { ok: false; error: string };

export function parseSeedArgs(argv: readonly string[]): ParsedArgs {
  const args: SeedArgs = { force: false, resetClicks: false };
  for (const arg of argv) {
    if (arg === '--force') args.force = true;
    else if (arg === '--reset-clicks') args.resetClicks = true;
    else return { ok: false, error: `Unknown argument: ${arg}` };
  }
  return { ok: true, args };
}

export interface SeedTarget {
  /** `user@host:port/database`, never the password. */
  label: string;
  host: string;
  local: boolean;
}

export type TargetCheck = { ok: true; target: SeedTarget } | { ok: false; error: string };

export function checkSeedTarget(input: {
  nodeEnv: string | undefined;
  databaseUrl: string | undefined;
  force: boolean;
}): TargetCheck {
  if (input.nodeEnv === 'production') {
    return { ok: false, error: 'Refusing to seed: NODE_ENV is production.' };
  }
  if (!input.databaseUrl || !URL.canParse(input.databaseUrl)) {
    return { ok: false, error: 'Refusing to seed: DATABASE_URL is missing or not a URL.' };
  }

  const url = new URL(input.databaseUrl);
  const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
  const database = decodeURIComponent(url.pathname.replace(/^\//, '')) || '(default)';
  const user = url.username ? `${decodeURIComponent(url.username)}@` : '';
  const port = url.port ? `:${url.port}` : '';
  const target: SeedTarget = {
    label: `${user}${url.hostname}${port}/${database}`,
    host,
    local: isLocalDatabaseHost(host),
  };

  if (!target.local && !input.force) {
    return {
      ok: false,
      error: `Refusing to seed ${target.label}: host "${host}" is not local. Pass --force if you are sure.`,
    };
  }
  return { ok: true, target };
}

/** Password from the environment, or the default; rejects lengths Better Auth would refuse. */
export function seedPassword(value: string | undefined, fallback: string): string {
  const password = value && value.length > 0 ? value : fallback;
  if (password.length < 8 || password.length > 72) {
    throw new Error('Seed passwords must be 8-72 characters long');
  }
  return password;
}
