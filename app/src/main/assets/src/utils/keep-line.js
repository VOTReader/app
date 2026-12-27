/* ═══════════════════════════════════════════════════════════════════════
   keep-line — a change to the page keeps the reader's line (U10.1)
   ═══════════════════════════════════════════════════════════════════════
   UX wave 3 (2026-10-22): A+ kept the same scrollTop, so the line being read
   jumped 286 px down the screen. keepReadersLine(change) notes the first line
   on screen and how far it sits from the scroller's top, runs the change (the
   --font-scale write), then scrolls so that line sits there again. Layout is
   read straight after the change, so nothing paints in between.

   12-22: the Matthew Study Bible's notes switch uses it too (ModeToggle.jsx), from deep in a chapter. That change draws
   the verses anew, so the line's block is found again by its key; a study note that went with it gives its place to the
   text before it. Where its section is folded now (an Answers topic, its details come in), the next line on his screen
   that is not stays where it was: a shared passage went off it (12-27).

   12-22, the place kept: it is the LINE that stays, by its first character, not the top of its block: a letter's block
   can be longer than the screen, and past the last block (the footnotes, Mark as read) there is none. And every column
   on the page keeps its own: the one read is not the document's first (the strip has the page before it there), and the
   pages beside it are at a place too. A step back (A+ then A-) goes by the line of the first step, kept on the column
   for as long as the reader has not scrolled, so it ends where it began, at the very end of a page as well.
   ═══════════════════════════════════════════════════════════════════════ */

import { BLOCKS, unfolded, firstLine, showsFrom, boxAt } from './page-line.js';

/** @typedef {import('./page-line.js').Line} Line */

/** @param {Element} el */
const drawn = (el) => el.getBoundingClientRect().height > 0 && unfolded(el);

/**
 * Where a column stands: its first line, and for a text drawn anew the blocks above that line and those on the screen from it on.
 * @param {any} column
 */
function placeOf(column) {
  if (!(column.scrollTop > 0)) return null;
  const { top, bottom } = column.getBoundingClientRect();
  const kept = column.votLine;
  const line = /** @type {Line | null} */ (kept && kept.node.isConnected && Math.abs(kept.y - column.scrollTop) < 1 ? kept : firstLine(column, top));
  /** @type {(string | null)[]} */
  const above = [];
  /** @type {[string | null, number][]} */
  const seen = [];
  for (const el of column.querySelectorAll(BLOCKS)) {
    if (!drawn(el)) continue;
    const r = el.getBoundingClientRect(), key = el.getAttribute('data-hl-key');
    if ((seen.length || above.length) && r.top >= bottom) break;
    if (r.bottom > top) seen.push([key, r.top - top]);
    else if (!seen.length) above.push(key);
  }
  return { column, line, above, seen };
}

/** Put a column back at its place after the change. @param {NonNullable<ReturnType<typeof placeOf>>} place */
function putBack({ column, line, above, seen }) {
  if (!column.isConnected) return;
  const top = column.getBoundingClientRect().top;
  let moved = 0;
  const box = line && line.node.isConnected ? boxAt(line.node, line.at) : undefined;
  if (line && box) moved = box.top - top - line.off;
  else {
    /** @type {Map<string | null, Element>} */
    const now = new Map();
    const folded = new Set();
    for (const el of column.querySelectorAll(BLOCKS)) { const key = el.getAttribute('data-hl-key'); if (drawn(el)) now.set(key, el); else folded.add(key); }
    // His own block; folded away, the next one on his screen that is not. Gone: the one before it, at the top.
    let held = seen.find(([key], i) => now.has(key) && (!i || folded.has(seen[0][0])));
    for (let i = above.length; !held && i--;) if (now.has(above[i])) held = [above[i], showsFrom(column, top) - top];
    if (!held) return;
    moved = /** @type {Element} */ (now.get(held[0])).getBoundingClientRect().top - top - held[1];
  }
  if (Math.abs(moved) >= 1) column.scrollTop += moved;
  column.votLine = line && box ? { ...line, y: column.scrollTop } : null;
}

/** Notes the reader's line; what it returns puts it there again, once the page has changed. @param {Document} [doc] */
export function holdReadersLine(doc = document) {
  const places = [...doc.querySelectorAll('.screen-scroll')].map(placeOf);
  return () => { for (const p of places) if (p) putBack(p); };
}

/**
 * Run `change` without moving the reader's line. With no column on the page (or nothing in it) it just runs.
 * @param {() => void} change  makes its change to the page before it returns (React state: inside flushSync)
 * @param {Document} [doc]
 */
export function keepReadersLine(change, doc = document) {
  const putItBack = holdReadersLine(doc);
  change();
  putItBack();
}
