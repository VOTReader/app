/* ═══════════════════════════════════════════════════════════════════════
   useNotePlace: the note card and the page it lies on
   ═══════════════════════════════════════════════════════════════════════
   The card (NoteCard.jsx) covers the foot of a page that stays bright and
   live: the reader reads the sentence and its note together. This keeps the
   two together:

     - the number or reference the card was opened from is lit
       (data-note-open, an attribute React does not own) while it is open;
     - it is never under the card: the page glides just enough to lift it
       clear, again when the card grows or the phone is turned;
     - a tap on the page's words puts the card away and does nothing else; a
       tap on another number or reference shows that one; a tap on the lit
       one puts it away, unless it is the second of a double tap; a link or
       a button does its own work, and the card goes;
     - reading on puts it away: once the reader has scrolled the lit words
       off the screen. The page moving by itself (read-along) does not;
     - selecting words in the page puts it away too;
     - a sheet opened from the card (a word in Hebrew or Greek) lies over it, and leaves it.

   In the companion rail (use-rail-mode.js) the card stands beside the page,
   level with the lit words as far as it fits, and stays there while the page
   moves; only the light, and a second tap on the lit number, are left.

   The glide is one jump for one tap, as every landing is, not a sixth
   writer of the page's place (use-autoscroll.js, the lease): an open card is
   in the modal registry, and that holds autoscroll still; closed, it goes on.
   In the rail nothing glides, and there autoscroll may run beside the card.
   ═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../utils/reduced-motion.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { hearAll, PAGE_MOVED } from '../utils/reader-hand.js';
import { STUDY_TEXT } from '../utils/note-view.js';

/** What opens a note. */
const OPENERS = '.fn-ref, .inline-scrip-ref, .wtlb-cite, .scripture-ref, .inline-note-scripture, .section-also .written-ref, .verse-note';
/** What a tap in the page can mean besides "put it away". */
const LIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [role="tab"], .letter-link-ref, .tap-ref,'
  + ' .verse-link-icon, .inline-link-icon, .hl-note-icon, mark.hl-mark';
/** A sheet over the card. */
const OVER = '.select-sheet, .select-sheet-backdrop';
/** A tap this fresh is the one that opened the card; an older one (Back, reopening a note) is not. */
const TAP_MS = 1200;
/** A tap on the lit number this soon after its card opened is the second of a double tap: the card stays. */
const DOUBLE_TAP_MS = 500;
/** Air between the lit words and the card, and under the top bar. */
const CLEAR = 18;
const UNDER_BAR = 72;
/** In the rail: under the bar and over the window's foot (app.css .note-card.rail's top and max-height). */
const RAIL_TOP = 76;
const RAIL_FOOT = 64;

/** The scroller of the page being read: the pages beside it are in the document too. @returns {Element | null} */
function pageScroller() {
  return document.querySelector('.pager-page.is-active .screen-scroll') || document.querySelector('.screen-scroll');
}

/** Does something open lie over the page? The card in the rail does not; a reference opened in it is an entry of its own.
 *  @param {string} [beside] the id of something else open that does not */
export function pageCovered(beside) {
  return modalRegistry.openIds().filter((id) => id !== beside).length > document.querySelectorAll('.note-card.rail.open, .note-card.rail .note-card-back').length;
}

/** @type {(() => any) | undefined} */
let _leave;
/** A page is opened from a sheet over the card (a word in it, tapped): the card goes, and what it showed is told, for Back to open again. */
export const leaveNote = () => _leave && _leave();

let _lifted = 0;
/** How far cards have lifted the page to keep the lit words in sight, all together (CSS px). */
export function pageLifted() { return _lifted; }

/** Where the page's words come out from under the top bar, and from under what hangs from it there: the "Back to" row, or
 *  (going up the page) its small title. @param {Element} page @param {string} hung */
function headOf(page, hung) {
  const row = page.querySelector(hung);
  return row ? row.getBoundingClientRect().bottom : page.getBoundingClientRect().top;
}

