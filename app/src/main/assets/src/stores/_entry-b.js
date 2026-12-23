/* ═══════════════════════════════════════════════════════════════════════
   Cluster B entry — stores + components + hooks + journal + scripture
   ═══════════════════════════════════════════════════════════════════════
   This file is the esbuild entry point for dist/bundle-b.js. It puts on
   `window` the symbols something still reads by bare name (only those: a
   module that wants one imports it), so the rest of the app (still classic-script in clusters A
   and D and the inline App() block) can call them by bare name.

   The 29 Cluster B source files have been converted to ES modules with
   explicit intra-cluster imports for true eval-time dependencies (every
   store that calls CachedStore() at top level; notebook-store's
   unguarded NoteStore.pruneNotebook reference; use-history's call to
   useRefMirror inside its hook body). All other intra-cluster references
   stay as bare names guarded by `typeof X !== 'undefined'` — esbuild
   resolves them as globals, and they're populated by the
   Object.assign(window, ...) below before any function in this bundle
   is invoked.

   journal-helpers.js ↔ journal-store.js have a TRUE circular dependency
   in the classic-script world (journal-store calls JournalHelpers.* at
   call time; journal-helpers calls JournalStore.get at call time). The
   typeof guards on both sides keep the cycle harmless: neither module
   touches the other at eval time, and `var` (not `const`) declarations
   means no TDZ. We deliberately do NOT add explicit imports between
   those two modules — the bare-name + window-bridge pattern is simpler
   and preserves the existing semantics exactly.

   journal-styles.js is a pure side-effect IIFE (injects <style> tag).
   Imported here for its side effect only — no named exports.

   When clusters A and D + the inline App() block also become ES modules
   (later G.2 steps), the Object.assign(window) goes away and consumers
   import the symbols directly. This is the bridge in the meantime.
   ═══════════════════════════════════════════════════════════════════════ */

// Side-effect-only — injects journal CSS into <head> at load time.
import '../styles/journal-styles.js';

// ── Stores ──────────────────────────────────────────────────────────────
import { CachedStore, hasAnyPendingStores, setStoreWriteFence, isStoreWriteFenced } from './cached-store.js';
import { showToast, hideToast, showUndoToast, TOAST_SAY_MS, offerMs } from '../utils/toast.js';
// Build identity (2026-08-11) — Settings' "App version" row asks the service
// worker which build is actually serving the page, and the server what the
// newest build is. Lives in bundle-b beside sw-register.js (same subsystem).
import { getBuildVersion, fetchServerBuildVersion } from '../utils/build-version.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { READING_FONTS, readingFontById } from '../utils/reading-fonts.js';
import { IDBAdapter } from './idb-adapter.js';
import { WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore, AnnHintDismissedFlagStore, TourDoneFlagStore } from './app-flag-stores.js';
import { ProphecyCardsStore } from './prophecy-cards-store.js';
import { StateStore } from './state-store.js';
import { HistoryStore } from './history-store.js';
import { HomeOrderStore } from './home-order-store.js';
import { LibraryOrderStore } from './library-order-store.js';
import { AnnotationStore, HighlightStore } from './annotation-store.js';
import { NoteStore } from './note-store.js';
import { NoteDefaultStore } from './note-default-store.js';
import { NotebookStore } from './notebook-store.js';
import { RecentNavStore } from './recent-nav-store.js';
import { hlId, LinkStore, persistLink } from './link-store.js';
import { ReadingPlanStore } from './reading-plan-store.js';
import { bkmId, BookmarkStore } from './bookmark-store.js';
import { JournalMediaStore } from './journal-media-store.js';
import { JournalStatsStore } from './journal-stats-store.js';
import { ReadingStreakStore } from './reading-streak-store.js';
import { ReadingStatsStore } from './reading-stats-store.js';
import { GardenPosStore } from './garden-pos-store.js';
import { AudioLibraryStore } from './audio-library-store.js';
import { AudioPositionsStore } from './audio-positions-store.js';
// Songs of the Letters K1 (IDB v12): the bytes of the songs kept on this phone. Never backed up (only their ids,
// as songKept); utils/song-keep.js in bundle-d reads it as the OfflineSongsStore global.
import { OfflineSongsStore } from './offline-songs-store.js';
import { JournalIndexStore } from './journal-index-store.js';
import { JournalStore, JournalNotebookStore } from './journal-store.js';

