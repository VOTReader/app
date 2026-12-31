// @ts-check
/* MergeResultSheet — what a merge added, with Undo, on the boot after the merge's reload (ORDER-merge, Corbin 11-28).
   backup-flow.js leaves the result in localStorage (MERGE_RESULT_KEY) only once the merge landed (or, `failed`, once
   it was cut off part way); the phone's library from before it waits in merge-undo.js's own database. Done drops both;
   Undo writes the copy back (the stores fenced, the marker set, then a reload) and the next boot says "Merge undone".
   Undo is offered only while its copy is there, is this merge's (token) and is younger than MERGE_UNDO_KEEP_MS.
   lw-data-1 (audit data-2): a Replace leaves its result here too (`kind: 'replace'`): "Backup restored", what the phone
   now has and what it had before, Done / Undo, from the same copy.
   lw-data-16: the copies are merge-undo.js's records, one per restore id; this sheet only reads them. A landed one, or
   a cut Undo's, answered with its button confirms it (its record and older ones go, under the lock); a restore's 'did not
   finish' sheet leaves its copy (a retry of the same file keeps it). A 'didn't finish' sheet closed any other way is not
   answered: it comes again at the next boot. Undo acts only on the newest record, re-checked under the lock. */
import { ActionSheet } from './SelectField.jsx';
import { UiButton } from './UiParts.jsx';
import { MERGE_RESULT_KEY, MERGE_UNDONE_KEY, readUndoRecords, dropOldUndo, topUndo, endRestoreUndo, dropRestoreUndo, confirmRestoreUndo, settleDeadTries, applyMergeUndo } from '../../utils/merge-undo.js';
import { withBackupLockWithin, withBackupLockIfFree } from '../../utils/backup-lock.js';
import { deviceCopy } from '../../utils/device-word.js';
import { RESTORE_INFLIGHT_KEY, newRestoreMarker, bootRestoreMarker } from '../../utils/restore-marker.js';

/** How long Undo waits for the backup lock (merge-2): the media sweep's hold is a moment; past this, a real one. */
export const UNDO_WAIT_MS = 10000;
/** How long a part-way undo's toast shows before the page reloads. */
export const PARTIAL_RELOAD_MS = 2500;
/** lw-data-26: how long the sheet waits for its Undo check before it shows anyway (a stuck IndexedDB read). */
export const SHEET_CHECK_MS = 3000;

/** The stores' globals (bundle-b), whose saves already on their way land before Undo writes. */
const STORE_GLOBALS = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'ReadingPlanStore', 'NotebookStore', 'JournalStore',
  'JournalNotebookStore', 'JournalStatsStore', 'ReadingStreakStore', 'ReadingStatsStore', 'GardenPosStore', 'RecentNavStore',
  'HistoryStore', 'ProphecyCardsStore', 'HomeOrderStore', 'LibraryOrderStore', 'NoteDefaultStore', 'StateStore', 'AudioLibraryStore', 'AudioPositionsStore'];

/** "1,040" @param {number} n */
const n = (n) => Number(n || 0).toLocaleString('en-US');
/** "212 notes" / "1 note" @param {number} k @param {string} one @param {string} many */
const count = (k, one, many) => n(k) + ' ' + (k === 1 ? one : many);
/** "a, b and c" @param {string[]} xs */
const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

/** What Undo does, unless its copy is gone. @param {any} r */
const undoWords = (r) => (r && r.noUndo ? '' : deviceCopy(' Undo puts this phone back as it was before.'));

/**
 * The sheet's words for a stored result.
 * @param {any} r (`noUndo`: it can no longer be undone)
 * @returns {{ title: string, lines: string[] }}
 */