/** A footnote's number in the page being read, or null. @param {string | number | null | undefined} num @returns {HTMLElement | null} */
export function numberInText(num) {
  if (num == null) return null;
  const root = pageScroller() || document;
  return /** @type {HTMLElement | null} */ (root.querySelector('.fn-ref[data-fn-num="' + String(num).replace(/"/g, '\\"') + '"]'));
}

/** The reference in the page a card without a number was opened from: the one with those words nearest the middle of
 *  the screen, or null. @param {string | undefined} ref @returns {HTMLElement | null} */
function refInText(ref) {
  if (!ref) return null;
  const name = ref.replace(' ' + STUDY_TEXT, '');   // the card's own word for the edition: the page does not say it
  const mid = window.innerHeight / 2;
  const far = (/** @type {Element} */ el) => Math.abs(el.getBoundingClientRect().top - mid);
  // "(John 3:16)", or the study's rows "5:27Exodus 20:14" and "22:11wedding garment: Colossians 3:9-10"; not "1 John 3:16"
  const says = (/** @type {Element} */ el) => {
    const t = (el.textContent || '').replace(/\u00a0/g, ' ').replace(/[\s)]+$/, '');
    return t.endsWith(name) && /(^|[^ ]|: )$/.test(t.slice(0, -name.length));
  };
  const same = [...(pageScroller() || document).querySelectorAll(OPENERS)].filter(says);
  return /** @type {HTMLElement | null} */ (same.sort((a, b) => far(a) - far(b))[0] || null);
}

/**
 * Back from a page opened out of a note's card: that card is open again (navHandoff 'reopenFootnote', written by both
 * ways back). Called after the page's own effect that shuts the note of the page before; a link inside the page changed
 * no page, and Back says so ('vot:note-back').
 * @param {string} page @param {boolean} inert @param {(note: import('../ui/components/NoteCard.jsx').NoteItem) => void} setNote
 */
export function useNoteReopen(page, inert, setNote) {
  React.useEffect(() => {
    const look = () => {
      const back = inert ? null : navHandoff.peek('reopenFootnote');
      if (!back || back.page !== page) return;
      navHandoff.clear('reopenFootnote');
      setNote({ ...back.note });
    };
    look();
    window.addEventListener('vot:note-back', look);
    return () => window.removeEventListener('vot:note-back', look);
  }, [page, inert, setNote]);
}

/** Its row in the list at the page's end. @param {string | number | null | undefined} num @returns {HTMLElement | null} */
export function rowOfNote(num) {
  if (num == null) return null;
  const root = pageScroller() || document;
  return /** @type {HTMLElement | null} */ (root.querySelector('.footnote-list-item[data-fn-row="' + String(num).replace(/"/g, '\\"') + '"]'));
}

/**
 * One jump of the page, to a place in it: the middle of what is free between the top bar and `foot`.
 * @param {HTMLElement | null} el @param {number} [foot]
 */
export function bringToMiddle(el, foot = window.innerHeight) {
  const page = el ? el.closest('.screen-scroll') : null;
  if (!el || !page) return;
  const under = page.getBoundingClientRect().top + UNDER_BAR;
  const top = under + 48 < foot ? under : headOf(page, '.mini-title');   // a phone on its side has no such air
  const at = el.getBoundingClientRect();
  page.scrollBy({ top: (at.top + at.bottom - top - foot) / 2, behavior: scrollBehavior() });
}

/**
 * @param {{
 *   item: { num?: string | number | null, ref?: string, from?: 'list' } | null,
 *   cardRef: { current: HTMLElement | null },
 *   rail: boolean,
 *   onClose: () => void,
 * }} opts  item: what the card shows; a new object is a new tap. From the list, the page goes to the number first
 */
export function useNotePlace({ item, cardRef, rail, onClose }) {
  const tapRef = React.useRef(/** @type {{ el: HTMLElement, at: number } | null} */ (null));
  const anchorRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const byHandRef = React.useRef(false);
  const shownAtRef = React.useRef(0);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;

  const sentRef = React.useRef(0);   // where this card has sent the page
  const light = React.useCallback((/** @type {HTMLElement | null} */ el) => {
    if (anchorRef.current) anchorRef.current.removeAttribute('data-note-open');
    anchorRef.current = el;
    byHandRef.current = false;
    sentRef.current = 0;
    if (el) el.setAttribute('data-note-open', '');
  }, []);

  /** Lift the lit words clear of the card. offsetTop is the card's resting place, whatever its slide is doing. */
  const keepClear = React.useCallback(() => {
    const el = anchorRef.current;
    const card = cardRef.current;
    const page = el && el.isConnected ? el.closest('.screen-scroll') : null;
    if (!el || !card || !page || byHandRef.current) return;
    const at = el.getBoundingClientRect();
    const under = at.bottom + CLEAR - card.offsetTop;
    // a phone on its side has no such air under the bar: the middle of what the card leaves
    const room = at.top - Math.min(page.getBoundingClientRect().top + UNDER_BAR, (headOf(page, '.back-hint-row:not(.at-head)') + card.offsetTop - at.bottom + at.top) / 2);
    if (under <= 0 || room <= 0) return;
    const by = Math.min(under, room);
    const to = page.scrollTop + by;
    _lifted += to - Math.max(page.scrollTop, sentRef.current);   // asked again while the page still glides there: one lift, not two
    sentRef.current = to;
    page.scrollBy({ top: by, behavior: scrollBehavior() });
  }, [cardRef]);

  /** Beside the page: its head level with the lit words, higher only when it would run off the foot. */
  const levelRef = React.useRef(0);
  const standLevel = React.useCallback(() => {
    const card = cardRef.current;
    if (!card || !anchorRef.current) return;
    const last = window.innerHeight - RAIL_FOOT - card.offsetHeight;
    card.style.setProperty('--note-top', Math.round(Math.max(RAIL_TOP, Math.min(levelRef.current - CLEAR, last))) + 'px');
  }, [cardRef]);

  // The tap that opens a card is remembered as it goes by: a dozen places open one, and none of them has to say where it is.
  React.useEffect(() => {
    const remember = (/** @type {Event} */ e) => {
      const key = /** @type {KeyboardEvent} */ (e).key;
      if (e.type === 'keydown' && key !== 'Enter' && key !== ' ') return;
      const el = e.target instanceof Element ? e.target.closest(OPENERS) : null;
      tapRef.current = el ? { el: /** @type {HTMLElement} */ (el), at: performance.now() } : null;
    };
    document.addEventListener('click', remember, true);
    document.addEventListener('keydown', remember, true);
    return () => { document.removeEventListener('click', remember, true); document.removeEventListener('keydown', remember, true); };
  }, []);

  React.useLayoutEffect(() => {
    if (!item) return undefined;
    shownAtRef.current = performance.now();
    _leave = () => { closeRef.current(); return item; };
    const tap = tapRef.current;
    const fresh = tap && tap.el.isConnected && performance.now() - tap.at < TAP_MS ? tap.el : null;
    light(fresh || (item.num != null ? numberInText(item.num) : refInText(item.ref)));
    if (item.from === 'list') bringToMiddle(anchorRef.current, rail || !cardRef.current ? undefined : cardRef.current.offsetTop);
    else if (!rail) keepClear();
    if (rail && anchorRef.current) { levelRef.current = item.from === 'list' ? window.innerHeight / 2 : anchorRef.current.getBoundingClientRect().top; standLevel(); }
    return () => { _leave = undefined; light(null); };
  }, [item, rail, cardRef, light, keepClear, standLevel]);

  const open = !!item;
  React.useEffect(() => {
    const card = cardRef.current;
    if (!open || !card) return undefined;
    const onTap = (/** @type {MouseEvent} */ e) => {
      const t = e.target;
      if (!(t instanceof Element) || card.contains(t) || t.closest(OVER) || /** @type {any} */ (window).__scrollLiftPending) return;
      const opener = t.closest(OPENERS);
      if (opener && opener !== anchorRef.current) return;   // it opens its own
      if (rail && !opener) return;
      if (opener || !t.closest(LIVE)) { e.preventDefault(); e.stopPropagation(); }
      if (opener && performance.now() - shownAtRef.current < DOUBLE_TAP_MS) return;   // a double tap opened it and shut it again
      closeRef.current();
    };
    document.addEventListener('click', onTap, true);
    if (rail) {
      const taller = typeof ResizeObserver === 'function' ? new ResizeObserver(standLevel) : null;   // "Compare" opens in it
      if (taller) taller.observe(card);
      return () => { document.removeEventListener('click', onTap, true); if (taller) taller.disconnect(); };
    }

    const onSelect = () => {
      const s = document.getSelection();
      if (s && !s.isCollapsed && s.anchorNode && !card.contains(s.anchorNode) && !(s.anchorNode.parentElement || card).closest(OVER)) closeRef.current();
    };
    const byHand = (/** @type {Event} */ e) => { if (!(e.target instanceof Node && card.contains(e.target))) byHandRef.current = true; };
    const onScroll = (/** @type {Event} */ e) => {
      const el = anchorRef.current;
      if (!byHandRef.current || !el || !(e.target instanceof Element) || !e.target.contains(el)) return;
      const at = el.getBoundingClientRect();
      if (at.bottom < e.target.getBoundingClientRect().top + UNDER_BAR / 2 || at.top > window.innerHeight) closeRef.current();
    };
    document.addEventListener('selectionchange', onSelect);
    const noHand = hearAll(document, PAGE_MOVED, byHand);
    document.addEventListener('scroll', onScroll, { passive: true, capture: true });
    const grown = typeof ResizeObserver === 'function' ? new ResizeObserver(keepClear) : null;
    if (grown) grown.observe(card);
    // The phone turned: the page is put back at its place in the resize (use-scroll-memory.js), and Safari's engine has told the
    // card its new size before that.
    window.addEventListener('resize', keepClear);
    return () => {
      document.removeEventListener('click', onTap, true);
      document.removeEventListener('selectionchange', onSelect);
      noHand();
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', keepClear);
      if (grown) grown.disconnect();
    };
  }, [open, rail, cardRef, keepClear, standLevel]);
}
