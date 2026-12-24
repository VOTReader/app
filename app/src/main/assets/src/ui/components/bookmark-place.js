/* ═══════════════════════════════════════════════════════════════════════
   bookmark-place — where the top bar's bookmark saves (feat-audit 2, hub ruling 11-28)
   ═══════════════════════════════════════════════════════════════════════
   A bookmark is a place: "where do I come back to". The top bar's bookmark
   saves the paragraph the reader is at, under the paragraph-depth key the
   page already gives each block (data-hl-key "letter:<id>:4", a verse
   "bible:john:3:16"), so a long letter bookmarked half-way opens half-way.
   No new field: the paragraph's opening words go in the record's existing
   `text`, which is what the "Opens at '...'" line shows.

   "In view" (hub ruling): the first paragraph whose top is at or below the
   top bar's bottom edge and still on the screen. A paragraph taller than
   the screen, with no other top on it, is the one being read. The page's
   first paragraph means the reader is at the top: the page's own key, the
   same record a top-bar bookmark always made.
   Pure DOM reading; no state.
   ═══════════════════════════════════════════════════════════════════════ */

import { ANNOTATION_CHROME } from '../../renderer/anchor-view.js';

/** How many words the "Opens at" line carries. */
export const OPENS_AT_WORDS = 8;

/** A key with a ":start-end" selection range on its end (a ranged mark, not a paragraph). */
const RANGED = /:\d+-\d+$/;

/**
 * A paragraph's opening words as the reader sees them: footnote digits and icon glyphs left out, spaces collapsed.
 * @param {Element} el @param {number} [n] @returns {string}
 */
export function openingWords(el, n = OPENS_AT_WORDS) {
  if (!el) return '';
  const c = /** @type {Element} */ (el.cloneNode(true));
  c.querySelectorAll(ANNOTATION_CHROME).forEach((x) => x.remove());
  c.querySelectorAll('div,p,br').forEach((x) => x.before(' '));   // a new line is no character of its own
  const words = String(c.textContent || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.slice(0, n).join(' ');
}

/**
 * The page's paragraph blocks, outermost only, in document order.
 * @param {string} pageKey @param {ParentNode} root @returns {Element[]}
 */
export function pageBlocks(pageKey, root) {
  const pre = pageKey + ':';
  const all = [...root.querySelectorAll('[data-hl-key]')].filter((el) => {
    const k = el.getAttribute('data-hl-key') || '';
    return k.indexOf(pre) === 0 && !RANGED.test(k) && !el.closest('[inert]') && el.getClientRects().length > 0;
  });
  return all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
}

/**
 * Where the top bar's bookmark would save now: the paragraph in view, or null when the reader is at the page's top
 * (or the page has no paragraph keys), which means the page's own key.
 * @param {string} pageKey e.g. "letter:the-wide-path"
 * @param {Document | Element} [root]
 * @returns {{ key: string, words: string } | null}
 */
export function placeInView(pageKey, root = document) {
  if (!pageKey || !root) return null;
  const blocks = pageBlocks(pageKey, root);
  if (!blocks.length) return null;
  const bar = root.querySelector('.top-nav');
  const col = blocks[0].closest('.screen-scroll');   // in a plan the day's names stand between the bar and the page
  const barBottom = Math.max(bar ? bar.getBoundingClientRect().bottom : 0, col ? col.getBoundingClientRect().top : 0);
  const screenBottom = (typeof window !== 'undefined' && window.innerHeight) || Infinity;
  const tops = blocks.map((el) => el.getBoundingClientRect().top);
  let i = tops.findIndex((t) => t >= barBottom - 1 && t < screenBottom);
  if (i < 0) {
    // no paragraph starts on the screen: the last one that started above it is the one being read
    for (let j = tops.length - 1; j >= 0; j--) if (tops[j] < barBottom) { i = j; break; }
  }
  if (i <= 0) return null;
  const el = blocks[i];
  return { key: /** @type {string} */ (el.getAttribute('data-hl-key')), words: openingWords(el) };
}

/**
 * A bookmark's own paragraph key: its key without a ":start-end" range.
 * @param {string} hlKey @returns {string}
 */
export function paragraphOf(hlKey) {
  return String(hlKey || '').replace(RANGED, '');
}

/**
 * The line a bookmark below a page's top wears: Opens at "<its first words>…". Empty for one with no words (a page's
 * own key, or an old record that never kept them).
 * @param {{ text?: string } | null | undefined} bkm @returns {string}
 */
export function opensAtLine(bkm) {
  const t = bkm && typeof bkm.text === 'string' ? bkm.text.replace(/\s+/g, ' ').trim() : '';
  if (!t) return '';
  return 'Opens at “' + t.split(' ').slice(0, OPENS_AT_WORDS).join(' ') + '…”';
}
