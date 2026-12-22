/* ═══════════════════════════════════════════════════════════════════════
   App — the composition root (Q2.7-1 → Q2.7-2)
   ═══════════════════════════════════════════════════════════════════════
   This file is the root React component. It composes every screen,
   every sheet, every hook, every store into one orchestrator.

   Extracted from index.html in Q2.7-1 as a verbatim move; JSX
   conversion landed in Q2.7-2.

   Bundles into dist/bundle-d.js via ../ui/_entry-d.js. The bundle's
   esbuild IIFE wrapper ships as a classic <script>, not a module, so
   free-variable references (useState/useEffect/etc. from inline #1,
   BIBLE_BOOK_LIST + TabsContext + studyShortTitle from inline #3)
   resolve through the classic-script global lexical environment —
   exactly as they do for the ~80 other modules in bundle-d that read
   them today. No window.* shims required.

   The destructure below mirrors index.html inline #1 — kept here for
   clarity so this file reads as self-contained.
   ═══════════════════════════════════════════════════════════════════════ */
import { buildScreenRoutes } from './ui/screen-routes.jsx';
import { RouteSlot } from './components/RouteSlot.jsx';
import { RouteFocusScope, routeUnit } from './hooks/use-route-focus.js';
import { TabSnapDrawer } from './ui/components/TabSnapDrawer.jsx';
import { resolveActiveContent } from './utils/active-content.js';
import { usePageTurns } from './hooks/use-page-turns.js';

const { useState, useEffect } = React;

