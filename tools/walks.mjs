#!/usr/bin/env node
/* Every walk through the built app in a real browser, in one list, side by side.

     npm run walks                      all of them (about 10 min on the PC)
     npm run walks -- select tabs       these; a name's start takes all it begins (text, contrast)
     npm run walks -- --list            their names, what each proves, and its seconds
     npm run walks -- --shard 2/7       CI's second machine of seven

   A walk is one line below: CI and this command both read it from here. Each serves this tree's own dist/ on a port of its
   own, so they do not meet. `secs` is its time on a CI machine; it decides which machine takes it, and a walk that takes
   four times as long is stopped and fails. */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const text = (/** @type {string} */ ledger, /** @type {string} */ args) => `e2e-textzoom.mjs --fonts-dir android ${args} --cuts-ledger --baseline tools/e2e-textzoom.${ledger}.baseline.json`;

const sideways = (/** @type {string} */ kind, /** @type {string} */ w, /** @type {string} */ where) => [
  { id: `text-${kind}-${w}`, secs: 45, run: text(`android-${kind}`, `--widths ${w} --scales 1,1.8`), proves: `no words cut at ${w}, ${where}` },
  { id: `text-${kind}-more-${w}`, secs: 125, run: text(`android-${kind}-more`, `--screens more --widths ${w} --scales 1.8`), proves: `the same in sheets, players and inner pages, ${w}` },
];

/** @type {Array<{id: string, proves: string, run: string, secs: number}>} */
export const WALKS = [
  { id: 'smoke', secs: 85, run: 'smoke-ci.js', proves: 'every screen draws, and a mark goes on and comes back' },
  { id: 'read', secs: 27, run: 'e2e-read-detector.mjs', proves: 'a page read to its end counts as read' },
  { id: 'readalong', secs: 12, run: 'e2e-readalong.mjs --synth --pixel-proof --keys one:regarding-the-celebration-of-christmas,wtlb1:a-heavy-stone,study:purity-ch1 --bible brm-kjv/psalms:23', proves: 'the voice lights the words it reads' },
  { id: 'select', secs: 170, run: 'e2e-select.mjs', proves: 'a selection follows the finger' },
  { id: 'songs', secs: 5, run: 'e2e-songs.mjs', proves: 'the versions of one letter\'s song' },
  { id: 'search', secs: 9, run: 'e2e-search.mjs', proves: 'the queries readers type find their page' },
  { id: 'year', secs: 8, run: 'e2e-clock.mjs --clock 2027-12-31T23:59:30', proves: 'History and Home as the year turns' },
  { id: 'tour', secs: 105, run: 'e2e-tour.mjs --part tour', proves: '"Show me around" rings what it names and leaves nothing behind' },
  { id: 'tour-tasks', secs: 90, run: 'e2e-tour.mjs --part tasks', proves: 'the same for every task of "What you can do"' },
  // a reader's data and place
  { id: 'storage-brim', secs: 140, run: 'e2e-storage-full.mjs --part brim', proves: 'a full disk loses nothing quietly' },
  { id: 'storage-refused', secs: 175, run: 'e2e-storage-full.mjs --part refused', proves: 'a save the browser refuses is told, and kept once it can be' },
  { id: 'restore', secs: 21, run: 'e2e-restore-fresh.mjs', proves: 'a backup comes back on a clean device' },
  { id: 'annotations', secs: 14, run: 'e2e-annotations-persist.mjs', proves: 'highlights and notes outlive a reload' },
  { id: 'undo', secs: 63, run: 'e2e-undo-deletes.mjs', proves: 'Undo puts a deleted list back for good' },
  { id: 'restore-top', secs: 44, run: 'e2e-restore-top.mjs', proves: 'a letter left at the top opens at the top' },
  { id: 'update-reload', secs: 31, run: 'e2e-update-reload.mjs', proves: 'an update keeps the reader\'s place' },
  { id: 'update-pushes', secs: 131, run: 'e2e-update-pushes.mjs', proves: 'a new build takes over at once' },
  { id: 'update-told', secs: 18, run: 'e2e-update-siblings.mjs', proves: 'a release says what it brings, once, and a tap opens it' },
  { id: 'addresses', secs: 15, run: 'e2e-addresses.mjs', proves: 'an address opens its page, and the page keeps it' },
  { id: 'tabs', secs: 232, run: 'e2e-tabs-true.mjs --no-upgrade', proves: 'a swipe brings the real next page; the cards are the tabs' },
  { id: 'tabs-upgrade', secs: 173, run: 'e2e-tabs-upgrade.mjs', proves: 'tabs of an older build come along' },
  // what it looks like: nothing cut, nothing on top of anything, everything readable
  { id: 'dock', secs: 2, run: 'e2e-dock-geometry.mjs', proves: 'floating controls never overlap, nor lie on the way back' },
  { id: 'phone', secs: 37, run: 'e2e-phone-fit.mjs', proves: 'faces, swatches and touch targets on a small phone' },
  { id: 'home-tiles', secs: 8, run: 'e2e-home-tiles.mjs', proves: 'Home cuts no title' },
  ...[412, 360].map((w) => ({ id: `text-${w}`, secs: 90, run: text('android', `--widths ${w} --scales 1,1.3,1.65,1.8`), proves: `no words cut at ${w} px, small text to large` })),
  ...[411, 360].flatMap((w) => [1.3, 1.8].map((s) => ({ id: `text-more-${w}-${s}`, secs: 125, run: text('android-more', `--screens more --widths ${w} --scales ${s}`), proves: `the same in sheets, players and inner pages, ${w} px, text ${s}` }))),
  ...['640x360', '915x412'].flatMap((w) => sideways('side', w, 'on its side')),
  ...['600x960', '1024x768'].flatMap((w) => sideways('tablet', w, 'on a tablet')),
  ...['dark', 'light'].flatMap((theme) => [['a', 196], ['b', 147], ['c', 120]].map(([part, secs]) => ({ id: `contrast-${theme}-${part}`, secs: Number(secs), run: `e2e-contrast.mjs --theme ${theme} --part ${part} --shots e2e-shots/contrast`, proves: `everything readable in the ${theme} theme` }))),
  { id: 'official', secs: 103, run: 'e2e-never-official.mjs', proves: 'the app never calls itself official' },
];

