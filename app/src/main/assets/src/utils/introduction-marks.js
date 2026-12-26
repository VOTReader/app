/* ═══════════════════════════════════════════════════════════════════════
   introduction-marks — the marks of three Introductions, each back in its own book (words-3, 2026-12-25)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js.

   Words To Live By: Part One, Part Two and The Blessed each open with an "introduction", and until now all three were marked
   under the same keys, wtlb:introduction:<n>. What was marked in one was painted in the others too, and Yours, a copy and a
   link named Part One. Part Two's and The Blessed's have keys of their own now (hl-keys.js keyIdOf); this gives the marks made
   before that to the book they were made in.

   Whose a mark is, its words say. In this order: the Introduction that has them at the very place the mark was made, the one
   that has them in that paragraph, the one that has such a paragraph (Part One has three, Part Two eight, The Blessed one).
   Part One comes first in each, so what could be hers stays. Paragraphs are compared as they are drawn, by their letters. The
   end of a link also said which book was opened: that one comes before Part One. Notes go with their marks. A bookmark on the
   whole page has no words and stays with Part One.

   Nothing carries an old key after that, so a second pass moves nothing. It runs each time the letters land, before a page of
   them is drawn: a backup from before, or another device's, brings old keys again (an import starts the app anew).
   ═══════════════════════════════════════════════════════════════════════ */

import { COL_BY_KEY, colLetterArr } from '../data/scripture-resolution.js';
import { formatBDomText, formatBRefScan } from './format-b-dom-text.js';
import { blockId, blockIndexOf, keyIdOf, wtlbHlKey } from './hl-keys.js';
import { RANGE, bare, moveMarks } from './study-mark-moves.js';

/** Where the marks of the three stand now. @returns {import('./study-mark-moves.js').Places} */
export function introductionPlaces() {
  const books = ['wtlb1', 'wtlb2', 'blessed'].map((volKey) => {
    const col = /** @type {any} */ (COL_BY_KEY.get(volKey)), ps = colLetterArr(col).find((e) => e.id === 'introduction').paragraphs;
    const refs = formatBRefScan(ps, false).perParagraph;
    return {
      col, volKey, keys: ps.map((/** @type {any} */ p, /** @type {number} */ i) => wtlbHlKey(keyIdOf('introduction', volKey), blockId(p, i))),
      /** a paragraph as it is drawn, '' where there is none @param {number} n its number in a key */
      drawn: (n) => { const i = blockIndexOf(ps, n); return ps[i] ? formatBDomText(ps[i].text, { refs: refs[i] }) : ''; },
    };
  });

  /** Whose these words are, and their key there; nothing for a key that is not an old one. @param {string} key @param {any} [text] @param {any} [start] @param {any} [end] @param {any} [from] a link's end */
  function ownerOf(key, text, start, end, from) {
    const m = /^wtlb:introduction:(\d+)$/.exec(key), n = m ? +m[1] : -1, words = bare(text);
    if (!m) return null;
    const opened = from && books.find((b) => (from.screen ? b.col.letterScreen === from.screen : b.col.kind === from.type));
    const all = (opened ? [opened, ...books] : books).filter((b) => b.drawn(n));
    const book = words && (all.find((b) => bare(b.drawn(n).slice(start, end)) === words) || all.find((b) => bare(b.drawn(n)).includes(words))) || all[0];
    return book && { ...book, key: wtlbHlKey(keyIdOf('introduction', book.volKey), n) };
  }

  return {
    rangesOf: (key, text, start, end) => { const to = ownerOf(key, text, start, end); return to && to.key !== key ? [{ key: to.key, start, end, text }] : null; },
    endOf: (e) => {
      if (!e?.key || e.gone) return e;   // gone: its words left the book, it stays where they stood (study-mark-moves.js)
      const k = String(e.key), r = RANGE.exec(k), own = r ? k.slice(0, r.index) : k;   // a bookmark's range is in its key
      const to = ownerOf(own, e.text || e.label, r ? +r[1] : e.start, r ? +r[2] : e.end, e);
      if (!to || to.key === own && (!e.screen || e.screen === to.col.letterScreen)) return e;
      return { ...e, type: to.col.kind, key: to.key + (r ? r[0] : ''), entryId: 'introduction', screen: to.col.letterScreen, collection: to.col.label, volKey: to.volKey };
    },
    order: books.flatMap((b) => b.keys),
  };
}

/** Once the letters are there, and each time they land again. @param {any} [g] */
export function moveIntroductionMarks(g = globalThis) {
  const letters = g.__votCorpus, go = () => { if (letters.loaded) moveMarks(g, 'introduction-marks', introductionPlaces); };
  if (letters) { letters.subscribe(go); go(); }
}
