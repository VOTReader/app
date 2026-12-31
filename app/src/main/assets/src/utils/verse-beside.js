// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   verse-beside: which "the LORD" of a verse he marked, in another Bible (2026-12-31)
   ═══════════════════════════════════════════════════════════════════════
   A mark is found in another Bible by its words, and words that stand there more than once were taken nearest to where they
   stood in his: "ask a drink from me, a Samaritan woman" (NKJV, John 4:9) lit up "The Samaritan woman therefore said" in the
   WEB, and where the other Bible has the words once less, the one left got the marks of both. So his verse and the one on the
   page are laid side by side, word by word (the longest row of words they share, in the same order). His place is the one with
   the most of the same words before and behind it; a place that goes better with another of the same words in his verse is
   that one's, and a mark with no place of its own is the dotted line.

   His verse is the NKJV's, which is always at hand, or the one a mark made in another Bible kept (`verse`, below).
   ═══════════════════════════════════════════════════════════════════════ */

import { resolveVerseText } from '../data/scripture-resolution.js';
import { resolveAnchor } from '../renderer/anchor-resolve.js';
import { wordsIn } from '../renderer/word-char.js';
import { placeInMended, verseWas } from './verse-was.js';
import { marksWholeVerse } from './whole-verse.js';

/** @typedef {{ start: number, end: number }} Place */

/** Every place of the words in a text, in its order. @param {string} text @param {string} words @returns {Place[]} */
function placesOf(text, words) {
  /** @type {Place[]} */
  const all = [];
  for (const { index } of wordsIn(text)) {
    if (all.length && Number(index) <= all[all.length - 1].start) continue;
    const at = resolveAnchor(text, { start: index, end: index, text: words });
    if (!at) break;
    if (!all.some((p) => p.start === at.start)) all.push(at);
  }
  return all.sort((a, b) => a.start - b.start);
}

/** How many words, in the same order, two texts have in common up to each word of both. @param {string[]} a @param {string[]} b @returns {number[][]} */
function inCommon(a, b) {
  const rows = [new Array(b.length + 1).fill(0)];
  a.forEach((word, i) => {
    const row = [0];
    b.forEach((w, j) => row.push(word === w ? rows[i][j] + 1 : Math.max(rows[i][j + 1], row[j])));
    rows.push(row);
  });
  return rows;
}

/**
 * @param {string} his the verse he marked @param {string} here the same verse on the page
 * @param {{ start: number, text: string }} ann his mark
 * @returns {Place | null | undefined} null: his words are here, but not where he marked them; undefined: they stand once in both, or in one not at all
 */
export function placeBeside(his, here, ann) {
  const mine = placesOf(his, ann.text), there = placesOf(here, ann.text), k = mine.findIndex((p) => Math.abs(p.start - ann.start) < 2);
  if (k < 0 || !there.length || mine.length + there.length < 3) return undefined;
  const low = (/** @type {string} */ t) => wordsIn(t.toLowerCase()).map((m) => m[0]);
  const a = low(his), b = low(here), before = inCommon(a, b), behind = inCommon(a.slice().reverse(), b.slice().reverse());
  const upTo = (/** @type {string} */ t, /** @type {number} */ at) => low(t.slice(0, at)).length, from = (/** @type {string} */ t, /** @type {number} */ at) => low(t.slice(at)).length;
  // Of two that go as well, the one that stands more nearly where his does.
  const fits = mine.map((m) => there.map((t) => before[upTo(his, m.start)][upTo(here, t.start)] + behind[from(his, m.end)][from(here, t.end)]
    - Math.abs(m.start / his.length - t.start / here.length)));
  const best = (/** @type {number[]} */ of) => of.reduce((top, j) => (top < 0 || fits[k][j] > fits[k][top] ? j : top), -1);
  const all = there.map((_t, j) => j), own = best(all.filter((j) => fits.every((row) => row[j] - fits[k][j] < 2)));
  if (own >= 0) return there[own];
  return there.length < mine.length ? null : there[there.length === mine.length ? k : best(all)];
}

/** By its words then, where the verse was mended since; beside his own verse, where they stand more than once; else by its
 *  words. @param {string} text @param {any} ann @param {string} hlKey @param {string | null | undefined} page @returns {Place | null} */
function placeOf(text, ann, hlKey, page) {
  const mended = placeInMended(text, ann, hlKey, page);
  if (mended || !ann.text) return mended || resolveAnchor(text, ann);
  const [type, bookId, chapter, verse] = hlKey.split(':');
  /** @type {(string | undefined)[]} */
  let his = [ann.verse];
  if (type === 'bible' && !ann.verse && (ann.bible || 'nkjv') === 'nkjv') {
    const now = resolveVerseText({ type, bookId, chapter: +chapter, verse: +verse });
    if (now && now !== text) his = [now, verseWas('nkjv', hlKey, now)?.then];
  }
  // An older mark does not say its Bible: it is the NKJV's when these words stand at this place there.
  const mine = his.find((v) => v && v !== text && v.slice(ann.start, ann.end) === ann.text), at = mine && placeBeside(mine, text, ann);
  return at || at === null ? at : resolveAnchor(text, ann);
}

/**
 * Where a mark on a verse stands on the page.
 * @param {string} text the verse as it is drawn @param {any} ann the mark @param {string} hlKey 'bible:john:4:9'
 * @param {string | null} [page] the Bible on the page
 * @returns {Place | null} null: nowhere, or on the whole verse, which the engine draws by itself (utils/whole-verse.js)
 */
export function placeOnPage(text, ann, hlKey, page) {
  const at = placeOf(text, ann, hlKey, page);
  // A verse marked whole is whole where another Bible has a word more: "And you are witnesses of these things", NKJV, Luke 24:48.
  const more = at && wordsIn(text.slice(0, at.start) + ' ' + text.slice(at.end)).length && (page || 'nkjv') !== (typeof ann.whole === 'string' ? ann.whole : 'nkjv');
  return more && marksWholeVerse(hlKey, ann, page || undefined) ? null : at;
}

/** What a mark made in another Bible than the NKJV keeps of its verse: all of it, where the marked words stand there more than once.
 *  @param {string | null | undefined} edition @param {string | null} text @param {string} words @returns {string | undefined} */
export const verseToKeep = (edition, text, words) => (edition && edition !== 'nkjv' && text && placesOf(text, words).length > 1 ? text : undefined);
