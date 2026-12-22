// @ts-nocheck
/* An off-screen draw changes nothing in the app (REVIEW2-data item 1, 2026-11-12).
   To draw another tab's card, TabStage builds that tab's routes. The build used to tell the plan session what
   "the screen shows" (a Home or Library tab shows none of the day's items, so a running session ended one tick
   later), hand the session a host whose mark-read did nothing, and drop the plan pages' kept place. Routes built
   from bgRouteDeps do none of that. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from './screen-routes.jsx';
import { bgRouteDeps } from './components/TabStage.jsx';
import { ReadingPlanStore } from '../stores/reading-plan-store.js';
import { planHost, setPlanHost } from '../utils/plan-mode.js';
import { openPlanNav, planNavMounted, planNavStack, _resetPlanNavForTests } from '../utils/plan-nav.js';
import { setReadingHost } from '../utils/reading-list.js';
import { answersFromSearch, setAnswersFromSearch } from '../utils/answers-from-search.js';

const GLOBALS = ['HistoryScreen', 'ChapterIndex', 'LibraryScreen', 'HomeScreen', 'MyProgressScreen', 'MATTHEW',
  'COL_BY_INDEX_SC', 'COL_BY_KEY', 'COL_BY_LETTER_SC', 'READING_SCREENS', 'ReadingPlanStore'];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  ReadingPlanStore._resetForTests({ forceLoaded: true });
  globalThis.ReadingPlanStore = ReadingPlanStore;
  for (const k of ['HistoryScreen', 'ChapterIndex', 'LibraryScreen', 'HomeScreen', 'MyProgressScreen']) globalThis[k] = () => null;
  globalThis.MATTHEW = { title: 'Matthew', chapters: [{ num: 1 }] };
  globalThis.COL_BY_INDEX_SC = new Map();
  globalThis.COL_BY_KEY = new Map();
  globalThis.COL_BY_LETTER_SC = new Map();
  globalThis.READING_SCREENS = new Set(['bible-ch']);
  setPlanHost(null);
  _resetPlanNavForTests();
});
afterEach(() => {
  setPlanHost(null);
  _resetPlanNavForTests();
  for (const k of GLOBALS) delete globalThis[k];
  vi.useRealTimers();
});

/** The deps App builds its own routes from, with the reader on Genesis 1 (the plan's first item). */
function appDeps(markRead) {
  return {
    screen: 'bible-ch', bookId: 'genesis', chapterNum: 1, letterId: null,
    activeVolKey: null, activeLetter: null,
    settings: {},
    boundaryConfig: vi.fn(() => ({})),
    readHistory: [],
    goNavOrigin: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(),
    getStudyById: vi.fn(() => null),
    studyReadKey: (slug) => 'study:' + slug,
    setActiveReadKey: vi.fn(),
    setLastReadChapters: vi.fn(), setLastReadForVol: vi.fn(),
    setGenreId: vi.fn(), navigateToLink: vi.fn(),
    clearHistory: vi.fn(), pruneHistoryDay: vi.fn(),
    theme: 'dark', setTheme: vi.fn(),
    setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
    setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
    setNavOrigin: vi.fn(), navOrigin: null, pushFromLetter: vi.fn(),
    fromSearch: false, setFromSearch: vi.fn(),
    fromStudies: false, setFromStudies: vi.fn(),
    genreId: null, setSurpriseAnchor: vi.fn(),
    audioColKey: null, setAudioColKey: vi.fn(),
    goStudiesHome: vi.fn(), goScripturesHome: vi.fn(), goHome: vi.fn(),
    selectMatthewCh: vi.fn(), selectBibleCh: vi.fn(),
    activeReadKey: null, lastReadChapters: {},
    isRead: vi.fn(() => false),
    markRead, unmarkRead: vi.fn(),
    setFromWtlb: vi.fn(),
    gardenPage: 1, setGardenPage: vi.fn(),
  };
}

const HOME_TAB = { screen: 'home', bookId: null, chapterNum: null, letterId: null };

describe('routes built for an off-screen draw', () => {
  it('a plan keeps the app\'s own mark-read, not the drawing\'s do-nothing', () => {
    const markRead = vi.fn(), deps = appDeps(markRead);
    buildScreenRoutes(deps);
    buildScreenRoutes(bgRouteDeps(deps, HOME_TAB));
    planHost().markRead('genesis', 1);
    expect(markRead).toHaveBeenCalledWith('genesis', 1);
    setPlanHost(null);
  });

  it('the plan pages keep their place', () => {
    const deps = appDeps(vi.fn()); let tab = { id: 'a', ...deps, fromLetterStack: [] };
    setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
    buildScreenRoutes(deps);
    openPlanNav([{ v: 'home' }, { v: 'plan', id: 'x' }]);
    buildScreenRoutes(bgRouteDeps(deps, HOME_TAB));
    planNavMounted();
    expect(planNavStack()).toEqual([{ v: 'home' }, { v: 'plan', id: 'x' }]);
    setReadingHost(null);
  });
});

// heart-4 (audit 2026-11-23): the build also reassigned the window bridges the listening desk, the songs card, the
// Scripture Web door and Android Back call, so for a moment after each drawn card they acted for the drawn tab, and it
// cleared the web's pending start and the Answers search carry. An off-screen build now leaves all of them alone.
describe('heart-4: an off-screen draw claims none of the window bridges', () => {
  const BRIDGES = ['__openAudioText', '__setBibleAudioEdition', '__songsBack', '__journalEditorBack',
    '__openDownloads', '__openSongs', '__openScriptureWeb'];
  afterEach(() => { for (const k of BRIDGES) delete window[k]; delete window.navHandoff; setAnswersFromSearch(null); });

  it('the bridges stay the screen on show\'s, and nothing it handed on is cleared', () => {
    const deps = appDeps(vi.fn());
    buildScreenRoutes(deps);
    const before = Object.fromEntries(BRIDGES.map((k) => [k, window[k]]));
    expect(typeof before.__openAudioText).toBe('function');
    const cleared = [];
    window.navHandoff = { clear: (k) => cleared.push(k), set: () => {}, take: () => null, peek: () => null };
    setAnswersFromSearch('why is the sky blue');
    buildScreenRoutes(bgRouteDeps(deps, HOME_TAB));
    for (const k of BRIDGES) expect(window[k], k).toBe(before[k]);
    expect(cleared).not.toContain('webStart');
    expect(answersFromSearch()).toBe('why is the sky blue');
  });
});
