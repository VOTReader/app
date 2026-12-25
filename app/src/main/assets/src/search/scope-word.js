/* ═══════════════════════════════════════════════════════════════════════
   search/scope-word.js — a book or collection named beside the words (search200 sweep)
   ═══════════════════════════════════════════════════════════════════════
   A reader types where a thing is with what it says: "malachi tithes", "faith in hebrews", "answers only god can
   give hell", "does suicide get saved volume 2". The book's or the collection's name was searched as a word the text
   must hold, so only texts saying "Malachi" or "Answers Only God Can Give" scored on it, never the verses in that book
   or the topics in that collection: Nehemiah 10:38 led "malachi tithes", the Answers front page led its topics. The
   edge reading (ref-edge.js) reads a reference with a chapter only.

   scopeWord reads a book's name (as the Bible titles it) or a collection's full name at the query's start or end, and
   the rest of the words. The engine (engine.js search) searches the rest kept to that book or collection beside the
   query as typed, and the kept search's best leads only when it holds as many of the rest's words as the plain
   lead and the plain lead is not already in the book: a soft scope, the plain reading its fallback. A book name that is
   an English word in this corpus's prose (the mark of the beast, a revelation, acts, numbers) needs more than a tie.
   ═══════════════════════════════════════════════════════════════════════ */

import { searchData } from './search-data.js';
import { CARDINALS } from './number-words.js';

/** The ordinals typed before a numbered book. */
const ORDINALS = /** @type {Record<string, string>} */ ({ first: '1', '1st': '1', second: '2', '2nd': '2', ii: '2', third: '3', '3rd': '3', iii: '3' });
/** Book names typed in another form than the Bible's title. */
const BOOK_FORMS = /** @type {Record<string, string>} */ ({ psalm: 'psalms', revelations: 'revelation', 'song of songs': 'songofsolomon', 'acts of the apostles': 'acts' });
/* Book names that are English words in the texts' prose ("the mark of the beast", "a revelation of", "acts of
   faith", "the numbers", "judges", "job"), and a man's in one without its number ("peter walks on water"): beside
   other words the book leads only on more of them held. */
const WORDISH_BOOKS = new Set(['mark', 'acts', 'numbers', 'judges', 'job', 'revelation', 'lamentations', 'kings', 'samuel', 'peter', 'timothy']);
/** A collection's full name, as typed (words lower case, apostrophes off), and the volumes it names. */
const COLLECTIONS = (() => {
  /** @type {Array<[string, string[]]>} */ const list = [];
  for (let n = 1; n <= 7; n++) for (const head of ['volume', 'vol']) { list.push([head + ' ' + n, ['v' + n]]); list.push([head + ' ' + CARDINALS[n], ['v' + n]]); }
  for (const [n, id] of [['1', 'wtlb1'], ['one', 'wtlb1'], ['2', 'wtlb2'], ['two', 'wtlb2']]) {
    list.push(['words to live by part ' + n, [id]]); list.push(['words to live by ' + n, [id]]);
  }
  list.push(['words to live by', ['wtlb1', 'wtlb2']]);
  list.push(['answers only god can give', ['answers']]);
  for (const p of ['letters from timothy', 'letters of timothy']) list.push([p, ['timothy']]);
  for (const p of ['letters to the lords little flock', 'lords little flock', 'little flock']) list.push([p, ['flock']]);
  for (const p of ['a testament against the world', 'the lords rebuke', 'lords rebuke']) list.push([p, ['rebuke']]);
  list.push(['wtlb', ['wtlb1', 'wtlb2']]);
  return list.map(([p, ids]) => ({ w: p.split(' '), ids })).sort((a, b) => b.w.length - a.w.length);
})();
/** The most words typed beside a name that is a word too. */
const WORDISH_BESIDE = 3;
/** The small words joining a name to the rest ("faith in hebrews", "answers only god can give about christmas"). */
const JOINS = new Set(['in', 'from', 'of', 'about', 'on', 'regarding', 'concerning', 'according', 'to', 'the', 'book', 'says', 'say']);

