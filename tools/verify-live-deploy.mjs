#!/usr/bin/env node
/* After a publish: is the live site what was just sent, byte for byte? build-sha.txt names the commit, and every file in the
   live service worker's ASSET_INTEGRITY hashes to its entry, the question the worker itself asks before it takes a new build
   (sha256, carriage returns left out; asked again for the moment a cache is emptied). It changes nothing: the way back is in
   CONTRIBUTING.md.

     node tools/verify-live-deploy.mjs [commit]     this checkout's, without one */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { withoutCr } from './bytes.mjs';

const BASE = process.env.BASE || 'https://votreader.github.io/app/', WAIT = 5 * 60_000, began = Date.now();
const want = process.argv[2] || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const get = async (/** @type {string} */ path) => { const r = await fetch(new URL(path, BASE).href + '?' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); };

for (let live = ''; live !== want; await sleep(live === want ? 0 : 1500)) {
  live = await get('build-sha.txt').then(String, (e) => String(e.message)).then((t) => t.trim());
  if (live !== want && Date.now() - began > WAIT) { console.error('the site still says ' + live + ' after five minutes, not ' + want); process.exit(1); }
}
console.log(want.slice(0, 9) + ' is online after ' + Math.round((Date.now() - began) / 1000) + ' s');
const block = /const ASSET_INTEGRITY = \{([\s\S]*?)\n\};/.exec(String(await get('service-worker.js'))), files = block ? [...block[1].matchAll(/'([^']+)':\s*'([0-9a-f]{64})'/g)] : [];
if (!files.length) { console.error('the live service worker names no files'); process.exit(1); }
const wrong = (await Promise.all(files.map(async ([, path, hash]) => {
  for (let i = 0; ; i++) {
    const got = await get(path).then((b) => createHash('sha256').update(withoutCr(b)).digest('hex'), (e) => String(e.message));
    if (got === hash) return '';
    if (i === 3) return path + ': ' + got.slice(0, 12) + ', not ' + hash.slice(0, 12);
    await sleep(4000);
  }
}))).filter(Boolean);
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(files.length + ' files are what the service worker expects');
