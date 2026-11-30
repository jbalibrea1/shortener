import { readFileSync, writeFileSync } from 'node:fs';
import { Value } from '@sinclair/typebox/value';
import { t } from 'elysia';
import ts from 'typescript-js';
import { parseSource, reportAndExit, repoFiles } from './check-shared.ts';

const BASELINE = 'scripts/use-effect-baseline.json';
const EFFECTS = new Set(['useEffect', 'useLayoutEffect']);

function countEffects(file: string): number {
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : callee.getText();
      if (EFFECTS.has(name)) count++;
    }
    ts.forEachChild(node, visit);
  };
  visit(parseSource(file));
  return count;
}

const current: Record<string, number> = {};
for (const file of repoFiles().filter((f) => /^src\/.+\.tsx?$/.test(f))) {
  const count = countEffects(file);
  if (count > 0) current[file] = count;
}

if (process.argv.includes('--update')) {
  writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
  console.log(`check:use-effect: baseline updated (${Object.keys(current).length} files)`);
} else {
  const baseline = new Map<string, unknown>(
    Object.entries(
      Value.Parse(t.Record(t.String(), t.Number()), JSON.parse(readFileSync(BASELINE, 'utf8'))),
    ),
  );
  const findings = Object.entries(current).flatMap(([file, count]) => {
    const allowed = Number(baseline.get(file) ?? 0);
    return count > allowed
      ? [
          `${file}: ${count} useEffect/useLayoutEffect (baseline ${allowed}); prefer derived state or event handlers`,
        ]
      : [];
  });
  if (findings.length)
    findings.push('If the new effect is justified: bun run check:use-effect --update');
  reportAndExit(
    'check:use-effect',
    findings,
    `${Object.keys(current).length} files within baseline`,
  );
}
