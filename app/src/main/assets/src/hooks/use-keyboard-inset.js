/* ═══════════════════════════════════════════════════════════════════════
   useKeyboardInset — expose soft-keyboard height as --keyboard-height (P11)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   Tracks the soft-keyboard height via the visualViewport API and exposes it
   to CSS as `--keyboard-height`. Overlays that own inputs/textareas
   (BookmarkCreateSheet, LinkPicker, NoteSheet) use this variable as
   padding-bottom so the sheet lifts above the keyboard when it opens and
   settles back when it closes — works the same on any Android version, any
   keyboard app, and PWA-mode browsers. The Kotlin-side `--inset-bottom`
   covers system bars / camera cutout; this covers the IME specifically and
   is independent of WebView quirks.

   It also marks the root `kb-up` while the keyboard is up, for what steps
   aside while typing (the mini player: player brief 2026-10-22, 3a). Chrome
   and the PWA shrink the visual viewport; the APK keeps the viewport and
   reports the keyboard in --inset-bottom instead (MainActivity's
   reservedInsetTypes include the IME), so that is read too.

   And it keeps the top bar on the screen (the cut top, 2026-12-22). Two ways it went:
   - while writing in the page (a journal entry), the column ran on under the keyboard, so Chrome showed the line
     being written by sliding the whole page up, bar and Done button with it. `--kb-page` ends the page at the
     keyboard (app.css, html.kb-up .screen-layout) and the column scrolls instead. Safari slides it all the same for a
     line in the lower half, before anyone is told: takeBack gives that slide to the column (iphone2, 12-24). For a field
     of a sheet too: the sheet ends at the keyboard by itself, and slid its heading or its buttons were off the screen.
     A short slide Safari keeps: `--kb-slid` draws the page that much lower, and its bar is on the screen again (follow).
   - a browser that moved the document itself and left it there: utils/page-top.js puts it back.

   Mount-only effect; no params, no return. Extracted verbatim from App().
   ═══════════════════════════════════════════════════════════════════════ */

import { pageToTop } from '../utils/page-top.js';
import { hearAll, FINGER } from '../utils/reader-hand.js';

/** Past this much bottom inset (px) the APK is reporting a keyboard: a nav bar or taskbar is at most ~56. */
const IME_INSET_PX = 120;
/** The page ends at the keyboard only where that leaves the bar and a few lines: a phone on its side keeps 76 px. */
const PAGE_MIN_PX = 200;

/** A slide no longer than this an iPhone with iOS 26 keeps, whatever the page asks for (measured 01-02: 5 to 47 px kept, 79 and more given back). */
const KEPT_PX = 64;

/** Where a field of the page itself is. */
const PAGE = '.screen-layout .screen-scroll, .screen-layout .top-nav';
/** The Scripture Web turned on its side: its go-to ends at the keyboard too, and the slide took the first letters off the screen. */
const TURNED = '.sw-rotated';

