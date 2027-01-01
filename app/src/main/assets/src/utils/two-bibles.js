// @ts-check
/* Two Bibles side by side (ui/components/TwoBibles.jsx): has the page the room, which Bible is the second, and which verses
   stand on one row. */

import { baseOf, bibleFor, translationOptions } from '../data/translations.js';

/** A column of fewer letters than this breaks its lines after five words (em), and what stands between the two (px). */
const COLUMN = 14, BETWEEN = 40;

/** Has the page on the screen the room for two? Tried on the page itself and never seen: its column grows for them (app.css .for-two).
 *  @param {Element | null} [layout] the page's shell */
export function roomForTwo(layout = document.querySelector('.screen-layout')) {
  const body = layout && layout.querySelector('.pager-page.is-active .chapter-body, .chapter-body');
  if (!layout || !body) return false;
  const col = body.closest('.screen-scroll'), at = col && col.scrollTop;
  layout.classList.add('for-two');
  const width = body.getBoundingClientRect().width;
  layout.classList.remove('for-two');
  if (col && at != null && col.scrollTop !== at) col.scrollTop = at;   // wider, its text was shorter: at a chapter's end the browser had moved it
  return width >= 2 * COLUMN * parseFloat(getComputedStyle(body).fontSize) + BETWEEN;
}

/** The Bible beside `first`, the one on the page: the one he picked for it, else his own, else the KJV or the NKJV.
 * @param {string} saved @param {string} own @param {string} first @param {string} bookId */
export function secondOf(saved, own, first, bookId) {
  const other = (baseOf(first) || first) === 'nkjv' ? 'kjv' : 'nkjv';
  return [saved, own, other].map((c) => c && bibleFor(c, bookId)).find((c) => c && c !== first && translationOptions().some((o) => o.id === c)) || other;
}

/**
 * The verses that stand on one row: each by itself, and in paragraphs as far as the next one that both Bibles begin.
 * @template {{ n: number }} V @param {V[]} verses @param {any} a startsOf the first @param {any} b of the second @returns {V[][]}
 */
export function rowsOf(verses, a, b) {
  const begins = (/** @type {any} */ starts, /** @type {number} */ n) => !starts || (starts.get(n) || { begins: null }).begins !== null;
  /** @type {V[][]} */ const rows = [];
  for (const v of verses) { if (!rows.length || (begins(a, v.n) && begins(b, v.n))) rows.push([]); rows[rows.length - 1].push(v); }
  return rows;
}
