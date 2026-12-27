/* ═══════════════════════════════════════════════════════════════════════
   toast — transient bottom-of-screen notification primitive
   ═══════════════════════════════════════════════════════════════════════
   Generic show/hide-and-auto-dismiss for in-app toast notifications.
   Consolidates the "create-or-reuse a DOM element + classList.add('show')
   + setTimeout to remove" pattern that previously lived bespoke inside
   the journal's milestone toast (removed 2026-10-05). The 4 W2.6 alert()
   sites (export-success, export-failed, import-not-recognized, import-
   complete) call into the same primitive.

   The CSS appearance is the CALLER's concern via the `className` option;
   this utility owns ONLY the lifecycle. Each consumer's stylesheet
   defines the toggle from hidden → visible via `.show` (or the caller's
   chosen class).

   ROOT-EXIT-TOAST EXCEPTION:
   src/utils/root-exit-toast.js intentionally manages its own DOM with
   inline styles + opacity-controlled show/hide because 14 vitest cases
   pin its contract (el.style.opacity === '1' when armed, etc.). The
   arm/disarm/isArmed semantics are unique (two-tap-to-exit window) and
   the inline-style contract is load-bearing for those tests. A future
   tidy pass can consolidate it; this utility ignores it for now.

   API:
     showToast({ id, html, className, durationMs, ariaLive, onHide })
       Show or update a toast. Reuses the DOM element with the given id
       if it already exists; creates it otherwise. After durationMs,
       auto-hides via `.show` class removal. durationMs=0 means show
       indefinitely (caller must hideToast manually). onHide runs once
       when this showing ends (hide, timer, or the next show of the id).

     hideToast(id)
       Hide a toast immediately + cancel its pending auto-hide timer.
       Disables the buttons inside it (a faded toast is no target).
       Idempotent; safe to call on an unknown id.

     _resetToasts()
       TEST-ONLY. Tear down every tracked toast element + clear every
       pending timer. Used by vitest beforeEach for isolation.

   SHARED STATE (bundles-n2, audit 2026-11-23): bundles b and d each bundle
   a copy of this module. The timers, the onHide callbacks and the stacking
   order live in sharedState, so a b toast (Copy, Share, journal) and a d
   toast ("Highlighted · Undo") stack, and a re-show from one copy cancels
   the other copy's pending hide.
   ═══════════════════════════════════════════════════════════════════════ */

import { sharedState } from './shared-state.js';

/** @type {{ hideTimers: Map<string, ReturnType<typeof setTimeout>>, onHide: Map<string, () => void>, shownAt: Map<string, number>, seq: number, emptyTimers?: Map<string, ReturnType<typeof setTimeout>>, sayTimers?: Map<string, ReturnType<typeof setTimeout>> }} */
const _st = sharedState('toast', () => ({ hideTimers: new Map(), onHide: new Map(), shownAt: new Map(), seq: 0, emptyTimers: new Map(), sayTimers: new Map() }));

/**
 * lw-check-6 (TalkBack pass, 2026-12-03): a hidden toast went only to opacity 0, so its words stayed in the
 * accessibility tree: TalkBack landed on "Updated · What's new, status" at the end of every screen and spoke it
 * again on letter opens, long after it faded. Once the fade is over (.vot-toast's opacity transition is 220 ms)
 * the hidden toast is emptied; the next showing writes its words anew, so its live region still announces them.
 * lw-check-7: emptying a live region that is still in the tree is a change TalkBack speaks too (a bare "status"
 * after every toast), so the faded toast first leaves the tree (aria-hidden), then is emptied; a showing takes
 * aria-hidden off in the same task it writes its words, and those are announced (emulator, TalkBack 16).
 */
export const TOAST_FADE_MS = 300;
/** Per-id "empty it once faded" timers. @type {Map<string, ReturnType<typeof setTimeout>>} */
const _emptyTimers = _st.emptyTimers || (_st.emptyTimers = new Map());
/** @param {string} id */
function _cancelEmpty(id) {
  const t = _emptyTimers.get(id);
  if (t != null) { clearTimeout(t); _emptyTimers.delete(id); }
}

/**
 * A toast is seen at once and said a beat later (2026-12-22, TalkBack 16 on the S22). Most toasts come with a change of
 * the page itself (the bookmark's sign in the text, a highlight, a row gone), and Android drops a live region's words
 * that come in the same moment: "Bookmarked this place", "Bookmark deleted" and their Undo were never spoken. So the
 * region is off while the page changes, and is turned on, its words written once more, when that is over.
 */
export const TOAST_SAY_MS = 400;
/** Per-id "say it now" timers. @type {Map<string, ReturnType<typeof setTimeout>>} */
const _sayTimers = _st.sayTimers || (_st.sayTimers = new Map());
/** @param {string} id */
function _cancelSay(id) {
  const t = _sayTimers.get(id);
  if (t != null) { clearTimeout(t); _sayTimers.delete(id); }
}

