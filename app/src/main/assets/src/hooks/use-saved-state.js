/* ═══════════════════════════════════════════════════════════════════════
   useSavedState — load + validate vot-state on mount
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.
   First mechanical hook extraction of P6 (App() decomposition).

   Reads the saved state (StateStore, IDB-backed since W2.3b; localStorage
   ['vot-state'] before) exactly once on mount (useMemo []), after taking
   the tab's sessionStorage leave record if one is waiting,
   coerces stale screen values back to safe defaults, and hands the
   validated object to App() — which then distributes its fields
   (saved.theme, saved.tabs, saved.settings, saved.activeReadKey …) to
   useTabs / useSettings / useReadingDwell / App-local useState.

   OWNS:
     - the single-evaluation read of StateStore (merged with the leave
       record, see the JSDoc below)
     - the error fallback ({} when the read throws or the store is empty)

   DOES NOT OWN:
     - _validateTabState — the screen-coercion POLICY (the rules that
       rewrite a no-longer-valid screen string to 'home' or its parent
       index). It is a pure EXPORTED helper colocated in this file, not a
       hook: useSavedState merely CALLS it — over the legacy top-level
       state AND each entry in s.tabs[] — so the same rules apply
       uniformly. Kept standalone so it can be unit-tested and reused
       independently of the hook.
     - the consumption / distribution of the returned object — App() owns
       which subsystem each field is routed to.

   PARAMS: none.

   RETURNS: the validated saved-state object (or {} on failure).

   STORAGE: reads StateStore (key vot-state) and the sessionStorage leave
            record (takeResumeRecord clears it); never writes StateStore —
            usePersistedState (P6k+1) owns the write side.

   WINDOW: none.

   Why a hook and not a plain function call?
     useMemo([]) gives a single-evaluation guarantee tied to the component
     lifecycle and documents intent ("read once on mount"). A plain
     function called during render would re-evaluate every render — same
     logical outcome, extra work.

   Test contract preserved exactly:
     - same screen-validation rules (no behavior change)
     - same parse-error fallback ({} on JSON.parse throw)
     - same single-pass evaluation (useMemo([]) → once per mount)
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * The persisted state shape (subset that the validator touches). Many
 * other fields are read by useSavedState's caller — they pass through
 * unchanged.
 *
 * @typedef {{
 *   screen?: string,
 *   chapterNum?: number | null,
 *   letterId?: string | null,
 *   studyId?: string | null,
 *   studyChapterId?: string | null,
 *   bookId?: string,
 *   genreId?: string,
 *   gardenPage?: number | null,
 *   tabs?: any[],
 *   [key: string]: any
 * }} SavedState
 */

/**
 * Coerce a stale screen value back to a safe default. Each
 * rule rewrites a screen string that can't be honored without supporting
 * state (e.g. matthew-ch without a chapterNum) back to 'home' or the
 * appropriate index. Mutates `s` in place AND returns it for chaining.
 *
 * Applied to both the top-level legacy state object AND each tab in
 * s.tabs[], so the same rules govern multi-tab layouts.
 *
 * @param {SavedState} s
 * @returns {SavedState}
 */
