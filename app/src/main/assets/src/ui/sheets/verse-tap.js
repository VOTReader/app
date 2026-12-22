// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   verse-tap — the verse under a tap (2026-12-22)
   ═══════════════════════════════════════════════════════════════════════
   A tap on a verse did nothing: everything a verse gives (a highlight, a note, Copy, Share, the verses related to it)
   was behind a hold, which nobody finds who is not told. A tap now chooses the whole verse and raises the same sheet a
   hold does (SelectionToolbar); a hold still chooses words.

   verseAt says which verse a tap is on. What a tap already does stays as it was: a link, a footnote's number, a note's
   icon, a mark on some of the words, and, while the chapter is read aloud, the voice's jump to the words tapped
   (ReadAlongHighlight.jsx, which marks that click handled). The verse's own number always chooses it.
   ═══════════════════════════════════════════════════════════════════════ */

import { isVerseKey } from '../../utils/passage-copy.js';
import { OFF_PAGE } from '../../utils/reading-range.js';
import { caretAt } from './selection-drag.js';

/** What answers a tap itself. */
const OWN_TAP = 'a, button, input, textarea, select, summary, label, [role="button"], [role="link"], [role="dialog"], .fn-ref, .letter-link-ref, .inline-scrip-ref, .scripture-ref, .verse-link-icon, .inline-bookmark-icon, .hl-note-icon';
/** The words of a verse stand in one of these, with its number beside them (BibleChapterView, ChapterView). */
const VERSE = '.verse, .verse-line';
const VERSES = '.verses-block, .verses-inline';
/** Between two lines the tap lands on the block behind them: it means the words this near (CSS px). */
const NEAR_X = 24, NEAR_Y = 20;

/** @param {Element | null} el @returns {HTMLElement | null} */
function verseBlock(el) {
  const own = el && el.closest('[data-hl-key]');
  const at = own || (el && el.closest(VERSE) ? /** @type {Element} */ (el.closest(VERSE)).querySelector('[data-hl-key]') : null);
  if (!at || !isVerseKey(at.getAttribute('data-hl-key') || '')) return null;
  return at.closest('.screen-scroll') && !at.closest(OFF_PAGE) ? /** @type {HTMLElement} */ (at) : null;
}

/** The verse a tap at (x, y) is on, or null: the page's edge, a heading, a control.
 *  @param {EventTarget | null} target @param {number} x @param {number} y @returns {HTMLElement | null} */
export function verseAt(target, x, y) {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!el || el.closest(OWN_TAP)) return null;
  const on = verseBlock(el);
  if (on || !el.closest(VERSES)) return on;
  const caret = caretAt(document, x, y);
  if (!caret || caret.node.nodeType !== 3) return null;
  const r = document.createRange();
  const end = (caret.node.textContent || '').length;
  r.setStart(caret.node, Math.max(0, Math.min(caret.offset, end - 1)));
  r.setEnd(caret.node, Math.min(end, r.startOffset + 1));
  const b = r.getBoundingClientRect();
  const dx = Math.max(b.left - x, x - b.right, 0), dy = Math.max(b.top - y, y - b.bottom, 0);
  return dx <= NEAR_X && dy <= NEAR_Y ? verseBlock(caret.node.parentElement) : null;
}

const WORD = /[\p{L}\p{N}]/u;

/** The verses a mark covers whole, first to last, when the mark is on nothing else; null for a mark on some of the words.
 *  A tap on such a mark is a tap on its verses: the sheet then says which, with the mark's colour and Remove.
 *  @param {string} groupId @returns {HTMLElement[] | null} */
export function versesOfMark(groupId) {
  /** @type {HTMLElement[]} */
  const out = [];
  for (const { key, ann } of AnnotationStore.getByGroup(groupId) || []) {
    const el = isVerseKey(key) ? [...document.querySelectorAll('[data-hl-key="' + CSS.escape(key) + '"]')].find((e) => !e.closest(OFF_PAGE) && !e.matches('.hl-note-icon')) : null;
    const text = el ? el.textContent || '' : '';
    if (!el || WORD.test(text.slice(0, ann.start) + text.slice(ann.end))) return null;
    out.push(/** @type {HTMLElement} */ (el));
  }
  return out.length ? out.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)) : null;
}