// ── Components ──────────────────────────────────────────────────────────
import { ExpandableText, JrnExpandable } from '../components/ExpandableText.jsx';
// The list behind Highlights, Notes, Bookmarks, Links and the Journal, and what a search over them finds: the screens are
// in bundle-d and read both as globals (bundle-d's ceiling is frozen, and neither file imports anything d has).
import { LongList } from '../ui/components/LongList.jsx';
import { findInList, foundSpans, nearFound, typedWords } from '../utils/list-find.js';
import { WrittenRefs } from '../ui/components/WrittenRefs.jsx';
import { EntryDate } from '../ui/components/EntryDate.jsx';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { HydrationGate } from '../components/HydrationGate.jsx';
import { OriginalWords } from '../ui/components/OriginalWords.jsx';
import { DataSafety } from '../utils/data-safety.js';
import { OriginalText } from '../utils/original-words.js';
import { announceLibraryChange, heldByOtherTab } from '../utils/other-tabs.js';

// ── Platform bridge (W1.1) ──────────────────────────────────────────────
// Single source of truth for platform-conditional behavior. Lives in
// bundle-b so bundle-b hooks (use-settings) can import
// it directly; bundle-d screens/sheets reach it via the window global
// added below. NEVER access window.AndroidBridge outside this module.
import { PlatformBridge } from '../utils/platform-bridge.js';

// ── Hooks ───────────────────────────────────────────────────────────────
import { useMarkAsRead, useReadProgress } from '../hooks/useMarkAsRead.js';
import { _validateTabState, useSavedState } from '../hooks/use-saved-state.js';
import { useRefMirror } from '../hooks/use-ref-mirror.js';
import { useHistory } from '../hooks/use-history.js';
import { useScrollMemory } from '../hooks/use-scroll-memory.js';
import { useReadingDwell } from '../hooks/use-reading-dwell.js';
import { useSettings } from '../hooks/use-settings.js';
import { useFullscreenGesture } from '../hooks/use-fullscreen-gesture.js';
import { useSheetOrchestration } from '../hooks/use-sheet-orchestration.js';
import { useFromLetterStack } from '../hooks/use-from-letter-stack.js';
import { useNavigateToLink } from '../hooks/use-navigate-to-link.js';
import { useTabs } from '../hooks/use-tabs.js';
import { useTabActions } from '../hooks/use-tab-actions.js';
import { usePersistedState } from '../hooks/use-persisted-state.js';
import { useAndroidBack } from '../hooks/use-android-back.js';
import { modalRegistry, useModalRegistry } from '../hooks/use-modal-registry.js';
import { useFocusTrap } from '../hooks/use-focus-trap.js';
import { useUpdateHold } from '../hooks/use-update-hold.js';
import { holdUpdateReload, beforeLazyReload, flushBeforeLazyReload } from '../utils/update-hold.js';
import { useHistorySync, suppressNextHistoryPush } from '../hooks/use-history-sync.js';
import { useNavHistoryTracking } from '../hooks/use-nav-history-tracking.js';
import { useNav } from '../hooks/use-nav.js';
import { useSearch } from '../hooks/use-search.js';
import { useBibleStudies } from '../hooks/use-bible-studies.js';
import { useJournalMutations } from '../hooks/use-journal-mutations.js';
import { useTapThrough } from '../hooks/use-tap-through.js';
import { useReadingPositionNav } from '../hooks/use-reading-position-nav.js';
import { useAudioFollow } from '../hooks/use-audio-follow.js';
import { useSurprise } from '../hooks/use-surprise.js';
import { useTranslationLoader } from '../hooks/use-translation-loader.js';
import { useJournalMediaSweep } from '../hooks/use-journal-media-sweep.js';
import { useRestoreGuard } from '../hooks/use-restore-guard.js';
import { useUnsavedNotesRestore } from '../hooks/use-unsaved-notes-restore.js';
import { useReadTracker } from '../hooks/use-read-tracker.js';
import { useRailMode } from '../hooks/use-rail-mode.js';
import { useDomAnnotationSync } from '../hooks/use-dom-annotation-sync.js';
import { useKeyboardInset } from '../hooks/use-keyboard-inset.js';
import { useDocumentTitle } from '../hooks/use-document-title.js';
import { useTabTitleMemo } from '../hooks/use-tab-title-memo.js';
import { useLazyBundles } from '../hooks/use-lazy-bundles.js';
import { useDesktopKeyboard } from '../hooks/use-desktop-keyboard.js';
import { useSharedPassageLink } from '../hooks/use-shared-passage-link.js';
import { useSharedSongsLink } from '../hooks/use-shared-songs-link.js';
import { useStorageInfo } from '../hooks/use-storage-info.js';
import { formatBytes } from '../utils/format-bytes.js';
import { recoverNativeMemos } from '../utils/native-memo-recovery.js';
import { StorageHealth } from '../utils/storage-health.js';
import { measureUserData, recordUserDataSample } from '../utils/user-data-size.js';
import { DiagnosticLog } from '../utils/diagnostic-log.js';
import { validateStorePayload, validateImportEnvelope, validateMediaRecord, isNewerBackup, findUnsafeKey, isKnownBackupPart, validateV3MediaMetadata } from '../utils/import-validators.js';
import { registerServiceWorker } from '../utils/sw-register.js';
import { attachInstallCapture } from '../utils/install-offer.js';
import { announceUpdateIfAny } from '../utils/update-toast.js';

