/* ═══════════════════════════════════════════════════════════════════════
   anchor-view — a container's text as the reader selected it (v05-02)
   ═══════════════════════════════════════════════════════════════════════
   An annotation's `text` is recorded by SelectionToolbar (hlDisplayText) out
   of this view (viewText): footnote digits and icon glyphs (the chrome below)
   left out, and a line break wherever the selection crosses from one DIV / P
   block into another or over a <br>. (The <br> since 2026-12-23: two lines of
   Words To Live By were kept as one word, "proceedsFrom". Marks from before
   are found all the same, resolveAnchor's last tier.)
   Its offsets are in container.textContent coordinates, chrome included.
   To re-find that text in a container, applyDOMHighlights needs the
   container's text in the SAME form, plus a map from each character of it
   back to a textContent offset. Pure DOM reading; no state.
   ═══════════════════════════════════════════════════════════════════════ */

import { resolveAnchor, resolveEdited } from './anchor-resolve.js';

/** Decoration inside reading text that is not reading text: footnote marker
    digits and the note / link / bookmark icon glyphs. One list for the
    recorder (SelectionToolbar) and the re-finder (applyDOMHighlights). */
export const ANNOTATION_CHROME = '.fn-ref, .hl-note-icon, .verse-link-icon, .inline-bookmark-icon, .inline-link-icon';

/**
 * @param {Node} n
 * @param {Element} container
 * @returns {boolean}
 */
function isAnnotationChrome(n, container) {
  var el = n.parentElement;
  while (el && el !== container) {
    if (el.matches && el.matches(ANNOTATION_CHROME)) return true;
    el = el.parentElement;
  }
  return false;
}

/**
 * The container's text in the form a mark records. `at[i]` is the textContent
 * offset of view character i; an inserted line break takes the offset of the
 * character after it.
 * @param {Element} container
 * @returns {{ text: string, at: number[] }}
 */
export function chromeAwareView(container) {
  var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  var parts = [], at = [], off = 0, prevBlock = /** @type {HTMLElement | null} */ (null), br = false;
  while (walker.nextNode()) {
    var n = walker.currentNode;
    if (n.nodeType !== 3) { br = br || n.nodeName === 'BR'; continue; }
    var t = n.textContent || '';
    if (!isAnnotationChrome(n, container)) {
      var block = n.parentElement;
      while (block && block !== container && block.tagName !== 'DIV' && block.tagName !== 'P') block = block.parentElement;
      if (prevBlock && (br || block !== prevBlock)) { parts.push('\n'); at.push(off); }
      prevBlock = block;
      br = false;
      parts.push(t);
      for (var k = 0; k < t.length; k++) at.push(off + k);
    }
    off += t.length;
  }
  return { text: parts.join(''), at: at };
}

/**
 * The first view index whose textContent offset is at or past `tcOffset`
 * (at.length when none is).
 * @param {number[]} at
 * @param {number} tcOffset
 * @returns {number}
 */
export function viewIndexOf(at, tcOffset) {
  var lo = 0, hi = at.length;
  while (lo < hi) {
    var mid = (lo + hi) >> 1;
    if (at[mid] < tcOffset) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/**
 * The words from one textContent offset to another, as a mark records them. A line break that stands before the
 * first of them is not theirs.
 * @param {{ text: string, at: number[] }} view - chromeAwareView(container)
 * @param {number} start
 * @param {number} end
 * @returns {string}
 */
export function viewText(view, start, end) {
  var from = viewIndexOf(view.at, start);
  while (from + 1 < view.at.length && view.at[from] === view.at[from + 1]) from++;
  return view.text.slice(from, viewIndexOf(view.at, end));
}

/**
 * Where a stored range's recorded words sit in the container now: the marks of
 * applyDOMHighlights, and the link and bookmark icons (W48). Words an edit
 * changed are followed too (resolveEdited), so a mark never ends inside a word.
 * `start`/`end` are the textContent offsets it was made at, `text` the words in
 * hlDisplayText's form. Returns textContent offsets, or null when there are no
 * words or they are nowhere (the caller keeps the stored offsets).
 * @param {{ text: string, at: number[] }} view - chromeAwareView(container)
 * @param {number} start
 * @param {number} end
 * @param {unknown} text
 * @returns {{ start: number, end: number } | null}
 */
export function refindRange(view, start, end, text) {
  if (typeof text !== 'string' || !text) return null;
  var was = { start: viewIndexOf(view.at, start), end: viewIndexOf(view.at, end), text: text };
  var r = resolveAnchor(view.text, was) || resolveEdited(view.text, was);
  if (!r || !(r.end > r.start)) return null;
  return { start: view.at[r.start], end: view.at[r.end - 1] + 1 };
}
