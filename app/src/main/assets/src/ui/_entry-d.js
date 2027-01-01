/* ═══════════════════════════════════════════════════════════════════════
   bundle-d: every screen, sheet and component, the player, the search, App
   ═══════════════════════════════════════════════════════════════════════
   The esbuild entry of dist/bundle-d.js, the last to load; index.html then
   mounts App. A module that wants something imports it. On window go only the
   names something still reads bare: a file of the other bundles, a screen whose
   tests put their own there (tools/bridge-skip.json says which and why),
   index.html, the Android shell (BRIDGES.md), a tool in the page.

   Nothing in here may read a bare name while it loads, only when it is called.
   ═══════════════════════════════════════════════════════════════════════ */

// ── Utilities ───────────────────────────────────────────────────────────
import { relativeDate } from '../utils/dates.js';
import { onIdle } from '../utils/on-idle.js';
import { normalizeExcerptDisplay } from '../utils/excerpt-display.js';
import {
  GARDEN_TOTAL, GARDEN_TIERS, GARDEN_DEFAULT_TIER, gardenImageCache, gardenCrawled, gardenUrl,
  gardenCacheKey, gardenPreload, gardenIsCached, gardenTierLimits, gardenClearCache,
} from '../utils/garden.js';
import { describeTab, tabContentKey, tabLabel } from '../utils/tabs.js';
import { lastPlace, withPlacesOf } from '../utils/tab-places.js';
import { createPressDrag } from '../utils/press-drag.js';
import {
  navItemToEndpoint, buildSourceEndpoint,
  contentDocToNavItem, buildNavTree,
} from '../utils/nav-index.js';
import { noteSourceLabel, noteSourceNav, noteSourceSegments } from '../utils/note-source.js';
import {
  READ_VERSION_ID, buildProgressGroups, countReadFor, tallyGroup, groupWordStats, bookItemsFor, mostAnnotatedSources,
} from '../utils/progress-stats.js';
import { bookCategory } from '../utils/book-category.js';
// These three for tools/e2e-readalong.mjs, which holds the page's words to them.
import { segmentsDomText } from '../utils/segment-dom-text.js';
import { formatBDomText, formatBOffsetMap } from '../utils/format-b-dom-text.js';
import { srchGroupKey, srchSortCanonical, SRCH_CANONICAL_BOOK_INDEX } from '../utils/search.js';
import { applyImportPayload, buildV3Manifest, applyV3, formatImportSpaceWarning, withBackupLock, withImportLock } from '../utils/backup.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord, isNewerBackup } from '../utils/import-validators.js';
// What the page of the reader's data measures; Settings reads it as globals.
import { useStorageInfo } from '../hooks/use-storage-info.js';
import { measureUserData, recordUserDataSample } from '../utils/user-data-size.js';
import { formatBytes } from '../utils/format-bytes.js';
import { countTextWords, countItemWords, readingMinutes } from '../utils/word-count.js';
import { writeContainer, readContainer, isContainerMagic } from '../utils/backup-container.js';
import { runV3AndroidExport, classifyV3ImportBegin, v3AndroidImportEntries } from '../utils/backup-android.js';
import { summarizeBackupManifest, formatVerifyReport, describeBackupKinds } from '../utils/backup-verify.js';
import { AudioPlayer } from '../utils/audio-player.js';
// The one store of the downloads; the Listening Library's rows and "On this phone" read it as the OfflineAudio global.
import { OfflineAudio } from '../utils/offline-audio.js';
// Bytes and seconds of every recording: the download controls read the AudioLengths global.
import { AudioLengths } from '../utils/audio-lengths.js';
// The one catalog of the songs; some screens read it as the SongCatalog global.
import { SongCatalog } from '../utils/song-catalog.js';
// The one store of the votes; data-safety.js (bundle-b) reads it as a global.
import { SongVotes } from '../utils/song-votes.js';
// The shared song pieces, which the song screens read as globals.
import { playerIsActive, SongPlayButton, findSongs } from './components/SongParts.jsx';
import { SongLines } from '../utils/song-lines.js';
import { songClock } from '../utils/song-people.js';
// The one store of the songs kept on the phone; the song screens and Settings read it as a global.
import { SongKeep, formatSongBytes } from '../utils/song-keep.js';
// Is the network there: the one store; screens read the NetStatus global.
import { NetStatus } from '../utils/net-status.js';
/* The Listening Library's screens read these as globals: their tests put stand-ins there. */
import { BIBLE_AUDIO_EDITIONS, bibleAudioOffered } from '../utils/audio-track.js';
import { bibleEditionCoverage, studyCoverage, studyCoverageDetail } from '../utils/audio-coverage.js';
import {
  audioLibraryStore, hasTextDestination, renditionRemainingLabel, trackMeta, trackName, trackSearchText,
  useAudioPositions,
} from './components/AudioShelf.jsx';

