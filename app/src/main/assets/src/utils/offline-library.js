/* ═══════════════════════════════════════════════════════════════════════
   offline-library — is the PWA's offline library complete? One-tap repair.
   ═══════════════════════════════════════════════════════════════════════
   A tiny external store (useSyncExternalStore shape) behind
   OfflineLibraryBanner. Web only, bundle-d. B5, 2026-09-22.

   The service worker's install downloads the whole text library for
   offline use, best-effort: a dropped connection leaves files out and the
   install still succeeds (one missing file is no reason to refuse a good
   build). Until B5 the only trace was a console warning and a DiagnosticLog
   line: the app looked healthy until a book would not open on a plane.

   start() runs once per page load: when the worker is active it waits
   START_DELAY_MS (past the boot; in a tab in the back not at all: it may
   be put to sleep any moment) and asks CHECK_OFFLINE. The worker
   answers from its caches, not from a record of what an install believed
   it did. REPAIR_OFFLINE fetches ONLY the missing files and answers with
   a fresh read of the caches, so "complete" is said only when every file
   really is there. No answer (an older worker without these messages, a
   timeout) is "unknown" at start and still incomplete after a repair:
   never a false "complete".

   WHAT IS MISSING IS FETCHED WITHOUT A WORD (12-23): fill(), at every open,
   whenever the connection comes back, and when he comes back to a tab that
   went to sleep in the middle of it. A first visit always starts so:
   the worker is at work once it has the shell and the letters, and the
   rest of the library comes behind the reader. Somebody in his first
   letter used to be told that "91 files didn't download", with a button
   to do what the app can do itself. The strip shows only when files were
   refused with the connection there (a full phone, a file the server does
   not have): never in the first session, and once a week, since Settings
   says it standing. retry() is the reader's own tap, and answers him.
   While a recording he asked for is on its way (12-24) the worker begins
   no further file of a fill: HOLD_OFFLINE holds it for three seconds, and
   is said again every second as long as that lasts.

   phase: unknown | complete | filling | incomplete | retrying | fixed | still
   ═══════════════════════════════════════════════════════════════════════ */

import { isFirstRunSession } from './unasked.js';
import { lineTaken, whenAway } from './opening.js';

export const START_DELAY_MS = 9000;
export const FIXED_SHOW_MS = 4000;
const CHECK_TIMEOUT_MS = 10000;
const REPAIR_TIMEOUT_MS = 180000;
/** A browser ends a worker's job after five minutes: on a very slow line the rest is asked for again, this often. */
const FILL_TIMEOUT_MS = 330000;
const FILL_TURNS = 4;
const HOLD_EVERY_MS = 1000;
/** localStorage: when the strip last came unasked (in cached-store's LS_SKIP_LIST). */
const TOLD_KEY = 'vot-offline-told';
const TELL_EVERY_MS = 7 * 86400000;

function _mayTell() {
  if (isFirstRunSession()) return false;
  try {
    if (Date.now() - Number(localStorage.getItem(TOLD_KEY)) < TELL_EVERY_MS) return false;
    localStorage.setItem(TOLD_KEY, String(Date.now()));
  } catch (_e) { /* storage blocked: it is said */ }
  return true;
}

/** @typedef {{ phase: string, missing: number }} OfflineState */

/** @type {OfflineState} */
let _state = { phase: 'unknown', missing: 0 };
let _dismissed = false;
let _started = false;
/** Which fill is the newest: an older one's answer, or its waiting for one, is over. */
let _filling = 0;
let _version = 0;
/** @type {Set<() => void>} */
const _listeners = new Set();
/** @type {() => any} */
let _getWorker = () => null;
/** @type {(() => void) | null} */
let _onOnline = null;

/* h1104-19: the network returning repairs an incomplete library on its own (no tap): the files a dropped signal
   left out are the ones a reader most needs next time it drops. */
