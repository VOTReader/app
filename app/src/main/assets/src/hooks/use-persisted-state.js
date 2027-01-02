/* usePersistedState: writes vot-state ({ tabs, activeTabIdx, theme, lastReadChapters, lastReadLetterMap, activeReadKey,
   settings, readItems }) into StateStore when any of it changes. The last thing App() composes, and only a sink: it
   owns none of the values. useSavedState reads them at the start. In bundle-b.

   The waiting is done here and not in CachedStore._save: that is every store's way to the disk, and its crossTabMerge
   and whenSaved() count on a write that begins at once. Here a later union replaces an earlier one, so none is lost.

   THE CONTRACT, by number, as other files name it:
   1. Changes within PERSIST_DEBOUNCE_MS become one write, of the LATEST union.
   2. What waits is written at once when the page is hidden, left or unmounted.
   3. theme, settings.fontStyle and settings.fontScale do not wait: index.html's first script reads them from
   localStorage before anything is drawn.
   4. Nor does the first write after mounting.
   5. window.__flushPersistState writes what waits, for a backup that is about to read IndexedDB: before that,
   whenSaved() has nothing to wait for. On the window, for bundle-d cannot share a module's state with bundle-b.
   6. Before the update's own reload (`vot:before-update-reload`) the union ALSO goes into sessionStorage
   (RESUME_STATE_KEY), at once: an IndexedDB write may be cut off by a reload, so nothing is built on it. The next start
   takes that record first (takeResumeRecord), once.
   7. window.__freezePersistState(true) before an import or Clear All: what waits is dropped and nothing is written
   until the reload, or the old state on the screen would overwrite the restored one and delete its read marks. (false)
   after an import that failed: what was drawn meanwhile is written. The caller flushes first.
   8. Every pagehide and beforeunload leaves the record of 6, of the latest union even when nothing waits, for the last
   write may still be on its way. Hidden alone is no leave. A page back from the back-forward cache clears it.
   useSavedState MERGES the record with the store: its session fields win, a read mark another tab wrote is kept, and
   with `base` (the last union this tab saw land) one another tab cleared stays cleared.
   9. A mount that began before StateStore was loaded writes NOTHING, ever: it shows defaults, and they would erase
   everything. HydrationGate mounts App again once the store is there. The same when the read at the start threw.
   10. Patches on window.__persistPatches are applied to every union written (withRegisteredPatches). */

import { StateStore } from '../stores/state-store.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';

/** Shorter than a pause in typing is felt, longer than the time between two keys. */
const PERSIST_DEBOUNCE_MS = 250;

/**
 * Contract 10. useScrollMemory keeps the reader's place in a ref and folds it in this way, or a write made for another
 * reason would carry the older place. One that throws is skipped.
 * @param {any} union
 */
function withRegisteredPatches(union) {
  const patches = typeof window !== 'undefined' ? /** @type {any} */ (window).__persistPatches : null;
  if (!patches) return union;
  let u = union;
  for (const name of Object.keys(patches)) {
    const p = patches[name];
    if (typeof p !== 'function') continue;
    try { const next = p(u); if (next) u = next; } catch (_e) { /* one patch must not stop the write */ }
  }
  return u;
}

/**
 * The leave record (contract 6, 8): `{ at, state, base }` in sessionStorage, so for this tab only. The key has its name
 * from when only an update wrote it.
 */
export const RESUME_STATE_KEY = 'vot-state-resume-after-update';
/** Older than this and the record is not from the reload that just happened: it counts only while nobody has written to
    the store since (sameStored), for a tab he comes back to after days. */
export const RESUME_STATE_MAX_AGE_MS = 120000;

/**
 * Take the leave record, with its base (null when it has none). Null when there is no record, or it is malformed, holds
 * no object, or is old and has no base. The key is cleared in every case. JSON.parse(null) is null too, so a missing one
 * is asked for by itself.
 * @param {{ keep?: boolean }} [opts] keep: read without clearing (header item 9)
 * @returns {{ state: Record<string, any>, base: Record<string, any> | null, old: boolean } | null}
 */
