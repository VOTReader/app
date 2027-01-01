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
   text before it.

   12-22, the place kept: it is the LINE that stays, by its first character, not the top of its block: a letter's block
   can be longer than the screen, and past the last block (the footnotes, Mark as read) there is none. And every column
   on the page keeps its own: the one read is not the document's first (the strip has the page before it there), and the
   pages beside it are at a place too. A step back (A+ then A-) goes by the line of the first step, kept on the column
   for as long as the reader has not scrolled, so it ends where it began, at the very end of a page as well.
   ═══════════════════════════════════════════════════════════════════════ */

import { BLOCKS, blockOf, firstLine, lineNow, showsFrom, boxAt } from './page-line.js';

/** @typedef {import('./page-line.js').Line} Line */

/**
 * Where a column stands: its first line, and the blocks from its top down to that line (for a text drawn anew).
 * @param {any} column
 */
function placeOf(column) {
  if (!(column.scrollTop > 0)) return null;
  const { top, bottom } = column.getBoundingClientRect();
  const kept = column.votLine;
  const line = /** @type {Line | null} */ (kept && kept.node.isConnected && Math.abs(kept.y - column.scrollTop) < 1 ? kept : firstLine(column, top));
  /** @type {(string | null)[]} */
  const keys = [];
  let off = showsFrom(column, top) - top;
  for (const el of column.querySelectorAll(BLOCKS)) {
    const r = el.getBoundingClientRect();
    if (!(r.height > 0)) continue;
    if (keys.length && r.top >= bottom) break;   // the next text, below the screen: he is in a long note under the last one
    keys.push(el.getAttribute('data-hl-key'));
    if (r.bottom > top) { off = r.top - top; break; }
  }
  const own = line && blockOf(line);
  return { column, line, text: line && line.node.nodeType === 3 ? /** @type {Text} */ (line.node).data : null, keys, off, at: own ? own.at : 0, said: own ? own.block.textContent : null, key: own ? own.block.getAttribute('data-hl-key') : null };
}

/** Put a column back at its place after the change. @param {NonNullable<ReturnType<typeof placeOf>>} place */
function putBack({ column, line, text, keys, off, at, said, key }) {
  if (!column.isConnected) return;
  const top = column.getBoundingClientRect().top;
  let moved = 0;
  // Other words in its place (another Bible's): its verse goes by the verse, not by a character of it.
  let box = line && line.node.isConnected && (text == null || /** @type {Text} */ (line.node).data === text) ? boxAt(line.node, line.at) : undefined;
  // The same words drawn anew (one Bible where there were two): the line by its character all the same.
  const again = !box && said != null && [...column.querySelectorAll(BLOCKS)].find((el) => el.getAttribute('data-hl-key') === key && el.textContent === said && el.getBoundingClientRect().height > 0);
  if (again) box = lineNow(again, at);
  if (line && box) moved = box.top - top - line.off;
  else {
    /** @type {Map<string | null, Element>} */
    const now = new Map();
    for (const el of column.querySelectorAll(BLOCKS)) if (el.getBoundingClientRect().height > 0) now.set(el.getAttribute('data-hl-key'), el);
    let i = keys.length - 1;
    // Closed in with its section (an Answers topic's): that one's heading, over its button.
    const shut = [...column.querySelectorAll('[hidden] > [data-hl-key]')].find((el) => el.getAttribute('data-hl-key') === keys[i]);
    let to = shut && shut.parentElement.previousElementSibling && shut.parentElement.previousElementSibling.previousElementSibling;
    if (!to) {
      while (i >= 0 && !now.has(keys[i])) i -= 1;
      if (i < 0) return;
      to = /** @type {Element} */ (now.get(keys[i]));
    }
    // The block itself is gone: what stands for it, or the one before it, at the top.
    moved = to.getBoundingClientRect().top - top - (shut ? 0 : i < keys.length - 1 ? showsFrom(column, top) - top : off);
  }
  if (Math.abs(moved) >= 1) column.scrollTop += moved;
  column.votLine = line && box ? { ...line, y: column.scrollTop } : null;
}

/** Notes the reader's line; what it returns puts it there again, once the page has changed. @returns {() => void} */
export function holdReadersLine() {
  const places = [...document.querySelectorAll('.screen-scroll')].map(placeOf);
  return () => { for (const p of places) if (p) putBack(p); };
}

/**
 * Run `change` without moving the reader's line. With no column on the page (or nothing in it) it just runs.
 * @param {() => void} change  makes its change to the page before it returns (React state: inside flushSync)
 */
export function keepReadersLine(change) {
  const putItBack = holdReadersLine();
  change();
  putItBack();
}