// ── Data ────────────────────────────────────────────────────────────────
import { JournalHelpers } from '../data/journal-helpers.js';
import {
  COLLECTIONS, COL_BY_KEY, COL_BY_CARD, COL_BY_LETTER_SC, COL_BY_INDEX_SC, COL_BY_READ_KEY, _NAV_ICONS, COL_NAV_ICON,
  READING_CHAIN, colLetters, colPreface, colLetterArr, LETTER_SCREEN_SET, _allBooks, _matthew, _studies, parseRefStr,
  splitCompoundRef, findBook, parseScriptureRef, resolveVerseText, findEntryContext, lookupVersesFromBooks,
  OWN_LETTER_COLS, _boundaryShort, editionBookId,
} from '../data/scripture-resolution.js';
import { BIBLE_BOOKS } from '../data/canon-books.js';
import { PIECES_PER_TX, chunkOwner, commitNow, deleteValue, foldRows, getValue, isChunkKey, writeQueue, writeValue } from './idb-chunks.js';
import { TABS, TAB_LABELS, TAB_ROOTS, barShown, litTab, sectionOf, tabTap } from '../utils/app-sections.js';
import { scrollKeyForTabWith } from '../utils/scroll-key.js';
import { resolveVotLetter, isHiddenManna } from '../data/letter-linking.js';
import { votNoteVolLabel } from '../data/vot-note-label.js';
// lent to bundle-d only (window.__lent below)
import { announceLanding, announcePlaced, atTextEnd, captureAnchor, placeTarget } from '../utils/scroll-place.js';
import { FOCUSABLE_SELECTOR, focusHeading, focusPlace, isShown, offerFocusReturn, pageHeading, spotOf } from '../utils/focus-return.js';
import { clearLanding, landingRange, markLanding, scrollLandingIntoView } from '../utils/landing-mark.js';
import { NOTE_DRAFT_DELAY_MS, clearNoteDraft, clearNoteDraftWhenSaved, noteDraftRecoverable, readNoteDraft, writeNoteDraft } from '../utils/note-draft.js';
import { phoneTextScale, seedTextScale } from '../utils/phone-text-scale.js';
import { BACKUP_LOCK, backupLockBusy, canQueryBackupLock, withBackupLockIfFree, withBackupLockWithin } from '../utils/backup-lock.js';
import { keepReadersLine } from '../utils/keep-line.js';
import { OPEN_EVENT, byDay, openWhatsNew } from '../utils/whats-new.js';
import { noteDone, noteGaveUp, noteLoading } from '../utils/wait-notice.js';
import { applyBackupMeta, readBackupMeta } from '../utils/song-votes-backup.js';
import { deviceCopy, deviceWord } from '../utils/device-word.js';
import { answersRetiredPlace, isAnswersGroupKey } from '../utils/answers-retired.js';
import { formsToMark } from '../utils/marked-forms.js';
import { _connection, bulkDownloadsOk, networkType } from '../utils/metered-link.js';
import { foldAccents, foldLower } from '../utils/fold-accents.js';
import { PUBLIC_APP_URL, passageLinkFor } from '../utils/passage-link.js';
import { AUDIO_BIBLE_RELEASE_PREFIX, AUDIO_PLAYBACK_RATES, AUDIO_RATE_MAX, AUDIO_RATE_MIN, AUDIO_READERS, AUDIO_RESUME_END_FRACTION, AUDIO_RESUME_MIN_SEC, AUDIO_RESUME_REWIND_SEC, BIBLE_AUDIO_EDITIONS, SLEEP_REWIND_SEC, SONG_KEY_PREFIX, audioAssetUrl, audioReaderLabel, bibleAudioAssetUrl, bibleAudioEdition, bibleAudioOffered, bibleReleaseTagFor, bibleSyncEditionFor, bibleSyncGlobalFor, displayPartLabel, formatAudioRate, isSongId, isSongKey, isSongUrl, isVotAudioUrl, normalizeAudioRate, normalizeAudioTrack, queuePlace, queuePlaceOnPhone, recordedBookId, resolveBibleAudio, rewindAfter, songIdOfKey, upNextWord } from '../utils/audio-track.js';

