#!/usr/bin/env node
/* ─────────────────────────────────────────────────────────────────────────
   collection-lists: which hand-written list of the collections forgot one?

   A new LETTER needs its text and nothing else: everything that shows letters
   reads the collections. A new COLLECTION needs a row in COLLECTIONS
   (data/scripture-resolution.js) and its data file, and most of the app
   follows. What does not follow is a list somebody typed: of screens, of
   files, of names. Nobody can keep those in their head, so this reads the
   sources, finds every list that names LEAST or more of the collections (by
   whichever of their names it uses) and says which list misses which one.

   Lists are found, not registered, so one written tomorrow is watched too. A
   list that leaves a collection out on purpose stands in ON_PURPOSE, with the
   reason. The words "one" to "seven" alone are numbers, or the seven Volumes
   by themselves, and are no list of the collections.

     node tools/collection-lists.js         what is missing, and where (exit 1)
     node tools/collection-lists.js --all   every such list: what a new
                                            collection is added to by hand
   The gate is collection-lists.test.js.
   ───────────────────────────────────────────────────────────────────────── */
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import * as espree from 'espree';
import { COLLECTIONS, READING_CHAIN } from '../app/src/main/assets/src/data/scripture-resolution.js';
import { COLLECTION_FILES } from './corpus-links.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LEAST = 5;

/** Every name a collection goes by in the code. */
const NAMES = {
  volKey: (c) => c.volKey, cardId: (c) => c.cardId, readKey: (c) => c.readKey, searchVolId: (c) => c.searchVolId,
  globalName: (c) => c.globalName, letterScreen: (c) => c.letterScreen, indexScreen: (c) => c.indexScreen,
  label: (c) => c.label, registryLabel: (c) => c.registryLabel, file: (c) => (COLLECTION_FILES[c.globalName] || '').replace(/\.js$/, ''),
};

/** The collections a list has to name: the ones with a card on the Volumes page. Answers and Hidden Manna are special everywhere. */
export const PUBLIC = COLLECTIONS.filter((c) => READING_CHAIN.includes(c.volKey));
const VOLUMES = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven']);

const ENTRIES = 'wtlb1 wtlb2 blessed holydays';
/** Lists that leave some out on purpose: 'file name' -> the ones left out, and why. */
export const ON_PURPOSE = {
  'src/search/ref-parser.js COLLECTION_REFS': ['one two three four five six seven wtlb1 wtlb2', 'the numbered Volumes and the two Words To Live By have patterns of their own beside it'],
  'src/search/warm-read.js CITE_VOLUME': ['one two three four five six seven holydays', 'a Volume is read by its number, and Answers never quotes The Holy Days'],
  'src/ui/screen-routes.jsx INDEX_ROUTES': ['holydays', 'its contents page has a door to the Scripture Web under the list, so it is drawn by itself'],
  'src/ui/screen-routes.jsx LETTER_VIEW_ROUTES': [ENTRIES, 'their pages are entries, drawn by WtlbEntryView'],
  'src/ui/screens/VolumesHome.jsx WHAT': ['one two three four five six seven holydays', 'the words of the website\'s Main Page beside the count; a collection it says nothing of shows its count'],
  'src/ui/screens/search-model.js NUMBERED_LETTERS': [ENTRIES, 'their pieces are entries, so "letter 55" does not mean them'],
  'src/ui/screens/search-model.js SHORT': ['one two three four five six seven rebuke blessed', 'only the names too long beside a suggestion; the others are said whole'],
  'src/ui/screens/search-places.js ALSO': ['one two three four five six seven', 'the Volumes are found by their number, and any other by its own name without a row here'],
  'src/utils/nav-index.js NAV_ALIAS_BASES': ['one two three four five six seven', 'the Volumes are found by their number (VOL_NUM beside it)'],
  'src/utils/scripture-web/personal-build.js FAMILY': ['rebuke blessed flock timothy holydays', 'only collections that shorten their names together; the others stand alone'],
  'src/utils/scripture-web/personal-build.js LESS': ['rebuke blessed flock timothy holydays', 'only the numbered ones have a shorter form in words; the others fall back on their badge'],
  'tools/audio-fragments-lib.mjs A': [ENTRIES, 'the entries follow it in lists of their own'],
  'tools/audit-footnotes.js FILES': ['wtlb1 wtlb2 blessed', 'Words To Live By and The Blessed carry no footnotes'],
  'tools/site-sync/corpus.mjs SHELVES': [ENTRIES, 'Words To Live By and The Blessed are one page each, in the list after it; The Holy Days holds copies'],
  'tools/validate-schemas.js FORMAT_A_FILES': [ENTRIES, 'they are Format B, checked by their own validator'],
  'tools/vot-app-dump.mjs FILES': ['holydays', 'its letters stand in the other collections'],
};

const kids = (node) => Object.entries(node).flatMap(([k, v]) => (k === 'parent' ? [] : Array.isArray(v) ? v : [v])).filter((v) => v && typeof v.type === 'string');

