#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════
   tools/build-search-worth.mjs — which verses matter most, and which are read for a topic (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   Writes search-worth.json at the assets root, read by src/search/worth.js (a search for a word or a topic lists the
   verses holding it; without this the shortest and densest came first, and the verses people look for nowhere near).

   worth   every verse of the Bible, one character each (base 36, 0 least): how often other verses are read beside it
           (the Scripture Web's cross references, OpenBible.info) and how many of the letters cite it.
   topics  a topic's verses, best first, by the votes of readers (OpenBible.info's Topical Bible), or ours where a subject
           names them (`ours`), under the topic's words as the search reads them (topicKey). A long passage is its own best verse. Names of one stem that are
           of two things have a row each besides, as they are typed ("=smoke", "=smoking").
   subjects  the letters' subjects (letter-topics/subjects.json, README there): each by the names it is typed by, and the texts of the
           Volumes that speak to it, best first, with the words each opens on.
   words   the one-word names of topics and subjects no text holds ("bragging", "adhd"): words all the same, no slips of another.

   Usage:  node tools/build-search-worth.mjs          (write)
           node tools/build-search-worth.mjs --check  (exit 1 when the file is stale)
   ═══════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadCorpus, docs, engine, ASSETS } from './search-bench/corpus.mjs';
import { buildVerseTable, parseTskRef, verseIdOf } from './scripture-web-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VOTES = path.join(HERE, 'vendor/openbible-topic-votes/topic-scores.txt');
const OUT = path.join(ASSETS, 'search-worth.json');
/** A letter citing a verse says more to this app's reader than a few votes do. */
const CITED = 0.7;
/** Verses kept for a topic; the most words in its name. */
const MOST = 10;
/** How many of its first verses tell whether two names are of one thing. With a mean share over THIN few people voted on it. */
const HEAD = 8;
const THIN = 3.6;
/** Names of one thing with the others of their word, though their few voters named other verses ("hating" opened with Romans 13:4). */
const ONE = new Set(['hating', 'bully']);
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
const { ofSelf, ownKey, subjectKey, topicKey, WORTH_STEP } = await import(pathToFileURL(path.join(ASSETS, 'src/search/worth.js')).href);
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
/** @type {Map<string, Array<{ names: string[], words: Set<string>, mean: number, of: Map<number, number>, head: Set<number> }>>} */ const senses = new Map();
/** The word a name ends on, in its plain form ("caring" care, "cars" car). @param {string} name */
const plainWord = (name) => name.trim().split(' ').pop()?.replace(/(?:ing|ed)$/, '\n').replace(/((?:^|[^aeiou])[aeiou][^aeiouwxy])\n/, '$1e').replace(/(.)\1\n|\n/, '$1').replace(/s$/, '') || '';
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
  // Names with no verse in common at their head are of two things ("rap" and "rape", "car" and "care", "smoke" and "smoking").
  const head = new Set([...own].sort((x, y) => y[1] - x[1]).slice(0, HEAD).map(([k]) => k));
  if (head.size < 3) continue;
  const all = senses.get(key) || senses.set(key, []).get(key) || [];
  const mine = all.filter((g) => [...head].some((k) => g.head.has(k)));
  const g = { names: [name], words: new Set([plainWord(name)]), mean: shares / list.length, of: own, head };
  for (const other of mine) {
    all.splice(all.indexOf(other), 1);
    g.names.push(...other.names);
    g.mean = Math.min(g.mean, other.mean);
    for (const w of other.words) g.words.add(w);
    for (const [k, pts] of other.of) g.of.set(k, (g.of.get(k) || 0) + pts);
    for (const k of other.head) g.head.add(k);
  }
  all.push(g);
}
/** @type {Record<string, string>} */ const out = {};
const ids = Object.keys(worth);
for (const key of [...topics.keys()].sort()) {
  const of = /** @type {Map<number, number>} */ (topics.get(key));
  if (!of.size) continue;
  const ranked = (/** @type {Map<number, number>} */ m) => [...m].sort((x, y) => y[1] - x[1] || worthOf(y[0]) - worthOf(x[0])).map(([i]) => i);
  const said = (/** @type {number[]} */ l) => l.slice(0, MOST).map((i) => { const p = at[i]; return ids.indexOf(p.book).toString(36) + '.' + p.ch + '.' + p.v; }).join(' ');
  const best = ranked(of);
  out[key] = said(best);
  // (each name of them has its own first, then those of the rest; one of the same word that few voted on goes with the others)
  const apart = senses.get(key) || [];
  for (const g of apart.length > 1 ? apart : []) {
    if (g.mean > THIN && apart.some((o) => o !== g && [...o.words].some((w) => g.words.has(w)))) continue;
    const list = said([...ranked(g.of), ...best.filter((i) => !g.of.has(i))]);
    for (const name of g.names) { const k = ownKey(name); if (!ONE.has(name) && list !== out[key] && (k === '=' + name || !lists.has(k.slice(1)))) out[k] = list; }
  }
}

