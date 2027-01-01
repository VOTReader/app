#!/usr/bin/env node
/* Every walk through the built app in a real browser, in one list, side by side.

     npm run walks                      all of them
     npm run walks -- select tabs       these; a name's start takes all it begins
     npm run walks -- --list            their names, what each proves, and its seconds

   A walk is one line below. Each serves this tree's own dist/ on a port of its own, so they do not meet. `on`: the files that
   wake it in npm run check and npm run ship; without it, whatever a reader sees but the texts. `secs` is its time alone: the
   longest begin first, and one that takes eight times as long is stopped. */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** The app's own source whose path holds one of `names` (never the texts, never a test), or one of the `others` under assets/. @param {string} names @param {string[]} others */
const src = (names, ...others) => new RegExp('^app/src/main/assets/(?:src/(?!data/)(?!.*\\.test\\.).*(?:' + names + ')' + others.map((o) => '|' + o).join('') + ')');

/** @type {Array<{id: string, proves: string, run: string, secs: number, on?: RegExp}>} */
export const WALKS = [
  { id: 'start', secs: 16, run: 'e2e-start.mjs', on: src('app\\.jsx|components/|screen-routes|platform-bridge|use-first|About', 'index\\.html'), proves: 'somebody new gets to the first letter and Home, a verse somebody sent opens, and words are marked with a finger' },
  { id: 'read', secs: 27, run: 'e2e-read-detector.mjs', on: src('use-read|reading-dwell|MarkAsRead|page-end|read-mark|reading-stats|reading-streak'), proves: 'a page read to its end counts as read' },
  { id: 'readalong', secs: 12, run: 'e2e-readalong.mjs --synth --pixel-proof --keys one:regarding-the-celebration-of-christmas,wtlb1:a-heavy-stone,study:purity-ch1 --bible brm-kjv/psalms:23', on: src('audio-follow|audio-player|sync-loaders|css-highlight'), proves: 'the voice lights the words it reads' },
  { id: 'select', secs: 28, run: 'e2e-select.mjs', on: src('elect|highlight|annotation|anchor|segment-dom|passage-pick|whole-verse|marked-forms'), proves: 'a selection follows the finger, a held word stays chosen with its menu, and a resting finger finds the word under it' },
  { id: 'songs', secs: 5, run: 'e2e-songs.mjs', on: src('song|Song'), proves: 'the versions of one letter\'s song' },
  { id: 'search', secs: 9, run: 'e2e-search.mjs', on: src('search|Search|answers-ranked'), proves: 'the queries readers type find their page' },
  { id: 'year', secs: 8, run: 'e2e-clock.mjs --clock 2027-12-31T23:59:30', on: src('dates|day-words|history|HomeScreen|History|streak'), proves: 'History and Home as the year turns' },
  { id: 'tour', secs: 30, run: 'e2e-tour.mjs', on: src('tour|Tour'), proves: '"Show me around" and every task of "What you can do" ring what they name, do it, and leave nothing behind' },
  // a reader's data and place
  { id: 'storage', secs: 15, run: 'e2e-storage-full.mjs', on: src('stores/|storage|backup|disk-full|data-safety|HydrationGate'), proves: 'a save the phone will not take is told, stays, is in a backup, and is kept once it can be' },
  { id: 'restore', secs: 15, run: 'e2e-restore-fresh.mjs', on: src('stores/|backup|import-validators|data-safety|merge'), proves: 'a backup brings back all of it, on a new phone and on a full one, and Undo takes it back' },
  { id: 'kept', secs: 10, run: 'e2e-undo-deletes.mjs', on: src('stores/|undo|scroll-memory|scroll-place|annotation|position'), proves: 'marks, notes and the place outlive a reload, and Undo puts a deleted list back for good' },
  { id: 'update-reload', secs: 30, run: 'e2e-update-reload.mjs', on: src('sw-register|update|stores/cached|restore-guard|unsaved|memo-draft|note-draft', 'service-worker\\.js'), proves: 'an update takes over by itself and costs the reader nothing: his place, his recording, the note or voice memo he is in' },
  { id: 'update-told', secs: 20, run: 'e2e-update-siblings.mjs', on: src('whats-new|WhatsNew|update|sw-register|other-tabs', 'service-worker\\.js'), proves: 'a release reloads each window once and says what it brings in one of them, once; a waiting one is let in' },
  { id: 'addresses', secs: 15, run: 'e2e-addresses.mjs', on: src('address|use-nav|nav-|link|route|title-slug|app-sections'), proves: 'an address opens its page, and the page keeps it' },
  { id: 'tabs', secs: 20, run: 'e2e-tabs.mjs', on: src('tabs|tab-|Tab|ager|page-turn|gesture|reading-order'), proves: 'a finger turns to the real next page, over every edge; the tabs are kept, each with its page on its card' },
  // what it looks like: nothing cut, nothing on top of anything, everything readable
  { id: 'pages', secs: 40, run: 'e2e-pages.mjs', proves: 'every page opens, and nothing on it is cut, covered, out of reach or hard to read, large text, dark and light' },
  { id: 'sheets-yours', secs: 30, run: 'e2e-sheets.mjs --part yours', on: src('ui/.*(Settings|ournal|Note|ookmark|lan|Search|search|Highlights|Links|History|Progress|Backup)|settings|backup|plan-|journal', 'app\\.css'), proves: 'every menu, sheet and button opens what it says, and that is whole and readable: what a reader has of his own, Settings and Search' },
  { id: 'sheets-read', secs: 45, run: 'e2e-sheets.mjs --part read', on: src('ui/|renderer/|sheet|modal|focus|press-outside', 'app\\.css'), proves: 'every menu, sheet and button opens what it says, and that is whole and readable: the pages for reading, and the bars' },
  { id: 'sheets-listen', secs: 15, run: 'e2e-sheets.mjs --part listen', on: src('udio|ong|layer|offline|download|arden', 'app\\.css'), proves: 'every menu, sheet and button opens what it says, and that is whole and readable: the pages for listening and the songs' },
  { id: 'sheets-web', secs: 50, run: 'e2e-sheets.mjs --part web', on: src('scripture-web|ScriptureWeb'), proves: 'every menu, sheet and button opens what it says, and that is whole and readable: the Scripture Web' },
  { id: 'dock', secs: 2, run: 'e2e-dock-geometry.mjs', on: src('ui/|inset', 'app\\.css'), proves: 'floating controls never overlap, nor lie on the way back' },
];

