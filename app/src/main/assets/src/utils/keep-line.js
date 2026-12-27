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

import { BLOCKS, firstLine, boxAt } from './page-line.js';

/** @typedef {import('./page-line.js').Line} Line */

/**
 * Where a column stands: its first line, and the blocks from its top down to that line (for a text drawn anew).
 * @param {any} column
 */
function placeOf(column) {
  if (!(column.scrollTop > 0)) return null;
  const top = column.getBoundingClientRect().top;
  const kept = column.votLine;
  const line = /** @type {Line | null} */ (kept && kept.node.isConnected && Math.abs(kept.y - column.scrollTop) < 1 ? kept : firstLine(column, top));
  /** @type {(string | null)[]} */
  const keys = [];
  let off = 0;
  for (const el of column.querySelectorAll(BLOCKS)) {
    const r = el.getBoundingClientRect();
    if (!(r.height > 0)) continue;
    keys.push(el.getAttribute('data-hl-key'));
    if (r.bottom > top) { off = r.top - top; break; }
  }
  return { column, line, keys, off };
}

/** Put a column back at its place after the change. @param {NonNullable<ReturnType<typeof placeOf>>} place */
function putBack({ column, line, keys, off }) {
  if (!column.isConnected) return;
  const top = column.getBoundingClientRect().top;
  let moved = 0;
  const box = line && line.node.isConnected ? boxAt(line.node, line.at) : undefined;
  if (line && box) moved = box.top - top - line.off;
  else {
    /** @type {Map<string | null, Element>} */
    const now = new Map();
    for (const el of column.querySelectorAll('[data-hl-key]:not([role="button"])')) {
      // Closed in with its section (an Answers topic's): that one's heading, over its button, stands for it.
      const at = el.closest('[hidden]')?.previousElementSibling?.previousElementSibling || el;
      if (at.getBoundingClientRect().height > 0) now.set(el.getAttribute('data-hl-key'), at);
    }
    const own = keys.at(-1), to = now.get(keys.filter((k) => now.has(k)).at(-1) ?? null);
    if (!to) return;
    // The block itself is gone: what stands for it, or the one before it, at the top.
    moved = to.getBoundingClientRect().top - top - (to.getAttribute('data-hl-key') === own ? off : 0);
  }
  if (Math.abs(moved) >= 1) column.scrollTop += moved;
  column.votLine = line && box ? { ...line, y: column.scrollTop } : null;
}

/**
 * Run `change` without moving the reader's line. With no column on the page (or nothing in it) it just runs.
 * @param {() => void} change  makes its change to the page before it returns (React state: inside flushSync)
 * @param {Document} [doc]
 */
export function keepReadersLine(change, doc = document) {
  const places = [...doc.querySelectorAll('.screen-scroll')].map(placeOf);
  change();
  for (const p of places) if (p) putBack(p);
}