export function mergeResultWords(r) {
  if (r && r.undo) return { title: 'Undo didn’t finish', lines: ['Some of the backup may still be here.' + undoWords(r)] };
  if (r && r.kind === 'replace') return replaceResultWords(r);
  if (!r || r.failed) {
    return { title: 'Not all of the backup was added', lines: ['Some of it may be here now.' + undoWords(r)] };
  }
  const a = (r.counts && r.counts.added) || {};
  const kinds = [];
  if (a.notes) kinds.push(count(a.notes, 'note', 'notes'));
  if (a.highlights) kinds.push(count(a.highlights, 'highlight', 'highlights'));
  if (a.bookmarks) kinds.push(count(a.bookmarks, 'bookmark', 'bookmarks'));
  if (a.links) kinds.push(count(a.links, 'link', 'links'));
  if (a.journal) kinds.push(count(a.journal, 'journal entry', 'journal entries'));
  if ((a.notebooks || 0) + (a.journalNotebooks || 0)) kinds.push(count((a.notebooks || 0) + (a.journalNotebooks || 0), 'notebook', 'notebooks'));
  if (a.plans) kinds.push(count(a.plans, 'reading plan', 'reading plans'));
  if (a.planReadings) kinds.push(count(a.planReadings, 'plan reading', 'plan readings'));
  if (a.readMarks) kinds.push(count(a.readMarks, 'place marked read', 'places marked read'));
  if (r.newMedia) kinds.push(count(r.newMedia, 'photo or voice note', 'photos and voice notes'));
  if (a.recordings) kinds.push(count(a.recordings, 'saved recording', 'saved recordings'));
  if (a.songs) kinds.push(count(a.songs, 'saved song', 'saved songs'));
  if (a.playlists) kinds.push(count(a.playlists, 'playlist', 'playlists'));
  const here = ((r.counts && r.counts.already) || 0) + ((r.counts && r.counts.twins) || 0);
  // lw-data-21: what a full list had no room for (backup-merge counts.full; the phone's own all stay).
  const full = (r.counts && r.counts.full) || {};
  const over = [];
  if (full.recordings) over.push(count(full.recordings, 'saved recording', 'saved recordings'));
  if (full.songs) over.push(count(full.songs, 'saved song', 'saved songs'));
  if (full.playlists) over.push(count(full.playlists, 'playlist', 'playlists'));
  if (full.places) over.push(count(full.places, 'place in a recording', 'places in recordings'));
  const lines = [], newer = (r.counts && r.counts.newer) || 0;
  lines.push(kinds.length ? 'Added ' + list(kinds) + '.' : over.length ? 'Nothing new was added.' : deviceCopy(newer ? 'Nothing was missing on this phone.' : 'Nothing new: everything in the backup was already on this phone.'));
  if (kinds.length && here) lines.push(n(here) + (here === 1 ? ' was' : ' were') + ' already here.');
  if (newer) lines.push(n(newer) + (newer === 1 ? ' was' : ' were') + ' changed later in the backup, so the backup’s version is kept.');
  if (over.length) lines.push(deviceCopy(list(over) + ' from the backup didn’t fit: ' + (over.length === 1 ? 'that list was' : 'those lists were') + ' full, so this phone’s own were kept.'));
  if (r.missingMedia) lines.push(count(r.missingMedia, 'photo or voice note', 'photos or voice notes') + ' from the backup’s journal ' + (r.missingMedia === 1 ? 'was' : 'were') + ' not in the file.');
  for (const p of r.problems || []) lines.push('Also: ' + p + '.');
  return { title: 'Backup added', lines };
}

/** "July 1, 2026", or '' @param {any} iso */
const day = (iso) => {
  try { const d = new Date(iso); return iso && !isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : ''; } catch (_e) { return ''; }
};

/**
 * A Replace's words: what the phone has now, what it had before (both counted the way the restore sheet counts).
 * @param {any} r @returns {{ title: string, lines: string[] }}
 */
export function replaceResultWords(r) {
  if (r.failed) {
    return { title: 'The restore didn’t finish', lines: ['Some of it may be here now.' + undoWords(r)] };
  }
  const now = Array.isArray(r.now) ? r.now : [];
  const was = Array.isArray(r.was) ? r.was : [];
  const from = day(r.date);
  const lines = [deviceCopy('This phone now has the backup') + (from ? ' from ' + from : '') + (now.length ? ': ' + list(now) : '') + '.'];
  if (was.length) lines.push('Before the restore it had ' + list(was) + '.');
  for (const p of r.problems || []) lines.push('Also: ' + p + '.');
  return { title: 'Backup restored', lines };
}

/** What the sheet is told of a restore, or an Undo, that was cut short. @param {any} rec */
const cutNote = (rec) => ({ ...(rec.kind === 'replace' ? { kind: 'replace' } : {}), token: rec.id, at: Date.now(), failed: true,
  ...(rec.status === 'cut' || rec.status === 'undoing' ? { undo: true } : {}) });

/** @returns {any} */
function readResult() {
  try { const raw = localStorage.getItem(MERGE_RESULT_KEY); return raw ? JSON.parse(raw) : null; } catch (_e) { return null; }
}

/**
 * Put the library back as it was before the merge, then reload. Under the backup lock, every store fenced and the
 * restore marker set (a cut-off Undo is warned about at the next boot, as a restore is).
 * merge-2 (hub 11-28): it waits for the lock (UNDO_WAIT_MS); 3 of 12 real Undos tapped soon after the boot were refused
 * while the app's own media sweep held it, and were told another tab was busy.
 * @param {any} copy @param {{ waitMs?: number }} [opts] @returns {Promise<boolean>}
 */
