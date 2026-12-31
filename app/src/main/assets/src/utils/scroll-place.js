/* ═══════════════════════════════════════════════════════════════════════
   scroll-place — where a saved reading place puts a column (TABS2, 2026-11-11)
   ═══════════════════════════════════════════════════════════════════════
   Bundled where it is imported (use-scroll-memory, ReaderPager, use-inner-place).

   ONE rule for the two things that put a page at its saved place: the live restore (use-scroll-memory startRestore)
   and the page beside, before it slides in (ui/pager/ReaderPager.jsx).
   They were two copies; the second lacked the header rule below and landed a page left near its top up to ~30 px
   off the place the turn then restored, which read as the page jumping at release.

   A saved record is { y, pct, anchorKey, anchorOff } (or a legacy number). The content anchor (its data-hl-key
   element, or a list's data-place row) wins: the same verse or paragraph goes back to the top, whatever reflowed above it. A NEGATIVE offset on
   the FIRST content element means the top sat in the header (hero, meta), whose height at capture need not be its
   height now, so the pixel y wins there. No anchor element (not rendered yet, or gone): the pixel y.
   The offset is in the pixels of the day it was saved. A paragraph that has another height now (the text size, the font,
   the phone turned) goes by the line that was the first on screen (line, page-line.js), or a place deep in a long
   paragraph lands lines away; past the last paragraph (the footnotes, Mark as read) it is the same share of the rest of
   the page (anchorH, anchorTail). 12-22.
   A place within TOP_PX of the top IS the top: a nudge left it there, and it cut the page's title in half under the
   bar on every return (the cut top, 2026-12-22).
   ═══════════════════════════════════════════════════════════════════════ */

import { BLOCKS, unfolded, lineNow } from './page-line.js';

/** Less than this far down is the top (px): Home's title stands in its first 34, twice that at the largest text. */
const TOP_PX = 48;
/** @param {number} y */
const orTop = (y) => (y < TOP_PX ? 0 : y);

/** @param {{ width: number, height: number }} r */
export function hasBox(r) { return r.width > 0 || r.height > 0; }

/** What a place is kept by: a verse or paragraph (its annotation key), or a row of a list drawn anew (data-place). */
export const PLACES = BLOCKS + ', [data-place]';

/** @param {Element} el @returns {string | null} */
export function placeKey(el) { return el.getAttribute('data-hl-key') || el.getAttribute('data-place'); }

