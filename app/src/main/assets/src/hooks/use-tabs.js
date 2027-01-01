/* useTabs: the tabs, each with its own place and way of reading. `tabField(key)` gives the active tab's field with its
   setter, so that App can use `screen`, `setScreen` and the like. Opening, closing and switching are useTabActions',
   which runs later; usePersistedState saves the tabs. In bundle-b.

   INVARIANT 1: `tabField('X')[1]` is the SAME function for key X at every render, for good, or every child that takes
   it is torn down and built again. Three layers:
   1. updateActiveTab, a useCallback([activeTabIdx]), which changes with the active tab;
   2. _uatRef, a useRefMirror of it;
   3. _tabSetters, a ref with one setter for each key, which calls _uatRef.current.
   The probe below reports a breach by console.error, which smoke listens for.

   - `activeTab` is the only way to the active tab; nothing reads tabs[idx].
   - `saved` (useSavedState) is read once, by the two useState initializers: never a dep. */

import { useRefMirror } from './use-ref-mirror.js';
import { AboutSeenFlagStore } from '../stores/app-flag-stores.js';

/**
 * One tab's fields. Those that hold an object have shapes of their owners.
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
 * @property {Record<string, any>} [placesLeft]  where he was in the pages read in tabs since closed (utils/tab-places.js)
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
  // The last name a card had (useTabTitleMemo), for the tabs overview when the corpus is not loaded: it never falls
  // back to "Reading".
  title: null, subtitle: null
};

const tabId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** A new tab, on Home, with an id of its own. @param {Partial<Tab>} [over] @returns {Tab} */
export const newTab = (over = {}) => ({ ...DEFAULT_TAB, id: tabId(), ...over });

/**
 * Where the Matthew Study Bible's notes stand (in the text, at the end, off). Each tab keeps its own; a new one begins
 * as the tab it was opened from. @param {any} tab
 */
export const studyNotesOf = (tab) => (tab ? { mode: tab.mode || DEFAULT_TAB.mode, showStudy: tab.showStudy !== false } : {});

/** Each with an id of its own: an old one has none. @param {any[]} list @returns {Tab[]} */
export function withIds(list) {
  const seen = new Set();
  return list.map((t) => {
    const id = t && typeof t.id === 'string' && t.id && !seen.has(t.id) ? t.id : tabId();
    seen.add(id);
    return { ...DEFAULT_TAB, ...t, id };
  });
}

/**
 * Takes a value, or a function of the current one.
 * @template {keyof Tab} K
 * @typedef {(val: Tab[K] | ((cur: Tab[K]) => Tab[K])) => void} TabSetter
 */

/**
 * @typedef {<K extends keyof Tab>(key: K) => [Tab[K], TabSetter<K>]} TabField
 */

/**
 * See above.
 * @param {{ saved: import('./use-saved-state.js').SavedState }} args
 * @returns {{
 * DEFAULT_TAB: Tab,
 * tabField: TabField,
 * activeTab: Tab,
 * tabs: Tab[],
 * activeTabIdx: number,
 * setTabs: (updater: any) => void,
 * setActiveTabIdx: (updater: any) => void,
 * updateActiveTab: (patchOrFn: any) => void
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
    // By the restored array, which may be shorter than the index saved with it.
    const idx = typeof saved.activeTabIdx === 'number' ? saved.activeTabIdx : 0;
    return Math.max(0, Math.min(idx, Math.max(0, tabs.length - 1)));
  });
  // ONE answer to which tab is active, for reading and writing: when the two differed, the app showed one tab and wrote
  // into none.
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
  // The probe of invariant 1.
  const _tabSettersPrevRef = React.useRef({});
  React.useEffect(() => {
    var cur = _tabSetters.current;
    var prev = _tabSettersPrevRef.current;
    for (var key in cur) {
      if (prev[key] && prev[key] !== cur[key]) {
        // breaks child component stability and triggers cascading re-mounts
        console.error('tabField setter changed: ' + key);
      }
      prev[key] = cur[key];
    }
  });

  return {
    DEFAULT_TAB, tabField, activeTab, tabs, activeTabIdx,
    setTabs, setActiveTabIdx, updateActiveTab,
  };
}