// ── Journal UI (screens) ────────────────────────────────────────────────
// The hub, the viewer and the editor left this cluster for the lazy bundle-g
// on 2026-09-22 (landing 28, -76 KB off every launch; bundle-d since lz1): they are screens a
// reader opens ON PURPOSE, the same shape as My Progress, Notes, Links,
// Highlights, Bookmarks and History before them. Their private
// helpers (JournalCardMenu, jrnRenderInline, JournalBlockView, the image and
// audio blocks, jrnPinIcon) are read by nothing outside those three files, so
// they travelled too. What did NOT travel is the machinery underneath: the
// journal STYLES, JournalHelpers, and every journal store — they register
// with CachedStore and HydrationGate waits on them at boot.

// ── Renderer ────────────────────────────────────────────────────────────

// Expose on window what classic-script consumers read by bare name
// (Cluster A, Cluster D, the inline App() block).
// Mirrors the implicit `function NAME(){}` → window.NAME classic-script
// binding the modules had before this conversion.
// No usage statistics (Corbin 2026-09-25: us1 is removed; the app sends nothing about its
// use). A device that ran us1 may still hold its queue and flags: clear them, quietly.
try { ['vot.usage.v1', 'vot.usage.enabled', 'vot.usage.noticed'].forEach((k) => localStorage.removeItem(k)); } catch (_e) { /* no storage: nothing to clear */ }

Object.assign(window, {
  // Platform bridge (W1.1)
  PlatformBridge,
  // Stores
  CachedStore, hasAnyPendingStores,
  // v04-02: Clear All (bundle-d) fences every store write until it reloads.
  setStoreWriteFence,
  // mw13: the journal editor marks a draft durable only while writes are not fenced.
  isStoreWriteFenced,
  // datasafe 10-05: the banner's Restore, Clear All and Import (bundle-d) reach it here.
  DataSafety,
  // The Hebrew and Greek under a verse, for VerseSheet and the chapter page (bundle-d).
  OriginalText, OriginalWords,
  // W8: Clear All and Import (bundle-d) tell the other open tabs, and an Import in a tab
  // whose library another tab changed is refused (utils/other-tabs.js).
  announceLibraryChange, heldByOtherTab,
  showToast, hideToast,
  getBuildVersion, fetchServerBuildVersion,
  navHandoff,
  READING_FONTS, readingFontById,
  IDBAdapter,
  WelcomedFlagStore, AboutSeenFlagStore, GardenWarningFlagStore, AnnHintDismissedFlagStore, TourDoneFlagStore,
  ProphecyCardsStore,
  StateStore,
  HistoryStore,
  HomeOrderStore,
  LibraryOrderStore,
  AnnotationStore, HighlightStore,
  NoteStore, NoteDefaultStore, NotebookStore, RecentNavStore,
  hlId, LinkStore, persistLink, ReadingPlanStore,
  bkmId, BookmarkStore,
  JournalMediaStore,
  JournalStatsStore,
  ReadingStreakStore,
  ReadingStatsStore,
  GardenPosStore,
  AudioLibraryStore,
  AudioPositionsStore,
  OfflineSongsStore,
  JournalIndexStore,
  JournalStore, JournalNotebookStore,
  // Components
  ExpandableText, JrnExpandable,
  LongList, findInList, foundSpans, nearFound, typedWords, WrittenRefs, EntryDate,
  ErrorBoundary,
  HydrationGate,
  // Hooks
  useMarkAsRead, useReadProgress,
  _validateTabState, useSavedState,
  useRefMirror,
  useHistory,
  useScrollMemory,
  useReadingDwell,
  useSettings,
  useFullscreenGesture,
  useSheetOrchestration,
  useFromLetterStack,
  useNavigateToLink,
  useTabs,
  useTabActions,
  usePersistedState,
  useAndroidBack,
  modalRegistry, useModalRegistry,
  useFocusTrap,
  // ds2: the app-update reload waits while a note, a voice memo or a backup is open
  useUpdateHold, holdUpdateReload,
  // lw-data-13: a memo still recording lands its audio before the corpus loader's lazy-ask reload (index.html)
  beforeLazyReload, flushBeforeLazyReload,
  useHistorySync, suppressNextHistoryPush,
  useNavHistoryTracking,
  useNav,
  useSearch,
  useBibleStudies,
  useJournalMutations,
  useTapThrough,
  useReadingPositionNav,
  useAudioFollow,
  useSurprise,
  useTranslationLoader,
  useJournalMediaSweep,
  useRestoreGuard,
  useUnsavedNotesRestore,
  useReadTracker,
  useRailMode,
  useDomAnnotationSync,
  useKeyboardInset,
  useDocumentTitle,
  useTabTitleMemo,
  useLazyBundles,
  useDesktopKeyboard,
  useSharedPassageLink,
  useSharedSongsLink,
  useStorageInfo,
  formatBytes,
  // The recording sheet (bundle-d) asks for the same recovery the boot runs.
  recoverNativeMemos,
  StorageHealth,
  measureUserData, recordUserDataSample,
  DiagnosticLog,
  validateStorePayload, validateImportEnvelope, validateMediaRecord, isNewerBackup,
  // Data
  JournalHelpers,
  COLLECTIONS, COL_BY_KEY, COL_BY_CARD, COL_BY_LETTER_SC, COL_BY_INDEX_SC,
  COL_BY_READ_KEY, _NAV_ICONS, COL_NAV_ICON,
  READING_CHAIN,
  colLetters, colPreface, colLetterArr,
  LETTER_SCREEN_SET, _allBooks, _matthew, _studies,
  parseRefStr, splitCompoundRef, findBook, parseScriptureRef, resolveVerseText,
  findEntryContext, lookupVersesFromBooks,
  resolveVotLetter, isHiddenManna,
  votNoteVolLabel,
});

