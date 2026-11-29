import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import ts from 'typescript-js';
import { isIgnored, repoFiles } from './check-shared.ts';

// TypeScript 7 has no JS compiler API, so the AST comes from a TypeScript 6 install aliased as `typescript-js`.
const KEBAB_FILE = /^_{0,2}[$a-z0-9]+(?:[.-][a-z0-9]+)*\.(?:ts|tsx)$/;
// Eden needs `export type { App }` from the server entry point.
const REEXPORT_ALLOWED = ['src/server.ts'];
const SUPPRESSION = /@ts-(?:ignore|expect-error|nocheck)/;
const LINT_EXCEPTION =
  /(?:oxlint|eslint)-disable[^\n]*(?:typescript\/|no-explicit-any|no-non-null|ban-ts-comment|no-unsafe)/;

const findings: string[] = [];
const files = repoFiles().filter((file) => /\.tsx?$/.test(file) && !isIgnored(file));

for (const file of files) {
  if (!KEBAB_FILE.test(basename(file))) findings.push(`${file}: use kebab-case filenames`);
  const text = readFileSync(file, 'utf8');
  if (SUPPRESSION.test(text)) findings.push(`${file}: ts suppression comment`);
  if (LINT_EXCEPTION.test(text)) findings.push(`${file}: lint exception for a type-safety rule`);

  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const report = (node: ts.Node, message: string) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    findings.push(`${file}:${line}: ${message}`);
  };

  const visit = (node: ts.Node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) report(node, '`any` is forbidden');
    else if (ts.isNonNullExpression(node)) report(node, 'non-null assertion (!)');
    else if (ts.isTypeAssertionExpression(node)) report(node, 'type assertion');
    else if (ts.isAsExpression(node) && !isConstAssertion(node))
      report(node, 'type assertion (as)');
    else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      !REEXPORT_ALLOWED.includes(file)
    )
      report(node, 're-export');
    else if (ts.isImportDeclaration(node) && isZod(node)) report(node, 'use TypeBox, not zod');
    ts.forEachChild(node, visit);
  };
  visit(source);
}

function isConstAssertion(node: ts.AsExpression): boolean {
  return ts.isTypeReferenceNode(node.type) && node.type.typeName.getText() === 'const';
}

function isZod(node: ts.ImportDeclaration): boolean {
  return ts.isStringLiteral(node.moduleSpecifier) && /^zod(\/|$)/.test(node.moduleSpecifier.text);
}

if (findings.length) {
  console.error(findings.join('\n'));
  console.error(`\ncheck:rules ✗ — ${findings.length} finding(s)`);
  process.exitCode = 1;
} else console.log(`check:rules ✓ — ${files.length} files`);