/** The strings a literal holds: 'text', a key, `text`. A path counts by its file's name. */
function strings(node, out = []) {
  let s = null;
  if (node.type === 'Literal') s = node.value;
  else if (node.type === 'TemplateElement') s = node.value.cooked;
  else if (node.type === 'Property' && !node.computed && node.key.type === 'Identifier') s = node.key.name;
  if (typeof s === 'string') out.push(s.replace(/^.*\//, '').replace(/\.js$/, ''));
  for (const c of kids(node)) strings(c, out);
  return out;
}

const LISTS = new Set(['ArrayExpression', 'ObjectExpression', 'SwitchStatement']);

/** The lists of collections in one source: [{ line, name, by, has, missing }], each the innermost literal that is one. */
export function listsIn(text, cols) {
  const found = [];
  const visit = (node, name) => {
    const before = found.length;
    const own = node.type === 'VariableDeclarator' || node.type === 'FunctionDeclaration' ? (node.id && node.id.name) || name : name;
    for (const c of kids(node)) visit(c, own);
    if (!LISTS.has(node.type) || found.length > before) return;
    const held = new Set(strings(node));
    let best = null;
    for (const [by, nameOf] of Object.entries(NAMES)) {
      const has = cols.filter((c) => nameOf(c) && held.has(nameOf(c)));
      if (has.length >= LEAST && (!best || has.length > best.has.length)) best = { by, has, missing: cols.filter((c) => !held.has(nameOf(c))) };
    }
    if (best && best.has.every((c) => VOLUMES.has(NAMES[best.by](c)))) best = null;
    if (best) found.push({ line: node.loc.start.line, name: own, ...best });
  };
  visit(espree.parse(text, { ecmaVersion: 'latest', sourceType: 'module', loc: true, ecmaFeatures: { jsx: true } }), '');
  return found;
}

/** Source text the parser can read, every line keeping its number: a page's inline scripts, build.py's lists of files. */
function scriptOf(file, text) {
  const keep = file.endsWith('.html') ? /(?<=<script>)[\s\S]*?(?=<\/script>)/g : file.endsWith('.py') ? /^\w+ = \[\n[\s\S]*?\n\]/gm : null;
  if (!keep) return text;
  let out = '', at = 0;
  for (const m of text.matchAll(keep)) {
    out += text.slice(at, m.index).replace(/[^\n]/g, ' ') + (file.endsWith('.py') ? 'var ' + m[0].replace(/#.*$/gm, '') : m[0]) + ';';
    at = m.index + m[0].length;
  }
  return out;
}

/** The corpus itself, generated tables, and the benches and walks that pick their own samples. */
const SKIP = /\.test\.jsx?$|\/dist\/|\/vendor\/|\.generated\.|\/data\/(?!scripture-resolution|plan-|letter-linking)|tools\/(e2e-|search-bench|hone)/;
const CORPUS = new Set(Object.values(COLLECTION_FILES));

/**
 * Every hand-written list of the collections in the app and its tools.
 * @param {any[]} [cols] the collections to look for: the test asks as if there were one more
 * @returns {{ file: string, line: number, name: string, by: string, has: any[], missing: any[] }[]}
 */
export function collectionLists(cols = PUBLIC) {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'app/src/main/assets', 'tools'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(js|jsx|mjs|html)$|tools\/build\.py$/.test(f) && !SKIP.test(f) && !CORPUS.has(f.split('/').pop()));
  const quoted = Object.values(NAMES).map((nameOf) => cols.map(nameOf).filter(Boolean));
  const out = [];
  for (const f of files) {
    if (!existsSync(resolve(ROOT, f))) continue;
    const text = scriptOf(f, readFileSync(resolve(ROOT, f), 'utf8'));
    if (!quoted.some((names) => names.filter((n) => text.includes(n)).length >= LEAST)) continue;
    for (const l of listsIn(text, cols)) out.push({ file: f.replace('app/src/main/assets/', ''), ...l });
  }
  return out;
}

/** What is wrong, in words: a list that misses a collection it has no reason to, or a reason that no longer fits. */
export function problems(lists = collectionLists()) {
  const out = [], seen = new Set();
  const say = (/** @type {any[]} */ cs) => cs.map((c) => `${c.label} (${c.volKey})`).join(', ');
  for (const l of lists) {
    const id = `${l.file} ${l.name}`; seen.add(id);
    const left = new Set(ON_PURPOSE[id] ? ON_PURPOSE[id][0].split(' ') : []);
    const forgot = l.missing.filter((c) => !left.has(c.volKey)), back = l.has.filter((c) => left.has(c.volKey));
    if (forgot.length) out.push(`${l.file}:${l.line} ${l.name || 'a list'} names ${l.has.length} of the collections by ${l.by} and not ${say(forgot)}. Add it there, or say in ON_PURPOSE (tools/collection-lists.js) why it is left out.`);
    if (back.length) out.push(`${l.file}:${l.line} ${l.name} names ${say(back)} now: take it out of its line in ON_PURPOSE (tools/collection-lists.js).`);
  }
  for (const id of Object.keys(ON_PURPOSE)) if (!seen.has(id)) out.push(`ON_PURPOSE (tools/collection-lists.js) speaks of ${id}, which is no list of the collections any more: delete the line.`);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lists = collectionLists(), wrong = problems(lists);
  if (process.argv.includes('--all')) for (const l of lists) console.log(`${l.file}:${l.line} ${l.name} (by ${l.by})${l.missing.length ? ', without ' + l.missing.map((c) => c.volKey).join(' ') : ''}`);
  if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
  console.log(`[collection-lists] OK: ${lists.length} hand-written lists name every collection, or say why not.`);
}
