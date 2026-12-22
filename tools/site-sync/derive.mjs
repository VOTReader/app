/**
 * site-sync: everything in the app that is made from the letters' and topics' text, made again after a sync, in the
 * order each step needs the one before it, and the gates.
 *
 *   const was = drawnTexts(root)          before the data files are written
 *   convertAnswers({ root, ... })         after: the Answers, from the pages read
 *   derive({ root, was, ... })            and everything else
 *   gates({ root, run })
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { CORPUS_FILES, STUDY_FILE, buildCollections, blockDomainText } from '../audio-fragments-lib.mjs';
import { carryTimelines } from './audio-offsets.mjs';
import { DATA } from './corpus.mjs';

/** A step that failed: what it was and the end of what it said. */
export class StepFailed extends Error {}

/** Runs one of the repository's commands in the checkout. @param {string} root @param {(s: string) => void} log */
export function runner(root, log) {
  const py = spawnSync('py', ['-3.13', '-c', ''], { windowsHide: true }).status === 0 ? ['py', '-3.13'] : ['python'];
  return (/** @type {string} */ line, /** @type {string[]} */ more = []) => {
    const [head, ...rest] = line.split(' '), t = Date.now(), how = { cwd: root, encoding: /** @type {const} */ ('utf8'), windowsHide: true, maxBuffer: 1 << 28 };
    const [cmd, ...args] = head === 'node' ? [process.execPath, ...rest] : head === 'python' ? [...py, ...rest] : [head, ...rest];
    const r = head === 'npm' || head === 'npx' ? spawnSync(line, { ...how, shell: true }) : spawnSync(cmd, [...args, ...more], how);
    const said = ((r.stdout || '') + (r.stderr || '')).trim();
    if (r.status !== 0) throw new StepFailed(line + ' failed:\n' + (r.error ? r.error.message : said.split('\n').slice(-25).join('\n')));
    log(line + ' (' + ((Date.now() - t) / 1000).toFixed(1) + ' s)');
    return said;
  };
}

/** Each entry's blocks as a read-along row counts in them: a letter's as drawn, a paragraph of Words To Live By as written. @param {string} root @returns {Map<string, string[]>} */
export function drawnTexts(root) {
  /** @type {any} */ const ctx = vm.createContext({});
  for (const f of [...CORPUS_FILES, STUDY_FILE]) vm.runInContext(readFileSync(resolve(root, DATA, f), 'utf8'), ctx);
  const { A, B, holyDays } = buildCollections(ctx), out = new Map();
  const put = (/** @type {string} */ k, /** @type {any} */ e) => {
    if (e && e.blocks) out.set(k + ':' + e.id, e.blocks.map((/** @type {any} */ b) => (blockDomainText(b) || { text: '' }).text));
    else if (e && e.paragraphs) out.set(k + ':' + e.id, e.paragraphs.map((/** @type {any} */ p) => String(p.text || '')));
  };
  for (const [k, list] of Object.entries({ ...A, ...B, holydays: holyDays })) for (const e of list) put(k, e);
  return out;
}

/** Read-along's rows follow the words they light. @param {string} root @param {Map<string, string[]>} was */
export function carryAudio(root, was) {
  /** @type {Map<string, { was: string[], now: string[] }>} */ const changed = new Map();
  for (const [k, now] of drawnTexts(root)) { const w = was.get(k); if (w && w.join('\n') !== now.join('\n')) changed.set(k, { was: w, now }); }
  if (!changed.size) return 0;
  /** @type {any} */ const ctx = vm.createContext({});
  vm.runInContext(readFileSync(resolve(root, DATA, 'audio-manifest.js'), 'utf8'), ctx);
  /** Another reader's recording is under its own name. @type {Map<string, string>} */ const owner = new Map();
  for (const [k, readers] of Object.entries(ctx.AUDIO_ALTERNATES || {})) for (const [, parts] of /** @type {any[]} */ (readers || [])) for (const p of parts || []) { const id = Array.isArray(p) ? p[0] : p; if (typeof id === 'string') owner.set(id, k); }
  let n = 0;
  // (the fixture is a copy of some of the rows, and is checked against the letters as they are)
  for (const f of [DATA + 'audio-sync.js', DATA + 'audio-sync-sections.js', 'tools/fixtures/audio-sync-sections.fixture.js']) {
    const file = resolve(root, f);
    if (!existsSync(file)) continue;
    const src = readFileSync(file, 'utf8'), r = carryTimelines(src, changed, (k) => owner.get(k));
    if (r.src !== src) { writeFileSync(file, r.src); n += r.letters.length; }
  }
  return n;
}

/** The names the collections have in docs/DATA-FORMATS.md's table of counts. */
const IN_DOCS = { 'A Testament Against The World: The Lord\'s Rebuke': 'The Lord\'s Rebuke', 'Letters to The Lord\'s Little Flock': 'Letters to the Flock' };

