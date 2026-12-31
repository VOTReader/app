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
import { OFF_PAGE, fromFirstWord } from '../../utils/reading-range.js';
import { choosePassages } from '../../utils/passage-pick.js';
import { keyedBlock, marksAt } from '../../renderer/mark-keys.js';
import { caretAt } from './selection-drag.js';
import { nearestWordRange } from './selection-word.js';

/** What answers a tap itself. */
const OWN_TAP = 'a, button, input, textarea, select, summary, label, [role="button"], [role="link"], [role="dialog"], .fn-ref, .letter-link-ref, .inline-scrip-ref, .scripture-ref, .verse-link-icon, .hl-note-icon';
/** The words of a verse stand in one of these, with its number beside them (BibleChapterView, ChapterView). */
const VERSE = '.verse';
const VERSES = '.verses-block';
/** How far off the end of a line, and off the small number, a finger still means them (CSS px). */
const EDGE = 10;
/** ... and off the very middle of a verse, a press still is TalkBack's (verseHeld). A finger hardly ever meets it. */
const MIDDLE = 1.5;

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

/** lw-check-6: the verse (or reading block) a selection starts in. The toolbar goes with the selection as its Note or
 *  Link sheet opens; the sheet's focus trap gives focus back here, not to <body> (TalkBack said only "Webview").
 *  So does a note's sheet, whose sign goes with the note deleted there.
 *  @param {any} info selInfo @returns {HTMLElement | null} */
export function selectionPlace(info) {
  if (!info || typeof document === 'undefined') return null;
  const c = info.hlKey
    ? keyedBlock(document, info.hlKey)
    : info.multiSpans && info.multiSpans[0].container;
  return c ? /** @type {HTMLElement} */ (c.closest('.verse') || c) : null;
}

/** Where a range stands on the screen, line by line. @param {Range} r @returns {DOMRect[]} */
const boxesOf = (r) => (typeof r.getClientRects === 'function' ? [...r.getClientRects()] : []);

/** Whether (x, y) is on the verse's words or its number: on a line of them, or between two of its lines.
 *  @param {HTMLElement} words @param {number} x @param {number} y @param {boolean} [beside] the blank beside a line counts too */
function onVerse(words, x, y, beside = false) {
  const all = document.createRange();
  all.selectNodeContents(words);
  const lines = boxesOf(all);
  if (!lines.length) return true;   // no layout to ask
  // The small "NKJV" before a verse the chosen Bible lacks is drawn by the style sheet: in the block's first line, not in the range.
  if (words.closest('.is-lent')) lines.push(words.getClientRects()[0]);
  const pitch = parseFloat(getComputedStyle(words).lineHeight) || 0;
  const box = words.closest(VERSE), num = box && box.querySelector('.verse-num');
  const whole = beside ? words.getBoundingClientRect() : null;
  const near = (/** @type {DOMRect} */ r, /** @type {number} */ dy) => x >= (whole || r).left - EDGE && x <= (whole || r).right + EDGE && y >= r.top - dy && y <= r.bottom + dy;
  return lines.some((r) => near(r, Math.max(1, (pitch - r.height) / 2))) || (!!num && [...num.getClientRects()].some((r) => near(r, EDGE)));
}

/** The verse a tap at (x, y) is on, or null: the page's edge, the gap between two verses, a heading, a control.
 *  @param {EventTarget | null} target @param {number} x @param {number} y @param {boolean} [beside] see onVerse
 *  @returns {HTMLElement | null} */
export function verseAt(target, x, y, beside = false) {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!el || el.closest(OWN_TAP)) return null;
  let on = verseBlock(el);
  // Between two lines of a verse that runs on in its paragraph the tap lands on the block behind them.
  if (!on && el.closest(VERSES)) {
    const caret = caretAt(document, x, y);
    on = caret && caret.node.nodeType === 3 ? verseBlock(caret.node.parentElement) : null;
  }
  return on && onVerse(on, x, y, beside) ? on : null;
}

/** The verse a press on its very middle means whole: that is TalkBack's (a double tap and hold; Chrome 133: to the pixel), and
 *  Chrome finds no word there for one verse in four. Under a short last line the middle is in the blank beside it. A finger
 *  anywhere else means a word.
 *  @param {EventTarget | null} target @param {number} x @param {number} y */
