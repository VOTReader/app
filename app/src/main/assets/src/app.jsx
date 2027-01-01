/* The root component: every hook, store, sheet and screen comes together here. It is in bundle-d (by ui/_entry-d.js), a
   classic script, so names of index.html's own scripts (useState, BIBLE_BOOK_LIST, TabsContext…) are in scope without
   an import. */
import { buildScreenRoutes } from './ui/screen-routes.jsx';
import { RouteSlot } from './components/RouteSlot.jsx';
import { RouteFocusScope, routeUnit } from './hooks/use-route-focus.js';
import { TabStage } from './ui/components/TabStage.jsx';
import { TabSwitcher } from './ui/components/TabSwitcher.jsx';
import { setTabsOpen } from './utils/tab-switcher-state.js';
import { lookOf } from './utils/tab-pictures.js';
import { resolveActiveContent } from './utils/active-content.js';
import { ReaderPager } from './ui/pager/ReaderPager.jsx';
import { usePageTurns } from './hooks/use-page-turns.js';
import { openPlanNav, planNavNow, putPlanNav } from './utils/plan-nav.js';
import { landingMade } from './utils/scroll-key.js';
import { songsDepth } from './utils/songs-route.js';
import { placesUnder, readingHost } from './utils/reading-list.js';
import { useTour, touring } from './hooks/use-tour.js';
import { guardDoubleTaps } from './utils/tap-guard.js';
import { useDesktopKeyboard } from './hooks/use-desktop-keyboard.js';
import { isAside, unlessAside, useNewTabClick } from './hooks/use-new-tab-click.js';
import { useBackWatch } from './hooks/use-back-watch.js';
import { usePageAddress } from './hooks/use-page-address.js';
import { useOneReadMark } from './hooks/use-one-read-mark.js';
import { openHistoryEntry } from './utils/open-history-entry.js';

const { useState, useEffect } = React;