export function _validateTabState(s) {
  if ((s.screen === "matthew-ch" || s.screen === "bible-ch") && s.chapterNum == null) s.screen = "home";
  if (/^vot-(one|three|four|five|six|seven|timothy|flock|rebuke)-letter$/.test(s.screen) && !s.letterId) s.screen = "home";
  if (s.screen === "vot-letter" && !s.letterId) s.screen = "home";
  if (s.screen === "hm-letter") s.screen = "home";   // the letter it showed left the app (corpus 90)
  if (/^(wtlb-one-entry|wtlb-two-entry|blessed-entry|holy-days-entry|answers-entry)$/.test(s.screen) && !s.letterId) s.screen = "home";
  // The retired Answers screens (the nine subjects, the A–Z screen) reopen where their topics live
  // now: a subject on its site group's shelf or the landing, A–Z on the landing (answers-retired.js).
  answersRetiredPlace(s);
  if (s.screen === "garden-view" && s.gardenPage == null) s.screen = "home";
  if ((s.screen === "matthew-idx" || s.screen === "bible-idx") && !s.bookId) s.screen = "home";
  // s21.2: a genre that no longer exists (renamed, retired) reopens on the
  // Scriptures too. SCRIPTURE_GENRES may not exist yet at boot: only a genre
  // list that is present can reject an id.
  if (s.screen === "scripture-genre" && (!s.genreId || (typeof SCRIPTURE_GENRES !== 'undefined' && SCRIPTURE_GENRES
    && ![...(SCRIPTURE_GENRES.ot || []), ...(SCRIPTURE_GENRES.nt || [])].some((g) => g && g.id === s.genreId)))) s.screen = "scriptures-home";
  if (s.screen === "bible-study-chapter" && (!s.studyId || !s.studyChapterId)) s.screen = "studies-home";
  if (s.screen === "bible-study-index" && !s.studyId) s.screen = "studies-home";
  // An entry being read or written reopens as it was (an update reloads the page in the middle of a sentence: the
  // editor saves as it goes, and a draft it could not save is recovered as it mounts). The hub, when the entry is gone.
  if ((s.screen === "journal-viewer" || s.screen === "journal-editor") && !(s.journalEntryId && JournalStore.get(s.journalEntryId))) s.screen = "journal-home";
  return s;
}

import { answersRetiredPlace } from '../utils/answers-retired.js';
import { landingMade } from '../utils/scroll-key.js';
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';
import { StateStore } from '../stores/state-store.js';
import { JournalStore } from '../stores/journal-store.js';
import { mergeStateStore } from '../stores/store-merge.js';
import { takeResumeRecord, stateStoreUnloaded, markSavedStateRead } from './use-persisted-state.js';

/**
 * Read + validate vot-state exactly once on mount. Source-of-truth
 * pre-W2.3b was localStorage; post-W2.3b is StateStore (IDB-backed via
 * the W2.2 state machine). HydrationGate has already resolved by the
 * time this hook runs, so StateStore.get() returns the in-memory cache
 * synchronously. The legacy-LS-fallback path inside CachedStore handles
 * the migration boundary (first boot post-W2.3b: empty IDB →
 * StateStore reads vot-state from LS, seeds IDB, populates cache).
 *
 * THE LEAVE RECORD comes first (usePersistedState header items 6 and 8):
 * the union the previous document of this tab wrote to sessionStorage as it
 * left — the update's self-reload, or any pagehide — because its IDB put may
 * never have landed. takeResumeRecord() clears it as it reads it. It is
 * MERGED with the store, not taken whole: mergeStateStore lets the record's
 * session fields (the screen, the tabs) win and merges the accumulating maps
 * 3-way against the record's base, the union this tab last saw land (n4-05):
 * a read mark another tab wrote after this one last read the store survives,
 * one another tab cleared stays cleared, one this tab added since its base is
 * kept. A record with no base (an older build's, or no write had landed yet)
 * unions every key from either side, as before. The result then goes through
 * exactly the validation below, and usePersistedState's mount write makes it
 * durable.
 *
 * Returns the validated state (with stale screens coerced via
 * _validateTabState) or {} when the store is empty. Caller distributes
 * the fields to the appropriate subsystems (useTabs / useSettings /
 * useReadingDwell / App-local useState).
 *
 * usePersistedState (P6k+1) owns the matching WRITE side via
 * StateStore.set().
 *
 * @returns {SavedState}
 */