export function takeResumeRecord(opts) {
  let raw = null;
  try {
    raw = sessionStorage.getItem(RESUME_STATE_KEY);
    // `keep` (item 9): a mount that cannot write must leave the record for
    // the remount that can.
    if (raw != null && !(opts && opts.keep === true)) sessionStorage.removeItem(RESUME_STATE_KEY);
  } catch (_e) { return null; }                   // sessionStorage unavailable
  if (raw == null) return null;
  let rec;
  try { rec = JSON.parse(raw); } catch (_e) { return null; }
  if (!rec || typeof rec !== 'object' || typeof rec.at !== 'number') return null;
  const s = rec.state;
  if (!s || typeof s !== 'object') return null;
  const base = rec.base && typeof rec.base === 'object' ? rec.base : null;
  const old = Date.now() - rec.at > RESUME_STATE_MAX_AGE_MS;
  if (old && !base) return null;
  return { state: s, base, old };
}

/** Does the store still say what this tab last saw land in it? @param {any} base @param {any} stored */
export function sameStored(base, stored) {
  return !!stored && Object.keys(base).every((k) => _same(base[k], stored[k]));
}

/**
 * The fields that may not wait (contract 3).
 * @param {any} s
 * @returns {{ theme: any, fontStyle: any, fontScale: any }}
 */
/**
 * Contract 9: has StateStore not loaded its real record? One without the state machine counts as loaded.
 * @returns {boolean}
 */
/** ds5 s04.1: the last useSavedState read threw (set by it, read at this hook's first render). */
let _savedReadFailed = false;
/** @param {boolean} failed */
export function markSavedStateRead(failed) { _savedReadFailed = !!failed; }
/** The read at the start threw: the app shows defaults and must write nothing (contract 9). */
export function savedStateReadFailed() { return _savedReadFailed; }

export function stateStoreUnloaded() {
  const store = /** @type {any} */ (StateStore);
  return typeof store.getState === 'function' && store.getState() !== 'loaded';
}

function _bootFields(s) {
  return {
    theme: s && s.theme,
    fontStyle: s && s.settings && s.settings.fontStyle,
    fontScale: s && s.settings && s.settings.fontScale,
  };
}

/** Same value (the unions are JSON: what the store writes). @param {any} a @param {any} b */
const _same = (a, b) => {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (_e) { return false; }
};

/**
 * The record's base. The union that landed last, without the fields that a write still on its way has changed (settings
 * key by key): a setting flipped and flipped back would read as unchanged, and the next start would take the value in
 * between. The read maps always keep their base. Field by field, or every reload would put this window's old theme over
 * the newer window's.
 * @param {any} landed the last union that landed (null: none)
 * @param {any[]} inflight the unions handed to the store since, not yet landed
 * @returns {any}
 */
export function leaveBase(landed, inflight) {
  if (!landed) return landed;
  const pending = (Array.isArray(inflight) ? inflight : []).filter((u) => u && u !== landed);
  if (!pending.length) return landed;
  /** @type {Record<string, any>} */
  const base = { readItems: landed.readItems, lastReadChapters: landed.lastReadChapters, lastReadLetterMap: landed.lastReadLetterMap };
  for (const k of Object.keys(landed)) {
    if (k in base) continue;
    if (k === 'settings' && landed.settings && typeof landed.settings === 'object') {
      /** @type {Record<string, any>} */ const s = {};
      for (const sk of Object.keys(landed.settings)) {
        if (pending.every((u) => u.settings && typeof u.settings === 'object' && _same(u.settings[sk], landed.settings[sk]))) s[sk] = landed.settings[sk];
      }
      base.settings = s;
      continue;
    }
    if (pending.every((u) => _same(u[k], landed[k]))) base[k] = landed[k];
  }
  return base;
}

/**
 * The sink (see above).
 * @param {{
 * tabs: any[],
 * activeTabIdx: number,
 * theme: string,
 * lastReadChapters: any,
 * lastReadLetterMap: any,
 * activeReadKey: string | null,
 * settings: any,
 * readItems: any
 * }} args
 * @returns {void}
 */
