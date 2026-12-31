/* ═══════════════════════════════════════════════════════════════════════
   search/snippet.js — result snippet + highlight-span generation
   ═══════════════════════════════════════════════════════════════════════
   Pure text helpers consumed by the result cards. Both are archaic-aware: a
   "you" query centers/highlights "thee"/"thou"/"ye" in the displayed verse.
   Ported verbatim from the FlexSearch engine.
   ═══════════════════════════════════════════════════════════════════════ */

import { expandArchaicTerms, ARCHAIC_NORMALIZE } from './tokenize.js';
import { wordForms, isShort, isOwn } from './word-forms.js';
import { searchData } from './search-data.js';
import { damerau } from './ref-parser.js';
import { foldAccents } from '../utils/fold-accents.js';

/* A short word (two letters or fewer) or a stop word matches only itself, as the
   engine now searches it (search audit 2026-09-27): "ye" marked "Yet", "me" marked
   "men", "the" marked "these" and "them", and each counted as a place. */
/** @param {string} t  lowercase */
function wholeOnly(t) {
  const stop = searchData().STOP_WORDS_TRIMMED;
  return t.length <= 2 || !!(stop && stop.has(t));
}

/* THE MARKS' RULE (search200 B7): a word of the FULLER stop list marks only itself
   too. The engine searches "who", "not", "how" for their meaning (the trimmed list
   above is the words it does not search), and they marked every word they start:
   "who" marked "whom" and "whole", "not" marked "nothing". A form the engine did
   match comes in the card's own terms (entry.terms) and is marked as itself. The
   engine's landing (matchExcerpt) keeps wholeOnly: the screen's marks must not
   move the search. */
/** @param {string} t  lowercase */
function wholeOnlyMark(t) {
  if (wholeOnly(t)) return true;
  const full = searchData().STOP_WORDS;
  return !!(full && full.has(t));
}

/** A small word a run of typed words may hold between two of them ("faith is the substance"). */
/** @param {string} w */
function isGlue(w) {
  const d = searchData();
  const t = w.toLowerCase();
  return !!((d.STOP_WORDS && d.STOP_WORDS.has(t)) || (d.STOP_WORDS_TRIMMED && d.STOP_WORDS_TRIMMED.has(t)));
}

/* AN ANSWERS DATELINE IS NOT CONTENT (search200 B7). A topic gathers words given on
   many dates, each headed "7/5/10 From The Lord, Our God and Savior The Word of The
   Lord Spoken to Timothy For All Those Who Have Ears to Hear": the Lord in every
   topic, so a card for "lord" quoted a dateline. A header is a date, "from" within
   40 characters of it ("1/18/06 An Exhortation from Timothy"), and, before the next
   date and within 320 characters, "Ears to Hear" (or, in the few that stop there,
   "Spoken to Timothy"); a short line before the FIRST one is the topic's title ("The
   Name of The Lord"), which the card's headline already shows. */
const DATE_AT = /(?<![\p{N}/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\p{N}/])/gu;
const DATE_IN = /(?<![\p{N}/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\p{N}/])/u;
const FROM_NEAR = /(?:^|[^\p{L}])from\s/u;
const HEAD_REACH = 320;
const HEAD_ENDS = ['ears to hear', 'spoken to timothy'];
const TITLE_REACH = 100;
/** The last text asked about: one card asks four times (its hits, its window, its places). */
let headMemo = { text: '', ranges: /** @type {Array<{ start: number, date: number, end: number }>} */ ([]) };
/**
 * `date`: where the dateline itself begins (the first header's `start` takes in the topic's title before it).
 * @param {string} text
 * @returns {Array<{ start: number, date: number, end: number }>}
 */
function headerRanges(text) {
  if (!text || text.indexOf('/') < 0) return [];
  if (headMemo.text === text) return headMemo.ranges;
  const lower = text.toLowerCase();
  const out = [];
  if (HEAD_ENDS.some((k) => lower.indexOf(k) >= 0)) {
    DATE_AT.lastIndex = 0;
    let m;
    while ((m = DATE_AT.exec(text)) !== null) {
      const after = m.index + m[0].length;
      if (!FROM_NEAR.test(lower.slice(after, after + 40))) continue;
      // the header is this date's: it stops at the next date
      const reach = lower.slice(after, m.index + HEAD_REACH);
      const nextDate = DATE_IN.exec(reach);
      const within = nextDate ? reach.slice(0, nextDate.index) : reach;
      let end = -1;
      for (const k of HEAD_ENDS) { const i = within.indexOf(k); if (i >= 0) { end = after + i + k.length; break; } }
      if (end < 0) continue;
      out.push({ start: out.length || m.index > TITLE_REACH ? m.index : 0, date: m.index, end });
      DATE_AT.lastIndex = end;
    }
  }
  headMemo = { text, ranges: out };
  return out;
}

/** Where the words start when `at` falls in a dateline (or the text opens on one): past it. */
/** @param {string} text @param {number} at */
function pastHeader(text, at) {
  for (const h of headerRanges(text)) {
    if (at >= h.start && at < h.end) {
      let i = h.end;
      while (i < text.length && !WORD_CHAR.test(text[i])) i++;
      return i < text.length ? i : at;
    }
  }
  return at;
}

/* Whole words only (2026-09-22). The engine tokenises on word boundaries, so a term
   found INSIDE another word ("one" in "everyone", "love" in "Beloved") is never what
   it matched on. A hit starts where a word starts and is marked to the word's end
   ("loves", "lovest" whole); a snippet opens and closes between words. */
const WORD_CHAR = /[\p{L}\p{N}]/u;
/** @param {string} text @param {number} i */
function startsWord(text, i) { return i === 0 || !WORD_CHAR.test(text[i - 1]); }
/** The word that starts at `i`. @param {string} text @param {number} i */
function wordAt(text, i) { let j = i; while (j < text.length && WORD_CHAR.test(text[j])) j++; return text.slice(i, j); }
/** @param {string} text @param {number} i */
function insideWord(text, i) { return i > 0 && i < text.length && WORD_CHAR.test(text[i - 1]) && WORD_CHAR.test(text[i]); }

/**
 * Which typed word each term stands for. The list a card highlights is the
 * query's own words FIRST, then what search added for them: synonyms (charity
 * for love), the engine's matched forms (flooding, and weep for a typed wept),
 * archaic twins (thee for you). Counted as separate words they skewed every
 * rule that counts words: a lone "charity" won the snippet as the rarer word,
 * and a place holding love and charity outranked every place holding love
 * (review of 22419b59, 2026-09-26). Two terms are one WORD FAMILY when one
 * extends the other, they are archaic twins, the synonym table pairs them, or
 * one is a word form of the other (word-forms.js); the family is named by its
 * first-listed member, the word the reader typed. A term is PRIMARY when it is
 * that word or extends it ("flooding" for flood): the typed word itself, which
 * wins a tie over its synonyms and back-forms.
 * @param {string[]} terms  in the caller's order, the typed words first
 * @returns {Map<string, { fam: string, primary: boolean }>}
 */