function App() {
  // screens: "home" | "scriptures-home" | "volumes-home" | "matthew-idx" | "matthew-ch" | "bible-idx" | "bible-ch" | "vot-index" | "vot-letter" | "search"
  /* sharedViewProps / _navToChapter / _idxNav → declared as const right
     before return() (P8a). Previously assigned inline-via-`void(... = ...)`
     mid-JSX; that pattern leaked render-time-only state into outer scope
     and prevented ROUTES (the Phase 2 screen-router pilot) from
     referencing them. Now they're plain consts at the top of the
     render-prep block where ROUTES can use them. */

  /* ═══════════════════════════════════════════════════════════════════
     HOOK CALL-ORDER DAG (P6 decomposition) — 13 hooks, in call order.
     THIS COMMENT IS THE SINGLE SOURCE OF TRUTH for hook call order. If it
     ever disagrees with CLAUDE.md or any other doc, TRUST THIS COMMENT and
     fix the doc — never "correct" this block to match a stale doc.
     The number is call ORDER; the "←" list is the dependency. A hook need
     only follow the hooks named in its "←" list — two hooks with no "←"
     relationship are order-independent (e.g. 3 and 4 both depend only on
     useTabs, so they may be swapped). A few hooks ALSO carry an App-local
     constraint not expressible as a hook dep — flagged inline below.
        1. useSavedState          (no hook deps — reads vot-state once)
        2. useTabs                ← saved
        3. useSheetOrchestration  ← nav state via tabField (2)
        4. useFromLetterStack     ← tabField (2)
        5. useSettings            ← saved
        6. useFullscreenGesture   ← settings (5); paused on GardenView
        7. useHistory             ← settings.historyEnabled (5)
        8. useThumbnails          ← tabs/activeTab (2), settings (5)
        9. useScrollMemory        ← activeTab + updateActiveTab (2)
       10. useReadingDwell        ← settings.dwellMs (5), saved.activeReadKey
       11. useTabActions          ← tabState (2), cancelDwell (10), setTabThumbnails (8)
       12. usePersistedState      ← tabs (2), activeReadKey (10), settings (5)
       13. useNavigateToLink      ← closeLinkSidebar (3), pushFromLetter (4)
                                    + App-local: must follow setJournalEntryId.
       14. useAndroidBack         ← cancelDwell (10), fromLetterRef (4), + every
                                    go* nav helper + App-local: HARD-LAST —
                                    must follow goStudiesHome, defined deep
                                    in App().
     The other 2 of the 15 P6 hooks are not in this sequence: useMarkAsRead
     is called by the 4 reading views; useRefMirror is called inline ~15×.
     ═══════════════════════════════════════════════════════════════════ */
  const saved = useSavedState();

  /* ═══════════════════════════════════════════════════════════════
     TAB-BACKED READING STATE — the per-tab state machine + tabField
     accessor + CRITICAL INVARIANT 1 (cached stable per-key setters) +
     the stability probe → src/hooks/use-tabs.js (P6k Commit A). The
     tab open/close/switch OPERATIONS → src/hooks/use-tab-actions.js
     (P6k Commit B), called further down once its cross-hook deps
     (cancelDwell, setTabThumbnails) exist. `tabState` is the whole
     useTabs return — useTabActions consumes setTabs/setActiveTabIdx
     from it, so App() does not destructure those loose.
  ═══════════════════════════════════════════════════════════════ */
  const tabState = useTabs({ saved });
  const { tabField, activeTab, tabs, activeTabIdx, updateActiveTab } = tabState;
  const { inList } = usePageTurns({ activeTab, updateActiveTab }); // what Next means here (utils/reading-list.js)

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
  // Increments each time an alt translation finishes loading — forces a
  // re-render so translateVerse() starts returning the loaded text.
  // Value (_translationTick) is unread; only the setter side effect matters.
  const [_translationTick, setTranslationTick] = useState(0);
  // Increments when bible-studies.js finishes loading — forces a re-render so
  // STUDIES = _studies() picks up the new data. studiesLoading tracks the
  // in-flight state so StudiesHome can show a brief loading indicator.
  // Value (_studiesTick) is unread; only the setter side effect matters.
  const [_studiesTick, setStudiesTick] = useState(0);
  const [studiesLoading, setStudiesLoading] = useState(false);
  // ERR1: true when bible-studies.js failed to load — StudiesHome then shows a
  // "Try again" affordance instead of a permanent "coming soon" dead-end.
  const [studiesError, setStudiesError] = useState(false);

  /* ═══════════════════════════════════════════════════════════════
     SHEET / OVERLAY STATE — tracks which sheets/sidebars are open.
     (W7.3 removed the hlTick counter; the imperative DOM annotation
     layer now re-applies off store subscriptions in useDomAnnotationSync.)
  ═══════════════════════════════════════════════════════════════ */
  /* useSheetOrchestration — modal/sheet/overlay open-state + the
     window.__open* bridges + auto-dismiss-on-navigation.
     Extracted to src/hooks/use-sheet-orchestration.js (P6h). */
  const {
    annChip, setAnnChip,
    linkSidebarKey, openLinkSidebar, closeLinkSidebar,
    linkPickerSource, openLinkPicker, closeLinkPicker,
    linkRefineRequest, setLinkRefineRequest,
    lastLinkCreated, setLastLinkCreated,
    linkPickerMode, linkPickerOnPickRef,
    noteSheetTarget, setNoteSheetTarget, openNoteSheet, closeNoteSheet,
    notebookPickerTarget, setNotebookPickerTarget,
    multiNotePayload, setMultiNotePayload,
    bookmarkPopoverPayload, setBookmarkPopoverPayload,
    bookmarkCreatePending, setBookmarkCreatePending,
    inboundJournalPayload, setInboundJournalPayload,
  } = useSheetOrchestration({
    screen, letterId, bookId, chapterNum, studyId, studyChapterId,
  });

  /* navigateToLink — the cross-app deep-linking router (the _navToLinkRef
     three-part deferred-body pattern) → src/hooks/use-navigate-to-link.js
     (P6j). The hook is called further down, after journalEntryId —
     setJournalEntryId is one of its params. navigateToLink has no consumer
     before that call site. */

  /* bridge effects (__openLinkSidebar, __showAnnChip, __showMultiNote,
     __openBookmarkPopover) → src/hooks/use-sheet-orchestration.js (P6h) */
  // Soft-keyboard height → --keyboard-height CSS var (visualViewport), so
  // input-owning overlays lift above the IME. Mount-only → extracted to
  // src/hooks/use-keyboard-inset.js (P11).
  useKeyboardInset();
  // Keep the tab/window title in sync with the active screen (W4.6).
  useDocumentTitle({ activeTab });
  // Remember the active tab's resolved card label so the Tabs overview never
  // reverts a viewed tab to a generic "Reading"/"Entry" when its lazy corpus
  // isn't loaded this session.
  useTabTitleMemo({ activeTab, updateActiveTab });
  // Desktop keyboard shortcuts (web only): / + Ctrl+F search, arrows = chapter nav (W4.2).
  useDesktopKeyboard();
  /* __bookmarkCreate, inboundJournalPayload, __openJournalInbound,
     __bookmarkEdit, auto-dismiss effect → src/hooks/use-sheet-orchestration.js (P6h) */
  /* DOM annotation re-apply layer → mounted as <AnnotationDomSync/> in the
     render tree below (NOT a hook call here) so a store mutation re-renders
     only that null leaf, not all of App() (U5). It reads noteSheetTarget +
     setNoteSheetTarget from useSheetOrchestration, passed down as props. */

  /* TAB MANAGEMENT — openNewTab / switchToTab / closeTab / closeOtherTabs
     / closeTabsToTheRight / closeAllTabs / deduplicateTabs + the 4 tab-UI
     state slots (tabActionIdx, disableTabsPromptOpen, lastTabCloseStrikes)
     → src/hooks/use-tab-actions.js (P6k Commit B).
     The useTabActions() call is further down, after useReadingDwell —
     it needs cancelDwell + setTabThumbnails. tabsOverviewOpen stays here
     (useThumbnails consumes it as a param, before useTabActions runs). */
  // Tabs Overview is an app-level overlay, not a per-tab screen.
  // That way, switching tabs unmounts the overview cleanly and the
  // individual tabs never carry a stale "tabs" screen.
  const [tabsOverviewOpen, setTabsOverviewOpen] = useState(false);
  // (Effect closing overview when tabs are disabled lives further down —
  // it needs `settings`, which is declared after this block.)
  const [lastReadChapters, setLastReadChapters] = useState(saved.lastReadChapters || {});
  const [lastReadLetterMap, setLastReadLetterMap] = useState(() => {
    const map = { ...(saved.lastReadLetterMap || {}) };
    if (saved.lastReadLetter && !map.two) map.two = saved.lastReadLetter;
    if (saved.lastReadLetterV1 && !map.one) map.one = saved.lastReadLetterV1;
    return map;
  });
  // Single global "you are here" dot — tracks the ONE most recently read book/volume
  /* prophecyCardStatesRef + saveProphecyCardStates + setLastReadForVol +
     selectMatthewCh/BibleCh + goToLastRead → src/hooks/use-reading-position-nav.js
     (P7h, called below — needs setActiveReadKey from useReadingDwell). */
  /* goToLetterFromMatthew + openInAppLetter → src/hooks/use-tap-through.js (P7f).
     The useTapThrough() call is below useFromLetterStack (which returns
     pushFromLetter, a useTapThrough PARAM). */

  /* useFromLetterStack — the multi-level tap-through back-stack:
     fromLetterStack (tabField) + pushFromLetter + tapThroughBack + the
     destSnapshot prune effect + the backHint computation + the
     fromLetterRef mirror. Extracted to src/hooks/use-from-letter-stack.js
     (P6i). setFromLetterStack is returned because __goHome and
     handleAndroidBack (both still in App()) mutate the stack directly.
     journalEntryId is declared HERE (not at useScrollMemory below, which
     also reads it) because it is the 7th tracked back-stack field. A tab
     field like the other six (W40: an app-wide useState showed tab B's entry
     in tab A's journal viewer). */
  const [journalEntryId, setJournalEntryId] = tabField('journalEntryId');
  const {
    setFromLetterStack, pushFromLetter,
    tapThroughBack, fromLetterRef, backHint, backActive, backAt, retargetTop,
  } = useFromLetterStack({
    tabField,
    screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
    setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId, setJournalEntryId,
  });

  /* useTapThrough() call → moved below, after useReadingDwell (which
     returns setActiveReadKey, a useTapThrough PARAM). The fromMatthewCh
     tabField is also moved with it for cleanliness. */
  /* readItems / setReadItems / VERSION_ID / getReadKey / isRead / markRead /
     unmarkRead / clearAllProgress / clearReadForBook → useReadProgress
     (P7g, called below — needs settings.markAsRead as a PARAM, so the
     call site is just after useSettings). */
  const [gardenPage, setGardenPage] = tabField('gardenPage');
  const [gardenWarningOpen, setGardenWarningOpen] = useState(false);
  /* useSettings — settings object + mutators + body-class/AndroidBridge
     effect. Extracted to src/hooks/use-settings.js (P6g). */
  const { settings, toggleSetting, updateSetting } = useSettings({
    savedSettings: saved.settings,
    theme,
  });
  // Fullscreen is a user-gesture-only browser API. GardenView owns its own
  // always-on immersive view, so this shortcut never competes with it.
  useFullscreenGesture({
    enabled: settings.doubleTapFullscreen !== false, paused: screen === 'garden-view', screen,
    hintCount: settings.fullscreenHintCount,
    onHintShown: (count) => updateSetting('fullscreenHintCount', count),
  });

  /* Mark-as-read state + helpers → src/hooks/useMarkAsRead.js (P7g
     `useReadProgress` export). Owns readItems + VERSION_ID +
     getReadKey/isRead/markRead/unmarkRead/clearAllProgress/
     clearReadForBook. Called here so settings.markAsRead is in scope
     for the gate. */
  const {
    readItems, isRead, markRead, unmarkRead, getReadKey,
    clearAllProgress, clearReadForBook,
  } = useReadProgress({
    savedReadItems: saved.readItems,
    markAsReadEnabled: settings.markAsRead,
  });

  // Close tabs overview when tabs get disabled (relies on `settings`)
  useEffect(() => {
    if (!settings.tabsEnabled && tabsOverviewOpen) setTabsOverviewOpen(false);
  }, [settings.tabsEnabled, tabsOverviewOpen]);

  // Lazy-load the active translation and sweep the editions left behind
  // (hooks/use-translation-loader.js — the effect and its reasons live there).
  useTranslationLoader(settings.translation, setTranslationTick);

  // One-time reclaim of two RETIRED index caches at boot: the Classic engine's
  // vot-search-cache (tens of MB on installs that used Classic search) and, since
  // 2026-10-11, MiniSearch's own vot-minisearch-cache, whose ~21 MB value now lives
  // in the Cache API instead (search/cache.js). Only when there: deleting a missing
  // database still opens the origin's store and churns its metadata on every boot.
  useEffect(() => {
    const retired = ['vot-search-cache', 'vot-minisearch-cache'];
    try { indexedDB.databases().then((dbs) => { for (const d of dbs) if (retired.includes(d.name)) indexedDB.deleteDatabase(d.name); }, () => {}); } catch (_e) { /* best-effort reclaim */ }
  }, []);

  // ERR1: shared by the boot effect AND the StudiesHome "Try again" button.
  // loadBibleStudies resolves false on failure (and nulls its cached promise so a
  // retry re-attempts), letting us surface a retry instead of stranding the user
  // on a permanent "Letter Studies coming soon." dead-end.
  const loadStudies = React.useCallback(() => {
    setStudiesLoading(true);
    setStudiesError(false);
    loadBibleStudies().then((ok) => {
      setStudiesLoading(false);
      setStudiesTick((v) => v + 1);
      if (!ok) setStudiesError(true);
    });
  }, []);
  // Lazy-load bible-studies.js the first time the user opens any Studies screen.
  // Covers: Studies home, a study index, or a direct tap-through to a study chapter.
  useEffect(() => {
    const needsStudies = screen === 'studies-home' || screen === 'bible-study-index' || screen === 'bible-study-chapter';
    if (!needsStudies) return;
    if (typeof BIBLE_STUDIES !== 'undefined') return; // already loaded
    loadStudies();
  }, [screen, loadStudies]);
  // Per-tab focus-mode overrides. Each tab has independent state.
  const [titleFocusHidden, setTitleFocusHidden] = tabField('titleFocusHidden');
  const [headingsFocusHidden, setHeadingsFocusHidden] = tabField('headingsFocusHidden');
  // Tab-local search/nav breadcrumbs (each tab has its own search context).
  // searchQuery / searchOrigin / searchScope / searchContext tabFields →
  // owned by useSearch (P7c, called below).
  const [fromSearch, setFromSearch] = tabField('fromSearch');
  const [fromWtlb, setFromWtlb] = tabField('fromWtlb');
  const [fromSurprise, setFromSurprise] = tabField('fromSurprise');
  const [navOrigin, setNavOrigin] = tabField('navOrigin');


  // App-global: read history shared across all tabs.
  // State + mutators extracted to useHistory(); auto-track effect stays
  // below (depends on tab-local nav state).
  const { readHistory, addToHistory, clearHistory } = useHistory(settings.historyEnabled);
  /* useThumbnails — tab card thumbnail capture + IDB persistence + GC.
     Extracted to src/hooks/use-thumbnails.js (P6d). */
  const { tabThumbnails, setTabThumbnails, captureActiveTabThumbnail, storeTabSnap } = useThumbnails({
    tabs, activeTabIdx, activeTab,
    tabsEnabled: settings.tabsEnabled,
    tabsOverviewOpen, theme,
  });
  const navOriginRef = useRefMirror(navOrigin);

  /* useScrollMemory — per-tab/per-screen scroll position capture +
     restore (P6e). The journal viewer/editor scroll keys are PER-ENTRY —
     one shared key made every entry restore the previous entry's offset —
     so journalEntryId (declared up at useFromLetterStack) is threaded in; genreId keys the genre page (v119). */
  const { flushScrollToActiveTab } = useScrollMemory({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    journalEntryId, genreId,
    activeTab, activeTabIdx,
    updateActiveTab,
    surpriseAnchor,
    tabsOverviewOpen,
    setTabs: tabState.setTabs, tabs, listId: inList ? activeTab.listId : null,
  });

  /* useReadingDwell — the resume cursor (commits IMMEDIATELY at arm,
     2026-07-19) + the dwellMs timer that gates only the reading-streak
     day record. src/hooks/use-reading-dwell.js (P6f). */
  const { activeReadKey, setActiveReadKey, cancelDwell } = useReadingDwell({
    dwellMs: settings.dwellMs,
    initialActiveReadKey: saved.activeReadKey || null,
  });

  /* Bible Studies domain — STUDIES + UNIFIED_CHAIN + lookups + study
     nav. Called HERE (right after useReadingDwell, so setActiveReadKey
     is in scope) so its returned getStudyById / selectStudy /
     selectStudyChapter are available as PARAMS for useReadingPositionNav
     (just below — goToLastRead uses them for the 'bible-study-' branch).
     Moved here from "right after useNav" in P7h to clear the TDZ for
     useReadingPositionNav. */
  const {
    getStudyById, getStudyChapter, studyReadKey,
    selectStudy, selectStudyChapter,
    UNIFIED_CHAIN, prevChainEntry, nextChainEntry,
    goToChainEntryFirst, goToChainEntryLast,
  } = useBibleStudies({
    setScreen, setBookId, setChapterNum,
    setStudyId, setStudyChapterId,
    setActiveReadKey, setLastReadChapters, setFromStudies,
  });

  /* Reading-cursor coordination (P7h). Owns setLastReadForVol +
     selectMatthewCh/BibleCh + goToLastRead + prophecyCardStatesRef +
     saveProphecyCardStates. Called HERE (between useBibleStudies and
     useTapThrough) because:
       - needs setActiveReadKey from useReadingDwell + getStudyById /
         selectStudy / selectStudyChapter from useBibleStudies (above)
       - returns setLastReadForVol which useTapThrough (just below)
         consumes as a PARAM. */
  const {
    prophecyCardStatesRef, saveProphecyCardStates,
    setLastReadForVol,
    selectMatthewCh, selectBibleCh, selectScriptureBook: handleScriptureSelect,
    goToLastRead, lastReadPlace, searchLanding, setSearchLanding,
  } = useReadingPositionNav({
    bookId, screen, chapterNum, letterId, studyId, studyChapterId,
    activeReadKey, lastReadLetterMap, lastReadChapters,
    setLetterId, setBookId, setChapterNum, setScreen, setGenreId,
    setActiveReadKey,
    setLastReadLetterMap, setLastReadChapters,
    getStudyById, selectStudy, selectStudyChapter, tabField, fromSearch, inList,
  });

  /* Tap-through openers (P7f). goToLetterFromMatthew + openInAppLetter
     both push onto fromLetterStack (from useFromLetterStack above) AND
     consume setActiveReadKey (from useReadingDwell) + setLastReadForVol
     (from useReadingPositionNav just above). The fromMatthewCh tabField
     is hoisted with it so setFromMatthewCh is in scope. */
  const [fromMatthewCh, setFromMatthewCh] = tabField('fromMatthewCh');
  const { goToLetterFromMatthew, openInAppLetter } = useTapThrough({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    pushFromLetter,
    setScreen, setLetterId, setStudyId, setStudyChapterId,
    setFromMatthewCh, setActiveReadKey, setLastReadForVol, fromMatthewCh,
  });

  /* useTabActions — tab open/close/switch operations (P6k Commit B).
     Called here, after useReadingDwell + useThumbnails, so cancelDwell
     and setTabThumbnails are in scope as plain params. See
     src/hooks/use-tab-actions.js. */
  const {
    openNewTab, switchToTab, closeTab, closeOtherTabs,
    closeTabsToTheRight, closeAllTabs, deduplicateTabs, reorderTabs, renameTab, togglePinTab,
    tabActionIdx, setTabActionIdx,
    disableTabsPromptOpen, setDisableTabsPromptOpen,
    lastTabCloseStrikes, MAX_TABS,
  } = useTabActions({ tabState, cancelDwell, setTabThumbnails });

  /* vot-state persistence sink → src/hooks/use-persisted-state.js (P6k+1).
     8 params: tabs/activeTabIdx (useTabs), activeReadKey (useReadingDwell),
     settings (useSettings) are hook returns; theme/lastReadChapters/
     lastReadLetterMap/readItems are still App-local useState. */
  usePersistedState({
    tabs, activeTabIdx, theme, lastReadChapters, lastReadLetterMap,
    activeReadKey, settings, readItems,
  });

  // Q8/PF6 lazy-load: BOOKS / MATTHEW / the VOT corpora — and the lazy screen
  // bundle (Settings/Search/Garden, PF6) — are undefined until their loaders
  // resolve. useLazyBundles subscribes App() to all four so a loading route
  // swaps to the real screen the moment each arrives. (Folded out of App()
  // into a bundle-b hook to keep this file under its 800-line canary.)
  useLazyBundles();
  // Book, chapter and letter on screen → utils/active-content.js (n227, the 800-line gate).
  const { book, chapter, findLetter: _findLetter, activeLetter, activeVolKey } = resolveActiveContent({ screen, bookId, chapterNum, letterId });

  /* App-shell nav surface (20 helpers) → src/hooks/use-nav.js (P7b).
     goTabs / goNavOrigin / goSearch / goSearchOrigin stay below (P7c).
     journalEntryId state lives up at useScrollMemory (per-entry keys). */
  const {
    goHome, goScripturesHome, goScriptureGenre, goVolumesHome,
    goSettings, goHistory, goAbout, goLibrary, goProgress, goReadingPlans,
    goJournalHub, goJournalViewer, goJournalEditor,
    goNotesIndex, goLinksIndex, goBookmarksIndex, goHighlightsIndex,
    goColIdx, goMatthewIdx, goStudiesHome, goBibleIdx, goToGardenFirst,
  } = useNav({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    setScreen, setBookId, setChapterNum, setGenreId,
    setNavOrigin, setFromSearch, setFromWtlb, setFromLetterStack, setFromSurprise,
    setFromStudies, setFromMatthewCh, setJournalEntryId, setGardenPage,
  });
  // "Show me around" (review-tutorial): the tour's five navigation verbs, kept current every render.
  useTour({ goHome, goLibrary, goJournalHub, goReadingPlans, goSettings, setScreen, setLetterId, setBookId, setChapterNum });
  // The reading pane moves with the audio at each unit boundary (w-audio-continue; live-pane rule in the hook), carrying the tap-through back entry along (retargetTop, sweep v041).
  useAudioFollow({ enabled: settings.audioTurnPage !== false, screen, letterId, bookId, chapterNum, studyId, studyChapterId, setLetterId, setBookId, setChapterNum, setScreen, setStudyId, setStudyChapterId, retargetTop });

  /* W1.5(b) — History API sync. Watches the per-active-tab nav-key tuple
     and pushes an empty-state history entry on every change. Required
     prerequisite for W1.5(d)'s popstate listener (without this layer
     there are zero browser history entries to pop). Web-only — skips on
     Android via window.AndroidBridge guard. See use-history-sync.js for
     the design + the _suppressNextPush carve-out that (c)/(d) use to
     prevent back-induced navigations from re-pushing entries. */
  useHistorySync({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    genreId, gardenPage, journalEntryId,
  });

  /* useBibleStudies() call → moved UP to right after useReadingDwell
     (P7h) so its returns are in scope for useReadingPositionNav. */

  /* useNavigateToLink — the cross-app deep-linking router. Placed here
     because setJournalEntryId (declared above for useNav too) is one of
     its params; its returned navigateToLink has no consumer before this
     point. P6j. */
  const { navigateToLink } = useNavigateToLink({
    closeLinkSidebar, pushFromLetter,
    screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
    setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId,
    setSurpriseAnchor, setJournalEntryId, activeTabIdx, tabCount: tabs.length,
  });
  // A8: a shared link (…/app/?p=<public passage key>) opens that passage once,
  // at boot, over whatever route the app restored.
  useSharedPassageLink(navigateToLink);
  // songs-sort: a shared playlist link (…/app/?songs=<key>) opens Songs on it, once, at boot.
  useSharedSongsLink();

  const { createAndEditJournal } = useJournalMutations({
    setJournalEntryId, setScreen,
  });

  /* Reading-chain boundary navigation (P7i). Cross-volume chain
     (Revelation → V1 → ... → Garden) + within-Bible book prev/next.
     The Revelation → Volume One bridge is the load-bearing intersection
     (Bible side's `next from Rev last` → chain side's `Volume One first`).
     The place + tab fields let a jump that waits for the VOT letters drop
     if the reader moved meanwhile (sweep v013). setActiveReadKey (useReadingDwell),
     setLastReadForVol (useReadingPositionNav), goToGardenFirst (useNav). */
  const {
    boundaryConfig,
    bcvPrevBook, bcvOnPrevBook, bcvPrevBoundaryTitle,
    bcvNextBook, bcvOnNextBook, bcvNextBoundaryTitle,
  } = useReadingChainNav({
    book, chapter, bookId, screen, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
    activeTabIdx, tabCount: tabs.length, setBookId, setChapterNum, setScreen, setLetterId,
    setActiveReadKey, setLastReadForVol, goToGardenFirst,
  });

  // Tabs overview — overlay; back closes it without touching per-tab screen.
  const goTabs = () => {
    if (!settings.tabsEnabled) return;
    flushScrollToActiveTab(); // capture current scroll before overlay mounts
    captureActiveTabThumbnail({ urgent: true }); // the user is about to look at this card — bypass the calm gate
    setTabsOverviewOpen(true);
  };
  const goNavOrigin = () => {
    const o = navOriginRef.current;
    setNavOrigin(o && o.returnOrigin ? o.returnOrigin : null);
    if (o) {setScreen(o.screen);if (o.bookId !== undefined) setBookId(o.bookId);if (o.chapterNum !== undefined) setChapterNum(o.chapterNum);if (o.letterId !== undefined) setLetterId(o.letterId);if (o.studyId !== undefined) setStudyId(o.studyId);if (o.studyChapterId !== undefined) setStudyChapterId(o.studyChapterId);} else
    goHome();
  };

  /* ── Category → sub-section routing (handleScriptureSelect: useReadingPositionNav) ── */
  const handleVolumeSelect = (id) => {
    const col = COL_BY_CARD.get(id);
    if (col && col.indexScreen) { setScreen(col.indexScreen); return; }
    if (id === "garden") {
      if (GardenWarningFlagStore.is()) setScreen("garden-view");
      else setGardenWarningOpen(true);
    }
  };
  /* walk #76: the Garden has a door on Home's Explore row as well as the Volumes page's last row. Its Back (the
     screen's and the phone's) goes where the reader came in: Home through that door (navOrigin.garden), else Volumes. */
  const openGardenFromHome = () => {
    setNavOrigin({ screen: "home", garden: true, returnOrigin: navOriginRef.current || null });
    handleVolumeSelect("garden");
  };
  const goGardenBack = () => {
    const o = navOriginRef.current;
    if (o && o.garden) goNavOrigin();else goVolumesHome();
  };

  /* handleSearchSelect (80-line result dispatcher) + handleSearchCommand
     → src/hooks/use-search.js (P7c). Both are returned by useSearch
     (called below, after handleSurprise — the search hook takes
     handleSurprise as a param for its 'random' command, same TDZ
     pattern as P7a's useNavHistoryTracking). */

  /* useNavHistoryTracking(...) call → moved below, alongside useAndroidBack —
     getStudyById / getStudyChapter are `const` arrow helpers defined in the
     Bible Studies block (~90 lines down) and would be in TDZ here. Mirrors
     the same "call must follow its const-helper deps" arrangement that
     P6l uses for useAndroidBack. Extracted to src/hooks/use-nav-history-
     tracking.js (P7a — first App() decomposition extraction). */

  const fromMatthewChRef = useRefMirror(fromMatthewCh);  // also used in the render (~line 3001)

  /* One-time journal media orphan sweep -> src/hooks/use-journal-media-sweep.js
     (2026-08-02 -- the one App() effect with zero closure deps). */
  useJournalMediaSweep();

  /* Boot warning if the previous session died mid-restore -> src/hooks/use-restore-guard.js (2026-08-03);
     a note whose save failed comes back -> src/hooks/use-unsaved-notes-restore.js (lw-data-24.12). */
  useRestoreGuard(); useUnsavedNotesRestore();

  /* Boot-time mark (2026-08-03): one DiagnosticLog 'I' entry per cold boot
     recording how long index.html -> App() first mount took. Rides the
     existing timing channel (lazy-corpus loads already log there), so a
     slow-boot report from the owner comes with real numbers attached. */
  useEffect(() => {
    try {
      if (typeof DiagnosticLog !== 'undefined' && DiagnosticLog && typeof performance !== 'undefined') {
        DiagnosticLog.timing('boot', 'app-first-mount', Math.round(performance.now()));
      }
    } catch (_e) { /* diagnostics must never break boot */ }
  }, []);

  // Expose the home-button handler globally so <HomeBtn /> can call it
  // without prop drilling. It IS goHome (v01-04: the old hand copy missed the
  // Surprise breadcrumb), which clears every return breadcrumb so Home means Home.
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
    setBookId, setChapterNum, setScreen, setLetterId,
    setActiveReadKey, setLastReadForVol, selectStudyChapter,
  });

  /* Search domain — state + helpers + handlers + window.__goSearch bridge.
     Sits BETWEEN handleSurprise (above) and useAndroidBack (below) by
     necessity: handleSurprise is a useSearch param (the 'random' command
     delegates to it for cross-domain handoff), and useAndroidBack consumes
     goSearchOrigin from useSearch's return. The window where this call
     fits is exactly one slot. Once handleSurprise extracts to useSurprise,
     useSearch can move up to alongside useNav. */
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

  /* useAndroidBack — the window.handleAndroidBack routing handler + its 9
     call-time ref mirrors. Extracted to src/hooks/use-android-back.js
     (P6l — the last P6 hook). The widest param surface in the app: it is
     the most-coupled handler, depending on nav state + the App-local
     nav-helper glue + cancelDwell + the fromLetter stack. Called here,
     after every nav helper it threads (goStudiesHome is the last one). */
  useAndroidBack({
    screen, bookId, genreId, fromSearch, fromStudies, fromMatthewCh, studyId, fromWtlb, fromSurprise,
    tabsOverviewOpen, journalEntryId, fromLetterRef, tapThroughBack, backActive,
    setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId, setJournalEntryId,
    setFromLetterStack, setFromSearch, setFromStudies, setFromWtlb, setFromMatthewCh, setFromSurprise,
    setTabsOverviewOpen, setSurpriseAnchor, fromSearchIndex, setFromSearchIndex, // Track D: a chapter picked from a hit's index backs to it
    cancelDwell, goNavOrigin, goHome, goSearchOrigin, goScripturesHome,
    goStudiesHome, goVolumesHome, goJournalViewer, goGardenBack,
    getStudyById,
  });

  /* Auto-record reading history on nav change. Threads in the same
     getStudyById / getStudyChapter consts as useAndroidBack — both calls
     have to live below the Bible Studies block for the same TDZ reason. */
  useNavHistoryTracking({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    addToHistory, _findLetter, getStudyById, getStudyChapter, inList,
  });

  /* ── Ephesians / Hebrews ── */

  const tabsCtxValue = React.useMemo(() => ({
    enabled: !!settings.tabsEnabled,
    count: tabs.length,
    activeIdx: activeTabIdx,
    onOpen: goTabs,
    isOnTabsScreen: tabsOverviewOpen
    // eslint-disable-next-line react-hooks/exhaustive-deps -- goTabs is an App()-local nav helper (line 554) whose body only calls state setters + reads stable values; adding it to deps would force this useMemo to rebuild on every parent render (since goTabs identity changes per render), defeating the memoization. The TabsContext consumers only need a fresh value when the LISTED deps change.
  }), [settings.tabsEnabled, tabs.length, activeTabIdx, tabsOverviewOpen]);

  // ── ROUTES — built by src/ui/screen-routes.jsx ──────────────────────
  // The 53-entry dispatch table that decides which screen renders.
  // Factory function takes every App() closure dep as an explicit prop
  // (no spread). Called once per render — cheap object-literal build.
  // The 5 prop-builder helpers (colIdxProps/colReadNavProps/_idxNav/
  // sharedViewProps/_navToChapter) live INSIDE buildScreenRoutes since
  // they're only used by ROUTES entries; the factory's destructure
  // already captures every primitive they need.
  /** @type {import('./ui/screen-routes.jsx').ScreenRouteDeps} */ const _routeDeps = { // [14] typed assignment (not a cast) so a missing/renamed/extra prop is a tsc error
    screen, setScreen,
    bookId, setBookId, chapterNum, setChapterNum,
    letterId, setLetterId,
    studyId, setStudyId, studyChapterId, setStudyChapterId,
    fromStudies, setFromStudies,
    fromSearch, setFromSearch, // Wave 0 (P1-13): index onBack props consume it
    setFromSurprise, // v01-04/05: a pick from an index or a hub starts a new trail
    mode, setMode, showStudy, setShowStudy,
    genreId, setGenreId, surpriseAnchor, setSurpriseAnchor,
    audioColKey, setAudioColKey,
    theme, setTheme,
    settings, toggleSetting, updateSetting,
    titleFocusHidden, setTitleFocusHidden,
    headingsFocusHidden, setHeadingsFocusHidden,
    activeReadKey, setActiveReadKey,
    lastReadChapters, setLastReadChapters,
    lastReadLetterMap, setLastReadForVol,
    readItems, readHistory,
    markRead, unmarkRead, isRead, getReadKey, clearReadForBook, clearAllProgress, clearHistory,
    activeLetter, activeVolKey,
    book, chapter,
    goHome, goNavOrigin, navOrigin, goSearch, goHistory, goSettings, goAbout,
    goVolumesHome, goScripturesHome, goScriptureGenre, goBibleIdx, goMatthewIdx,
    goStudiesHome, goGardenBack, openGardenFromHome,
    goNotesIndex, goLinksIndex, goBookmarksIndex, goJournalHub, goHighlightsIndex,
    goProgress,
    goReadingPlans,
    goJournalViewer, goJournalEditor,
    goSearchOrigin, searchOrigin, goColIdx,
    handleSelect, handleSurprise, handleScriptureSelect, handleVolumeSelect,
    handleSearchSelect, handleSearchCommand,
    selectMatthewCh, selectBibleCh, selectStudy, selectStudyChapter,
    getStudyById, getStudyChapter, studyReadKey,
    prevChainEntry, nextChainEntry, goToChainEntryFirst, goToChainEntryLast,
    studiesLoading, studiesError, retryStudies: loadStudies, UNIFIED_CHAIN,
    searchQuery, setSearchQuery, searchScope, setSearchScope, searchContext,
    journalEntryId, createAndEditJournal,
    openInAppLetter, openLinkSidebar, navigateToLink, pushFromLetter,
    backHint, backAt, tapThroughBack, goToLetterFromMatthew, retargetTop,
    setNavOrigin, setNoteSheetTarget, setNotebookPickerTarget,
    bcvPrevBook, bcvNextBook, bcvOnPrevBook, bcvOnNextBook,
    bcvPrevBoundaryTitle, bcvNextBoundaryTitle,
    prophecyCardStatesRef, saveProphecyCardStates,
    fromMatthewChRef, setFromMatthewCh,
    setFromWtlb, fromWtlb, fromSurprise, backActive, fromLetterRef, searchLanding, fromSearchIndex, setFromSearchIndex, // search200 UX B1 + Track D: the reader's back to results
    boundaryConfig,
    gardenPage, setGardenPage,
  }; const ROUTES = buildScreenRoutes(_routeDeps);

  return (
    <TabsContext.Provider value={tabsCtxValue}>
    {/* Floating reading chrome App owns but doesn't render: the resume dot
        (top nav, ResumeReadingNavBtn owns its eligibility list) and the
        autoscroll transport (portaled pill). Config only — per-screen wiring
        reaches the pill from ScreenLayout, where it exists. */}
    <ReadingChromeProvider screen={screen} dotEnabled={!!(settings.showReadingDot && activeReadKey)} onGo={goToLastRead} dotPlace={activeReadKey ? lastReadPlace() : null} settings={settings} updateSetting={updateSetting} nav={{ theme, onThemeChange: setTheme, onSettings: goSettings, onHistory: goHistory, onPlans: goReadingPlans }}>
      {null}

      {/* All 4 ephemeral overlays (welcome modal, tabs overview +
          TabActionSheet, disable-tabs prompt, garden warning) \u2014 see
          AppShellOverlays.jsx. Renders in the same DOM order as
          before, so z-index stacking and click-through behavior are
          preserved. */}
      <AppShellOverlays
        settings={settings} updateSetting={updateSetting}
        tabsOverviewOpen={tabsOverviewOpen} setTabsOverviewOpen={setTabsOverviewOpen}
        tabs={tabs} activeTabIdx={activeTabIdx} tabThumbnails={tabThumbnails} MAX_TABS={MAX_TABS}
        switchToTab={switchToTab} closeTab={closeTab} openNewTab={openNewTab}
        closeOtherTabs={closeOtherTabs} closeTabsToTheRight={closeTabsToTheRight}
        closeAllTabs={closeAllTabs} deduplicateTabs={deduplicateTabs} reorderTabs={reorderTabs}
        renameTab={renameTab} togglePinTab={togglePinTab} tabActionIdx={tabActionIdx} setTabActionIdx={setTabActionIdx}
        lastTabCloseStrikesRef={lastTabCloseStrikes}
        disableTabsPromptOpen={disableTabsPromptOpen} setDisableTabsPromptOpen={setDisableTabsPromptOpen}
        gardenWarningOpen={gardenWarningOpen} setGardenWarningOpen={setGardenWarningOpen}
        setScreen={setScreen} goSettings={goSettings}
        screen={screen}
      />

      {/* Per-screen render slot \u2014 dispatch table built right above the
          return; renders the active screen (or null if no route matches).

          W2.8: wrapped in an inner ErrorBoundary so a render crash in
          the active screen (e.g. corrupted IDB data from a future
          import path) doesn't take down the entire app via the outer
          boundary. The outer boundary still catches anything that
          escapes (chrome, sheets, overlays). The `key={screen}` makes
          the boundary remount on navigation \u2014 React's normal
          screen-component-type change already causes a full remount
          of the route subtree, so the keyed boundary adds no extra
          work, but it auto-clears the error state so the user can
          recover by tapping a different screen in the header chrome.

          This is the load-bearing safety net for the W2.6 import
          path: a malformed v2 backup that writes unexpected types
          into a store could crash on the next render. Without the
          inner boundary, the only recovery is reload. With it, the
          user can navigate away to a working screen and either clear
          the bad data via Settings or re-import a good backup. */}
      {/* SCRIP-1: an unknown/legacy persisted screen (IDB schema skew, a removed
          route) isn't caught by _validateTabState's rules; without a fallback it
          renders null — a permanently blank, unrecoverable screen (blank ≠ crash, so
          E4 recovery never fires). Fall back to home (authoritative — the real ROUTES,
          no drift) so the app is always navigable. */}
      <RouteFocusScope screen={screen} tab={String(activeTabIdx)} overlayOpen={tabsOverviewOpen} unit={routeUnit({ screen, isLetterScreen: !!activeVolKey, bookId, chapterNum, letterId, studyId, studyChapterId })}><ErrorBoundary key={screen}><RouteSlot route={ROUTES[screen] || ROUTES.home} /></ErrorBoundary></RouteFocusScope>
      {settings.tabsEnabled && tabsOverviewOpen ? <ErrorBoundary fallback={null}><TabSnapDrawer tabs={tabs} activeTabIdx={activeTabIdx} thumbnails={tabThumbnails} deps={_routeDeps} buildRoutes={buildScreenRoutes} onSnap={storeTabSnap} /></ErrorBoundary> : null}{/* TABS6: cards without a picture get theirs */}
      {/* Audio mini-player (null while idle): after the screen, so Tab and screen readers meet it last (W66). */}
      <ErrorBoundary fallback={null} resetKey={screen}><AudioPlayerBar hidden={screen === 'audio-library'} /></ErrorBoundary>
      {/* Read / Listen / Library (utils/app-sections.js decides where it shows): a tab opens its root, fresh. */}
      <ErrorBoundary fallback={null} resetKey={screen}><TabBar screen={screen} overviewOpen={tabsOverviewOpen} onOpen={(t, root) => { if (t === 'read') goHome(); else { setNavOrigin(null); setScreen(root); } }} /></ErrorBoundary>
      <AnnotationDomSync
        screen={screen}
        letterId={letterId} studiesLoading={studiesLoading}
        placeKey={[screen, bookId, chapterNum, letterId, studyId, studyChapterId].join('|')}
        noteSheetTarget={noteSheetTarget}
        setNoteSheetTarget={setNoteSheetTarget}
      />


      {/* ── 12 annotation / link / journal / bookmark sheets and popovers
              (always mounted; each is internally gated on its own state
              slot). See AppShellSheets.jsx. ── */}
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
        inboundJournalPayload={inboundJournalPayload} setInboundJournalPayload={setInboundJournalPayload}
      />
    </ReadingChromeProvider>
    </TabsContext.Provider>
  );

}

export { App };