function _listenForOnline() {
  if (_onOnline || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  _onOnline = () => {
    if (_state.phase === 'incomplete' || _state.phase === 'still') void OfflineLibrary.fill();
  };
  window.addEventListener('online', _onOnline);
}

/** @param {OfflineState} next */
function _set(next) {
  _state = next;
  _version += 1;
  _listeners.forEach((cb) => { try { cb(); } catch (_e) { /* a subscriber must not break the others */ } });
}

/**
 * Ask a worker one question over a MessageChannel.
 * @param {any} worker
 * @param {string} type
 * @param {number} timeoutMs
 * @returns {Promise<{ missing: string[], complete: boolean } | null>} null = no usable answer
 */
export function askWorker(worker, type, timeoutMs) {
  return new Promise((resolve) => {
    if (!worker || typeof worker.postMessage !== 'function' || typeof MessageChannel === 'undefined') {
      resolve(null);
      return;
    }
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), timeoutMs);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      const d = e && e.data;
      // Trust only a well-formed, self-consistent reply. A worker that could not
      // read its caches answers with `error` set: that is "unknown", not a status.
      const ok = d && d.type === 'OFFLINE_STATUS' && !d.error && Array.isArray(d.missing)
        && typeof d.complete === 'boolean' && d.complete === (d.missing.length === 0)
        && Number.isInteger(d.total) && d.total > 0 && d.missing.length <= d.total;
      resolve(ok ? d : null);
    };
    try {
      worker.postMessage({ type }, [channel.port2]);
    } catch (_e) {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

export const OfflineLibrary = {
  /** @param {() => void} cb */
  subscribe(cb) { _listeners.add(cb); return () => { _listeners.delete(cb); }; },
  getVersion() { return _version; },
  /** @returns {OfflineState} what the banner should show ('dismissed' hides it) */
  getState() {
    if (_dismissed && (_state.phase === 'incomplete' || _state.phase === 'still' || _state.phase === 'retrying')) {
      return { phase: 'dismissed', missing: _state.missing };
    }
    return _state;
  },
  dismiss() { _dismissed = true; _set({ ..._state }); },

  /**
   * Ask the worker once. Resolves the phase it landed in.
   * @param {() => any} getWorker
   * @param {number} [timeoutMs]
   */
  check(getWorker, timeoutMs) {
    _getWorker = getWorker;
    _listenForOnline();
    return askWorker(getWorker(), 'CHECK_OFFLINE', timeoutMs || CHECK_TIMEOUT_MS).then((status) => {
      if (!status) _set({ phase: 'unknown', missing: 0 });
      else if (status.complete) _set({ phase: 'complete', missing: 0 });
      else _set({ phase: 'incomplete', missing: status.missing.length });
      return _state.phase;
    });
  },

  /** Fetch what is missing without a word. @param {number} [timeoutMs] @param {number} [turns] @returns {Promise<string>} */
  fill(timeoutMs, turns = FILL_TURNS) {
    const before = _state.missing, mine = ++_filling;
    _set({ phase: 'filling', missing: before });
    const hold = () => { if (lineTaken()) _getWorker()?.postMessage({ type: 'HOLD_OFFLINE' }); };
    hold();
    const holding = setInterval(hold, HOLD_EVERY_MS);
    return askWorker(_getWorker(), 'REPAIR_OFFLINE', timeoutMs || FILL_TIMEOUT_MS).then((status) => {
      clearInterval(holding);
      if (_state.phase !== 'filling' || mine !== _filling) return _state.phase;   // the reader tapped Try again meanwhile, or it was asked for anew
      const online = navigator.onLine !== false;
      if (!status && online && turns > 1) return OfflineLibrary.fill(timeoutMs, turns - 1);
      if (status && status.complete) _set({ phase: 'complete', missing: 0 });
      else _set({ phase: status && online && _mayTell() ? 'still' : 'incomplete', missing: status ? status.missing.length : before });
      return _state.phase;
    });
  },

  /** The reader's tap: fetch only the missing files; "fixed" only on a worker's fresh read of a complete library.
      @param {number} [timeoutMs] */
  retry(timeoutMs) {
    const before = _state.missing;
    _dismissed = false;
    _set({ phase: 'retrying', missing: before });
    return askWorker(_getWorker(), 'REPAIR_OFFLINE', timeoutMs || REPAIR_TIMEOUT_MS).then((status) => {
      if (status && status.complete) {
        _set({ phase: 'fixed', missing: 0 });
        setTimeout(() => { if (_state.phase === 'fixed') _set({ phase: 'complete', missing: 0 }); }, FIXED_SHOW_MS);
      } else {
        _set({ phase: 'still', missing: status ? status.missing.length : before });
      }
      return _state.phase;
    });
  },

  /**
   * Once per page load: wait for an active worker, let the boot pass, then
   * check, and fetch what is missing. A page without service workers (the Android
   * WebView, which bundles every file in the APK) never asks.
   */
  start() {
    if (_started) return;
    _started = true;
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    if (typeof PlatformBridge !== 'undefined' && PlatformBridge && PlatformBridge.isAndroid) return;
    const ready = navigator.serviceWorker.ready;
    if (!ready || typeof ready.then !== 'function') return;
    ready.then((reg) => {
      const ask = () => { void OfflineLibrary.check(() => reg && reg.active).then((phase) => { if (phase === 'incomplete') void OfflineLibrary.fill(); }); };
      let looked = false, stay = () => {};
      const look = () => { if (looked) return; looked = true; stay(); ask(); };
      setTimeout(look, START_DELAY_MS);
      stay = whenAway(look);
      // The browser may have ended the worker in the middle of it while the tab slept. One still at work answers this ask too.
      document.addEventListener('visibilitychange', () => {
        if (!looked || document.visibilityState !== 'visible') return;
        if (_state.phase === 'unknown') ask();
        else if (_state.phase === 'filling' || _state.phase === 'incomplete') void OfflineLibrary.fill();
      });
    }, () => { /* no worker: nothing to report */ });
  },

  /** TEST-ONLY. */
  _reset() {
    _state = { phase: 'unknown', missing: 0 };
    _dismissed = false;
    _started = false;
    _getWorker = () => null;
    if (_onOnline && typeof window !== 'undefined') window.removeEventListener('online', _onOnline);
    _onOnline = null;
    _version += 1;
    _listeners.clear();
  },
};
