/* ═══════════════════════════════════════════════════════════════════════
   backup-flow — the Settings backup flows: Export, Import, Verify a Backup
   and Clear All Personal Data. Cluster E (bundle-d since lz1), imported by
   ui/screens/SettingsScreen.jsx.
   ═══════════════════════════════════════════════════════════════════════

   These ~1,000 lines lived inside the SettingsScreen component, outside every
   coverage floor (the coverage `include` leaves ui/** out), while they are the
   readers' only way to save and restore their own data (v15-code-health-05,
   improvement sweep 2026-09-25). They moved here unchanged: createBackupFlow
   takes the React state the screen owns (the busy lock, the pending-reload
   flag and timer, the Verify row, the Import & Overwrite sheet) and returns
   the handlers the screen's rows call. The screen keeps the effects that must
   run on unmount (the pending reload, the stranded confirm) and the dialogs.

   The data plane stays where it was: utils/backup.js, backup-container.js,
   backup-android.js and backup-verify.js ride bundle-d and are reached here as
   the same window globals the screen used, so this file never bundles a second
   copy of withBackupLock's lock or the stores. The one import, backup-warn.js,
   is stateless. The warnings that already write their own DiagnosticLog line
   (integrity, Clear All's caches) keep console.warn, so nothing logs twice. */

import { backupWarn } from './backup-warn.js';
import { readable } from './backup.js';
import { storeNames } from './store-labels.js';
import { storesHoldNothing } from './phone-empty.js';
import { isSkippedWithSource } from './backup-related.js';
import { mergeBackup, backupStoresOf } from './backup-merge.js';
import { beginRestoreUndo, endRestoreUndo, MERGE_RESULT_KEY, MERGE_UNDO_DB, REPLACE_UNDO_LS_KEYS } from './merge-undo.js';
import { dayKey } from './day-words.js';
import { deviceCopy } from './device-word.js';
import { KEPT_SINCE_KEY } from '../stores/kept-step.js';
import { pagesMarked } from './hl-keys.js';
import { leaveAddress } from './opening.js';
import { RESTORE_INFLIGHT_KEY, newRestoreMarker } from './restore-marker.js';

// Set immediately before an import applies; removed only when the apply
// completes (or provably never started). A crash mid-restore leaves it behind,
// and useRestoreGuard turns that into a loud boot prompt. The key and the
// marker's versioned shape live in restore-marker.js (lw-data-25).

/**
 * lw-data-16: one restore's Undo record and its writes under ONE hold of the import lock (backup.js withImportLock, a
 * bundle-d global): the record before the first write (merge-undo.js beginRestoreUndo: a retry of the same file after a
 * try that did not finish keeps that try's copy), its outcome after the last. A refused lock writes neither.
 * @param {string[]} names @param {{ kind: 'merge' | 'replace', lsKeys?: readonly string[], file?: string | null, took?: string[] }} opts
 * @param {(rec: any) => void} onCopy @param {() => Promise<any>} apply
 * @returns {{ result: Promise<any>, copyFailed: () => boolean }}
 */
function _underImportLock(names, opts, onCopy, apply) {
  let copyFailed = false;
  const g = /** @type {any} */ (globalThis);
  const lock = typeof withImportLock === 'function' ? withImportLock : (/** @type {() => Promise<any>} */ op) => op();
  const result = lock(async () => {
    let rec;
    try { rec = await beginRestoreUndo(names, { idb: g.IDBAdapter, mediaStore: g.JournalMediaStore, join: g.DataSafety && g.DataSafety.mergeForRestore }, Date.now(), opts); }
    catch (e) { copyFailed = true; throw e; }
    onCopy(rec);
    let out;
    try { out = await apply(); }
    catch (e) { await endRestoreUndo(rec.id, 'failed').catch(() => {}); throw e; }
    await endRestoreUndo(rec.id, out && out.writeFailures > 0 ? 'failed' : 'landed').catch(() => {});
    return out;
  });
  return { result, copyFailed: () => copyFailed };
}

// The reader's "weekly copy off" choice, which Clear All keeps (vs3). Keep the literal
// in sync with WEEKLY_OFF_KEY in utils/data-safety.js (bundle-b; no import from here).
const WEEKLY_OFF_KEY = 'vot-weekly-copy-off';
// The website's analytics opt-out (index.html, ?nostats=1), which Clear All keeps too
// (data-rest-n3): a wipe for privacy must not start counting this browser again.
const NO_STATS_KEY = 'vot-no-stats';

// Android's native import refuses a v3 manifest over MAX_V3_MANIFEST_SIZE
// (16 MiB, StorageManager.kt). Warn at EXPORT time — while the data still
// lives on this device — once the manifest crosses 75% of that, so an
// unrestorable-on-phone backup is never first discovered on a wiped phone.
// ~12 MiB of typed JSON is implausible for one human; this is a tripwire.
const MANIFEST_WARN_BYTES = 12 * 1024 * 1024;
const MANIFEST_MAX_BYTES = 16 * 1024 * 1024;

// id-datasafe 281: the import cap, named once. A whole-file read past it (the legacy JSON
// path, Verify on the web) is refused, as StorageManager.kt's MAX_IMPORT_SIZE is on Android ('too_large').
const IMPORT_MAX_BYTES = 50 * 1024 * 1024;
const IMPORT_TOO_LARGE_TEXT = 'That file is too large (over 50 MB). A VOTReader backup is much smaller. Check that you picked the right one.';
// A File the page picked is a snapshot: if the file on disk changes after the pick, every read
// throws NotReadableError. On Windows that is what Chrome's own Mark-of-the-Web write does to a
// fresh download (it lands after the rename, later under load). The bytes are fine; reading
// again works. Never call that file corrupt.
const BACKUP_DAMAGED_TEXT = 'Couldn’t read this backup: the file is damaged or not complete. Try another copy.';
const NOT_BACKUP_TEXT = 'This file isn’t a VOTReader backup. Pick another one.';
/** A picked file no JSON came out of: a backup begins with "{", or with zeros where a copy failed. A photo, or the app's own
 *  notes saved as text, is no backup, and "damaged" told its reader his backup was. @param {string} text @param {string} [name] */