const { E } = await engine();
/* The letters' subjects. A name belongs to the first subject that has it, and a letter that lost the words its passage opens on stops the
   build. Another name than its own for a `topic`, one the letters say themselves, is searched by its word ("halloween" is in the letters on
   the holidays); the subjects of one's own life keep theirs ("alone" is in 176 texts, "for I alone am God"). */
/** @type {Map<string, string>} */ const textOf = new Map();
/** @type {string[]} */ const verseTexts = [];
for (const d of await docs('nkjv')) if (d.kind === 'verse') verseTexts.push(d.text); else if (d.corpus === 'volumes') textOf.set(d.kind === 'bible-study' ? 'bible-studies/' + d.studyChapterId : d.volumeId + '/' + d.letterId, d.text);
const { parseReference } = await import(pathToFileURL(path.join(ASSETS, 'src/search/ref-parser.js')).href);
const { expandContractions } = await import(pathToFileURL(path.join(ASSETS, 'src/search/tokenize.js')).href);
const verseOf = (/** @type {string} */ ref) => {
  const r = parseReference(ref, {}), book = r && (r.bookId === 'matthew-plain' ? 'matthew' : r.bookId);
  if (!r || !r.verseStart || !worth[book] || !(r.verseStart <= (worth[book][r.chapter - 1] || '').length)) throw new Error('letter-topics: no verse ' + ref);
  return ids.indexOf(book).toString(36) + '.' + r.chapter + '.' + r.verseStart;
};
const flat = (/** @type {string} */ s) => ' ' + s.toLowerCase().replace(/['‘’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const bodies = [...textOf.values()].map(flat);
const letterSays = (/** @type {string} */ name) => bodies.some((b) => b.includes(flat(name)));
const bible = verseTexts.map(flat);
const verseSays = (/** @type {string} */ name) => bible.some((b) => b.includes(flat(name)));
/** @type {Set<string>} */ const taken = new Set();
/** @type {Set<string>} */ const said = new Set();
const SAME = [['father', 'dad'], ['mother', 'mom'], ['children', 'kids'], ['child', 'kid']];
/** @type {string[]} */ const own = [];
/** @type {any[]} */ const rowsOf = JSON.parse(fs.readFileSync(path.join(HERE, 'letter-topics/subjects.json'), 'utf8'));
const keyOf = (/** @type {string} */ f) => subjectKey(expandContractions(f));
const named = new Map(rowsOf.map((s) => [keyOf(s.name), s.name]));
/** What one says of himself, and the same by any word for father, mother and child. @param {string} x */
const alike = (x) => [x, ...SAME.flatMap(([a, b]) => [[a, b], [b, a]]).filter(([a]) => x.split(' ').includes(a)).map(([a, b]) => x.split(' ').map((w) => (w === a ? b : w)).join(' '))];
const sayKey = (/** @type {string} */ x) => (ofSelf(x) ? '' : '-') + keyOf(x);   // ('-': it names nobody, and is looked up whole)
const sentences = new Set(rowsOf.flatMap((s) => (s.says || []).flatMap(alike).map(sayKey)));
/** Does a text have the words, whoever they are said of ("jesus died for our sins": Christ died for our sins)? @param {string} x */
const anyone = (x) => flat(x).replace(/ (?:our|your|his|her|their)(?= )/g, ' my').replace(/ (?:us|you|him|them)(?= )/g, ' me').replace(/ (?:our|your|him|her|them)sel(?:f|ves)(?= )/g, ' myself').replace(/ (?:christ|messiah|yahushua|lord|god)(?= )/g, ' jesus');
const ofAnyone = bodies.concat(bible).map(anyone);
const lineOf = (/** @type {string} */ x) => ofAnyone.some((b) => b.includes(anyone(x)));
const subjects = rowsOf.map((s) => {
  const verses = (s.verses || []).map(verseOf).join(' ');
  // (`names`: words the letters say too, and the texts that say them are not the letters for it: "jesus")
  const typed = (s.names || []).concat(s.forms.filter((/** @type {string} */ f, /** @type {number} */ i) => !ofSelf(f) && (!s.topic || !i || !letterSays(f))));
  // a name no reader voted on has the subject's own verses ("numbness"), and is a word all the same
  for (const f of typed) { const k = topicKey(f); const coined = /^[a-z]{3,}$/.test(f) && !E.knows(f); if (verses && k && (coined || (k.includes(' ') && !verseSays(f))) && k.split(' ').length <= NAME_WORDS && !out[k]) out[k] = verses; if (coined) own.push(f); }
  // verses of ours for a name, whatever was voted: whoever types it may be the one who hurts ("rape" opened with the law by which he marries her)
  for (const [of, refs] of Object.entries(s.ours || {})) for (const f of of.split(', ')) out[ownKey(f)] = refs.map(verseOf).join(' ');
  const names = typed.map(keyOf).filter((/** @type {string} */ k) => k && (named.get(k) || s.name) === s.name && !taken.has(k) && taken.add(k));
  // what one says of himself who looks for it; and its names with "my" or "me" in them, where no text has the words ("broke up with my girlfriend")
  const says = (s.says || []).flatMap(alike).concat(s.forms.filter(ofSelf).flatMap(alike).filter((/** @type {string} */ x) => !sentences.has(sayKey(x)) && !lineOf(x)))
    .map(sayKey).filter((/** @type {string} */ k) => k && !said.has(k) && said.add(k));
  if (!names.length) throw new Error('letter-topics "' + s.name + '" has no name of its own');
  for (const t of s.texts) {
    const text = textOf.get(t.unit) || '', i = text.indexOf(t.words);
    if (i < 0) throw new Error('letter-topics "' + s.name + '": ' + t.unit + ' does not hold "' + t.words + '"');
    if (/[\p{L}\p{N}]$/u.test(text.slice(0, i)) && /^[\p{L}\p{N}]/u.test(t.words)) throw new Error('letter-topics "' + s.name + '": ' + t.unit + ' opens inside a word: "' + t.words + '"');
  }
  // (a question of a subject without verses of its own has those its name was voted)
  return [s.name, s.names ? 2 : s.topic ? 1 : 0, names.join(','), says.join(','), verses || (says.length ? (out[topicKey(s.name)] || '').split(' ').slice(0, 8).join(' ') : ''), ...s.texts.map((/** @type {any} */ t) => t.unit + '|' + t.words)];
});
const words = [...lists.keys()].filter((n) => /^[a-z]{3,}$/.test(n) && topics.has(topicKey(n)) && !E.knows(n)).concat(own).filter((n, i, all) => all.indexOf(n) === i).sort();

const body = JSON.stringify({
  about: 'GENERATED by tools/build-search-worth.mjs: do not edit. Which verses matter most, and which are read for a topic (src/search/worth.js).',
  attribution: 'Topical Bible votes and cross references © OpenBible.info (CC-BY)', worth, topics: out, subjects, words: ' ' + words.join(' ') + ' ',
}) + '\n';
if (process.argv.includes('--check')) {
  if ((fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '') !== body) { console.error('[search-worth] search-worth.json is stale: run node tools/build-search-worth.mjs'); process.exit(1); }
  console.log('[search-worth] current');
} else {
  fs.writeFileSync(OUT, body);
  console.log(`[search-worth] ${table.total} verses, ${Object.keys(out).length} topics of ${rows} votes, ${subjects.length} subjects of the letters, ${words.length} words no text holds, ${body.length} bytes`);
  const { subjects: taught } = JSON.parse(fs.readFileSync(path.join(ASSETS, 'semantic/manifest.json'), 'utf8'));
  const deaf = subjects.map(([name]) => name).filter((name) => !taught.names.includes(name));
  if (deaf.length) console.log(`[search-worth] not heard in a sentence of his own until python tools/build-semantic.py --subjects: ${deaf.join(', ')}`);
}
