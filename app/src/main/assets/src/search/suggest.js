/* ═══════════════════════════════════════════════════════════════════════
   search/suggest.js — the thing itself, offered while its name is typed (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   Most searches look for something read before, and three or four letters of it say which. The box offers the thing: a
   letter, an entry, a topic or a study by its title, a verse by its words, a story by its heading, a passage or a book
   by its name, a place in the app, or the word being typed. A tap opens it; a word is searched.

   The names are read once from the index's own stored fields, when the box first asks for them (engine.js whenNamed);
   until then the passages, the books and the places answer. What the reader has opened or marked (seen.js) comes first
   among its like. tools/search-bench/suggest.mjs counts the letters it takes.
   ═══════════════════════════════════════════════════════════════════════ */
import { searchData } from './search-data.js';
import { worthOf, topicVerses } from './worth.js';
import { atOnce } from './shares.js';
import { isOwn } from './word-forms.js';
import { chapterName } from '../utils/chapter-name.js';
import { chapterHeading } from '../utils/chapter-heading.js';

/** Rows offered, and the most of a kind among them. */
const ROWS = 5;
/** @type {Record<string, number>} */
const MOST = { word: 1, verse: 1, title: 3, heading: 2, passage: 2, book: 2, place: 2 };
/** What a kind is worth beside a title that matches as well. */
/** @type {Record<string, number>} */
const KIND = { word: 0.35, verse: 0, title: 0, heading: -0.15, passage: 0.15, book: 0.1, place: 0.25 };
/** A verse known at least this well (worth.js) is offered by its words. */
const KNOWN = 1.2;
/** A letter's title is asked for by what follows these: "God Speaks About The Sabbath" is "sab". */
const FRAME = /^(?: (?:thus|says?|declares|the|lord|god|speaks?|about|against|regarding|concerning|on|of|a|an|to|who|those|and|q|part|one|two|1|2)(?= ))+(?= .)/;