/** @param {string} root @param {string} file @param {(s: string) => string} fn */
const rewrite = (root, file, fn) => { const f = resolve(root, file), was = readFileSync(f, 'utf8'), now = fn(was); if (now !== was) writeFileSync(f, now); };

/** Each topic of the Answers, whole, by its title. @param {string} root @returns {Map<string, string>} */
function topicsOf(root) {
  /** @type {any} */ const ctx = vm.createContext({});
  for (const f of ['answers.js', 'answers-meta.js']) vm.runInContext(readFileSync(resolve(root, DATA, f), 'utf8'), ctx);
  // (a paragraph's bid is given after the converting; a topic's place in the list is no change of the topic)
  const say = (/** @type {any} */ v) => JSON.stringify(v, (k, x) => (k === 'bid' || k === 'num' ? undefined : x));
  return new Map(ctx.ANSWERS.map((/** @type {any} */ t) => [t.title, say(t) + say(ctx.ANSWERS_META[t.id])]));
}

/**
 * Answers Only God Can Give, from the pages read: which topics differ now.
 * @param {{ root: string, run: (line: string, more?: string[]) => string, done: any[], pages: string[], cache: string, state: string }} o pages: the ones with a new revision
 * @returns {{ fresh: string[], changed: string[] }}
 */
export function convertAnswers(o) {
  if (!o.pages.length && !o.done.some((d) => d.what === 'new' || d.what === 'renamed')) return { fresh: [], changed: [] };
  mkdirSync(o.state, { recursive: true });
  const file = resolve(o.state, 'changed-topics.json'), was = topicsOf(o.root);
  // (a new letter can be what an unchanged topic quotes, and a renamed one is: the source line under the quotation follows)
  writeFileSync(file, JSON.stringify({ pages: o.pages, letters: o.done.filter((d) => d.what === 'new' || d.what === 'renamed').map((d) => d.title) }));
  o.run('python tools/fetch-answers.py', ['--cache', resolve(o.cache, 'answers'), '--changed', file]);
  const now = topicsOf(o.root);
  return { fresh: [...now.keys()].filter((t) => !was.has(t)), changed: [...now.keys()].filter((t) => was.has(t) && was.get(t) !== now.get(t) && o.pages.includes(t)) };
}

/**
 * @param {{ root: string, was: Map<string, string[]>, run: (line: string, more?: string[]) => string, log: (s: string) => void,
 *   done: any[], topics: string[], corpus: import('./corpus.mjs').Corpus, sameVersion: boolean, state: string, today: string }} o
 */
export function derive(o) {
  const { root, run, log, done } = o, fresh = done.filter((d) => d.what === 'new'), renamed = done.filter((d) => d.what === 'renamed');
  run('node tools/block-ids.mjs --assign');
  const rows = carryAudio(root, o.was);
  if (rows) log(rows + ' read-along timelines moved with their words');
  run('node tools/gen-scripture-web.mjs');
  run('node tools/validate-schemas.js --update-wordcounts');
  run('node tools/answers-questions/build.mjs');

  // which names the website has, for the app's "on the website" links
  rewrite(root, 'tools/site-pages.json', (s) => {
    const j = JSON.parse(s), pages = new Set(j.pages);
    for (const d of fresh) pages.add(d.title);
    for (const d of renamed) { pages.delete(d.from); pages.add(d.title); j.redirects[d.from] = d.title; }
    j.pages = [...pages].sort();
    return JSON.stringify(j, null, 1) + (s.endsWith('\n') ? '\n' : '');
  });
  if (fresh.length) rewrite(root, 'docs/DATA-FORMATS.md', (s) => {
    for (const shelf of new Set(fresh.map((d) => d.shelf))) {
      const name = /** @type {Record<string, string>} */ (IN_DOCS)[shelf.index] || shelf.index, at = s.indexOf('| ' + name + ' | ');
      if (at < 0) throw new StepFailed('docs/DATA-FORMATS.md has no row for ' + name);
      const from = at + name.length + 5;
      s = s.slice(0, from) + o.corpus.read(shelf.file, shelf.list).length + s.slice(from).replace(/^\d+/, '');
    }
    return s;
  });

  const units = resolve(o.state, 'units.json');
  try { run('node tools/semantic-units.mjs --check'); } catch (e) {
    if (!(e instanceof StepFailed)) throw e;
    run('node tools/semantic-units.mjs', [units]);
    run('python tools/build-semantic.py', [units]);
  }

  // the corpus number, which tells a reader's browser to fetch the new text
  if (!o.sameVersion) bump(root, o.today, summary(done, o.topics));
  run('npm run build');
  run('node tools/check-corpus-version.js' + (o.sameVersion ? ' --rebaseline' : ''));
}