// The read-along timings' loaders, for tools/smoke.js and by hand in the page's console.
import { loadAudioSync as __loadAudioSync, loadBibleSync as __loadBibleSync } from '../utils/sync-loaders.js';

// ── Late stores + data ──────────────────────────────────────────────────
import { loadTranslation as loadText, loadBibleStudies, translateVerse, releaseTranslationsExcept } from '../data/translations.js';
import { moveIntroductionMarks } from '../utils/introduction-marks.js';

// ── Components ──────────────────────────────────────────────────────────
import { Segments } from './components/Segments.jsx';
import { ProphecyCard } from './components/ProphecyCard.jsx';
import { ProphecyGroup } from './components/ProphecyGroup.jsx';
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
import { linesBeside, textWaitsForLines, wantLines } from './components/VerseLines.jsx';
import { ChapterView } from './screens/ChapterView.jsx';
import { LibraryScreen } from './screens/LibraryScreen.jsx';
import { VolumesHome } from './screens/VolumesHome.jsx';

import { AboutScreen } from './screens/AboutScreen.jsx';
import { HomeScreen } from './screens/HomeScreen.jsx';
import { ChapterIndex } from './screens/ChapterIndex.jsx';
import { ScripturesHome } from './screens/ScripturesHome.jsx';
// What the always-present app shell mounts (BookmarksScreen is imported below
// with the other screens you go to).
import { _bookTitle, _bookmarkSourceLabel, _bookmarkSourceEndpoint, _bookmarkWords } from '../utils/bookmark-source.js';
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

// ── The screens you go TO ──────────────────────────────────────────────
// Do not split these off again: from 2026-07 to 2026-10 they were four lazy
// bundles (e-h; "lz1" folded them in, 2026-10-13). That bought
// about 0.06 s per Android cold start and cost a shipped "Loading..." bug, two
// mixed-build races and an 8 s stylesheet hang, so the code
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
import { JournalHubScreen } from './screens/JournalHubScreen.jsx';
import { JournalViewerScreen, JournalBlockView, JournalImageBlock, JournalAudioBlock } from './screens/JournalViewerScreen.jsx';
import { JournalEditorScreen } from './screens/JournalEditorScreen.jsx';
import { JournalInsertSheet } from './sheets/JournalInsertSheet.jsx';
import { JournalRecordingSheet } from './sheets/JournalRecordingSheet.jsx';
import { StudiesHome } from './screens/StudiesHome.jsx';
import { Mailbox } from '../utils/mailbox.js';
import { startMediaHeal } from '../utils/media-heal.js';
import { startMediaMove } from '../utils/media-move.js';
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
import { placeOnPage } from '../utils/verse-beside.js';
import * as twinLetters from '../utils/twin-letters.js';
import { App } from '../app.jsx';

// The search's substitution lexicon (search200 B7, engine.js): fetched beside the index on its first build,
// kept offline by the service worker (CORE_ASSETS), packaged in the APK (tools/check-apk-assets.js).
VotSearchMini.setAlignLexiconSource('search-lexicon.json');
// Every verse's KJV wording, read beside the reader's edition (search200 fix1 "ed", kjv-twin.js): loaded the same way.
VotSearchMini.setKjvTwinSource('search-kjv-twin.json');
// Every verse as each translation prints it, for a line typed in another Bible's words (wordings.js): read by the search worker (tools/build-wordings.mjs writes the name).
VotSearchMini.setWordingsSource('semantic/wordings-d86f18ce.bin');
// What readers type for what the texts say: synonyms, the names passages go by (search-data.js takeReaderWords).
VotSearchMini.setReaderWordsSource('search-words.json');
// Which verses matter most, and which are read for a topic (search/worth.js).
VotSearchMini.setWorthSource('search-worth.json');

