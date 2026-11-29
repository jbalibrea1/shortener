import ts from 'typescript-js';
import { lineOf, parseSource, reportAndExit, repoFiles } from './check-shared.ts';

const METHODS = new Set(['get', 'post', 'put', 'patch', 'delete']);
const findings: string[] = [];
const files = repoFiles().filter((file) => /^src\/api\/.+\.ts$/.test(file));

function property(object: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const member of object.properties)
    if (ts.isPropertyAssignment(member) && member.name.getText() === name)
      return member.initializer;
  return undefined;
}

function isHidden(options: ts.ObjectLiteralExpression): boolean {
  const detail = property(options, 'detail');
  const hide =
    detail && ts.isObjectLiteralExpression(detail) ? property(detail, 'hide') : undefined;
  return hide?.kind === ts.SyntaxKind.TrueKeyword;
}

function hasSuccessStatus(response: ts.Expression): boolean {
  if (!ts.isObjectLiteralExpression(response)) return true;
  return response.properties.some((member) => {
    if (!ts.isPropertyAssignment(member)) return false;
    const status = Number(member.name.getText().replace(/['"]/g, ''));
    return status >= 200 && status < 400;
  });
}

function checkRoute(file: string, call: ts.CallExpression): void {
  const [path, handler, options] = call.arguments;
  if (!path || !handler || !ts.isStringLiteralLike(path)) return;
  if (!ts.isArrowFunction(handler) && !ts.isFunctionExpression(handler)) return;
  const where = `${file}:${lineOf(call)}: route ${path.text}`;
  if (!options || !ts.isObjectLiteralExpression(options)) {
    findings.push(`${where} has no options object with \`response\``);
  } else if (!isHidden(options)) {
    const response = property(options, 'response');
    if (!response) findings.push(`${where} must declare \`response\``);
    else if (!hasSuccessStatus(response))
      findings.push(`${where} \`response\` must include a 2xx or 3xx status`);
  }
}

for (const file of files) {
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      METHODS.has(node.expression.name.text)
    )
      checkRoute(file, node);
    ts.forEachChild(node, visit);
  };
  visit(parseSource(file));
}

reportAndExit(
  'check:route-response',
  findings,
  `${files.length} route files (routes with detail.hide are exempt)`,
);
