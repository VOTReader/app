#!/usr/bin/env node
/* All that GitHub does to publish (deploy-web.yml): the app as it stands on main goes into a folder, and beside it what only
   the website has. Nothing is built or tested again, npm run ship did that; no package is installed.

     node tools/publish.mjs --site _site               the folder deploy-web.yml uploads
     node tools/publish.mjs --site _site --when-new    the same, unless readers would get nothing new (the five a day)
     node tools/publish.mjs --site _site --now         somebody waits for it: most pages are taken as they are online

   One thing only a fresh checkout on another system can tell: a file nobody committed, a name in the wrong case. So the app
   is opened here, in the very files readers will get, and every page of it once (first-words.mjs; with --now one in forty);
   when it does not open, this fails and the site stays as it was. */
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chrome } from './chrome.mjs';
import { FAST, firstWords } from './first-words.mjs';
import { gardenCards } from './garden-cards.mjs';
import { deriveRuntimeSrcAssets } from './list-runtime-src-assets.js';
import { main as hashesFit } from './check-asset-integrity.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), ASSETS = join(ROOT, 'app/src/main/assets'), LIVE = 'https://votreader.github.io/app/';
const at = process.argv.indexOf('--site'), site = resolve(at < 0 ? '_site' : process.argv[at + 1]), began = Date.now();
const live = (/** @type {string} */ file) => fetch(LIVE + file + '?' + began, { cache: 'no-store', signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.text() : ''), () => '');
const told = (/** @type {string} */ line) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line + '\n'); };
const step = async (/** @type {string} */ name, /** @type {() => any} */ work) => { const t = Date.now(), said = await work(); console.log(((Date.now() - t) / 1000).toFixed(1).padStart(5) + ' s  ' + name + (said ? ': ' + said : '')); };
const node = (/** @type {string[]} */ args, /** @type {Record<string, string>} */ env = {}) => new Promise((/** @type {(v?: any) => void} */ yes, no) => {
  const out = [], p = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => out.push(d)); p.stderr.on('data', (d) => out.push(d));
  p.on('close', (code) => { const said = Buffer.concat(out).toString('utf8').trim(); if (code === 0) yes(said.split('\n').at(-1)); else no(new Error(args[0] + ' failed:\n' + said)); });
});

const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
if (process.argv.includes('--when-new') && await live('service-worker.js') === readFileSync(join(ASSETS, 'service-worker.js'), 'utf8')) {   // it holds a hash of every file of the app
  console.log('readers have all of it already: nothing to publish');
  told('publish=false');
  process.exit(0);
}

// The app's sources stay out (src/), and what the bundles hold already; what the app loads from src/ while it runs goes back in.
const BUNDLED = ['app.css', 'react.min.js', 'react-dom.min.js', 'search-data.js'];
await step('the app', async () => {
  rmSync(site, { recursive: true, force: true });
  cpSync(ASSETS, site, { recursive: true, filter: (from) => { const rel = relative(ASSETS, from).replace(/\\/g, '/'); return rel !== 'src' && !BUNDLED.includes(rel) && !/\.d\.ts$|\.lnk$|\.test\.jsx?$/.test(basename(from)); } });
  for (const f of deriveRuntimeSrcAssets().assets) { mkdirSync(dirname(join(site, f)), { recursive: true }); copyFileSync(join(ASSETS, f), join(site, f)); }
  writeFileSync(join(site, 'build-sha.txt'), sha + '\n');
  if (hashesFit({ assetsDir: site, log: () => {} })) throw new Error('the hashes in service-worker.js are not those of these files: every reader would refuse the update');
  return node(['tools/list-runtime-src-assets.js', '--check', '--site', site]);
});

const browser = await chrome({ args: FAST });
try {
  await Promise.all([
    step('what is new', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'vot-new-')), [base, had] = await Promise.all([live('build-sha.txt'), live('whats-new.json')]);
      writeFileSync(join(dir, 'had.json'), had || '{}');
      const said = await node(['tools/whats-new.mjs', '--compare', '--prev', join(dir, 'had.json'), '--out', join(site, 'whats-new.json')], { REPO: process.env.GITHUB_REPOSITORY || 'VOTReader/app', BASE: base.trim(), HEAD: sha });
      rmSync(dir, { recursive: true, force: true });
      return said;
    }),
    step('link pages', async () => {
      await gardenCards(site, browser).catch((e) => console.log('::warning::no pictures on the cards of the Garden: ' + e.message));   // the cards then show its cover
      return node(['tools/link-pages.mjs', '--site', site]);
    }),
    step('pages opened', async () => {
      const { written, taken, missed } = await firstWords(site, { browser, tabs: Math.min(8, availableParallelism()), live: process.argv.includes('--now') ? LIVE : '' });
      if (!written || written + taken < 50 * missed.length) throw new Error(missed.length + ' of ' + (written + taken + missed.length) + ' pages do not open: ' + missed.slice(0, 12).join(', '));
      return written + (taken ? ', and ' + taken + ' as they are online' : '') + (missed.length ? ', but not ' + missed.join(', ') : '');
    }),
  ]);
} finally { await browser.close(); }
told('publish=true');
console.log('ready in ' + ((Date.now() - began) / 1000).toFixed(1) + ' s');
process.exit(0);