function familiesOf(terms) {
  const SYN = /** @type {Record<string, string[]>} */ (searchData().SYNONYM_MAP || {});
  if (SYN !== cacheSyn) { FAMILY_CACHE.clear(); cacheSyn = SYN; }
  const key = terms.join('\u0001');
  const hit = FAMILY_CACHE.get(key);
  if (hit) return hit;
  /** @type {string[]} */
  const list = [];
  for (const t of terms) {
    const w = String(t || '').toLowerCase().trim();
    if (w && list.indexOf(w) < 0) list.push(w);
  }
  const parent = list.map((_, i) => i);
  const root = (/** @type {number} */ i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const forms = list.map((w) => (/^[a-z]+$/.test(w) ? new Set(wordForms(w)) : new Set()));
  const norm = (/** @type {string} */ w) => ARCHAIC_NORMALIZE[w] || w;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (b.startsWith(a) || a.startsWith(b) || norm(a) === norm(b)
        || (SYN[a] && SYN[a].indexOf(b) >= 0) || (SYN[b] && SYN[b].indexOf(a) >= 0)
        || forms[i].has(b) || forms[j].has(a)) {
        const ra = root(i);
        const rb = root(j);
        // the earlier-listed root names the family: the word the reader typed
        if (ra !== rb) { if (ra < rb) parent[rb] = ra; else parent[ra] = rb; }
      }
    }
  }
  /** @type {Map<string, { fam: string, primary: boolean }>} */
  const out = new Map();
  for (let i = 0; i < list.length; i++) {
    const rep = list[root(i)];
    const w = list[i];
    const primary = w.startsWith(rep) || norm(w) === norm(rep);
    // the archaic twins a scan expands to belong where their word does
    for (const v of expandArchaicTerms([w])) {
      const lv = v.toLowerCase();
      if (!out.has(lv)) out.set(lv, { fam: rep, primary });
    }
  }
  if (FAMILY_CACHE.size > 64) FAMILY_CACHE.clear();
  FAMILY_CACHE.set(key, out);
  return out;
}
/** Families by term list, for the synonym table they were made with. */
/** @type {Map<string, Map<string, { fam: string, primary: boolean }>>} */
const FAMILY_CACHE = new Map();
/** @type {any} */ let cacheSyn = null;

/**
 * EVERY whole-word occurrence of every matchable term (archaic-aware), in text
 * order, one per position, capped for long bodies. `term` is the hit's word
 * family (familiesOf), which is what a window's "distinct words" count, and
 * `primary` says the hit is the typed word itself (or extends it). Two terms
 * matching at one position ("flood", "flooding" at "flooding") are one hit, the
 * longer.
 *
 * The cap is PER TERM (400 each): shorter terms are scanned first, and one cap for
 * all of them let a common word ("lord", 400 times in a long Answers topic) use it
 * up before the word that told the unit apart ("shepherd") was scanned at all.
 * @param {string} text
 * @param {string[]} terms
 * @returns {Array<{ idx: number, len: number, term: string, primary: boolean, form?: boolean }>}
 */
function occurrences(text, terms, marks = false, cap = 400) {
  if (!text || !terms || !terms.length) return [];
  const whole = marks ? wholeOnlyMark : wholeOnly;
  const fams = familiesOf(terms);
  const expanded = [...fams.keys()]
    .filter((t) => t.length >= 2)
    .sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  // accents off, offsets kept: the index folds them, so a typed "jesus" found RVR's "Jesús" and marked nothing (heart-2)
  const lower = foldAccents(text.toLowerCase());
  const at = new Map();
  /** @type {string[]} the terms the text holds nowhere as written */ const unmet = [];
  for (let i = 0; i < expanded.length; i++) {
    const t = expanded[i];
    const f = /** @type {{ fam: string, primary: boolean }} */ (fams.get(t));
    const ft = foldAccents(t);
    let idx = lower.indexOf(ft);
    let n = 0;
    // a longer word a short one only starts ("many" for man) is a place where the text holds none of its own (isOwn)
    const only = []; const short = isShort(ft) && !whole(t);
    while (idx >= 0 && n < cap) {
      // longer terms come later, so the last write at a position is the longest
      if (startsWord(lower, idx) && !(whole(t) && WORD_CHAR.test(lower[idx + t.length] || ''))) {
        const hit = { idx, len: t.length, term: f.fam, primary: f.primary };
        if (short && !isOwn(ft, wordAt(lower, idx))) { if (only.length < cap) only.push(hit); } else { at.set(idx, hit); n++; }
      }
      idx = lower.indexOf(ft, idx + t.length);
    }
    if (!n) for (const hit of only) { at.set(hit.idx, hit); n++; }
    if (!n) unmet.push(t);
  }
  const joined = unmet.length && (APOSTROPHE.test(lower) || DIGIT_GROUPED.test(lower) || HYPHENED.test(lower)) ? joinedNames(lower) : null;
  if (joined) {
    for (const t of unmet) {
      const f = /** @type {{ fam: string, primary: boolean }} */ (fams.get(t));
      const ft = foldAccents(t);
      let v = joined.view.indexOf(ft);
      let n = 0;
      while (v >= 0 && n < cap) {
        const idx = joined.at(v);
        const len = joined.at(v + t.length - 1) + 1 - idx;
        const o = at.get(idx);
        if (startsWord(lower, idx) && !(whole(t) && WORD_CHAR.test(joined.view[v + t.length] || '')) && (!o || o.len < len)) { at.set(idx, { idx, len, term: f.fam, primary: f.primary }); n++; }
        v = joined.view.indexOf(ft, v + t.length);
      }
    }
  }
  return [...at.values()].sort((a, b) => a.idx - b.idx);
}

/* A NAME WRITTEN WITH AN INNER APOSTROPHE IS ONE WORD HERE TOO (the settle, the red team's rt1-shapes). The tokenizer
   joins "Tz’va’ot" and "Sha’ul" across their apostrophes (tokenize.js INNER_APOSTROPHE), so a typed "tzvaot" found its
   letter; the landing and the marks read the text as written and met no "tzvaot" in it, and the letter opened at its
   top. A term the text holds nowhere as written is looked for with those apostrophes out, as the tokenizer reads them:
   a clitic after one (a possessive's "s", "t", "ll", "re", "ve", "d", "m") stays apart. */