/** @param {string | null} key */
const named = (key) => { const is = '="' + String(key).replace(/["\\]/g, '\\$&') + '"]'; return '[data-hl-key' + is + ', [data-place' + is; };

/**
 * A paragraph of the column by its key, and the character of it that was character `at`: a study's passage can have another
 * key now, or be a later part of a longer one (window.__studyMoved, utils/study-mark-moves.js). A key that is still there can
 * hold other words by now: for a line kept before (`old`) the words are asked after too.
 * @param {any} el @param {string | null} key @param {number} [at] @param {boolean} [old] @returns {{ block: Element | null, at: number, moved?: boolean }}
 */
function blockOf(el, key, at = 0, old = false) {
  const block = el.querySelector(named(key)), to = (old || !block) && window.__studyMoved && window.__studyMoved(String(key), at);
  return to ? { block: el.querySelector(named(to[0])), at: to[1], moved: to[0] !== key } : { block, at };
}

/** Is a row of a list the only one of its name? A verse or paragraph has its own key. @param {Element} el @param {Element} row */
export function onlyPlace(el, row) { return !row.hasAttribute('data-place') || el.querySelectorAll(named(placeKey(row))).length === 1; }

/**
 * Content-coordinate y of an anchor element's top, or null when it is not in the column or has no box now.
 * @param {Element | null} el @param {string | null} anchorKey @returns {number | null}
 */
export function anchorContentTop(el, anchorKey) {
  if (!el || !anchorKey) return null;
  const anchor = blockOf(el, anchorKey).block;
  if (!anchor) return null;
  const r = anchor.getBoundingClientRect();
  if (!hasBox(r)) return null;
  return (r.top - el.getBoundingClientRect().top) + el.scrollTop;
}

/**
 * Is `anchorKey` the first laid-out place of the column (nothing but the header above it)?
 * @param {Element | null} el @param {string} anchorKey @returns {boolean}
 */
export function isFirstContent(el, anchorKey) {
  const list = el ? el.querySelectorAll(PLACES) : [];
  for (let i = 0; i < list.length; i++) {
    if (hasBox(list[i].getBoundingClientRect())) return placeKey(list[i]) === anchorKey;
  }
  return false;
}

/** The scrollTop that puts a kept line where it stood. @param {Element} el @param {[string, number, number, 1?]} line */
function lineTop(el, [key, at, off, today]) {
  const now = blockOf(el, key, at, !today), box = now.block && lineNow(now.block, now.at);
  return box ? box.top - el.getBoundingClientRect().top + el.scrollTop - off : null;
}

/** @param {Element} el */
const bandOf = (el) => { const band = el.querySelector('.mini-title'); return band ? band.getBoundingClientRect().height : 0; };

/**
 * A saved offset into its paragraph, as it is at the paragraph's height now: the same share of it stands under the title band.
 * @param {number} off @param {any} saved @param {number} height  the paragraph's, now @param {number} rest  from its end to the page's
 * @param {number} band  how much of the column's top the title band covers
 */
function offsetNow(off, saved, height, rest, band) {
  const was = saved.anchorH;
  if (!(off > 0)) return off;
  return off <= was ? (off + band) * height / was - band : height + (off - was) * (saved.anchorTail > 0 ? rest / saved.anchorTail : 1);
}

/**
 * The scrollTop a saved place gives this column now, and whether the content anchor decided it (past the last paragraph:
 * once the page is long enough to stand there; what comes after the text is drawn late).
 * @param {Element | null} el
 * @param {any} saved  { y, anchorKey, anchorOff, anchorH, anchorTail, line } | number | null
 * @returns {{ y: number, anchored: boolean }}
 */
export function placeTarget(el, saved) {
  const legacyY = saved == null ? 0 : (typeof saved === 'number' ? saved : (typeof saved.y === 'number' ? saved.y : 0));
  const anchorKey = saved && typeof saved === 'object' ? (saved.anchorKey || null) : null;
  const anchorOff = saved && typeof saved === 'object' && typeof saved.anchorOff === 'number' ? saved.anchorOff : 0;
  const aTop = anchorContentTop(el, anchorKey);
  if (aTop != null) {
    const { block, moved } = blockOf(el, anchorKey), height = /** @type {Element} */ (block).getBoundingClientRect().height, page = /** @type {Element} */ (el);
    const other = moved || saved.anchorH > 0 && Math.abs(height - saved.anchorH) > 1;
    const line = !other ? null : legacyY > 0 && Array.isArray(saved.line) ? lineTop(page, saved.line) : moved ? lineTop(page, [String(anchorKey), 0, -anchorOff]) : null;
    if (line == null && anchorOff < 0 && isFirstContent(el, anchorKey)) return { y: orTop(legacyY), anchored: true };
    const y = orTop(Math.round(line != null ? line : aTop + (other && saved.anchorH > 0 ? offsetNow(anchorOff, saved, height, page.scrollHeight - aTop - height, bandOf(page)) : anchorOff)));
    return { y, anchored: !saved.anchorTail || y <= page.scrollHeight - page.clientHeight + 2 };
  }
  // In a verse's note ("study:matthew-16:27-v3") that is shut now: its verse, clear of the title band.
  const verse = /^(.+:\d+)-[sv]\d+$/.exec(String(anchorKey)), vTop = verse && anchorContentTop(el, verse[1]);
  if (vTop != null) return { y: orTop(Math.round(vTop - bandOf(/** @type {Element} */ (el)))), anchored: true };
  return { y: orTop(legacyY), anchored: false };
}

// The topmost reading-content element at/under the viewport top → { anchorKey,
// anchorOff }. anchorOff = px the viewport top sits below that element's top
// (sub-element precision; negative if the element starts just below the top,
// e.g. a study note occupies the very top). We BINARY-SEARCH the data-hl-key
// elements (verses / paragraphs — document-ordered, so vertically monotonic)
// for the first whose bottom is below the viewport top. elementFromPoint is NOT
// used: on the Matthew Study Bible the exact top pixel is often a study note or
// a sticky chapter-nav arrow (neither carries data-hl-key), so a point hit-test
// finds no anchor — the search finds the nearest verse regardless. Empty key on
// screens with no data-hl-key (Garden / Settings) → caller falls back to y/pct.
// Paragraphs inside a collapsed prophecy card (display:none) have an all-zero
// rect and no place in the order: a probe that lands on one steps to the next
// laid-out element (sweep mw13: read as 'above the viewport', they sent the
// search to the first paragraph after the card, far below the reader).
/** @param {any} el @returns {{ anchorKey: string | null, anchorOff: number, anchorH?: number, anchorTail?: number }} */
export function captureAnchor(el) {
  if (!el) return { anchorKey: null, anchorOff: 0 };
  var cRect = el.getBoundingClientRect();
  if (!cRect.height) return { anchorKey: null, anchorOff: 0 };
  var list = [...el.querySelectorAll(PLACES)].filter(unfolded);
  var n = list.length;
  if (!n) return { anchorKey: null, anchorOff: 0 };
  var top = cRect.top + 1;
  var lo = 0, hi = n - 1, found = -1, foundRect = null;
  while (lo <= hi) {
    var mid = (lo + hi) >> 1;
    var j = mid, r = list[j].getBoundingClientRect();
    while (!hasBox(r) && j < hi) { j++; r = list[j].getBoundingClientRect(); }
    if (!hasBox(r)) { hi = mid - 1; continue; } // mid..hi all hidden
    if (r.bottom > top) { found = j; foundRect = r; hi = mid - 1; }
    else { lo = j + 1; }
  }
  // Past the last one (the footnotes, Mark as read, the end of the page): by the last one, and what is left of the page.
  var past = found < 0;
  for (var k = n - 1; past && k >= 0 && !foundRect; k--) {
    var last = list[k].getBoundingClientRect();
    if (hasBox(last)) { found = k; foundRect = last; }
  }
  if (!foundRect) return { anchorKey: null, anchorOff: 0 };
  // Two rows of a list may share a name (two songs of one title), and a name two rows have finds the wrong one: the next.
  for (var own = found; !past && own < n && own < found + 9; own++) {
    var r2 = list[own].getBoundingClientRect();
    if (!hasBox(r2) || !onlyPlace(el, list[own])) continue;
    found = own; foundRect = r2;
    break;
  }
  if (!onlyPlace(el, list[found])) return { anchorKey: null, anchorOff: 0 };
  var at = { anchorKey: placeKey(list[found]), anchorOff: Math.round(cRect.top - foundRect.top), anchorH: Math.round(foundRect.height) };
  return past ? { ...at, anchorTail: Math.round(el.scrollHeight - el.scrollTop + cRect.top - foundRect.bottom) } : at;
}

/** Has he come to the end of the text at this place: is its last line on the screen, or above it? @param {any} el @param {number} y */
export function atTextEnd(el, y) {
  const end = el ? el.querySelector('.reading-end') : null;
  return !!end && end.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop <= y + el.clientHeight;
}

/**
 * Tell the column's own parts (the mini title band) that a restorer just put it at a place, so they draw for that
 * place in this frame rather than a frame late. Synchronous.
 * @param {Element | null} el
 */
export function announcePlaced(el) {
  try { if (el && typeof Event === 'function') el.dispatchEvent(new Event('vot:placed')); } catch (_e) { /* never block a restore */ }
}

/**
 * Tell the column, just before, that a sheet moves it to `y` only for as long as it is up (or back again): the place that is kept
 * stays the reader's own line until he scrolls (use-scroll-memory). No `y`: where the page stands now is his place. Synchronous.
 * @param {Element} el @param {number} [y]
 */
export function lendPlace(el, y) { el.dispatchEvent(new CustomEvent('vot:lent', { detail: y })); }

/**
 * Tell the column that the app itself is about to move it to a landing (a shared link's words, a search hit): what moves
 * now is not the reader reading down. Synchronous, just before the scroll, which may be a smooth one.
 * @param {Element | null | undefined} el  the landing, or anything in its column
 */
export function announceLanding(el) {
  try { const col = el && el.closest('.screen-scroll'); if (col) col.dispatchEvent(new CustomEvent('vot:landing', { detail: el })); } catch (_e) { /* never block a landing */ }
}
