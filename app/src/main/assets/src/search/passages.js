/* ═══════════════════════════════════════════════════════════════════════
   search/passages.js — a Bible story found whole (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   A reader looks for a story by who is in it and what happens ("abraham and isaac", "moses asks to see god's glory"),
   and its words lie verses apart. The index holds verses, so the verse holding two of the words by chance led: of the
   open story searches (tools/search-bench/real) 24 of 48 came first by name or gist.

   A passage is a section of the Bible as the app divides it (BOOKS: a heading and its verses). It is read from the
   main index's own word lists, so nothing more is indexed: each typed word counts the verses' uses of it (its forms
   and synonyms for less) and the heading's, as BM25 over sections; the meaning model's best verses, when the search
   asked it, lift theirs. Neighbouring sections scoring alike are one story ("noah ark" is Genesis 6:9 to 8:19).

   `place`: how many verses come before it on the page (page-order.js). None when the story is what was asked for: it
   names someone or somewhere (a word the Bible only writes with a capital) beside what happened, and no verse says the
   typed words together. Three when a verse does; else one.
   ═══════════════════════════════════════════════════════════════════════ */

import { kjvEncode } from './tokenize.js';
import { passageKey } from './ref-parser.js';

const K1 = 1.2;
const B = 0.6;
/** What a typed word in the heading adds, beside the verses' uses of it. */
const HEAD = 2.5;
const FORM = 0.7;
const SYNONYM = 0.5;
/** The model's lift, and the cosine it starts from. */
const MEANT = 0.8;
const MEANT_FLOOR = 0.6;
/** A neighbouring section scoring this share of the best is the same story; five sections at most. */
const JOIN = 0.7;
const JOIN_MAX = 5;
/** The least share of the typed words a passage holds to be shown. */
const HELD = 0.6;
/** A name alone ("zacchaeus") is its story when no more sections than this say it. */
const ONE_NAME = 12;
/** Named on nearly every page: no sign of a story. */
const HIS_NAMES = new Set(['god', 'gods', 'lord', 'lords', 'jesus', 'christ', 'messiah', 'yahushua', 'hamashiach', 'yahuwah', 'yahweh', 'holy', 'spirit', 'father', 'son', 'almighty', 'i']);

/** @typedef {{ bookId: string, title: string, ch: number, v: number, ve: number, heading: string, ids: number[], len: number }} Section */
/** @typedef {{ list: Section[], of: Int32Array, heads: Map<string, number[]>, named: () => Map<string, Section[]>, avg: number }} Table */

/**
 * The Bible's sections over one index: which section each verse is in, and the words of each heading.
 * @param {any} ms the MiniSearch index @param {Record<string, any>} books BOOKS
 * @returns {Table}
 */
export function passageTable(ms, books) {
  /** @type {Section[]} */ const list = [];
  /** @type {Record<string, number[][]>} each book's chapters, each verse's section in them */ const at = {};
  /** @type {Map<string, number[]>} */ const heads = new Map();
  for (const id of Object.keys(books)) {
    const book = books[id];
    if (!book || !Array.isArray(book.chapters)) continue;
    const bookId = book.id || id;
    const chapters = at[bookId] || (at[bookId] = []);
    for (const ch of book.chapters) {
      for (const sec of (ch && ch.sections) || []) {
        const vs = sec && Array.isArray(sec.verses) ? sec.verses : [];
        if (!vs.length || !sec.heading) continue;
        const verses = chapters[ch.num] || (chapters[ch.num] = []);
        for (const v of vs) verses[v.n] = list.length;
        for (const w of new Set(kjvEncode(sec.heading))) { const h = heads.get(w); if (h) h.push(list.length); else heads.set(w, [list.length]); }
        list.push({ bookId, title: book.title || id, ch: ch.num, v: vs[0].n, ve: vs[vs.length - 1].n, heading: sec.heading, ids: [], len: 0 });
      }
    }
  }
  const text = ms._fieldIds.text;
  let top = 0;
  for (const short of ms._storedFields.keys()) if (short > top) top = short;
  const of = new Int32Array(top + 1).fill(-1);
  let all = 0;
  for (const [short, f] of ms._storedFields) {
    if (f.kind !== 'verse' || f.corpus !== 'scriptures') continue;
    const s = ((at[f.bookId] || [])[f.chapterNum] || [])[f.verseNum];
    if (s === undefined) continue;
    of[short] = s;
    const len = (ms._fieldLength.get(short) || [])[text] || 0;
    list[s].ids.push(short);
    list[s].len += len;
    all += len;
  }
  /** @type {Map<string, Section[]>|null} */ let byName = null;
  /** The sections under a heading, by its name as a passage's is looked up (ref-parser.js passageKey), but one a text is titled with, or a part of a title ("It Is Time... Prepare to Meet Your God"). */
  const named = () => {
    if (byName) return byName;
    byName = new Map();
    for (const s of list) { const k = passageKey(s.heading); byName.set(k, (byName.get(k) || []).concat(s)); }
    for (const f of ms._storedFields.values()) if (f.kind !== 'verse' && f.title) for (const part of [f.title, ...f.title.split(/\.\.\.|\u2026| \u2014 |[:,] /)]) byName.delete(passageKey(part));
    return byName;
  };
  return { list, of, heads, named, avg: all / Math.max(1, list.length) };
}

