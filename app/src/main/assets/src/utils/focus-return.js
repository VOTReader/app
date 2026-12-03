/* ═══════════════════════════════════════════════════════════════════════
   focus-return — where focus goes when a dialog's opener is gone
   ═══════════════════════════════════════════════════════════════════════
   useFocusTrap gives focus back on close to the element focused when the
   dialog opened. Some openers go away as they open it: the selection
   toolbar unmounts with the selection, so its Note and Link sheets closed
   onto <body> and TalkBack said only "Webview" (lw-check-6, 2026-12-03).
   Such an opener offers the place the dialog is about (the verse) just
   before it goes; the next trap to open takes the offer and, when the
   element it would restore is gone, focuses that place instead.

   An offer is good for one dialog and for OFFER_MS: an action that opened
   nothing must not steer a dialog opened later from elsewhere.

   Bundled into more than one bundle (the trap is bundle-b's, the toolbar
   bundle-d's): the offer lives in sharedState (utils/shared-state.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { sharedState } from './shared-state.js';

/** How long an offer waits for its dialog, in ms (a sheet opens within a frame or two of the tap). */
export const OFFER_MS = 1500;

/** @type {{ el: HTMLElement | null, at: number }} */
const _st = sharedState('focus-return', () => ({ el: null, at: 0 }));

/** The opener is about to go: the next dialog returns focus to `el` if nothing better is left.
 * @param {Element | null | undefined} el */
export function offerFocusReturn(el) {
  _st.el = el instanceof HTMLElement ? el : null;
  _st.at = Date.now();
}

/** The standing offer, if fresh; taking it clears it. @returns {HTMLElement | null} */
export function takeFocusReturn() {
  const el = _st.el;
  const fresh = Date.now() - _st.at <= OFFER_MS;
  _st.el = null;
  return el && fresh ? el : null;
}

/** Focus a place that may not be a control (a verse): it takes tabindex -1 for as long as it holds focus,
 *  so it is never a Tab stop, and the page does not scroll.
 * @param {HTMLElement} el @returns {boolean} whether focus landed */
export function focusPlace(el) {
  if (!el || !el.isConnected) return false;
  const added = !el.hasAttribute('tabindex');
  if (added) {
    el.setAttribute('tabindex', '-1');
    el.addEventListener('blur', () => el.removeAttribute('tabindex'), { once: true });
  }
  try { el.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
  if (document.activeElement === el) return true;
  if (added) el.removeAttribute('tabindex');
  return false;
}
