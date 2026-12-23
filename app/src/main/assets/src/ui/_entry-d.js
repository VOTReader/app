/* ═══════════════════════════════════════════════════════════════════════
   Cluster D entry — screens + sheets + components + utils + late stores + App
   ═══════════════════════════════════════════════════════════════════════
   This file is the esbuild entry point for dist/bundle-d.js. It puts
   on `window` the symbols something still reads by bare name (only those:
   a module that wants one imports it), so the rest of the app (the boot script at the bottom of
   index.html — ReactDOM.createRoot + render — plus the lexical-mirror
   script that runs just before it, plus cross-cluster consumers in
   A/B/C) can continue to call them by bare name.

   Cluster D contents (the imports below are the live list; count them
   there rather than here):
   - screens (LetterView, WtlbEntryView, BibleChapterView, …)
   - components (Segments, NoteCard, NavButtons, …)
   - sheets (NoteSheet, SelectionToolbar, LinkPicker, …)
   - utility modules (hl-keys, dates, garden, nav-index, …)
   - screen-routes.jsx, the search engine (search/engine.js,
     recent-searches.js, search-data.js), the page-turning engine (ui/pager/)
     and use-autoscroll
   - thumb-store + translations (late stores/data that load after the
     stores cluster's stores — kept here historically because they're
     called by App code only, never by the modules in B/C)
   - App — the composition root (Q2.7-1). The function the boot script
     mounts via ReactDOM.createRoot. Lives at src/app.jsx, alongside
     ui/, hooks/, stores/, data/, etc.

   Like Clusters B and C, this bundle is emitted as an esbuild IIFE — it
   ships as a classic <script src="dist/bundle-d.js"> tag, NOT a
   <script type="module">. The IIFE's free-variable references to symbols
   from earlier clusters (COLLECTIONS, _allBooks, AnnotationStore, etc.)
   resolve at call time from window — populated by the Object.assign'd
   exports of bundles A/B/C, which load earlier in the document.

   NO TRUE EVAL-TIME INTRA-D DEPENDENCIES exist. Every cross-D reference
   in this cluster happens inside function bodies (React component
   renderers, event handlers, utility helpers) — never at module top
   level. So this entry file uses explicit named imports (plus one
   side-effect import, search-data.js, for its window.VotSearchData) — no
   workaround imports were needed for cycles or eager-init ordering.

   Module-private state that USED to live in inline scripts in index.html
   (THUMB_DB, _thumbDbPromise, _translationPromises, _translationLoaded,
   _bibleStudiesPromise, GARDEN_TIERS, GARDEN_DEFAULT_TIER, GARDEN_TOTAL,
   gardenImageCache, EXPAND_THRESHOLD, MIN_HIDDEN_WORDS, GARDEN_PRELOAD_AHEAD,
   GARDEN_CRAWL_DELAY) was moved into its owning module as part of this
   conversion — esbuild ES modules are strict-mode, so assignments like
   `_thumbDbPromise = new Promise(…)` need an explicit module-scope
   binding, not a free-variable. The old index.html declarations are gone
   (none of those names appears in index.html as of 2026-11-26).
   ═══════════════════════════════════════════════════════════════════════ */

