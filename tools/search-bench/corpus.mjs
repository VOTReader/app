/* The shipped corpus and search engine, in plain node (search benchmark, 2026-10-05).
   ─────────────────────────────────────────────────────────────────
   Runs the data files as classic scripts so their top-level vars become globals
   (what index.html's <script> tags do), then hands back what the benchmark needs:
     loadCorpus()   the globals, once
     docs(t)        the app's OWN buildDocs({translation}): the exact text MiniSearch indexes
     blocks()       every readable block of every prose unit, with the reader's own text
                    helpers (blockReadText, Format B split): what a landing scrolls to
     engine()       window.VotSearchMini from src/search/engine.js, init()ed (no IndexedDB
                    in node, so it builds fresh, as a first open does)
   Hidden Manna is never loaded here: it is not a search corpus (index-builder.js).
   ─────────────────────────────────────────────────────────────────── */
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ASSETS = process.env.VOT_ASSETS || path.resolve(HERE, '../../app/src/main/assets');
const DATA = path.join(ASSETS, 'src/data');
const CORPORA = ['books', 'matthew', 'matthew-plain', 'volume-one', 'volume-two', 'volume-three', 'volume-four',
  'volume-five', 'volume-six', 'volume-seven', 'letters-timothy', 'letters-flock', 'lords-rebuke', 'wtlb-one',
  'wtlb-two', 'the-blessed', 'holy-days', 'answers', 'bible-studies'];

const g = /** @type {any} */ (globalThis);
let loaded = false;
const run = (f) => vm.runInThisContext(fs.readFileSync(f, 'utf8'), { filename: f });

export function loadCorpus() {
  if (loaded) return;
  g.window = g;
  run(path.join(ASSETS, 'search-data.js'));
  for (const f of CORPORA) run(path.join(DATA, f + '.js'));
  g.BOOKS['matthew-plain'] = g.MATTHEW_PLAIN; // index.html registers it the same way
  loaded = true;
}

/** The KJV text of every verse, keyed `bookId:ch:v` (bible-kjv.js), for KJV-wording targets. */
export function kjvVerses() {
  loadCorpus();
  if (!g.BIBLE_KJV) run(path.join(DATA, 'bible-kjv.js'));
  return g.BIBLE_KJV;
}

/** The Berean Standard Bible, as kjvVerses(); null for a tree without it. */
export function bsbVerses() {
  loadCorpus();
  if (!g.BIBLE_BSB && fs.existsSync(path.join(DATA, 'bible-bsb.js'))) run(path.join(DATA, 'bible-bsb.js'));
  return g.BIBLE_BSB || null;
}

/** The Spanish Bible, which a line in Spanish is looked for in. */
export function spanishBible() {
  loadCorpus();
  if (!g.BIBLE_RVR) run(path.join(DATA, 'bible-rvr.js'));
}

export async function docs(translation = 'nkjv') {
  loadCorpus();
  const { buildDocs } = await import(pathToFileURL(path.join(ASSETS, 'src/search/index-builder.js')).href);
  return buildDocs({ translation });
}

/** Collapse whitespace the way the index flattens a block (LetterView's squash). */
const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * Every block of every prose unit, keyed the way a search doc names its unit:
 * `unitKey(doc)` === block.uk. Studies key by chapter id (what LetterView renders).
 * @returns {Promise<Array<{uk:string, col:string, unit:string, num:any, title:string, idx:number, type:string, text:string}>>}
 */
