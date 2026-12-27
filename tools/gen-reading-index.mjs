// @ts-nocheck
/* gen-reading-index — writes app/src/main/assets/src/data/reading-index.js: every letter, entry, study chapter and
   Answers page by title, in reading order, from the data files themselves.
   ─────────────────────────────────────────────────────────────────────────────
   Why it exists: "what comes next" and "what is it called" have to be answered before the text is in. The titles sit
   in the big lazy files (the letters 2.3 MB, the studies 4.4 MB, Answers 2.5 MB), so an end card on Revelation 22, or
   Home after a finished letter, had no name to show until one of them landed.

   Nobody edits the file and nobody runs this by hand: it is the first step of `npm run build`, and the pre-commit hook
   builds when a data file is staged and stages the result. So a letter added to a data file is in the reading order,
   with its name, and nothing else has to be touched. tools/gen-reading-index.test.js fails when the committed file is
   not what the data gives.

   What it reads: COLLECTIONS and READING_CHAIN (data/scripture-resolution.js), each collection's own array and preface,
   BIBLE_STUDIES, and Answers in the site's reading order (utils/answers-site.js: its array holds the Main Page last).

   Run: node tools/gen-reading-index.mjs            writes the file when it changed
        node tools/gen-reading-index.mjs --check    exit 1 when the committed file is stale */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { COLLECTIONS, COL_BY_KEY, READING_CHAIN } from '../app/src/main/assets/src/data/scripture-resolution.js';
import { answersSiteOrder, answersSiteNav } from '../app/src/main/assets/src/utils/answers-site.js';
import { titleSlug } from '../app/src/main/assets/src/utils/title-slug.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = join(HERE, '..', 'app', 'src', 'main', 'assets', 'src', 'data');
export const OUT_FILE = join(DATA_DIR, 'reading-index.js');

/** The collection that is another website: read after everything on the first one (its last page's "Proceed to"). */
const ANSWERS = 'answers';

/**
 * The corpus globals named, each from the data file that declares it (`var NAME =` at the start of a line), so a new
 * collection needs no row here.
 * @param {string[]} names @param {string} [dir]
 * @returns {Record<string, any>}
 */
export function loadGlobals(names, dir = DATA_DIR) {
  const want = new Set(names);
  /** @type {Record<string, any>} */
  const out = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && !x.endsWith('.test.js')).sort()) {
    const src = readFileSync(join(dir, f), 'utf8');
    const here = [...src.matchAll(/^var ([A-Z][A-Z0-9_]*)\s*=/gm)].map((m) => m[1]).filter((n) => want.has(n));
    if (!here.length) continue;
    const box = {};
    runInNewContext(src, box, { filename: f });
    for (const n of here) { out[n] = box[n]; want.delete(n); }
  }
  return out;
}

/** A page as the index keeps it: its title, or [title, id] when the id is not the title's own slug. @param {any} e */
const row = (e) => (titleSlug(e.title) === e.id ? e.title : [e.title, e.id]);

/** Refuse a list the order could not hold: a page with no id or title, or one id twice. @param {string} what @param {any[]} list */
function sound(what, list) {
  const seen = new Set();
  list.forEach((e, i) => {
    if (!e || typeof e.id !== 'string' || !e.id || typeof e.title !== 'string' || !e.title) throw new Error(`${what}: item ${i} has no id or no title`);
    if (seen.has(e.id)) throw new Error(`${what}: two pages share the id "${e.id}", so one of them could never be reached`);
    seen.add(e.id);
  });
  return list;
}

/**
 * Answers in reading order: the site's chain, and each page outside the site's menu after the page its own navigation
 * names as its Previous (utils/answers-site.js holds what it claims).
 * @param {any[]} entries
 */
export function answersInOrder(entries) {
  const order = answersSiteOrder(entries).slice();
  const held = new Set(order.map((e) => e.id));
  for (const e of entries) {
    if (held.has(e.id)) continue;
    const nav = answersSiteNav(entries, e.id);
    const at = nav && nav.prev ? order.findIndex((x) => x.id === nav.prev) : -1;
    if (at >= 0) order.splice(at + 1, 0, e); else order.push(e);
    held.add(e.id);
  }
  return order;
}