/** Whether `word` (a token) is only ever written with a capital in these texts, and once past a sentence's start. */
function isName(/** @type {Set<string>} */ forms, /** @type {string[]} */ texts) {
  let inside = false;
  for (const text of texts) {
    const re = /[\p{L}'\u2019-]+/gu;
    let m;
    while ((m = re.exec(text))) {
      if (!kjvEncode(m[0]).some((t) => forms.has(t))) continue;
      if (!/^\p{Lu}/u.test(m[0])) return false;
      if (/[\p{L},;\u2019]\s+$/u.test(text.slice(0, m.index))) inside = true;
    }
  }
  return inside;
}

/**
 * The passage that best holds what was typed, or null when none holds enough of it.
 * @param {any} ms @param {Table} T
 * @param {Array<{ term: string, origin: number, literal?: boolean, form?: boolean, joined?: boolean }>} units  the search's (stage-units.js)
 * @param {{ isStop: (w: string) => boolean, meant?: Array<{ id: string, score: number }> | null, together?: boolean, story?: boolean, bookId?: string | null, subject?: boolean }} o
 *   `meant`: the model's texts, best first; `together`: a verse says the typed words together; `story`: a story was asked
 *   for by the word ("the story of noah"); `subject`: a subject was named, and its words apart in a story are no sign of it
 *   ("self harm": the golden calf), only a heading that says them all
 */
export function bestPassage(ms, T, units, o) {
  /** @type {Map<number, Map<string, number>>} each typed word that counts: what it is looked up as, and for how much */
  const words = new Map();
  const small = new Set(units.filter((u) => u.literal && o.isStop(u.term)).map((u) => u.origin));
  for (const u of units) {
    if (small.has(u.origin)) continue;
    const t = kjvEncode(u.term);
    if (t.length !== 1) continue;
    const as = words.get(u.origin) || new Map();
    words.set(u.origin, as);
    as.set(t[0], Math.max(as.get(t[0]) || 0, u.literal || u.joined ? 1 : u.form ? FORM : SYNONYM));
  }
  const n = T.list.length;
  if (!words.size || !n) return null;
  const text = ms._fieldIds.text;
  const score = new Float64Array(n);
  const held = new Uint8Array(n);
  let said = 0;
  for (const as of words.values()) {
    const uses = new Float64Array(n);
    const inHead = new Float64Array(n);
    for (const [term, weight] of as) {
      const data = ms._index.get(term);
      const docs = data && data.get(text);
      if (docs) for (const [short, freq] of docs) { const s = T.of[short]; if (s >= 0) uses[s] += weight * freq; }
      for (const s of T.heads.get(term) || []) inHead[s] = Math.max(inHead[s], weight * HEAD);
    }
    said = 0;
    for (let s = 0; s < n; s++) if (uses[s] || inHead[s]) said++;
    const idf = Math.log(1 + (n - said + 0.5) / (said + 0.5));
    for (let s = 0; s < n; s++) {
      if (!uses[s] && !inHead[s]) continue;
      held[s]++;
      score[s] += idf * ((uses[s] * (K1 + 1)) / (uses[s] + K1 * (1 - B + (B * T.list[s].len) / T.avg)) + inHead[s]);
    }
  }
  let most = 0;
  for (let s = 0; s < n; s++) { score[s] *= held[s] / words.size; if (score[s] > most) most = score[s]; }
  if (!most) return null;
  /** @type {Map<number, number[]>} */ const meant = new Map();
  for (const m of o.meant || []) {
    const s = T.of[ms._idToShortId.get(m.id)];
    if (s >= 0) meant.set(s, (meant.get(s) || []).concat(m.score));
  }
  for (const [s, near] of meant) score[s] += most * MEANT * Math.max(0, (Math.max(...near) + 0.02 * Math.min(4, near.length - 1) - MEANT_FLOOR) / 0.2);
  let best = -1;
  for (let s = 0; s < n; s++) if (score[s] > 0 && (!o.bookId || T.list[s].bookId === o.bookId) && (best < 0 || score[s] > score[best])) best = s;
  if (best < 0) return null;
  let a = best;
  let b = best;
  const joins = (/** @type {number} */ s, /** @type {number} */ next) => !!T.list[s] && T.list[s].bookId === T.list[best].bookId && score[s] >= score[best] * JOIN && b - a + 1 < JOIN_MAX && Math.abs(T.list[s].ch - T.list[next].ch) <= 1;
  while (joins(a - 1, a)) a--;
  while (joins(b + 1, b)) b++;
  const from = T.list[a];
  const secs = T.list.slice(a, b + 1);
  const fields = secs.flatMap((x) => x.ids).map((short) => ms._storedFields.get(short));
  const texts = fields.map((f) => String(f.text || ''));
  // held by the word or a form of it: a synonym lifts a passage, but is no sign it is the one meant
  const forms = [...words.values()].map((as) => new Set([...as].filter(([, weight]) => weight > SYNONYM).map(([w]) => w)));
  const holds = (/** @type {string} */ t) => { const toks = new Set(kjvEncode(t)); return forms.filter((f) => [...f].some((x) => toks.has(x))).length; };
  const inAll = holds(texts.join(' ') + ' ' + secs.map((x) => x.heading).join(' ')) / forms.length;
  const inOne = Math.max(0, ...texts.map(holds)) / forms.length;
  const inHeading = Math.max(...secs.map((x) => holds(x.heading))) / forms.length;
  const named = forms.some((f) => ![...f].some((w) => HIS_NAMES.has(w)) && isName(f, texts));
  const alone = forms.length === 1 && (!named || inHeading < 1 || said > ONE_NAME);
  if (!o.story && (alone || inAll < HELD || (o.subject && inHeading < 1) || !(inHeading >= 0.5 || named || inOne < inAll))) return null;
  const lead = o.story || (named && (forms.length === 1 || (!o.together && (inOne < inAll || inHeading >= 0.5))));
  return { place: lead ? 0 : o.together ? 3 : 1, doc: cardOf(from, fields), terms: forms.flatMap((f) => [...f]) };
}

/** A passage as a result: it quotes its opening, which is where it opens. @param {Section} s  the section it starts in @param {any[]} fields  its verses */
function cardOf(s, fields) {
  const from = fields[0], to = fields[fields.length - 1];
  let quote = '', quoted = 0;
  while (quoted < fields.length && quote.length <= 160) quote += (quote ? ' ' : '') + String(fields[quoted++].text || '');
  return {
    kind: 'passage', corpus: 'scriptures', volumeId: 'bible', bookId: s.bookId, chapterNum: from.chapterNum, verseNum: from.verseNum,
    chapterEnd: to.chapterNum, verseEnd: to.verseNum, quotedTo: fields[quoted - 1].verseNum, translation: from.translation || 'nkjv', testament: from.testament || '', title: '', letterId: '', heading: s.heading, text: quote,
    ref: s.title + ' ' + from.chapterNum + ':' + from.verseNum + '-' + (to.chapterNum !== from.chapterNum ? to.chapterNum + ':' : '') + to.verseNum,
  };
}

/** The passage a name alone is told in (search-words.json `people`), before every verse. @param {any} ms @param {Table} T @param {(book: string, ch: number, v: number) => boolean} within @param {string[]} terms */
export function toldIn(ms, T, within, terms) {
  const s = T.list.find((x) => Array.from({ length: x.ve - x.v + 1 }, (_, i) => x.v + i).some((v) => within(x.bookId, x.ch, v)));
  const fields = s ? T.list.filter((x) => x.bookId === s.bookId).flatMap((x) => x.ids).map((short) => ms._storedFields.get(short)).filter((f) => within(f.bookId, f.chapterNum, f.verseNum)) : [];
  return s && fields.length ? { place: 0, doc: cardOf(s, fields), terms } : null;
}
