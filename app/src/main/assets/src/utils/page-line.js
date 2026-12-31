/* ═══════════════════════════════════════════════════════════════════════
   page-line — the line at the top of a page, by its first character (12-22)
   ═══════════════════════════════════════════════════════════════════════
   A reader is at a line, and a line is found again by a character of it whatever the text size, the font or the width
   of the page has become; a paragraph can be longer than the screen. Two things go by it: a change made under his eyes
   (utils/keep-line.js) and a saved place (utils/scroll-place.js, hooks/use-scroll-memory.js).
   ═══════════════════════════════════════════════════════════════════════ */

/** The blocks of a reading text, each by its own key. A note's or a bookmark's icon inside one carries the key too, and is a
 *  button: a place kept by the icon came back the height of its paragraph away. What stands in a closed section of an Answers
 *  topic (hidden="until-found") has a box as if it were open, on top of what comes after it. */
export const BLOCKS = '[data-hl-key]:not([role="button"], [hidden] *)';

/** Words in a section he has folded (hidden="until-found", an Answers topic) have a box all the same, over what follows them:
 *  no place of his. @param {Element} el */
export const unfolded = (el) => !el.closest('[hidden]');

/** @typedef {{ node: Text | Element, at: number, off: number }} Line  the character a line starts with (or a thing with no text), and how far below the scroller's top it sits */

/** The line that character `at` of a text stands on, or a thing's own box. @param {Text | Element} node @param {number} at @returns {DOMRect | undefined} */
export function boxAt(node, at) {
  if (node.nodeType === 1) return /** @type {Element} */ (node).getBoundingClientRect();
  const range = node.ownerDocument.createRange();
  range.setStart(node, at);
  range.setEnd(node, /** @type {Text} */ (node).length);
  return [...range.getClientRects()].find((r) => r.height > 0);
}

/** What stands over the first lines of a column once its title has gone: the pinned "Back to" row and the title band. */
const OVER = '.back-hint-row:not(.at-head), .mini-title';

/** An empty line between two others: it has no character to be found again by. @param {Node} n @returns {boolean} */
const emptyLine = (n) => n.nodeName === 'BR' || (n.childNodes.length > 0 && [...n.childNodes].every(emptyLine));

/** Where a column's lines begin to show: below its top, and below what stands over it. @param {Element} column @param {number} edge  the column's top */
export const showsFrom = (column, edge) => Math.max(edge, ...[...column.querySelectorAll(OVER)].map((el) => el.getBoundingClientRect().bottom));

/** The first line of a column that shows. @param {Element} column @param {number} edge  the column's top @returns {Line | null} */
export function firstLine(column, edge) {
  const top = showsFrom(column, edge);
  let inside = column;
  for (;;) {
    let next = /** @type {Text | Element | null} */ (null);
    for (const n of inside.childNodes) {
      if (n.nodeType === 3 ? !/** @type {Text} */ (n).data.trim() : n.nodeType !== 1 || emptyLine(n)) continue;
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
 * A line as a saved place keeps it: its paragraph's key, the character of the paragraph's text it starts with, how far below
 * the column's top it sits, and 1: kept in the text of today (one without it is older than the studies set right in corpus 90,
 * and scroll-place.js looks where its words went). Null when it stands in no paragraph (the footnotes, Mark as read).
 * @param {Element} column @param {number} edge @returns {[string, number, number, 1] | null}
 */
export function lineToKeep(column, edge) {
  const line = firstLine(column, edge);
  const block = line && line.node.nodeType === 3 && /** @type {Element} */ (line.node.parentElement).closest('[data-hl-key]');
  if (!line || !block) return null;
  let at = line.at;
  for (const t of textsOf(block)) { if (t === line.node) break; at += t.length; }
  return [String(block.getAttribute('data-hl-key')), at, Math.round(line.off), 1];
}

/** Where a kept line stands on screen now, in its paragraph as it is now. @param {Element} block @param {number} at @returns {DOMRect | undefined} */
export function lineNow(block, at) {
  let left = at;
  for (const t of textsOf(block)) { if (left < t.length) return boxAt(t, left); left -= t.length; }
  return undefined;
}

/** @param {Element} block @returns {Generator<Text>} */
function* textsOf(block) {
  const walk = block.ownerDocument.createTreeWalker(block, 4);   // 4: the text nodes
  while (walk.nextNode()) yield /** @type {Text} */ (walk.currentNode);
}
