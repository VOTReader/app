/* ═══════════════════════════════════════════════════════════════════════
   useDesktopKeyboard — keyboard shortcuts for the desktop PWA (W4.2)
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js.

   Desktop users expect a keyboard. Mobile has its own gestures, so this is
   gated behind !PlatformBridge.isAndroid and never registers in the APK.
   Escape→back is already wired by W1.5 (use-android-back / history-sync), so
   it's intentionally NOT handled here.

   Shortcuts (ignored whenever the user is typing in an input/textarea/
   contenteditable, so they never hijack the search box or journal editor;
   W42: and whenever a sheet or menu is open over the page, a control already handled the
   key, or focus sits in a dialog/menu/radiogroup/tablist/listbox, whose
   arrows move within it):
     /  or  Ctrl/Cmd+F   → open the app's full-text search (window.__goSearch)
     ArrowLeft/Right     → previous/next chapter

   Everywhere, the phone app too (a keyboard or a switch may be on it): the arrows,
   Home and End move focus among the choices of a radiogroup, wherever a group does
   not do it itself (Segmented and SelectSheet do); Enter or Space picks.

   The arrow keys turn the page as a swipe does: window.__turnPage
   (utils/page-turn.js). No-op off the reader. Decoupled from App() entirely.

   Mount-only; no params, no return.
   ═══════════════════════════════════════════════════════════════════════ */

import { PlatformBridge } from '../utils/platform-bridge.js';
import { modalRegistry } from './use-modal-registry.js';

/* W42: focus inside a dialog or menu owns every key; inside these groups, the arrows. */
const _OWNS_ALL_KEYS = '[role="dialog"], [role="alertdialog"], [role="menu"]';
const _OWNS_ARROWS = '[role="menubar"], [role="radiogroup"], [role="tablist"], [role="listbox"]';

/** The arrows inside a group of radio buttons. @param {KeyboardEvent} e */
export function moveInRadios(e) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const at = e.target instanceof Element ? e.target.closest('[role="radio"]') : null;
  const group = at && at.closest('[role="radiogroup"]');
  if (!group) return;
  const all = /** @type {HTMLElement[]} */ (Array.from(group.querySelectorAll('[role="radio"]:not([disabled])')));
  const i = all.indexOf(/** @type {HTMLElement} */ (at));
  const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[/** @type {'Home'} */ (e.key)];
  if (to === undefined || i < 0) return;
  e.preventDefault();
  all[(to + all.length) % all.length].focus();
}

/* A footnote that stands beside its line (NoteCard, use-rail-mode.js) covers no words: the keys stay with the page. */
const _CARD_BESIDE = '.note-card.rail.open';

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
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable)) return;
      // W42: a key a control already handled, or one meant for an open sheet or
      // menu, never also turns the chapter or opens Search behind it.
      if (e.defaultPrevented || modalRegistry.openIds().length > (document.querySelector(_CARD_BESIDE) ? 1 : 0)) return;
      const inside = (/** @type {string} */ sel) => !!(el && typeof el.closest === 'function' && el.closest(sel));
      if (inside(_OWNS_ALL_KEYS)) return;

      // '/' (vim-style) or Ctrl/Cmd+F → open the app's full-text search.
      if (e.key === '/' || ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F'))) {
        if (typeof window.__goSearch === 'function') {
          e.preventDefault();
          window.__goSearch();
        }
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