// ── Utilities ───────────────────────────────────────────────────────────
import { bibleHlKey, letterHlKey, wtlbHlKey, studyHlKey } from '../utils/hl-keys.js';
import { relativeDate, timeAgo } from '../utils/dates.js';
// Shared with the Personal Study screens, which resolve them as free globals at
// call time (a habit from when they were lazy bundle-g, until lz1):
// reduced-motion's scroll law (every
// reading-path screen imports it here) and the reading-minute chip
// (HistoryEntryCard / VolumeLetterIndex / ChapterIndex render it here).
import { scrollBehavior } from '../utils/reduced-motion.js';
import { onIdle } from '../utils/on-idle.js';
import { normalizeExcerptDisplay } from '../utils/excerpt-display.js';
import {
  GARDEN_TOTAL, GARDEN_TIERS, GARDEN_DEFAULT_TIER, gardenImageCache, gardenCrawled, getGardenTier, gardenUrl,
  gardenCacheKey, gardenPreload, gardenIsCached, gardenTierLimits, gardenClearCache,
} from '../utils/garden.js';
import { describeTab, tabContentKey, tabHasProgressBar, tabLabel, scrollKeyForTab } from '../utils/tabs.js';
import { lastPlace, withPlacesOf } from '../utils/tab-places.js';
import { createPressDrag } from '../utils/press-drag.js';
import {
  buildNavIndex, searchNavIndex, navItemPreview, navItemToEndpoint, buildSourceEndpoint,
  contentDocToNavItem, buildNavTree,
} from '../utils/nav-index.js';
import { _bookTitle, _verseRangeLabel, noteSourceLabel, noteSourceNav, noteSourceSegments } from '../utils/note-source.js';
import {
  READ_VERSION_ID, buildProgressGroups, countReadFor, tallyGroup, groupWordStats, bookItemsFor, mostAnnotatedSources,
} from '../utils/progress-stats.js';
import { bookCategory } from '../utils/book-category.js';
import { firstVerseOfRef, parseRefRanges, parseRefRange, splitIntoVerses } from '../utils/scripture-parse.js';
import { normalizeForHighlight, splitWithHighlight, highlightExcerptInDom } from '../utils/highlight.jsx';
import { renderTextWithScripRefs } from '../utils/render-text.jsx';
import { segmentRenderText, segmentsDomText } from '../utils/segment-dom-text.js';
import { formatBDomText, formatBOffsetMap } from '../utils/format-b-dom-text.js';
import { srchGroupKey, srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX } from '../utils/search.js';
import { applyImportPayload, buildV3Manifest, applyV3, formatImportSpaceWarning, withBackupLock, withImportLock } from '../utils/backup.js';
import { countTextWords, countItemWords, readingMinutes } from '../utils/word-count.js';
import { writeContainer, readContainer, isContainerMagic } from '../utils/backup-container.js';
import { runV3AndroidExport, classifyV3ImportBegin, v3AndroidImportEntries } from '../utils/backup-android.js';
import { summarizeBackupManifest, formatVerifyReport, describeBackupKinds } from '../utils/backup-verify.js';
import { AudioPlayer } from '../utils/audio-player.js';
// Downloads to the phone (listening item 8): ONE store, here beside the player that consults it offline; the
// Listening Library's rows and "On this phone" read it as the OfflineAudio global.
import { OfflineAudio } from '../utils/offline-audio.js';
// Bytes and seconds of every recording (downloads brief 3d): the lazy screens read the AudioLengths global.
import { AudioLengths } from '../utils/audio-lengths.js';
// Songs of the Letters (2026-09-24): ONE catalog store, here beside the player that queues from it; the lazy Songs
// screens read it as the SongCatalog global, never by import (a second bundled copy would be a second catalog).
import { SongCatalog } from '../utils/song-catalog.js';
// Song votes (sy4-3, Corbin 2026-10-22): ONE store of this device's 👍/👎, the outbox and the tallies; lazy screens read SongVotes.
import { SongVotes } from '../utils/song-votes.js';
// The shared song pieces (cover, round play, clock, icons, the choice sheet): the bar and the desk draw a song with them,
// and the lazy Songs screens read them as globals. The route helpers keep the Songs stack in the tab's audioColKey.
import {
  songClock, songCountLabel, currentSongId, playerIsActive, songLetterOf, familyIsPlaying, SongCover, SongEq,
  SongPlayButton, SongListRow, useSongLyrics, findSongFamilies, songLyricsFoot,
} from './components/SongParts.jsx';
// Keep on this phone (K1): ONE keep store beside the player that plays kept songs from it; the lazy Songs screens and
// Settings read it and its controls as globals.
import { SongKeep, formatSongBytes } from '../utils/song-keep.js';
// Is the network there (2026-10-05): ONE store beside the player; the lazy screens read the NetStatus global.
import { NetStatus } from '../utils/net-status.js';
import { SongKeepAction, useSongKeep, KeptIcon } from './components/SongKeepParts.jsx';
/* The Listening Library screens went lazy (bundle-h, landing 24, until lz1) while all of
   this stayed here, because AudioPlayerBar and AudioManagerSheet are mounted in
   the always-present shell and play on every screen. The library reads these
   across the bundle boundary: a second bundled copy of audio-player.js would be
   TWO players, and a second AudioShelf two module states of one row. */