export async function runMergeUndo(copy, { waitMs = UNDO_WAIT_MS } = {}) {
  const g = /** @type {any} */ (globalThis);
  let ok = false;
  let moved = false;
  let partialWrite = false;
  const ran = await withBackupLockWithin(async () => {
    // lw-data-16: under the lock, the copy must still be the newest record and the same try the sheet showed.
    const recs = await readUndoRecords();
    const top = topUndo(recs);
    if (!copy || !top || top.id !== copy.token || (+top.tries || 1) !== (+copy.tries || 1)) { moved = true; return; }
    copy = top;
    if (typeof g.__flushPersistState === 'function') g.__flushPersistState();
    if (typeof g.__freezePersistState === 'function') g.__freezePersistState(true);
    if (typeof setStoreWriteFence === 'function') setStoreWriteFence(true, { storesOnly: true });
    const op = typeof announceLibraryChange === 'function' ? announceLibraryChange('changing') : null;
    let wrote = false;
    try {
      await Promise.all(STORE_GLOBALS.map((k) => (g[k] && typeof g[k].whenSaved === 'function' ? g[k].whenSaved() : true)));
      // The copy says it too: a phone that dies in the next seconds has the marker nowhere (see the boot below).
      await endRestoreUndo(copy.token, 'undoing').catch(() => { /* no room for it: the marker alone */ });
      try { localStorage.setItem(RESTORE_INFLIGHT_KEY, newRestoreMarker('undo')); } catch (_e) { /* no marker */ }
      await applyMergeUndo(copy, { idb: g.IDBAdapter, mediaStore: g.JournalMediaStore, join: g.DataSafety && g.DataSafety.mergeForRestore, onWrite: () => { wrote = true; } });
      await dropRestoreUndo(copy.token);
      // The record under it, a try that did not finish, gets its own sheet after the reload.
      const next = topUndo(recs.filter((r) => r.id !== copy.token));
      try {
        localStorage.removeItem(MERGE_RESULT_KEY);
        if (next && next.status !== 'landed') localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify(cutNote(next)));
        localStorage.setItem(MERGE_UNDONE_KEY, copy && copy.kind === 'replace' ? 'replace' : '1');
        localStorage.setItem('vot-health-skip', '1');   // the smaller library is the reader's choice (data-safety.js)
        localStorage.removeItem(RESTORE_INFLIGHT_KEY);
      } catch (_e) { /* best-effort */ }
      if (typeof announceLibraryChange === 'function') announceLibraryChange('changed', op);
      ok = true;
    } catch (e) {
      // Part of it landed: the stores stay fenced (what this page holds in memory must not go over the parts put back)
      // and the page reloads below; the copy and the marker stay, so the next boot offers Undo again.
      if (!wrote) {
        await endRestoreUndo(copy.token, copy.status || 'landed').catch(() => { /* settled at the next boot */ });
        if (typeof setStoreWriteFence === 'function') setStoreWriteFence(false);
        if (typeof g.__freezePersistState === 'function') g.__freezePersistState(false);
        if (typeof announceLibraryChange === 'function') announceLibraryChange('unchanged', op);
      } else {
        if (typeof announceLibraryChange === 'function') announceLibraryChange('changed', op);
      }
      partialWrite = wrote;
      console.warn('[merge] undo failed', e);
    }
  }, waitMs);
  if (ok) { (g.location || window.location).reload(); return true; }
  if (typeof showToast === 'function') {
    const text = moved ? 'Nothing was undone. Close the app and open it again to see how things stand.'
      : partialWrite ? 'Undo didn’t finish. The app opens again now. Then try once more.'
      : ran ? 'Couldn’t undo it just now. Try again.' : deviceCopy('Something else on this phone is still saving. Try again in a moment.');
    showToast({ id: 'vot-toast-merge', className: 'vot-toast', text, durationMs: 6000 });
  }
  // Fenced, this page would keep nothing written from here on: it reloads once the toast has been read.
  if (partialWrite) setTimeout(() => (g.location || window.location).reload(), PARTIAL_RELOAD_MS);
  return false;
}

/** A landed restore, or a cut Undo, the reader closed: its record and every older one go, under the lock (merge-undo.js). @param {string} id */
function confirmUndo(id) {
  void withBackupLockWithin(() => confirmRestoreUndo(id), UNDO_WAIT_MS).catch(() => { /* the copy goes with age */ });
}

