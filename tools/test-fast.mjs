#!/usr/bin/env node
/* npm run test:fast: every test, in the pool that sets jsdom up once per worker (vitest.config.js, VOT_VITEST_FAST).

   A file that fails there runs once more by itself in the ordinary pool. Green then: it met something of the machine or of
   that pool, not a fault in the app; record-flakes.js writes it down for repair and the run passes. Red twice is red. */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { failedTests } from './record-flakes.js';

const REPORT = 'node_modules/.cache/vot-test-fast/run.json';
const HEAVY = 'D:/Swarm/tools/heavy.sh';   // one or two such runs at a time on this PC, so each may take its share of the threads
const env = { VOT_VITEST_WORKERS: String(Math.max(2, Math.floor(availableParallelism() * 0.4))), ...process.env };
const vitest = (/** @type {string[]} */ args, /** @type {Record<string, string>} */ more = {}) => {
  const line = 'npx vitest run ' + args.join(' '), opts = /** @type {const} */ ({ stdio: 'inherit' });
  return (existsSync(HEAVY) ? spawnSync('bash', [HEAVY, line], { ...opts, env: { ...env, ...more } }) : spawnSync(line, { ...opts, shell: true, env: { ...env, ...more } })).status;
};

rmSync(REPORT, { force: true });
if (vitest(['--reporter=dot', '--silent=passed-only', '--reporter=json', '--outputFile.json=' + REPORT, ...process.argv.slice(2)], { VOT_VITEST_FAST: '1' }) === 0) process.exit(0);
if (!existsSync(REPORT)) process.exit(1);
const red = [...new Set(failedTests(JSON.parse(readFileSync(REPORT, 'utf8')), process.cwd()).map((t) => t.file))];
if (!red.length || red.length > 25) process.exit(1);
console.log('\nonce more, each by itself: ' + red.join(' ') + '\n');
if (vitest([...red, '--maxWorkers=2', '--silent=passed-only']) !== 0) process.exit(1);
spawnSync(process.execPath, ['tools/record-flakes.js', REPORT], { stdio: 'inherit' });
