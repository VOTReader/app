#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════
   tools/build-search-worth.mjs — which verses matter most, and which are read for a topic (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   Writes search-worth.json at the assets root, read by src/search/worth.js (a search for a word or a topic lists the
   verses holding it; without this the shortest and densest came first, and the verses people look for nowhere near).

   worth   every verse of the Bible, one character each (base 36, 0 least): how often other verses are read beside it
           (the Scripture Web's cross references, OpenBible.info) and how many of the letters cite it.
   topics  a topic's verses, best first, by the votes of readers (OpenBible.info's Topical Bible), under the topic's
           words as the search reads them (topicKey). A long passage is its own best verse.
   words   the topics' one-word names no text holds ("bragging", "adhd"): words all the same, no slips of another.

   Usage:  node tools/build-search-worth.mjs          (write)
           node tools/build-search-worth.mjs --check  (exit 1 when the file is stale)
   ═══════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCorpus, engine, ASSETS } from './search-bench/corpus.mjs';
import { buildVerseTable, parseTskRef, verseIdOf } from './scripture-web-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VOTES = path.join(HERE, 'vendor/openbible-topic-votes/topic-scores.txt');
const OUT = path.join(ASSETS, 'search-worth.json');
/** A letter citing a verse says more to this app's reader than a few votes do. */
const CITED = 0.7;
/** Verses kept for a topic; the most words in its name. */
const MOST = 10;
const NAME_WORDS = 3;
/** A passage from verse 1 this long is a chapter; how far past a passage's opening verse its best is looked for. */
const CHAPTER = 14;
const REACH = 3;
/** Topics voted on under a misspelt name: left out, so the word is a slip to the search ("sheperd" is shepherd). Read off
 *  the one-word names the search takes for a slip of a word the texts hold; the rest of those are words ("bragging"). */
const MISSPELT = new Set(['abandentment', 'accountablility', 'achitophel', 'comission', 'devorce', 'drunkeness', 'encouragment', 'homosexaulity',
  'marrige', 'parayer', 'perserverance', 'perserverence', 'repenance', 'santify', 'sheperd', 'tattos', 'tounges']);

const g = /** @type {any} */ (globalThis);
loadCorpus();
vm.runInThisContext(fs.readFileSync(path.join(ASSETS, 'src/data/scripture-web-data.js'), 'utf8'));
const { decodeGraph } = await import(pathToFileURL(path.join(ASSETS, 'src/utils/scripture-web/decode.js')).href);
const { topicKey, WORTH_STEP } = await import(pathToFileURL(path.join(ASSETS, 'src/search/worth.js')).href);
const table = buildVerseTable(g.BOOKS);
const G = decodeGraph(g.SCRIPTURE_WEB_DATA);
if (G.total !== table.total) throw new Error(`the web counts ${G.total} verses, the Bible ${table.total}`);

// each verse's votes, over every thread it is on, and the letters citing it
const votes = new Float64Array(table.total);
for (let i = 0; i < G.count; i++) { const v = Math.max(0, G.votes[i]); votes[G.from[i]] += v; votes[G.to[i]] += v; }
/** @type {Array<Set<string>|undefined>} */ const cited = [];
for (const e of G.votEdges) (cited[e.v] || (cited[e.v] = new Set())).add(e.volKey + '/' + e.letterId);
const worthOf = (/** @type {number} */ i) => Math.log1p(votes[i] / 50) + CITED * Math.log1p(cited[i] ? /** @type {any} */ (cited[i]).size : 0);
const digit = (/** @type {number} */ i) => Math.min(35, Math.round(worthOf(i) / WORTH_STEP)).toString(36);

/** @type {Record<string, string[]>} */ const worth = {};
/** @type {Array<{ book: string, ch: number, v: number }>} */ const at = [];
for (const [bi, num, start, n] of table.chapters) {
  const book = table.books[bi].id === 'matthew-plain' ? 'matthew' : table.books[bi].id;
  let s = '';
  for (let v = 0; v < n; v++) { s += digit(start + v); at.push({ book, ch: num, v: v + 1 }); }
  (worth[book] || (worth[book] = [])).push(s);
}

// the topics. A verse counts by its place in the list. Two names of one topic ("love", "loving") are one list, led by the
// one more people voted on: a list says only the verses with 2 % of its votes or more, so the more voters, the smaller
// the shares it adds up to. A passage is its opening verse, and the best of the few after it; a whole chapter says
// nothing about a verse.
/** @type {Map<string, Array<[string, number]>>} */ const lists = new Map();
let rows = 0;
for (const line of fs.readFileSync(VOTES, 'utf8').split('\n').slice(1)) {
  const [name, osis, score] = line.replace(/\r$/, '').split('\t');
  if (!name || !osis || !(Number(score) > 0) || name.split(' ').some((w) => MISSPELT.has(w))) continue;
  rows++;
  const l = lists.get(name) || lists.set(name, []).get(name);
  l?.push([osis, Number(score)]);
}
/** @type {Map<string, Map<number, number>>} */ const topics = new Map();
for (const [name, list] of lists) {
  const key = topicKey(name);
  if (!key || key.split(' ').length > NAME_WORDS) continue;
  const of = topics.get(key) || topics.set(key, new Map()).get(key);
  if (!of) continue;
  /** @type {Map<number, number>} */ const own = new Map();
  const shares = list.reduce((sum, [, share]) => sum + share, 0);
  list.forEach(([osis], i) => {
    const ends = osis.split('-').map((r) => parseTskRef(r)).map((r) => (r ? verseIdOf(r, table) : -1));
    const a = ends[0];
    const b = ends[ends.length - 1];
    if (a < 0 || b < a || (at[a].v === 1 && b - a >= CHAPTER)) return;
    let best = a;
    for (let k = a + 1; k <= Math.min(b, a + REACH); k++) if (worthOf(k) > worthOf(best)) best = k;
    for (const k of new Set([a, best])) if (!own.has(k)) own.set(k, 1 / shares / (i + 3));
  });
  for (const [k, pts] of own) of.set(k, (of.get(k) || 0) + pts);
}
/** @type {Record<string, string>} */ const out = {};
const ids = Object.keys(worth);
for (const key of [...topics.keys()].sort()) {
  const of = /** @type {Map<number, number>} */ (topics.get(key));
  if (!of.size) continue;
  const best = [...of].sort((x, y) => y[1] - x[1] || worthOf(y[0]) - worthOf(x[0])).slice(0, MOST);
  out[key] = best.map(([i]) => { const p = at[i]; return ids.indexOf(p.book).toString(36) + '.' + p.ch + '.' + p.v; }).join(' ');
}

const { E } = await engine();
const words = [...lists.keys()].filter((n) => /^[a-z]{3,}$/.test(n) && topics.has(topicKey(n)) && !E.knows(n)).sort();

const body = JSON.stringify({
  about: 'GENERATED by tools/build-search-worth.mjs: do not edit. Which verses matter most, and which are read for a topic (src/search/worth.js).',
  attribution: 'Topical Bible votes and cross references © OpenBible.info (CC-BY)', worth, topics: out, words: ' ' + words.join(' ') + ' ',
}) + '\n';
if (process.argv.includes('--check')) {
  if ((fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '') !== body) { console.error('[search-worth] search-worth.json is stale: run node tools/build-search-worth.mjs'); process.exit(1); }
  console.log('[search-worth] current');
} else {
  fs.writeFileSync(OUT, body);
  console.log(`[search-worth] ${table.total} verses, ${Object.keys(out).length} topics of ${rows} votes, ${words.length} words no text holds, ${body.length} bytes`);
}