/** @param {string} root @param {string} today @param {string} what */
function bump(root, today, what) {
  const sw = 'app/src/main/assets/service-worker.js', m = /const CORPUS_VERSION = 'c(\d+)';.*/.exec(readFileSync(resolve(root, sw), 'utf8'));
  if (!m) throw new StepFailed('service-worker.js has no CORPUS_VERSION');
  const from = 'c' + m[1], to = 'c' + (+m[1] + 1), note = from + '->' + to + ' (' + today + '): ' + what;
  rewrite(root, sw, (s) => s.split(m[0]).join('const CORPUS_VERSION = \'' + to + '\'; // ' + note + ' Every bump\'s full note: HISTORY.md, "CORPUS_VERSION changelog".'));
  rewrite(root, 'app/src/main/assets/src/search/cache.js', (s) => s.replace('CORPUS_CONTENT_VERSION = \'' + from + '\'', 'CORPUS_CONTENT_VERSION = \'' + to + '\''));
  rewrite(root, 'HISTORY.md', (s) => { const at = /^- c\d+->c\d+ /m.exec(s); if (!at) throw new StepFailed('HISTORY.md has no list of corpus numbers'); return s.slice(0, at.index) + '- ' + note + '\n' + s.slice(at.index); });
}

const quote = (/** @type {string} */ t) => '“' + t + '”';
const list = (/** @type {string[]} */ names, most = Infinity) => names.slice(0, most).map(quote).join(', ') + (names.length > most ? ' and ' + (names.length - most) + ' more' : '');
const titles = (/** @type {any[]} */ done, /** @type {string[]} */ ...kinds) => done.filter((d) => kinds.includes(d.what)).map((d) => d.title);

/** One line that says all of it. @param {any[]} done @param {string[]} topics */
export function summary(done, topics) {
  const now = titles(done, 'new'), edits = titles(done, 'edited', 'words'), moved = done.filter((d) => d.what === 'renamed');
  return [now.length && 'new from the website: ' + list(now), moved.length && 'renamed: ' + moved.map((d) => quote(d.from) + ' to ' + quote(d.title)).join(', '),
    edits.length && 'its edits to ' + list(edits), topics.length && 'Answers Only God Can Give: ' + list(topics)].filter(Boolean).join('; ') + '.';
}

/** The commit's words, its lines for a reader's What's new with them. @param {any[]} done @param {string[]} old the topics of the Answers that changed @param {string[]} newTopics */
export function message(done, old, newTopics) {
  const fresh = done.filter((d) => d.what === 'new'), edits = titles(done, 'edited', 'words'), moved = done.filter((d) => d.what === 'renamed');
  const parts = [fresh.length && (fresh.length === 1 ? 'a new letter' : fresh.length + ' new letters'), moved.length && (moved.length === 1 ? 'a new name' : moved.length + ' new names'),
    edits.length && (edits.length === 1 ? 'an edit' : edits.length + ' edits'), (old.length || newTopics.length) && 'Answers'].filter(Boolean);
  const lines = [...fresh.map((d) => 'New letter in ' + d.shelf.index.replace(/^A Testament Against The World: /, '') + ': ' + quote(d.title)),
    ...moved.map((d) => quote(d.from) + ' is now ' + quote(d.title) + ', as on the website'),
    ...newTopics.map((t) => 'New in Answers Only God Can Give: ' + quote(t)),
    ...(edits.length ? ['Updated from the website: ' + list(edits, 6)] : []),
    ...(old.length ? ['Updated in Answers Only God Can Give: ' + list(old, 6)] : [])];
  const body = [...done.filter((d) => d.what !== 'number' && d.what !== 'link').map((d) => '- ' + d.what + ': ' + quote(d.title) + (d.from ? ' (was ' + quote(d.from) + ')' : '')), ...[...newTopics, ...old].map((t) => '- Answers: ' + quote(t))];
  return (fresh.length || newTopics.length ? 'feat' : 'fix') + '(corpus): ' + (parts.join(', ') || 'links') + ' from the website\n\nBrought in by tools/site-sync/sync.mjs, every page proved against the website\'s own.\n\n' + body.join('\n') + '\n\n'
    + (lines.length ? lines.map((l) => 'What\'s new: ' + l).join('\n') : 'What\'s new: none') + '\n';
}

/** What a sync can break, checked before the commit; the commit's own hook checks the rest. @param {(line: string) => string} run */
export function gates(run) {
  run('npm run validate:data');
  run('python check_balance.py --strict');
  run('npm run check:footnotes');
  run('npm run check:audio-sync');
  run('npm run check:reading-index');
  run('node tools/semantic-units.mjs --check');
  run('npx vitest run tools/corpus-links.test.js tools/gen-reading-index.test.js tools/whats-new.test.js tools/site-sync app/src/main/assets/src/utils/site-link.test.js app/src/main/assets/src/data');
}