const SEEN = /^app\/src\/main\/assets\/(?!src\/data\/)(?!.*\.test\.jsx?$)/;

/** The walks these files can touch: by `on`, or their own file changed. @param {string[]} files */
export const walksFor = (files) => WALKS.filter((w) => files.some((f) => (w.on || SEEN).test(f) || f === 'tools/' + w.run.split(' ')[0] || /^tools\/(e2e-walk-lib|walk-(kit|look|world)|save-kit)\.m?js$/.test(f)));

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

/** Runs one walk; its words are kept and shown only when it fails. On Windows it stays behind whatever he is doing, browser and
 *  all (behind.py); the second try does not: a busy PC can hold a walk up until it gives up waiting. */
function walk(/** @type {string} */ root, /** @type {typeof WALKS[number]} */ w, /** @type {boolean} */ last) {
  return new Promise((/** @type {(r: {w: typeof WALKS[number], ok: boolean, secs: number, said: string}) => void} */ done) => {
    const began = Date.now(), said = [], cap = Math.max(90, w.secs * 8);
    const line = [...(process.platform === 'win32' && !last ? ['python', join('tools', 'behind.py')] : []), process.execPath, ...w.run.split(' ').map((a, i) => (i ? a : join('tools', a)))];
    const p = spawn(line[0], line.slice(1), { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    p.stdout.on('data', (d) => said.push(d)); p.stderr.on('data', (d) => said.push(d));
    let late = false;
    const clock = setTimeout(() => { late = true; try { if (process.platform === 'win32') spawn('taskkill', ['/PID', String(p.pid), '/T', '/F']); else process.kill(-Number(p.pid), 'SIGKILL'); } catch (_e) { /* it ended */ } }, cap * 1000);
    p.on('close', (code) => { clearTimeout(clock); done({ w, ok: code === 0, secs: (Date.now() - began) / 1000, said: Buffer.concat(said).toString('utf8') + (late ? `\nstopped: over ${cap} s` : '') }); });
  });
}

/** Runs them, `jobs` at a time; one that fails walks once more when the others are home, and that counts. Resolves the names of the failed.
 *  @param {typeof WALKS} todo @param {{root?: string, jobs?: number, say?: (s: string) => void}} [o] @returns {Promise<string[]>} */
export async function runWalks(todo, { root = ROOT, jobs = Math.max(2, Math.min(4, Math.floor(availableParallelism() / 5))), say = console.log } = {}) {
  const queue = [...todo].sort((a, b) => b.secs - a.secs), again = /** @type {typeof WALKS} */ ([]), bad = /** @type {string[]} */ ([]);
  mkdirSync(join(root, 'e2e-shots'), { recursive: true });
  const go = async (/** @type {typeof WALKS[number]} */ w, /** @type {boolean} */ last) => {
    const r = await walk(root, w, last);
    writeFileSync(join(root, 'e2e-shots', w.id + '.log'), r.said);
    if (!r.ok && !last) { writeFileSync(join(root, 'e2e-shots', w.id + '.first.log'), r.said); again.push(w); return; }
    say((r.ok ? 'ok     ' : 'FAILED ') + w.id.padEnd(15) + r.secs.toFixed(1).padStart(5) + ' s  ' + w.proves + (last ? ' (second try)' : ''));
    if (!r.ok) { bad.push(w.id); say(r.said.trim().split('\n').slice(-60).map((l) => '    ' + l.slice(0, 400)).join('\n') + '\n    again: npm run walks -- ' + w.id + '   (all it said: e2e-shots/' + w.id + '.log)'); }
  };
  const lane = async (/** @type {typeof WALKS} */ some, /** @type {boolean} */ last) => { for (let w = some.shift(); w; w = some.shift()) await go(w, last); };
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, () => lane(queue, false)));
  await Promise.all(Array.from({ length: Math.min(3, again.length) }, () => lane(again, true)));
  return bad;
}

async function main(/** @type {string[]} */ argv) {
  const at = argv.indexOf('--jobs'), jobs = at < 0 ? undefined : Number(argv.splice(at, 2)[1]);
  const todo = choose(argv.filter((a) => a !== '--list'));
  if (argv.includes('--list')) { for (const w of todo) console.log(`${w.id.padEnd(18)} ${String(w.secs).padStart(4)} s  ${w.proves}`); return 0; }
  const began = Date.now(), bad = await runWalks(todo, { jobs });
  console.log(`\n${todo.length} walks, ${Math.round((Date.now() - began) / 1000)} s: ${bad.length ? bad.length + ' failed: ' + bad.join(', ') : 'all pass'}`);
  return bad.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error('walks: ' + e.message); process.exit(2); });
}