// ── Lent to bundle-d ────────────────────────────────────────────────────
// What bundle-d reads from here instead of carrying a second copy: the modules and names of LENT in tools/esbuild-lent.mjs
// (its test holds the two lists together). It loads after this file and reads them as it starts.
window.__lent = {
  // data/canon-books.js
  BIBLE_BOOKS,
  // data/scripture-resolution.js
  COLLECTIONS, COL_BY_KEY, COL_BY_LETTER_SC, COL_BY_READ_KEY, LETTER_SCREEN_SET, OWN_LETTER_COLS, READING_CHAIN, _boundaryShort, _matthew, colLetterArr, colPreface, editionBookId, findBook, splitCompoundRef,
  // hooks/use-modal-registry.js
  modalRegistry,
  // stores/app-flag-stores.js
  AboutSeenFlagStore, TourDoneFlagStore,
  // stores/idb-chunks.js
  PIECES_PER_TX, chunkOwner, commitNow, deleteValue, foldRows, getValue, isChunkKey, writeQueue, writeValue,
  // stores/journal-media-store.js
  JournalMediaStore,
  // utils/answers-retired.js
  answersRetiredPlace, isAnswersGroupKey,
  // utils/app-sections.js
  TABS, TAB_LABELS, TAB_ROOTS, barShown, litTab, sectionOf, tabTap,
  // utils/audio-track.js
  AUDIO_BIBLE_RELEASE_PREFIX, AUDIO_PLAYBACK_RATES, AUDIO_RATE_MAX, AUDIO_RATE_MIN, AUDIO_READERS, AUDIO_RESUME_END_FRACTION, AUDIO_RESUME_MIN_SEC, AUDIO_RESUME_REWIND_SEC, BIBLE_AUDIO_EDITIONS, SLEEP_REWIND_SEC, SONG_KEY_PREFIX, audioAssetUrl, audioReaderLabel, bibleAudioAssetUrl, bibleAudioEdition, bibleAudioOffered, bibleReleaseTagFor, bibleSyncEditionFor, bibleSyncGlobalFor, displayPartLabel, formatAudioRate, isSongId, isSongKey, isSongUrl, isVotAudioUrl, normalizeAudioRate, normalizeAudioTrack, queuePlace, queuePlaceOnPhone, recordedBookId, resolveBibleAudio, rewindAfter, songIdOfKey, upNextWord,
  // utils/backup-lock.js
  BACKUP_LOCK, backupLockBusy, canQueryBackupLock, withBackupLockIfFree, withBackupLockWithin,
  // utils/build-version.js
  fetchServerBuildVersion, getBuildVersion,
  // utils/device-word.js
  deviceCopy, deviceWord,
  // utils/focus-return.js
  FOCUSABLE_SELECTOR, focusHeading, focusPlace, isShown, offerFocusReturn, pageHeading, spotOf,
  // utils/fold-accents.js
  foldAccents, foldLower,
  // utils/import-validators.js
  findUnsafeKey, isKnownBackupPart, validateStorePayload, validateV3MediaMetadata,
  // utils/keep-line.js
  keepReadersLine,
  // utils/landing-mark.js
  clearLanding, landingRange, markLanding, scrollLandingIntoView,
  // utils/marked-forms.js
  formsToMark,
  // utils/metered-link.js
  _connection, bulkDownloadsOk, networkType,
  // utils/nav-handoff.js
  navHandoff,
  // utils/note-draft.js
  NOTE_DRAFT_DELAY_MS, clearNoteDraft, clearNoteDraftWhenSaved, noteDraftRecoverable, readNoteDraft, writeNoteDraft,
  // utils/passage-link.js
  PUBLIC_APP_URL, passageLinkFor,
  // utils/phone-text-scale.js
  phoneTextScale, seedTextScale,
  // utils/platform-bridge.js
  PlatformBridge,
  // utils/scroll-key.js
  scrollKeyForTabWith,
  // utils/scroll-place.js
  announceLanding, announcePlaced, atTextEnd, captureAnchor, placeTarget,
  // utils/song-votes-backup.js
  applyBackupMeta, readBackupMeta,
  // utils/toast.js
  TOAST_SAY_MS, hideToast, offerMs, showToast, showUndoToast,
  // utils/wait-notice.js
  noteDone, noteGaveUp, noteLoading,
  // utils/whats-new.js
  OPEN_EVENT, byDay, openWhatsNew,
};

