/* ═══════════════════════════════════════════════════════════════════════
   useTabs — the per-tab reading-state machine (P6k, Commit A: the core)
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js.

   Each tab owns its own reading state (screen, book/chapter, focus mode,
   search return-state, …). The active tab's fields are surfaced through
   `tabField(key)` so every `screen`/`setScreen`-style call site in App()
   keeps working unchanged. This hook is the STATE + accessor core; the
   tab open/close/switch OPERATIONS live in useTabActions (P6k Commit B) —
   they are a later composition point (they also consume useReadingDwell),
   so they cannot live here, which runs near the very top of App().

   ┌─ CRITICAL INVARIANT 1 — cached per-key setter identity ───────────────┐
   │ `tabField('X')[1]` MUST return the SAME function instance for key X   │
   │ on every render, for the component's whole lifetime. A fresh setter   │
   │ each render churns the prop identity of every tab-state-consuming     │
   │ child → React tears down and rebuilds those subtrees (cascading       │
   │ re-mounts). The three-layer mechanism that guarantees it:             │
   │   1. updateActiveTab — a useCallback([activeTabIdx]); its identity    │
   │      DOES change when the active tab changes.                         │
   │   2. _uatRef — a useRefMirror of updateActiveTab; a stable ref whose  │
   │      .current always holds the latest updateActiveTab.                │
   │   3. _tabSetters — a useRef({}) cache keyed by field name. Each       │
   │      per-key setter closes over _uatRef (stable) + key (constant), so │
   │      the setter instance itself never changes, while still calling    │
   │      the current updateActiveTab via _uatRef.current.                 │
   │ The co-located stability probe (a dep-less useEffect) console.errors  │
   │ the moment any cached setter identity changes — the smoke harness     │
   │ monitors console.error, so an invariant-1 regression fails smoke.     │
   └───────────────────────────────────────────────────────────────────────┘

   OWNS:
     - DEFAULT_TAB, newTab()    the tab shape, and a new one with its own id
                                  (useTabActions makes every new tab with it)
     - tabs / activeTabIdx      the tab array + active index (useState)
     - activeTab                derived: tabs[activeTabIdx] || tabs[0] —
                                  the SOLE accessor; nothing reads tabs[idx]
     - updateActiveTab          patch-or-fn updater for the active tab
     - tabField(key)            → [activeTab[key], cachedStableSetter]
     - the stability probe      invariant-1 instrumentation

   DOES NOT OWN:
     - tab open/close/switch operations + the tab-UI state
       (tabsOverviewOpen, …) — useTabActions (P6k Commit B)
     - the vot-state PERSIST effect — stays in App(), becomes
       usePersistedState (P6k+1); it reads tabs/activeTabIdx among 8 deps
     - the per-screen scroll memory inside each tab's scrollPositions
       field — written by useScrollMemory (P6e) via updateActiveTab

   PARAMS:
     saved — the restored vot-state from useSavedState (P6a). CONSTRUCTOR-
       STYLE: consumed ONLY by the two useState lazy initializers, which
       run once on mount. Changes to `saved` after mount are ignored — do
       NOT add it to any dependency array.

   RETURNS: { DEFAULT_TAB, tabField, activeTab, tabs, activeTabIdx,
              setTabs, setActiveTabIdx, updateActiveTab }
     setTabs / setActiveTabIdx are returned because the still-in-App()
     management functions need them in the Commit-A→B window; after
     Commit B they move into useTabActions and App() stops destructuring
     setTabs (the Commit-B diff review must confirm that drop).

   STORAGE: none directly — tabs/activeTabIdx ride along in the vot-state
            persistence owned by usePersistedState (P6k+1).

   WINDOW: none.
   ═══════════════════════════════════════════════════════════════════════ */

import { useRefMirror } from './use-ref-mirror.js';
import { AboutSeenFlagStore } from '../stores/app-flag-stores.js';

