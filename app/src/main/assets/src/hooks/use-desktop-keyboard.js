/* ═══════════════════════════════════════════════════════════════════════
   useDesktopKeyboard — keyboard shortcuts for the desktop PWA (W4.2)
   ═══════════════════════════════════════════════════════════════════════
   Imported by app.jsx (bundle-d).

   Desktop users expect a keyboard. Mobile has its own gestures, so this is
   gated behind !PlatformBridge.isAndroid and never registers in the APK.
   Escape→back is already wired by W1.5 (use-android-back / history-sync), so
   it's intentionally NOT handled here.

   Shortcuts (ignored whenever the user is typing in an input/textarea/
   contenteditable, so they never hijack the search box or journal editor;
   W42: and whenever a sheet or menu is open over the page, a control already handled the
   key, or focus sits in a dialog/menu/radiogroup/tablist/listbox, whose
   arrows move within it):
     /                   → open the app's full-text search (window.__goSearch)
     Ctrl/Cmd+F          → find on this page: Find in this letter where the ⋯ menu has it, the page's own
                           search field (Notes, Songs, Settings), else the full-text search
     ArrowLeft/Right     → previous/next chapter
     the keys that scroll (Up, Down, Page Up, Page Down, Space, Home, End) → the page, wherever the focus is.
                           The browser scrolls the box the focus is in. A title or a button in a bar is in none,
                           so on Notes, Songs and History, and anywhere after a click in the bar, they did nothing.

   Everywhere, the phone app too (a keyboard or a switch may be on it): the arrows,
   Home and End move focus among the choices of a radiogroup, wherever a group does
   not do it itself (Segmented and SelectSheet do); Enter or Space picks. Along a
   row of tabs they open the tab they come to.

   The arrow keys turn the page as a swipe does: window.__turnPage
   (utils/page-turn.js). No-op off the reader. Decoupled from App() entirely.

   Mount-only; no params, no return.
   ═══════════════════════════════════════════════════════════════════════ */

import { PlatformBridge } from '../utils/platform-bridge.js';
import { pageCovered } from './use-note-place.js';
import { pageMenu } from '../utils/page-menu.js';

/* W42: focus inside a dialog or menu owns every key; inside these groups, the arrows. */
const _OWNS_ALL_KEYS = '[role="dialog"], [role="alertdialog"], [role="menu"]';
const _OWNS_ARROWS = '[role="menubar"], [role="radiogroup"], [role="tablist"], [role="listbox"]';

/** Find in this letter: its row in the ⋯ menu and its open bar (FindInUnit.jsx). */
const FIND = 'find-in-unit';

/** The arrows inside a group of radio buttons, and along a row of tabs: there the tab come to is opened, and Up and Down
 *  stay the page's. @param {KeyboardEvent} e */
export function moveInRadios(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const at = e.target instanceof Element ? e.target.closest('[role="radio"], [role="tab"]') : null;
  const tab = !!at && at.matches('[role="tab"]');
  const group = at && at.closest(tab ? '[role="tablist"]' : '[role="radiogroup"]');
  if (!group || (tab && /^Arrow(Up|Down)$/.test(e.key))) return;
  const all = /** @type {HTMLElement[]} */ (Array.from(group.querySelectorAll((tab ? '[role="tab"]' : '[role="radio"]') + ':not([disabled])')));
  const i = all.indexOf(/** @type {HTMLElement} */ (at));
  const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[/** @type {'Home'} */ (e.key)];
  if (to === undefined || i < 0) return;
  e.preventDefault();
  const next = all[(to + all.length) % all.length];
  next.focus();
  if (tab) next.click();
}

/** The page on screen, which scrolls: not one kept beside it for the swipe. @returns {HTMLElement | null} */
function livePage() {
  return Array.from(document.querySelectorAll('main.screen-scroll, .screen-scroll[role="main"]'), (el) => /** @type {HTMLElement} */ (el))
    .filter((el) => !el.closest('[inert]') && el.getClientRects().length > 0).pop() || null;
}

/** The Search page's own box, in its bar. Search opened anew from there forgot the page he had opened it from: Back led
 *  to Search itself, and then Home. */
const searchBox = () => document.querySelector('.search-input');

/** Ctrl+F. @returns {boolean} whether anything here can find */
function findOnPage() {
  const asked = /** @type {HTMLInputElement | null} */ (document.querySelector('.find-pill-input'));
  if (asked) { asked.focus(); asked.select(); return true; }   // asked again: the words are ready to be typed over
  const inUnit = (pageMenu() || []).find((it) => it.key === FIND);
  if (inUnit) { inUnit.onSelect(); return true; }
  const page = livePage();
  const field = /** @type {HTMLInputElement | null} */ (searchBox() || (page && page.querySelector('input[type="search"], input[enterkeyhint="search"]')));
  if (field) { field.focus(); field.select(); return true; }
  if (typeof window.__goSearch !== 'function') return false;
  window.__goSearch();
  return true;
}

const _SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
const _PRESSED_BY_SPACE = 'button, a[href], summary, select, [role="button"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"]';

/** Gives the focus to the page when a key that scrolls has nowhere to go; the browser then scrolls it as ever.
 *  @param {KeyboardEvent} e @param {(sel: string) => boolean} inside */
function scrollThePage(e, inside) {
  if (!_SCROLL_KEYS.includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || (e.shiftKey && e.key !== ' ')) return;
  if (inside('.screen-scroll') || inside(_OWNS_ARROWS) || inside('select, [role="slider"]') || (e.key === ' ' && inside(_PRESSED_BY_SPACE))) return;
  const page = livePage();
  if (!page) return;
  page.tabIndex = -1;
  page.focus({ preventScroll: true });
}

/** @returns {void} */
export function useDesktopKeyboard() {
  React.useEffect(() => {
    document.addEventListener('keydown', moveInRadios);
    return () => document.removeEventListener('keydown', moveInRadios);
  }, []);
  React.useEffect(() => {
    if (PlatformBridge.isAndroid) return; // mobile uses gestures, not a keyboard

    const onKey = (e) => {
      const el = /** @type {any} */ (e.target);
      const tag = el && el.tagName;
      const find = (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'f' || e.key === 'F');
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable);
      if (typing && !(find && el.matches('.find-pill-input'))) return;
      // W42: a key a control already handled, or one meant for an open sheet or
      // menu, never also turns the chapter or opens Search behind it.
      // A footnote that stands beside its line covers no words, nor does the bar of Find: the keys stay with the page.
      if (e.defaultPrevented || pageCovered(FIND)) return;
      const inside = (/** @type {string} */ sel) => !!(el && typeof el.closest === 'function' && el.closest(sel));
      if (inside(_OWNS_ALL_KEYS)) return;

      if (find) { if (findOnPage()) e.preventDefault(); return; }
      scrollThePage(e, inside);

      // '/' (vim-style) → open the app's full-text search.
      if (e.key === '/') {
        if (searchBox()) findOnPage();
        else if (typeof window.__goSearch === 'function') window.__goSearch();
        else return;
        e.preventDefault();
        return;
      }

      // Plain Left/Right → the page before or after, turned as a swipe turns it
      // (utils/page-turn.js). Modified arrows (selection etc.) are left alone.
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
          !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        if (inside(_OWNS_ARROWS)) return;
        if (!document.querySelector('.reader')) return;   // the Garden and the web have arrows of their own
        const turn = /** @type {any} */ (window).__turnPage;
        if (typeof turn === 'function' && turn(e.key === 'ArrowLeft' ? 'prev' : 'next')) e.preventDefault();
      }
    };

    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
