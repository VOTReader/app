/* ══════════════════════════════════════════════════════════════════════
   StateStore — vot-state IDB-backed with localStorage shim for boot
   ══════════════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b via _entry-b.js.

   Owns the persisted app-state union previously written to
   localStorage['vot-state'] by usePersistedState. Migrated to IDB
   under W2.3b so the W2.4 LS-clearing pass doesn't strip it.

   THE BOOT SCRIPT SHIM:
   index.html line 73 reads vot-state from localStorage SYNCHRONOUSLY
   before React mounts to apply the theme class (`s.theme === "light"`)
   and decide whether to disable the @font-face block
   (`s.settings.fontStyle !== "modern"`). Those two paths cannot wait
   on async IDB hydration without a FOUC.

   Solution: the W2.2 lsShim hook. Every StateStore.set() writes the
   full state to IDB AND a reduced copy to localStorage containing
   ONLY the paths the boot script reads:

     localStorage['vot-state'] = JSON.stringify({
       theme: full?.theme,
       settings: { fontStyle: full?.settings?.fontStyle,
                   fontScale: full?.settings?.fontScale,
                   lineSpacing: full?.settings?.lineSpacing },
     });

   The reduced shape is grepped from the literal boot-script code —
   do NOT expand it without first verifying a new field is actually
   read pre-React-mount. Over-inclusion wastes LS quota on data
   already in IDB; under-inclusion causes a wrong-theme flash.

   STATE SHAPE (the union usePersistedState writes):
     tabs[], activeTabIdx, theme, lastReadChapters, lastReadLetterMap,
     activeReadKey, settings, readItems

   API:
     StateStore.get()         → full state object (or {} if hydrated to empty)
     StateStore.set(fullState) → replace full state (single op for W2.2 queue)

   OP GRANULARITY: full-replacement set(). usePersistedState writes the
   entire union as one effect, so the rebase semantics are trivial —
   the queue holds at most one entry (the latest fullState), replay is
   one assignment. No need to decompose into per-field ops like
   addTab/setTheme/etc.

   LEGACY-LS FALLBACK: on first hydration after W2.3b deploys, the IDB
   store is empty. CachedStore._hydrate falls back to the legacy
   vot-state LS key (which has the FULL pre-W2.3b state, not the
   reduced shim shape), parses it, and seeds IDB. The very next
   _save() then overwrites LS with the reduced shim. User data
   survives the migration boundary; LS shape converges to the shim
   shape after one save cycle.

   DEGRADED-BOOT REBASE (storage-backup-3): usePersistedState's mount
   effect always echoes App's in-memory union back through set() — on a
   normal boot that union already IS the just-hydrated record, but on a
   degraded-then-recovered boot (hydration exceeded hydrationTimeoutMs)
   it is synthetic hook defaults, because useSavedState() returns {}
   while this store isn't 'loaded' yet. That set() call still queues
   (CachedStore's pending/degraded contract), but `discardQueueOnRebase:
   true` below tells _rebaseAndPromote to DROP the queue instead of
   replaying it once real IDB data exists — a full-replacement set()
   has no safe way to "rebase" onto real data it never saw. A fresh
   install (no real data) is unaffected — see cached-store.js.
   ═══════════════════════════════════════════════════════════════════════ */

import { CachedStore, extendStore } from './cached-store.js';
import { mergeStateStore } from './store-merge.js';

/**
 * @typedef {{
 *   tabs?: any[],
 *   activeTabIdx?: number,
 *   theme?: string,
 *   lastReadChapters?: any,
 *   lastReadLetterMap?: any,
 *   activeReadKey?: string | null,
 *   settings?: any,
 *   readItems?: any,
 *   [key: string]: any
 * }} VotState
 */

/**
 * Reduce the full state to the paths the boot script reads pre-mount —
 * `s.theme`, `s.settings.fontStyle`, `s.settings.fontScale` (WL1
 * text-size: applied to the --font-scale CSS var before React mounts so
 * larger text does not flash in at the standard size) and
 * `s.settings.lineSpacing` (--lh-k, for the same reason). Anything else is
 * kept in IDB only. Returning these as a stable shape (always `theme` +
 * always `settings.fontStyle` + `settings.fontScale` keys, even when
 * undefined) keeps the LS payload predictable for the boot script.
 *
 * @param {VotState | null | undefined} full
 * @returns {{ theme: string | null | undefined, settings: { fontStyle: string | undefined, fontScale: string | undefined, lineSpacing: string | undefined } }}
 */
function _bootScriptShim(full) {
  return {
    theme: full && full.theme,
    settings: {
      fontStyle: full && full.settings && full.settings.fontStyle,
      fontScale: full && full.settings && full.settings.fontScale,
      lineSpacing: full && full.settings && full.settings.lineSpacing,
    },
  };
}

export const StateStore = extendStore(
  CachedStore('vot-state', /** @type {VotState} */ ({}), {
    idb: true,
    lsShim: _bootScriptShim,
    // C2-D [D4]: two PWA tabs each flush this whole union, so the second
    // one to write used to destroy whatever the first had committed. For
    // tabs/theme/settings that is correct and stays that way; for readItems
    // (the marked-as-read ledger behind My Progress, the streak and the
    // achievements) it was permanent loss. mergeStateStore splits the two —
    // see its doc comment for why the halves get opposite policies.
    crossTabMerge: mergeStateStore,
    // 2nd-tab stale merge (sweep 2): the React union this store is written from
    // never absorbs a sibling's keys, so the next merge's ancestor is what this
    // tab wrote (cached-store.js baseIsOurs): a sibling's read mark survives.
    baseIsOurs: true,
    // storage-backup-3: set() is full-replacement, so a degraded-then-
    // recovered hydration must NOT replay a pre-load queue onto the real
    // record — see cached-store.js's _rebaseAndPromote for the discard
    // condition (never applies to a fresh install, which has no real data
    // to protect).
    discardQueueOnRebase: true,
  }),
  {
    /**
     * Full state object (HydrationGate guarantees this is the loaded
     * cache by the time any consumer calls). Returns the live cache
     * reference — mutations through it persist on the next set().
     * @returns {VotState}
     */
    get() { return /** @type {VotState} */ (this._load()); },

    /**
     * Replace the full state. usePersistedState calls this on every
     * effect tick with the latest 8-value union. The W2.2 state
     * machine handles rebase (pending → loaded) by replaying the
     * single queued set() against the IDB-loaded base — last write
     * wins, which matches the pre-W2 semantics where every effect
     * tick wrote the full LS payload.
     *
     * @param {VotState} fullState
     * @returns {void}
     */
    set(fullState) {
      if (this._shouldDefer('set', fullState)) return;
      this._cache = /** @type {any} */ (fullState);
      this._save();
      this._bump();
    },
  }
);
