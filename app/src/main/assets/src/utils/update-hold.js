/* ═══════════════════════════════════════════════════════════════════════
   update-hold — the app-update reload waits for unsaved work (ds2, 2026-10-13)
   ═══════════════════════════════════════════════════════════════════════

   sw-register.js reloads an open page onto a new build wherever the reader is
   (Corbin 2026-09-10), and the app's own restore carries the screen, scroll and
   playback across. Three things it cannot carry: a note being typed (NoteSheet
   keeps the text in React state only), a voice memo (MediaRecorder's chunks
   live in memory until stop) and a backup import (a reload mid-apply aborts it,
   or leaves the media replaced and the stores still old). While one of them is
   open it holds the reload here, and the reload runs once the last one lets go.

   The same holds stop HydrationGate's late-load remount (id-datasafe 80, s01.5),
   which would throw a typed note or a take in progress away just the same. The
   journal editor holds only that remount (`remountOnly`): it saves as it goes,
   so an update reload restores it, but a remount before its store has loaded
   would flush its last words into a store that is not there yet.

   And the keys themselves (2026-12-23), so no page goes from under the fingers: a name typed in a sheet
   holds both for as long as the sheet is there, a word half typed on a page until the keys rest
   (readerIsTyping). The update takes the first short pause (UPDATE_PAUSE_MS): a reader in the middle of
   something does not make it wait (Corbin 11-20), only never between two letters.

   Bundle-b: sw-register reads it directly; every other bundle reaches it through
   the window globals `holdUpdateReload` and `useUpdateHold` (_entry-b.js), so
   there is one list per page. */

/** @type {Map<number, { reason: string, reload: boolean }>} */
const _holds = new Map();
let _next = 1;
/** @type {Array<() => void>} */
let _waiters = [];

/** @returns {number} how many holds stop the reload (a remountOnly hold does not) */
function _reloadHoldCount() {
  let n = 0;
  for (const h of _holds.values()) if (h.reload) n++;
  return n;
}

/**
 * Hold the app-update reload, and the late-load remount, until the returned release runs
 * (calling it twice is harmless).
 * @param {string} reason - what is open, for the diagnostic log ('note', 'recording', 'backup')
 * @param {{ remountOnly?: boolean }} [opts] - remountOnly: hold the late-load remount only
 * @returns {() => void}
 */
export function holdUpdateReload(reason, opts) {
  const id = _next++;
  const reload = !(opts && opts.remountOnly);
  _holds.set(id, { reason: String(reason || 'unnamed'), reload });
  return () => {
    if (!_holds.delete(id) || !reload || _reloadHoldCount()) return;
    const run = _waiters;
    _waiters = [];
    for (const fn of run) { try { fn(); } catch (_e) { /* one waiter must not stop the next */ } }
  };
}

/** A field on a page holds the late-load remount only while the reader typed in it this recently, */
export const TYPING_IDLE_MS = 30000;
/** and the update's reload for a pause this short. */
export const UPDATE_PAUSE_MS = 5000;
/** How often a waiter held by the keys looks again. */
export const TYPING_RECHECK_MS = 1000;

const _TEXT_INPUT = /^(?:|text|search|email|url|tel|number|password)$/;
/** @param {any} el */
const _isTextField = (el) => (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && _TEXT_INPUT.test((el.getAttribute('type') || '').toLowerCase())))
  && !el.readOnly && !el.disabled;

let _lastTypedAt = 0;
/** The field typed into last. @type {any} */
let _typedIn = null;
if (typeof document !== 'undefined') {
  document.addEventListener('input', (e) => { _lastTypedAt = Date.now(); if (_isTextField(e.target)) _typedIn = e.target; }, true);
}

/** True while the field the reader types into has focus. In a sheet the words live in the sheet alone, so there
 *  neither a pause ends it nor the phone's Done, which takes the focus and leaves the name unsaved: the sheet
 *  does. @param {number} [pause] the keys rest after this long @returns {boolean} */
export function readerIsTyping(pause = TYPING_IDLE_MS) {
  if (!_lastTypedAt) return false;
  if (_typedIn && _typedIn.isConnected && _typedIn.value && _typedIn.closest('[role="dialog"]')) return true;
  const el = /** @type {any} */ (document.activeElement);
  const sinceTyped = Date.now() - _lastTypedAt;   // negative: the clock was set back
  if (!el || sinceTyped < 0 || sinceTyped > pause) return false;   // an autofocus field nobody types in
  return el.isContentEditable || _isTextField(el);
}

/** What holds the reload now; empty when nothing does. @returns {string[]} */
export function updateHolds() {
  const held = [..._holds.values()].filter((h) => h.reload).map((h) => h.reason);
  return readerIsTyping(UPDATE_PAUSE_MS) ? held.concat('typing') : held;
}

/** What holds HydrationGate's late-load remount now (every hold does). @returns {string[]} */
export function remountHolds() {
  return [..._holds.values()].map((h) => h.reason);
}

/** Run `fn` once nothing holds the reload: now when nothing does, else on the last release, or once the keys rest. @param {() => void} fn */
export function whenUpdateUnheld(fn) {
  if (_reloadHoldCount()) _waiters.push(fn);
  else if (readerIsTyping(UPDATE_PAUSE_MS)) setTimeout(() => whenUpdateUnheld(fn), TYPING_RECHECK_MS);
  else fn();
}

/* THE LAZY-ASK RELOAD (lw-data-13). After a takeover the corpus loader (index.html) reloads at once when the
   reader asks for code the old build cannot serve, holds or not (the 11-20 ruling). A voice memo still
   recording keeps its audio in memory, so it registers a flush here: the loader gives every flush at most
   `capMs` to land its write, then reloads whatever happened. A flush, never a wait on the reader. */
/** @type {Set<() => any>} */
const _flushers = new Set();

/**
 * Run `fn` (it may return a promise) before a lazy-ask reload. Returns the unregister.
 * @param {() => any} fn
 * @returns {() => void}
 */
export function beforeLazyReload(fn) {
  _flushers.add(fn);
  return () => { _flushers.delete(fn); };
}

/**
 * Start every registered flush; null when none is registered (the reload then runs at once, as before).
 * @param {number} capMs - the longest the reload waits for them
 * @returns {Promise<void> | null}
 */
export function flushBeforeLazyReload(capMs) {
  if (!_flushers.size) return null;
  const all = [..._flushers].map((fn) => {
    try { return Promise.resolve(fn()).catch(() => undefined); } catch (_e) { return Promise.resolve(); }
  });
  return Promise.race([
    Promise.all(all).then(() => undefined),
    new Promise((resolve) => { setTimeout(resolve, capMs); }),
  ]);
}

export function _resetForTests() {
  _holds.clear();
  _waiters = [];
  _next = 1;
  _lastTypedAt = 0;
  _typedIn = null;
  _flushers.clear();
}