export async function blocks() {
  loadCorpus();
  const { blockReadText } = await import(pathToFileURL(path.join(ASSETS, 'src/utils/segment-dom-text.js')).href);
  const { splitFormatBInline } = await import(pathToFileURL(path.join(ASSETS, 'src/utils/format-b-inline.js')).href);
  const fmtB = (text) => splitFormatBInline(text).map((s) => {
    if (!s) return '';
    if (s.startsWith('**') && s.endsWith('**')) return fmtB(s.slice(2, -2));
    if (s.startsWith('_') && s.endsWith('_')) return fmtB(s.slice(1, -1));
    return s.replace(/\{\{[^}]+\}\}/g, ' ');
  }).join('');
  const out = [];
  const push = (col, U, idx, type, text) => out.push({ uk: col + '/' + U.id, col, unit: U.id, num: U.num, title: U.title || '', idx, type: type || 'para', text: squash(text) });
  const VC = g.VotSearchData.VOLUME_COLLECTIONS.filter((v) => !['wtlb1', 'wtlb2', 'blessed', 'holydays'].includes(v.id));
  for (const V of VC) {
    const arr = (V.prefaceVar && g[V.prefaceVar] ? [g[V.prefaceVar]] : []).concat(g[V.dataVar] || []);
    for (const L of arr) {
      (L.blocks || []).forEach((b, i) => push(V.id, L, i, b.type, blockReadText(b)));
      if (L.preamble) push(V.id, L, (L.blocks || []).length, 'para', L.preamble);   // the question it answers, printed above it (index-builder.js)
    }
  }
  for (const [col, arr] of [['wtlb1', g.WTLB_ONE], ['wtlb2', g.WTLB_TWO], ['blessed', g.THE_BLESSED], ['holydays', g.HOLY_DAYS], ['answers', g.ANSWERS]]) {
    for (const en of arr) {
      if (en.paragraphs && en.paragraphs.length) en.paragraphs.forEach((p, i) => push(col, en, i, 'para', fmtB(p.text || '')));
      else (en.blocks || []).forEach((b, i) => push(col, en, i, b.type, blockReadText(b)));
    }
  }
  for (const S of g.BIBLE_STUDIES) for (const c of S.chapters || []) {
    const U = { id: c.id, num: c.num, title: S.title + ' — ' + (c.title || '') };
    (c.blocks || []).forEach((b, i) => push('bible-studies', U, i, b.type, blockReadText(b)));
  }
  return out;
}

/** The unit a search doc opens: `<volumeId>/<unit id>`; a verse is `<volumeId>/<book>:<ch>:<v>`. */
export function unitKey(doc) {
  if (!doc) return '';
  if (doc.kind === 'verse') return (doc.volumeId || 'bible') + '/' + doc.bookId + ':' + doc.chapterNum + ':' + doc.verseNum;
  if (doc.kind === 'bible-study') return 'bible-studies/' + (doc.studyChapterId || doc.letterId);
  return doc.volumeId + '/' + doc.letterId;
}

export async function engine() {
  loadCorpus();
  const t0 = Date.now();
  const { VotSearchMini: E } = await import(pathToFileURL(path.join(ASSETS, 'src/search/engine.js')).href);
  await E.init();
  // SEARCH_ALIGN=off: B4's alignment of a quote remembered with its slips, off (engine.js setAlign; on by default)
  if (process.env.SEARCH_ALIGN === 'off' && E.setAlign) E.setAlign(false);
  // B7's substitution lexicon, credited inside the alignment: the one the app ships (search-lexicon.json) by default,
  // as the app runs; SEARCH_LEXICON=off none, or a comma list of lexicon files (a builder's --out) to measure
  // (its real words, which the typo fallback never corrects, come with it whichever lexicon is measured)
  if (E.setAlignLexicon) E.setAlignLexicon(await lexicons(process.env.SEARCH_LEXICON ?? 'shipped'), JSON.parse(fs.readFileSync(path.join(ASSETS, 'search-lexicon.json'), 'utf8')).words);
  // every verse's KJV wording read beside the NKJV (kjv-twin.js), the file the app ships, as the app runs;
  // SEARCH_KJV=off none
  if (E.setKjvTwin) E.setKjvTwin(await kjvTwin(process.env.SEARCH_KJV ?? 'shipped'));
  // every translation's words, for a line typed in another Bible's (wordings.js), the file the app ships; SEARCH_WORDINGS=off none
  if (E.setWordings) E.setWordings(await wordings(process.env.SEARCH_WORDINGS ?? 'shipped'));
  await readerWords();
  // which verses matter most (worth.js), the table the app ships; SEARCH_WORTH=off none
  if (E.setWorth && process.env.SEARCH_WORTH !== 'off') E.setWorth(JSON.parse(fs.readFileSync(path.join(ASSETS, 'search-worth.json'), 'utf8')));
  const meaning = await startMeaning();
  return { E, initMs: Date.now() - t0, meaning };
}