/**
 * How long an offer (Undo, Try again) stays. A press from a key or a screen reader's double tap gets 20 s: the button
 * stands last on the page and 5 s was over before anyone could step to it (access, 12-23). A key's click has detail 0;
 * TalkBack's in Chrome looks like a mouse's (detail 1, pointerType 'mouse': read on the S22, Chrome 159), on a phone.
 * @param {number} ms what a finger gets @returns {number}
 */
export function offerMs(ms) {
  const e = /** @type {any} */ (globalThis).event;
  return ms > 0 && e && e.isTrusted && /^(click|key)/.test(e.type)
    && (!e.detail || (e.pointerType === 'mouse' && /Android/.test(navigator.userAgent))) ? Math.max(ms, 20000) : ms;
}

/**
 * Per-id auto-hide timers so a re-show before the previous duration
 * elapses cancels the pending hide (preventing the new content from
 * fading prematurely).
 *
 * @type {Map<string, ReturnType<typeof setTimeout>>}
 */
const _hideTimers = _st.hideTimers;

/**
 * W55: per-id "this showing ended" callbacks (showToast's opts.onHide). A
 * toast that IS a control (the update toast's "Tap to continue listening.")
 * wires its element, and the element outlives the showing; its owner takes
 * the wiring off here.
 *
 * @type {Map<string, () => void>}
 */
const _onHide = _st.onHide;

/** @param {string} id */
function _endShowing(id) {
  const fn = _onHide.get(id);
  if (!fn) return;
  _onHide.delete(id);
  try { fn(); } catch (_e) { /* one caller's cleanup never breaks the toast */ }
}

/**
 * Show a transient toast. Creates the DOM element with the given id on
 * first call; reuses it on subsequent calls (so repeated show()s
 * present updated content without flashing).
 *
 * @param {object} opts
 * @param {string} opts.id          - stable DOM id (e.g. 'vot-toast-info')
 * @param {string} [opts.text]      - content set via textContent (SAFE — the
 *                                    recommended path for any dynamic/runtime
 *                                    string). Takes precedence over opts.html.
 * @param {string} [opts.html]      - content set via innerHTML — TRUSTED STATIC
 *                                    markup ONLY (e.g. a <b>/<button>/styled
 *                                    <span>). NEVER pass user/corpus text here;
 *                                    use opts.text instead. (SEC-2)
 * @param {string} [opts.className] - CSS class (defaults to opts.id)
 * @param {number} [opts.durationMs] - auto-hide after this many ms;
 *                                     0 or negative = no auto-hide
 *                                     (default 3000)
 * @param {string} [opts.ariaLive]   - aria-live attribute (default
 *                                     'polite'; pass 'assertive' for
 *                                     errors / urgent notices)
 * @param {() => void} [opts.onHide] - runs once when this showing ends:
 *                                     hideToast, the auto-hide timer, or
 *                                     the next showToast of the same id
 * @returns {void}
 */
/* FSET (sy-notices): two toasts up at once stack instead of the newer covering the older's words. Each showing
   toast is pushed off its anchor edge by the toasts shown before it (oldest nearest the edge), 8 px apart. */
const _shownAt = _st.shownAt;
function _restack() {
  if (typeof document === 'undefined') return;
  const live = [];
  _shownAt.forEach(function (seq, tid) {
    const t = document.getElementById(tid);
    if (t && t.classList.contains('show')) live.push([seq, t]); else _shownAt.delete(tid);
  });
  live.sort((a, b) => a[0] - b[0]);
  let off = 0;
  live.forEach(function (pair) {
    const t = pair[1];
    let top = '';
    try { top = getComputedStyle(t).getPropertyValue('--dock-toast-top').trim(); } catch (_e) { /* no CSSOM */ }
    const topAnchored = top && top !== 'auto';
    t.style.marginBottom = !topAnchored && off ? off + 'px' : '';
    t.style.marginTop = topAnchored && off ? off + 'px' : '';
    off += (t.offsetHeight || 0) + 8;
  });
}