// ── Service worker (W3) — web-only, gated by PlatformBridge ────────────
registerServiceWorker();
// ── "VOTReader was just updated." — once per new build, on any screen ──
// Unconditional and before any screen mounts: on the web this is the boot
// after the controllerchange reload; on Android the next cold start with a
// new APK. update-toast.test.js pins that nothing conditional sits here.
announceUpdateIfAny();
// ── Install as an app (ip1): keep Chromium's beforeinstallprompt from the first moment it fires; the card at a
// chapter's end (InstallCard) offers it once the reader has finished a chapter. Never in the APK.
if (typeof window !== 'undefined' && !(PlatformBridge && PlatformBridge.isAndroid)) attachInstallCapture(window);

// ── Memory-pressure trim signal (Android onTrimMemory → JS) ─────────────
// MainActivity.onTrimMemory calls window.__onTrimMemory on a moderate+ memory-
// pressure signal (background LRU states; BACKGROUND on Android 14+). The biggest in-heap wins live on the
// JS side, not in the native WebView resource cache — so purge the regenerable
// caches here: the journal media object-URL LRU, where each entry pins a decoded
// blob in heap, AND the Garden decoded-image cache (gap-garden-viewer-and-image-
// cache-4) — the app's single largest heap consumer (an Ultra-tier page is ~112
// MB), previously untouched by this signal. Garden lives in bundle-d, a separate
// esbuild entry from this bundle-b file, so it's reached via the window global
// _entry-d.js already publishes rather than a direct import (a direct import
// would bundle a SECOND copy of utils/garden.js with its own private cache
// state — not the one GardenView actually populated). Both purges are safe by
// construction (objectUrl re-creates from IDB on the next miss; a Garden page
// re-decodes from the HTTP/native disk cache — a cache drop, not data loss, in
// either case). Guarded so a purge error can never crash the app; a no-op on
// web/PWA (nothing calls it there) and a no-op if bundle-d was never loaded.
window.__onTrimMemory = function() {
  try { JournalMediaStore.releaseObjectUrls(); } catch (_e) { /* best-effort */ }
  try { if (typeof gardenClearCache !== 'undefined') gardenClearCache(); } catch (_e) { /* best-effort */ }
};
