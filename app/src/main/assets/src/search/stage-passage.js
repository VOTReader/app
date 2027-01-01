/* search/stage-passage.js — what stands under a passage opened by its name (2026-12-27).
   A stage of engine.js searchWords (one stage per module, the run's state in one context object).

   "rich young ruler" opens Matthew 19:16-30, and under its card stood the typed words' best verses anywhere: Ruth 3:10 says
   "young" and "rich". Under 159 of the 428 names a verse of another story came first. Now the story's own come first:
     - its verse that says the name word for word ("fishers of men", "more than conquerors", "the number of the beast");
     - where it is told again in another book (Mark 10:17, Luke 18:18): toldAgain;
     - its verse most read (worth.js), one that says the name before one that does not ("Well done, good and faithful servant");
     - the verses elsewhere that say the name ("Remember Lot's wife", Luke 17:32), and more of its own: these before those when
       the name is a common word ("the talents"), after them when few say it ("rahab");
     - what a topic or the meaning vouches for.
   A verse that holds only some of the words comes last; under the card, where five are shown, it is left to "All". The letters
   keep their places: those named so first, those that say the name, those that hold all its words with most of it in the title, then
   the rest. One leads the page when it did, and is of the first three ("sinful woman forgiven" began with the letter on homosexuality).
   A single verse's name is a line of it, and its list is the words' as before.

   A person or a place typed by name alone ("solomon", search-words.json `people`) has the same under the passage that tells of him,
   which stands first among the verses (passages.js toldIn): the letters that lead still do.

   READS ctx.parsed, ctx.story, ctx.out, ctx.idOf, ctx.rankedIds, ctx.docLookup, ctx.matchedTerms, ctx.typedTokens, ctx.STOP, ctx.allowed,
   ctx.fresh, ctx.termMask, ctx.told (the name's words the texts say, a bit each), ctx.limit, ctx.short (few are shown, under the card).
   WRITES ctx.out (in place), ctx.leftOut (texts were left to "All"). */

import { lemma } from './passage.js';
import { FIRST, LEAST, sideOf } from './page-order.js';
import { nearPhrase, NEAR_PHRASE_MIN } from './ranking.js';
import { resolveBookToken, TELLING } from './ref-parser.js';
import { searchData } from './search-data.js';
import { kjvEncode } from './tokenize.js';
import { worthOf } from './worth.js';
import { HEADING_PASSAGES } from '../data/heading-passages.js';

const bookOf = (/** @type {string} */ id) => String(id).replace('-plain', '');
/** Whether a verse stands in the passage a name opens. @param {any} p @param {string} book @param {number} ch @param {number} v */
export const inPassage = (p, book, ch, v) => bookOf(book) === bookOf(p.bookId) && ch * 1000 + v >= p.chapter * 1000 + (p.verseStart || 0) && ch * 1000 + v <= (p.chapterEnd || p.chapter) * 1000 + (p.verseEnd || 999);
/** A heading many books open with: no story's. */
const NO_STORY = 'Introduction';
/** Two of these under one heading say alike, they do not tell one story ("The Way of the Righteous and the Wicked": Psalm 1, Proverbs 4). */
const POETRY = new Set(['job', 'psalms', 'proverbs', 'ecclesiastes', 'songofsolomon']);
/** How far down the ranking a text is read for the name. */
const REACH = 60;
/** The passage's own verses that stand with the first, at most. */
const OWN = 3;
/** Said by more verses elsewhere than this, a name is a common word. */
const FEW = 12;

/** @typedef {{ bookId: string, ch: number, v: number, ve: number, heading: string }} Section */
/** How many verses two stretches of one chapter share. */
const shared = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d) => Math.max(0, Math.min(b, d) - Math.max(a, c) + 1);
/** The passages the NKJV names over a section (data/heading-passages.js). @param {Section} s */
function namedOver(s) {
  const rows = HEADING_PASSAGES[s.bookId] || HEADING_PASSAGES[bookOf(s.bookId) + '-plain'] || {};
  return (rows[s.ch + ':' + s.v] || '').split('; ').map((ref) => /^(.+) (\d+):(\d+)(?:-(\d+))?$/.exec(ref)).flatMap((m) => (m ? [{ book: resolveBookToken(m[1]), ch: +m[2], v: +m[3], ve: +(m[4] || m[3]) }] : []));
}

/**
 * Where else a passage is told, by the verse each account begins with: first those the NKJV names over its section, when they name it
 * back and mean at least half of it (over the good Samaritan stands the greatest commandment, for its first four verses), then the
 * sections of other books under the same heading. Of a passage with more sections than one, the one whose heading says most of its
 * name; of one that is a part of a section ("Jesus sweats blood") only the latter.
 * @param {Section[]} list the Bible's sections (passages.js)
 * @param {{ bookId: string, chapter: number, chapterEnd?: number|null, verseStart?: number|null, verseEnd?: number|null }} p
 * @param {string[]} [name] its name's words that say something, as lemmas @returns {string[]} "mark:10:17"
 */