/** The index as an object. @param {Record<string, any>} g the corpus globals */
export function buildIndex(g) {
  /** @type {Record<string, any[]>} */
  const letters = {};
  /** @type {string[]} */
  const prefaced = [];
  for (const volKey of READING_CHAIN) {
    const col = COL_BY_KEY.get(volKey);
    const list = g[col.globalName];
    if (!Array.isArray(list) || !list.length) throw new Error(`${volKey}: ${col.globalName} is not a list of letters`);
    const preface = col.prefaceGlobal ? g[col.prefaceGlobal] : null;
    list.forEach((e, i) => { if (e.num !== i + 1) throw new Error(`${volKey}: "${e.title}" is number ${i + 1} in its file and says num ${e.num}`); });
    if (preface) prefaced.push(volKey);
    letters[volKey] = sound(volKey, preface ? [preface, ...list] : list).map(row);
  }
  const studies = g.BIBLE_STUDIES.map((/** @type {any} */ s) => {
    const list = sound(s.id, s.chapters);
    const first = list[0].num;
    // [id, title, the first chapter's number, 1 when its units are chapters of parts, [chapter titles]]
    return [s.id, s.title, first, s.parts ? 1 : 0, list.map((/** @type {any} */ c, /** @type {number} */ i) => {
      if (c.num !== first + i) throw new Error(`${s.id}: "${c.title}" says num ${c.num}, its place is ${first + i}`);
      return c.id === `${s.id}-ch${c.num}` ? c.title : [c.title, c.id];
    })];
  });
  return { prefaced, letters, studies, answers: sound(ANSWERS, answersInOrder(g[COL_BY_KEY.get(ANSWERS).globalName])).map(row) };
}

/** Every global buildIndex reads. */
export const NAMES = COLLECTIONS.filter((c) => READING_CHAIN.includes(c.volKey) || c.volKey === ANSWERS)
  .flatMap((c) => [c.globalName, c.prefaceGlobal]).filter(Boolean).concat('BIBLE_STUDIES');

/** Words that stand in hundreds of titles, each written as one sign: 3.5 KB less in the bundle. */
const SIGNS = { '~': 'The ', '^': 'Regarding ', '#': ' of ', $: 'the ', '%': ' and ' };

/** Titles as the file writes them, one string that its `pages` takes apart: a thousand pairs of quotes less for every
    launch to read. A title and its id stand apart by "=". @param {(string | string[])[]} rows */
const packed = (rows) => {
  const all = rows.map((r) => [r].flat().map((t) => { if (/[|=~^#$%]/.test(t)) throw new Error(`"${t}" holds a sign the index sets in or between titles`); return t; }).join('='));
  return `pages(${JSON.stringify(Object.entries(SIGNS).reduce((t, [sign, word]) => t.split(word).join(sign), all.join('|')))})`;
};

/** The file's text. @param {ReturnType<typeof buildIndex>} index */
export function render(index) {
  const pages = Object.values(index.letters).reduce((n, l) => n + l.length, 0);
  const lines = (/** @type {Record<string, any>} */ o) => Object.entries(o).map(([k, v]) => `    ${JSON.stringify(k)}: ${packed(v)},`).join('\n');
  return `/* GENERATED by tools/gen-reading-index.mjs, the first step of \`npm run build\`: do not edit.
   Every page there is to read after the Bible, by title, in reading order: ${pages} in the Volumes, ${index.studies.reduce((n, s) => n + s[4].length, 0)} study chapters,
   ${index.answers.length} in Answers. A page is its title, or [title, id] where the id is not the title's slug (utils/title-slug.js).
   utils/reading-order.js reads it; nothing else should. */
const SIGNS = ${JSON.stringify(Object.entries(SIGNS))};
/** @param {string} titles @returns {any[]} */
const pages = (titles) => SIGNS.reduce((t, [sign, word]) => t.split(sign).join(word), titles).split('|').map((t) => (t.includes('=') ? t.split('=') : t));

/** @type {{ prefaced: string[], letters: Record<string, any[]>, studies: any[][], answers: any[] }} */
export const READING_INDEX = {
  prefaced: ${JSON.stringify(index.prefaced)},
  letters: {
${lines(index.letters)}
  },
  // [id, title, the first chapter's number, 1 when the study is in parts, its chapters]
  studies: [
${index.studies.map((s) => '    [' + s.slice(0, 4).map((v) => JSON.stringify(v)).join() + ',' + packed(s[4]) + '],').join('\n')}
  ],
  answers: ${packed(index.answers)},
};
`;
}

/** The text the data gives now. @param {string} [dir] */
export const generate = (dir = DATA_DIR) => render(buildIndex(loadGlobals(NAMES, dir)));

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const text = generate();
  const had = existsSync(OUT_FILE) ? readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n') : '';
  if (process.argv.includes('--check')) {
    if (had !== text) { console.error('reading-index: STALE. Run `npm run build` (or node tools/gen-reading-index.mjs) and commit src/data/reading-index.js.'); process.exit(1); }
    console.log('reading-index: OK, it is what the data gives.');
  } else if (had !== text) {
    writeFileSync(OUT_FILE, text);
    console.log(`reading-index: written, ${Buffer.byteLength(text)} bytes`);
  } else console.log('reading-index: unchanged');
}
