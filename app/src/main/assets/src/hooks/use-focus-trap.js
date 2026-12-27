/* ═══════════════════════════════════════════════════════════════════════
   useFocusTrap — keyboard focus containment for modal dialogs (W10 / [13])
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   Sheets and dialogs registered with useModalRegistry already own Escape
   (the W1.5(c) dispatcher) — but Tab still walked OUT of an open dialog
   into the inert page behind it (desktop PWA keyboard nav; the code half
   of the "deep accessibility" track — the TalkBack device walk stays
   owner-side). This hook contains Tab/Shift+Tab inside the dialog,
   focuses the dialog on open, and restores focus to the previously
   focused element on close.

   USAGE (2 lines per dialog):
     const trapRef = useFocusTrap(isOpen);
     <div className="my-dialog" ref={trapRef}>…</div>

   BEHAVIOR:
     - On activate: remembers document.activeElement, then focuses the
       first element carrying [data-autofocus] (or, when that element is a
       container that cannot take focus, its first focusable), else the
       first focusable, else the container itself (tabIndex -1 is applied
       if absent). A sheet whose first focusable is its × opens on its own
       name instead (aria-labelledby, or its h2): a screen reader said "Close" and
       never which sheet it was, and Enter shut what had just opened. A root marked [data-focus-self] takes focus itself, so a
       card opened by a TAP does not open with a focus ring on its first
       control; Tab still walks into it (the Scripture Web's cards, sw1).
       A sheet that asks marks its title [data-autofocus] tabindex -1: the
       question is where the reader lands, and the next step is an answer.
     - Tab on the last focusable wraps to the first; Shift+Tab on the
       first wraps to the last. Focus that escaped the container (e.g.
       a programmatic .focus() elsewhere) is pulled back on the next Tab.
     - On deactivate/unmount: restores focus to the remembered element
       when it is still in the document, or to where opts.returnFocus
       names, when the dialog knows better (the Scripture Web's go-to: a
       place chosen sends the keyboard home to the web, not back to the
       search button that opened the box). When the remembered element went
       with what the dialog did (a deleted bookmark's row), what stands in
       its place now takes focus (utils/focus-return.js spotOf).

   STACKED MODALS: a module-level stack tracks every active trap; only
   the TOPMOST trap's keydown handler acts. Without this, a dialog opened
   over another (NoteSheet → NotebookPicker) would have BOTH traps
   fighting over every Tab press.

   WHAT IS NOT DRAWN IS NO STOP: a sheet that asks hides its × (app.css
   ".ui-sheet.has-foot .sheet-handle-back"), and the × is its first button.
   focus() on it did nothing, so "Delete this bookmark?" opened with the
   reader still on the page behind, and Tab could not get them in. The two
   ends of the Tab order are looked for among controls whose computed
   display and visibility show them (offsetParent and getClientRects read as
   always hidden under jsdom; getComputedStyle does not).
   ═══════════════════════════════════════════════════════════════════════ */

import { takeFocusReturn, offerFocusReturn, focusPlace, pageHeading, focusHeading, spotOf, isShown, FOCUSABLE_SELECTOR } from '../utils/focus-return.js';

/** @type {HTMLElement[]} stack of active trap containers; last = topmost */
const _trapStack = [];

/**
 * @param {HTMLElement} root
 * @returns {HTMLElement[]}
 */
function _focusables(root) {
  return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR));
}

/** The first of `items` that is drawn, from the front (or, `back`, from the end).
 * @param {HTMLElement[]} items @param {HTMLElement} root @param {boolean} [back] @returns {HTMLElement | undefined} */
function _edge(items, root, back) {
  const step = back ? -1 : 1;
  for (let i = back ? items.length - 1 : 0; i >= 0 && i < items.length; i += step) if (isShown(items[i], root)) return items[i];
  return undefined;
}

/**
 * Contain keyboard focus inside a dialog while `active` is true.
 *
 * @param {boolean} active - trap engaged while true (same flag that renders
 *   the dialog; the ref must be attached to the dialog's root element).
 * @param {{ modal?: boolean, returnFocus?: (prev?: HTMLElement | null) => (HTMLElement | null | undefined) }} [opts] -
 *   `modal: false` (the companion rail's docked panels) neither takes focus nor contains
 *   Tab; it only returns focus on close (see _returnFocusOnClose). `returnFocus` (a modal
 *   trap's) is asked on close where focus goes in place of the element focused when the
 *   dialog opened (it is given that one); null or undefined keeps that element. Read at close, so it may change
 *   from render to render. A non-modal panel's is asked only where the element it was opened from is gone.
 * @returns {{ current: HTMLDivElement | null }} ref to attach to the dialog root
 *   (every dialog root in the app is a <div>)
 */