export function showToast(opts) {
  if (typeof document === 'undefined') return;
  const id = opts && opts.id;
  // Wave-0: an id-less call used to return SILENTLY — a bare-string call
  // (showToast('msg')) looked like it worked and showed nothing. Warn so the
  // mistake surfaces in the console during development instead of shipping
  // as a dead toast.
  if (!id) {
    try { console.warn('showToast without an id shows nothing', opts); } catch (_e) { /* console can throw in exotic hosts */ }
    return;
  }
  const html = (opts && opts.html != null) ? opts.html : '';
  const className = (opts && opts.className) || id;
  const asked = (opts && opts.durationMs != null) ? opts.durationMs : 3000;
  const durationMs = /-(undo|action)/.test(className) ? offerMs(asked) : asked;
  const ariaLive = (opts && opts.ariaLive) || 'polite';

  // The previous showing of this id ends here: its content is replaced below.
  _endShowing(id);
  _cancelEmpty(id);
  if (opts && typeof opts.onHide === 'function') _onHide.set(id, opts.onHide);

  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    document.body.appendChild(el);
  }
  // The look is this showing's own: an offer after a plain notice under the same id ("Play 15 more minutes" after the
  // KJV line) kept the notice's class, and its button could not be pressed.
  el.className = className + (el.classList.contains('show') ? ' show' : '');
  // n198: reapplied on every call, so a later showToast on the same id gets its own ariaLive
  // instead of keeping whatever the first call set.
  el.removeAttribute('aria-hidden'); // a faded toast left the tree (hideToast); this showing is in it again
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'off');
  _cancelSay(id);
  _sayTimers.set(id, setTimeout(function () {
    _sayTimers.delete(id);
    if (!el || !el.classList.contains('show')) return;
    el.setAttribute('aria-live', ariaLive);
    const words = el.firstChild;
    if (words && words.nodeType === 3) el.replaceChild(words.cloneNode(), words);
  }, TOAST_SAY_MS));
  // Update content; force reflow so the .show transition kicks in even when called on
  // an already-visible toast. SEC-2: textContent (opts.text) is the safe default for any
  // dynamic string; opts.html is for TRUSTED static markup only.
  if (opts && opts.text != null) {
    el.textContent = opts.text;
  } else {
    el.innerHTML = html;
  }
  void el.offsetHeight;
  el.classList.add('show');
  _shownAt.set(id, ++_st.seq);
  _restack();

  // Cancel any pending auto-hide for this id; re-arm if requested.
  const prev = _hideTimers.get(id);
  if (prev != null) clearTimeout(prev);
  if (durationMs > 0) {
    _hideTimers.set(id, setTimeout(function () {
      hideToast(id);
    }, durationMs));
  } else {
    _hideTimers.delete(id);
  }
}

/**
 * Hide a toast immediately. Removes the `.show` class (CSS handles
 * the fade-out transition); leaves the DOM element in place for
 * reuse on the next showToast() call.
 *
 * Idempotent — safe to call on an unknown id.
 *
 * @param {string} id
 * @returns {void}
 */
export function hideToast(id) {
  if (typeof document === 'undefined' || !id) return;
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove('show');
    // W55: opacity 0 leaves a button in Tab order and under the finger (the CSS
    // drops the pointer for .vot-toast-action/-undo); disabled takes it out of
    // both and keeps the text readable. Every show rewrites the content, so the
    // next showing brings fresh buttons.
    el.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    // lw-check-6: out of the accessibility tree once the fade is over (see TOAST_FADE_MS).
    _cancelSay(id);
    _cancelEmpty(id);
    _emptyTimers.set(id, setTimeout(function () {
      _emptyTimers.delete(id);
      if (!el.classList.contains('show')) { el.setAttribute('aria-hidden', 'true'); el.textContent = ''; }
    }, TOAST_FADE_MS));
  }
  _shownAt.delete(id);
  _restack();
  _endShowing(id);
  const prev = _hideTimers.get(id);
  if (prev != null) {
    clearTimeout(prev);
    _hideTimers.delete(id);
  }
}

/**
 * A toast whose one button puts things back ("Stopped · Undo", "History cleared · Undo"). Toasts share one spot, and
 * this one carries an action, so any other toast up steps aside. The text goes in as text; the button is built.
 * @param {string} id @param {string} text @param {() => void} onUndo
 * @param {{ label?: string, durationMs?: number, onHide?: () => void }} [opts] onHide: showToast's, when Undo is no longer offered
 * @returns {void}
 */
export function showUndoToast(id, text, onUndo, opts) {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.vot-toast.show').forEach((el) => { if (el.id && el.id !== id) hideToast(el.id); });
  showToast({ ...opts, id, className: 'vot-toast vot-toast-undo', durationMs: (opts && opts.durationMs) || 5000, text });
  const el = document.getElementById(id);
  if (!el) return;
  el.querySelectorAll('.vot-undo-btn').forEach((b) => b.remove());   // a second action inside the window re-uses the toast
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'vot-undo-btn';
  undo.textContent = (opts && opts.label) || 'Undo';
  undo.addEventListener('click', () => {
    onUndo();
    hideToast(id);
  }, { once: true });
  el.appendChild(undo);
}

/**
 * TEST-ONLY. Tear down every tracked toast DOM element + clear every
 * pending auto-hide timer. Used by vitest beforeEach for isolation.
 *
 * @returns {void}
 */
export function _resetToasts() {
  for (const id of _hideTimers.keys()) {
    const timer = _hideTimers.get(id);
    if (timer != null) clearTimeout(timer);
  }
  _hideTimers.clear();
  _emptyTimers.forEach(function (t) { clearTimeout(t); });
  _emptyTimers.clear();
  _sayTimers.forEach(function (t) { clearTimeout(t); });
  _sayTimers.clear();
  _onHide.clear();
  _shownAt.clear();
  if (typeof document === 'undefined') return;
  // Remove every toast element matching `[id^="vot-toast"]`. Cheaper than
  // tracking all ids.
  const selectors = [
    '[id^="vot-toast"]',
  ];
  for (const sel of selectors) {
    document.querySelectorAll(sel).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
  }
}