function App() {

  /* THE ORDER OF THE HOOKS. This list is what counts; a hook need only come after those behind its "←".
      1. useSavedState
      2. useTabs ← saved
      3. useSheetOrchestration ← tabField (2)
      4. useFromLetterStack ← tabField (2)
      5. useSettings ← saved
      6. useFullscreenGesture ← settings (5); paused in the Garden
      7. useHistory ← settings.historyEnabled (5)
      8. useScrollMemory ← activeTab + updateActiveTab (2)
      9. useReadingDwell ← settings.dwellMs (5), saved.activeReadKey
     10. useTabActions ← tabState (2), cancelDwell (9)
     11. usePersistedState ← tabs (2), activeReadKey (9), settings (5)
     12. useNavigateToLink ← closeLinkSidebar (3), pushFromLetter (4); and after setJournalEntryId
     13. useAndroidBack ← cancelDwell (9), leaveNewTab (10), fromLetterRef (4), every go* helper: LAST, after
     goStudiesHome */
  const saved = useSavedState();

  /* The state of each tab (hooks/use-tabs.js). `tabState` is the whole of it, for useTabActions. */
  const tabState = useTabs({ saved });
  const { tabField, activeTab, tabs, activeTabIdx, updateActiveTab } = tabState;
  const { under, epoch, reads } = usePageTurns({ activeTab, updateActiveTab }); // what Next means here (utils/reading-list.js)

  const [screen, setScreen] = tabField('screen');
  const [bookId, setBookId] = tabField('bookId');
  const [chapterNum, setChapterNum] = tabField('chapterNum');
  const [letterId, setLetterId] = tabField('letterId');
  const [studyId, setStudyId] = tabField('studyId');
  const [studyChapterId, setStudyChapterId] = tabField('studyChapterId');
  const [fromStudies, setFromStudies] = tabField('fromStudies');
  const [mode, setMode] = tabField('mode');
  const [showStudy, setShowStudy] = tabField('showStudy');
  const [genreId, setGenreId] = tabField('genreId');
  const [surpriseAnchor, setSurpriseAnchor] = tabField('surpriseAnchor');
  const [audioColKey, setAudioColKey] = tabField('audioColKey');

  // App-global
  const [theme, setTheme] = useState(saved.theme || "dark");
  // Another translation has loaded: draw again with its words.
  const [_translationTick, setTranslationTick] = useState(0);
  // The studies' file has loaded: draw again. studiesLoading shows a short "loading" on StudiesHome.
  const [_studiesTick, setStudiesTick] = useState(0);
  const [studiesLoading, setStudiesLoading] = useState(false);
  // It failed to load: StudiesHome shows "Try again".
  const [studiesError, setStudiesError] = useState(false);

  /* Which sheet is open, and the window.__open* bridges (hooks/use-sheet-orchestration.js). */
  const {
    annChip, setAnnChip,
    linkSidebarKey, openLinkSidebar, closeLinkSidebar, closeForLink,
    linkPickerSource, openLinkPicker, closeLinkPicker,
    linkRefineRequest, setLinkRefineRequest,
    lastLinkCreated, setLastLinkCreated,
    linkPickerMode, linkPickerOnPickRef,
    noteSheetTarget, setNoteSheetTarget, openNoteSheet, closeNoteSheet,
    notebookPickerTarget, setNotebookPickerTarget,
    multiNotePayload, setMultiNotePayload,
    bookmarkPopoverPayload, setBookmarkPopoverPayload,
    bookmarkCreatePending, setBookmarkCreatePending,
  } = useSheetOrchestration({
    screen, letterId, bookId, chapterNum, studyId, studyChapterId,
  });

  // The keyboard's height as --keyboard-height, so what is being typed in stands above it.
  useKeyboardInset();
  // A tab's title is remembered, or its card would say only "Reading" until its file is loaded.
  useTabTitleMemo({ activeTab, updateActiveTab });
  // On a computer: / searches, Ctrl+F finds on the page, arrows turn the chapter.
  useDesktopKeyboard();
  /* __bookmarkEdit, auto-dismiss effect → src/hooks/use-sheet-orchestration.js (P6h) */
  /* The marks are drawn by <AnnotationDomSync/> below, not by a hook here: a change then renders only that leaf, not
     the app. */

  /* The tabs' switcher keeps its open state to itself (utils/tab-switcher-state.js), so opening it draws nothing here. */
  const [lastReadChapters, setLastReadChapters] = useState(saved.lastReadChapters || {});
  const [lastReadLetterMap, setLastReadLetterMap] = useState(() => {
    const map = { ...(saved.lastReadLetterMap || {}) };
    if (saved.lastReadLetter && !map.two) map.two = saved.lastReadLetter;
    if (saved.lastReadLetterV1 && !map.one) map.one = saved.lastReadLetterV1;
    return map;
  });
  // Single global "you are here" dot — tracks the ONE most recently read book/volume

  /* The way back through opened links (hooks/use-from-letter-stack.js). setFromLetterStack is for goHome and Back,
     which change the stack themselves. journalEntryId is declared here, as it is one of the fields a way back keeps; of
     the tab, or one tab would show another's entry. */
  const [journalEntryId, setJournalEntryId] = tabField('journalEntryId');
  const {
    setFromLetterStack, pushFromLetter,
    tapThroughBack, fromLetterRef, backHint, backActive, backAt, aside, inPage,
  } = useFromLetterStack({
    tabField,
    screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
    setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId, setJournalEntryId,
  });

  const [gardenPage, setGardenPage] = tabField('gardenPage');
  const { settings, toggleSetting, updateSetting } = useSettings({
    savedSettings: saved.settings,
    theme,
  });
  // The browser allows fullscreen only from a tap. The Garden has a full view of its own.
  useFullscreenGesture({
    enabled: settings.doubleTapFullscreen !== false, paused: screen === 'garden-view', screen,
    hintCount: settings.fullscreenHintCount,
    onHintShown: (count) => updateSetting('fullscreenHintCount', count),
  });

  // The second press of a double tap does nothing to what came under the finger meanwhile.
  useEffect(() => guardDoubleTaps(), []);

  /* Read marks (hooks/useMarkAsRead.js). */
  const marks = useReadProgress({
    savedReadItems: saved.readItems,
    markAsReadEnabled: settings.markAsRead,
  });
  // A letter that stands twice has one mark (hooks/use-one-read-mark.js); what is stored is marks.readItems.
  const {
    readItems, isRead, markRead, unmarkRead, getReadKey,
    clearAllProgress, clearReadForBook,
  } = useOneReadMark(marks);

  // Loads the chosen translation and clears those left behind.
  useTranslationLoader(settings.translation, setTranslationTick);

  // Two index caches of older versions, tens of MB, are deleted, but only when there: deleting a missing database still
  // costs at every start.
  useEffect(() => {
    const retired = ['vot-search-cache', 'vot-minisearch-cache'];
    try { indexedDB.databases().then((dbs) => { for (const d of dbs) if (retired.includes(d.name)) indexedDB.deleteDatabase(d.name); }, () => {}); } catch (_e) { /* best-effort reclaim */ }
  }, []);

  // For the start and for "Try again": loadBibleStudies resolves false on failure and can then be called again.
  const loadStudies = React.useCallback(() => {
    setStudiesLoading(true);
    setStudiesError(false);
    loadBibleStudies().then((ok) => {
      setStudiesLoading(false);
      setStudiesTick((v) => v + 1);
      if (!ok) setStudiesError(true);
    });
  }, []);
  // The studies' file, when a study screen first opens.
  useEffect(() => {
    const needsStudies = screen === 'studies-home' || screen === 'bible-study-index' || screen === 'bible-study-chapter';
    if (!needsStudies) return;
    if (typeof BIBLE_STUDIES !== 'undefined') return; // already loaded
    loadStudies();
  }, [screen, loadStudies]);
  // Per-tab focus-mode overrides. Each tab has independent state.
  const [titleFocusHidden, setTitleFocusHidden] = tabField('titleFocusHidden');
  const [headingsFocusHidden, setHeadingsFocusHidden] = tabField('headingsFocusHidden');
  // Each tab has its own search.
  const [fromSearch, setFromSearch] = tabField('fromSearch');
  const [fromWtlb, setFromWtlb] = tabField('fromWtlb');
  const [fromSurprise, setFromSurprise] = tabField('fromSurprise');
  const [navOrigin, setNavOrigin] = tabField('navOrigin');


  // One history for all tabs; the effect that fills it is further down.
  const { readHistory, addToHistory, clearHistory } = useHistory(settings.historyEnabled);
  const navOriginRef = useRefMirror(navOrigin);

  /* The place on each page, by tab. An entry of the journal has its own, and so has a genre's page. */
  const { withLivePlace, forgetLivePlace } = useScrollMemory({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    journalEntryId, genreId,
    activeTab, activeTabIdx,
    updateActiveTab,
    surpriseAnchor,
    setTabs: tabState.setTabs, tabs, listId: under || null,
  });

  /* The place to go on reading, set as a page opens, and after dwellMs the day's mark for the streak. */
  const { activeReadKey, setActiveReadKey: armReading, cancelDwell } = useReadingDwell({
    dwellMs: settings.dwellMs,
    initialActiveReadKey: saved.activeReadKey || null,
  });
  // The tour's pages are nobody's reading place, and not in History either (inList).
  const onTour = touring();
  const setActiveReadKey = onTour ? () => {} : unlessAside(armReading);

  /* After useReadingDwell, whose setActiveReadKey it needs; before useReadingPositionNav, which needs getStudyById. */
  const {
    getStudyById, getStudyChapter, studyReadKey,
    selectStudy, selectStudyChapter,
  } = useBibleStudies({
    setScreen, setStudyId, setStudyChapterId,
    setActiveReadKey, setLastReadChapters,
  });

  /* Between useBibleStudies, whose getStudyById it needs, and useTapThrough, which needs setLastReadForVol. */
  const {
    prophecyCardStatesRef, saveProphecyCardStates,
    setLastReadForVol,
    selectMatthewCh, selectBibleCh, selectScriptureBook: handleScriptureSelect,
    lastReadPlace, searchLanding, setSearchLanding, searchLook,
  } = useReadingPositionNav({
    bookId, screen, chapterNum, letterId, studyId, studyChapterId,
    activeReadKey, lastReadLetterMap, lastReadChapters,
    setBookId, setChapterNum, setScreen, setGenreId,
    setActiveReadKey,
    setLastReadLetterMap, setLastReadChapters,
    getStudyById, tabField, fromSearch, fromSurprise, inList: onTour || !!under, aside,
  });

  /* Opening a letter from Matthew or another page; both leave a way back. */
  const [fromMatthewCh, setFromMatthewCh] = tabField('fromMatthewCh');
  const { goToLetterFromMatthew, openInAppLetter } = useTapThrough({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    pushFromLetter,
    setScreen, setLetterId, setStudyId, setStudyChapterId,
    setFromMatthewCh, fromMatthewCh,
  });

  /* Opening, closing and switching tabs; after useReadingDwell for cancelDwell. */
  const tabActions = useTabActions({ tabState, cancelDwell, withLivePlace });
  useNewTabClick({ tabState, switchToTab: tabActions.switchToTab, cancelDwell, withLivePlace, max: tabActions.MAX_TABS, on: !!settings.tabsEnabled });   // Ctrl-click, the wheel's button

  /* Writes vot-state. */
  usePersistedState({
    tabs, activeTabIdx, theme, lastReadChapters, lastReadLetterMap,
    activeReadKey, settings, readItems: marks.readItems,
  });

  // Draws again when one of the texts arrives.
  useLazyBundles();
  const { book, chapter, findLetter: _findLetter, activeLetter, activeVolKey } = resolveActiveContent({ screen, bookId, chapterNum, letterId });

  /* The go* helpers of the app's bars. */
  const {
    goHome, goScripturesHome, goVolumesHome,
    goSettings, goHistory, goAbout, goLibrary, goProgress, goReadingPlans,
    goJournalHub, goJournalViewer, goJournalEditor,
    goNotesIndex, goLinksIndex, goBookmarksIndex, goHighlightsIndex,
    goColIdx, goMatthewIdx, goStudiesHome, goBibleIdx,
  } = useNav({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    setScreen, setBookId, setChapterNum, setGenreId,
    setNavOrigin, setFromSearch, setFromWtlb, setFromLetterStack, setFromSurprise,
    setFromStudies, setFromMatthewCh, setJournalEntryId,
  });
  // "Show me around": what it may do to the app, kept current every render.
  useTour({ goHome, goScripturesHome, goJournalHub, setScreen, setLetterId, pushFromLetter, tabState, withLivePlace, forgetLivePlace });
  // the page turns with the recording
  useAudioFollow({ enabled: settings.audioTurnPage !== false, screen, letterId, bookId, chapterNum, studyId, studyChapterId, listId: under });

  /* The browser's own Back: each move of the active tab is an entry in its history. Not on Android
     (use-history-sync.js). */
  useBackWatch(screen);   // first: it hears the entry the next line may add
  useHistorySync({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    genreId, gardenPage, journalEntryId, inPage: inPage + songsDepth(screen, audioColKey),
  });

  /* Opens any link or reference; after setJournalEntryId, which it needs. */
  const { navigateToLink } = useNavigateToLink({
    closeLinkSidebar: closeForLink, pushFromLetter,
    screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
    setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId,
    setSurpriseAnchor, setJournalEntryId, setShowStudy, activeTabIdx, tabCount: tabs.length, isAside,
  });
  // A shared link (?p=<key>) opens its passage once, at the start.
  useSharedPassageLink(navigateToLink, activeTab);
  // A shared playlist (?songs=<key>) too.
  useSharedSongsLink();
  // The address is the page's own, after the links have read theirs; only then the title, or the entry he leaves would
  // get the new one.
  usePageAddress(onTour ? null : activeTab);
  useDocumentTitle({ activeTab });

  const { createAndEditJournal, beginJournalWith } = useJournalMutations({
    setJournalEntryId, setScreen,
  });

  const goNavOrigin = () => {
    const o = navOriginRef.current;
    setNavOrigin(o && o.returnOrigin ? o.returnOrigin : null);
    // A page opened at a line (a search, a bookmark, a link) comes back where it was read to. On the tab on the screen:
    // the phone's Back holds the first render's goNavOrigin, which knows only the tab open then.
    if (o) readingHost().patch((/** @type {any} */ t) => { const page = { ...t, ...o }; return { surpriseAnchor: landingMade(page, COL_BY_LETTER_SC, placesUnder(page)).surpriseAnchor }; });
    if (o) {setScreen(o.screen);if (o.bookId !== undefined) setBookId(o.bookId);if (o.chapterNum !== undefined) setChapterNum(o.chapterNum);if (o.letterId !== undefined) setLetterId(o.letterId);if (o.studyId !== undefined) setStudyId(o.studyId);if (o.studyChapterId !== undefined) setStudyChapterId(o.studyChapterId);if (o.journalEntryId) setJournalEntryId(o.journalEntryId);if (o.audioColKey !== undefined) setAudioColKey(o.audioColKey);} else
    goHome();
    // What a friend's link took the place of (screen-routes' __openGarden, __openPlan).
    if (o && o.gardenPage) { setGardenPage(o.gardenPage); if (o.garden) GardenPosStore.set(o.gardenPage); }
    if (o && 'plansAt' in o) putPlanNav(o.plansAt);
    // The footnote or the verse's sheet the Scripture Web was opened from (screen-routes' __openScriptureWeb).
    if (o && o.left) readingHost().reopen({ sourceScreen: o.screen, sourceBookId: o.bookId, sourceChapterNum: o.chapterNum, sourceLetterId: o.letterId, sourceStudyChapterId: o.studyChapterId, ...o.left });
  };
  // Each way to Reading plans opens the list; a page that a plan's reading returns to comes back with Back.
  const goPlans = () => { const plansAt = planNavNow(); goReadingPlans(); setNavOrigin((o) => ({ ...o, plansAt })); openPlanNav([]); };

  /* ── Category → sub-section routing (handleScriptureSelect: useReadingPositionNav) ── */
  const handleVolumeSelect = (id) => {
    const col = COL_BY_CARD.get(id);
    if (col && col.indexScreen) { setScreen(col.indexScreen); return; }
    // where he was last in it, on whatever tab
    if (id === "garden") {setGardenPage((p) => GardenPosStore.get() || p);setScreen("garden-view");}
  };
  /* Its Back goes where he came in, else Home. */
  const openGardenFromHome = () => {
    setNavOrigin({ screen: "home", garden: true, returnOrigin: navOriginRef.current || null });
    handleVolumeSelect("garden");
  };
  const goGardenBack = () => {
    const o = navOriginRef.current;
    if (o && o.garden) goNavOrigin();else goHome();
  };

  const fromMatthewChRef = useRefMirror(fromMatthewCh);  // also used in the render

  /* Clears photos and recordings no entry holds (hooks/use-journal-media-sweep.js). */
  useJournalMediaSweep();

  /* Says so if the last session died in the middle of a restore; and brings back a note whose save failed. */
  useRestoreGuard(); useUnsavedNotesRestore();

  /* How long the start took, one line in the error log. */
  useEffect(() => {
    try {
      if (typeof DiagnosticLog !== 'undefined' && DiagnosticLog && typeof performance !== 'undefined') {
        DiagnosticLog.timing('boot', 'app-first-mount', Math.round(performance.now()));
      }
    } catch (_e) { /* diagnostics must never break boot */ }
  }, []);

  // For <HomeBtn />.
  useEffect(() => {
    window.__goHome = goHome;
    return () => {if (window.__goHome) delete window.__goHome;};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: window.__goHome wired once + cleaned up at unmount. goHome (useNav) closes over useState setters only (identity-stable per React invariant) plus window.navHandoff, so the mount-time copy never goes stale.
  }, []);

  /* ── Home category selector ── */
  const handleSelect = (id) => {
    if (id === "scriptures") goScripturesHome();else
    if (id === "volumes") goVolumesHome();else
    if (id === "studies") {setFromStudies(false);setGenreId(null);goStudiesHome();}else
    if (id === "library") goLibrary();else
    if (id === "answers") setScreen("answers-home");
  };

  /* handleSurprise → src/hooks/use-surprise.js (P7j). */
  const { handleSurprise } = useSurprise({
    setSurpriseAnchor, setFromSurprise,
    setBookId, setChapterNum, setScreen, setLetterId, setStudyId, setStudyChapterId, setSearchLanding,
  });

  /* After handleSurprise, which it needs for 'random', and before useAndroidBack, which needs goSearchOrigin. */
  const {
    searchQuery, setSearchQuery,
    searchScope, setSearchScope,
    searchContext,
    goSearch, goSearchOrigin, searchOrigin, fromSearchIndex, setFromSearchIndex,
    handleSearchSelect, handleSearchCommand,
  } = useSearch({
    tabField,
    screen, bookId, chapterNum, letterId, studyId, studyChapterId, translation: settings.translation, // U10.3: the index built at launch
    searchEnabled: settings.searchEnabled !== false, // product-3: off closes the keys' and the selection's way in too
    setScreen, setBookId, setChapterNum, setLetterId,
    setStudyId, setStudyChapterId, setSurpriseAnchor, setFromSearch, setFromSurprise,
    setGenreId, // Wave 0 (sticky genreId): useSearch clears it on every result dispatch
    setSearchLanding, setFromWtlb, setFromMatthewCh, // search200 UX B1: a hit is a look, not a read
    handleSurprise, goSettings, goHome,
  });

  /* ── Matthew ── */

  /* The phone's Back. It needs every go* helper, so it comes after the last, goStudiesHome. */
  useAndroidBack({
    screen, bookId, genreId, fromSearch, fromStudies, fromMatthewCh, studyId, fromWtlb, fromSurprise,
    journalEntryId, tapThroughBack, backActive, leaveNewTab: tabActions.leaveNewTab,
    setScreen, setChapterNum, setStudyChapterId,
    setFromSearch, setFromStudies, setFromWtlb, setFromMatthewCh, setFromSurprise,
    setSurpriseAnchor, fromSearchIndex, setFromSearchIndex, // Track D: a chapter picked from a hit's index backs to it
    cancelDwell, goNavOrigin, goHome, goSearchOrigin, goScripturesHome,
    goStudiesHome, goVolumesHome, goJournalViewer, goGardenBack,
    getStudyById,
  });

  /* Fills the history as the page changes; here because it needs getStudyById and getStudyChapter. */
  useNavHistoryTracking({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    addToHistory, _findLetter, getStudyById, getStudyChapter, inList: onTour || !!under, aside: searchLook || aside,
  });

  /* ── Ephesians / Hebrews ── */

  const tabsCtxValue = React.useMemo(() => ({
    enabled: !!settings.tabsEnabled,
    count: tabs.length,
    activeIdx: activeTabIdx,
    onOpen: () => setTabsOpen(true),
  }), [settings.tabsEnabled, tabs.length, activeTabIdx]);

  // ── The screens: a table made once a render by ui/screen-routes.jsx, every name handed over by itself. ──
  /** @type {import('./ui/screen-routes.jsx').ScreenRouteDeps} */ const _routeDeps = { // [14] typed assignment (not a cast) so a missing/renamed/extra prop is a tsc error
    screen, setScreen, tabId: activeTab.id,
    bookId, setBookId, chapterNum, setChapterNum,
    letterId, setLetterId,
    studyId, setStudyId, studyChapterId, setStudyChapterId,
    setFromStudies,
    fromSearch, setFromSearch, // Wave 0 (P1-13): index onBack props consume it
    setFromSurprise, // v01-04/05: a pick from an index or a hub starts a new trail
    mode, setMode, showStudy, setShowStudy,
    genreId, setGenreId, surpriseAnchor, setSurpriseAnchor,
    audioColKey, setAudioColKey,
    theme, setTheme,
    settings, toggleSetting, updateSetting,
    titleFocusHidden, setTitleFocusHidden,
    headingsFocusHidden, setHeadingsFocusHidden,
    setActiveReadKey,
    lastReadChapters, setLastReadChapters,
    lastReadLetterMap, setLastReadForVol,
    readItems, readHistory,
    markRead, unmarkRead, isRead, getReadKey, clearReadForBook, clearAllProgress, clearHistory,
    activeLetter, activeVolKey,
    book, chapter,
    goHome, goNavOrigin, navOrigin, goSearch, goHistory, goSettings, goAbout,
    goVolumesHome, goScripturesHome, goBibleIdx, goMatthewIdx,
    goStudiesHome, goGardenBack, openGardenFromHome,
    goNotesIndex, goLinksIndex, goBookmarksIndex, goJournalHub, goHighlightsIndex,
    goProgress,
    goReadingPlans: goPlans,
    goJournalViewer, goJournalEditor,
    goSearchOrigin, searchOrigin, goColIdx,
    handleSelect, handleSurprise, handleScriptureSelect, handleVolumeSelect,
    handleSearchSelect, handleSearchCommand,
    selectMatthewCh, selectBibleCh, selectStudy, selectStudyChapter,
    getStudyById, getStudyChapter, studyReadKey,
    studiesLoading, studiesError, retryStudies: loadStudies,
    searchQuery, setSearchQuery, searchScope, setSearchScope, searchContext,
    journalEntryId, createAndEditJournal, beginJournalWith,
    openInAppLetter, openLinkSidebar, navigateToLink, pushFromLetter,
    backHint, backAt, tapThroughBack, goToLetterFromMatthew,
    setNavOrigin, setNoteSheetTarget, setNotebookPickerTarget,
    prophecyCardStatesRef, saveProphecyCardStates,
    fromMatthewChRef, setFromMatthewCh,
    setFromWtlb, fromWtlb, fromSurprise, backActive, fromLetterRef, searchLanding, fromSearchIndex, setFromSearchIndex, // search200 UX B1 + Track D: the reader's back to results
    gardenPage, setGardenPage,
  }; const ROUTES = buildScreenRoutes(_routeDeps);

  return (
    <TabsContext.Provider value={tabsCtxValue}>
    {/* The resume dot and the auto-scroll pill: settings only; each page's own part comes from ScreenLayout. */}
    <ReadingChromeProvider screen={screen} history={readHistory} lastRead={lastReadPlace} onContinue={(e) => openHistoryEntry(_routeDeps, e)} settings={settings} updateSetting={updateSetting} nav={{ theme, onThemeChange: setTheme, onSettings: goSettings, onHistory: goHistory, onPlans: goPlans }}>
      {null}

      {/* The app's own notices: see AppShellOverlays.jsx. */}
      <AppShellOverlays
        setScreen={setScreen} goSettings={goSettings}
        screen={screen}
      />

      {/* The active screen, in an error boundary of its own: a screen that crashes (on a damaged restore, say) leaves the bars, and another
screen or Settings can be opened. By `key={screen}` the error goes with the screen. */}
      {/* A saved tab may name a screen that is no more: Home, not an empty page for good. */}
      <RouteFocusScope screen={screen} tab={activeTab.id} unit={routeUnit({ screen, isLetterScreen: !!activeVolKey, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, inPage })}>{reads
        ? <ErrorBoundary key="reader"><ReaderPager tab={activeTab} epoch={epoch} deps={_routeDeps} routes={ROUTES} build={buildScreenRoutes} /></ErrorBoundary>
        : <ErrorBoundary key={activeTab.id + ':' + screen}><RouteSlot route={ROUTES[screen] || ROUTES.home} /></ErrorBoundary>}</RouteFocusScope>
      {/* The mini player, after the screen: Tab and a screen reader come to it last. */}
      <ErrorBoundary fallback={null} resetKey={screen}><AudioPlayerBar hidden={screen === 'audio-library'} /></ErrorBoundary>
      {/* Read, Listen, Library (utils/app-sections.js says where): a tab opens at its root, and the trail ends. */}
      <ErrorBoundary fallback={null} resetKey={screen}><TabBar screen={screen} onOpen={(_t, root) => { goHome(); setScreen(root); }} /></ErrorBoundary>
      {/* The pages of tabs without a picture, drawn out of sight; and the switcher over everything. */}
      {settings.tabsEnabled ? <ErrorBoundary fallback={null} resetKey={screen}><TabStage tabs={tabs} activeTabIdx={activeTabIdx} look={lookOf(settings)} deps={_routeDeps} buildRoutes={buildScreenRoutes} /></ErrorBoundary> : null}
      {settings.tabsEnabled ? <ErrorBoundary fallback={null} resetKey={screen} onCatch={() => setTabsOpen(false)}><TabSwitcher tabs={tabs} activeTabIdx={activeTabIdx} look={lookOf(settings)} actions={tabActions} /></ErrorBoundary> : null}
      <AnnotationDomSync
        screen={screen}
        letterId={letterId} studiesLoading={studiesLoading}
        placeKey={[screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId].join('|')}
        noteSheetTarget={noteSheetTarget}
        setNoteSheetTarget={setNoteSheetTarget}
      />


      {/* The sheets, always mounted; each shows by its own state (AppShellSheets.jsx). */}
      <AppShellSheets
        openLinkPicker={openLinkPicker} openNoteSheet={openNoteSheet} closeNoteSheet={closeNoteSheet}
        annChip={annChip} setAnnChip={setAnnChip}
        linkSidebarKey={linkSidebarKey} closeLinkSidebar={closeLinkSidebar} navigateToLink={navigateToLink}
        linkPickerSource={linkPickerSource} closeLinkPicker={closeLinkPicker}
        linkPickerMode={linkPickerMode} linkPickerOnPickRef={linkPickerOnPickRef}
        linkRefineRequest={linkRefineRequest} setLinkRefineRequest={setLinkRefineRequest}
        lastLinkCreated={lastLinkCreated} setLastLinkCreated={setLastLinkCreated}
        noteSheetTarget={noteSheetTarget} setNoteSheetTarget={setNoteSheetTarget}
        notebookPickerTarget={notebookPickerTarget} setNotebookPickerTarget={setNotebookPickerTarget}
        multiNotePayload={multiNotePayload} setMultiNotePayload={setMultiNotePayload}
        bookmarkPopoverPayload={bookmarkPopoverPayload} setBookmarkPopoverPayload={setBookmarkPopoverPayload}
        bookmarkCreatePending={bookmarkCreatePending} setBookmarkCreatePending={setBookmarkCreatePending}
      />
    </ReadingChromeProvider>
    </TabsContext.Provider>
  );

}

export { App };