export function useFocusTrap(active, opts) {
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const modal = !(opts && opts.modal === false);
  const returnRef = React.useRef(opts && opts.returnFocus);
  returnRef.current = opts && opts.returnFocus;

  React.useEffect(() => {
    if (!active) return undefined;
    const root = ref.current;
    if (!root) return undefined;

    const prev = /** @type {HTMLElement | null} */ (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    if (!modal) return _returnFocusOnClose(root, prev, returnRef);
    const spot = spotOf(prev);
    // lw-check-6: an opener that goes as it opens this (the selection toolbar) offered the place it was about.
    const offered = takeFocusReturn();
    _trapStack.push(root);

    // Initial focus: if the dialog already focused something of its own
    // (React autoFocus on the wipe input / note textarea), respect it —
    // the trap must never fight a dialog's designed focus. Otherwise:
    // [data-autofocus] wins, else first focusable, else the container
    // itself (given tabIndex -1 so .focus() works on a plain div).
    const already = document.activeElement;
    if (!root.contains(already)) {
      let preferred = /** @type {HTMLElement | null} */ (root.querySelector('[data-autofocus]'));
      // [data-autofocus] may mark a region (the Answers commandment sheet marks
      // its topic list): .focus() on a plain div is a silent no-op, so a
      // container that cannot take focus hands it to its first focusable.
      if (preferred && !preferred.hasAttribute('tabindex') && !preferred.matches(FOCUSABLE_SELECTOR)) {
        preferred = _edge(_focusables(preferred), root) || null;
      }
      const first = _edge(_focusables(root), root);
      const named = first && first.matches('[aria-label^="Close"]') && (document.getElementById(root.getAttribute('aria-labelledby') || '') || root.querySelector('h2'));
      const target = root.hasAttribute('data-focus-self') ? root : (preferred || named || first || root);
      if (target === named) target.setAttribute('tabindex', '-1');
      if (target === root && !root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      try { target.focus(); } catch (_e) { /* best-effort */ }
    }

    /** @param {KeyboardEvent} e */
    const onKeyDown = (e) => {
      if (e.key !== 'Tab') return;
      // Stacked modals: only the topmost trap steers Tab.
      if (_trapStack[_trapStack.length - 1] !== root) return;
      const items = _focusables(root);
      const first = _edge(items, root);
      const last = _edge(items, root, true);
      if (!first || !last) { e.preventDefault(); try { root.focus(); } catch (_e2) { /* best-effort */ } return; }
      const cur = document.activeElement;
      const inside = root.contains(cur);
      // the container itself ([data-focus-self]): Tab steps in to the first, Shift+Tab to the last
      if (cur === root) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
      // a sheet's title that took focus is no Tab stop: with nothing before it, Shift+Tab goes round to the last
      const past = (/** @type {number} */ side, /** @type {HTMLElement} */ end) => cur instanceof Node && !!(cur.compareDocumentPosition(end) & side);
      if (e.shiftKey) {
        if (!inside || cur === first || past(Node.DOCUMENT_POSITION_FOLLOWING, first)) { e.preventDefault(); last.focus(); }
      } else if (!inside || cur === last || past(Node.DOCUMENT_POSITION_PRECEDING, last)) {
        e.preventDefault(); first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const i = _trapStack.lastIndexOf(root);
      if (i !== -1) _trapStack.splice(i, 1);
      // Restore focus to where the user was before the dialog opened, or where the dialog says.
      // preventScroll: giving focus back must not move the page. A sheet that sends the reader
      // somewhere (an Answers topic's Contents jump) closes AFTER it scrolled, and a plain focus()
      // scrolled its trigger at the top back into view, so every jump snapped back to the top.
      const ask = returnRef.current;
      // A menu's choice that opens the next sheet (a bookmark's Rename): that sheet's field has the caret already, and
      // giving focus back took it away, so the first letters typed went nowhere. The next sheet gives it back.
      const cur = document.activeElement;
      const next = cur && !root.contains(cur) ? cur.closest('[aria-modal="true"]') : null;
      // (A trap set on a wrapper has its dialog inside it. The tab page is a dialog itself, and the sheets inside it are others.)
      if (next && !_trapStack.some((r) => r === next || (r.contains(next) && !r.matches('[aria-modal="true"]')))) { offerFocusReturn(prev && prev !== document.body && prev.isConnected ? prev : offered); return; }
      const to = (typeof ask === 'function' && ask(prev)) || prev;
      if (to && to !== document.body && document.contains(to)) {
        try { to.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
        if (document.activeElement !== to) focusPlace(to);   // a verse takes the focus only as a place
      } else if (offered) {
        // The opener is gone (or focus was nowhere): back to the place it offered, not <body> ("Webview").
        focusPlace(offered);
      } else if (spot && spot.focus()) {
        // The opener went with what was done here (a deleted row): the row in its place has focus now.
      } else if (!document.activeElement || document.activeElement === document.body || root.contains(document.activeElement)) {
        // Opened from nowhere (the first-run tour, a sheet the app raised): the page's heading (lw-check-7).
        focusHeading(pageHeading());
      }
    };
  }, [active, modal]);

  return ref;
}

/* A NON-modal panel (sweep mw10: the rail's docked footnote / scripture panel) takes no focus and traps
   nothing, but closing it makes it inert, and focus inside an inert panel falls to <body>: the reader
   loses their place in the Tab order. So when it closes with focus inside it (or lost from inside it),
   focus goes back to where it was when the panel opened (the marker that opened it). Focus the reader
   moved elsewhere is left alone; so are words chosen in the page.
   @param {HTMLElement} root @param {HTMLElement | null} prev
   @param {{ current: (() => (HTMLElement | null | undefined)) | undefined }} returnRef @returns {() => void} */
function _returnFocusOnClose(root, prev, returnRef) {
  let inside = root.contains(document.activeElement);
  const onIn = () => { inside = true; };
  /** @param {FocusEvent} e */
  const onOut = (e) => { if (e.relatedTarget instanceof Node && !root.contains(e.relatedTarget)) inside = false; };
  root.addEventListener('focusin', onIn);
  root.addEventListener('focusout', onOut);
  return () => {
    root.removeEventListener('focusin', onIn);
    root.removeEventListener('focusout', onOut);
    // Words being chosen in the page put the note card away (use-note-place.js): a focus that moves now lets go of them.
    const chosen = document.getSelection();
    if (chosen && !chosen.isCollapsed && !root.contains(chosen.anchorNode)) return;
    const cur = document.activeElement;
    const lost = !cur || cur === document.body || root.contains(cur);
    const to = prev && prev !== document.body && prev.isConnected && !root.contains(prev) ? prev : returnRef.current && returnRef.current();
    if (inside && lost && to) {
      try { to.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
    }
  };
}