import { BIBLE_AUDIO_EDITIONS, bibleAudioOffered } from '../utils/audio-track.js';
import { bibleEditionCoverage, studyCoverage, studyCoverageDetail } from '../utils/audio-coverage.js';
import {
  audioLibraryStore, hasTextDestination, renditionRemainingLabel, trackMeta, trackName, trackSearchText,
  useAudioPositions,
} from './components/AudioShelf.jsx';
// Read-along timing loaders (c41). Published under the window names the old
// index.html block used, so smoke/e2e keep a handle and any classic-script
// caller still works; the component imports the module directly.
import {
  loadAudioSync as __loadAudioSync, audioSyncStore as __audioSyncStore,
  loadBibleSync as __loadBibleSync, bibleSyncStore as __bibleSyncStore,
} from '../utils/sync-loaders.js';

// ── Late stores + data ──────────────────────────────────────────────────
import { openThumbDB, idbPut, idbDelete, idbReadAll } from '../stores/thumb-store.js';
import { loadTranslation, loadBibleStudies, translateVerse, releaseTranslationsExcept } from '../data/translations.js';

// ── Components ──────────────────────────────────────────────────────────
import { Segments } from './components/Segments.jsx';
import { ProphecyCard } from './components/ProphecyCard.jsx';
import { ProphecyGroup } from './components/ProphecyGroup.jsx';
import { VerseWithNumbers } from './components/VerseWithNumbers.jsx';
import { NoteCard } from './components/NoteCard.jsx';
import { SheetHandle } from './components/SheetHandle.jsx';
import { ThemeBtn } from './components/ThemeBtn.jsx';
import { ScreenLayout } from './components/ScreenLayout.jsx';
import { ModeToggle } from './components/ModeToggle.jsx';
import { InlineNotes } from './components/InlineNotes.jsx';
import { InlineEcho } from './components/InlineEcho.jsx';
import { StudyPanels } from './components/StudyPanels.jsx';
import { ChapterBookmarkBtn } from './components/ChapterBookmarkBtn.jsx';
import { NavButtons } from './components/NavButtons.jsx';
import { ProphecyExpandToggle } from './components/ProphecyExpandToggle.jsx';
import { HomeBtn } from './components/HomeBtn.jsx';
import { TabsNavBtn } from './components/TabsNavBtn.jsx';
import { ReadingChromeProvider, clampEndDwell } from './components/ReadingChromeProvider.jsx';
import { clampLpm } from '../hooks/use-autoscroll.js';
import { LibraryNav } from './components/LibraryNav.jsx';
import { FootnoteListSection } from './components/FootnoteListSection.jsx';
import { ConfirmStrip } from './components/ConfirmStrip.jsx';
import { SrchCard } from './components/SrchCard.jsx';
import { SrchSnippet } from './components/SrchSnippet.jsx';
import { SrchGroup } from './components/SrchGroup.jsx';
import { SettingsRow } from './components/SettingsRow.jsx';
import { SelectField } from './components/SelectField.jsx';
import { FontPickerRow } from './components/FontPickerRow.jsx';
import { VolumeLetterIndex } from './components/VolumeLetterIndex.jsx';
import { HistoryEntryCard } from './components/HistoryEntryCard.jsx';
import { NoteRow } from './components/NoteRow.jsx';
import { LinkCard } from './components/LinkCard.jsx';
import { LinkIcon } from './components/LinkIcon.jsx';
import { BookmarkIcon } from './components/BookmarkIcon.jsx';
import { AudioPlayerBar } from './components/AudioPlayerBar.jsx';
import { TabBar } from './components/TabBar.jsx';
import { StorageHealthBanner } from './components/StorageHealthBanner.jsx';
import { Safari7DayModal, IosPwaWelcomeCard } from './components/SafariFlows.jsx';
import { AppShellOverlays } from './components/AppShellOverlays.jsx';
import { AppShellSheets } from './components/AppShellSheets.jsx';
import { AnnotationDomSync } from './components/AnnotationDomSync.jsx';