export function toldAgain(list, p, name = []) {
  const book = bookOf(p.bookId), v = p.verseStart || 1, half = (/** @type {number} */ n, /** @type {Section} */ s) => 2 * n > s.ve - s.v;
  const first = list.find((s) => bookOf(s.bookId) === book && s.ch === p.chapter && s.v <= v && v <= s.ve);
  if (!first || first.heading === NO_STORY) return [];
  const over = (/** @type {Section} */ s) => (bookOf(s.bookId) !== book || s.ch < p.chapter || s.ch > (p.chapterEnd || p.chapter) ? 0
    : shared(s.v, s.ve, s.ch === p.chapter ? v : 1, s.ch === (p.chapterEnd || p.chapter) ? p.verseEnd || 999 : 999));
  const says = (/** @type {Section} */ s) => { const w = new Set(kjvEncode(s.heading).map(lemma)); return name.filter((x) => w.has(x)).length; };
  const own = list.filter((s) => half(over(s), s)).sort((a, b) => says(b) - says(a) || +(b === first) - +(a === first))[0];
  /** @type {Map<Section, string>} */ const at = new Map();
  for (const r of own ? namedOver(own) : []) {
    if (r.book === book) continue;
    const on = (/** @type {Section} */ s) => shared(s.v, s.ve, r.v, r.ve);
    const s = list.filter((x) => bookOf(x.bookId) === r.book && x.ch === r.ch && on(x)).sort((a, b) => on(b) - on(a))[0];
    if (s && !at.has(s) && namedOver(s).some((b) => b.book === book && b.ch === own.ch && half(shared(own.v, own.ve, b.v, b.ve), own))) at.set(s, r.book + ':' + s.ch + ':' + (s.heading === own.heading ? s.v : Math.max(s.v, r.v)));
  }
  for (const s of list) {
    if (![first, own].some((x) => x && x.heading === s.heading) || bookOf(s.bookId) === book || (POETRY.has(book) && POETRY.has(bookOf(s.bookId)))) continue;
    if (!at.has(s)) at.set(s, bookOf(s.bookId) + ':' + s.ch + ':' + s.v);
  }
  return [...at.values()];
}

/**
 * Whether a text says a name: its words in any order and form, with room for as many others ("Mary and her sister Martha").
 * @param {string[]} toks @param {string[]} name the name's words that say something, as lemmas
 */
export function saysName(toks, name) {
  /** @type {Map<string, number>} where each was last met */ const last = new Map();
  for (let i = 0; i < toks.length; i++) {
    const w = lemma(toks[i]);
    if (!name.includes(w)) continue;
    last.set(w, i);
    if (last.size === name.length && i - Math.min(...last.values()) <= name.length * 2) return true;
  }
  return false;
}

