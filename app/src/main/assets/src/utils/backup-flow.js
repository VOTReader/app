/* What the backup rows in Settings do: Export, Import, Verify a Backup and Clear All Personal Data. In bundle-d, for
   ui/screens/SettingsScreen.jsx: createBackupFlow takes the screen's React state (the busy lock, the pending reload,
   the Verify row, the import sheet) and returns the rows' handlers; the screen keeps the dialogs and what runs when it
   goes.

   utils/backup.js, backup-container.js, backup-android.js and backup-verify.js are reached as window globals, so that
   there is one copy of withBackupLock's lock and of the stores. */

import { backupWarn } from './backup-warn.js';
import { readable } from './backup.js';
import { storeNames } from './store-labels.js';
import { storesHoldNothing } from './phone-empty.js';
import { isSkippedWithSource } from './backup-related.js';
import { mergeBackup, backupStoresOf } from './backup-merge.js';
import { beginRestoreUndo, endRestoreUndo, MERGE_RESULT_KEY, MERGE_UNDO_DB, REPLACE_UNDO_LS_KEYS } from './merge-undo.js';
import { dayKey } from './day-words.js';
import { deviceCopy } from './device-word.js';
import { spaceCount } from './disk-full.js';
import { KEPT_SINCE_KEY } from '../stores/kept-step.js';
import { pagesMarked } from './hl-keys.js';
import { leaveAddress } from './opening.js';
import { RESTORE_INFLIGHT_KEY, newRestoreMarker } from './restore-marker.js';

// Set just before an import writes, removed when it is done. A crash in between leaves it, and useRestoreGuard says so
// at the next start. Shape: restore-marker.js.

/**
 * A restore's Undo copy and its writes under one hold of the import lock (backup.js withImportLock): the copy before
 * the first write (merge-undo.js beginRestoreUndo), the outcome after the last. When the lock is refused, neither.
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

// The reader's "weekly copy off", which Clear All keeps. The same word as WEEKLY_OFF_KEY in utils/data-safety.js
// (bundle-b).
const WEEKLY_OFF_KEY = 'vot-weekly-copy-off';
// The website's analytics opt-out (index.html, ?nostats=1), which Clear All keeps too
// (data-rest-n3): a wipe for privacy must not start counting this browser again.
const NO_STATS_KEY = 'vot-no-stats';

// Android refuses a manifest over 16 MiB (MAX_V3_MANIFEST_SIZE, StorageManager.kt): warn at 75% of it, while the data
// is still on this device.
const MANIFEST_WARN_BYTES = 12 * 1024 * 1024;
const MANIFEST_MAX_BYTES = 16 * 1024 * 1024;

// The most an old JSON backup may hold, as StorageManager.kt's MAX_IMPORT_SIZE.
const IMPORT_MAX_BYTES = 50 * 1024 * 1024;
const IMPORT_TOO_LARGE_TEXT = 'That file is too large (over 50 MB). A VOTReader backup is much smaller. Check that you picked the right one.';
// A picked File is a snapshot: when the file changes on disk afterwards, every read throws NotReadableError (Windows
// marks a fresh download so). The bytes are fine, and reading again works: never call that file damaged.
const BACKUP_DAMAGED_TEXT = 'Couldn’t read this backup: the file is damaged or not complete. Try another copy.';
const NOT_BACKUP_TEXT = 'This file isn’t a VOTReader backup. Pick another one.';
/**
 * No JSON came out of it. A backup begins with "{", or with zeros where a copy failed; a photo or a text is no backup,
 * rather than a damaged one. @param {string} text @param {string} [name]
 */
