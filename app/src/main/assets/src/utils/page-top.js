/* ═══════════════════════════════════════════════════════════════════════
   page-top — the document stays at its top (the cut top, 2026-12-22)
   ═══════════════════════════════════════════════════════════════════════
   The app is one screen high and its columns scroll inside it, so the document itself never has anywhere to go. A
   browser moves it all the same: Safari for a field behind the keyboard, and not always back when the keyboard
   closes. The top bar is then off the screen with nothing the reader can do. This puts it back.
   Callers: use-keyboard-inset (the keyboard closing, a turned phone, a page come back to, the browser's own scroll)
   and use-scroll-memory (every screen change).
   ═══════════════════════════════════════════════════════════════════════ */

/** A field the keyboard writes into has the focus. @returns {boolean} */
function writing() {
  const el = /** @type {any} */ (document.activeElement);
  return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(button|checkbox|color|file|image|radio|range|reset|submit)$/.test(el.type)));
}

/**
 * Put the document back at 0. Not while the reader writes (the browser is showing the field), not while the page is
 * zoomed by hand, and not on the "Something went wrong" page, which is the document's own to scroll.
 * @param {boolean} [closing]  the keyboard has just gone: the field may keep the focus, and has nothing left to show
 * @returns {void}
 */
export function pageToTop(closing = false) {
  const vv = window.visualViewport;
  if (vv && vv.scale > 1.05) return;
  if (!closing && (writing() || document.documentElement.classList.contains('kb-up'))) return;
  if (document.querySelector('.vot-crash-panel')) return;
  // 'instant': the root's scroll-behavior is smooth
  if (window.scrollY > 0 || (vv && vv.offsetTop > 0.5)) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  if (document.body.scrollTop > 0) document.body.scrollTop = 0;
}