/**
 * One tab's reading state: what tabField(key) reads and writes (v15-code-health-09).
 * The object-valued fields carry small ad-hoc shapes their owners define.
 * @typedef {Object} Tab
 * @property {string} id  its own name for life: its picture is kept under it (utils/tab-pictures.js), the switcher keys its card by it
 * @property {string} screen
 * @property {string | null} bookId
 * @property {number | null} chapterNum
 * @property {string | null} letterId
 * @property {string | null} studyId
 * @property {string | null} studyChapterId
 * @property {string | null} journalEntryId
 * @property {boolean} fromStudies
 * @property {string | null} genreId
 * @property {string | null} audioColKey
 * @property {string} mode
 * @property {boolean} showStudy
 * @property {Record<string, any> | null} surpriseAnchor
 * @property {any[]} fromLetterStack
 * @property {boolean} titleFocusHidden
 * @property {boolean} headingsFocusHidden
 * @property {{ chapterNum: number | null } | null} fromMatthewCh
 * @property {string | null} fromWtlb
 * @property {boolean} fromSearch
 * @property {boolean} fromSurprise
 * @property {boolean} fromSearchIndex
 * @property {string | null} searchLanding
 * @property {string} searchQuery
 * @property {Record<string, any> | null} searchOrigin
 * @property {string | null} searchScope
 * @property {any} searchContext
 * @property {{ memo: string, opened: Record<string, any> } | null} searchOpen  what stands open in its results, and their order (ui/components/srch-memory.js)
 * @property {Record<string, any> | null} navOrigin
 * @property {number} gardenPage
 * @property {string | null} listId
 * @property {string | null} listAt
 * @property {{ stack: any[], kept: any[], draft: any } | null} plansAt  the pages of Reading plans it is in, or will come back to (utils/plan-nav.js)
 * @property {Record<string, Record<string, any>>} views  what its screens were showing: a list's words and filters, the page of Settings (utils/tab-view.js)
 * @property {Record<string, number>} scrollPositions
 * @property {Record<string, any>} [placesLeft]  where he was in the pages read in tabs since closed (use-scroll-memory.js withPlacesOf)
 * @property {string | null} title
 * @property {string | null} subtitle
 */

/** @type {Tab} */
export const DEFAULT_TAB = {
  id: '',   // newTab() gives each its own; '' only here
  screen: 'home',
  bookId: null, chapterNum: null, letterId: null,
  studyId: null, studyChapterId: null,
  // The journal entry the tab's viewer/editor shows (W40: it was one app-wide
  // value, so tab A's journal viewer showed the entry opened in tab B).
  journalEntryId: null,
  fromStudies: false, genreId: null,
  audioColKey: null,
  mode: 'pdf', showStudy: true,
  surpriseAnchor: null,
  fromLetterStack: [],
  titleFocusHidden: false, headingsFocusHidden: false,
  fromMatthewCh: null, fromWtlb: null, fromSearch: false, fromSurprise: false,
  // The reading place a search hit opened (search200 UX B1, utils/search-visit.js):
  // the look records no reading progress. Written by useSearch, read by the arm.
  searchLanding: null,
  // The reading place was picked from the chapter index a book-level hit opened
  // (search200 UX Track D): its back goes to that index, then the results.
  fromSearchIndex: false,
  searchQuery: '', searchOrigin: null, searchScope: null, searchContext: null, searchOpen: null,
  navOrigin: null,
  gardenPage: 1,
  // The list this tab reads in ('plan:<run>:<day>') and the page of it the reader is on (utils/reading-list.js).
  listId: null, listAt: null, plansAt: null,
  views: {},
  scrollPositions: {}, // per-screen scroll memory: { [screenName]: px }
  // Last-resolved card label, captured by useTabTitleMemo whenever this tab is
  // active and its (lazy) corpus is loaded. The Tabs overview falls back to
  // these when describeTab can't resolve a live title (corpus not loaded this
  // session) — so a tab never reverts to a generic "Reading"/"Entry" label
  // once it's been viewed. Persisted with the tab, so it survives app restart.
  title: null, subtitle: null
};

const tabId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** A new tab, on Home, with an id of its own. @param {Partial<Tab>} [over] @returns {Tab} */
export const newTab = (over = {}) => ({ ...DEFAULT_TAB, id: tabId(), ...over });

/** Where a tab shows the Matthew Study Bible's notes (in the text, at the end, off). A tab keeps its own, and a new one
    starts as the tab it was opened from had them: the choice was made once, not once a tab. @param {any} tab */
export const studyNotesOf = (tab) => (tab ? { mode: tab.mode || DEFAULT_TAB.mode, showStudy: tab.showStudy !== false } : {});

/** The stored tabs, each with an id: one saved before 2026-12-22 has none and gets one here; a second tab with the same
 *  id (it cannot happen by the app's own hand) gets its own. @param {any[]} list @returns {Tab[]} */
export function withIds(list) {
  const seen = new Set();
  return list.map((t) => {
    const id = t && typeof t.id === 'string' && t.id && !seen.has(t.id) ? t.id : tabId();
    seen.add(id);
    return { ...DEFAULT_TAB, ...t, id };
  });
}

/**
 * The setter tabField(key) returns: a value, or an updater of the current one.
 * @template {keyof Tab} K
 * @typedef {(val: Tab[K] | ((cur: Tab[K]) => Tab[K])) => void} TabSetter
 */

/**
 * @typedef {<K extends keyof Tab>(key: K) => [Tab[K], TabSetter<K>]} TabField
 */