/** The walks split over `n` machines that each walk `side` at a time: the longest first, each to the free place that has
 *  the least to do, so no machine is left with a long one at its end. */
export function split(walks, n, side = 2) {
  const places = Array.from({ length: n * side }, (_, i) => ({ secs: 0, of: i < n ? i : n - 1 - (i % n), walks: /** @type {typeof WALKS} */ ([]) }));
  for (const w of [...walks].sort((a, b) => b.secs - a.secs || (a.id < b.id ? -1 : 1))) {
    const p = places.reduce((a, b) => (b.secs < a.secs ? b : a));
    p.walks.push(w); p.secs += w.secs;
  }
  return Array.from({ length: n }, (_, i) => places.filter((p) => p.of === i).flatMap((p) => p.walks));
}

/** The walks a command line names: a whole name, or the start of several. An unknown name is an error, not an empty run. */
export function choose(names, walks = WALKS) {
  if (!names.length) return walks;
  const out = new Set();
  for (const n of names) {
    const hit = walks.filter((w) => w.id === n);
    const all = hit.length ? hit : walks.filter((w) => w.id.startsWith(n));
    if (!all.length) throw new Error(`no walk named ${n}: npm run walks -- --list`);
    all.forEach((w) => out.add(w));
  }
  return walks.filter((w) => out.has(w));
}

/** Runs one walk; its words are kept and shown only when it fails. */
function walk(/** @type {typeof WALKS[number]} */ w) {
  return new Promise((done) => {
    const began = Date.now(), said = [];
    const p = spawn(process.execPath, w.run.split(' ').map((a, i) => (i ? a : join('tools', a))), { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    p.stdout.on('data', (d) => said.push(d)); p.stderr.on('data', (d) => said.push(d));
    let late = false;
    const cap = setTimeout(() => { late = true; try { if (process.platform === 'win32') p.kill(); else process.kill(-Number(p.pid), 'SIGKILL'); } catch (_e) { /* it ended */ } }, Math.max(120, w.secs * 4) * 1000);
    p.on('close', (code) => { clearTimeout(cap); done({ w, ok: code === 0, secs: Math.round((Date.now() - began) / 1000), said: Buffer.concat(said).toString('utf8') + (late ? `\nstopped: over ${Math.max(120, w.secs * 4)} s` : '') }); });
  });
}

async function main(argv) {
  const opt = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv.splice(i, 2)[1]; };
  const shard = opt('--shard'), jobs = Number(opt('--jobs') || (process.env.CI ? 2 : Math.max(2, Math.floor(cpus().length / 4))));
  const list = argv.indexOf('--list') >= 0 && argv.splice(argv.indexOf('--list'), 1);
  let todo = choose(argv);
  if (shard) { const [i, n] = shard.split('/').map(Number); todo = split(todo, n, jobs)[i - 1]; }
  if (list) { for (const w of todo) console.log(`${w.id.padEnd(18)} ${String(w.secs).padStart(4)} s  ${w.proves}`); return 0; }
  const began = Date.now(), queue = [...todo].sort((a, b) => b.secs - a.secs), out = [];
  mkdirSync(join(ROOT, 'e2e-shots'), { recursive: true });
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let w = queue.shift(); w; w = queue.shift()) {
      const r = await walk(w); out.push(r);
      writeFileSync(join(ROOT, 'e2e-shots', w.id + '.log'), r.said);
      console.log(`${r.ok ? 'ok    ' : 'FAILED'} ${w.id.padEnd(18)} ${String(r.secs).padStart(4)} s  ${w.proves}`);
      if (!r.ok) console.log(r.said.trim().split('\n').slice(-60).map((l) => '    ' + l.slice(0, 400)).join('\n'));
    }
  }));
  const bad = out.filter((r) => !r.ok);
  console.log(`\n${out.length} walks, ${Math.round((Date.now() - began) / 1000)} s: ${bad.length ? bad.length + ' failed: ' + bad.map((r) => r.w.id).join(', ') : 'all pass'}`);
  if (bad.length) console.log(`again, alone: npm run walks -- ${bad.map((r) => r.w.id).join(' ')}   (all they said: e2e-shots/<name>.log)`);
  return bad.length || !out.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('walks: ' + e.message); process.exit(2); });
}
