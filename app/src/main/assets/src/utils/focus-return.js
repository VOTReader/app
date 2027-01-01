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

/** Fields that are typed in. */
const TYPED = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, [contenteditable="true"]';
/** What Tab can stop on. A tabindex of -1 takes a control out: a sheet's grab pill, a roving menu's other rows. */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]',
].map((sel) => sel + ':not([tabindex="-1"])').join(', ');

/** Whether `el` is drawn, going up as far as `root` (or the page): focus() on what is not does nothing, and says nothing.
 *  What a closed section of an Answers topic holds (hidden="until-found") has a box as if it were open.
 * @param {Element} el @param {Element | null} [root] @returns {boolean} */
export function isShown(el, root = null) {
  if (getComputedStyle(el).visibility === 'hidden') return false;
  for (let n = /** @type {Element | null} */ (el); n && n !== root; n = n.parentElement) if (getComputedStyle(n).display === 'none' || n.getAttribute('hidden') === 'until-found') return false;
  return true;
}

/** How long an offer waits for its dialog, in ms (a sheet opens within a frame or two of the tap). */
export const OFFER_MS = 1500;

/** @type {{ el: HTMLElement | null, at: number, updated?: boolean }} */
const _st = sharedState('focus-return', () => ({ el: null, at: 0 }));

/** This document was reloaded for an update (update-toast.js, in bundle-b), and whoever gives the voice its place back asks
 *  (use-route-focus.js, in bundle-d). */
export function markBackFromUpdate() { _st.updated = true; }
/** @returns {boolean} */
export function isBackFromUpdate() { return !!_st.updated; }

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

/** The live page's heading: the top bar's named <h1> of the first page not drawn off stage (a page
 *  beside it, a dialog's copy), else its first named <h1>; the Scripture Web is its own. Where focus goes when nothing better is left:
 *  never <body>, which TalkBack reads as "Webview" (lw-check-7). The same choice as use-route-focus's
 *  routeHeading(liveRouteRoot()), kept here because this file rides bundle-b and that one bundle-d.
 * @param {Document} [doc] @returns {HTMLElement | null} */
export function pageHeading(doc = document) {
  const off = '[inert], [aria-hidden="true"], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"]';
  const roots = doc.querySelectorAll('.screen-layout, .garden-fullscreen, .sw-root, .sw-fallback');
  for (let i = 0; i < roots.length; i++) {
    if (roots[i].closest(off)) continue;
    if (roots[i].matches('.sw-root')) return /** @type {HTMLElement} */ (roots[i]);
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
 *  `landed`: the app brought him here (a shared link, a search result) and marks the place itself, so no ring is drawn
 *  round it (app.css, [data-landed]): on a page nobody has touched yet the browser drew its own, in white (12-23).
 * @param {HTMLElement} el @param {boolean} [landed] @returns {boolean} whether focus landed */
export function focusPlace(el, landed) {
  if (!el || !el.isConnected) return false;
  const added = !el.hasAttribute('tabindex');
  /** @type {MutationObserver | null} */
  let watch = null;
  const done = () => {
    if (watch) { watch.disconnect(); watch = null; }
    el.removeEventListener('blur', done);
    if (added) el.removeAttribute('tabindex');
    if (landed) el.removeAttribute('data-landed');
  };
  if (added) el.setAttribute('tabindex', '-1');
  if (landed) el.setAttribute('data-landed', '');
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

/** Where a control stands, kept from before it goes: a bookmark's row is deleted, a question gives its button back as a
 *  new element. `focus()` then puts focus on what stands there now: the same control of the row that moved up, else
 *  that row's first, else the row above when it was the last. A "Show all" under a list gives it to the first row that
 *  was not there before. The search stays inside the page or the dialog the control was in.
 * @param {HTMLElement | null} el @returns {{ focus: () => boolean } | null} */
export function spotOf(el) {
  if (!el || el === document.body || !el.parentElement) return null;
  const within = (/** @type {Element} */ box) => /** @type {HTMLElement[]} */ ([...(box.matches(FOCUSABLE_SELECTOR) ? [box] : []), ...box.querySelectorAll(FOCUSABLE_SELECTOR)].filter((n) => isShown(n)));
  /** @type {Array<{ parent: Element, at: number, above: Element | null, had: number }>} */
  const chain = [];
  for (let n = /** @type {Element} */ (el); n.parentElement && !n.matches('.screen-layout, .screen-scroll, .audio-bar, [role="dialog"], body'); n = n.parentElement) {
    const above = n.previousElementSibling;
    chain.push({ parent: n.parentElement, at: Array.prototype.indexOf.call(n.parentElement.children, n), above, had: above ? within(above).length : 0 });
  }
  const same = el.tagName + '.' + el.className;
  const page = pageHeading();
  const name = page && page.textContent;
  return {
    focus() {
      // the page turned since ("Open" in a row's menu): its heading is the place, not whatever stands here now
      const now = pageHeading();
      if (name !== (now && now.textContent)) return false;
      for (const { parent, at, above, had } of chain) {
        if (!parent.isConnected) continue;
        const here = parent.children[Math.min(at, parent.children.length - 1)];
        if (!here || here.closest('[inert], [aria-hidden="true"]')) continue;
        const all = within(here).filter((n) => !n.matches(TYPED)); // never a field: a phone's keyboard would come up
        const to = (here === above && all.length > had && all[had]) || all.find((n) => n.tagName + '.' + n.className === same) || all[0];
        if (!to) continue;
        try { to.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
        if (document.activeElement === to) return true;
      }
      return false;
    },
  };
}