const APOSTROPHE = /['’‘ʼ]/;
/* A NUMBER WRITTEN WITH ITS THOUSANDS COMMAS IS ONE WORD HERE TOO (search W2, the ladder's UX walk, 2026-12-02). The index
   reads "144,000" as 144000, so "144000" and "144,000" found their texts, and the card marked nothing and the landing met
   no "144000": the comma between a digit and three more is taken out of the view the marks read, as the apostrophes are. */
const DIGIT_GROUP = /\d(,)(?=\d{3}(?!\d))/g;
/** Whether text holds a number written with thousands commas. */
const DIGIT_GROUPED = /\d,\d{3}(?!\d)/;
/** A number's thousands commas out ("144,000": 144000). @param {string} s */
const ungroup = (s) => s.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
/* ...AND A WORD WRITTEN WITH A HYPHEN (2026-12-31): a typed "bethlehem" is the King James's "Beth-lehem" (search-config.js). */
const HYPHENED = /\p{L}-\p{L}/u;
const INNER_HYPHEN = /(?<=\p{L})-(?=\p{L})/gu;
const INNER_APOSTROPHE = /(?<=[a-z])['’‘ʼ]([a-z]+)(?![a-z0-9])/g;
const CLITICS = new Set(['s', 't', 'll', 're', 've', 'd', 'm']);
/**
 * `lower` with each inner apostrophe the tokenizer joins a name across taken out (`view`), and each hyphen, and where a place in the
 * view sits in `lower` (`at`); null when it has none.
 * @param {string} lower
 * @returns {{ view: string, at: (v: number) => number } | null}
 */
function joinedNames(lower) {
  /** @type {number[]} */ const cut = [];
  INNER_APOSTROPHE.lastIndex = 0;
  for (let m = INNER_APOSTROPHE.exec(lower); m; m = INNER_APOSTROPHE.exec(lower)) if (!CLITICS.has(m[1])) cut.push(m.index);
  // ...and a number's thousands commas, as the tokenizer joins them: "144,000" is the word 144000 (search W2, 2026-12-02)
  DIGIT_GROUP.lastIndex = 0;
  for (let m = DIGIT_GROUP.exec(lower); m; m = DIGIT_GROUP.exec(lower)) cut.push(m.index + 1);
  for (const m of lower.matchAll(INNER_HYPHEN)) cut.push(/** @type {number} */ (m.index));
  if (!cut.length) return null;
  cut.sort((a, b) => a - b);
  let view = '';
  let from = 0;
  for (const c of cut) { view += lower.slice(from, c); from = c + 1; }
  view += lower.slice(from);
  // past each apostrophe taken out before it (the k-th stood at view place cut[k] - k)
  const at = (/** @type {number} */ v) => { let k = 0; while (k < cut.length && cut[k] - k <= v) k++; return v + k; };
  return { view, at };
}

/**
 * The hits a result CARD shows (search200 B7): the marks' rule for stop words, and no
 * hit inside an Answers dateline unless only a dateline holds the words.
 * @param {string} text
 * @param {string[]} terms
 */
function cardOccurrences(text, terms) {
  return outside(occurrences(text, terms, true), headerRanges(text), 'start');
}
/**
 * The hits outside every header, read from its `from` (`start`: the topic's title too; `date`: the dateline alone), or all
 * of them where only a header holds the words.
 * @template {{ idx: number }} O
 * @param {O[]} occ @param {Array<{ start: number, date: number, end: number }>} heads @param {'start'|'date'} from @returns {O[]}
 */
function outside(occ, heads, from) {
  if (!occ.length || !heads.length) return occ;
  const body = occ.filter((o) => !heads.some((h) => o.idx >= h[from] && o.idx < h.end));
  return body.length ? body : occ;
}

/** How often each word family occurs: the rarer a query word is in THIS text, the
 *  more a passage holding it tells the unit apart. */
function familyCounts(occ) {
  const n = Object.create(null);
  for (let i = 0; i < occ.length; i++) n[occ[i].term] = (n[occ[i].term] || 0) + 1;
  return n;
}

/**
 * The ~maxLen-wide window covering the MOST DISTINCT query terms — the passage
 * where the query words actually cluster (the remembered phrase), not the
 * first stray hit of one common word. Among windows holding as many, the one
 * whose words are RAREST in this text wins (each distinct word weighs 1 / its
 * count): "the lord is my shepherd" in a topic that says Lord 24 times and
 * shepherd once shows the shepherd, not the first Lord. Then a window holding
 * the typed word itself over one holding only its synonyms or back-forms, then
 * the earliest.
 * Archaic-aware (a "you" query finds "thee"/"thou"/"ye"). Null when no term
 * occurs in the text.
 * @param {string} text
 * @param {string[]} terms
 * @param {number} maxLen
 * @returns {{ start: number, span: number, count: number } | null}  count: the distinct
 *   query words (word families) the window holds
 */
export function bestMatch(text, terms, maxLen) {
  return bestIn(occurrences(text, terms), maxLen);
}

/**
 * Every window: the hits from each one to maxLen past its start, scored. `count` is the
 * words held by a hit that is no `form` (matchExcerpt's engine-matched forms); `forms`
 * the words held counting those too, which only breaks a tie (equal to count without them).
 * @param {Array<{ idx: number, len: number, term: string, primary: boolean, form?: boolean }>} occ
 * @param {number} maxLen
 * @param {Record<string, number>} freq
 */
function windows(occ, maxLen, freq) {
  const out = [];
  for (let s = 0; s < occ.length; s++) {
    const winStart = occ[s].idx;
    const seen = Object.create(null);
    const own = Object.create(null);
    let count = 0;
    let forms = 0;
    let weight = 0;
    let primary = false;
    let spanEnd = winStart + occ[s].len;
    for (let e = s; e < occ.length && (occ[e].idx + occ[e].len) <= winStart + maxLen; e++) {
      if (!seen[occ[e].term]) { seen[occ[e].term] = true; forms++; weight += 1 / freq[occ[e].term]; }
      if (!occ[e].form && !own[occ[e].term]) { own[occ[e].term] = true; count++; }
      if (occ[e].primary) primary = true;
      spanEnd = occ[e].idx + occ[e].len;
    }
    out.push({ s, start: winStart, span: spanEnd - winStart, count, forms, weight, primary });
  }
  return out;
}

/** Better window first: more typed words, then more with their forms, rarer ones, the typed word itself, earlier. */
function better(a, b) {
  return (b.count - a.count) || (b.forms - a.forms) || (b.weight - a.weight) || ((b.primary ? 1 : 0) - (a.primary ? 1 : 0)) || (a.start - b.start);
}

/** bestMatch over an occurrence list already made. */
function bestIn(occ, maxLen) {
  if (!occ.length) return null;
  const wins = windows(occ, maxLen, familyCounts(occ));
  let best = wins[0];
  for (let i = 1; i < wins.length; i++) if (better(wins[i], best) < 0) best = wins[i];
  return { start: best.start, span: best.span, count: best.count };
}

/**
 * Extract a ~maxLen-char excerpt centered on the best-matching passage.
 * @param {string} text
 * @param {string[]} terms
 * @param {number} [maxLen=180]
 * @returns {string}
 */
export function snippet(text, terms, maxLen) {
  maxLen = maxLen || 180;
  if (!text) return '';
  const m = bestIn(cardOccurrences(text, terms), maxLen);
  if (!m) {
    if (pastHeader(text, 0) > 0) return snippetAt(text, 0, maxLen);
    if (text.length <= maxLen) return text;
    return text.slice(0, closeBetweenWords(text, 0, maxLen, 0)) + '…';
  }
  return clipAround(text, m, maxLen);
}

/**
 * The ~maxLen-char excerpt that OPENS at `start`: a card whose tap lands on a
 * named place (entry.placeStart, a passage start) quotes that place, not the
 * typed words' densest window further on (sweep W33). Closed between words,
 * with an ellipsis when it cuts the text short.
 * @param {string} text
 * @param {number} start
 * @param {number} [maxLen=180]
 * @returns {string}
 */
export function snippetAt(text, start, maxLen) {
  maxLen = maxLen || 180;
  if (!text) return '';
  start = pastHeader(text, Math.max(0, Math.min(start, text.length)));
  const end = closeBetweenWords(text, start, Math.min(text.length, start + maxLen), start);
  const clip = text.slice(start, end).trim();
  return end < text.length ? clip + '…' : clip;
}

/**
 * The ~maxLen-char excerpt centred on a matched span, opened and closed between
 * words, with an ellipsis on each cut side.
 * @param {string} text
 * @param {{ start: number, span: number }} m
 * @param {number} maxLen
 * @returns {string}
 */
function clipAround(text, m, maxLen) {
  // Center the matched span within maxLen.
  const pad = Math.max(0, Math.floor((maxLen - m.span) / 2));
  let start = Math.max(0, m.start - pad);
  let end = Math.min(text.length, start + maxLen);
  if (end - start < maxLen) start = Math.max(0, end - maxLen);
  // the last hit is a whole word too ("love" found in "loved" keeps the "d")
  let matchEnd = m.start + m.span;
  while (insideWord(text, matchEnd)) matchEnd++;
  // a card's window is the words, never an Answers dateline before or after them (search200 B7)
  for (const h of headerRanges(text)) {
    if (start < h.end && h.end <= m.start) {
      start = h.end;
      while (start < m.start && !WORD_CHAR.test(text[start])) start++;
      end = Math.max(end, Math.min(text.length, start + maxLen));
    }
    if (h.start >= matchEnd && h.start < end) end = h.start;
  }
  start = openBetweenWords(text, start, m.start);
  end = closeBetweenWords(text, start, Math.max(end, matchEnd), matchEnd);
  let clip = text.slice(start, end).trim();
  if (start > 0) clip = '…' + clip;
  if (end < text.length) clip = clip + '…';
  return clip;
}

/** Move a window's start forward to the first letter of a whole word (past a cut word's
 *  tail and the punctuation it leaves, "….. Understand"), never past `limit` (the match). */
function openBetweenWords(text, start, limit) {
  if (start === 0) return 0;
  let i = start;
  while (i < limit && !(WORD_CHAR.test(text[i]) && startsWord(text, i))) i++;
  return Math.min(i, limit);
}
/** Move a window's end back out of a half word, never before `floor` (the match's end). */
function closeBetweenWords(text, start, end, floor) {
  if (!insideWord(text, end)) return end;
  let i = end;
  while (i > Math.max(start, floor) && insideWord(text, i)) i--;
  // a single word longer than the window (no boundary to retreat to) keeps the hard cut
  return i > start && !insideWord(text, i) ? i : end;
}

/**
 * Where a hit LANDS: the text starting AT the first matched term of the best
 * window, `len` chars long, uncentred and unadorned. The reading screens match
 * its head against each block's text (LetterView / WtlbEntryView excerpt
 * anchor), so the block that holds the matched word holds this string's head.
 * '' when no term occurs — the letter then opens at the top, as before.
 * `hitTerms` (the engine's per-hit matched words) count only where one is another
 * FORM of a typed word: "keep" for a typed "keeping" (search sr11, 2026-10-15),
 * never a prefix find ("these" for "the"), which crowded the typed phrase out; and
 * a form only breaks a tie between windows holding as many typed words.
 * @param {string} text
 * @param {string[]} terms
 * @param {number} [len=48]
 * @param {string[]} [hitTerms]
 * @returns {string}
 */
export function matchExcerpt(text, terms, len, hitTerms) {
  len = len || 48;
  const m = excerptSpot(text, terms, len, hitTerms);
  return m ? text.slice(m.start, m.start + len) : '';
}

/** matchExcerpt's window. @returns {{ start: number, span: number, count: number } | null} */
function excerptSpot(/** @type {string} */ text, /** @type {string[]} */ terms, /** @type {number} */ len, /** @type {string[]|undefined} */ hitTerms) {
  const forms = formsAmong(terms, hitTerms);
  /* never on a dateline while the words stand elsewhere (12-23: "tried to stop speaking god's word" opened a topic at "God
     and Savior The Word of The Lord Spoken to Timothy"); a topic's title line, typed, is what was typed */
  const occ = outside(occurrences(text, terms.concat(forms)), headerRanges(text), 'date');
  if (forms.length) {
    const isForm = new Set(forms.map((f) => String(f).toLowerCase()));
    for (const o of occ) if (isForm.has(text.slice(o.idx, o.idx + o.len).toLowerCase())) o.form = true;
  }
  return bestIn(occ, len);
}

/**
 * WHERE A HIT FOUND BY ITS WORDS OPENS, AND WHAT ITS CARD QUOTES (2026-12-23). The card quoted the words' best 180
 * characters and the tap opened the letter at their best 48: two rules, and on 212 of 873 such cards two different
 * passages ("great nation" quoted "the sins of this people are very great" and opened at "great nation! For the wicked").
 * The reader looks for the passage the card showed. One place now, the tighter window: the card's quote is centred on it
 * (snippetAround) and the landing reads the text from it (use-search.js excerptAnchor). The typed words place it; the
 * engine's own for this hit do where the text holds none of them. Null when it holds neither.
 * @param {string} text
 * @param {string[]} terms       the typed words (and their synonyms), as the screen passes them
 * @param {string[]} [hitTerms]  the engine's matched words for this hit (entry.terms)
 * @returns {{ start: number, span: number } | null}
 */
export function landingSpot(text, terms, hitTerms) {
  const own = Array.isArray(terms) ? terms : [];
  const hit = Array.isArray(hitTerms) ? hitTerms.filter((t) => own.indexOf(t) < 0) : [];
  if (!text) return null;
  return (own.length ? excerptSpot(text, own, 48, hit) : null) || (hit.length ? excerptSpot(text, own.concat(hit), 48, undefined) : null);
}

/**
 * The ~maxLen-char excerpt centred on a landing (landingSpot), opened and closed between words.
 * @param {string} text @param {{ start: number, span: number }} spot @param {number} [maxLen=180]
 */
export function snippetAround(text, spot, maxLen) {
  if (!text || !spot) return '';
  // opened at a heading (a topic's title, which the card's headline says already, or one further down it), whose dateline
  // follows on the same line: the first words under it
  const head = headerRanges(text).find((h) => spot.start < h.date && h.date - spot.start <= TITLE_REACH && !/[.!?;\]]/.test(text.slice(spot.start, h.date)));
  return head ? snippetAt(text, head.date, maxLen) : clipAround(text, spot, maxLen || 180);
}

/** The words of `hitTerms` that are another form of a typed word and no extension of one. */
function formsAmong(/** @type {string[]} */ terms, /** @type {string[]|undefined} */ hitTerms) {
  if (!hitTerms || !hitTerms.length) return [];
  const typed = terms.map((t) => String(t || '').toLowerCase());
  return hitTerms.filter((h) => {
    const x = String(h || '').toLowerCase();
    return typed.indexOf(x) < 0 && typed.every((w) => !x.startsWith(w))
      && typed.some((w) => wordForms(w).indexOf(x) >= 0 || wordForms(x).indexOf(w) >= 0);
  });
}

/**
 * Gather occurrences into places, BEST CLUSTERS FIRST: every hit's window is
 * scored the way the snippet's is (typed words, rarity, the typed word itself,
 * position) and taken best-first, each place running from its hit to maxLen on
 * over the hits no better place has claimed. Cutting runs from the first hit
 * instead split a pair that straddled a cut ("lord" at 0 and 100, "shepherd" at
 * 130), so no place held both and a count taken from another window size left
 * none to show (review of 22419b59). Returned in reading order.
 * @param {Array<{ idx: number, len: number, term: string, primary: boolean }>} occ
 * @param {number} maxLen
 * @param {Record<string, number>} freq  family counts over the WHOLE text
 * @returns {Array<{ start: number, span: number, count: number, fams: Record<string, boolean>, hits: Array<{ idx: number, len: number }> }>}
 */
function cluster(occ, maxLen, freq) {
  const wins = windows(occ, maxLen, freq).sort(better);
  const taken = new Array(occ.length).fill(false);
  const places = [];
  for (const w of wins) {
    if (taken[w.s]) continue;
    const start = occ[w.s].idx;
    const fams = Object.create(null);
    let count = 0;
    let end = start + occ[w.s].len;
    const hits = [];
    for (let e = w.s; e < occ.length && !taken[e] && occ[e].idx + occ[e].len <= start + maxLen; e++) {
      taken[e] = true;
      if (!fams[occ[e].term]) { fams[occ[e].term] = true; count++; }
      end = Math.max(end, occ[e].idx + occ[e].len);
      hits.push({ idx: occ[e].idx, len: occ[e].len });
    }
    places.push({ start, span: end - start, count, fams, hits });
  }
  return places.sort((a, b) => a.start - b.start);
}

/**
 * The places worth a reader's tap:
 *  - with two or more typed words, the places holding as many of them as the best
 *    place of the whole text does (`most`); a stray single word is not the passage
 *    a reader remembers;
 *  - when no place holds two (the words never meet in this text), the places of
 *    the RAREST word, the one that tells the unit apart ("shepherd", not the Lord
 *    the topic names 24 times);
 *  - one typed word (its synonyms and forms with it): every place.
 * @template {{ count: number, fams: Record<string, boolean> }} P
 * @param {P[]} places
 * @param {Record<string, number>} freq
 * @param {number} most
 * @returns {P[]}
 */
function keep(places, freq, most) {
  if (most >= 2) return places.filter((p) => p.count === most);
  const names = Object.keys(freq);
  if (names.length <= 1) return places;
  let min = Infinity;
  for (const f of names) if (freq[f] < min) min = freq[f];
  return places.filter((p) => names.some((f) => freq[f] === min && p.fams[f]));
}

/** The most typed words any place holds. */
function mostOf(places) {
  let most = 0;
  for (const p of places) if (p.count > most) most = p.count;
  return most;
}

/* How much of the text around its first hit a result card's snippet surely shows:
   the snippet is cut 180 chars wide, but its box holds three lines centred on
   the first <mark> (SrchSnippet), about 50 chars before the hit and 60 from it
   on the narrowest phone. A hit in that stretch is on screen already. */
const SHOWN_BEFORE = 50;
const SHOWN_FROM = 60;

/**
 * Every OTHER place a unit's text matches: the passages a result card lists
 * under its snippet, so a letter that says the word four times offers all four
 * (Brianna, 2026-09-26: "flood" showed "a flooding rain" and never the "flood of
 * judgment" further down the same letter, the passage she was after).
 *
 * The hits the card's snippet already shows are left out (the stretch around
 * the best window's first hit, SHOWN_BEFORE / SHOWN_FROM); the rest cluster into
 * places and are kept the way keep() keeps them, in the order the text reads.
 *
 * Each place carries `start` (its first hit, a word start: the landing reads
 * text.slice(start, start + 48), as matchExcerpt does) and `clip`, the
 * between-words excerpt centred on it.
 *
 * `shownAt` is where a placed card's snippet opens (snippetAt): the words'
 * best place, which that card does not quote, is offered like any other
 * (placesBesides, sweep W33). `spot` is where the snippet of a card found by its words stands (landingSpot).
 * @param {string} text
 * @param {string[]} terms
 * @param {number} [maxLen=120]
 * @param {number} [shownAt]
 * @param {{ start: number, span: number } | null} [spot]
 * @returns {Array<{ start: number, clip: string }>}
 */
export function morePlaces(text, terms, maxLen, shownAt, spot) {
  maxLen = maxLen || 120;
  const occ = cardOccurrences(text, terms);
  if (!occ.length) return [];
  const freq = familyCounts(occ);
  if (typeof shownAt === 'number') return placesBesides(text, occ, freq, maxLen, shownAt);
  const best = spot || bestIn(occ, 180);
  const shownFrom = best ? best.start - SHOWN_BEFORE : -1;
  const shownTo = best ? best.start + SHOWN_FROM : -1;
  const shown = (/** @type {{ idx: number, len: number }} */ h) => h.idx >= shownFrom && h.idx + h.len <= shownTo;
  const rest = occ.filter((o) => !shown(o));
  // the bar is the whole text's best place, the snippet's own included: when only
  // the snippet holds every word, the one-word leftovers are not places
  const most = mostOf(cluster(occ, maxLen, freq));
  // a leftover of a place the box partly shows is that place again, the passage the
  // find bar counts once (search200 audit 26): only a place adding a word stays
  const seen = shownTerms(occ, shown);
  const repeats = cluster(occ, maxLen, freq).filter((p) => partlyShown(p, shown, seen));
  return keep(cluster(rest, maxLen, freq), freq, most)
    .filter((p) => !repeats.some((r) => p.hits.every((h) => r.hits.some((x) => x.idx === h.idx))))
    .map((p) => ({ start: p.start, clip: clipAround(text, p, maxLen) }));
}

/**
 * The words (families) of the hits the box shows.
 * @param {Array<{ idx: number, len: number, term: string }>} occ
 * @param {(h: { idx: number, len: number }) => boolean} shown
 * @returns {Record<string, boolean>}
 */
function shownTerms(occ, shown) {
  const seen = Object.create(null);
  for (const o of occ) if (shown(o)) seen[o.term] = true;
  return seen;
}

/**
 * A place the box shows a hit of whose every word the box shows already: offered
 * again, it repeats the card's snippet (search200 audit 26). One that adds a word
 * the box lacks is the words' best place only partly on screen, and stays.
 * @param {{ hits: Array<{ idx: number, len: number }>, fams: Record<string, boolean> }} p
 * @param {(h: { idx: number, len: number }) => boolean} shown
 * @param {Record<string, boolean>} seen
 * @returns {boolean}
 */
function partlyShown(p, shown, seen) {
  if (!p.hits.some(shown)) return false;
  for (const f in p.fams) if (!seen[f]) return false;
  return true;
}

/**
 * morePlaces for a card whose snippet opens at `shownAt` (snippetAt): every place
 * worth a tap but one the box already shows whole. The box holds about three
 * lines of the window, centred on its first hit where the window allows; the
 * words' best place is not the card's here, so a place only partly on screen
 * is still offered when it holds a word the box does not show, never split into
 * leftovers too small to keep; one adding no word is the snippet again (audit 26).
 * @param {string} text
 * @param {Array<{ idx: number, len: number, term: string, primary: boolean }>} occ
 * @param {Record<string, number>} freq
 * @param {number} maxLen
 * @param {number} shownAt
 * @returns {Array<{ start: number, clip: string }>}
 */
function placesBesides(text, occ, freq, maxLen, shownAt) {
  const places = cluster(occ, maxLen, freq);
  const first = occ.find((o) => o.idx >= shownAt && o.idx + o.len <= shownAt + 180);
  const box = SHOWN_BEFORE + SHOWN_FROM;
  const top = first ? Math.max(shownAt, Math.min(first.idx - SHOWN_BEFORE, shownAt + 180 - box)) : -1;
  const shown = (/** @type {{ idx: number, len: number }} */ h) => top >= 0 && h.idx >= top && h.idx + h.len <= top + box;
  const seen = shownTerms(occ, shown);
  return keep(places, freq, mostOf(places))
    .filter((p) => !partlyShown(p, shown, seen))
    .map((p) => ({ start: p.start, clip: clipAround(text, p, maxLen) }));
}

/**
 * EVERY place a unit's text matches, the snippet's own included, each with its
 * hits: what the reader's find bar steps through ("2 of 3") and marks, over the
 * text the reading screen renders. Same places as a result card lists, by the
 * marks' rule (search200 UX D6): a word of the fuller stop list counts only as
 * itself, so a typed "who" no longer marks and counts "whom" and "whoever".
 * With the words the reader typed (`typed`, search200 ideas D), a hit that is not one of them, a word
 * form, a synonym or one of His names search matched for one, says so (`rel`): the find bar marks it
 * apart and counts its places apart.
 * @param {string} text
 * @param {string[]} terms
 * @param {number} [maxLen=120]
 * @param {string[]} [typed]
 * @returns {Array<{ start: number, span: number, hits: Array<{ idx: number, len: number, rel?: boolean }> }>}
 */
export function findPlaces(text, terms, maxLen, typed) {
  maxLen = maxLen || 120;
  // every hit: find in page steps through them all, where a snippet stops at 400 a term (search200 bugcheck #6)
  const occ = occurrences(text, terms, true, Infinity);
  if (!occ.length) return [];
  const freq = familyCounts(occ);
  const places = cluster(occ, maxLen, freq);
  const exact = typed && typed.length ? exactOf(typedOwn(typed)) : null;
  return keep(places, freq, mostOf(places)).map((p) => ({
    start: p.start,
    span: p.span,
    hits: exact ? p.hits.map((h) => (exact(text.slice(h.idx, h.idx + h.len)) ? h : { ...h, rel: true })) : p.hits,
  }));
}

/** Lowercase, apostrophes and hyphens out, spaces as one: a hit and a typed word read alike ("Tz’va’ot", tzvaot; "Beth-el", bethel). @param {string} s */
function bare(s) {
  return foldAccents(String(s || '').toLowerCase()).replace(/['’‘ʼ]/g, '').replace(INNER_HYPHEN, '').replace(/\s+/g, ' ').trim();
}

/**
 * EXACT OR RELATED (search200 ideas D, 2026-10-22). A hit is the typed word itself when it is a word the
 * reader typed or a longer word one starts ("loves" for love: the engine's own prefix reach), its archaic
 * twin ("thou" for you), or the word a typed slip meant ("Israel" for a typed "isreal": one slip off a
 * typed word of five letters or more, and no form of it). What search matched for a typed word besides (a
 * word form, "weeping" for wept; a synonym, "pastor" for shepherd; one of His names, "YahuShua" for Jesus)
 * is related.
 * @param {Set<string>} own  the words the reader typed (typedOwn)
 * @returns {(hit: string) => boolean}
 */
function exactOf(own) {
  const words = [...own].map(bare).filter(Boolean);
  const norm = (/** @type {string} */ w) => ARCHAIC_NORMALIZE[w] || w;
  const twins = new Set(words.map(norm));
  const slipped = (/** @type {string} */ b, /** @type {string} */ w) => w.length >= SLIP_MIN && /^[a-z]+$/.test(w)
    && damerau(b, w, 1) <= 1 && wordForms(w).indexOf(b) < 0;
  return (hit) => {
    const b = bare(ungroup(hit));
    return words.some((w) => b.startsWith(w)) || twins.has(norm(b)) || words.some((w) => slipped(b, w));
  };
}
/** The shortest typed word whose one-slip neighbour reads as the word meant (exactOf). */
const SLIP_MIN = 5;

/**
 * Split text into {text, hit} spans for rendering — hit spans get <mark>. A hit that is not a
 * word the reader typed (exactOf: a form, a synonym, one of His names) carries `rel` (search200
 * ideas D): the card marks it lighter, and it never joins an exact hit into one run.
 * @param {string} text
 * @param {string[]} terms
 * @param {string[]} [typed]  the words the reader typed, when `terms` adds the engine's forms
 * @returns {Array<{text:string, hit:boolean, rel?:boolean}>}
 */
export function highlightSpans(text, terms, typed) {
  // matched with accents off on both sides (heart-2), handed back as written: the fold keeps every offset
  const folded = foldAccents(text || '');
  const spans = foldedSpans(folded, terms && terms.map(foldAccents), typed && typed.map(foldAccents));
  if (!text || folded === text) return spans;
  let at = 0;
  return spans.map((s) => { const w = text.slice(at, at + s.text.length); at += s.text.length; return { ...s, text: w }; });
}

/**
 * highlightSpans over text and terms already folded.
 * @param {string} text
 * @param {string[]} terms
 * @param {string[]} [typed]
 * @returns {Array<{text:string, hit:boolean, rel?:boolean}>}
 */
function foldedSpans(text, terms, typed) {
  if (!text) return [{ text: '', hit: false }];
  if (!terms || !terms.length) return [{ text, hit: false }];
  const expanded = expandArchaicTerms(terms);
  const tokens = [];
  for (let i = 0; i < expanded.length; i++) {
    const t = (expanded[i] || '').trim().toLowerCase();
    if (t && t.length >= 2) tokens.push(t);
  }
  if (!tokens.length) return [{ text, hit: false }];
  // a phrase's words may wrap or sit two spaces apart in the text
  // a number may be written with its thousands commas ("144000" marks "144,000"), a word with a hyphen ("bethel" marks "Beth-el")
  const hyphened = HYPHENED.test(text);
  const escape = (/** @type {string} */ t) => (/^\d{4,}$/.test(t) ? t.replace(/\B(?=(?:\d{3})+$)/g, ',?')
    : hyphened && /^[a-z]{4,}$/.test(t) ? t.split('').join('-?') : t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  const longerFirst = (/** @type {string} */ a, /** @type {string} */ b) => b.length - a.length;
  // a hit starts a word and runs to its end: "love" marks "loves" whole, never "Be-love-d";
  // a short word or a stop word marks only itself ("ye", never "Yet"; "who", never "whom")
  const reach = tokens.filter((t) => !wholeOnlyMark(t)).map(escape).sort(longerFirst);
  const whole = tokens.filter(wholeOnlyMark).map(escape).sort(longerFirst);
  const alts = [];
  if (reach.length) alts.push('(?:' + reach.join('|') + ')[\\p{L}\\p{N}]*');
  if (whole.length) alts.push('(?:' + whole.join('|') + ')(?![\\p{L}\\p{N}])');
  let re;
  try { re = new RegExp('(?<![\\p{L}\\p{N}])(?:' + alts.join('|') + ')', 'giu'); } catch { return [{ text, hit: false }]; }
  // which typed word a hit is (search200 UX D8): a word the reader typed is its own word, so
  // "king of kings" typed whole is one mark; what search added for it is its word's family
  // ("loved" and "loves" are a typed love's, and so is its synonym "charity"; familiesOf). One
  // word said twice is no run: by the longest term a hit starts with alone, "holy" marked
  // "Holiest of Holies" whole; by family alone, "king of kings" marked "KING" and "KINGS".
  const byLen = tokens.slice().sort(longerFirst);
  const fams = familiesOf(terms);
  const own = typedOwn(typed && typed.length ? typed : terms);
  // a term begins a hit as it is printed, or with the hyphen out ("Beth-lehem": bethlehem)
  const begins = (/** @type {string} */ l, /** @type {string} */ t) => l.startsWith(t) || (hyphened && l.replace(/-/g, '').startsWith(t));
  const tokOf = (/** @type {string} */ s) => {
    const l = ungroup(s.toLowerCase());
    const t = byLen.find((x) => begins(l, x)) || l;
    if (own.has(t)) return t;
    const f = fams.get(t);
    return f ? f.fam : t;
  };
  const exact = exactOf(own);
  // a word a short one only starts is no hit ("many" for man), unless the search matched it (its own token here)
  const shorts = tokens.filter(isShort);
  const strange = (/** @type {string} */ l) => shorts.some((t) => l.startsWith(t)) && !tokens.some((t) => l === t || (begins(l, t) && (!isShort(t) || isOwn(t, l))));
  /** @type {Array<{text:string, hit:boolean, rel?:boolean}>} */
  const out = [];
  let last = 0;
  let lastTok = '';
  let m;
  while ((m = re.exec(text)) !== null) {
    if (strange(m[0].toLowerCase())) continue;
    const gap = text.slice(last, m.index);
    const prev = out[out.length - 1];
    const tok = tokOf(m[0]);
    // a small word is neither (the engine's "who" beside a typed "mourn"): it joins either kind, and a run
    // of small words takes the kind of the word that joins it
    const glue = !hasRealWord(m[0]);
    const rel = !glue && !exact(m[0]);
    const prevGlue = !!prev && prev.hit && !hasRealWord(prev.text);
    if (prev && prev.hit && (glue || prevGlue || !!prev.rel === rel) && joinsRun(gap, tok !== lastTok)) {
      prev.text += gap + m[0];
      if (prevGlue && !glue) { if (rel) prev.rel = true; else delete prev.rel; }
    } else {
      if (gap) out.push({ text: gap, hit: false });
      out.push(rel ? { text: m[0], hit: true, rel: true } : { text: m[0], hit: true });
    }
    lastTok = tok;
    last = m.index + m[0].length;
    if (m.index === re.lastIndex) re.lastIndex++;
  }
  if (last < text.length) out.push({ text: text.slice(last), hit: false });
  return out.length ? besideTyped(out, typed && typed.length ? typed : terms) : [{ text, hit: false }];
}

/**
 * The words the reader typed, out of a card's typed list (search200 UX D8 review). The screen
 * hands the typed words with the synonym table's words for them after (SearchScreen
 * expandSnippetTerms: "righteous" brings "just", "justified"), so a word that table gives for
 * an earlier typed word is that word's synonym, not one the reader typed: "just as He is
 * righteous" stays two marks for a lone "righteous".
 * @param {string[]} typed
 * @returns {Set<string>}
 */
function typedOwn(typed) {
  const SYN = /** @type {Record<string, string[]>} */ (searchData().SYNONYM_MAP || {});
  /** @type {Set<string>} */
  const own = new Set();
  for (const t of typed) {
    const w = String(t || '').toLowerCase().trim();
    if (!w || own.has(w)) continue;
    let added = false;
    for (const x of own) if (SYN[x] && SYN[x].indexOf(w) >= 0) { added = true; break; }
    if (!added) own.add(w);
  }
  return own;
}

/* A SMALL WORD MARKS ONLY BESIDE A TYPED ONE (search200 B7). Once a real word was typed,
   a mark holding only small words (the stop lists) is no mark: "those who mourn" marked
   every "who" in the text; it marks "who mourn". A card's terms carry the engine's matched
   forms too, so the typed words come apart (`typed`); when only small words were typed
   ("who") they are the search, and every one marks. */
/** @param {string} t */
function hasRealWord(t) {
  return String(t).split(/[^\p{L}\p{N}'’]+/u).some((w) => !!w && !isGlue(w));
}
/**
 * @param {Array<{text:string, hit:boolean, rel?:boolean}>} spans
 * @param {string[]} typed
 */
function besideTyped(spans, typed) {
  if (!typed.some(hasRealWord)) return spans;
  /** @type {Array<{text:string, hit:boolean, rel?:boolean}>} */
  const out = [];
  for (const s of spans) {
    if (s.hit && hasRealWord(s.text)) { out.push(s); continue; }
    const prev = out[out.length - 1];
    if (prev && !prev.hit) prev.text += s.text;
    else out.push({ text: s.text, hit: false });
  }
  return out;
}

/* THE TYPED WORDS IN A ROW ARE ONE MARK (search200 B7): "still waters" read as two
   marks with a gap, "faith is the substance" as two words. Two hits of different typed
   words join when only spaces lie between them, or up to three small words (the stop
   lists); never across punctuation or a word that was not typed. One word said twice
   stays two marks, across small words ("loved them and loves") or only a space: "sleep
   drunken" marked "sleep sleep" whole in KJV 1 Thessalonians 5:7 (search200 UX D8). */
/** @param {string} gap  the text between two hits @param {boolean} twoWords  the hits are different typed words */
function joinsRun(gap, twoWords) {
  if (!gap || !twoWords) return false;
  if (gap.trim() === '') return true;
  if (!/^\s/.test(gap) || !/\s$/.test(gap)) return false;
  const words = gap.trim().split(/\s+/);
  return words.length <= 3 && words.every((w) => /^[\p{L}'’]+$/u.test(w) && isGlue(w));
}

/* WHY THIS MATCHED (search200 ideas E, PICKS.md E; h8 2026-11-04). A result found through one of His names, a
   synonym, a word form, the verse's KJV wording or the meaning model looked like any other card. Its one quiet line
   under the snippet says why it is there. It is read when the card renders, from the card's own text and the words it
   marks (the engine's matched terms for that result), never inside the search: the first build kept it in the ranking
   loop and cost +2.05 ms a search. Nothing scores by it. */
/**
 * The one reason a card gives, or null. Priority (PICKS.md E): a typed word the text holds as another of His names
 * ("YahuShua" for jesus), then a word swapped for it (a synonym or a word form: "pastor" for shepherd), then the
 * verse's KJV wording, then the meaning model. A text holding every typed content word as typed (or as a longer
 * word one starts, its archaic twin, the word a slip meant: exactOf) gives none, and so does one holding only some
 * of them that nothing else explains. Pure but for the synonym table (familiesOf).
 * @param {string} text  the card's own text: its title, heading and body (not a KJV wording it quotes instead)
 * @param {string[]} terms  the words the card marks: the typed words first, then their synonyms and the engine's matched forms
 * @param {string[]} typed  the screen's typed list (typedOwn reads the typed words out of it)
 * @param {{ kjv?: boolean, meaning?: boolean, names?: (w: string) => string[] }} [how]  the verse's KJV wording found it
 *   (entry.kjvWording); the meaning model brought it in (entry.byMeaning); His other names for a typed word (engine.js)
 * @returns {null | { kind: 'name' | 'swap' | 'kjv' | 'meaning', from?: string, to?: string }}
 */
export function whyMatched(text, terms, typed, how) {
  const o = how || {};
  const list = (terms || []).map((t) => String(t || '').toLowerCase()).filter(Boolean);
  const own = [...typedOwn(typed && typed.length ? typed : list)].filter((w) => !/\s/.test(w) && hasRealWord(w));
  if (!own.length) return null;
  const body = String(text || '');
  const hits = body && list.length ? occurrences(body, list, true) : [];
  const word = (/** @type {{ idx: number, len: number }} */ h) => body.slice(h.idx, h.idx + h.len);
  const exacts = own.map((w) => exactOf(new Set([w])));
  const held = own.map(() => false);
  for (const h of hits) {
    const x = word(h);
    for (let i = 0; i < own.length; i++) if (!held[i] && exacts[i](x)) held[i] = true;
    if (held.every(Boolean)) return null;
  }
  const missing = own.filter((_, i) => !held[i]);
  const exactAny = (/** @type {string} */ x) => exacts.some((ex) => ex(x));
  const namesOf = (/** @type {string} */ w) => (o.names ? o.names(w) : []);
  // one of His names: a form the typed name is also searched as, or a name the text holds that is one of the typed
  // word's. Written as the text writes it in its sentences ("YahuShua"), over a heading in capitals ("YAHUSHUA MORE
  // THAN A MAN"); capitals only when the text has nothing else ("YAHUWAH").
  for (const w of missing) {
    const forms = namesOf(w);
    const pool = forms.length ? hits.concat(occurrences(body, forms, true)) : hits;
    let caps = '';
    for (const h of pool) {
      const x = word(h);
      const b = bare(x);
      if (b === w || exactAny(x) || (forms.indexOf(b) < 0 && namesOf(b).indexOf(w) < 0)) continue;
      if (x !== x.toUpperCase()) return { kind: 'name', from: w, to: x };
      if (!caps) caps = x;
    }
    if (caps) return { kind: 'name', from: w, to: caps };
  }
  // a word swapped: a synonym or a word form of the first typed word the text does not hold
  const fams = familiesOf(list);
  for (const w of missing) {
    const f = fams.get(w);
    const fam = f ? f.fam : w;
    for (const h of hits) {
      if (h.term !== fam) continue;
      const x = word(h);
      if (!exactAny(x)) return { kind: 'swap', from: w, to: bare(x) };
    }
  }
  if (o.kjv) return { kind: 'kjv' };
  return o.meaning ? { kind: 'meaning' } : null;
}
