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

/** The live page's heading: the top bar's named <h1> of the first .screen-layout not drawn off stage (the Tabs
 *  overview's cards, a dialog's copy), else its first named <h1>. Where focus goes when nothing better is left:
 *  never <body>, which TalkBack reads as "Webview" (lw-check-7). The same choice as use-route-focus's
 *  routeHeading(liveRouteRoot()), kept here because this file rides bundle-b and that one bundle-d.
 * @param {Document} [doc] @returns {HTMLElement | null} */
export function pageHeading(doc = document) {
  const off = '.tab-bg-draw, [inert], [aria-hidden="true"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"]';
  const roots = doc.querySelectorAll('.screen-layout');
  for (let i = 0; i < roots.length; i++) {
    if (roots[i].closest(off)) continue;
    for (const scope of [roots[i].querySelector('.top-nav'), roots[i]]) {
      const h = scope && scope.querySelector('h1');
      if (h && (h.textContent || '').trim()) return /** @type {HTMLElement} */ (h);
    }
    return null;
  }
  return null;
}

/** Focus the page's heading without scrolling; it takes tabindex -1 for good (as route focus gives it), so no
 *  watcher is left behind (focusPlace's is for verses React renames). @param {HTMLElement | null} h @returns {boolean} */
export function focusHeading(h) {
  if (!h || !h.isConnected) return false;
  if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1');
  try { h.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
  return document.activeElement === h;
}

/** Focus a place that may not be a control (a verse): it takes tabindex -1 for as long as it holds focus,
 *  so it is never a Tab stop, and the page does not scroll. React reuses a chapter's verse spans for the next
 *  chapter (Genesis 1's v-3 became Genesis 2's v-4 and kept focus across Next chapter): once the element is
 *  renamed (id, data-hl-key) it is no longer that place, and it lets go of focus.
 * @param {HTMLElement} el @returns {boolean} whether focus landed */
export function focusPlace(el) {
  if (!el || !el.isConnected) return false;
  const added = !el.hasAttribute('tabindex');
  /** @type {MutationObserver | null} */
  let watch = null;
  const done = () => {
    if (watch) { watch.disconnect(); watch = null; }
    el.removeEventListener('blur', done);
    if (added) el.removeAttribute('tabindex');
  };
  if (added) el.setAttribute('tabindex', '-1');
  el.addEventListener('blur', done);
  if (typeof MutationObserver === 'function') {
    watch = new MutationObserver(() => {
      if (document.activeElement === el) { try { el.blur(); } catch (_e) { /* best-effort */ } }
      done();
    });
    watch.observe(el, { attributes: true, attributeFilter: ['id', 'data-hl-key'] });
  }
  try { el.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
  if (document.activeElement === el) return true;
  done();
  return false;
}