export function usePersistedState({
  tabs, activeTabIdx, theme, lastReadChapters, lastReadLetterMap,
  activeReadKey, settings, readItems,
}) {
  // Latest union awaiting a debounced write (null = nothing pending).
  const pendingRef = React.useRef(null);
  // Latest union actually handed to StateStore — the baseline for the
  // boot-critical change comparison.
  const writtenRef = React.useRef(null);
  // The single pending debounce timer (null = none).
  const timerRef = React.useRef(null);
  // Indirection so the debounce effect's timer and the mount effect's
  // listeners share ONE flush implementation without a stale closure.
  const flushRef = React.useRef(null);
  // The last union rendered, written or still pending — the base a patched
  // flush (the update reload) applies to.
  const latestRef = React.useRef(null);
  // Contract 7: true from an import / Clear All until the page reloads (or the
  // path that does not reload thaws it) — every write below is a no-op.
  const frozenRef = React.useRef(false);
  // The last union this tab saw land, and which write it was: the record's base.
  const landedRef = React.useRef(null);
  // lw-data-15 #6: the unions handed to the store and not yet seen to land (seq order): what leaveBase leaves out.
  const inflightRef = React.useRef(/** @type {Array<{ seq: number, union: any }>} */ ([]));
  const writeSeqRef = React.useRef(0);
  const landedSeqRef = React.useRef(0);
  // Header item 9: decided once, at the first render, and never revisited -
  // the union this mount renders came from what useSavedState read then.
  const unloadedRef = React.useRef(/** @type {boolean | null} */ (null));
  // ds5 s04.1: a read that threw rendered defaults just the same: held the same way.
  const readFailedRef = React.useRef(/** @type {boolean | null} */ (null));
  if (readFailedRef.current === null) readFailedRef.current = savedStateReadFailed();
  if (unloadedRef.current === null) unloadedRef.current = stateStoreUnloaded() || readFailedRef.current;
  /* Once it is on the disk a union is the next record's base. An older one that lands later does not count. */
  const writeUnion = (union) => {
    writtenRef.current = union;
    const store = /** @type {any} */ (StateStore);
    const before = store._lastWrite;
    const foldedBefore = store._foldedSaves;
    StateStore.set(union);
    const seq = ++writeSeqRef.current;
    inflightRef.current.push({ seq, union });
    // A set that began no write of its own would have whenSaved() tell of the one before it. One that was folded into a
    // save still waiting is carried by that.
    const folded = store._foldedSaves !== foldedBefore;
    if (typeof StateStore.whenSaved !== 'function' || !store._lastWrite || (store._lastWrite === before && !folded)) return;
    StateStore.whenSaved().then((ok) => {
      // The whole union, for the base decides the session fields too.
      if (ok && seq > landedSeqRef.current) {
        landedSeqRef.current = seq;
        landedRef.current = union;
        inflightRef.current = inflightRef.current.filter((w) => w.seq > seq);
      }
    }, () => {});
  };

  // ── Mount-only: install the guaranteed-flush listeners + unmount flush.
  React.useEffect(() => {
    if (unloadedRef.current) {
      DiagnosticLog.warn('state-guard', readFailedRef.current
        ? 'vot-state unreadable: defaults shown, nothing written over it'
        : 'App before vot-state: writes held until the remount');
    }
    /* `patch`: applied to the LATEST union, waiting or written, and written at once. Without one: nothing waits,
       nothing is written. `opts.reload`: the page is about to go, so also into sessionStorage (contract 6); said and
       never guessed. A sessionStorage that throws stops neither the write nor the reload. */
    const flush = (patch, opts) => {
      if (frozenRef.current) return;             // contract 7: the stale union must not land
      if (unloadedRef.current) return;           // item 9: built on defaults, never written
      if (timerRef.current != null) { clearTimeout(timerRef.current); timerRef.current = null; }
      const pending = pendingRef.current;
      const leaving = !!(opts && opts.reload === true);
      const patched = typeof patch === 'function';
      // Leaving takes the latest union even when nothing waits (contract 8).
      const base = pending != null ? pending : ((patched || leaving) ? latestRef.current : null);
      if (base == null) return;                  // nothing coalesced → no-op
      // Only on what is WRITTEN: latestRef keeps React's own objects, which a patch compares by identity.
      const raw = patched ? patch(base) : base;
      const union = withRegisteredPatches(raw);
      pendingRef.current = null;
      latestRef.current = raw;
      if (leaving) {
        try { sessionStorage.setItem(RESUME_STATE_KEY, JSON.stringify({ at: Date.now(), state: union, base: leaveBase(landedRef.current, inflightRef.current.map((w) => w.union)) })); }
        catch (_e) { /* the IDB write below is still made; the reload still happens */ }
      }
      // A leave with nothing new (no pending union, no patch) has already
      // been handed to the store; the record above is all it adds.
      if (pending == null && !patched) return;
      // The store's lsShim writes theme, fontStyle and fontScale into localStorage.
      writeUnion(union);
    };
    flushRef.current = flush;
    // Contract 5.
    window.__flushPersistState = flush;
    // Contract 7.
    const freeze = (on) => {
      if (on) {
        if (timerRef.current != null) { clearTimeout(timerRef.current); timerRef.current = null; }
        pendingRef.current = null;
        frozenRef.current = true;
        // One left by an earlier pagehide of this page holds the state from before the import.
        try { sessionStorage.removeItem(RESUME_STATE_KEY); } catch (_e) { /* unavailable: nothing to clear */ }
        return;
      }
      if (!frozenRef.current) return;
      frozenRef.current = false;
      const latest = latestRef.current;
      if (latest == null || latest === writtenRef.current) return;
      pendingRef.current = latest;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const f = flushRef.current;
        if (f) f();
      }, PERSIST_DEBOUNCE_MS);
    };
    window.__freezePersistState = freeze;
    const onVisibility = () => {
      // Coming back must not cut the wait short. Hidden is not leaving: the write has time to land.
      if (document.visibilityState === 'hidden') flush();
    };
    // Contract 8: pagehide / beforeunload may be a reload, and the store write
    // they start may never land — so they leave the synchronous record too.
    const onLeave = () => flush(undefined, { reload: true });
    // Back from the back-forward cache: this page will leave its own record when it really goes.
    const onShow = (/** @type {PageTransitionEvent} */ e) => {
      if (e && e.persisted) { try { sessionStorage.removeItem(RESUME_STATE_KEY); } catch (_e) { /* unavailable */ } }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onLeave);
    window.addEventListener('beforeunload', onLeave);
    window.addEventListener('pageshow', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onLeave);
      window.removeEventListener('beforeunload', onLeave);
      window.removeEventListener('pageshow', onShow);
      flushRef.current = null;
      // Only clear the bridge if it's still mine (the guarded-cleanup
      // pattern) — a racing second registration must not be clobbered.
      if (window.__flushPersistState === flush) window.__flushPersistState = null;
      if (window.__freezePersistState === freeze) window.__freezePersistState = null;
      flush();   // App teardown never strands a pending union (a no-op while frozen)
    };
  }, []);

  // ── The persist effect: schedule / supersede / write-immediately.
  React.useEffect(() => {
    const union = {
      tabs, activeTabIdx,
      theme, lastReadChapters, lastReadLetterMap,
      activeReadKey, settings, readItems,
    };
    latestRef.current = union;
    // Contract 7: rendered from pre-import state — kept in latestRef for a thaw,
    // never written while frozen. Item 9: rendered from defaults, never written.
    if (frozenRef.current || unloadedRef.current) return;
    const prev = writtenRef.current;
    const boot = _bootFields(union);
    const prevBoot = _bootFields(prev);
    const bootCritical = prev === null ||
      boot.theme !== prevBoot.theme ||
      boot.fontStyle !== prevBoot.fontStyle ||
      boot.fontScale !== prevBoot.fontScale;

    if (bootCritical) {
      // Contract 3 and 4. It carries the whole union, so what waited is in it.
      if (timerRef.current != null) { clearTimeout(timerRef.current); timerRef.current = null; }
      pendingRef.current = null;
      writeUnion(withRegisteredPatches(union));
      return;
    }

    // Contract 1.
    pendingRef.current = union;
    if (timerRef.current != null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const flush = flushRef.current;
      if (flush) flush();
    }, PERSIST_DEBOUNCE_MS);
  }, [tabs, activeTabIdx, theme, lastReadChapters, lastReadLetterMap, activeReadKey, settings, readItems]);
}