/** A typed token as a word: lower case, apostrophes and edge punctuation off. @param {string} t */
const wordOf = (t) => t.toLowerCase().replace(/['‘’]/g, '').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');

/** @type {WeakMap<object, Map<string, string[]>>} each book table's names, by their words */
const NAMES = new WeakMap();
/** The book names a reader types, each its book ids: the Bible's titles, their ordinals spelled out or left off (both
 *  books: "corinthians body is a temple"), BOOK_FORMS. */
function bookNames() {
  const D = searchData();
  const display = D.BOOK_DISPLAY || {};
  let names = NAMES.get(display);
  if (!names) {
    names = new Map();
    /** @type {Map<string, string[]>} */ const bare = new Map();
    for (const [id, title] of Object.entries(display)) {
      const w = String(title).toLowerCase().split(/\s+/).map(wordOf).join(' ');
      names.set(w, [id]);
      const m = /^([123]) (.+)$/.exec(w);
      if (!m) continue;
      for (const [o, n] of Object.entries(ORDINALS)) if (n === m[1]) names.set(o + ' ' + m[2], [id]);
      bare.set(m[2], (bare.get(m[2]) || []).concat(id));
    }
    for (const [w, ids] of bare) if (!names.has(w)) names.set(w, ids);   // ("john" is the gospel)
    for (const [form, id] of Object.entries(BOOK_FORMS)) if (Object.prototype.hasOwnProperty.call(display, id)) names.set(form, [id]);
    NAMES.set(display, names);
  }
  return names;
}

/**
 * A collection's full name typed alone ("the" before it allowed): its volume ids and the name's words; null when the
 * query is anything else (search200 wave 3, U02.5: the engine opens the collection's front page first).
 * @param {string} query
 * @returns {{ volumes: string[], name: string }|null}
 */
export function collectionNamed(query) {
  if (/["“”+]|(?:^|\s)-\S/.test(String(query || ''))) return null;
  const words = String(query || '').trim().split(/\s+/).map(wordOf).filter(Boolean);
  if (words[0] === 'the' && words.length > 1) words.shift();
  const w = words.join(' ');
  for (const c of COLLECTIONS) if (c.w.join(' ') === w) return { volumes: c.ids, name: w };
  return null;
}

/**
 * A book's name or a collection's full name at the query's start or end, beside other words; null when none.
 * `rest` is the query's other words as typed (the joining small words off), `books` the book ids or `volumes` the
 * collection's volume ids, `name` the name's words, `wordish` a book named by an English word.
 * @param {string} query
 * @returns {{ books?: string[], volumes?: string[], rest: string, name: string, wordish: boolean }|null}
 */
export function scopeWord(query) {
  const raw = String(query || '').trim().split(/\s+/).filter(Boolean);
  if (raw.length < 2 || /["“”+]|(?:^|\s)-\S/.test(query)) return null;
  const words = raw.map(wordOf);
  const names = bookNames();
  /** @param {number} a @param {number} b the name's tokens [a, b) @returns {any} */
  const nameAt = (a, b) => {
    const w = words.slice(a, b).join(' ');
    for (const c of COLLECTIONS) if (c.w.join(' ') === w) return { volumes: c.ids, name: w, wordish: w === 'little flock' };   // (the letters say it too)
    const books = names.get(w);
    return books ? { books, name: w, wordish: WORDISH_BOOKS.has(w) } : null;
  };
  const rest = (/** @type {string[]} */ toks) => {
    let a = 0; let b = toks.length;
    while (a < b && JOINS.has(wordOf(toks[a]))) a++;
    while (b > a && JOINS.has(wordOf(toks[b - 1]))) b--;
    return toks.slice(a, b).join(' ');
  };
  if (words[0] === 'the' && raw.length > 2) { raw.shift(); words.shift(); }
  // a name that is a word too is the place beside a few words only, and never before "of": "acts of the flesh", "little flock my ways are ..."
  const meant = (/** @type {any} */ at, /** @type {string} */ r) => !at.wordish || r.split(' ').length <= WORDISH_BESIDE;
  const longest = Math.min(raw.length - 1, 6);
  for (let k = longest; k >= 1; k--) {
    const at = nameAt(0, k);
    // a number after a book is a reference's (the edge reading's call), not words beside it
    if (at && !(at.books && /^\d/.test(words[k] || '')) && !(at.wordish && words[k] === 'of')) { const r = rest(raw.slice(k)); if (r && meant(at, r)) return { ...at, rest: r }; }
  }
  for (let k = longest; k >= 1; k--) {
    const at = nameAt(raw.length - k, raw.length);
    if (at && !(at.books && /^\d/.test(words[raw.length - k - 1] || ''))) { const r = rest(raw.slice(0, raw.length - k)); if (r && meant(at, r)) return { ...at, rest: r }; }
  }
  return null;
}