/** The sheet itself: mounted once, always (AppShellOverlays); it shows only when a merge left a result. */
export function MergeResultSheet() {
  const [result, setResult] = React.useState(/** @type {any} */ (() => readResult()));
  const [shown, setShown] = React.useState(/** @type {any} */ (null));   // the record Undo would write back
  const [busy, setBusy] = React.useState(false);
  const undoable = !!shown;
  // lw-data-26 (main CI red 5334dc773): the sheet shows once its Undo copy has been looked for, never before, so it
  // does not read 'Done' alone and then grow an Undo (or say a cut-off try's copy is gone while it is being read).
  const [checked, setChecked] = React.useState(false);
  // lw-data-16: a restore marker left set may be a try that died (or one running in another tab).
  // lw-data-25: as this page found it at boot, even when the boot guard has removed it already (restore-marker.js).
  const [inflight] = React.useState(() => bootRestoreMarker());
  React.useEffect(() => {
    try {
      const undone = localStorage.getItem(MERGE_UNDONE_KEY);
      if (undone) {
        localStorage.removeItem(MERGE_UNDONE_KEY);
        const show = /** @type {any} */ (globalThis).showToast;
        const text = deviceCopy('Undone. This phone is back as it was.');
        if (typeof show === 'function') show({ id: 'vot-toast-merge', className: 'vot-toast', text, durationMs: 5000 });
      }
    } catch (_e) { /* no storage */ }
    // lw-data-17: any boot drops copies past their day (a cheap read, no lock wait): a failed try kept by 'Keep as it
    // is' holds several MB, and nothing else would drop it until the next restore.
    // The marker may never have reached the disk: Chrome writes localStorage seconds after it was set, and the phone
    // died before that. The copy did, and says its try was running.
    let live = true;
    const giveUp = setTimeout(() => { if (live) setChecked(true); }, SHEET_CHECK_MS);
    (async () => {
      if (!result && !inflight && !(await dropOldUndo())) return;
      // A try that died holds no lock: settle it to failed (under the lock, so never one that runs) and show it.
      /** @type {any[]} */ let settled = [];
      await withBackupLockIfFree(async () => { settled = await settleDeadTries(inflight, /** @type {any} */ (globalThis).IDBAdapter); }).catch(() => false);
      const recs = await readUndoRecords();
      if (!live) return;
      const top = topUndo(recs);
      if (!top) return;
      const dead = settled.find((s) => s.id === top.id);
      if (dead) top.status = dead.status;   // though a full disk refused the word
      let r = result;
      // Cut short, a restore or its Undo: a note that says this restore landed no longer holds. The Undo's is unanswered while its copy is there.
      if ((top.status === 'cut' || (dead && top.status === 'failed')) && (!r || r.token === top.id)) {
        r = cutNote(top);
        try { localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify(r)); } catch (_e) { /* shown this once */ }
        setResult(r);
      } else if (top.status === 'landed' && top.note && top.note.at > ((r && r.at) || 0)) setResult(r = top.note);   // it landed, only its note was lost
      if (r && r.token === top.id && top.status !== 'running' && top.status !== 'undoing') setShown(top);
    })().catch(() => { /* shown without Undo */ }).finally(() => { clearTimeout(giveUp); if (live) setChecked(true); });
    return () => { live = false; clearTimeout(giveUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once at boot: the note and the marker as this page found them
  }, []);
  if (!result || !checked) return null;
  const words = mergeResultWords({ ...result, noUndo: !undoable });
  // A cut restore's copy stays (a retry keeps it); a landed one, or a cut Undo's, goes. While its Undo works nothing
  // closes the sheet: one a full phone refuses must still be there to try again.
  const done = () => {
    if (busy) return;
    try { localStorage.removeItem(MERGE_RESULT_KEY); } catch (_e) { /* no storage */ }
    if (!result.failed || result.undo) confirmUndo(result.token);
    setResult(null);
  };
  const close = () => { if (!result.failed) done(); else if (!busy) setResult(null); };
  const undo = async () => {
    if (busy || !shown) return;
    setBusy(true);
    const ok = await runMergeUndo(shown);
    if (ok) return;
    setBusy(false);
    const top = topUndo(await readUndoRecords());
    setShown(top && top.id === shown.id && top.tries === shown.tries ? top : null);   // a retry elsewhere has more tries
  };
  return (
    <ActionSheet id="merge-result-sheet" open onClose={close} title={words.title} portal className="merge-result">
      {words.lines.map((l, i) => <p key={i} className="ws3-sheet-text merge-result-line">{l}</p>)}
      {!undoable && !result.failed ? null : !undoable ? <p className="ws3-sheet-text merge-result-line">This can no longer be undone.</p>
        : result.failed ? null : <p className="ws3-sheet-text merge-result-line">{result.kept ? 'Undo puts everything back as it was. What you had is also kept for a week, under Automatic copies.' : 'Undo puts everything back as it was, until you close this.'}</p>}
      <div className="merge-result-actions">
        {result.failed
          ? <>{undoable ? <UiButton kind="primary" wide disabled={busy} onClick={undo}>{busy ? 'Undoing…' : 'Undo'}</UiButton> : null}<UiButton wide disabled={busy} onClick={done}>Keep it as it is</UiButton></>
          : <><UiButton kind="primary" wide disabled={busy} onClick={done}>Done</UiButton>{undoable ? <UiButton wide disabled={busy} onClick={undo}>{busy ? 'Undoing…' : 'Undo'}</UiButton> : null}</>}
      </div>
    </ActionSheet>
  );
}
