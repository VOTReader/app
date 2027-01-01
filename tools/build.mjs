#!/usr/bin/env node
/* npm run build: package.json's build steps, side by side. Each waits only for what it reads: the bundles for the two
   reading lists, the page's script hashes for nothing else, and the service worker's hashes for all of it. */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), began = Date.now();
const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const path = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
const env = { ...process.env, PYTHONUTF8: '1', [path]: join(ROOT, 'node_modules', '.bin') + delimiter + process.env[path] };

/** One step; its words are shown when it fails. @param {string} line */
const step = (line) => new Promise((/** @type {(v?: unknown) => void} */ done) => {
  const said = [], p = spawn(line, { cwd: ROOT, env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => said.push(d)); p.stderr.on('data', (d) => said.push(d));
  p.on('close', (code) => {
    if (code === 0) { done(); return; }
    console.error(Buffer.concat(said).toString('utf8').trim() + '\n\nbuild failed in: ' + line);
    process.exit(1);
  });
});

await Promise.all([step('node tools/gen-reading-index.mjs'), step('node tools/gen-reading-words.mjs')]);
await Promise.all([step('python tools/build.py'), step(scripts['build:csp']), ...['b', 'c', 'd', 'w', 'css'].map((n) => step(scripts['build:' + n]))]);
await step(scripts['build:sw']);
console.log('built in ' + ((Date.now() - began) / 1000).toFixed(1) + ' s');
