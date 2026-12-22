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

/** The blocks a reader's place is found again by when the text was drawn anew: the reading text's own blocks. */
const BLOCKS = '[data-hl-key]';

/** @typedef {{ node: Text | Element, at: number, off: number }} Line  the character a line starts with (or a thing with no text), and how far below the scroller's top it sits */

/** The line that character `at` of a text stands on, or a thing's own box. @param {Text | Element} node @param {number} at @returns {DOMRect | undefined} */
function boxAt(node, at) {
  if (node.nodeType === 1) return /** @type {Element} */ (node).getBoundingClientRect();
  const range = node.ownerDocument.createRange();
  range.setStart(node, at);
  range.setEnd(node, /** @type {Text} */ (node).length);
  return [...range.getClientRects()].find((r) => r.height > 0);
}

/** What stands over the first lines of a column once its title has gone: the pinned "Back to" row and the title band. */
const OVER = '.back-hint-row:not(.at-head), .mini-title';

/** The first line of a column that shows: below its top, and below what stands over it.
 *  @param {Element} column @param {number} edge  the column's top @returns {Line | null} */
function firstLine(column, edge) {
  const top = Math.max(edge, ...[...column.querySelectorAll(OVER)].map((el) => el.getBoundingClientRect().bottom));
  let inside = column;
  for (;;) {
    let next = /** @type {Text | Element | null} */ (null);
    for (const n of inside.childNodes) {
      if (n.nodeType === 3 ? !/** @type {Text} */ (n).data.trim() : n.nodeType !== 1) continue;
      const box = n.nodeType === 1 ? /** @type {Element} */ (n).getBoundingClientRect() : [...rects(/** @type {Text} */ (n))].pop();
      if (!box || !(box.height > 0) || box.bottom <= top + 1) continue;
      if (n.nodeType === 1 && /fixed|sticky|absolute/.test(getComputedStyle(/** @type {Element} */ (n)).position)) continue;
      next = /** @type {Text | Element} */ (n);
      break;
    }
    if (!next) return inside === column ? null : { node: inside, at: 0, off: inside.getBoundingClientRect().top - edge };
    if (next.nodeType === 3) {
      let lo = 0, hi = /** @type {Text} */ (next).length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1, box = boxAt(next, mid);
        if (!box || box.bottom > top + 1) hi = mid; else lo = mid + 1;
      }
      const box = boxAt(next, lo);
      return box ? { node: next, at: lo, off: box.top - edge } : null;
    }
    inside = /** @type {Element} */ (next);
  }
}

/** @param {Text} text */
function rects(text) {
  const range = text.ownerDocument.createRange();
  range.selectNodeContents(text);
  return range.getClientRects();
}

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
    for (const el of column.querySelectorAll(BLOCKS)) if (el.getBoundingClientRect().height > 0) now.set(el.getAttribute('data-hl-key'), el);
    let i = keys.length - 1;
    while (i >= 0 && !now.has(keys[i])) i -= 1;
    if (i < 0) return;
    // The block itself is gone: the one before it, at the top.
    moved = /** @type {Element} */ (now.get(keys[i])).getBoundingClientRect().top - top - (i < keys.length - 1 ? 0 : off);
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