// ── Screens ─────────────────────────────────────────────────────────────
import { LetterView } from './screens/LetterView.jsx';
import { WtlbEntryView } from './screens/WtlbEntryView.jsx';
import { BibleChapterView } from './screens/BibleChapterView.jsx';
import { ChapterView } from './screens/ChapterView.jsx';
import { LibraryScreen } from './screens/LibraryScreen.jsx';
import { VolumesHome } from './screens/VolumesHome.jsx';

import { AboutScreen } from './screens/AboutScreen.jsx';
import { HomeScreen } from './screens/HomeScreen.jsx';
import { ChapterIndex } from './screens/ChapterIndex.jsx';
import { ScripturesHome } from './screens/ScripturesHome.jsx';
// What the always-present app shell mounts (BookmarksScreen is imported below
// with the other screens you go to).
import { _bookmarkSourceLabel, _bookmarkSourceEndpoint } from '../utils/bookmark-source.js';
import { BookmarkPopover } from './sheets/BookmarkPopover.jsx';

// ── Sheets ──────────────────────────────────────────────────────────────
import { MultiNotePopover } from './sheets/MultiNotePopover.jsx';
import { NotebookPickerSheet } from './sheets/NotebookPickerSheet.jsx';
import { NoteSheet } from './sheets/NoteSheet.jsx';
import { LetterExcerptPickerScreen } from './sheets/LetterExcerptPickerScreen.jsx';
import { VersePickerScreen } from './sheets/VersePickerScreen.jsx';
import { LinkPicker } from './sheets/LinkPicker.jsx';
import { LinkSidebar } from './sheets/LinkSidebar.jsx';
import { SelectionToolbar } from './sheets/SelectionToolbar.jsx';
import { AnnotationActionChip } from './sheets/AnnotationActionChip.jsx';
import { BookmarkCreateSheet } from './sheets/BookmarkCreateSheet.jsx';

// ── The screens you go TO (were bundles e-h until lz1, 2026-10-13) ─────
// Settings, Search, Garden, the tour overlay, the Scripture Web, the personal
// study screens, the journal, the Studies and the Listening Library were
// code-split into four lazy bundles from 2026-07 to 2026-10. That bought
// about 0.06 s per Android cold start and cost a shipped "Loading..." bug, two
// mixed-build races and an 8 s stylesheet hang
// ($REPORTS/lazy-loading-2026-10-13/REPORT.md), so the code
// came back here. DATA still loads on demand: the corpora, studies,
// translations, read-along timings and the meaning-search model.
// The search tables (stop words, synonyms, book abbreviations, named passages,
// slash-commands): a classic IIFE that ends in `window.VotSearchData = {…}`;
// every consumer reads it off window at call time.
import '../../search-data.js';
import { SettingsScreen } from './screens/SettingsScreen.jsx';
import { SearchScreen } from './screens/SearchScreen.jsx';
import { GardenView } from './screens/GardenView.jsx';
import { TourOverlay } from './components/TourOverlay.jsx';
import { TourController } from '../utils/tour-controller.js';
// The MiniSearch engine, THE app's search engine (Classic/FlexSearch retired 2026-07-02).
import { VotSearchMini } from '../search/engine.js';
import { getRecentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches } from '../search/recent-searches.js';
import { ScriptureWebScreen } from './screens/ScriptureWebScreen.jsx';
import { MyProgressScreen } from './screens/MyProgressScreen.jsx';
import { BookmarksScreen } from './screens/BookmarksScreen.jsx';
import { PlansScreen } from './screens/PlansScreen.jsx';
import './components/PlanMode.jsx';   // registers a plan day as a reading list, and its last page (utils/reading-list.js)
import { HistoryScreen } from './screens/HistoryScreen.jsx';
import { NotesIndexScreen } from './screens/NotesIndexScreen.jsx';
import { LinksScreen } from './screens/LinksScreen.jsx';
import { HighlightsScreen } from './screens/HighlightsScreen.jsx';
// The wildcard imports carry each journal screen's private helpers (JournalCardMenu,
// jrnRenderInline, JournalBlockView, the image and audio blocks, jrnPinIcon), which the
// other two screens reach by bare name.
import * as JournalHub from './screens/JournalHubScreen.jsx';
import * as JournalViewer from './screens/JournalViewerScreen.jsx';
import * as JournalEditor from './screens/JournalEditorScreen.jsx';
import { JournalInsertSheet } from './sheets/JournalInsertSheet.jsx';
import { JournalRecordingSheet } from './sheets/JournalRecordingSheet.jsx';
import { StudiesHome } from './screens/StudiesHome.jsx';
import { Mailbox } from '../utils/mailbox.js';
import { BibleStudyIndex } from './screens/BibleStudyIndex.jsx';
import { BibleStudyChapterView } from './screens/BibleStudyChapterView.jsx';
import { MatthewChapterView } from './screens/MatthewChapterView.jsx';
import { AudioLibraryScreen } from './screens/AudioLibraryScreen.jsx';
import { AudioVolumesScreen } from './screens/AudioVolumesScreen.jsx';
import { AudioCollectionScreen } from './screens/AudioCollectionScreen.jsx';
import { AudioSavedScreen } from './screens/AudioSavedScreen.jsx';
import { AudioStudiesScreen } from './screens/AudioStudiesScreen.jsx';
import { AudioBibleScreen } from './screens/AudioBibleScreen.jsx';
import { AudioOfflineScreen } from './screens/AudioOfflineScreen.jsx';
import { AudioSongsScreen, songsFrameTitle } from './screens/AudioSongsScreen.jsx';