/** @returns {void} */
export function useKeyboardInset() {
  React.useEffect(() => {
    if (!window.visualViewport) return;
    const vv = window.visualViewport;
    const root = document.documentElement;
    let open = false;
    let lower = 0;   // how much lower the page is drawn, for a slide the browser keeps
    let taking = false;
    let tries = 0;
    let finger = false;
    const slid = () => Math.max(vv.offsetTop || 0, window.scrollY || 0);
    const zoomed = () => (Number(vv.scale) || 1) > 1.05;
    // Safari takes what it slid the page off the window's height: the page's own says how tall the keyboard is.
    const tall = () => (zoomed() ? window.innerHeight : Math.max(window.innerHeight, root.clientHeight));
    // The page ends at the keyboard, the column goes up by what the page was slid, and the page comes down again: the line
    // stands where it stood, with the bar over it (JournalEditorScreen then brings it clear of the entry's own bar under it).
    const takeBack = (/** @type {Element} */ field, /** @type {number} */ diff) => {
      const by = slid(), column = field.closest('.screen-scroll');
      const was = column ? column.scrollTop : 0;
      taking = true;
      root.style.setProperty(field.closest(PAGE) ? '--kb-page' : '--keyboard-height', Math.round(diff) + 'px');
      if (column) column.scrollTop = was + by;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      setTimeout(() => {
        taking = false;
        tries = open && slid() > 1 ? tries + 1 : 0;   // still sliding, or it keeps its slide
        if (tries && column) column.scrollTop = was;
        update();
      }, 120 << Math.min(tries, 2));   // Safari holds on to its slide while the keyboard is on its way
    };
    // The browser keeps its slide: the page is drawn that much lower and the column goes up by it, so that the line stays
    // where the browser put it, and nothing has moved for the browser.
    const follow = (/** @type {number} */ by, /** @type {Element | null} */ field) => {
      const column = field && field.closest('.screen-scroll');
      if (column) column.scrollTop += by - lower;
      lower = by;
      if (by) root.style.setProperty('--kb-slid', by + 'px'); else root.style.removeProperty('--kb-slid');
    };
    const mark = () => {
      const inset = parseFloat(root.style.getPropertyValue('--inset-bottom')) || 0;
      // A pinch-zoom shrinks the visual viewport too: that is not a keyboard.
      root.classList.toggle('kb-up', (open && !zoomed()) || inset > IME_INSET_PX);
    };
    const update = () => {
      // Difference between layout viewport and visual viewport ≈ keyboard.
      // Some browsers (notably older Android WebViews) report a small
      // residual diff (~1-3px) even when the keyboard is closed — clamp
      // anything under 80px to 0 so we don't shift overlays for noise.
      const diff = Math.max(0, tall() - vv.height);
      // The keyboard's top edge in layout coordinates is offsetTop + height:
      // Chrome also PANS the visual viewport up to the focused field, and a
      // bare diff then lifts fixed sheets a second time, past the top of
      // the screen (lw1 2026-09-26, S22: the note box hidden above view).
      // The 80px clamp stays on the raw diff, which says the keyboard is open.
      const was = open;
      open = diff > 80;
      if (!open) tries = 0;
      const kh = open ? Math.max(0, Math.round(diff - (vv.offsetTop || 0))) : 0;
      root.style.setProperty('--keyboard-height', kh + 'px');
      mark();
      // A field of the page itself (a sheet's field lifts its own sheet). (scrollY: Safari's slide; Chrome only looks
      // further down, and kh has that.)
      if (taking && open) return;
      const field = document.activeElement;
      const room = open && vv.height >= PAGE_MIN_PX && root.classList.contains('kb-up') && !!field;
      const fit = room && !!field.closest(PAGE);
      const slide = (fit || (room && (window.scrollY > 0 || field.closest(TURNED)))) && slid() > 1 ? Math.round(slid()) : 0;
      if (open && finger && (slide || lower)) return;
      if (slide && !lower && tries < 4 && !(window.scrollY > 0 && slide <= KEPT_PX)) { takeBack(field, diff); return; }
      if (slide !== lower) follow(slide, fit ? field : null);
      // Taken off, never set to 0: a value on the root that goes or comes has the browser restyle every element of
      // the page, and the next page opened would take the 0 off again (use-scroll-memory), 50 ms on an S22.
      if (fit) root.style.setProperty('--kb-page', Math.round(diff) + 'px'); else root.style.removeProperty('--kb-page');
      pageToTop(was && !open);
    };
    const settle = () => pageToTop();
    const onTouch = (/** @type {TouchEvent} */ e) => { finger = !!e.touches && e.touches.length > 0; if (!finger && open && (lower || slid() > 1)) update(); };
    const noTouch = hearAll(document, FINGER, onTouch);
    const onScroll = (/** @type {Event} */ e) => { if (e.target === document) pageToTop(); };
    // The APK writes --inset-bottom onto the root's style whenever the insets change (JsBridge.setCssProperties).
    const watch = typeof MutationObserver === 'function' ? new MutationObserver(mark) : null;
    if (watch) watch.observe(root, { attributes: true, attributeFilter: ['style'] });
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    document.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', settle);
    window.addEventListener('pageshow', settle);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.removeEventListener('scroll', onScroll);
      noTouch();
      window.removeEventListener('resize', settle);
      window.removeEventListener('pageshow', settle);
      if (watch) watch.disconnect();
      root.classList.remove('kb-up');
      root.style.setProperty('--keyboard-height', '0px');
      root.style.removeProperty('--kb-page');
      root.style.removeProperty('--kb-slid');
    };
  }, []);
}
