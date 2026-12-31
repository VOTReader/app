/* ═══════════════════════════════════════════════════════════════════════
   tap-guard — one press does one thing
   ═══════════════════════════════════════════════════════════════════════
   A double tap (and an older hand's double click) is two presses. By the
   second one another page, the sheet that rose, or the words under a sheet
   that closed may lie beneath the finger: Genesis tapped twice opened
   chapter 2, "Delete" answered its own question, a color opened the mark it
   had made. guardDoubleTaps() hears every press before the app does and
   lets no such second one through (app.jsx puts it on). Nor the rest of
   the touch that put a menu away.

   The reading screens' headings, chapter title and study summary are words
   AND controls: a drag across them, to select them, ends in a click.
   clickEndedSelection() tells it from a tap.
   ═══════════════════════════════════════════════════════════════════════ */

import { DOUBLE_TAP_MS, MAX_TAP_DISTANCE_PX } from './fullscreen-gesture-event.js';

/**
 * True when the click that is ending now finished a text selection inside
 * `el` (the reader dragged or double-clicked over its words), not a tap.
 * @param {Element | null | undefined} el
 * @returns {boolean}
 */
export function clickEndedSelection(el) {
  try {
    const sel = typeof window !== 'undefined' && window.getSelection ? window.getSelection() : null;
    if (!el || !sel || sel.isCollapsed || sel.rangeCount === 0) return false;
    return sel.getRangeAt(0).intersectsNode(el) && String(sel).trim() !== '';
  } catch (_e) {
    return false;
  }
}

/**
 * A show/hide tap on reading chrome (a heading, the chapter title, the
 * summary, their "+ Show" pills): runs `act` for a tap, not for the end of a
 * selection.
 * @param {(() => void) | null | undefined} act
 * @returns {(e: { currentTarget: any }) => void}
 */
export function tapToggle(act) {
  return (e) => { if (act && !clickEndedSelection(e && e.currentTarget)) act(); };
}

/** What a press does something to. A heading too: a tap on one puts them all away. */
const CONTROL = 'button, a, summary, label, ' + ['button', 'link', 'tab', 'radio', 'checkbox', 'switch', 'option', 'menuitem', 'heading'].map((r) => '[role=' + r + ']').join(', ');
/** @param {any} on @returns {HTMLElement | null} */
const controlOf = (on) => (on && on.closest ? on.closest(CONTROL) : null);
/** Controls that do the same thing on two pages: Back wherever it leads, else the same look and the same name, in the same row of a list. @param {Element} el */
const kindOf = (el) => { const name = el.getAttribute('aria-label') || el.textContent || ''; return name.startsWith('Back') ? 'Back' : [el.className, name, (el.closest('[data-place]') || el).getAttribute('data-place')].join(' '); };
const leftOf = (/** @type {Element} */ el) => el.getBoundingClientRect().left;

/**
 * The second press of a double tap acts only where what was pressed first still stands, or its like does: + and + again, the
 * bar's arrow, Back and Back again. A card that slides away with its page does not stand. Nor does what deletes: its button
 * may be asking the next question by now (a journal entry's three have one place). How many presses the browser
 * counts says nothing: an iPhone counts every one as the first.
 * @param {Window} [win] @returns {() => void} takes it off again
 */
export function guardDoubleTaps(win = window) {
  const doc = win.document;
  /** @type {{ control: HTMLElement, kind: string, left: number, x: number, y: number, at: number } | null} at: when what it did stood on the screen */
  let first = null;
  let second = false;
  /** @type {HTMLElement | null} */ let shade = null;
  const stands = (/** @type {NonNullable<typeof first>} */ f) => {
    const now = controlOf(doc.elementFromPoint(f.x, f.y));
    return !!now && !now.matches('.is-danger') && (now === f.control ? Math.abs(leftOf(now) - f.left) < 2 : kindOf(now) === f.kind);
  };
  const hear = (/** @type {MouseEvent} */ e) => {
    if (e.type === 'pointerdown') {
      second = !!first && e.timeStamp - first.at <= DOUBLE_TAP_MS && Math.hypot(e.clientX - first.x, e.clientY - first.y) <= MAX_TAP_DISTANCE_PX;
      // The bar's menus go, with the shade they lie on, as a finger comes down beside them: its lift opened what lay there.
      const on = /** @type {any} */ (e);
      shade = on.pointerType !== 'mouse' && on.target.closest ? on.target.closest('.rd-menu-scrim') : null;
    }
    if (e.type === 'click' && !e.detail) return;   // a key's, a screen reader's or the app's own: no finger, no place
    const gone = shade && !shade.isConnected ? shade : null;
    if (gone || (second && first && !stands(first))) { e.preventDefault(); e.stopPropagation(); if (!gone) return; }
    if (e.type !== 'click') return;
    const control = gone || controlOf(e.target);
    const press = first = control && { control, kind: kindOf(control), left: leftOf(control), x: e.clientX, y: e.clientY, at: Infinity };
    // Drawing the page it opened may keep a slow phone busy for a second: a tap made meanwhile was meant for what stood there.
    if (press) setTimeout(() => { press.at = performance.now(); });
  };
  const off = new AbortController();
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick']) win.addEventListener(type, /** @type {any} */ (hear), { capture: true, signal: off.signal });
  return () => off.abort();
}