// ── App — the composition root ──────────────────────────────────────────
// Extracted from index.html in Q2.7-1 as a verbatim move (still uses
// React.createElement). JSX conversion lands in Q2.7-2. Riding in
// bundle-d because that's where its dominant consumers (screens/sheets/
// components) already live — adds no new bundle, no new script tag.
import { App } from '../app.jsx';

// The search's substitution lexicon (search200 B7, engine.js): fetched beside the index on its first build,
// kept offline by the service worker (CORE_ASSETS), packaged in the APK (tools/check-apk-assets.js).
VotSearchMini.setAlignLexiconSource('search-lexicon.json');
// Every verse's KJV wording, read beside the reader's edition (search200 fix1 "ed", kjv-twin.js): loaded the same way.
VotSearchMini.setKjvTwinSource('search-kjv-twin.json');
// What readers type for what the texts say: synonyms, the names passages go by (search-data.js takeReaderWords).
VotSearchMini.setReaderWordsSource('search-words.json');
// Which verses matter most, and which are read for a topic (search/worth.js).
VotSearchMini.setWorthSource('search-worth.json');

// ── Expose what is read by bare name on window ────────────────────────────────
// Bridges the ES-module Cluster D to its classic-script consumers (the
// inline App() block in index.html + the lexical-mirror script before
// ReactDOM.render). When all clusters AND App() become modules in a
// later phase, this Object.assign goes away.
Object.assign(window, {
  // Utilities
  bibleHlKey, letterHlKey, wtlbHlKey, studyHlKey,
  relativeDate, timeAgo,
  scrollBehavior, onIdle, normalizeExcerptDisplay,
  GARDEN_TOTAL, GARDEN_TIERS, GARDEN_DEFAULT_TIER, gardenImageCache, gardenCrawled,
  getGardenTier, gardenUrl, gardenCacheKey, gardenPreload, gardenIsCached, gardenTierLimits, gardenClearCache,
  describeTab, tabContentKey, tabHasProgressBar, tabLabel, scrollKeyForTab, lastPlace, withPlacesOf,
  createPressDrag,
  buildNavIndex, searchNavIndex, navItemPreview, navItemToEndpoint, buildSourceEndpoint,
  contentDocToNavItem, buildNavTree,
  _bookTitle, _verseRangeLabel, noteSourceLabel, noteSourceNav, noteSourceSegments,
  READ_VERSION_ID, buildProgressGroups,
  countReadFor, tallyGroup, groupWordStats, bookItemsFor,
  mostAnnotatedSources,
  bookCategory,
  firstVerseOfRef, parseRefRanges,
  parseRefRange, splitIntoVerses,
  normalizeForHighlight, splitWithHighlight, highlightExcerptInDom,
  renderTextWithScripRefs,
  segmentRenderText, segmentsDomText,
  formatBDomText, formatBOffsetMap,
  srchGroupKey, srchSortCanonical,
  SRCH_CANONICAL_BOOK_INDEX,
  applyImportPayload, buildV3Manifest, applyV3, formatImportSpaceWarning, withBackupLock, withImportLock,
  countTextWords, countItemWords, readingMinutes,
  writeContainer, readContainer, isContainerMagic,
  runV3AndroidExport, classifyV3ImportBegin, v3AndroidImportEntries,
  summarizeBackupManifest, formatVerifyReport, describeBackupKinds,
  AudioPlayer, OfflineAudio, AudioLengths, SongCatalog, SongVotes,
  songClock, songCountLabel, currentSongId, playerIsActive, songLetterOf, familyIsPlaying,
  SongCover, SongEq, SongPlayButton, SongListRow,
  useSongLyrics, findSongFamilies, songLyricsFoot,
  SongKeep, formatSongBytes, NetStatus, SongKeepAction, useSongKeep, KeptIcon,
  // …and the shelf parts + audio tables the Listening Library reads as free globals.
  BIBLE_AUDIO_EDITIONS, bibleAudioOffered,
  bibleEditionCoverage,
  // …and StudiesHome (Cluster G) reads the study coverage pair.
  studyCoverage, studyCoverageDetail,
  audioLibraryStore, hasTextDestination,
  renditionRemainingLabel, trackMeta, trackName,
  trackSearchText, useAudioPositions,
  __loadAudioSync, __audioSyncStore, __loadBibleSync, __bibleSyncStore,
  // Late stores + data
  openThumbDB, idbPut, idbDelete, idbReadAll,
  loadTranslation, loadBibleStudies, translateVerse, releaseTranslationsExcept,
  // Components
  Segments, ProphecyCard, ProphecyGroup,
  VerseWithNumbers, NoteCard, SheetHandle,
  ThemeBtn, ScreenLayout,
  ModeToggle,
  InlineNotes, InlineEcho, StudyPanels,
  ChapterBookmarkBtn, NavButtons, ProphecyExpandToggle,
  HomeBtn, TabsNavBtn, LibraryNav,
  ReadingChromeProvider, clampEndDwell,
  clampLpm,
  FootnoteListSection, ConfirmStrip,
  SrchCard, SrchSnippet, SrchGroup,
  SettingsRow, SelectField, FontPickerRow, VolumeLetterIndex, HistoryEntryCard,
  NoteRow, LinkCard, LinkIcon, BookmarkIcon,
  AudioPlayerBar, TabBar,
  StorageHealthBanner, Safari7DayModal, IosPwaWelcomeCard,
  AppShellOverlays, AppShellSheets, AnnotationDomSync,
  // Screens
  LetterView, WtlbEntryView, BibleChapterView, ChapterView,
  LibraryScreen,
  VolumesHome, AboutScreen,
  HomeScreen,
  ChapterIndex,
  ScripturesHome,
  _bookmarkSourceLabel, _bookmarkSourceEndpoint, BookmarkPopover,
  // Sheets
  MultiNotePopover,
  NotebookPickerSheet, NoteSheet,
  LetterExcerptPickerScreen, VersePickerScreen,
  LinkPicker, LinkSidebar,
  SelectionToolbar, AnnotationActionChip,
  BookmarkCreateSheet,
  // The screens you go TO (bundles e-h until lz1)
  SettingsScreen, SearchScreen,
  GardenView,
  TourOverlay, TourController,
  VotSearchMini,
  getRecentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches,
  ScriptureWebScreen,
  MyProgressScreen,
  BookmarksScreen,
  HistoryScreen,
  PlansScreen,
  NotesIndexScreen,
  LinksScreen,
  HighlightsScreen,
  JournalInsertSheet, JournalRecordingSheet,
  StudiesHome, BibleStudyIndex, BibleStudyChapterView, MatthewChapterView,
  AudioLibraryScreen, AudioVolumesScreen, AudioCollectionScreen, AudioSavedScreen, AudioStudiesScreen, AudioBibleScreen, AudioOfflineScreen, AudioSongsScreen,
  // W-03: the back pill over a letter opened from a Songs screen names that screen's top frame (screen-routes).
  songsFrameTitle,
  // App (composition root)
  App,
});
// Send feedback: what was written without a connection goes once there is one.
Mailbox.start();

// The three journal screens, spread whole: the wildcard keeps every export,
// including the internal helpers the other two screens reach by bare name.
Object.assign(window, JournalHub, JournalViewer, JournalEditor);
