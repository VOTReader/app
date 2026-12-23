// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   verse-tap — the verse under a tap (2026-12-22)
   ═══════════════════════════════════════════════════════════════════════
   A tap on a verse did nothing: everything a verse gives (a highlight, a note, Copy, Share, the verses related to it)
   was behind a hold, which nobody finds who is not told. A tap now chooses the whole verse and raises the same sheet a
   hold does (SelectionToolbar); a hold still chooses words.

   verseAt says which verse a tap is on: its words or its number, not the page's edge, the room after a verse's last word
   or the gap between two. What a tap already does stays as it was: a link, a footnote's number, a note's icon, a mark
   on some of the words, and, while the chapter is read aloud, the voice's jump to the words tapped
   (ReadAlongHighlight.jsx, which marks that click handled).

   NOBODY GETS IT BY ACCIDENT (Corbin 12-22): the finger that stops a rolling page, a thumb resting on it and a second
   finger choose nothing (SelectionToolbar's `refusedAt`), and who reads with a finger on the words turns it off in
   Settings, Reading ("Tap a verse to open it"). A hold is the same either way.
   ═══════════════════════════════════════════════════════════════════════ */

import { isVerseKey } from '../../utils/passage-copy.js';
import { OFF_PAGE } from '../../utils/reading-range.js';
import { choosePassages } from '../../utils/passage-pick.js';
import { caretAt } from './selection-drag.js';
import { nearestWordRange } from './selection-word.js';

/** What answers a tap itself. */
const OWN_TAP = 'a, button, input, textarea, select, summary, label, [role="button"], [role="link"], [role="dialog"], .fn-ref, .letter-link-ref, .inline-scrip-ref, .scripture-ref, .verse-link-icon, .inline-bookmark-icon, .hl-note-icon';
/** The words of a verse stand in one of these, with its number beside them (BibleChapterView, ChapterView). */
const VERSE = '.verse, .verse-line';
const VERSES = '.verses-block, .verses-inline';
/** How far off the end of a line, and off the small number, a finger still means them (CSS px). */
const EDGE = 10;

/** The page moved this lately (ms): the finger that lands stops it, or set out to before it had stopped (S22, 12-22: Chrome
 *  sends no click for a finger on a fast roll, and one for the roll's last, slow second). */
export const ROLLING_MS = 350;
/** A finger down longer than this (ms) was resting, not tapping. */
export const TAP_MS = 300;

/** The reader's own choice (Settings, Reading). On until it is turned off. */
export function tapOpensVerse() {
  try {
    const s = typeof StateStore !== 'undefined' && StateStore ? StateStore.get() : null;
    return !(s && s.settings && s.settings.tapVerse === false);
  } catch (_e) { return true; }
}

/** @param {Element | null} el @returns {HTMLElement | null} */
function verseBlock(el) {
  const own = el && el.closest('[data-hl-key]');
  const at = own || (el && el.closest(VERSE) ? /** @type {Element} */ (el.closest(VERSE)).querySelector('[data-hl-key]') : null);
  if (!at || !isVerseKey(at.getAttribute('data-hl-key') || '')) return null;
  return at.closest('.screen-scroll') && !at.closest(OFF_PAGE) ? /** @type {HTMLElement} */ (at) : null;
}

/** Whether (x, y) is on the verse's words or its number: on a line of them, or between two of its lines.
 *  @param {HTMLElement} words @param {number} x @param {number} y */
function onVerse(words, x, y) {
  const all = document.createRange();
  all.selectNodeContents(words);
  const lines = typeof all.getClientRects === 'function' ? [...all.getClientRects()] : [];
  if (!lines.length) return true;   // no layout to ask
  const pitch = parseFloat(getComputedStyle(words).lineHeight) || 0;
  const box = words.closest(VERSE), num = box && box.querySelector('.verse-num');
  const near = (/** @type {DOMRect} */ r, /** @type {number} */ dy) => x >= r.left - EDGE && x <= r.right + EDGE && y >= r.top - dy && y <= r.bottom + dy;
  return lines.some((r) => near(r, Math.max(1, (pitch - r.height) / 2))) || (!!num && [...num.getClientRects()].some((r) => near(r, EDGE)));
}

/** The verse a tap at (x, y) is on, or null: the page's edge, the gap between two verses, a heading, a control.
 *  @param {EventTarget | null} target @param {number} x @param {number} y @returns {HTMLElement | null} */
export function verseAt(target, x, y) {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!el || el.closest(OWN_TAP)) return null;
  let on = verseBlock(el);
  // Between two lines of a verse that runs on in its paragraph the tap lands on the block behind them.
  if (!on && el.closest(VERSES)) {
    const caret = caretAt(document, x, y);
    on = caret && caret.node.nodeType === 3 ? verseBlock(caret.node.parentElement) : null;
  }
  return on && onVerse(on, x, y) ? on : null;
}

/** A hold between two lines, where Chrome finds no word and chooses none. TalkBack presses a verse at its middle, which is
 *  such a gap for every second one (S22, 12-23: 17 of John 3's 36 verses said nothing to a hold). A verse is chosen whole, as
 *  by a tap: words a script chose have no handles to go on with. Elsewhere a block can be screens long: the word there.
 *  @param {EventTarget | null} target @param {number} x @param {number} y @returns {boolean} whether words are chosen */
export function holdBetweenLines(target, x, y) {
  const verse = verseAt(target, x, y);
  if (verse) { choosePassages([verse]); return true; }
  const block = target instanceof Element && !target.closest(OWN_TAP) ? /** @type {HTMLElement | null} */ (target.closest('.screen-scroll [data-hl-key]')) : null;
  const caret = block && !block.closest(OFF_PAGE) && onVerse(block, x, y) ? caretAt(document, x, y) : null;
  const sel = window.getSelection();
  if (!block || !caret || !sel || caret.node.nodeType !== 3 || !block.contains(caret.node)) return false;
  const r = document.createRange();
  r.setStart(caret.node, caret.offset);
  const word = nearestWordRange(r);
  if (!word) return false;
  sel.removeAllRanges();
  sel.addRange(word);
  return true;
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