function verseHeld(target, x, y) {
  const verse = verseAt(target, x, y, true);
  return verse && [verse, verse.closest(VERSE)].some((el) => {
    const r = el && el.getBoundingClientRect();
    return !!r && Math.abs(x - (r.left + r.right) / 2) <= MIDDLE && Math.abs(y - (r.top + r.bottom) / 2) <= MIDDLE;
  }) ? verse : null;
}

/** The word a hold at (x, y) means, on a line, between two, or in the blank beside one (its last word, as Chrome has it where
 *  the line ends in no comma or stop). `aim`: a place in it where Chrome finds it, when it would not at (x, y) itself: Chrome
 *  goes by the place between two letters nearest the finger, and chooses nothing where a word ends there, and now and then
 *  between two lines (hold-aim.js).
 *  @param {EventTarget | null} target @param {number} x @param {number} y
 *  @returns {{ node: Text, range: Range, aim: { x: number, y: number } | null } | null} */
export function wordHeld(target, x, y) {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  if (!el || el.closest(OWN_TAP) || !el.closest('.screen-scroll') || verseHeld(el, x, y)) return null;
  const caret = caretAt(document, x, y);
  if (!caret || caret.node.nodeType !== 3) return null;
  const near = /** @type {Element} */ (caret.node.parentElement);
  const block = /** @type {HTMLElement | null} */ (near.closest('.screen-scroll [data-hl-key]'));
  if (!block || block.closest(OFF_PAGE) || !onVerse(block, x, y, true)) return null;
  const at = document.createRange(), all = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const word = (/** @type {Node | null} */ n, /** @type {number} */ offset) => {
    if (!n || /** @type {Element} */ (n.parentElement).closest(OWN_TAP)) return null;
    at.setStart(n, offset); at.collapse(true);
    return nearestWordRange(at);
  };
  // Beside a footnote's number the nearest place is in the number, or in the dots after it: the word is the one before, or after.
  const by = (/** @type {'previousNode' | 'nextNode'} */ way) => {
    all.currentNode = caret.node;
    for (let n = all[way](), k = 0; n && k < 3; n = all[way](), k++) { const w = word(n, way === 'nextNode' ? 0 : /** @type {Text} */ (n).data.length); if (w) return w; }
    return null;
  };
  const range = word(caret.node, caret.offset) || by('previousNode') || by('nextNode');
  if (!range) return null;
  const node = /** @type {Text} */ (range.startContainer), offset = node === caret.node ? caret.offset : range.endOffset, on = /** @type {Element} */ (node.parentElement);
  // The letter of it nearest the finger; one drawn over another (a Hebrew vowel) has no width of its own.
  const inWord = offset >= range.startOffset && offset < range.endOffset;
  let i = Math.min(Math.max(offset, range.startOffset), range.endOffset - 1), r = /** @type {DOMRect | undefined} */ (undefined);
  for (; i >= range.startOffset && !(r && r.width); i--) { at.setStart(node, i); at.setEnd(node, i + 1); r = boxesOf(at)[0]; }
  if (!r || !r.width || (inWord && y > r.top + 1 && y < r.bottom - 1)) return { node, range, aim: null };
  return { node, range, aim: { x: r.left + r.width * (getComputedStyle(on).direction === 'rtl' ? 0.75 : 0.25), y: (r.top + r.bottom) / 2 } };
}

/** A hold Chrome chose nothing for: the word there, or the verse (above, or on its number), by the page's own hand.
 *  @param {EventTarget | null} target @param {number} x @param {number} y @returns {boolean} whether words are chosen */
export function holdBetweenLines(target, x, y) {
  const held = wordHeld(target, x, y), verse = held ? null : verseHeld(target, x, y) || verseAt(target, x, y), sel = window.getSelection();
  if (verse) { choosePassages([verse]); return true; }
  if (!held || !sel) return false;
  sel.removeAllRanges();
  sel.addRange(held.range);
  return true;
}

const WORD = /[\p{L}\p{N}]/u;
/** Whether these are all the words of a block (a psalm's title is over them, no part). @param {Element | null} el
 *  @param {string} text its textContent @param {number} start @param {number} end */