/**
 * Tab-state container hook (P6k-A). Owns the tabs[] array + activeTabIdx
 * cursor + the tabField factory that returns the [value, setter] tuple
 * for any tab-scoped key. Tab-state operations (open/close/switch) live
 * in useTabActions (P6k-B); only the state primitives live here.
 *
 * tabField setter identity is a HARD INVARIANT — re-renders with stable
 * setter identity across renders keep child components from cascading
 * re-mounts. A probe effect verifies the contract on every render and
 * console.errors if violated (smoke harness watches console.error).
 *
 * @param {{ saved: import('./use-saved-state.js').SavedState }} args
 * @returns {{
 *   DEFAULT_TAB: Tab,
 *   tabField: TabField,
 *   activeTab: Tab,
 *   tabs: Tab[],
 *   activeTabIdx: number,
 *   setTabs: (updater: any) => void,
 *   setActiveTabIdx: (updater: any) => void,
 *   updateActiveTab: (patchOrFn: any) => void
 * }}
 */
export function useTabs({ saved }) {
  const [tabs, setTabs] = React.useState(() => {
    if (Array.isArray(saved.tabs) && saved.tabs.length > 0) {
      return withIds(saved.tabs);
    }
    // Migration: seed tab 0 from legacy single-screen state
    return [newTab({
      screen: saved.screen || (!AboutSeenFlagStore.is() ? 'about' : 'home'),
      bookId: saved.bookId || null,
      chapterNum: saved.chapterNum != null ? saved.chapterNum : null,
      letterId: saved.letterId || null,
      studyId: saved.studyId || null,
      studyChapterId: saved.studyChapterId || null,
      fromStudies: saved.fromStudies || false,
      genreId: saved.genreId || null,
      mode: saved.mode || 'pdf',
      showStudy: saved.showStudy !== false,
      gardenPage: saved.gardenPage || 1
    })];
  });
  const [activeTabIdx, setActiveTabIdx] = React.useState(() => {
    // navigation-tabs-5: clamp to the RESTORED array, not to a magic 998.
    // `tabs` is initialized above, so its length is the only honest ceiling —
    // 998 was the tab-count cap, which is a different quantity and let a
    // restored index sit past the end of a one-tab array.
    const idx = typeof saved.activeTabIdx === 'number' ? saved.activeTabIdx : 0;
    return Math.max(0, Math.min(idx, Math.max(0, tabs.length - 1)));
  });
  // ONE definition of which tab is active, used by the read AND the write.
  //
  // navigation-tabs-5: the read side fell back (`tabs[activeTabIdx] || tabs[0]`)
  // and the write side did not (`i === activeTabIdx`), so under ANY desync the
  // UI rendered tabs[0] while every tabField setter — setScreen, setBookId,
  // setLetterId, scroll memory, the tap-through stack — matched no row and
  // silently did nothing. The app looked alive and never moved, permanently,
  // because the bad index is persisted.
  //
  // Two definitions of the same thing that disagreed in exactly one state.
  // Deleting one is the fix; the clamp above stops that state being reached
  // in the first place, and this stops it being fatal if it ever is.
  const _activeIdx = (activeTabIdx >= 0 && activeTabIdx < tabs.length) ? activeTabIdx : 0;
  const activeTab = tabs[_activeIdx];
  const updateActiveTab = React.useCallback((patchOrFn) => {
    setTabs((prev) => prev.map((t, i) => {
      if (i !== _activeIdx) return t;
      const patch = typeof patchOrFn === 'function' ? patchOrFn(t) : patchOrFn;
      return { ...t, ...patch };
    }));
  }, [_activeIdx]);
  const _uatRef = useRefMirror(updateActiveTab);
  const _tabSetters = React.useRef(/** @type {Record<string, (val: any) => void>} */ ({}));
  /** @type {TabField} */
  const tabField = (key) => {
    if (!_tabSetters.current[key]) {
      _tabSetters.current[key] = (val) => _uatRef.current((cur) => ({
        [key]: typeof val === 'function' ? val(cur[key]) : val
      }));
    }
    return [activeTab[key], _tabSetters.current[key]];
  };
  // tabField identity stability probe — foundational instrumentation that
  // surfaces a contract violation immediately via console.error (which the
  // smoke harness already monitors). The CONTRACT: tabField('X')[1] returns
  // the SAME function instance for the same key across every render.
  // Violating it causes cascading re-mounts in every tab-state-consuming
  // child component (the props change identity each render → React tears
  // down and rebuilds the subtree). The cache lives in _tabSetters.current.
  // If a future refactor accidentally returns a fresh setter each render,
  // this probe catches it within a single render cycle instead of letting
  // it land silently.
  const _tabSettersPrevRef = React.useRef({});
  React.useEffect(() => {
    var cur = _tabSetters.current;
    var prev = _tabSettersPrevRef.current;
    for (var key in cur) {
      if (prev[key] && prev[key] !== cur[key]) {
        console.error('[tabField stability] setter identity changed for key=' + key +
          ' across renders — this breaks child component stability and triggers cascading re-mounts.');
      }
      prev[key] = cur[key];
    }
  });

  return {
    DEFAULT_TAB, tabField, activeTab, tabs, activeTabIdx,
    setTabs, setActiveTabIdx, updateActiveTab,
  };
}
