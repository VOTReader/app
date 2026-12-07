// @ts-nocheck — classic-global shell contract, as AppShellOverlays.test.jsx and AppShellSheets.crash-reset.test.jsx
/* Sweep W66 (2026-10-13): the mini player rendered inside AppShellOverlays, which app.jsx mounts BEFORE the screen,
   so on every screen Tab and a screen reader met the player's controls before the page's own back button, heading
   and text. Its place on screen is fixed (position: fixed, its own z-index 150, the only one), so where it sits in
   the DOM changes only the order it is met in: after the screen. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { App } from '../../app.jsx';
import { AppShellOverlays } from './AppShellOverlays.jsx';
import { AudioPlayerBar } from './AudioPlayerBar.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { AUDIO_RELEASE_PREFIX } from '../../utils/audio-track.js';

const G = /** @type {any} */ (globalThis);
const noop = () => {};

const STUBS = {
  TabsContext: React.createContext({ enabled: false, count: 1, activeIdx: 0, onOpen: noop, isOnTabsScreen: false }),
  ReadingChromeProvider: ({ children }) => children,
  ErrorBoundary: ({ children }) => children,
  AppShellOverlays: () => React.createElement('div', { 'data-testid': 'app-shell-overlays' }),
  AppShellSheets: () => null,
  AudioPlayerBar,
  TabBar: () => null,
  AnnotationDomSync: () => null,
  StorageHealthBanner: () => null,
  Safari7DayModal: () => null,
  IosPwaWelcomeCard: () => null,
  TabsOverview: () => null,
  ScreenLayout: ({ children }) => React.createElement('div', null, children),
  HomeScreen: () => React.createElement('main', { 'data-testid': 'active-screen' }, 'Home screen content'),
  useSavedState: () => ({}),
  useTabs: () => ({
    tabField: (k) => [k === 'screen' ? 'home' : null, noop],
    activeTab: { id: 't1', screen: 'home' },
    tabs: [{ id: 't1', screen: 'home' }],
    activeTabIdx: 0,
    updateActiveTab: noop,
    setTabs: noop,
  }),
  useSheetOrchestration: () => ({ linkPickerOnPickRef: { current: null } }),
  useFromLetterStack: () => ({
    fromLetterStack: [],
    setFromLetterStack: noop,
    pushFromLetter: noop,
    tapThroughBack: null,
    backHint: null,
    backAt: null,
    backActive: false,
    retargetTop: noop,
    fromLetterRef: { current: [] },
    journalEntryId: null,
    setJournalEntryId: noop,
  }),
  useSettings: () => ({ settings: { tabsEnabled: false }, toggleSetting: noop, updateSetting: noop }),
  useKeyboardInset: noop,
  useDocumentTitle: noop,
  useTabTitleMemo: noop,
  useDesktopKeyboard: noop,
  useFullscreenGesture: noop,
  useReadProgress: () => ({
    readItems: {},
    isRead: () => false,
    markRead: noop,
    unmarkRead: noop,
    getReadKey: () => 'k',
    clearAllProgress: noop,
    clearReadForBook: noop,
  }),
  useTranslationLoader: noop,
  loadBibleStudies: () => Promise.resolve(true),
  useHistory: () => ({ readHistory: [], addToHistory: noop, clearHistory: noop }),
  useThumbnails: () => ({ tabThumbnails: {}, setTabThumbnails: noop, captureActiveTabThumbnail: noop, storeTabSnap: noop }),
  useRefMirror: (v) => ({ current: v }),
  useScrollMemory: () => ({ flushScrollToActiveTab: noop }),
  useReadingDwell: () => ({ activeReadKey: null, setActiveReadKey: noop, cancelDwell: noop }),
  useBibleStudies: () => ({
    getStudyById: () => null,
    getStudyChapter: () => null,
    studyReadKey: () => 'bible-study-x',
    selectStudy: noop,
    selectStudyChapter: noop,
    UNIFIED_CHAIN: [],
    prevChainEntry: null,
    nextChainEntry: null,
    goToChainEntryFirst: noop,
    goToChainEntryLast: noop,
  }),
  useReadingPositionNav: () => ({
    prophecyCardStatesRef: { current: {} },
    saveProphecyCardStates: noop,
    setLastReadForVol: noop,
    selectMatthewCh: noop,
    selectBibleCh: noop,
    selectScriptureBook: noop,
    goToLastRead: noop,
    lastReadPlace: () => null,
    searchLanding: null,
    setSearchLanding: noop,
  }),
  useTapThrough: () => ({ goToLetterFromMatthew: noop, openInAppLetter: noop }),
  useTabActions: () => ({
    openNewTab: noop,
    switchToTab: noop,
    closeTab: noop,
    closeOtherTabs: noop,
    closeTabsToTheRight: noop,
    closeAllTabs: noop,
    deduplicateTabs: noop,
    reorderTabs: noop,
    renameTab: noop,
    togglePinTab: noop,
    tabActionIdx: null,
    setTabActionIdx: noop,
    disableTabsPromptOpen: false,
    setDisableTabsPromptOpen: noop,
    lastTabCloseStrikes: { current: 0 },
    MAX_TABS: 9,
  }),
  usePersistedState: noop,
  useLazyBundles: noop,
  useNav: () => ({
    goHome: noop,
    goScripturesHome: noop,
    goScriptureGenre: noop,
    goVolumesHome: noop,
    goSettings: noop,
    goHistory: noop,
    goAbout: noop,
    goLibrary: noop,
    goProgress: noop,
    goReadingPlans: noop,
    goJournalHub: noop,
    goJournalViewer: noop,
    goJournalEditor: noop,
    goNotesIndex: noop,
    goLinksIndex: noop,
    goBookmarksIndex: noop,
    goHighlightsIndex: noop,
    goColIdx: noop,
    goMatthewIdx: noop,
    goStudiesHome: noop,
    goBibleIdx: noop,
    goToGardenFirst: noop,
  }),
  useTour: noop,
  useAudioFollow: noop,
  useHistorySync: noop,
  useNavigateToLink: () => ({ navigateToLink: noop }),
  useSharedPassageLink: noop,
  useSharedSongsLink: noop,
  useJournalMutations: () => ({ createAndEditJournal: noop }),
  useReadingChainNav: () => ({
    boundaryConfig: () => ({}),
    bcvPrevBook: null,
    bcvOnPrevBook: noop,
    bcvPrevBoundaryTitle: '',
    bcvNextBook: null,
    bcvOnNextBook: noop,
    bcvNextBoundaryTitle: '',
  }),
  useJournalMediaSweep: noop,
  useRestoreGuard: noop,
  useUnsavedNotesRestore: noop,
  useSurprise: () => ({ handleSurprise: noop }),
  useSearch: () => ({
    searchQuery: '',
    setSearchQuery: noop,
    searchScope: 'all',
    setSearchScope: noop,
    searchContext: null,
    goSearch: noop,
    goSearchOrigin: noop,
    searchOrigin: null,
    fromSearchIndex: false,
    setFromSearchIndex: noop,
    handleSearchSelect: noop,
    handleSearchCommand: noop,
  }),
  useAndroidBack: noop,
  useNavHistoryTracking: noop,
  loadStudies: noop,
  COL_BY_CARD: new Map(),
  COL_BY_KEY: new Map(),
  COL_BY_INDEX_SC: new Map(),
  BOOKS: [],
  MATTHEW: null,
  GardenWarningFlagStore: { is: () => true, set: noop },
  _allBooks: () => [],
};