export function allWords(el, text, start, end) {
  const own = document.createRange();
  if (el) { own.selectNodeContents(el); fromFirstWord(own, el); }
  return !WORD.test(text.slice(-String(own).length, start) + text.slice(end));
}

/** The marks on a block, each where this page draws it: a record has its place in the Bible it was made in, and another has other
 *  words there (annotation-engine.jsx). `apart`: made on the whole verse in another Bible, and drawn over the whole of it here;
 *  `dotted`: as a line under it, the mark being on some of the verse's words. Of several such lines the last one made shows, and answers,
 *  after every mark that is painted.
 *  @param {Element | null} block @param {any[]} marks */
export function marksOn(block, marks) {
  // A letter has the same words for everyone, so a mark stands where it was kept. (Drawn, it ends a character early before a
  // footnote's number, which no mark is drawn on.)
  if (!block || block.hasAttribute('data-hl-dom')) return marks;
  const line = marks.length ? [...block.querySelectorAll('.hl-approx')].pop() : null;
  return marks.flatMap((h) => {
    const drawn = [...block.querySelectorAll('mark[data-hl-id="' + CSS.escape(h.id) + '"]')];
    if (!drawn.length) return h;
    const dotted = drawn[0].matches('.hl-approx'), r = document.createRange();
    if (dotted && line && line.getAttribute('data-hl-id') !== h.id) return [];
    r.setStart(block, 0); r.setEndBefore(drawn[0]);
    const start = String(r).length;
    r.setEndAfter(drawn[drawn.length - 1]);
    return { ...h, start, end: String(r).length, dotted, apart: drawn[0].matches('.hl-whole') };
  }).sort((a, b) => Number(!!a.dotted) - Number(!!b.dotted));
}

/** Every mark on a block, where it is drawn. @param {any} block @param {string} key its own @returns {any[]} */
export const marksDrawn = (block, key) => marksOn(block, marksAt(block, key));

/** A verse's words on the page. @param {string} key @returns {HTMLElement | null | undefined} */
const verseOn = (key) => (isVerseKey(key) ? /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-hl-key="' + CSS.escape(key) + '"]')]).find((e) => !e.closest(OFF_PAGE) && !e.matches('.hl-note-icon')) : null);

/** The marks as this page draws them, for what a question says of them (mark-overlap.js uncoveredLine): kept in two Bibles, two marks
 *  can have one place by their numbers and lie apart here, or the other way about. The dotted lines under a verse are all in one
 *  place, which no painted mark has. Off the page, a mark is where it is kept. */
export const marksHere = {
  /** @param {string} key @returns {any[]} */
  get(key) {
    const all = AnnotationStore.get(key), el = verseOn(key), drawn = el ? marksOn(el, all) : all;
    return all.map((ann) => drawn.find((h) => h.id === ann.id && !h.dotted) || { ...ann, start: 1e6, end: 1e6 + 1 });
  },
  /** @param {{ key: string, ann: any }[]} segs */
  of: (segs) => segs.map(({ key, ann }) => ({ key, ann: marksHere.get(key).find((h) => h.id === ann.id) || ann })),
  /** @param {string} groupId */
  getByGroup: (groupId) => marksHere.of(AnnotationStore.getByGroup(groupId)),
};

/** The verses a mark covers whole, first to last, when the mark is on nothing else; null for a mark on some of the words.
 *  A tap on such a mark is a tap on its verses: the sheet then says which, with the mark's colour and Remove.
 *  @param {string} groupId @returns {HTMLElement[] | null} */
export function versesOfMark(groupId) {
  /** @type {HTMLElement[]} */
  const out = [];
  const parts = AnnotationStore.getByGroup(groupId) || [];
  for (const { key, ann } of parts) {
    const el = verseOn(key);
    const [h] = el ? marksOn(el, [ann]) : [];
    // A passage that is on some words of a verse (a dotted line here) is not a mark on whole verses.
    if (!el || !h || (h.dotted && parts.length > 1) || !allWords(el, el.textContent || '', h.start, h.end)) return null;
    out.push(el);
  }
  return out.length ? out.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)) : null;
}
