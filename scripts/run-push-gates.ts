import { spawn } from 'node:child_process';

const GATES = [
  'check',
  'lint',
  'typecheck',
  'test:unit',
  'check:rules',
  'check:comment-length',
  'check:comment-density',
  'check:vite-config',
  'check:migrations',
  'check:route-response',
  'check:validate-search',
  'check:use-effect',
  'check:doc-references',
];

function runGate(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn('bun', ['run', name], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on('error', (error) => {
      console.error(`${name}: ${error.message}`);
      resolve(false);
    });
    child.on('close', (code) => {
      console.log(`${code === 0 ? 'PASS' : 'FAIL'} ${name}`);
      if (code !== 0) console.error(output);
      resolve(code === 0);
    });
  });
}

const results = await Promise.all(GATES.map(runGate));
if (results.includes(false)) process.exitCode = 1;
