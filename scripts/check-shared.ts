import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import ts from 'typescript-js';

// Generated or vendored code that the style gates must not judge.
export const IGNORED_PATHS = ['src/routeTree.gen.ts', 'src/components/ui/', 'src/db/drizzle/'];

export function isIgnored(file: string): boolean {
  return IGNORED_PATHS.some((prefix) => file.startsWith(prefix));
}

export function repoRelative(file: string): string {
  return relative('.', file).replaceAll('\\', '/');
}
export function repoFiles(): string[] {
  return [
    ...new Set(
      execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
        encoding: 'utf8',
      }).split('\0'),
    ),
  ].filter((file) => file && existsSync(file));
}
export function changedFiles({ match = /\.(ts|tsx)$/ }: { match?: RegExp } = {}): string[] {
  const files = new Set<string>();
  const commands = [
    ['diff', '--name-only', '--diff-filter=d', '-z', 'HEAD'],
    ['ls-files', '--others', '--exclude-standard', '-z'],
    ['diff', '--cached', '--name-only', '--diff-filter=d', '-z'],
  ];
  try {
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    commands.push(['diff', '--name-only', '--diff-filter=d', '-z', `${base}...HEAD`]);
  } catch {
    /* A new repository has no remote base yet. */
  }
  for (const args of commands) {
    try {
      for (const file of execFileSync('git', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).split('\0'))
        if (file && existsSync(file) && match.test(file)) files.add(file);
    } catch {
      /* Before the first commit, all source files are untracked. */
    }
  }
  return [...files].filter((file) => !isIgnored(file));
}

export function parseSource(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}

export function lineOf(node: ts.Node): number {
  return node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
}

export function reportAndExit(name: string, findings: string[], summary: string): void {
  if (findings.length) {
    console.error(findings.join('\n'));
    console.error(`\n${name} ✗ — ${findings.length} finding(s)`);
    process.exitCode = 1;
  } else console.log(`${name} ✓ — ${summary}`);
}
