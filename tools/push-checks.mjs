#!/usr/bin/env node
/* What a push is asked (.githooks/pre-push): main is moved by npm run ship, which tests what it puts there. Any other branch goes straight out. */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k];
const git = (/** @type {string[]} */ ...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const log = 'D:/Swarm/tools/logs/pushes.log';   // who pushed what, on the one PC that keeps it
for (const line of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
  const [, sha, to] = line.split(' ');
  if (/^0+$/.test(sha)) continue;
  if (existsSync(log)) appendFileSync(log, new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19) + ' ' + (process.env.SWARM_LANE || '?') + ' ' + sha + ' ' + to.replace('refs/heads/', '') + ' pre-push\n');
  if (to !== 'refs/heads/main' || existsSync(join(resolve(git('rev-parse', '--git-common-dir')), 'vot-gates', git('rev-parse', sha + '^{tree}') + '.main'))) continue;
  console.log('[push] main is what readers get, and this was not built and tested for it: npm run ship puts it there, in about a minute');
  process.exit(1);
}