export function useSavedState() {
  return React.useMemo(() => {
    markSavedStateRead(false);
    try {
      // The leave record, when this boot is the far side of a reload; the
      // store otherwise. Read-and-clear is one call.
      // usePersistedState item 9: an unloaded mount writes nothing and is
      // remounted once the store loads, so it leaves the record for that mount.
      // W41: the same rule for the two one-shot flags below. A mount before the
      // store loads is thrown away when it lands (HydrationGate's remount), so
      // it leaves them for the mount that reads the real record.
      const unloaded = stateStoreUnloaded();
      const resumed = takeResumeRecord({ keep: unloaded });
      const stored = StateStore.get();
      // n4-05: the record's base (the union this tab last saw land) makes it a
      // 3-way merge: a read mark another tab cleared stays cleared.
      // Only over a store that really loaded (the n4-05 refuter's F1): a hydration
      // that timed out serves {}, and every key in the base would read as deleted.
      const loaded = typeof StateStore.getState !== 'function' || StateStore.getState() === 'loaded';
      // { noGuard }: a clear the leaving page armed is not a wipe to refuse here.
      const raw = resumed ? mergeStateStore(loaded ? resumed.base : null, resumed.state, stored, { noGuard: true }) : stored;
      // Defensive copy — _validateTabState mutates in place, and the
      // live store cache reference shouldn't be silently rewritten by
      // a read.
      const s = raw && typeof raw === 'object' ? Object.assign({}, raw) : {};
      if (Array.isArray(s.tabs)) s.tabs = s.tabs.map((t) => Object.assign({}, t));
      // E4: crash-loop recovery. The root ErrorBoundary sets this one-shot flag
      // when a screen crashes repeatedly; the crashing screen is the persisted
      // one, so coerce it (and every tab) to home BEFORE validation. The next
      // durable write (usePersistedState) then persists the safe shape, ending
      // the loop. Wrapped — sessionStorage may be unavailable.
      try {
        const recover = sessionStorage.getItem('vot-crash-recover');
        if (recover) {
          if (!unloaded) {
            sessionStorage.removeItem('vot-crash-recover');
            sessionStorage.removeItem('vot-crash-count');
            sessionStorage.removeItem('vot-crash-first-ms');
          }
          s.screen = 'home';
          const at = Array.isArray(s.tabs) ? s.tabs[s.activeTabIdx || 0] || s.tabs[0] : null;
          const where = at ? [at.screen, at.bookId, at.chapterNum, at.letterId].filter(Boolean).join(' ') : '';
          if (Array.isArray(s.tabs)) s.tabs.forEach((t) => { t.screen = 'home'; });
          // The panel's Send feedback: the tab he was on opens on that page, which says where it crashed.
          if (recover === 'write') {
            if (at) at.screen = 'write'; else s.screen = 'write';
            const said = sessionStorage.getItem('vot-mail-crash');
            if (!unloaded && said && where) sessionStorage.setItem('vot-mail-crash', said + ' · ' + where);
          }
        }
      } catch (_e) { /* sessionStorage unavailable — nothing to recover */ }
      // One-time scroll-memory heal (2026-06-05). A prior bug let a stale
      // verse surpriseAnchor (set by a Bible-verse search/link) survive a
      // jump to a WTLB / Blessed / Holy-Days entry — those screens never
      // cleared it the way letters & chapters do. With the anchor set, the
      // scroll-memory effect early-returned, so the content-swap CARRYOVER
      // scroll got saved as that entry's "position"; the entry then restored
      // to the bottom on every later visit. The Effect-3 fix in
      // use-scroll-memory.js stops new corruption (it now honours the anchor
      // only on the bible-ch / matthew-ch screens that actually consume it),
      // but the already-persisted bad positions would keep restoring. Clear
      // every tab's scrollPositions ONCE so existing installs start clean.
      // Scroll memory is ephemeral session data, so a one-time reset-to-top
      // is harmless. The mount-time usePersistedState write re-persists the
      // cleared shape immediately, and the flag prevents a re-run.
      try {
        if (!unloaded && !localStorage.getItem('vot-scrollheal-1')) {
          localStorage.setItem('vot-scrollheal-1', '1');
          if (s.scrollPositions) s.scrollPositions = {};
          if (Array.isArray(s.tabs)) s.tabs.forEach((t) => { if (t && t.scrollPositions) t.scrollPositions = {}; });
        }
      } catch (_e) { /* localStorage unavailable — skip heal */ }
      _validateTabState(s);
      if (Array.isArray(s.tabs)) {
        s.tabs.forEach(_validateTabState);
        // An update, a restart: a page a search or a link once opened comes back where it was read to, not at the landing.
        s.tabs = s.tabs.map((t) => landingMade(t, COL_BY_LETTER_SC));
      }
      return s;
    } catch (_e) {
      // ds5 s04.1: {} here is NOT an empty store; usePersistedState holds every
      // write of this mount so the defaults never land over the stored record.
      markSavedStateRead(true);
      return {};
    }
  }, []);
}
