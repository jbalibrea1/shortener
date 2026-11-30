import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { reportAndExit, repoFiles } from './check-shared.ts';

const DOCS = ['AGENTS.md', 'README.md'];
const FILE_LIKE = /\.(?:ts|tsx|md|json|ya?ml|sql|css|html|toml)$/;
const PATH_ROOTS = /^(?:src|scripts|tests|public|\.github|\.githooks)\//;
const SYMBOL_CALL = /^([A-Za-z_$][\w$]*)\(\)$/;
// Runtime-only or local-only paths that legitimately do not exist in a clean checkout.
const OPTIONAL = /^(?:dist|node_modules|\.env(?!\.example))(?:\/|$)/;

const packageJson: unknown = JSON.parse(readFileSync('package.json', 'utf8'));
const scripts = new Set(
  typeof packageJson === 'object' &&
    packageJson !== null &&
    'scripts' in packageJson &&
    typeof packageJson.scripts === 'object' &&
    packageJson.scripts !== null
    ? Object.keys(packageJson.scripts)
    : [],
);
const sources = repoFiles()
  .filter((file) => /\.(?:ts|tsx)$/.test(file))
  .map((file) => readFileSync(file, 'utf8'));
const tracked = repoFiles();
const findings: string[] = [];

function exists(path: string): boolean {
  if (existsSync(path) || existsSync(`${path}.ts`) || existsSync(`${path}.tsx`)) return true;
  return !path.includes('/') && tracked.some((file) => basename(file) === path);
}

function checkSpan(doc: string, line: number, span: string): void {
  const where = `${doc}:${line}`;
  const symbol = SYMBOL_CALL.exec(span)?.[1];
  if (symbol) {
    if (!sources.some((text) => text.includes(symbol)))
      findings.push(`${where}: \`${span}\` is not defined anywhere in the code`);
    return;
  }
  const script = /^bun run ([\w:-]+)/.exec(span)?.[1];
  if (script && !scripts.has(script))
    findings.push(`${where}: \`bun run ${script}\` is not a package.json script`);
  if (/[\s*<>{}:$|=,()]|^https?|^\//.test(span) || OPTIONAL.test(span)) return;
  const path = span.replace(/^@\//, 'src/');
  if ((PATH_ROOTS.test(path) || FILE_LIKE.test(path) || span.startsWith('@/')) && !exists(path))
    findings.push(`${where}: \`${span}\` does not exist`);
}

for (const doc of DOCS) {
  let inFence = false;
  readFileSync(doc, 'utf8')
    .split('\n')
    .forEach((text, index) => {
      if (text.trimStart().startsWith('```')) inFence = !inFence;
      const spans = inFence
        ? [...text.matchAll(/\bbun run ([\w:-]+)/g)].map((match) => match[0])
        : [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1] ?? '');
      for (const span of spans) checkSpan(doc, index + 1, span);
    });
}

reportAndExit(
  'check:doc-references',
  findings,
  `paths, scripts and symbols cited in ${DOCS.join(', ')} exist`,
);