beforeEach(() => {
  for (const [k, v] of Object.entries(STUBS)) G[k] = v;
  AudioPlayer.playTrack({ key: 'one:solo', title: 'Solo Letter', sub: 'Volume One', url: AUDIO_RELEASE_PREFIX + 'solo.mp3' });
});

afterEach(() => {
  cleanup();
  AudioPlayer.stop();
  for (const k of Object.keys(STUBS)) delete G[k];
  delete window.__openAudioText;
});

describe('the audio player bar comes after the screen in Tab and reading order (sweep W66)', () => {
  it('renders App with the audio player bar after the active screen in document order, and AppShellOverlays does not render it', () => {
    const appView = render(React.createElement(App));
    const screenEl = appView.getByTestId('active-screen');
    const barEl = appView.getByRole('region', { name: 'Audio player' });
    expect(screenEl.compareDocumentPosition(barEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    cleanup();

    const overlaysView = render(
      React.createElement(AppShellOverlays, {
        settings: { tabsEnabled: false },
        updateSetting: noop,
        screen: 'home',
        tabsOverviewOpen: false,
        setTabsOverviewOpen: noop,
        tabs: [],
        activeTabIdx: 0,
        tabThumbnails: {},
        MAX_TABS: 9,
        switchToTab: noop,
        closeTab: noop,
        openNewTab: noop,
        closeOtherTabs: noop,
        closeTabsToTheRight: noop,
        closeAllTabs: noop,
        deduplicateTabs: noop,
        reorderTabs: noop,
        renameTab: noop,
        togglePinTab: noop,
        tabActionIdx: null,
        setTabActionIdx: noop,
        lastTabCloseStrikesRef: { current: 0 },
        disableTabsPromptOpen: false,
        setDisableTabsPromptOpen: noop,
        gardenWarningOpen: false,
        setGardenWarningOpen: noop,
        setScreen: noop,
      }),
    );
    expect(overlaysView.queryByRole('region', { name: 'Audio player' })).toBeNull();
  });
});