/** A name as it is compared: lower case, no accents or apostrophes, one space round each word. @param {string} s */
const plain = (s) => ' ' + String(s || '').normalize('NFKD').replace(/[\u0300-\u036f'\u2018\u2019]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';

/** The names a passage or a place goes by, as they are compared: made once. @type {WeakMap<object, string[]>} */
const MADE = new WeakMap();
const plains = (/** @type {object} */ of, /** @type {string[]} */ names) => { let v = MADE.get(of); if (!v) MADE.set(of, v = names.map(plain)); return v; };

/** @typedef {{ kind: string, label: string, doc: any, t: string, u: string, worth?: number }} Name */
/** @typedef {{ kind: string, label: string, hint: string, at?: string, doc?: any, query?: string, go?: string, page?: string }} Suggestion */

/** The names in an index: each titled text once (a reprint gives way to its original), each heading, each known verse
 *  (`all`: what they say, one after another, each line's verse by its place in `verses`: one look finds those that say it).
 *  @typedef {{ titles: Name[], headings: Name[], verses: Name[], all: string }} Names */
/** @param {any} ms @returns {Names} */
export const suggestNames = (ms) => atOnce(nameSteps(ms));
/** The same in steps (shares.js). @param {any} ms @returns {Generator<void, Names>} */
export function* nameSteps(ms) {
  /** @type {Map<string, Name>} */ const titles = new Map();
  /** @type {Map<string, Name>} */ const headings = new Map();
  /** @type {Name[]} */ const verses = [];
  for (const d of ms._storedFields.values()) {
    yield;
    if (d.kind === 'verse') {
      if (d.corpus !== 'scriptures') continue;
      const h = d.heading ? d.bookId + d.chapterNum + d.heading : '';
      if (h && !headings.has(h)) headings.set(h, { kind: 'heading', label: d.heading, doc: d, t: plain(d.heading), u: plain(chapterHeading(d.bookId, d.chapterNum, d.heading)) });
      const worth = worthOf(d.bookId, d.chapterNum, d.verseNum);
      // (u: its clauses, so a line typed from where one starts is known for it: "A Psalm of David. The LORD is my shepherd")
      if (worth >= KNOWN) verses.push({ kind: 'verse', label: d.text, doc: d, t: plain(d.text), u: d.text.split(/[.;:,!?]+/).map(plain).join('|'), worth });
    } else if (d.title) {
      const cut = d.kind === 'bible-study' ? d.title.indexOf(' \u2014 ') + 1 : 0;
      const label = cut ? d.title.slice(cut + 2) : d.title;
      const t = plain(label);
      const had = titles.get(t);
      if (!had || had.doc.kind === 'holy-day') titles.set(t, { kind: 'title', label, doc: d, t, u: t.replace(FRAME, '') });
    }
  }
  return { titles: [...titles.values()], headings: [...headings.values()], verses, all: verses.map((n) => n.t).join('\n') };
}

/** A place in the Bible, to offer it once. @param {string} b @param {number} c @param {number} [v] */
const placeOf = (b, c, v) => b.replace('-plain', '') + ' ' + c + ':' + (v || 1);

/** Where a name holds what is typed, or -1. `whole`: its last word where that is one by itself, and then no other is meant by it: "Easter"
 *  is not in "The Eastern Tribes", "parable" is in "Parables". @param {string} t @param {string} q @param {string} whole */
function holds(t, q, whole) {
  let at = t.indexOf(q);
  while (at >= 0 && whole && !isOwn(whole, t.slice(at + q.length - whole.length).split(' ', 1)[0])) at = t.indexOf(q, at + 1);
  return at;
}

/** How well a name answers what is typed: 0 not at all, 1 it starts so. @param {{ t: string, u: string }} n @param {string} q @param {string[]} words @param {string} whole */
function answers(n, q, words, whole) {
  const at = holds(n.t, q, whole);
  const full = 0.25 * Math.min(1, q.length / n.t.length);
  if (at === 0 || (n.u && n.u.startsWith(q) && !holds(n.u, q, whole))) return 0.75 + full;
  if (at > 0) return 0.55 + full;
  return words.length > 1 && words.every((w, i) => holds(n.t, ' ' + w, i === words.length - 1 ? whole : '') >= 0) ? 0.4 + full : 0;
}

/** A passage's name as it is written: "Sermon on the Mount", and a line of one verse "The Lord will fight for you". @param {string} key @param {any} np */
const named = (key, np) => key.replace(np.verseStart && !np.verseEnd && key.split(' ').length > 3 ? /^[a-z]|\b(?:i|god|lord|jesus|christ)\b/g : /(?:^| (?!(?:of|the|and|at|in|to|on|a|his) ))[a-z]/g,
  (c) => (c[0] === ' ' ? c.toUpperCase() : c[0].toUpperCase() + c.slice(1))).replace(/'/g, '\u2019');

/** The clause of a verse that holds the typed words. @param {string} text @param {string[]} words */
function clause(text, words) {
  const m = new RegExp('(?:^|[^\\p{L}\\p{N}])(' + words.map((w) => [...w].join('[\'\u2019]?')).join('[^\\p{L}\\p{N}]+') + ')', 'iu').exec(text);
  const at = m ? m.index + m[0].length - m[1].length : 0;
  const after = (/** @type {string[]} */ marks) => Math.max(...marks.map((s) => { const i = text.lastIndexOf(s, at - 1); return i < 0 || !at ? 0 : i + s.length; }));
  const whole = after(['. ', '; ', ': ', '! ', '? ', '\u201c', '\u2018', '"']);
  const comma0 = Math.max(whole, after([', ']));
  const from = comma0 - whole <= 12 ? whole : comma0;   // ("I, the LORD, search the heart" keeps its I)
  const rest = text.slice(from);
  const end = /[.;:!?]/.exec(rest.slice(20));
  let to = end ? end.index + 20 : rest.length;
  let cut = '';
  if (to > 64) { const c = rest.slice(0, 64); const comma = c.lastIndexOf(','); to = comma > 24 ? comma : c.lastIndexOf(' '); if (comma <= 24) cut = '\u2026'; }
  const line = rest.slice(0, to).replace(/[\u201d",\s]+$/, '') + cut;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The word being typed: the commonest that starts so, a title's words before the others, or one readers use that the
 *  texts do not say. '' for a word already whole. @param {any} ms @param {string} w @returns {string} */
function wordOf(ms, w) {
  const D = searchData();
  const small = D.STOP_WORDS || D.STOP_WORDS_TRIMMED;
  /** @type {Array<[string, number]>} */ const said = [];
  if (D.WORD_NUMS && D.WORD_NUMS[w]) return w;   // (the index holds a number as its digits)
  if (ms) for (const [term, fields] of ms._index.atPrefix(w)) {
    if (term !== w && small.has(term)) continue;
    let n = 0;
    for (const [field, uses] of fields) n += uses.size * (field === ms._fieldIds.title ? 20 : 1);
    said.push([term, n]);
  }
  const most = (/** @type {[string, number]} */ a, /** @type {[string, number]} */ b) => b[1] - a[1];
  // ...and of the first of them, one readers ask about ("forgive", not "forgotten")
  const [best, n] = said.sort(most).slice(0, 6).map(([t, uses]) => /** @type {[string, number]} */ ([t, topicVerses(t).length ? uses * 3 : uses])).sort(most)[0] || ['', 0];
  if (n < 40) for (const e in D.EVERYDAY || {}) if (e.startsWith(w) && !e.includes(' ')) return e;
  return best;
}

/** (a story and the heading it starts at are one: "David Kills Goliath", 1 Samuel 17 and 17:41) @param {Suggestion} s */
const chapterOf = (s) => (s.at ? s.at.split(':')[0] : s);

/**
 * What the box offers for the letters typed so far, best first.
 * @param {string} query
 * @param {{ ms?: any, names?: Names|null, side?: ''|'scriptures'|'volumes', places?: Array<{ label: string, names: string, go: string, page?: string }>, seen?: (doc: any) => number, where?: (doc: any) => string }} o
 *   side: the one side whose texts are offered ('' for both); places: the app's own screens, each with the other names it goes by; seen: how well the reader knows a text (seen.js)
 * @returns {Suggestion[]}
 */
export function suggest(query, { ms = null, names = null, side = '', places = [], seen = () => 0, where = (d) => d.ref } = {}) {
  const D = searchData();
  const typed = plain(query).slice(0, -1);
  const words = typed.trim().split(' ');
  if (typed.length < 3) return [];
  /** @type {Array<Suggestion & { score: number }>} */ const found = [];
  const put = (/** @type {number} */ score, /** @type {Suggestion} */ s) => { if (score > 0) found.push({ ...s, score: score + (KIND[s.kind] || 0) }); };

  const last = words[words.length - 1];
  const whole = last.length > 4 && wordOf(ms, last) === last ? last : '';   // the commonest that starts so
  const word = words.length === 1 && words[0].length > 2 ? wordOf(ms, words[0]) : '';
  if (word && word !== words[0]) put(0.8, { kind: 'word', label: word.charAt(0).toUpperCase() + word.slice(1), hint: 'Search the word', query: word });
  /** @type {Map<string, number>} */ const topic = new Map(word ? topicVerses(word).map((k, i) => [k.replace(':', ' '), i]) : []);

  const small = (D.STOP_WORDS || D.STOP_WORDS_TRIMMED).has(typed.trim());   // ("the" is no beginning of "theme")
  for (const p of places) {
    const n = plains(p, [p.label, ...p.names.split(',')]).slice(0, small ? 1 : undefined).map((t) => (t.startsWith(typed) ? 0.75 + 0.25 * Math.min(1, typed.length / t.length) : 0));
    put(Math.max(...n), { kind: 'place', label: p.label, hint: 'Open', go: p.go, page: p.page });
  }
  const bible = side !== 'volumes';
  if (bible) for (const np of D.NAMED_PASSAGES) {
    const keys = plains(np, np.keys);
    let i = -1;
    let best = 0;
    keys.forEach((t, k) => { const a = answers({ t, u: '' }, typed, words, whole); if (a > best && !/ \d+ $/.test(t)) { best = a; i = k; } });   // ("psalm 23" is a reference)
    if (best) {
      const key = np.keys.find((/** @type {string} */ k, /** @type {number} */ j) => keys[j] === keys[i] && k.includes("'")) || np.keys[i];   // "noahs ark" is Noah's Ark
      const at = np.chapter + (np.verseStart ? ':' + np.verseStart + (np.verseEnd ? '-' + np.verseEnd : '') : np.chapterEnd ? '-' + np.chapterEnd : '');
      put(best, { kind: 'passage', at: placeOf(np.bookId, np.chapter, np.verseStart), label: named(key, np), hint: chapterName(D.BOOK_DISPLAY[np.bookId] || np.bookId, at), query: key });
    }
  }
  const books = new Set();
  if (bible) for (const k of Object.keys(D.BOOK_ABBREVS)) {
    const id = D.BOOK_ABBREVS[k];
    // ("corinth" is both books of that name)
    if (k.length < 2 || books.has(id) || !((' ' + k).startsWith(typed) || k.slice(1).startsWith(typed))) continue;
    books.add(id);
    const label = D.BOOK_DISPLAY[id] || id;
    put(plain(label).startsWith(typed) ? 0.75 + 0.25 * Math.min(1, typed.length / (label.length + 2)) : 0.6, { kind: 'book', label, hint: 'Book', query: label });
  }
  if (names) {
    const his = typed.replace(/ (?:jesus|yeshua|yahshua)(?= |$)/, ' yahushua');   // His name as the letters write it
    if (side !== 'scriptures') for (const n of names.titles) { const a = answers(n, typed, words, whole) || (his !== typed && answers(n, his, his.trim().split(' '), whole)); if (a) put(a + 0.2 * seen(n.doc), { kind: 'title', label: n.label, hint: where(n.doc), doc: n.doc }); }
    if (bible) for (const n of names.headings) { const a = answers(n, typed, words, whole); if (a) put(a, { kind: 'heading', at: placeOf(n.doc.bookId, n.doc.chapterNum, n.doc.verseNum), label: chapterHeading(n.doc.bookId, n.doc.chapterNum, n.label), hint: where(n.doc), doc: n.doc }); }
    const said = words.length > 1 && names.all.includes(typed + ' ');   // ("love me" is "If you love Me" before "To love mercy")
    if (bible) for (let i = 0, at = names.all.indexOf(typed), end = 0; at >= 0; at = names.all.indexOf(typed, end)) {
      while (end <= at) end += names.verses[i++].t.length + 1;
      const n = names.verses[i - 1];
      if (holds(n.t, typed, whole) < 0) continue;
      const known = 0.03 * Math.min(7, n.worth || 0) + 0.1 * Math.min(1, typed.length / 24) + 0.1 * seen(n.doc) - (said && !n.t.includes(typed + ' ') ? 0.06 : 0);
      const place = placeOf(n.doc.bookId, n.doc.chapterNum, n.doc.verseNum);
      const read = n.t.includes(' ' + word) ? topic.get(place) : undefined;
      const starts = n.t.startsWith(typed) || n.u.includes('|' + typed);
      // one word names no verse unless a line starts with it, or it is the first that says it of those read for that topic
      if (read !== undefined || starts || words.length > 1) put(read !== undefined ? 1.1 - 0.01 * read : (starts ? 0.75 : 0.65) + known, { kind: 'verse', at: place, label: n.label, hint: where(n.doc), doc: n.doc });
    }
  }
  found.sort((a, b) => b.score - a.score || a.label.length - b.label.length);
  /** @type {Suggestion[]} */ const out = [];
  /** @type {Record<string, number>} */ const had = {};
  // ...first no more than its share of a kind, then what room is left to any ("parable of the")
  for (const full of [false, true]) for (const { score: _, ...s } of found) {
    if (out.length >= ROWS) break;
    const most = s.kind === 'verse' && words.length > 1 ? 3 : MOST[s.kind];
    if ((!full && (had[s.kind] || 0) >= most) || (full && s.kind === 'word') || out.some((x) => (x.label === s.label && (x.hint === s.hint || chapterOf(x) === chapterOf(s))) || (s.at && x.at === s.at))) continue;
    had[s.kind] = (had[s.kind] || 0) + 1;
    out.push(s.kind === 'verse' ? { ...s, label: clause(s.label, words) } : s);
  }
  return out;
}