// A poem's lines are asked for ahead of its text (30 KB before 5 MB), and the text waits for them (VerseLines.jsx).
textWaitsForLines(window);
const loadTranslation = (/** @type {string} */ code) => { wantLines(code); return loadText(code).then(() => linesBeside(code)); };

// ── Expose what is read by bare name on window ────────────────────────────────
Object.assign(window, {
  // Where a mark on a verse stands in the Bible on the page, for the engine (bundle-c), which draws nothing before App does.
  placeOnPage,
  // A letter's marks and links kept under its other name, for the engine too.
  twinLetters,
  // Utilities
  relativeDate, onIdle, normalizeExcerptDisplay,
  GARDEN_TOTAL, GARDEN_TIERS, GARDEN_DEFAULT_TIER, gardenImageCache, gardenCrawled,
  gardenUrl, gardenCacheKey, gardenPreload, gardenIsCached, gardenTierLimits, gardenClearCache,
  describeTab, tabContentKey, tabLabel, lastPlace, withPlacesOf,
  createPressDrag,
  navItemToEndpoint, buildSourceEndpoint,
  contentDocToNavItem, buildNavTree,
  _bookTitle, noteSourceLabel, noteSourceNav, noteSourceSegments,
  READ_VERSION_ID, buildProgressGroups,
  countReadFor, tallyGroup, groupWordStats, bookItemsFor,
  mostAnnotatedSources,
  bookCategory,
  segmentsDomText,
  formatBDomText, formatBOffsetMap,
  srchGroupKey, srchSortCanonical,
  SRCH_CANONICAL_BOOK_INDEX,
  applyImportPayload, buildV3Manifest, applyV3, formatImportSpaceWarning, withBackupLock, withImportLock,
  validateStorePayload, validateImportEnvelope, validateMediaRecord, isNewerBackup,
  useStorageInfo, measureUserData, recordUserDataSample, formatBytes,
  countTextWords, countItemWords, readingMinutes,
  writeContainer, readContainer, isContainerMagic,
  runV3AndroidExport, classifyV3ImportBegin, v3AndroidImportEntries,
  summarizeBackupManifest, formatVerifyReport, describeBackupKinds,
  AudioPlayer, OfflineAudio, AudioLengths, SongCatalog, SongVotes,
  songClock, playerIsActive, SongPlayButton, findSongs, SongLines,
  SongKeep, formatSongBytes, NetStatus,
  // …and the shelf parts + audio tables the Listening Library reads as free globals.
  BIBLE_AUDIO_EDITIONS, bibleAudioOffered,
  bibleEditionCoverage,
  // …and StudiesHome (Cluster G) reads the study coverage pair.
  studyCoverage, studyCoverageDetail,
  audioLibraryStore, hasTextDestination,
  renditionRemainingLabel, trackMeta, trackName,
  trackSearchText, useAudioPositions,
  __loadAudioSync, __loadBibleSync,
  // Late stores + data
  loadTranslation, loadBibleStudies, translateVerse, releaseTranslationsExcept,
  // Components
  Segments, ProphecyCard, ProphecyGroup,
  SheetHandle,
  ThemeBtn, ScreenLayout,
  ModeToggle,
  InlineNotes, InlineEcho, StudyPanels,
  ChapterBookmarkBtn, NavButtons, ProphecyExpandToggle,
  HomeBtn, TabsNavBtn, LibraryNav,
  ReadingChromeProvider, clampEndDwell,
  clampLpm,
  ConfirmStrip,
  SrchCard, SrchSnippet, SrchGroup,
  SettingsRow, SelectField, FontPickerRow, VolumeLetterIndex, HistoryEntryCard,
  NoteRow, LinkCard, LinkIcon,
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
  _bookmarkSourceLabel, _bookmarkSourceEndpoint, _bookmarkWords, BookmarkPopover,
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
  // The journal's screens, and the parts of an entry two of them draw
  JournalHubScreen, JournalViewerScreen, JournalBlockView, JournalImageBlock, JournalAudioBlock, JournalEditorScreen,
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
// Marks of three Introductions that shared a key go each to its own book as the letters land.
moveIntroductionMarks();
// Photos and voice notes that a restore broke in Safari before 2026-12-26.
startMediaHeal();
// The ones from before 2026-12-27, moved to where Chrome's clearing of a nearly full phone does not reach.
startMediaMove();
