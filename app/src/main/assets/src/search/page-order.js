/* search/page-order.js — what a search shows, in order (2026-12-23). The screen draws it and tools/search-bench/real.mjs
   scores it, so what is measured is what a reader sees.

   All has two sides, the Bible and the Volumes. The FIRST texts that lead the whole search are on the first screen,
   grouped by side, at least LEAST of each (but where all of them say the line he typed, and a side has it once, no place
   is given to a text that does not); the side of the very first one comes first, or the side the reader named
   ("bible verses about peace": engine.js `asked`; "faith in hebrews": `side`), with one text more than its share. The rest of a side is one tap
   away ("All 144"). Letters that only their subject brings, no word of the search being in any (engine.js `added`), take no
   verse's place: one text more is shown. A side alone is all of its texts, in the same order. */

/** How many of a search's texts its first screen shows, and the fewest of a side that has any. */
export const FIRST = 5;
export const LEAST = 2;

/** The side a text is on: a verse in the Study Bible's Matthew is the Bible's here. @param {any} doc @returns {'scriptures'|'volumes'} */
export const sideOf = (doc) => (doc.kind === 'verse' || doc.corpus === 'scriptures' ? 'scriptures' : 'volumes');

/** The Bible's texts with the story found whole in its place among them (passages.js). @param {any[]} verses @param {any} passage */
export const withPassage = (verses, passage) => (passage ? [...verses.slice(0, passage.place), passage, ...verses.slice(passage.place)] : verses);

/**
 * The page's sides, first one first, each with how many of its texts the first screen shows.
 * @param {{ results?: any[], passage?: any, added?: boolean, asked?: { side?: string|null }, side?: string }} r a search's answer (engine.js search) @param {string} [corpus]
 * @returns {Array<{ side: 'scriptures'|'volumes', entries: any[], shown: number }>}
 */
export function pageSides(r, corpus = 'all') {
  const results = r.results || [];
  const passage = corpus === 'volumes' ? null : r.passage;
  if (corpus !== 'all') {
    const entries = withPassage(results, passage);
    return entries.length ? [{ side: corpus === 'volumes' ? 'volumes' : 'scriptures', entries, shown: entries.length }] : [];
  }
  const verses = results.filter((e) => sideOf(e.doc) === 'scriptures');
  const texts = results.filter((e) => sideOf(e.doc) === 'volumes');
  const first = results.slice(0, FIRST);
  const all = FIRST + (r.added ? 1 : 0);
  const said = first.length === FIRST && first.every((e) => e.says);
  const least = (/** @type {any[]} */ side) => Math.min(side.length, said && side[0]?.says && !side[1]?.says ? 1 : LEAST);
  const most = Math.max(LEAST, all - least(texts));
  const named = (r.asked && r.asked.side) || r.side;
  const lead = first.filter((e) => sideOf(e.doc) === 'scriptures').length;
  const nVerses = Math.min(verses.length, most, Math.max(least(verses), named === 'scriptures' ? Math.max(lead, FIRST - LEAST) : named ? Math.min(lead, LEAST) : lead));
  /** @type {Array<{ side: 'scriptures'|'volumes', entries: any[], shown: number }>} */
  const sides = [
    { side: 'scriptures', entries: withPassage(verses, passage), shown: nVerses + (passage && passage.place <= nVerses ? 1 : 0) },
    { side: 'volumes', entries: texts, shown: Math.min(texts.length, all - nVerses) },
  ];
  if (named ? named === 'volumes' : results.length && sideOf(results[0].doc) === 'volumes') sides.reverse();
  return sides.filter((s) => s.entries.length);
}

const CARDS = /^(ref-bible|named-passage|ref-book|ref-letter|command)$/;
/**
 * Everything the page shows for a search, as one list: a reference's card, each side's first texts, then the rest.
 * @param {any} r @param {{ corpus?: string }} [o]
 * @returns {Array<any>} { card } or a result (its `doc`)
 */
export function pageOrder(r, o = {}) {
  const sides = pageSides(r, o.corpus);
  const card = r.parsed && CARDS.test(r.parsed.kind) ? [{ card: r.parsed }] : [];
  return [...card, ...sides.flatMap((s) => s.entries.slice(0, s.shown)), ...sides.flatMap((s) => s.entries.slice(s.shown))];
}
