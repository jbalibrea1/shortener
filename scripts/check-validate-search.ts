import ts from 'typescript-js';
import { lineOf, parseSource, reportAndExit, repoFiles } from './check-shared.ts';

const findings: string[] = [];
const files = repoFiles().filter((file) => /^src\/.+\.tsx?$/.test(file));
const VALIDATOR_NAME = /^validate\w*Search$/;

function isValidator(node: ts.Node): boolean {
  if (ts.isFunctionDeclaration(node)) return VALIDATOR_NAME.test(node.name?.text ?? '');
  if (ts.isPropertyAssignment(node) || ts.isVariableDeclaration(node))
    return VALIDATOR_NAME.test(node.name.getText()) || node.name.getText() === 'validateSearch';
  return false;
}

// A conditional spread drops keys instead of returning an explicit shape per branch.
function scan(root: ts.Node, file: string): void {
  const visit = (node: ts.Node) => {
    if (
      ts.isSpreadAssignment(node) &&
      (ts.isConditionalExpression(node.expression) ||
        (ts.isParenthesizedExpression(node.expression) &&
          ts.isConditionalExpression(node.expression.expression)) ||
        (ts.isBinaryExpression(node.expression) &&
          node.expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken))
    )
      findings.push(`${file}:${lineOf(node)}: conditional spread in a search validator`);
    ts.forEachChild(node, visit);
  };
  visit(root);
}

for (const file of files) {
  const visit = (node: ts.Node) => {
    if (isValidator(node)) scan(node, file);
    else ts.forEachChild(node, visit);
  };
  visit(parseSource(file));
}

reportAndExit('check:validate-search', findings, 'search validators return explicit shapes');