const unparsedText = (text, name) => (/^$|^\s*[{\0]/.test(text) || /\.votbak$/i.test(name || '') ? BACKUP_DAMAGED_TEXT : NOT_BACKUP_TEXT);
const FILE_CHANGED_TEXT = 'Couldn’t read this file. It may have changed or moved. Pick it again.';
const NOT_ALL = 'Not everything was deleted. The app reloads now; then try again.';
/** @param {any} e  @param {string} fallback */
const unreadableOr = (e, fallback) => (e && e.name === 'NotReadableError' ? FILE_CHANGED_TEXT : fallback);
const VERIFY_TOO_LARGE_TEXT = 'That file is too large to be a VOTReader backup (over 50 MB). Pick another one.';

/**
 * What is said after a backup is written. `problems`: the stores whose newest change never reached the disk; the file
 * holds everything else. `unreadable`: the stores whose record is broken, named in the reader's words. It stays up when
 * there is anything to read.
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
 * The handlers, made anew at each render; each reads ctx when it is called.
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
 * What a restore or merge could not save of the photos and voice notes. With the disk full: what to do about it (the
 * same file again adds only what is missing).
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

/**
 * Chrome shares only kinds of file it knows, and not .votbak, .zip or .json: so the name ends in .txt. @param
 * {BlobPart[]} parts
 */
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
  /** Start again on the data just written, after `ms` for reading. For the import and for Clear All. */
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
   * Hold every writer from before the storage is replaced or wiped until the reload: what App holds in memory is the
   * old library, and its next save would put that over the new one. A save still waiting is written first. A wipe also
   * raises the stores' fence: a write after deleteDatabase() makes the database again.
   * Lifted only when `operation` ends without a reload pending.
   * Other tabs hear 'changing' before the first write (they hold their saves) and 'changed' after it (they ask for a
   * reload), or 'unchanged' when nothing was written. A failed write is still 'changed': part of it may have landed.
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
   * 'changing' returns the operation's id, and the end names it: one page can run two.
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
      // After an import the lock stays until the reload, or a second one could begin.
      if (!backupReloadPendingRef.current) {
        backupBusyRef.current = false;
        setBackupBusy(false);
      }
    }
  };
  // Export, Verify and Clear All also take the lock between tabs. Import must not: applyV3 and applyImportPayload take
  // it themselves, and it cannot be taken twice.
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
  // ── Export and import ──
  // The old JSON backups: { app: 'VOTReader', exportVersion, exportDate, diagnosticLog, data, stores, media }. Version
  // 1 has everything in `data` (localStorage values as strings); version 2 has only the boot fields there, the library
  // in `stores`, and media as base64 by id. Unknown fields are passed over, so an older app reads what it knows of a
  // newer file.

  const _TOAST_ID = 'vot-toast-info';
  // Its own id: the offer and the status can be on screen at the same time.
  const _ESCAPE_TOAST_ID = 'vot-toast-export-escape';
  // W10: a backup from a newer build was called "not a VOTReader backup", which
  // tells a reader holding a good backup to throw it away.
  const _envelopeRefusal = (parsed) => ((typeof isNewerBackup === 'function' && isNewerBackup(parsed))
    ? 'This backup was made by a newer version of VOTReader. Update the app, then try again.'
    : NOT_BACKUP_TEXT);
  // As text, never as HTML: these lines carry error messages and names.
  const _showToast = (msg, durationMs) => showToast({
    id: _TOAST_ID, className: 'vot-toast', text: msg, durationMs: durationMs == null ? 3500 : durationMs,
  });

  // The reading and writing of a backup is in utils/backup.js, where it can be tested; here is what goes around it.

  /**
   * Each store's name with its object and how it is replaced: `setAll` for a whole collection, `set` for a single
   * value, else `replaceAll`.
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
    // Its record also names the songs kept on this phone (songKept). Their sound is never in a backup: a restore offers
    // to download them again.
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
    'vot-ann-hint-dismissed':    AnnHintDismissedFlagStore,
    // review-tutorial: "Show me around" done/skipped/never — carried so a restore does not re-pitch the strip.
    'vot-tour-done':             TourDoneFlagStore,
  });

  // Both exports begin and end alike: _prepare says so, flushes, builds the manifest and refuses what must not be
  // written, saying why (null: the export stops). Only the writing differs.
  /**
   * The library was refused at open (a full phone) and has not opened since. A broken record or a newer app's database
   * is another matter, with an export of its own.
   */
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
    // A change younger than usePersistedState's 250 ms wait has not been given to the store yet, and buildV3Manifest
    // would miss it.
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
      // It refuses only when a read threw: those bytes are missing. A store that could not save its newest change still
      // exports (built.problems): that is when the reader needs a backup most.
      // When the library never opened, trying again does not help: say why, and what does.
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
  /**
   * The file is written: note the day, and say what it holds.
   * @returns {true | 'session' | 'partial'}  'session' (lw-engine-19): the file holds this session's additions only, not
   * the library; 'partial' (lw-data-18): it lacks part of the library (unreadable photos/voice notes or stores, or
   * recent changes that had not reached the disk). Only `true` is the whole library.
   */
  /** @param {any} built @param {string} [did] */
  const _finishV3Export = (built, did) => {
    hideToast(_TOAST_ID);
    // Only what was added in this session: no backup of the library, so the reminders go on.
    if (built.sessionOnly && built.sessionOnly.length) {
      // lw-engine-20: never called a saved backup (lw-engine-19): the library on this phone is not in it.
      _showToast('This is not a full backup. Your saved data couldn’t open, so only what you added since you opened the app is in it. Once your data opens, restore this file and choose Add what is missing.', 0);
      return 'session';
    }
    // Without the photos and voice notes it is no whole backup, and the reminders go on.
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
      // A save picker can stay unanswered for good, and then nothing at all is on the screen: this offer is the whole
      // interface of that state. Never turn it into a spinner. The words: on an iPhone a download is how every backup
      // is saved, so it is "the usual way" and no failure, and nobody can know from here whether the picker opened.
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
      // Stale as soon as the sink is there, or the reader cancelled.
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

  // Android writes the same container natively, in slices of 512 KB over the bridge (utils/backup-android.js).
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
        // With no room the picker hands back no file, which looks like a picker the reader closed: say so.
        const sh = /** @type {any} */ (globalThis).StorageHealth;
        if (sh && typeof sh.diskNearlyFull === 'function' && sh.diskNearlyFull()) {
          _showToast('No backup was saved. If you tapped Save, there was no room for the file. Free some space or choose Google Drive, then tap Back up now again.', 0);
        }
        return;
      }
      if (ready !== 'ok') throw new Error('picker: ' + ready);
      _showToast('Saving backup…', 0);
      // Anything that fails throws the open file away: no cut backup is left behind.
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
    // True once the file is written, false when cancelled or failed. 'session': only this session's additions.
    // 'partial': part of the library is missing. 'download': a browser download nobody can confirm. So whoever wipes
    // after it compares with === true.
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
    // What this phone holds now, counted as the file is, for the sheet.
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

    /**
     * @param {any} parsed @param {(storesMap: any, flagMap: any, merge?: any) => Promise<any>} applyFn @param {() => string} [getIntegrity] @param {Blob} [file] the one he picked
     */
    const _confirmDegradeApplyReload = async (parsed, applyFn, getIntegrity, file) => {
      const dateLabel = parsed.exportDate ? new Date(parsed.exportDate).toLocaleString() : 'an unknown date';
      // What is about to come in, as text, should the sheet's counts not be there. Counted once, for both.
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
        // No summary: read straight from the stores block, rather than naming nothing.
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

      // A warning only, when the file's media will hardly fit. A write that fails is caught on its own.
      let spaceNote = '';
      try {
        const mediaTotal = Array.isArray(parsed.media)
          ? parsed.media.reduce((s, m) => s + (m && typeof m.size === 'number' ? m.size : 0), 0) : 0;
        if (mediaTotal > 0 && navigator.storage && typeof navigator.storage.estimate === 'function') {
          spaceNote = formatImportSpaceWarning(mediaTotal, await spaceCount());
        }
      } catch (_e) { /* advisory only — never blocks the import */ }

      // The sheet, awaited: every way of closing it goes through _settleImportConfirm, and nothing is touched before
      // "Import & Overwrite". The caller's finally closes Android's file, so this must not return earlier.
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
      // A file of one session's additions has the rest at its defaults: Replace would empty the library. The sheet
      // offers Merge only, and this holds for any other caller.
      if (confirmed !== 'merge' && Array.isArray(parsed && parsed.sessionOnly) && parsed.sessionOnly.length) {
        _showToast('This is not a full backup, so it can’t replace what you have. Restore it again and choose Add what is missing. Nothing was changed.', 0);
        return;
      }
      // On an iPhone the file can become unreadable while the app is in the background: nothing is touched then.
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
      // Another tab changed the library and holds this one's writes: an import would land nothing and say it was done.
      // A reload shows the library as it is.
      if (!unread && !(typeof heldByOtherTab === 'function' && heldByOtherTab())) return false;
      hideToast(_TOAST_ID);
      _showToast(unread ? deviceCopy('This phone’s storage didn’t answer. Try again in a moment.') : 'Your data was changed in another tab. Reload this tab, then try again.');
      return true;
    };

    // After the yes: check the stores, apply, say how it went, reload. `getIntegrity` is asked after applyFn: Android
    // knows the checksum only when everything is read.
    const _applyConfirmedImport = async (parsed, applyFn, getIntegrity) => {
      _showToast('Restoring…', 0);

      const storesMap = _exportableStores();
      const flagMap = _flagStores();

      if (_refusedNow(storesMap, flagMap)) return NOTHING_WRITTEN;

      // Undo's copy before the first write: everything a restore can write. No copy, no Replace. Under the import lock,
      // in _underImportLock.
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
      // The library as it is now, kept as a snapshot: the one the reload takes would replace today's.
      if (typeof DataSafety !== 'undefined' && typeof DataSafety.savePreImport === 'function') {
        try { kept = await DataSafety.savePreImport(); } catch (_e) { /* best effort: the import goes on */ }
      }

      // Before the first write, removed when all is done. Left standing after a failure on purpose: part may have
      // landed.
      let restoreMarker = /** @type {{ previous: string | null, token: string } | null} */ (null);
      try {
        restoreMarker = {
          previous: localStorage.getItem(RESTORE_INFLIGHT_KEY),
          token: newRestoreMarker('restore'),
        };
        localStorage.setItem(RESTORE_INFLIGHT_KEY, restoreMarker.token);
      } catch (_e) { restoreMarker = null; /* privacy mode */ }

      // Apply, and wait until every write has landed. What does not pass its check is left out, so a broken part cannot
      // replace good data.
      let applied;
      const undoNames = Object.keys(storesMap).concat(Object.keys(flagMap));
      const run = _underImportLock(undoNames, { kind: 'replace', lsKeys: [...REPLACE_UNDO_LS_KEYS, LAST_EXPORT_KEY], file: parsed && parsed.exportDate },
        (rec) => { undoToken = rec.id; wasKinds = _kindsOf(rec.pre, rec.mediaBefore.length); },
        () => applyFn(storesMap, flagMap, { manifest: parsed, merge: null, keepPhoneMedia: true, lockHeld: true }));
      try { applied = await run.result; }
      catch (e) {
        // Another tab holds the lock, or Undo's copy could not be kept: nothing was written, so the marker goes back to
        // what it was.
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

      // Not landed: a reload would mix the import with the old data. Stay, and ask to try again.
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
      // What landed against the file's own counts: the reader should know when a backup did not come back whole.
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
      // A failed checksum is a warning, never a refusal.
      const integ = getIntegrity ? getIntegrity() : null;
      if (integ && integ !== 'ok' && integ !== 'absent') {
        console.warn('[import] v3 backup integrity check failed (' + integ + ')');
        try { if (window.DiagnosticLog) window.DiagnosticLog.warn('import', 'v3 backup integrity ' + integ + ' (android)'); } catch (_e) { /* best-effort */ }
        // Cut short is not the same as damaged.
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
      // The next start must not take this library for a loss (utils/data-safety.js HEALTH_SKIP_KEY).
      try { localStorage.setItem('vot-health-skip', '1'); } catch (_e) { /* no storage: at worst a restore offer */ }
      // What is here now is what the file holds, so its day is the last backup's.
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
     * Merge: the phone's library and the file's are put together in memory (backup-merge.js), the phone's is kept for
     * Undo (merge-undo.js) before the first write, and the result goes the same guarded way as Replace. What came of it
     * shows after the reload (MergeResultSheet).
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
      // Undo's copy first. No copy, no merge.
      let undoToken = '';
      if (typeof DataSafety !== 'undefined' && typeof DataSafety.savePreImport === 'function') {
        try { await DataSafety.savePreImport(); } catch (_e) { /* best effort: Undo's copy is the one that counts */ }
      }
      let restoreMarker = /** @type {{ previous: string | null, token: string } | null} */ (null);
      try {
        restoreMarker = { previous: localStorage.getItem(RESTORE_INFLIGHT_KEY), token: newRestoreMarker('restore') };
        localStorage.setItem(RESTORE_INFLIGHT_KEY, restoreMarker.token);
      } catch (_e) { restoreMarker = null; }
      // In the shape a restore takes: the merged stores, the file's media (only ids the phone lacks land) and its Liked
      // Songs. No counts: those describe the file.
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

    // The checksum did not agree: the reader is told, and it is logged, but never refused.
    const _warnBackupIntegrity = (platform, integrity) => {
      console.warn('[import] v3 backup integrity check failed (' + integrity + ')');
      try { if (window.DiagnosticLog) window.DiagnosticLog.warn('import', 'v3 backup integrity ' + integrity + ' (' + platform + ')'); } catch (_e) { /* best-effort */ }
      // Cut short is not the same as damaged.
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
      // Before the sheet, so that the reader can still cancel.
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
        // Never the error's own words: they can hold a piece of the file.
        backupWarn('import failed', err);
        hideToast(_TOAST_ID);
        _showToast(unparsedText(jsonText, name));
      }
    };
    // Android reads the container natively and answers "v3:<manifest>" or "legacy:<json>". The media then come one by
    // one into applyV3, as on the web.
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
      // The media one at a time, in slices of 512 KB; a cut file throws, and applyV3 keeps what is there. onDone comes
      // only when everything is read, so not after a Cancel.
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

    // pickImportFile() must be called within the tap.
    await (async () => {
      try {
        const file = await PlatformBridge.pickImportFile();
        if (!file) return; // user cancelled
        const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
        if (isContainerMagic(head)) {
          await _importV3Container(file);
        } else {
          // Only the old JSON kind is read whole, so it has a limit.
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

  // ── Verify a Backup ──
  // Reads the whole file as an import does, and writes nothing.
  const _verifyFail = (msg) => {
    hideToast(_TOAST_ID);
    setVerifyReport({ message: msg, level: 'warn' });
  };
  const verifyBackupFile = () => {
    // `salvaged`: how many media came back from a file cut short; only its reader can know.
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
          // Everything is read and thrown away, to reach the checksum. A damaged piece ends it as 'truncated' with what
          // came back. What throws is the bridge, and says nothing of the file.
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
          // A damaged piece does not throw: 'truncated', with what was read.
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
   * Delete a database, and say what became of it: 'deleted'; 'failed' (it is still there); 'pending' (no answer in
   * time: the browser still deletes it once the other connections close, so it may go at any moment).
   * The reader's data is waited for up to 30 s, also while blocked (`onBlocked`). A cache gets 1 s.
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
  /**
   * @param {{ removeAudio?: () => (void | Promise<void>) }} [opts] removeAudio: the confirm's switch was on (held4):
   * downloaded recordings and kept songs go too (downloaded-audio.js's clearDownloadedAudio, passed in so this module
   * stays clear of the audio store)
   */
  const _wipeAllPersonalData = async (opts) => {
    // W8: whether the library database went (the other tabs' fence stays up if it did).
    let libraryDeleted = false;
    // v033: a user-data delete the browser is still running when the wait ends.
    let stillDeleting = false;
    // The automatic snapshots and the weekly copies (bundle-b's DataSafety).
    const ds = /** @type {any} */ (globalThis).DataSafety;
    try {
      // A playing recording writes its place every 5 s, and once more as the page goes.
      try {
        const player = /** @type {any} */ (globalThis).AudioPlayer;
        if (player && typeof player.stop === 'function') player.stop();
      } catch (_e) { /* best-effort: the store write fence still holds */ }
      // The Garden's pictures on the disk, too.
      try { PlatformBridge.clearGardenCache(); } catch (_e) { /* best-effort native cache wipe */ }
      // From here no snapshot is saved; one that is being taken neither. The copies themselves go below, once the
      // library has.
      try {
        if (ds && typeof ds.beginClear === 'function') ds.beginClear();
      } catch (_e) { /* best-effort: the store write fence still holds */ }
      // The reader's two databases must be gone before the reload: a page that opens one first would keep it. The
      // caches, an unsent message to the maker and Undo's copy go as well as they can.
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
      // The phone app's own memo files. Not before: after a wipe that failed the journal may still need them.
      try { PlatformBridge.nativeClearRecordings(); } catch (_e) { /* best-effort native memo wipe */ }
      // With the switch on, the downloaded recordings and songs go too. Not before, as above.
      if (opts && typeof opts.removeAudio === 'function') { try { await opts.removeAudio(); } catch (_e) { /* best-effort */ } }
      // The automatic copies and the weekly ones in Downloads hold the same data. Not before the library is gone, or a
      // wipe that failed would leave it without any copy. The journal's media may stand in the same place: if that
      // would not go, it is said.
      let left = false;
      try {
        if (ds && typeof ds.clearSnapshots === 'function') left = await ds.clearSnapshots() === false;
      } catch (_e) { /* best-effort: never block the data wipe on it */ }
      try {
        if (ds && typeof ds.clearWeeklyCopies === 'function') ds.clearWeeklyCopies();
      } catch (_e) { /* best-effort: never block the data wipe on it */ }
      // A cache that stayed is no failure, but it is logged. The search index is in the Cache API.
      try { const cs = /** @type {any} */ (globalThis).caches; if (cs && typeof cs.delete === 'function') await cs.delete('vot-search-index'); } catch (_e) { /* best-effort: a cache, not user data */ }
      const failedCaches = NONCRITICAL_DB_NAMES.filter((_name, i) => deleteResults[2 + i] !== 'deleted');
      if (failedCaches.length) {
        console.warn('clear all: non-critical database(s) failed to delete:', failedCaches.join(', '));
        try { if (window.DiagnosticLog) window.DiagnosticLog.warn('settings', 'Clear All: failed to delete ' + failedCaches.join(', ')); } catch (_e) { /* best-effort */ }
      }
      // What the reader turned off stays off: the weekly copy, and being counted. Where the kept place would not go,
      // its mark stays, and the weekly sweep takes it.
      _collectVotKeys().filter((k) => k !== WEEKLY_OFF_KEY && k !== NO_STATS_KEY && !(left && k === KEPT_SINCE_KEY)).forEach((k) => { try { localStorage.removeItem(k); } catch (_e) { /* localStorage access — disabled / quota / privacy mode non-fatal */ } });
      // The next start must take the empty library for the reader's choice (data-safety.js SKIP_CLEAR_ALL).
      try { localStorage.setItem('vot-health-skip', 'clear-all'); } catch (_e) { /* no storage */ }
      _showToast(left ? NOT_ALL : 'All your data is deleted. Reloading…', 0);
      // Keep the backup controls disabled through the reload window — a new
      // import starting against the just-wiped state would race the teardown.
      _scheduleBackupReload(600);
    } catch (e) {
      backupWarn('clear all personal data failed', e);
      // The library is gone and only the media's delete failed: as below.
      if (stillDeleting || libraryDeleted) {
        // The database may go at any moment, so the writers stay held and the page reloads. Not finished, so nothing is
        // marked as the reader's choice: the next start judges what it finds, and the snapshots are still there.
        _showToast(NOT_ALL, 0);
        _scheduleBackupReload(stillDeleting ? CLEAR_UNFINISHED_RELOAD_MS : 600);
        return undefined;
      }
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
  // Everything stays held until the reload, so nothing in memory can bring the data back. @param {{ removeAudio?: () =>
  // (void | Promise<void>) }} [opts]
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