/** The story's texts first. @param {any} ctx */
export function passageStage(ctx) {
  const { parsed, story, out, idOf, rankedIds, docLookup, matchedTerms, typedTokens, STOP, allowed, fresh, limit, short, termMask, told: all } = ctx;
  const { docTokens, passagesNow, reshapeDoc, verseIds, index, docFreq } = ctx.eng;
  const p = story || parsed;
  if ((!story && p.kind !== 'named-passage') || (p.verseStart && !p.verseEnd)) return;
  const name = [...new Set(typedTokens.filter((/** @type {string} */ w) => !STOP.has(w) && !TELLING.test(w)).map(lemma))];
  if (!name.length) return;
  const book = bookOf(p.bookId), from = p.chapter * 1000 + (p.verseStart || 0);
  const verse = (/** @type {any} */ d) => d.chapterNum * 1000 + d.verseNum;
  const inside = (/** @type {any} */ d) => d.kind === 'verse' && inPassage(p, d.bookId, d.chapterNum, d.verseNum);
  // (Matthew is in the index twice, the Study Bible's beside the reader's: one stands for both)
  const keyOf = (/** @type {any} */ d, /** @type {string} */ id) => (d.kind === 'verse' ? bookOf(d.bookId) + verse(d) : id);
  /** @type {Map<string, any>} */ const shown = new Map(out.map((/** @type {any} */ e) => [keyOf(e.doc, idOf.get(e)), e]));
  /** The text's entry: the one found, else a new one when the search may show it. @param {string|undefined} id */
  const take = (id) => {
    const d = id && (docLookup[id] || { ...index().getStoredFields(id), id });
    if (!id || !d) return null;
    const key = keyOf(d, id);
    if (!shown.has(key)) {
      if (!allowed(d) || !fresh(d)) return null;
      const e = { score: 0, doc: reshapeDoc(d), terms: matchedTerms[id] || [] };
      idOf.set(e, id);
      shown.set(key, e);
    }
    return shown.get(key);
  };
  const found = new Set(out), secs = (passagesNow() || { list: [] }).list, ids = verseIds();
  const told = toldAgain(secs, p, name).map((key) => take(ids.get(key))).filter(Boolean);
  // its verses, the most read first, but the one the card quotes
  // (one that says it, in a row or all its words but one, stands before the other accounts: "Peter cuts off the ear", John 18:10)
  /** @type {Array<{ id: string, worth: number, line: boolean, tells: boolean }>} */ const best = [];
  for (const s of secs) {
    if (bookOf(s.bookId) !== book || s.ch < p.chapter || s.ch > (p.chapterEnd || p.chapter)) continue;
    for (let v = s.v; v <= s.ve; v++) {
      const at = s.ch * 1000 + v, id = ids.get(book + ':' + s.ch + ':' + v);
      if (!inPassage(p, book, s.ch, v) || !id || (short && p.verseStart && at === from)) continue;
      const said = docTokens(id, index().getStoredFields(id)), toks = new Set(said.map(lemma)), line = nearPhrase(said, typedTokens, STOP) >= 1;
      const has = name.filter((w) => toks.has(w)).length, worth = worthOf(book, s.ch, v) + has;
      if (worth) best.push({ id, worth, line, tells: line || (has > 1 && has >= name.length - 1) });
    }
  }
  const read = best.sort((a, b) => +b.line - +a.line || b.worth - a.worth).slice(0, OWN + 1).map((x) => ({ e: take(x.id), tells: x.tells })).filter((x) => x.e);
  const own = [...new Set(read.map((x) => x.e))].slice(0, OWN), line = read[0]?.tells ? 1 : 0;
  const others = out.filter((/** @type {any} */ e) => inside(e.doc) && !own.includes(e) && !(short && p.verseStart && verse(e.doc) === from));
  // (a title that holds most of the name by how rare its words are, numbers aside: "Section Ten: The Ascension of YahuShua" for "ascension of Jesus")
  const words = typedTokens.filter((/** @type {string} */ w) => name.includes(lemma(w)));
  const weight = (/** @type {string[]} */ l) => l.reduce((n, w) => n + (/^\d{1,3}\D*$/.test(w) ? 0 : Math.log(1 + index().documentCount / Math.max(1, docFreq(w), docFreq(lemma(w))))), 0);
  const most = (/** @type {string[]} */ title) => { const t = new Set(title.map(lemma)); return 2 * weight(words.filter((/** @type {string} */ w) => t.has(lemma(w)))) > weight(words); };
  const names = (((searchData().NAMED_PASSAGE_INDEX || {})[String(p.label).toLowerCase()] || {}).keys || []).map((/** @type {string} */ k) => kjvEncode(k));
  /** @type {any[]} */ const titled = [], says = [], about = [], loose = [], vouched = [], whole = [], rest = [];
  for (const e of new Set([...out, ...rankedIds.slice(0, REACH).map(take)])) {
    if (!e || told.includes(e) || inside(e.doc)) continue;
    const toks = docTokens(idOf.get(e), e.doc), title = e.doc.kind === 'verse' ? [] : kjvEncode(e.doc.title || ''), every = e.doc.kind !== 'verse' && (termMask[idOf.get(e)] & all) === all;
    if (saysName(title, name)) titled.push(e);
    else if (saysName(toks, name)) (name.length < 2 || nearPhrase(toks, typedTokens, STOP) >= NEAR_PHRASE_MIN ? says : loose).push(e);
    // (the letter that led also by another of the story's names: "virgin birth", and the study has "born of a virgin")
    else if (every) (most(title) || (e === out[0] && names.some((/** @type {string[]} */ n) => nearPhrase(toks, n, STOP) >= 1)) ? about : whole).push(e);
    else if (found.has(e)) (e.terms.length ? rest : vouched).push(e);
  }
  const on = (/** @type {any[]} */ l, /** @type {string} */ side) => l.filter((e) => sideOf(e.doc) === side);
  const said = on(says, 'scriptures'), few = said.length <= FEW;
  const bible = [...own.slice(0, line), ...told, ...own.slice(line, 1), ...(few ? said : []), ...own.slice(1), ...(few ? [] : said), ...on(loose, 'scriptures'), ...others, ...on(vouched, 'scriptures')];
  const aboutIt = [...titled, ...on(says, 'volumes'), ...about], texts = [...aboutIt, ...on(loose, 'volumes'), ...on(vouched, 'volumes'), ...whole, ...on(rest, 'volumes')];
  if (!bible.length && !texts.length) return;
  // the first screen's (page-order.js), a letter that is about it still leading when one did, then all the others
  const verses = bible.slice(0, FIRST - Math.min(LEAST, texts.length)), lead = out.length && sideOf(out[0].doc) === 'volumes' && (aboutIt.length > about.length || about.includes(out[0])) ? 1 : 0;
  const first = [...texts.slice(0, lead), ...verses, ...texts.slice(lead, FIRST - verses.length)];
  ctx.leftOut = short;
  out.splice(0, out.length, ...new Set(short ? first : [...first, ...bible, ...texts, ...rest]));
  if (out.length > limit) out.length = limit;
}