const unparsedText = (text, name) => (/^$|^\s*[{\0]/.test(text) || /\.votbak$/i.test(name || '') ? BACKUP_DAMAGED_TEXT : NOT_BACKUP_TEXT);
const FILE_CHANGED_TEXT = 'Couldn’t read this file. It may have changed or moved. Pick it again.';
const NOT_ALL = 'Not everything was deleted. The app reloads now; then try again.';
/** @param {any} e  @param {string} fallback */
const unreadableOr = (e, fallback) => (e && e.name === 'NotReadableError' ? FILE_CHANGED_TEXT : fallback);
const VERIFY_TOO_LARGE_TEXT = 'That file is too large to be a VOTReader backup (over 50 MB). Pick another one.';

/**
 * The toast after a backup is written. `problems` (ok:true, from
 * buildV3Manifest) names the stores whose newest change never reached disk —
 * a failed IDB put, or hydration still 'degraded'. The file itself is real and
 * complete apart from those, so the reader gets a count and a reason instead
 * of a flat "Backup saved." that overstates it or an abort that leaves them
 * with nothing (storage-backup-2 follow-up). The store ids stay in the console
 * warning backup.js already emits; a count is what the reader can act on.
 * Sticky (duration 0) whenever there is anything to read.
 * data-3: `unreadable` names the stores whose record is broken; the file holds everything
 * else, and the reader is told which part it lacks, in their words.
 * @param {string[]|undefined} problems
 * @param {boolean} nearLimit
 * @param {string[]} [unreadable]
 * @param {string} [did]  the words it starts with: a saved file's, or a sent one's
 * @param {number} [broken]  photos and voice notes the disk gave back broken
 * @returns {{ text: string, sticky: boolean }}
 */
export function _savedBackupToast(problems, nearLimit, unreadable, did = 'Backup saved', broken = 0) {
  const n = problems ? problems.length : 0;
  const lost = unreadable && unreadable.length
    ? ' without your ' + storeNames(unreadable) + deviceCopy(' (this phone couldn’t read ') + (unreadable.length === 1 ? 'it' : 'them') + '); everything else is in it'
    : '';
  const stale = n
    ? ', but ' + n + ' recent change' + (n === 1 ? '' : 's') + ' may be missing from it. Back up again in a moment'
    : '';
  const cut = broken ? ', but ' + _someMedia(broken) + ' couldn’t be read' : '';
  const limit = nearLimit
    // id-datasafe 158: this file restores; it is the NEXT export the 16 MiB gate refuses.
    ? ' This backup is good, but your data is close to the most one backup can hold (16 MB).'
    : '';
  return { text: did + lost + cut + stale + '.' + limit, sticky: !!(n || nearLimit || lost || cut) };
}

/**
 * The backup handlers, bound to the screen's state. Build one per render, as
 * the screen's inline closures were: every handler reads ctx at call time.
 *
 * @param {object} ctx
 * @param {{ current: boolean }} ctx.busyRef  Export / Import / Verify / Clear are mutually exclusive
 * @param {{ current: boolean }} ctx.reloadPendingRef  storage was replaced or wiped; a reload is owed
 * @param {{ current: number }} ctx.reloadTimerRef  the scheduled reload's timer id (0 when none)
 * @param {(busy: boolean) => void} ctx.setBusy  disables the backup rows
 * @param {(report: null | { message: string, level: 'ok' | 'warn' }) => void} ctx.setVerifyReport
 * @param {(message: string, details?: { date: string | null, summary: any, space: string, here?: any, sessionOnly?: boolean } | null) => Promise<boolean>} ctx.confirmImport  shows the Restore this backup? sheet and settles once, from any dismiss path
 * @param {any[]} ctx.diagnosticLog  the crash-log snapshot an export carries
 */
/** localStorage key: when this device last finished an export (Your Data shows it; in LS_SKIP_LIST). */
export const LAST_EXPORT_KEY = 'vot-last-export';

/**
 * lw-data-9: the result line for photos and voice notes a restore or merge could not save. With the disk full the
 * reader is told so and what to do: the same file again adds only what is missing (a Merge always; a Replace
 * writes the whole backup again).
 * @param {number} n @param {boolean} noRoom @param {'merge' | 'restore'} how @returns {string}
 */
export function _mediaNotSaved(n, noRoom, how) {
  const what = _someMedia(n);
  if (!noRoom) return what + ' couldn’t be saved';
  return what + deviceCopy(' couldn’t be saved because this phone’s storage is full. Free some space, then ')
    + (how === 'merge' ? 'restore the same file again and choose Add what is missing' : 'restore the same file again');
}

/** @param {number} n */
const _someMedia = (n) => (n === 1 ? '1 photo or voice note' : n + ' photos or voice notes');

/** The most a browser hands to another app in one share (Chrome's limit; Safari names none). */
const SHARE_MAX_BYTES = 50 * 1024 * 1024;

/** A backup as a file other apps accept. Chrome shares only the kinds of file it knows and refuses .votbak, .zip and
 *  .json (Galaxy S22, 2026-12-23), so the name ends in .txt; what is in it is the same. @param {BlobPart[]} parts */
const _shareFile = (parts) => new File(parts, `votreader-backup-${dayKey(new Date())}.votbak.txt`, { type: 'text/plain' });

/** Can a backup go straight to another app from here? The Android app saves to Google Drive from its own picker. */
export function canSendBackup() {
  if (typeof PlatformBridge !== 'undefined' && PlatformBridge && PlatformBridge.isAndroid) return false;
  try { return typeof navigator.share === 'function' && navigator.canShare({ files: [_shareFile(['x'])] }); } catch (_e) { return false; }
}

/** datasafe 10-05: stamp a finished export, for the "Last backup" line in Your Data. */
function _markExported() {
  try { localStorage.setItem(LAST_EXPORT_KEY, String(Date.now())); } catch (_e) { /* no storage: the line says never */ }
}

/** What an import or Clear All returns when it stopped before its first write to the library (W8). */
const NOTHING_WRITTEN = 'nothing-written';

/** How long Clear All waits for a user-data database to go (sweep v033: 3 s cut a slow phone short). */
const CRITICAL_DELETE_WAIT_MS = 30000;
/** How long it waits for a regenerable cache database. */
const CACHE_DELETE_WAIT_MS = 1000;
/** Reading time for "Clear did not finish. Reloading…" before the reload. */
const CLEAR_UNFINISHED_RELOAD_MS = 2500;

/** task-1720: a store's name as the restore toast says it ('vot-notes 3/5' -> '2 of 5 notes could not be restored'). */
const _STORE_WORDS = { 'vot-notes': 'notes', 'vot-annotations': 'highlights', 'vot-journal': 'journal entries', 'vot-links': 'links', 'vot-bookmarks': 'bookmarks' };

export function createBackupFlow(ctx) {
  const {
    busyRef: backupBusyRef, reloadPendingRef: backupReloadPendingRef, reloadTimerRef: backupReloadTimerRef,
    setBusy: setBackupBusy, setVerifyReport, confirmImport, diagnosticLog,
  } = ctx;
  /**
   * Reboot into the data that was just written, after `ms` of reading time.
   *
   * ONE SCHEDULER, TWO CALLERS — the import apply and clear-all-personal-data.
   * Both used to inline the same bare setTimeout, and a fix applied to only the
   * one someone had looked at would have left the other to be rediscovered.
   */
  const _scheduleBackupReload = (ms) => {
    backupReloadPendingRef.current = true;
    if (backupReloadTimerRef.current) window.clearTimeout(backupReloadTimerRef.current);
    backupReloadTimerRef.current = window.setTimeout(() => {
      backupReloadTimerRef.current = 0;
      backupReloadPendingRef.current = false;
      leaveAddress();
      window.location.reload();
    }, ms);
  };
  /**
   * Freeze the live writers from BEFORE storage is replaced (an import) or wiped
   * (Clear All) until the reload that reboots into it (v04-01 / v04-02,
   * improvement sweep 2026-09-22).
   *
   * The React state App persists is the PRE-import state, and nothing refreshes
   * it before the reload: a scroll, a tap or the reload's own pagehide used to
   * write it over the restored vot-state, and the 3-way merge then deleted the
   * restored readItems. So a union still inside the persist debounce window is
   * written FIRST (it lands before the import, which replaces it), then the sink
   * freezes. A wipe also raises the store write fence: any write after
   * deleteDatabase() recreates the database with what was still in memory.
   *
   * Lifted only when `operation` ends WITHOUT scheduling the reload (refused,
   * failed, cancelled) — the pending-reload ref is the same flag the unmount
   * effect above fires on — so a session that stays up keeps saving.
   *
   * W8 (sweep 2026-10-13): the OTHER open tabs are live writers too, and their
   * memory is the old library: their next save recreated a deleted database or
   * wrote the old copy over the import. They hear 'changing' before the first
   * write (they hold their saves) and 'changed' after it (they ask for a reload),
   * or 'unchanged' when `operation` returned NOTHING_WRITTEN (they save again).
   * A failed write still says 'changed': part of the import may have landed.
   *
   * @param {() => Promise<any>} operation
   * @param {{ fenceStores?: boolean }} [opts]
   */
  const _withLiveWritersFrozen = async (operation, opts) => {
    const fenceStores = !!(opts && opts.fenceStores);
    const w = /** @type {any} */ (window);
    const op = _announce('changing');
    if (typeof w.__flushPersistState === 'function') w.__flushPersistState();
    if (typeof w.__freezePersistState === 'function') w.__freezePersistState(true);
    if (fenceStores && typeof setStoreWriteFence === 'function') setStoreWriteFence(true);
    let result;
    try {
      result = await operation();
      return result;
    } finally {
      if (!backupReloadPendingRef.current) {
        if (fenceStores && typeof setStoreWriteFence === 'function') setStoreWriteFence(false);
        if (typeof w.__freezePersistState === 'function') w.__freezePersistState(false);
      }
      _announce(!backupReloadPendingRef.current && result === NOTHING_WRITTEN ? 'unchanged' : 'changed', op);
    }
  };
  /**
   * 'changing' returns the operation's id; the end names it (one page can run two: W8 round 3).
   * @param {'changing' | 'changed' | 'unchanged'} kind @param {string} [op] @returns {string | undefined}
   */
  const _announce = (kind, op) => {
    try { if (typeof announceLibraryChange === 'function') return announceLibraryChange(kind, op); } catch (_e) { /* best-effort: never blocks the operation */ }
    return undefined;
  };
  const _runBackupOperation = async (operation) => {
    if (backupBusyRef.current) return;
    backupBusyRef.current = true;
    backupReloadPendingRef.current = false;
    setBackupBusy(true);
    try { await operation(); }
    finally {
      // A completed import deliberately keeps the lock until its scheduled
      // reload. Re-enabling controls in that 0.6-5s window permits a second
      // picker/stream to start against data that is about to be torn down.
      if (!backupReloadPendingRef.current) {
        backupBusyRef.current = false;
        setBackupBusy(false);
      }
    }
  };
  // Export / Verify / Clear additionally hold the CROSS-TAB Web Lock the apply
  // paths take internally, so a second PWA tab can't export/verify/wipe against
  // a half-imported state. Import must NOT go through this wrapper — Web Locks
  // are not reentrant, and applyV3/applyImportPayload acquire the lock themselves.
  const _runLockedBackupOperation = (operation) => _runBackupOperation(async () => {
    try { await withBackupLock(operation); }
    catch (e) {
      if (/already in progress/.test(String(e && e.message))) {
        _showToast('Another tab is busy with a backup. Wait for it to finish, then try again.');
        return;
      }
      throw e;
    }
  });

  // ===== Personal-data export / import / clear =====
  const _collectVotKeys = () => {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('vot-') === 0) keys.push(k);
    }
    return keys;
  };
  // ════════════════════════════════════════════════════════════════
  // EXPORT v2 / IMPORT v1+v2 (W2.6)
  // ════════════════════════════════════════════════════════════════
  // Payload schema:
  //   {
  //     app: 'VOTReader',
  //     exportVersion: 2,                  (v1 backups have 1 or absent)
  //     exportDate: ISO,
  //     diagnosticLog: [...],
  //     data: {                            (v1+v2: LS boot-shim ONLY in v2;
  //                                         v1 had FULL state here)
  //       'vot-state': '<reduced JSON>',
  //     },
  //     stores: { ... },                   (v2 ONLY: IDB-backed stores)
  //     media: { id: { type, mime, ..., data: base64 } }  (v2 ONLY)
  //   }
  //
  // V1 client reading v2: walks `data` only — restores theme +
  // fontStyle, ignores unknown top-level keys (stores, media) per
  // its existing filter loop. User keeps boot-shim settings;
  // everything else lost. Documented limitation.
  //
  // V2 client reading v1: detects exportVersion !== 2, falls back to
  // parsing `data` values as JSON strings (the pre-W2 format) and
  // calling replaceAll on each store inline. Full restore.
  //
  // V2 client reading v3+ (future): walks `data` + `stores` + `media`
  // it knows about; ignores unknown top-level keys (forward compat).
  //
  // 4 user-facing toast sites replace the pre-W2.6 alert() calls
  // per [[consolidate-dont-duplicate]] via the showToast utility.

  const _TOAST_ID = 'vot-toast-info';
  // Its own id, not _TOAST_ID: the escape offer and the status toast can be
  // on screen at the same moment, and reusing one element would make the
  // offer overwrite whatever the export was telling the reader.
  const _ESCAPE_TOAST_ID = 'vot-toast-export-escape';
  // W10: a backup from a newer build was called "not a VOTReader backup", which
  // tells a reader holding a good backup to throw it away.
  const _envelopeRefusal = (parsed) => ((typeof isNewerBackup === 'function' && isNewerBackup(parsed))
    ? 'This backup was made by a newer version of VOTReader. Update the app, then try again.'
    : NOT_BACKUP_TEXT);
  // SEC1: route through textContent (opts.text), NOT innerHTML. Every caller here
  // passes a runtime-built status string (e.g. 'Import failed: ' + err.message,
  // 'could not read: ' + built.problems.join(', ')). None is trusted static markup,
  // so the innerHTML path was a latent stored-XSS shape (harmless today, but the
  // day a filename / journal title / file fragment is appended it becomes live).
  const _showToast = (msg, durationMs) => showToast({
    id: _TOAST_ID, className: 'vot-toast', text: msg, durationMs: durationMs == null ? 3500 : durationMs,
  });

  // The base64 codecs + the export-payload build + the import-apply data
  // plane live in utils/backup.js (extracted U14) so the export → wipe →
  // import → reload round-trip is testable end-to-end against the real
  // stores. This module owns the orchestration around them; SettingsScreen
  // owns only the rows, the dialogs and the React state it hands in.

  /**
   * Map from IDB store name to its store object + the method used to
   * apply replacement. `setAll` for stores with whole-collection
   * primitives, `set` for single-value stores (StateStore, etc.),
   * `replaceAll` otherwise.
   */
  const _exportableStores = () => {
    /** @type {Record<string, { store: any, method: string }>} */
    const stores = {
    'vot-annotations':         { store: AnnotationStore,      method: 'replaceAll' },
    'vot-notes':               { store: NoteStore,            method: 'replaceAll' },
    'vot-bookmarks':           { store: BookmarkStore,        method: 'replaceAll' },
    'vot-links':               { store: LinkStore,            method: 'replaceAll' },
    'vot-reading-plans':       { store: ReadingPlanStore,     method: 'replaceAll' },
    'vot-notebooks':           { store: NotebookStore,        method: 'replaceAll' },
    'vot-journal':             { store: JournalStore,         method: 'replaceAll' },
    'vot-journal-notebooks':   { store: JournalNotebookStore, method: 'replaceAll' },
    'vot-journal-stats':       { store: JournalStatsStore,    method: 'replaceAll' },
    'vot-reading-streak':      { store: ReadingStreakStore,   method: 'replaceAll' },
    'vot-reading-stats':       { store: ReadingStatsStore,    method: 'replaceAll' },
    'vot-garden-pos':          { store: GardenPosStore,       method: 'replaceAll' },
    'vot-recent-nav':          { store: RecentNavStore,       method: 'replaceAll' },
    'vot-history':             { store: HistoryStore,         method: 'setAll' },
    'vot-prophecy-cards':      { store: ProphecyCardsStore,   method: 'setAll' },
    'vot-home-order':          { store: HomeOrderStore,       method: 'set' },
    'vot-library-order':       { store: LibraryOrderStore,    method: 'set' },
    'vot-note-default':        { store: NoteDefaultStore,     method: 'replaceAll' },
    'vot-state':               { store: StateStore,           method: 'set' },
    };

    // AudioLibraryStore belongs to bundle-b. Resolve its runtime bridge only
    // when that bundle is present, so isolated UI/admin harnesses remain safe.
    const audioLibraryStore = /** @type {any} */ (globalThis).AudioLibraryStore;
    // Its record also carries songKept, the ids of the songs kept on this phone. The songs' BYTES (the
    // offline-songs store) are never exported: they can run to gigabytes and come back from the song sites,
    // so a restore offers "Download your N songs again" instead (user-data-parity.test.js pins the exemption).
    if (audioLibraryStore) {
      stores['vot-audio-library'] = { store: audioLibraryStore, method: 'replaceAll' };
    }
    // Same bundle, same guard — where the reader is inside each recording.
    const audioPositionsStore = /** @type {any} */ (globalThis).AudioPositionsStore;
    if (audioPositionsStore) {
      stores['vot-audio-positions'] = { store: audioPositionsStore, method: 'replaceAll' };
    }
    return stores;
  };
  /**
   * Boolean flag stores keyed by IDB store name. Imported via set()
   * when value is truthy; clear() otherwise.
   */
  const _flagStores = () => ({
    'vot-welcomed':              WelcomedFlagStore,
    'vot-about-seen':            AboutSeenFlagStore,
    'vot-garden-warning-acked':  GardenWarningFlagStore,
    // [D2]: the fourth flag has always existed (IDB v7) and was the only one
    // the backup skipped, so a restore re-pitched the annotation coach-mark
    // at a reader who had dismissed it.
    'vot-ann-hint-dismissed':    AnnHintDismissedFlagStore,
    // review-tutorial: "Show me around" done/skipped/never — carried so a restore does not re-pitch the strip.
    'vot-tour-done':             TourDoneFlagStore,
  });

  // Web export uses the v3 STREAMING container (GB-scale — never holds the whole
  // payload in memory; one blob at a time). Android keeps the proven v2 path
  // until its native streaming lands (P3), so the only-backup mechanism is never
  // broken mid-port. BACKUP-STREAMING-PLAN.txt.
  // id-datasafe 242: the start and end both export paths share (only the container write
  // differs). Prepare shows 'Getting your backup ready…', flushes, builds the manifest and refuses
  // what must not be written (a read that threw, an index over the restore limit), toasting
  // why; it answers the build, or null when the export stops here.
  /** lw-engine-17d: the saved library was refused at open (a full phone) and has not opened since. A broken record
   *  (the unreadable route) or a newer app's database (VersionError) also refuses a read, and keeps its own export. */
  const _libraryNotOpened = () => {
    const sh = /** @type {any} */ (globalThis).StorageHealth;
    if (!sh || typeof sh.storeOpenRefused !== 'function' || typeof sh.getReport !== 'function') return false;
    const rep = sh.getReport();
    if (!rep || !rep.storesDegraded || rep.versionTooNew) return false;
    if (typeof sh.getStoresUnreadable === 'function' && sh.getStoresUnreadable().length) return false;
    return !!sh.storeOpenRefused();
  };
  const _prepareV3Export = async () => {
    _showToast('Getting your backup ready…', 0);
    // U1 + persist-debounce race closer: a vot-state union still inside
    // usePersistedState's 250ms debounce window has NOT initiated a
    // StateStore.set, so the whenSaved() barrier inside buildV3Manifest
    // cannot cover it — it would be missing from the ONLY backup. Flush it
    // synchronously FIRST (no-op when nothing is pending; bridge owned by
    // usePersistedState, contract 5); the barrier then awaits the flushed
    // write before the manifest reads vot-state from IDB.
    if (typeof window.__flushPersistState === 'function') window.__flushPersistState();
    const built = await buildV3Manifest({
      libraryNotOpened: _libraryNotOpened(),
      storesMap: _exportableStores(),
      flagMap: _flagStores(),
      idbAdapter: IDBAdapter,
      mediaStore: JournalMediaStore,
      diagnosticLog: diagnosticLog,
    });
    if (!built.ok) {
      hideToast(_TOAST_ID);
      // buildV3Manifest fails LOUD (U6) only on a store or media read that
      // THREW — those bytes really are absent, so abort rather than write a
      // misleading, incomplete backup. A store that merely could not save its
      // newest change still exports and comes back on built.problems below;
      // refusing there would strand the reader in the one state the app tells
      // them to export. (No media-limit case: v3 streams, so no size cap.)
      // lw-engine-17: the saved library never opened (a full phone): retrying the tap cannot help, and the store
      // names mean nothing to a reader. Say why, and what does help.
      const sh = /** @type {any} */ (globalThis).StorageHealth;
      const rep = sh && typeof sh.getReport === 'function' ? sh.getReport() : null;
      if (built.reason === 'read-failure' && rep && rep.storesDegraded) {
        const refused = typeof sh.storeOpenRefused === 'function' && sh.storeOpenRefused();
        _showToast('Your data hasn’t loaded yet, so it can’t be backed up. ' + (refused
          ? deviceCopy('Free some space, then close the app and open it again.')
          : 'Try again in a moment.'));
        return null;
      }
      _showToast(deviceCopy('No backup was saved: this phone couldn’t read your ' + storeNames(built.problems) + '. Try again. If it happens again, the phone’s storage may be failing.'));
      return null;
    }
    if (built.manifestBytes > MANIFEST_MAX_BYTES) {
      hideToast(_TOAST_ID);
      _showToast('No backup was saved: you have more than one backup can hold (16 MB). Clear your history or delete notes you no longer need, then try again.', 0);
      return null;
    }
    return built;
  };
  /** The written file: mark the export and say what it holds (problems, the limit note).
   *  @returns {true | 'session' | 'partial'}  'session' (lw-engine-19): the file holds this session's additions only, not
   *  the library; 'partial' (lw-data-18): it lacks part of the library (unreadable photos/voice notes or stores, or
   *  recent changes that had not reached the disk). Only `true` is the whole library. */
  /** @param {any} built @param {string} [did] */
  const _finishV3Export = (built, did) => {
    hideToast(_TOAST_ID);
    // lw-engine-17d: the library never opened, so the file holds this session's additions only: say so, and how they
    // go back. It is not a backup of the library, so the backup reminders are not reset by it.
    if (built.sessionOnly && built.sessionOnly.length) {
      // lw-engine-20: never called a saved backup (lw-engine-19): the library on this phone is not in it.
      _showToast('This is not a full backup. Your saved data couldn’t open, so only what you added since you opened the app is in it. Once your data opens, restore this file and choose Add what is missing.', 0);
      return 'session';
    }
    // lw-engine-19 (review LOW 4): a file without the journal's photos and voice notes (they could not be read) is not
    // the whole backup either, so it leaves the backup reminders running; the toast names what it lacks.
    if (!(Array.isArray(built.unreadable) && built.unreadable.includes('journal media'))) _markExported();
    const saved = _savedBackupToast(built.problems, built.manifestBytes > MANIFEST_WARN_BYTES, built.unreadable, did, built.broken);
    if (saved.sticky) _showToast(saved.text, 0); else _showToast(saved.text);
    const lacks = built.broken || (Array.isArray(built.unreadable) && built.unreadable.length > 0) || (Array.isArray(built.problems) && built.problems.length > 0);
    return lacks ? 'partial' : true;
  };

  const _exportV3Web = async () => {
    try {
      const built = await _prepareV3Export();
      if (!built) return;
      const stamp = dayKey(new Date());
      const filename = `votreader-backup-${stamp}.votbak`;
      // The destination picker takes over the screen; drop the "Preparing…" toast.
      hideToast(_TOAST_ID);
      // A save picker that NEVER settles leaves the reader with nothing on
      // screen and no way forward — measured at 30 s and still going, on a
      // fresh headless-Chromium profile, under a real trusted click. The
      // bridge offers an escape once the picker has gone unanswered for
      // PICKER_SLOW_MS; this puts that offer on screen.
      //
      // "NOTHING ON SCREEN" IS LITERAL, AND IT IS WHY THIS TOAST IS NOT
      // DECORATION. Measured on a real Chromium during a stuck export: the
      // "Getting your backup ready…" toast is at `opacity: 0` — hideToast() fires on
      // the line above and leaves the faded node in the DOM — so the reader
      // has no status, no spinner, no error and no progress. THIS TOAST IS
      // THE ENTIRE UI OF THAT STATE. Do not later "simplify" the offer into a
      // spinner or a status line: there is no other pixel to fall back on,
      // and a spinner would replace the only thing the reader can act on with
      // something they can only watch.
      //
      // The wording is deliberately NOT error recovery. WebKit has never
      // shipped the File System Access API, so a download IS how every iOS
      // reader saves their backup, every time — "the usual way" is the plain
      // truth for a large part of the flock, and framing it as a failure would
      // make the ordinary path read as a broken one. It says "the file"
      // because the reader is being offered a thing they recognise, not a
      // mechanism (owner's wording; never "fallback"). It also does not claim
      // the dialog failed to open: from here nobody can know whether it opened
      // and the reader is still reading it, so it says only what is true in
      // both cases.
      const sink = await PlatformBridge.openExportSink(filename, {
        onSlow: (saveTheUsualWay) => {
          showToast({
            id: _ESCAPE_TOAST_ID,
            className: 'vot-toast vot-toast-action',
            // SEC-2: TRUSTED STATIC markup, no interpolation — the same shape
            // as the tab-close undo toast (hooks/use-tab-actions.js).
            html: 'Choose where to save the backup. <button type="button" class="vot-escape-btn">Save it to Downloads instead</button>',
            durationMs: 0,
          });
          const el = typeof document !== 'undefined' ? document.getElementById(_ESCAPE_TOAST_ID) : null;
          const btn = el && el.querySelector('.vot-escape-btn');
          if (btn) btn.addEventListener('click', saveTheUsualWay, { once: true });
        },
      });
      // Whichever path claimed the export, the offer is stale the moment the
      // sink resolves — including on cancel, where leaving it up would invite a
      // tap that the bridge would (correctly) ignore.
      hideToast(_ESCAPE_TOAST_ID);
      if (!sink) return; // user cancelled the picker — stay quiet
      _showToast('Saving backup…', 0);
      try {
        // Stream the container to the sink: only one media blob is in memory at
        // any moment, so this scales to whatever the device can store.
        await writeContainer(built.manifest, built.mediaEntries, sink.write);
        await sink.close();
        const down = /** @type {any} */ (sink).kind === 'download';   // no picker asked him where, so the toast says it
        const done = _finishV3Export(built, down ? 'Backup saved in Downloads' : undefined);
        // lw-data-18: a browser download's close() only starts it; nobody here learns whether it finished.
        return done === true && down ? 'download' : done;
      } catch (e) {
        hideToast(_TOAST_ID);
        backupWarn('export write failed', e);
        // BAK5: discard the partial write so no truncated .votbak is left behind.
        try { await sink.abort?.(); } catch (_e) { /* best-effort cleanup */ }
        _showToast('Couldn’t save the backup. Try again.');
      }
    } catch (e) {
      backupWarn('export failed', e);
      hideToast(_TOAST_ID);
      // The escape offer survives a throw out of the await above; nothing else
      // takes it down on that path.
      hideToast(_ESCAPE_TOAST_ID);
      // Wave-0: dropped the "See console for details." dev-speak — the detail
      // is in console.warn above; the user gets the actionable version.
      _showToast('Couldn’t save the backup. Try again.');
    }
  };

  // Android export uses the v3 STREAMING container via the native chunked bridge
  // (Android streams natively rather than via the web codec — see backup-container.js /
  // StorageManager.kt; native owns the framing). buildV3Manifest is SHARED with
  // the web path; only the container WRITE differs. Peak memory is one 512 KB
  // bridge slice, so this scales to whatever the device can store. The streaming
  // loop itself lives in utils/backup-android.js (runV3AndroidExport — TEST-1).
  // BACKUP-STREAMING-PLAN P3.
  const _exportV3Android = async () => {
    try {
      const built = await _prepareV3Export();
      if (!built) return;
      const stamp = dayKey(new Date());
      const filename = `votreader-backup-${stamp}.votbak`;
      // The destination picker takes over the screen; drop the "Preparing…" toast.
      hideToast(_TOAST_ID);
      // 1. SAF destination picker (async). Install the ready callback BEFORE launch.
      const ready = await new Promise((resolve) => {
        window.__onV3ExportReady = (status) => { window.__onV3ExportReady = null; resolve(status); };
        PlatformBridge.v3ExportOpen(filename);
      });
      if (ready === 'cancelled') {                       // user dismissed the picker
        // lw-engine-18 (vot_play36, 0 KB free): the picker could not create the file (No space left on device) and
        // handed back no file, which reads the same as a dismissed picker. On a nearly full phone say so, and what helps.
        const sh = /** @type {any} */ (globalThis).StorageHealth;
        if (sh && typeof sh.diskNearlyFull === 'function' && sh.diskNearlyFull()) {
          _showToast('No backup was saved. If you tapped Save, there was no room for the file. Free some space or choose Google Drive, then tap Back up now again.', 0);
        }
        return;
      }
      if (ready !== 'ok') throw new Error('picker: ' + ready);
      _showToast('Saving backup…', 0);
      // Stream the v3 container through the native bridge: the manifest frame,
      // then each media blob in <=512 KB base64 slices, then commit. On any
      // failure the driver aborts the open sink (v3ExportFinish(false)) so no
      // truncated, misleading backup survives (utils/backup-android.js — TEST-1).
      let lastPct = -1;
      await runV3AndroidExport({
        bridge: PlatformBridge,
        manifestJson: JSON.stringify(built.manifest),
        mediaEntries: built.mediaEntries,
        // id-datasafe 155: a long media stream said nothing until it ended. Name the share
        // written, at most once per whole percent (each toast call repaints).
        onProgress: (done, total) => {
          const pct = total > 0 ? Math.floor((done / total) * 100) : 100;
          if (pct === lastPct) return;
          lastPct = pct;
          _showToast('Saving backup… ' + pct + '%', 0);
        },
      });
      return _finishV3Export(built);
    } catch (e) {
      backupWarn('android v3 export failed', e);
      hideToast(_TOAST_ID);
      _showToast('Couldn’t save the backup. Try again.');
    }
  };

  const exportPersonalData = async () => {
    // Both platforms now write the v3 STREAMING container (.votbak). Web streams
    // via openExportSink + writeContainer; Android via the native chunked bridge.
    // (The v2 writer lives in utils/backup-v2.fixture.js since data-8: the tests make legacy backups with it
    // for the v2 import path, and no build ships it.)
    // true once the backup file is written; false when it was cancelled or failed (the wipe dialog says which).
    // lw-engine-19: 'session' when the file holds only this session's additions (the library could not open). It is
    // truthy, so a caller that gates a destructive step compares with === true: that file is not the library's backup.
    // lw-data-18: 'partial' when it lacks part of the library; 'download' when it went to a browser download that
    // nobody can confirm finished. Neither is `true`.
    const saved = PlatformBridge.isAndroid ? await _exportV3Android() : await _exportV3Web();
    return saved === true || saved === 'session' || saved === 'partial' || saved === 'download' ? saved : false;
  };

  /** The same backup, handed to an app the reader picks (his email, his Drive), so a copy leaves this phone in one step. */
  const sendPersonalData = async () => {
    try {
      const built = await _prepareV3Export();
      if (!built) return;
      // Each piece goes into a Blob of its own, which the browser may keep on disk: never the whole backup in memory.
      /** @type {Blob[]} */ const parts = [];
      let size = 0;
      await writeContainer(built.manifest, built.mediaEntries, (/** @type {any} */ chunk) => {
        size += chunk.length;
        if (size <= SHARE_MAX_BYTES) parts.push(new Blob([chunk]));
      });
      hideToast(_TOAST_ID);
      if (size > SHARE_MAX_BYTES) {
        _showToast('With its photos and voice notes this backup is ' + Math.round(size / 1048576) + ' MB, too big to send from here. Tap Back up now, then send the file from where you saved it.', 0);
        return;
      }
      const file = _shareFile(parts);
      /** @param {boolean} late  the tap is used up, so a refusal offers another */
      const send = async (late) => {
        try {
          await navigator.share({ files: [file] });
          _finishV3Export(built, 'Your backup went to the app you chose');
        } catch (e) {
          const name = e && /** @type {any} */ (e).name;
          if (name === 'AbortError') return; // closed without choosing
          backupWarn('send failed', e);
          if (name !== 'NotAllowedError' || !late) { _showToast('Couldn’t send the backup. Tap Back up now, then send the file from where you saved it.'); return; }
          // The browser opens its share sheet only soon after a tap, and a big backup takes longer than that to make.
          showToast({ id: _ESCAPE_TOAST_ID, className: 'vot-toast vot-toast-action', durationMs: 0,
            html: 'Your backup is ready. <button type="button" class="vot-escape-btn">Send it</button>' });
          const el = document.getElementById(_ESCAPE_TOAST_ID);
          const btn = el && el.querySelector('.vot-escape-btn');
          if (btn) btn.addEventListener('click', () => { hideToast(_ESCAPE_TOAST_ID); send(false); }, { once: true });
        }
      };
      await send(true);
    } catch (e) {
      backupWarn('send failed', e);
      hideToast(_TOAST_ID);
      _showToast('Couldn’t make the backup. Try again.');
    }
  };

  const importPersonalData = async () => {
    // Shared import tail: confirm dialog + degraded-store guard + apply + result
    // toast + reload. `parsed` is the v2 JSON payload OR the v3 manifest (same
    // envelope shape); applyFn(storesMap, flagMap) → { importFailures,
    // writeFailures, skippedStores }. ONE source of truth for both formats.
    /** data-2: what this phone holds now, counted the way the file is, for the confirm sheet (display only; null when unreadable). */
    const _hereSummary = async () => {
      try {
        /** @type {Record<string, any>} */ const stores = {};
        for (const name of Object.keys(_exportableStores())) {
          const v = await IDBAdapter.get(name, 'v');
          if (v !== undefined) stores[name] = v;
        }
        const ids = typeof JournalMediaStore !== 'undefined' && typeof JournalMediaStore.allIds === 'function' ? await JournalMediaStore.allIds() : [];
        return { ...summarizeBackupManifest({ exportVersion: 3, stores, media: (ids || []).map(() => ({})) }), nothingMade: !(ids || []).length && storesHoldNothing(stores) };
      } catch (_e) { return null; }
    };

    /** lw-data-1: "212 notes", "3 photos and voice notes", for the Replace result sheet; [] when it cannot be counted. */
    const _mediaWords = (/** @type {number} */ k) => (k ? [k + (k === 1 ? ' photo or voice note' : ' photos and voice notes')] : []);
    /** @param {Record<string, any>} pre the copy's parts (null where none) @param {number} mediaCount @returns {string[]} */
    const _kindsOf = (pre, mediaCount) => {
      try {
        /** @type {Record<string, any>} */ const stores = {};
        for (const k of Object.keys(pre || {})) if (pre[k] !== null && pre[k] !== undefined) stores[k] = pre[k];
        return describeBackupKinds(summarizeBackupManifest({ exportVersion: 3, stores, media: [] })).concat(_mediaWords(mediaCount));
      } catch (_e) { return []; }
    };
    /** data-4: the result line for parts a newer build made, which no restore path writes; null when there are none. */
    /** @param {any} parsed @returns {string|null} */
    const _newerPartsProblem = (parsed) => {
      let n = 0;
      try { n = (summarizeBackupManifest(parsed).newerParts || []).length; } catch (_e) { n = 0; }
      return n ? `${n} part${n > 1 ? 's' : ''} made by a newer version of VOTReader ${n > 1 ? 'were' : 'was'} left out` : null;
    };
    /** @param {any} parsed @returns {string[]} */
    const _kindsOfFile = (parsed) => {
      try { const s = summarizeBackupManifest(parsed); return describeBackupKinds(s).concat(_mediaWords(s.mediaCount || 0)); } catch (_e) { return []; }
    };

    /** @param {any} parsed @param {(storesMap: any, flagMap: any, merge?: any) => Promise<any>} applyFn @param {() => string} [getIntegrity] @param {Blob} [file] the one he picked */
    const _confirmDegradeApplyReload = async (parsed, applyFn, getIntegrity, file) => {
      const dateLabel = parsed.exportDate ? new Date(parsed.exportDate).toLocaleString() : 'an unknown date';
      // Summarize what's about to land for the confirm dialog: the text the sheet shows when its counts could not
      // be built. data-7: it names the kinds the counts sheet and Verify name (it named annotated keys, bookmarks
      // and journal entries only), counted by the same summary.
      // Counted once: the same summary feeds this text and the sheet's counts below.
      /** @type {ReturnType<typeof summarizeBackupManifest> | null} */
      let fileSummary = null;
      try { fileSummary = summarizeBackupManifest(parsed); } catch (_e) { fileSummary = null; }
      /** @type {string[]} */
      let summaryParts = [];
      try {
        if (!fileSummary) throw new Error('no summary');
        summaryParts = describeBackupKinds(fileSummary);
        if (fileSummary.mediaCount) summaryParts.push(fileSummary.mediaCount + (fileSummary.mediaCount === 1 ? ' photo or voice note' : ' photos and voice notes'));
      } catch (_e) {
        // The summary could not be built (or its words are missing): fall back to the sentence this text carried
        // before it shared the summary, read straight off the stores block, rather than naming nothing.
        summaryParts = [];
        try {
          if (parsed.stores && typeof parsed.stores === 'object') {
            const annData = parsed.stores['vot-annotations'];
            const annKeys = annData && typeof annData === 'object' ? Object.keys(annData).length : 0;
            const bkms = pagesMarked(parsed.stores['vot-bookmarks']).size;
            const jrn = parsed.stores['vot-journal'] && Array.isArray(parsed.stores['vot-journal'].list)
              ? parsed.stores['vot-journal'].list.length : 0;
            if (annKeys) summaryParts.push(`${annKeys} marked passages`);
            if (bkms) summaryParts.push(`${bkms} bookmarks`);
            if (jrn) summaryParts.push(`${jrn} journal entries`);
          }
          const mediaCount = Array.isArray(parsed.media) ? parsed.media.length
            : (parsed.media && typeof parsed.media === 'object' ? Object.keys(parsed.media).length : 0);
          if (mediaCount) summaryParts.push(`${mediaCount} photos and voice notes`);
        } catch (_e2) { summaryParts = []; }
      }
      const summary = summaryParts.length ? ` It holds ${summaryParts.join(', ')}.` : '';

      // Soft, advisory free-space heads-up (P4). v3 streaming is uncapped, so a huge
      // backup is no longer refused; instead warn (don't block) if its media likely
      // won't fit in the device's remaining IDB budget. Best-effort: navigator.storage
      // .estimate is Chromium-61+; a v3 manifest carries each
      // blob's `size`, so the total is exact. ADVISORY — a real write failure is still
      // caught (S3). Absent on a v2 legacy payload (media is base64, no size array).
      let spaceNote = '';
      try {
        const mediaTotal = Array.isArray(parsed.media)
          ? parsed.media.reduce((s, m) => s + (m && typeof m.size === 'number' ? m.size : 0), 0) : 0;
        if (mediaTotal > 0 && navigator.storage && typeof navigator.storage.estimate === 'function') {
          // Chrome that has cleared the site under the open page never answers this until it is started again: the restore goes on without the note.
          spaceNote = formatImportSpaceWarning(mediaTotal, await Promise.race([navigator.storage.estimate(), new Promise((r) => { setTimeout(r, 2000, null); })]));
        }
      } catch (_e) { /* advisory only — never blocks the import */ }

      // Wave-0: this was the app's last native window.confirm — a blocking
      // dialog with no styling, no registry registration (Back navigated
      // underneath it), and browser chrome. Replaced with the same in-app
      // sheet pattern as the type-DELETE wipe dialog. The destructive
      // semantics are KEPT, not weakened: nothing is applied until the user
      // explicitly taps "Import & Overwrite"; Cancel / Back / Escape all
      // dismiss without touching data.
      // Show the sheet and AWAIT the user's decision. Resolving happens via
      // _settleImportConfirm from every dismiss path — so this async function
      // (and therefore the caller's finally, which closes the native import
      // stream on Android) does not complete until the import truly settles.
      // WS3 settings (st-restore): the sheet also gets what the file holds, to show it as counts. Display only.
      /** @type {{ date: string | null, summary: any, space: string, here?: any, sessionOnly?: boolean } | null} */
      let details = null;
      try { details = fileSummary ? { date: parsed.exportDate || null, summary: fileSummary, space: spaceNote, here: await _hereSummary() } : null; } catch (_e) { details = null; }
      // lw-engine-19: the sheet must know a session-only file even when it could not count it (Merge only).
      if (Array.isArray(parsed && parsed.sessionOnly) && parsed.sessionOnly.length) details = { date: parsed.exportDate || null, summary: null, space: spaceNote, ...(details || {}), sessionOnly: true };
      const confirmed = await confirmImport(
        `Restore the backup from ${dateLabel}? What it holds takes the place of what you have here. Anything it does not hold stays as it is.${summary}${spaceNote} When it is done you can still undo it.`,
        details,
      );
      if (!confirmed) return;                       // Cancel / backdrop / Back / Escape
      // lw-engine-19 (review MED 2): a file of one session's additions has the rest of the library at its defaults, so
      // Replace with it would empty the library. The sheet offers Merge only; this holds the line for any other caller.
      if (confirmed !== 'merge' && Array.isArray(parsed && parsed.sessionOnly) && parsed.sessionOnly.length) {
        _showToast('This is not a full backup, so it can’t replace what you have. Restore it again and choose Add what is missing. Nothing was changed.', 0);
        return;
      }
      // On an iPhone the app may have been in the background since the file was picked, and then the file can no longer be
      // read (storage-door.js): nothing is touched for a restore that could not bring its photos.
      if (file) {
        try { await file.slice(0, 1).arrayBuffer(); }
        catch (e) { backupWarn('the picked file is gone', e); _showToast(FILE_CHANGED_TEXT); return; }
      }
      // ORDER-merge (Corbin 11-28): the sheet's gold answer adds the file to what is here; Replace is today's restore.
      if (confirmed === 'merge') { await _withLiveWritersFrozen(() => _applyConfirmedMerge(parsed, applyFn, getIntegrity)); return; }
      // v04-01: the stale pre-import state must not be written over the restore.
      await _withLiveWritersFrozen(() => _applyConfirmedImport(parsed, applyFn, getIntegrity));
    };

    // Why a restore may not begin now, said to the reader; before any write.
    /** @param {Record<string, any>} storesMap @param {Record<string, any>} flagMap */
    const _refusedNow = (storesMap, flagMap) => {
      // Pending and degraded stores queue mutations in memory instead of
      // durably saving them. Import only after every store is loaded.
      const unread = Object.values(storesMap).some(({ store }) => store.getState() !== 'loaded')
        || Object.values(flagMap).some((s) => s.getState() !== 'loaded');
      // W8: another tab changed (or is changing) the library under this one, so this tab's
      // writes are held (utils/other-tabs.js): an import here would land nothing and still
      // say "Import complete". A reload shows the library as it is.
      if (!unread && !(typeof heldByOtherTab === 'function' && heldByOtherTab())) return false;
      hideToast(_TOAST_ID);
      _showToast(unread ? deviceCopy('This phone’s storage didn’t answer. Try again in a moment.') : 'Your data was changed in another tab. Reload this tab, then try again.');
      return true;
    };

    // The post-confirm tail of an import: progress toast → degraded-store
    // guard → apply → result toast → reload. Runs ONLY from the confirm
    // sheet's "Import & Overwrite" button. `getIntegrity` (optional) is read
    // AFTER applyFn resolves — the Android v3 trailing CRC is only known once
    // every frame is consumed — and anything other than ok/absent joins the
    // completion problems.
    const _applyConfirmedImport = async (parsed, applyFn, getIntegrity) => {
      _showToast('Restoring…', 0);

      const storesMap = _exportableStores();
      const flagMap = _flagStores();

      if (_refusedNow(storesMap, flagMap)) return NOTHING_WRITTEN;

      // lw-data-1 (audit data-2): Replace gets Merge's Undo. Every part and flag a restore can write, the localStorage
      // keys it rewrites, the Liked Songs and the media ids, as they are now, kept BEFORE the first write (this
      // session's own saves landed first, so the copy is the whole truth). No copy, no replace.
      // lw-data-16: the copy is written under the import lock, inside _underImportLock (merge-undo.js beginRestoreUndo);
      // a retry of the same file after a try that did not finish keeps that try's copy.
      let undoToken = '';
      /** @type {string[]} */ let wasKinds = [];
      try {
        const waits = Object.values(storesMap).map(({ store }) => store)
          .concat(Object.values(flagMap))
          .map((s) => (typeof s.whenSaved === 'function' ? s.whenSaved() : true));
        const settled = await Promise.all(waits);
        if (settled.some((r) => r === false)) throw new Error('store write failed before replace');
      } catch (e) {
        backupWarn('replace: undo copy failed', e);
        hideToast(_TOAST_ID);
        _showToast('Nothing was replaced: there was no room for the copy that lets you undo it. Free some space, then try again.');
        return NOTHING_WRITTEN;
      }
      /** @param {boolean} failed @param {Record<string, any>} [extra] */
      const _leaveResult = (failed, extra) => {
        const note = { kind: 'replace', token: undoToken, at: Date.now(), failed: !!failed, was: wasKinds, ...(extra || {}) };
        try { localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify(note)); } catch (_e) { /* no sheet: the restore stands */ }
        if (!failed) void endRestoreUndo(undoToken, 'landed', note).catch(() => { /* the note alone */ });
      };

      let kept = false;
      // data-2: keep the library as it is now before the first write: the snapshot the import's
      // reload takes would otherwise be today's only copy, and this one would be pruned for it.
      if (typeof DataSafety !== 'undefined' && typeof DataSafety.savePreImport === 'function') {
        try { kept = await DataSafety.savePreImport(); } catch (_e) { /* best effort: the import goes on */ }
      }

      // Restore-inflight marker: set BEFORE the first mutation, removed only on
      // completion. If the process dies anywhere inside applyFn (crash, kill,
      // power loss) the marker survives and useRestoreGuard warns on next boot.
      // A handled failure below leaves it SET on purpose — writeFailures means
      // data did not durably land, and an unknown throw may have part-applied.
      let restoreMarker = /** @type {{ previous: string | null, token: string } | null} */ (null);
      try {
        restoreMarker = {
          previous: localStorage.getItem(RESTORE_INFLIGHT_KEY),
          token: newRestoreMarker('restore'),
        };
        localStorage.setItem(RESTORE_INFLIGHT_KEY, restoreMarker.token);
      } catch (_e) { restoreMarker = null; /* privacy mode */ }

      // Apply + WAIT for every write to durably land before reloading (U1
      // barrier). applyFn SKIPS any section that fails shape validation so a
      // corrupt section can't overwrite good data.
      let applied;
      const undoNames = Object.keys(storesMap).concat(Object.keys(flagMap));
      const run = _underImportLock(undoNames, { kind: 'replace', lsKeys: [...REPLACE_UNDO_LS_KEYS, LAST_EXPORT_KEY], file: parsed && parsed.exportDate },
        (rec) => { undoToken = rec.id; wasKinds = _kindsOf(rec.pre, rec.mediaBefore.length); },
        () => applyFn(storesMap, flagMap, { manifest: parsed, merge: null, keepPhoneMedia: true, lockHeld: true }));
      try { applied = await run.result; }
      catch (e) {
        // The apply paths hold a cross-tab Web Lock; contention gets its own
        // message instead of the generic corrupt-file one downstream. Nothing
        // ran in this tab, so restore whichever marker was present beforehand.
        // lw-data-16: so does a copy for Undo that could not be kept (nothing was written either).
        if (run.copyFailed() || /already in progress/.test(String(e && e.message))) {
          // This tab never mutated anything. Restore the marker it displaced
          // instead of deleting a concurrent import's crash warning.
          try {
            if (restoreMarker && localStorage.getItem(RESTORE_INFLIGHT_KEY) === restoreMarker.token) {
              if (restoreMarker.previous == null) localStorage.removeItem(RESTORE_INFLIGHT_KEY);
              else localStorage.setItem(RESTORE_INFLIGHT_KEY, restoreMarker.previous);
            }
          } catch (_e) { /* best-effort */ }
          hideToast(_TOAST_ID);
          if (run.copyFailed()) {
            backupWarn('replace: undo copy failed', e);
            _showToast('Nothing was replaced: there was no room for the copy that lets you undo it. Free some space, then try again.');
          } else _showToast('Another tab is busy with a backup. Wait for it to finish, then try again.');
          return NOTHING_WRITTEN;
        }
        // Part of it may have landed: the marker stays (the boot guard warns) and the next boot offers Undo.
        _leaveResult(true);
        throw e;
      }
      const { importFailures, writeFailures, skippedStores, countMismatches } = applied;
      // lw-data-9: the photos and voice notes that did not land are said once, with the reason when the disk was full.
      const mediaFailed = Math.min(importFailures, Math.max(0, +applied.mediaFailed || 0));

      hideToast(_TOAST_ID);

      // S3: a write FAILING is not a validation skip — the imported data is in
      // the caches but did NOT durably land, so a reload would mix it with OLD
      // IDB data. Do NOT reload; keep the page up and ask the user to retry.
      if (writeFailures > 0) {
        _leaveResult(true);
        _showToast('The restore didn’t finish: some of the backup couldn’t be saved. Keep the app open and restore the same file again.');
        return;
      }

      const problems = [];
      if (importFailures - mediaFailed > 0) problems.push(`${importFailures - mediaFailed} error${importFailures - mediaFailed > 1 ? 's' : ''}`);
      const newerLine = _newerPartsProblem(parsed);
      if (newerLine) problems.push(newerLine);
      if (skippedStores.length > 0) {
        // Review 11-26: a part skipped only because its source was is not "invalid"; it is named apart.
        const withThem = skippedStores.filter((n) => isSkippedWithSource(n, skippedStores));
        const invalid = skippedStores.filter((n) => withThem.indexOf(n) < 0);
        problems.push('your ' + storeNames(invalid) + ' couldn’t be read, so what you had here stays');
      }
      let mediaShort = 0;
      // BAK3: the manifest's `counts` block vs what actually landed. A clean import
      // always reconciles; a mismatch means a truncated/edited backup or a partial
      // media import — the user should know their only backup didn't fully restore.
      if (countMismatches && countMismatches.length > 0) {
        // task-1720: 'media 1/2' (landed/declared) reads '1 of 2 media files could not be restored'; a row in any
        // other shape keeps the old words.
        const odd = [];
        for (const m of countMismatches) {
          const hit = /^(.+) (\d+)\/(\d+)$/.exec(String(m));
          const got = hit ? +hit[2] : 0, want = hit ? +hit[3] : 0;
          // lw-data-9: the media shortfall is said once, below, with the reason when the disk was full.
          if (hit && hit[1] === 'media' && got < want && (mediaFailed > 0 || applied.mediaNoRoom)) { mediaShort = want - got; continue; }
          if (hit && got < want) {
            const what = hit[1] === 'media' ? 'photos and voice notes' : (_STORE_WORDS[hit[1]] || hit[1].replace(/^vot-/, '').replace(/-/g, ' ') + ' records');
            problems.push(`${want - got} of ${want} ${what} couldn’t be restored`);
          } else odd.push(m);
        }
        if (odd.length) problems.push('some of it couldn’t be restored');
      }
      if (mediaFailed > 0 || mediaShort > 0) problems.push(_mediaNotSaved(Math.max(mediaFailed, mediaShort), !!applied.mediaNoRoom, 'restore'));
      // BAK-INTEGRITY: every verify outcome other than ok/absent ('mismatch',
      // 'malformed', 'trailing', 'truncated') is a corruption warning — never a
      // block (the data already imported); warn + record durably.
      const integ = getIntegrity ? getIntegrity() : null;
      if (integ && integ !== 'ok' && integ !== 'absent') {
        console.warn('[import] v3 backup integrity check failed (' + integ + ')');
        try { if (window.DiagnosticLog) window.DiagnosticLog.warn('import', 'v3 backup integrity ' + integ + ' (android)'); } catch (_e) { /* best-effort */ }
        // 'truncated' says the file is CUT, not that a checksum disagreed, and
        // backup-android-1 is what makes it reachable here. Same distinction
        // formatVerifyReport already draws: telling someone their backup failed
        // an integrity check when it was simply cut short sends them looking for
        // the wrong problem.
        problems.push(integ === 'truncated'
          ? 'the file was cut short, so some photos or voice notes are missing'
          : 'the file may be damaged, so look through your notes');
      }
      if (problems.length) {
        // Wave-0: dropped "(check console)." dev-speak — details are in console.warn.
        // task-1720: what happened comes first; 'completed' read as a clean restore.
        _showToast(`Restored, but not all of it: ${problems.join('; ')}. Reloading…`, 0);
      } else {
        _showToast('Backup restored. Reloading…', 0);
      }
      // The apply is durable (writeFailures gate above) — the restore finished.
      try {
        if (!restoreMarker || localStorage.getItem(RESTORE_INFLIGHT_KEY) === restoreMarker.token) {
          localStorage.removeItem(RESTORE_INFLIGHT_KEY);
        }
      } catch (_e) { /* best-effort */ }
      // datasafe 10-05: the next boot's library is this backup's, by the reader's
      // choice - the data-health check must not call it a loss against an older
      // automatic snapshot (utils/data-safety.js HEALTH_SKIP_KEY).
      try { localStorage.setItem('vot-health-skip', '1'); } catch (_e) { /* no storage: at worst a restore offer */ }
      // What is here now is what the file holds, so its day is this phone's last backup ("Not backed up from this
      // phone yet" met a reader who had just restored one). Undo puts the old day back with the rest.
      const made = Date.parse(parsed.exportDate || '');
      if (!problems.length && made > 0 && made <= Date.now()) {
        try { localStorage.setItem(LAST_EXPORT_KEY, String(made)); } catch (_e) { /* no storage: the line says never */ }
      }
      // The next boot shows what was replaced, with Undo (MergeResultSheet).
      _leaveResult(false, { date: parsed.exportDate || null, now: _kindsOfFile(parsed), problems, kept });
      // A clean import reloads fast; problems get reading time first — a 600ms
      // reload used to wipe the warning toast before anyone could read it.
      _scheduleBackupReload(problems.length ? 5000 : 600);
    };

    /**
     * ORDER-merge (Corbin 11-28: "merging data should be an option too in the app"): the gold answer on the restore
     * sheet. The phone's library and the file's are merged in memory first (backup-merge.js, pure), the phone's
     * library as it is now is kept for Undo (merge-undo.js) BEFORE the first write, and the merged set goes through
     * the same guarded write as Replace: the same checks, the restore-inflight marker, frozen writers, the
     * durability barrier, the reload. The result (counts, Undo) is a sheet on the boot after (MergeResultSheet).
     * @param {any} parsed @param {(storesMap: any, flagMap: any, merge?: any) => Promise<any>} applyFn @param {(() => string) | undefined} getIntegrity
     */
    const _applyConfirmedMerge = async (parsed, applyFn, getIntegrity) => {
      _showToast('Adding the backup…', 0);
      const storesMap = _exportableStores();
      const flagMap = _flagStores();
      if (_refusedNow(storesMap, flagMap)) return NOTHING_WRITTEN;
      // This phone as stored, after this session's own saves land (the copy read below must be the whole truth).
      /** @type {Record<string, any>} */ const phone = {};
      /** @type {string[]} */ const phoneMedia = [];
      /** @type {string[]} */
      const fileMedia = Array.isArray(parsed.media) ? parsed.media.map((/** @type {any} */ m) => m && m.id).filter(Boolean)
        : (parsed.media && typeof parsed.media === 'object' ? Object.keys(parsed.media) : []);
      try {
        const waits = Object.values(storesMap).map(({ store }) => store)
          .concat(Object.values(flagMap))
          .map((s) => (typeof s.whenSaved === 'function' ? s.whenSaved() : true));
        const settled = await Promise.all(waits);
        if (settled.some((r) => r === false)) throw new Error('store write failed before merge');
        for (const name of Object.keys(storesMap)) {
          const v = await IDBAdapter.get(name, 'v');
          if (v !== undefined) phone[name] = v;
        }
        // One in the file that this phone cannot read any more is one it lacks. (Undo asks for itself what was here.)
        for (const id of (await JournalMediaStore.allIds()) || []) {
          const rec = fileMedia.includes(id) && await JournalMediaStore.get(id).catch(() => null);
          if (!rec || !rec.blob || await readable(rec.blob)) phoneMedia.push(id);
        }
      } catch (e) {
        backupWarn(deviceCopy('merge: could not read this phone'), e);
        hideToast(_TOAST_ID);
        _showToast(deviceCopy('Nothing was added: couldn’t read what is on this phone. Try again.'));
        return NOTHING_WRITTEN;
      }
      const res = mergeBackup(phone, backupStoresOf(parsed, Object.keys(storesMap)), { validate: validateStorePayload, phoneMediaIds: phoneMedia, fileMediaIds: fileMedia });
      const newMedia = fileMedia.filter((/** @type {string} */ id) => phoneMedia.indexOf(id) < 0);
      const names = Object.keys(res.stores);
      // Undo first: what the merge will write, as it is now, the media ids, the Liked Songs. No copy, no merge.
      // lw-data-16: written under the import lock before the first write (_underImportLock, merge-undo.js beginRestoreUndo).
      let undoToken = '';
      if (typeof DataSafety !== 'undefined' && typeof DataSafety.savePreImport === 'function') {
        try { await DataSafety.savePreImport(); } catch (_e) { /* best effort: Undo's copy is the one that counts */ }
      }
      let restoreMarker = /** @type {{ previous: string | null, token: string } | null} */ (null);
      try {
        restoreMarker = { previous: localStorage.getItem(RESTORE_INFLIGHT_KEY), token: newRestoreMarker('restore') };
        localStorage.setItem(RESTORE_INFLIGHT_KEY, restoreMarker.token);
      } catch (_e) { restoreMarker = null; }
      // The merged set as a payload Restore's write takes: the merged stores block (an old v1 file's too), the file's
      // media (backup.js lands only ids the phone lacks), its Liked Songs; no counts (they describe the file).
      const merged = { ...parsed, exportVersion: Array.isArray(parsed.media) ? 3 : 2, stores: res.stores, data: {}, counts: undefined };
      let applied;
      const run = _underImportLock(names, { kind: 'merge', file: parsed && parsed.exportDate, took: res.took }, (rec) => { undoToken = rec.id; },
        () => applyFn(storesMap, flagMap, { manifest: merged, merge: { keepMediaIds: phoneMedia }, lockHeld: true }));
      try { applied = await run.result; }
      catch (e) {
        if (run.copyFailed() || /already in progress/.test(String(e && /** @type {any} */ (e).message))) {
          try {
            if (restoreMarker && localStorage.getItem(RESTORE_INFLIGHT_KEY) === restoreMarker.token) {
              if (restoreMarker.previous == null) localStorage.removeItem(RESTORE_INFLIGHT_KEY);
              else localStorage.setItem(RESTORE_INFLIGHT_KEY, restoreMarker.previous);
            }
          } catch (_e) { /* best-effort */ }
          hideToast(_TOAST_ID);
          if (run.copyFailed()) {
            backupWarn('merge: undo copy failed', e);
            _showToast('Nothing was added: there was no room for the copy that lets you undo it. Free some space, then try again.');
          } else _showToast('Another tab is busy with a backup. Wait for it to finish, then try again.');
          return NOTHING_WRITTEN;
        }
        // Part of it may have landed: the marker stays (the boot guard warns) and the next boot offers Undo.
        try { localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: undoToken, at: Date.now(), failed: true })); } catch (_e) { /* no note */ }
        throw e;
      }
      const { importFailures, writeFailures, skippedStores } = applied;
      // lw-data-9: the photos and voice notes that did not land are named on their own line, not inside "N errors".
      const mediaFailed = Math.min(importFailures, Math.max(0, +applied.mediaFailed || 0));
      hideToast(_TOAST_ID);
      if (writeFailures > 0) {
        // As Replace: nothing reloads over a half-saved write. The marker stays; the next boot offers Undo.
        try { localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: undoToken, at: Date.now(), failed: true })); } catch (_e) { /* no note */ }
        _showToast('Some of the backup couldn’t be added. Close the app and open it again to undo it, or to try again.');
        return;
      }
      /** @type {string[]} */ const problems = [];
      if (importFailures - mediaFailed > 0) problems.push(`${importFailures - mediaFailed} error${importFailures - mediaFailed > 1 ? 's' : ''}`);
      if (mediaFailed > 0) problems.push(_mediaNotSaved(mediaFailed, !!applied.mediaNoRoom, 'merge'));
      const skipped = res.skipped.concat(skippedStores.filter((n) => res.skipped.indexOf(n) < 0));
      if (skipped.length) problems.push('your ' + storeNames(skipped) + ' couldn’t be read from the backup, so what you had here stays');
      const newerLine = _newerPartsProblem(parsed);
      if (newerLine) problems.push(newerLine);
      const integ = getIntegrity ? getIntegrity() : null;
      if (integ && integ !== 'ok' && integ !== 'absent') problems.push(integ === 'truncated' ? 'the file was cut short' : 'the file may be damaged');
      try {
        if (!restoreMarker || localStorage.getItem(RESTORE_INFLIGHT_KEY) === restoreMarker.token) localStorage.removeItem(RESTORE_INFLIGHT_KEY);
      } catch (_e) { /* best-effort */ }
      const note = { token: undoToken, at: Date.now(), counts: res.counts, newMedia: Math.max(0, newMedia.length - mediaFailed), missingMedia: res.missingMedia.length, problems };
      try { localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify(note)); } catch (_e) { /* no sheet: the merge still landed */ }
      void endRestoreUndo(undoToken, 'landed', note).catch(() => { /* the note alone */ });
      _showToast('Backup added. Reloading…', 0);
      _scheduleBackupReload(600);
    };

    // BAK-INTEGRITY: a v3 backup carries a trailing CRC-32 of its manifest (all the
    // structured store data). A mismatch means it may be corrupted — but we NEVER
    // block the restore (the data still imports); we warn the user + record durably.
    const _warnBackupIntegrity = (platform, integrity) => {
      console.warn('[import] v3 backup integrity check failed (' + integrity + ')');
      try { if (window.DiagnosticLog) window.DiagnosticLog.warn('import', 'v3 backup integrity ' + integrity + ' (' + platform + ')'); } catch (_e) { /* best-effort */ }
      // 'truncated' is not a failed checksum — readContainer has produced it
      // since storage-backup-1, and this line has been calling a cut file a
      // corrupt one ever since. Say which one it is.
      _showToast(integrity === 'truncated'
        ? 'This backup was cut short, so some photos or voice notes are missing from it. The rest can still be restored.'
        : 'This backup may be damaged. It can still be restored.', 5000);
    };

    // v3 streaming container import (web): read the file, validate, apply via applyV3.
    const _importV3Container = async (file) => {
      let read;
      try { read = await readContainer(file); }
      catch (e) {
        backupWarn('v3 container read failed', e);
        _showToast(unreadableOr(e, BACKUP_DAMAGED_TEXT));
        return;
      }
      const { manifest, entries } = read;
      // Every readContainer outcome other than ok/absent ('mismatch',
      // 'trailing') is a corruption warning — same classification as the
      // Verify-a-Backup report. Shown BEFORE the confirm sheet so the user
      // can still cancel.
      if (read.integrity !== 'ok' && read.integrity !== 'absent') _warnBackupIntegrity('web', read.integrity);
      const envelopeErrors = validateImportEnvelope(manifest);
      if (envelopeErrors.length) {
        backupWarn('import envelope invalid:', envelopeErrors);
        _showToast(_envelopeRefusal(manifest));
        return;
      }
      await _confirmDegradeApplyReload(manifest, (storesMap, flagMap, m) => applyV3(m ? m.manifest : manifest, entries, {
        storesMap: storesMap,
        flagMap: flagMap,
        mediaStore: JournalMediaStore,
        idbAdapter: IDBAdapter,   // data-rest-n1: Liked Songs merge in
        validateStorePayload: validateStorePayload,
        merge: m ? m.merge : null,
        keepPhoneMedia: !!(m && m.keepPhoneMedia),   // lw-data-1: a Replace that can be undone prunes nothing
        lockHeld: !!(m && m.lockHeld),   // lw-data-16: _underImportLock holds the import lock
      }), () => read.integrity, file);
    };

    /** @param {string} jsonText @param {string} [name] */
    const _doImport = async (jsonText, name) => {
      try {
        const parsed = JSON.parse(jsonText);
        const envelopeErrors = validateImportEnvelope(parsed, { json: true });
        if (envelopeErrors.length) {
          backupWarn('import envelope invalid:', envelopeErrors);
          _showToast(_envelopeRefusal(parsed));
          return;
        }
        await _confirmDegradeApplyReload(parsed, (storesMap, flagMap, m) => applyImportPayload(m ? m.manifest : parsed, {
          storesMap: storesMap,
          flagMap: flagMap,
          mediaStore: JournalMediaStore,
          idbAdapter: IDBAdapter,   // data-rest-n1: Liked Songs merge in
          validateStorePayload: validateStorePayload,
          validateMediaRecord: validateMediaRecord,
          merge: m ? m.merge : null,
          keepPhoneMedia: !!(m && m.keepPhoneMedia),   // lw-data-1: a Replace that can be undone prunes nothing
          lockHeld: !!(m && m.lockHeld),   // lw-data-16: _underImportLock holds the import lock
        }));
      } catch (err) {
        // SEC2: never surface the raw JSON.parse/exception text — V8 folds a
        // fragment of the malformed input into err.message. Log it for diagnostics;
        // show the same generic message the other corrupt-file paths use.
        backupWarn('import failed', err);
        hideToast(_TOAST_ID);
        _showToast(unparsedText(jsonText, name));
      }
    };
    // Android v3 streaming import via the native chunked bridge. Native sniffs
    // the magic and returns "v3:<manifest>" (stream the blobs) or "legacy:<json>"
    // (a whole v1/v2 backup → reuse _doImport). For v3, the blobs feed applyV3
    // through an async-generator of {id, meta, blob} entries — the SAME applier
    // the web path uses — so only the SOURCE of the entries differs per platform.
    // BACKUP-STREAMING-PLAN P3.
    const _importV3Android = async () => {
      // 1. SAF source picker (async). Install the ready callback BEFORE launch.
      const ready = await new Promise((resolve) => {
        window.__onV3ImportReady = (status) => { window.__onV3ImportReady = null; resolve(status); };
        PlatformBridge.v3ImportOpen();
      });
      if (ready === 'cancelled') return;                  // user dismissed the picker
      // SEC2: log the raw native reason; show a generic, actionable message.
      if (ready !== 'ok') { backupWarn('v3 import open failed:', ready); _showToast('Couldn’t open the file. Try again.'); return; }
      // 2. Open + sniff (native reads the magic, then the manifest OR the whole
      //    legacy file). Close the native stream on every non-v3 / error exit.
      let begin;
      try { begin = PlatformBridge.v3ImportBegin(); }
      catch (e) {
        backupWarn('v3 import begin failed', e);
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        _showToast('Couldn’t read the file. Try again.');
        return;
      }
      const sniff = classifyV3ImportBegin(begin);
      if (sniff.kind === 'error') {
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        if (sniff.reason === 'too_large') {
          _showToast(IMPORT_TOO_LARGE_TEXT);
        } else {
          _showToast(BACKUP_DAMAGED_TEXT);
        }
        return;
      }
      if (sniff.kind === 'legacy') {
        // Legacy v1/v2 JSON — already fully read by native; route to the v2 applier.
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        await _doImport(sniff.json);
        return;
      }
      if (sniff.kind !== 'v3') {
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        _showToast(NOT_BACKUP_TEXT);
        return;
      }
      // 3. Parse + validate the v3 manifest.
      let manifest;
      try { manifest = JSON.parse(sniff.manifestJson); }
      catch (e) {
        backupWarn('v3 import manifest parse failed', e);
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        _showToast(BACKUP_DAMAGED_TEXT);
        return;
      }
      const envelopeErrors = validateImportEnvelope(manifest);
      if (envelopeErrors.length) {
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        backupWarn('import envelope invalid:', envelopeErrors);
        _showToast(_envelopeRefusal(manifest));
        return;
      }
      // 4. Stream the media frames as an async-gen of {id, meta, blob}; applyV3
      //    consumes it, reassembling each blob bounded (one frame at a time) from
      //    <=512 KB base64 chunks. A size mismatch or truncation throws — applyV3's
      //    fail-safe ordering keeps existing media (utils/backup-android.js — TEST-1).
      // BAK-INTEGRITY: onDone fires (with the trailing manifest-CRC verify result)
      // ONLY once every frame is consumed — so cancelling the confirm below never
      // triggers a spurious warning (the generator never reaches onDone).
      let integrityResult = 'absent';
      const entries = v3AndroidImportEntries({
        bridge: PlatformBridge,
        media: Array.isArray(manifest.media) ? manifest.media : [],
        onDone: (v) => { integrityResult = v; },
      });
      // 5. Confirm + degraded-guard + apply + reload (shared helper). Close the
      //    native stream no matter what (success, cancel at the confirm, or error).
      try {
        await _confirmDegradeApplyReload(manifest, (storesMap, flagMap, m) => applyV3(m ? m.manifest : manifest, entries, {
          storesMap: storesMap,
          flagMap: flagMap,
          mediaStore: JournalMediaStore,
          idbAdapter: IDBAdapter,   // data-rest-n1: Liked Songs merge in
          validateStorePayload: validateStorePayload,
          merge: m ? m.merge : null,
          keepPhoneMedia: !!(m && m.keepPhoneMedia),   // lw-data-1: a Replace that can be undone prunes nothing
          lockHeld: !!(m && m.lockHeld),   // lw-data-16: _underImportLock holds the import lock
        }), () => integrityResult);
      } catch (e) {
        backupWarn('android v3 import failed', e);
        hideToast(_TOAST_ID);
        _showToast('Couldn’t restore this backup. Try again, or try another copy of the file.');
      } finally {
        try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
      }
    };

    // Android: v3 streaming import (native sniffs v3 vs legacy v1/v2).
    if (PlatformBridge.isAndroid) {
      await _importV3Android();
      return;
    }

    // Web: pick a File, sniff the first bytes, route a v3 container vs a legacy
    // v1/v2 JSON backup. pickImportFile() opens the picker synchronously in this
    // user gesture (the async IIFE runs sync up to the first await).
    await (async () => {
      try {
        const file = await PlatformBridge.pickImportFile();
        if (!file) return; // user cancelled
        const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        if (isContainerMagic(head)) {
          await _importV3Container(file);
        } else {
          // Legacy JSON whole-file text read. BAK4: cap at 50 MB to match Android
          // (StorageManager.MAX_IMPORT_SIZE) — v3 is the GB-scale streaming path, a legacy
          // v1/v2 backup is always well under this, so a larger pick is a
          // pathological non-backup that a 300 MB .text() read would OOM on a
          // budget device.
          if (file.size > IMPORT_MAX_BYTES) {
            _showToast(IMPORT_TOO_LARGE_TEXT);
            return;
          }
          await _doImport(await file.text(), /** @type {any} */ (file).name);
        }
      } catch (e) {
        // SEC2: log for diagnostics; show a generic message, never the raw
        // exception text (may embed a fragment of the malformed file).
        backupWarn('import failed', e);
        hideToast(_TOAST_ID);
        _showToast(unreadableOr(e, BACKUP_DAMAGED_TEXT));
      }
    })();
  };

  // ── Verify a Backup (FABLE5-BACKLOG [15]) ────────────────────────────────
  // Read-only .votbak inspection: run the ENTIRE import read path — magic,
  // manifest parse, envelope validation, per-frame size checks, trailing
  // CRC — and report what the file contains WITHOUT applying anything.
  // Catches a corrupt only-backup BEFORE the day it's needed. The result
  // renders as a row under the button (setVerifyReport); hard read failures
  // land there too, so the outcome is always visible in place.
  const _verifyFail = (msg) => {
    hideToast(_TOAST_ID);
    setVerifyReport({ message: msg, level: 'warn' });
  };
  const verifyBackupFile = () => {
    // `salvaged` is only meaningful for integrity 'truncated'. Both readers
    // produce it now — readContainer on the web (storage-backup-1) and the
    // Android frame walk (backup-android-1) — and only the reader can know how
    // many media frames actually came back, so the count travels from there
    // rather than being re-derived from the manifest's claim.
    const _report = (manifest, integrity, kind, salvaged) => {
      hideToast(_TOAST_ID);
      const sum = summarizeBackupManifest(manifest);
      // WS3 settings (st-verify): the counts travel with the words, for the verdict sheet.
      setVerifyReport({ ...formatVerifyReport(sum, integrity, kind, salvaged), summary: sum, integrity, kind });
    };
    // Both platforms: envelope-validate the parsed manifest/payload first so a
    // random JSON file reports "not a backup", not a zero-count summary.
    const _checkEnvelope = (parsed, json) => {
      const errs = validateImportEnvelope(parsed, { json: !!json });
      if (errs.length) {
        backupWarn('verify: envelope invalid', errs);
        _verifyFail(_envelopeRefusal(parsed));
        return false;
      }
      return true;
    };

    if (PlatformBridge.isAndroid) {
      return (async () => {
        const ready = await new Promise((resolve) => {
          window.__onV3ImportReady = (status) => { window.__onV3ImportReady = null; resolve(status); };
          PlatformBridge.v3ImportOpen();
        });
        if (ready === 'cancelled') return;
        if (ready !== 'ok') { backupWarn('verify open failed:', ready); _verifyFail('Couldn’t open the file. Try again.'); return; }
        let begin;
        try { begin = PlatformBridge.v3ImportBegin(); }
        catch (e) { backupWarn('verify begin failed', e); try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ } _verifyFail('Couldn’t read the file. Try again.'); return; }
        const sniff = classifyV3ImportBegin(begin);
        try {
          if (sniff.kind === 'error') {
            _verifyFail(sniff.reason === 'too_large'
              ? VERIFY_TOO_LARGE_TEXT
              : BACKUP_DAMAGED_TEXT);
            return;
          }
          if (sniff.kind === 'legacy') {
            let parsed;
            try { parsed = JSON.parse(sniff.json); }
            catch (e) { backupWarn('verify legacy parse failed', e); _verifyFail(unparsedText(sniff.json)); return; }
            if (!_checkEnvelope(parsed, true)) return;
            _report(parsed, 'absent', 'legacy');
            return;
          }
          if (sniff.kind !== 'v3') { _verifyFail(NOT_BACKUP_TEXT); return; }
          let manifest;
          try { manifest = JSON.parse(sniff.manifestJson); }
          catch (e) { backupWarn('verify manifest parse failed', e); _verifyFail(BACKUP_DAMAGED_TEXT); return; }
          if (!_checkEnvelope(manifest)) return;
          // Drain every media frame (discarding the bytes) so the stream reaches
          // the trailing CRC — the generator runs the native verify via onDone.
          // A damaged frame no longer throws (backup-android-1): the walk stops
          // there and onDone reports 'truncated' with the frames that survived,
          // so this branch reports "N of M still readable" like the web one
          // instead of calling a 99%-restorable backup corrupt. What still
          // throws is a broken bridge session, which says nothing about the file.
          _showToast('Checking the backup…', 0);
          let integrity = 'absent';
          let salvaged = null;
          try {
            const entries = v3AndroidImportEntries({
              bridge: PlatformBridge,
              media: Array.isArray(manifest.media) ? manifest.media : [],
              onDone: (v, sv) => { integrity = v; salvaged = sv || null; },
            });
            for await (const _entry of entries) { /* verify-only: bytes discarded */ }
          } catch (e) {
            backupWarn('verify frame walk failed', e);
            _verifyFail('Couldn’t check this backup: the app couldn’t read the file to its end. Try again.');
            return;
          }
          _report(manifest, integrity, 'v3', salvaged);
        } finally {
          try { PlatformBridge.v3ImportClose(); } catch (_e) { /* best-effort */ }
        }
      })();
    }

    // Web: same routing as importPersonalData's picker path, minus the apply.
    return (async () => {
      try {
        const file = await PlatformBridge.pickImportFile();
        if (!file) return;
        const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        if (isContainerMagic(head)) {
          _showToast('Checking the backup…', 0);
          let read;
          // Magic, manifest length/JSON, then the full media-frame walk. A
          // frame problem no longer throws (storage-backup-1) — it comes back
          // as integrity 'truncated' with the frames that DID read, which is
          // the honest input to the report below.
          try { read = await readContainer(file); }
          catch (e) { backupWarn('verify container read failed', e); _verifyFail(unreadableOr(e, BACKUP_DAMAGED_TEXT)); return; }
          if (!_checkEnvelope(read.manifest)) return;
          _report(read.manifest, read.integrity, 'v3', {
            count: read.entries.length,
            bytes: read.entries.reduce((n, e) => n + ((e.meta && e.meta.size) || 0), 0),
          });
        } else {
          if (file.size > IMPORT_MAX_BYTES) { _verifyFail(VERIFY_TOO_LARGE_TEXT); return; }
          const text = await file.text();
          let parsed;
          try { parsed = JSON.parse(text); }
          catch (e) { backupWarn('verify legacy parse failed', e); _verifyFail(unparsedText(text, /** @type {any} */ (file).name)); return; }
          if (!_checkEnvelope(parsed, true)) return;
          _report(parsed, 'absent', 'legacy');
        }
      } catch (e) {
        backupWarn('verify failed', e);
        _verifyFail(unreadableOr(e, BACKUP_DAMAGED_TEXT));
      }
    })();
  };

  /**
   * Wrap `indexedDB.deleteDatabase(name)` in a Promise that resolves with
   * what became of the delete:
   *   'deleted' — onsuccess: the database is gone.
   *   'failed'  — onerror, or the call threw: the request is over and the
   *               database is still there.
   *   'pending' — no answer by the deadline. sweep v033: neither 'blocked'
   *               nor a deadline cancels the request. The browser keeps it
   *               queued until the other connections close, then deletes, and
   *               a slow delete of a large library on a budget phone simply
   *               finishes late. So a delete still running is not a failure:
   *               the database may still go at any moment.
   * A user-data database is waited on for up to 30 s, a blocked one included
   * (`onBlocked` lets the reader know why). A cache gets 1 s and is never
   * waited on once blocked, as nothing depends on it going.
   *
   * @param {string} name
   * @param {boolean} critical
   * @param {() => void} [onBlocked]
   * @returns {Promise<'deleted' | 'failed' | 'pending'>}
   */
  const _deleteIdbDatabase = (name, critical, onBlocked) => new Promise((resolve) => {
    let settled = false;
    let timer = 0;
    /** @param {'deleted' | 'failed' | 'pending'} r */
    const finish = (r) => { if (!settled) { settled = true; if (timer) clearTimeout(timer); resolve(r); } };
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => finish('deleted');
      req.onerror = () => finish('failed');
      req.onblocked = () => {
        if (!critical) { finish('pending'); return; }
        try { if (onBlocked) onBlocked(); } catch (_e) { /* a toast never stops the wait */ }
      };
      timer = /** @type {any} */ (setTimeout(() => finish('pending'), critical ? CRITICAL_DELETE_WAIT_MS : CACHE_DELETE_WAIT_MS));
    } catch (_e) { finish('failed'); }
  });

  // The wipe itself. clearAllPersonalData (below) runs it with every live writer frozen.
  /** @param {{ removeAudio?: () => (void | Promise<void>) }} [opts] removeAudio: the confirm's switch was on (held4):
   *  downloaded recordings and kept songs go too (downloaded-audio.js's clearDownloadedAudio, passed in so this module
   *  stays clear of the audio store) */
  const _wipeAllPersonalData = async (opts) => {
    // W8: whether the library database went (the other tabs' fence stays up if it did).
    let libraryDeleted = false;
    // v033: a user-data delete the browser is still running when the wait ends.
    let stillDeleting = false;
    // The automatic snapshots and the weekly copies (bundle-b's DataSafety).
    const ds = /** @type {any} */ (globalThis).DataSafety;
    try {
      // v04-02: a PLAYING recording is a live writer — its position every 5 s and
      // again on the reload's pagehide, into the database being deleted. stop()
      // idles it (its last position write meets the fence; its snapshot is
      // cleared), so neither the timer nor the pagehide writes again.
      try {
        const player = /** @type {any} */ (globalThis).AudioPlayer;
        if (player && typeof player.stop === 'function') player.stop();
      } catch (_e) { /* best-effort: the store write fence still holds */ }
      // NTV3: wipe the native Garden image disk cache too (Android: cacheDir/garden,
      // capped at 800 MB — it survived "Clear All" before because the JS wipe only
      // touched IDB + localStorage). Best-effort + a no-op on web; never block the
      // data wipe on it.
      try { PlatformBridge.clearGardenCache(); } catch (_e) { /* best-effort native cache wipe */ }
      // v034: from here no snapshot pass saves a copy of what it reads (one
      // already reading included). The copies themselves go below, only once
      // both user-data databases did; a failed wipe un-marks it (catch).
      try {
        if (ds && typeof ds.beginClear === 'function') ds.beginClear();
      } catch (_e) { /* best-effort: the store write fence still holds */ }
      // W2.4 + W2.4-hotfix: Clear ALL user-data IDB databases. The
      // pre-hotfix version fired deleteDatabase() then reloaded
      // immediately — the deletion is async and the reload raced
      // ahead. If the new page's IDBAdapter.open() beat the
      // deletion, the database survived and "Clear All" silently
      // failed.
      //
      // Fix: await the critical deletions (votreader = 19 stores of
      // user data; vot-journal-media = audio + images) before
      // reload. vot-thumbs + the two search-index caches (Classic +
      // MiniSearch) are regenerable caches and get a 1s timeout each.
      // v033: a user-data delete is waited on through 'blocked' and for up to
      // 30 s (3 s cut a large delete on a slow phone short), and one still
      // running then is 'pending', not failed (_deleteIdbDatabase).
      // A message to the maker not sent yet (mailbox.js MAIL_DB) is the reader's too, best-effort in the same way.
      // ORDER-merge: the copy a merge keeps for Undo is the reader's data too (merge-undo.js MERGE_UNDO_DB); best-effort like the caches.
      const NONCRITICAL_DB_NAMES = ['vot-thumbs', 'vot-search-cache', 'vot-minisearch-cache', MERGE_UNDO_DB, 'votreader-mail'];
      let toldBlocked = false;
      const onBlocked = () => {
        if (toldBlocked) return;
        toldBlocked = true;
        _showToast('Deleting… Close VOTReader in any other tab so it can finish.', 0);
      };
      const deleteResults = await Promise.all([
        _deleteIdbDatabase('votreader', true, onBlocked),
        _deleteIdbDatabase('vot-journal-media', true, onBlocked),
        ...NONCRITICAL_DB_NAMES.map((name) => _deleteIdbDatabase(name, false)),
      ]);
      libraryDeleted = deleteResults[0] === 'deleted';
      stillDeleting = deleteResults[0] === 'pending' || deleteResults[1] === 'pending';
      if (deleteResults[0] !== 'deleted' || deleteResults[1] !== 'deleted') {
        throw new Error('A personal-data database could not be deleted' + (stillDeleting ? ' in time' : ''));
      }
      // The voice memos are app-private files too (Android: cacheDir/recordings), so the native memo folder goes with
      // the rest. Taken only now, like the copies below: a wipe that did not finish keeps the memos the journal may still
      // need to recover. Best-effort; a no-op on web, which keeps no memos on the device.
      try { PlatformBridge.nativeClearRecordings(); } catch (_e) { /* best-effort native memo wipe */ }
      // held4 (Corbin 11-28, the hub's ruling): "all" means all. With the confirm's switch on (its default), the
      // downloaded recordings and kept songs go too, the index and the stored bytes (downloaded-audio.js); off, they
      // stay and keep playing. Taken only now, like the memos: a wipe that did not finish leaves them.
      if (opts && typeof opts.removeAudio === 'function') { try { await opts.removeAudio(); } catch (_e) { /* best-effort */ } }
      // datasafe 10-05: the automatic snapshots copy the data being cleared; they
      // go with it (the phone app keeps them outside the database, so the deletes
      // above did not reach them).
      // vs3: so do the weekly copies in Downloads/VOTReader, which outlive an uninstall.
      // v034: only now. Taken before the deletes, a delete that then failed left the
      // library on the device with every copy of it gone.
      // 2026-12-27: the journal's photos and voice notes stand in the place of these copies. If it would not go, that is said, and
      // what is deleted stays deleted (the token below).
      let left = false;
      try {
        if (ds && typeof ds.clearSnapshots === 'function') left = await ds.clearSnapshots() === false;
      } catch (_e) { /* best-effort: never block the data wipe on it */ }
      try {
        if (ds && typeof ds.clearWeeklyCopies === 'function') ds.clearWeeklyCopies();
      } catch (_e) { /* best-effort: never block the data wipe on it */ }
      // storage-backup-4: indexes 2+ (the regenerable caches) used to be
      // discarded outright — a silently-surviving database (e.g. an open
      // connection blocking the delete with no onversionchange to close it,
      // per thumb-store.js) looked byte-identical to a clean wipe. The wipe
      // still succeeds either way (these three are caches, not user data —
      // "Clear All" must not fail loud over a database that will just
      // regenerate on next use), but a failure is now at least visible in a
      // diagnostic export instead of invisible.
      // 2026-10-11: the warm search index left IndexedDB for the Cache API
      // (search/cache.js); it is a regenerable cache too, cleared best-effort.
      try { const cs = /** @type {any} */ (globalThis).caches; if (cs && typeof cs.delete === 'function') await cs.delete('vot-search-index'); } catch (_e) { /* best-effort: a cache, not user data */ }
      const failedCaches = NONCRITICAL_DB_NAMES.filter((_name, i) => deleteResults[2 + i] !== 'deleted');
      if (failedCaches.length) {
        console.warn('clear all: non-critical database(s) failed to delete:', failedCaches.join(', '));
        try { if (window.DiagnosticLog) window.DiagnosticLog.warn('settings', 'Clear All: failed to delete ' + failedCaches.join(', ')); } catch (_e) { /* best-effort */ }
      }
      // vs3: a weekly copy the reader turned off stays off; a wipe for privacy must not
      // start writing their data to Downloads again. data-rest-n3: nor count the browser again.
      // Where the kept place would not go, the mark that something stands there stays, and the weekly sweep takes it.
      _collectVotKeys().filter((k) => k !== WEEKLY_OFF_KEY && k !== NO_STATS_KEY && !(left && k === KEPT_SINCE_KEY)).forEach((k) => { try { localStorage.removeItem(k); } catch (_e) { /* localStorage access — disabled / quota / privacy mode non-fatal */ } });
      // Wave-0: was alert('All personal data cleared…') — a native blocking
      // dialog. Same toast-then-reload pattern the import path uses: the
      // persistent toast renders first, the 600ms delay lets it paint.
      // datasafe 10-05: the empty library after this reload is the reader's choice.
      // W9: named, because the next boot meets the fresh database this wipe made, where
      // any other token is ignored (data-safety.js SKIP_CLEAR_ALL).
      try { localStorage.setItem('vot-health-skip', 'clear-all'); } catch (_e) { /* no storage */ }
      _showToast(left ? NOT_ALL : 'All your data is deleted. Reloading…', 0);
      // Keep the backup controls disabled through the reload window — a new
      // import starting against the just-wiped state would race the teardown.
      _scheduleBackupReload(600);
    } catch (e) {
      backupWarn('clear all personal data failed', e);
      // ds5 s33.1: the library database already went (only the media's delete failed):
      // the same as one still deleting. A lifted fence would let the next save
      // recreate a partial 'votreader' from what this page holds in memory.
      if (stillDeleting || libraryDeleted) {
        // v033: the browser is still deleting a user-data database and cannot be
        // called off, so the database may go any moment. Lifting the fence now
        // would let a save recreate it with whatever this page holds in memory,
        // so every writer stays frozen (the reload is pending) and this page
        // reboots. The wipe is not finished: no Clear All token and the vot-*
        // keys stay, so the next boot judges what it finds (a library the
        // delete took is a loss to it like any other, and v034 kept the
        // snapshots to restore it from), and the reader runs Clear All again.
        // DataSafety stays marked: this page saves no copy before the reload.
        _showToast(NOT_ALL, 0);
        _scheduleBackupReload(stillDeleting ? CLEAR_UNFINISHED_RELOAD_MS : 600);
        return undefined;
      }
      // Wave-0: was alert('Clear failed. See console for details.') — native
      // dialog + dev-speak. The diagnostics still go to console.warn above;
      // the user gets an actionable message, not a pointer to tooling.
      _showToast('Not everything was deleted. Try again.');
      if (!libraryDeleted) {
        // v034: the library is still here, and so are its snapshots and weekly
        // copies (they go only after the deletes). This session snapshots it again.
        try { if (ds && typeof ds.abortClear === 'function') ds.abortClear(); } catch (_e) { /* best-effort */ }
        return NOTHING_WRITTEN;
      }
    }
    return undefined;
  };
  // Runs via _runLockedBackupOperation (mutex + cross-tab lock live there).
  // v04-02: the persist sink AND every store write stay frozen from before the
  // deletes until the reload, so nothing still in memory can recreate the data.
  /** @param {{ removeAudio?: () => (void | Promise<void>) }} [opts] */
  const clearAllPersonalData = (opts) => _withLiveWritersFrozen(() => _wipeAllPersonalData(opts), { fenceStores: true });

  return {
    _scheduleBackupReload,
    _runBackupOperation,
    _runLockedBackupOperation,
    exportPersonalData,
    sendPersonalData,
    importPersonalData,
    verifyBackupFile,
    clearAllPersonalData,
  };
}
