import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reportAndExit } from './check-shared.ts';

const DIR = 'src/db/drizzle';
const QUOTED_CAMEL_CASE = /"[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*"/;
const findings: string[] = [];

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

function journalEntries(): { when: number; tag: string }[] {
  const journal: unknown = JSON.parse(readFileSync(join(DIR, 'meta/_journal.json'), 'utf8'));
  const entries =
    typeof journal === 'object' && journal !== null && 'entries' in journal ? journal.entries : [];
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry: unknown) =>
    typeof entry === 'object' &&
    entry !== null &&
    'when' in entry &&
    typeof entry.when === 'number' &&
    'tag' in entry &&
    typeof entry.tag === 'string'
      ? [{ when: entry.when, tag: entry.tag }]
      : [],
  );
}

const entries = journalEntries();
const sqlFiles = readdirSync(DIR).filter((file) => file.endsWith('.sql'));

entries.forEach((entry, index) => {
  const previous = entries[index - 1];
  if (previous && entry.when <= previous.when)
    findings.push(`${entry.tag}: journal timestamp must be greater than ${previous.tag}'s`);
  if (!existsSync(join(DIR, `${entry.tag}.sql`)))
    findings.push(`${entry.tag}: listed in the journal but the .sql file is missing`);
});
for (const file of sqlFiles) {
  if (!entries.some((entry) => `${entry.tag}.sql` === file))
    findings.push(`${file}: not listed in meta/_journal.json`);
  readFileSync(join(DIR, file), 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (QUOTED_CAMEL_CASE.test(line))
        findings.push(`${DIR}/${file}:${index + 1}: quoted camelCase identifier (use snake_case)`);
    });
}

// Applied migrations are immutable: compare with the base branch and with HEAD.
let base = 'HEAD';
try {
  base = git(['merge-base', 'HEAD', 'origin/main']).trim();
} catch {
  /* No remote base yet. */
}
const flagged = new Set<string>();
for (const ref of new Set([base, 'HEAD'])) {
  const touched = git(['diff', '--name-status', '-z', ref, '--', DIR]).split('\0');
  for (let i = 0; i + 1 < touched.length; i += 2) {
    const [status, file] = [touched[i], touched[i + 1]];
    if (status && file && status !== 'A' && !file.endsWith('_journal.json')) flagged.add(file);
  }
}
for (const file of flagged)
  findings.push(`${file}: existing migration files must not be modified or deleted`);

reportAndExit('check:migrations', findings, `${sqlFiles.length} migrations`);