/** The words a reader types for the texts' own (search-words.json), into the tables the search reads. */
export async function readerWords() {
  loadCorpus();
  const { takeReaderWords } = await import(pathToFileURL(path.join(ASSETS, 'src/search/search-data.js')).href);
  takeReaderWords(JSON.parse(fs.readFileSync(path.join(ASSETS, 'search-words.json'), 'utf8')));
}

/** The KJV wording the app ships (search-kjv-twin.json), parsed; null for 'off'. */
export async function kjvTwin(/** @type {string} */ spec) {
  if (spec === 'off') return null;
  const { parseKjvTwin } = await import(pathToFileURL(path.join(ASSETS, 'src/search/kjv-twin.js')).href);
  return parseKjvTwin(JSON.parse(fs.readFileSync(path.join(ASSETS, 'search-kjv-twin.json'), 'utf8')));
}

/** Every translation's words (semantic/wordings-<sha8>.bin), read here as the search worker reads them; null for 'off'. */
export async function wordings(/** @type {string} */ spec) {
  if (spec === 'off') return null;
  const at = (/** @type {string} */ f) => import(pathToFileURL(path.join(ASSETS, 'src/search', f)).href);
  const { openWordings, findWordings } = await at('wordings.js'), { atOnce } = await at('shares.js');
  const dir = path.join(ASSETS, 'semantic'), b = zlib.gunzipSync(fs.readFileSync(path.join(dir, /** @type {string} */ (fs.readdirSync(dir).find((f) => f.startsWith('wordings-'))))));
  const W = atOnce(openWordings(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  return { find: (/** @type {any} */ ask) => findWordings(W, ask) };
}

/** B7's substitution lexicons, parsed: 'shipped' (the app's, search-lexicon.json), 'off' or '' none, else a comma
    list of lexicon files (tools/build-wordnet-lex.mjs --out, tools/build-slips.mjs), 'shipped' among them if wanted. */
export async function lexicons(/** @type {string} */ spec) {
  const { parseLexicon } = await import(pathToFileURL(path.join(ASSETS, 'src/search/lexicon.js')).href);
  const out = [];
  for (const name of String(spec || '').split(',').map((x) => x.trim()).filter((x) => x && x !== 'off')) {
    const file = name === 'shipped' ? path.join(ASSETS, 'search-lexicon.json') : path.resolve(name);
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (typeof j.lexicon !== 'string') throw new Error(`${file}: no lexicon`);
    out.push(parseLexicon(j.lexicon));
  }
  return out.length ? out : null;
}

/** The on-device meaning model (semantic.js), from the shipped files, as the app runs it by default.
    SEARCH_MEANING=off measures the words engine alone. */
export async function startMeaning() {
  const S = await import(pathToFileURL(path.join(ASSETS, 'src/search/semantic.js')).href);
  if (process.env.SEARCH_MEANING === 'off') return { status: 'off' };
  S.configureSemantic({
    url: (p) => pathToFileURL(path.join(ASSETS, p)).href,
    // SEARCH_SEMANTIC_DIR: a trial pack (manifest, units, and the model when it has its own) in place of the shipped one
    load: async (p) => {
      const alt = process.env.SEARCH_SEMANTIC_DIR && /^semantic\/[^/]+$/.test(p) ? path.join(process.env.SEARCH_SEMANTIC_DIR, p.slice(9)) : null;
      const b = fs.readFileSync(alt && fs.existsSync(alt) ? alt : path.join(ASSETS, p));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    },
    importModule: (p) => import(pathToFileURL(path.join(ASSETS, p)).href),
  });
  await S.startSemantic();
  return S.semanticStatus();
}

/** Lowercase letters and digits only, single-spaced: the containment test for equivalence classes. */
export const norm = (s) => ' ' + String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[’‘']/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

/** Sentences of a block, with their character offsets in it. */
export function sentences(text) {
  const out = [];
  const re = /[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g;
  let m;
  while ((m = re.exec(text))) {
    const raw = m[0];
    if (!raw.trim()) { if (re.lastIndex === m.index) re.lastIndex++; continue; }
    const lead = raw.length - raw.trimStart().length;
    out.push({ start: m.index + lead, end: m.index + raw.trimEnd().length, text: raw.trim() });
  }
  return out;
}
