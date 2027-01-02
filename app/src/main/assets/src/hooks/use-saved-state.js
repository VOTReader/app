/* Reads vot-state (StateStore) once, as the app mounts, and the leave record of this tab if one waits; puts screens
   that can no longer be shown right; and hands the whole to App(), which gives its fields out. {} when there is none or
   it cannot be read. In bundle-b. Writing is use-persisted-state.js's. */

/**
 * The part that is checked here; every other field goes through as it is.
 * @typedef {{
 * screen?: string,
 * chapterNum?: number | null,
 * letterId?: string | null,
 * studyId?: string | null,
 * studyChapterId?: string | null,
 * bookId?: string,
 * genreId?: string,
 * gardenPage?: number | null,
 * tabs?: any[],
 * [key: string]: any
 * }} SavedState
 */

/**
 * A screen that lacks what it needs (matthew-ch without a chapter, say) becomes Home or its index. For the old
 * top-level state and for every tab. Changes `s` and returns it.
 * @param {SavedState} s
 * @returns {SavedState}
 */
export function _validateTabState(s) {
  if ((s.screen === "matthew-ch" || s.screen === "bible-ch") && s.chapterNum == null) s.screen = "home";
  if (/^vot-(one|three|four|five|six|seven|timothy|flock|rebuke)-letter$/.test(s.screen) && !s.letterId) s.screen = "home";
  if (s.screen === "vot-letter" && !s.letterId) s.screen = "home";
  if (s.screen === "hm-letter") s.screen = "home";   // the letter it showed left the app (corpus 90)
  if (/^(wtlb-one-entry|wtlb-two-entry|blessed-entry|holy-days-entry|answers-entry)$/.test(s.screen) && !s.letterId) s.screen = "home";
  // The Answers screens that are gone open where their topics are now (answers-retired.js).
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
  // An entry being read or written opens again, for an update reloads the page in the middle of a sentence. The hub
  // when the entry is gone.
  if ((s.screen === "journal-viewer" || s.screen === "journal-editor") && !(s.journalEntryId && JournalStore.get(s.journalEntryId))) s.screen = "journal-home";
  return s;
}

import { answersRetiredPlace } from '../utils/answers-retired.js';
import { landingMade } from '../utils/scroll-key.js';
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';
import { StateStore } from '../stores/state-store.js';
import { JournalStore } from '../stores/journal-store.js';
import { mergeStateStore } from '../stores/store-merge.js';
import { takeResumeRecord, sameStored, stateStoreUnloaded, markSavedStateRead } from './use-persisted-state.js';

/**
 * Read once at mount; HydrationGate has loaded the store by then.
 *
 * THE LEAVE RECORD comes first (use-persisted-state.js): what this tab wrote to sessionStorage as it was left, for its
 * last write may never have reached IndexedDB. Reading it clears it. It is MERGED (mergeStateStore): its screen and
 * tabs win, and the maps are joined against its base, what this tab last saw stored, so that a read mark made or
 * cleared in another tab stays so. Without a base every key of either side is kept. An old record (he comes back to the
 * tab after days) counts only when nobody wrote to the store since. Then the same checks, and the first write of
 * usePersistedState makes it last.
 * @returns {SavedState}
 */
export function useSavedState() {
  return React.useMemo(() => {
    markSavedStateRead(false);
    try {
      // A mount before the store is loaded is thrown away (HydrationGate), so it leaves the record and the two one-time
      // flags below for the one after it.
      const unloaded = stateStoreUnloaded();
      const rec = takeResumeRecord({ keep: unloaded });
      const stored = StateStore.get();
      // With the base only over a store that really loaded: a load that timed out gives {}, and every key would read as
      // deleted.
      const loaded = typeof StateStore.getState !== 'function' || StateStore.getState() === 'loaded';
      const resumed = rec && (!rec.old || (loaded && sameStored(rec.base, stored))) ? rec : null;
      // { noGuard }: a clear the leaving page armed is not a wipe to refuse here.
      const raw = resumed ? mergeStateStore(loaded ? resumed.base : null, resumed.state, stored, { noGuard: true }) : stored;
      // Defensive copy — _validateTabState mutates in place, and the
      // live store cache reference shouldn't be silently rewritten by
      // a read.
      const s = raw && typeof raw === 'object' ? Object.assign({}, raw) : {};
      if (Array.isArray(s.tabs)) s.tabs = s.tabs.map((t) => Object.assign({}, t));
      // The root ErrorBoundary sets this flag when a screen crashes again and again: that screen is the saved one, so
      // every tab goes Home, before the checks.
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
      // Once: an old fault saved wrong scroll places, which would be returned to forever. All of them are cleared, and
      // the flag keeps it to one time.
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
