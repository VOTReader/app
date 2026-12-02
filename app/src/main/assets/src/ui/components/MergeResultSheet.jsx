// @ts-check
/* MergeResultSheet — what a merge added, with Undo, on the boot after the merge's reload (ORDER-merge, Corbin 11-28).
   backup-flow.js leaves the result in localStorage (MERGE_RESULT_KEY) only once the merge landed (or, `failed`, once
   it was cut off part way); the phone's library from before it waits in merge-undo.js's own database. Done drops both;
   Undo writes the copy back (the stores fenced, the marker set, then a reload) and the next boot says "Merge undone".
   Undo is offered only while its copy is there, is this merge's (token) and is younger than MERGE_UNDO_KEEP_MS.
   lw-data-1 (audit data-2): a Replace leaves its result here too (`kind: 'replace'`): "Backup restored", what the phone
   now has and what it had before, Done / Undo, from the same copy. */
import { ActionSheet } from './SelectField.jsx';
import { UiButton } from './UiParts.jsx';
import { MERGE_RESULT_KEY, MERGE_UNDONE_KEY, MERGE_UNDO_KEEP_MS, readMergeUndo, dropMergeUndo, applyMergeUndo } from '../../utils/merge-undo.js';
import { withBackupLockWithin } from '../../utils/backup-lock.js';
import { deviceCopy } from '../../utils/device-word.js';

/** How long Undo waits for the backup lock (merge-2): the media sweep's hold is a moment; past this, a real one. */
export const UNDO_WAIT_MS = 10000;

const RESTORE_INFLIGHT_KEY = 'vot-restore-inflight';   // backup-flow.js / use-restore-guard.js
/** The stores' globals (bundle-b), whose saves already on their way land before Undo writes. */
const STORE_GLOBALS = ['AnnotationStore', 'NoteStore', 'BookmarkStore', 'LinkStore', 'ReadingPlanStore', 'NotebookStore', 'JournalStore',
  'JournalNotebookStore', 'JournalIndexStore', 'JournalStatsStore', 'ReadingStreakStore', 'ReadingStatsStore', 'GardenPosStore', 'RecentNavStore',
  'HistoryStore', 'ProphecyCardsStore', 'HomeOrderStore', 'LibraryOrderStore', 'NoteDefaultStore', 'StateStore', 'AudioLibraryStore', 'AudioPositionsStore'];

/** "1,040" @param {number} n */
const n = (n) => Number(n || 0).toLocaleString('en-US');
/** "212 notes" / "1 note" @param {number} k @param {string} one @param {string} many */
const count = (k, one, many) => n(k) + ' ' + (k === 1 ? one : many);
/** "a, b and c" @param {string[]} xs */
const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

/**
 * The sheet's words for a stored result.
 * @param {any} r
 * @returns {{ title: string, lines: string[] }}
 */
export function mergeResultWords(r) {
  if (r && r.kind === 'replace') return replaceResultWords(r);
  if (!r || r.failed) {
    return { title: 'The merge did not finish', lines: [deviceCopy('Part of the backup may have been added. Undo puts this phone back as it was before the merge.')] };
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
  if (a.readMarks) kinds.push(count(a.readMarks, 'place marked read', 'places marked read'));
  if (r.newMedia) kinds.push(count(r.newMedia, 'photo or voice note', 'photos and voice notes'));
  const here = ((r.counts && r.counts.already) || 0) + ((r.counts && r.counts.twins) || 0);
  const lines = [];
  lines.push(kinds.length ? 'Added ' + list(kinds) + '.' : deviceCopy('Nothing new: everything in the backup was already on this phone.'));
  if (kinds.length && here) lines.push(n(here) + (here === 1 ? ' was' : ' were') + ' already here.');
  const newer = (r.counts && r.counts.newer) || 0;
  if (newer) lines.push(n(newer) + (newer === 1 ? ' was' : ' were') + ' changed later in the backup, so the backup’s version is kept.');
  if (r.missingMedia) lines.push(count(r.missingMedia, 'photo or voice note', 'photos or voice notes') + ' that the backup’s journal entries show ' + (r.missingMedia === 1 ? 'was' : 'were') + ' not in the file.');
  for (const p of r.problems || []) lines.push('Also: ' + p + '.');
  return { title: 'Backup merged', lines };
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
    return { title: 'The restore did not finish', lines: [deviceCopy('Part of the backup may have been written. Undo puts this phone back as it was before the restore.')] };
  }
  const now = Array.isArray(r.now) ? r.now : [];
  const was = Array.isArray(r.was) ? r.was : [];
  const from = day(r.date);
  const lines = [deviceCopy('This phone now has the backup') + (from ? ' from ' + from : '') + (now.length ? ': ' + list(now) : '') + '.'];
  lines.push(was.length ? 'Before the restore it had ' + list(was) + '.' : 'Before the restore it had nothing to replace.');
  for (const p of r.problems || []) lines.push('Also: ' + p + '.');
  return { title: 'Backup restored', lines };
}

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
  const ran = await withBackupLockWithin(async () => {
    if (typeof g.__flushPersistState === 'function') g.__flushPersistState();
    if (typeof g.__freezePersistState === 'function') g.__freezePersistState(true);
    if (typeof g.setStoreWriteFence === 'function') g.setStoreWriteFence(true, { storesOnly: true });
    const op = typeof g.announceLibraryChange === 'function' ? g.announceLibraryChange('changing') : null;
    try {
      await Promise.all(STORE_GLOBALS.map((k) => (g[k] && typeof g[k].whenSaved === 'function' ? g[k].whenSaved() : true)));
      try { localStorage.setItem(RESTORE_INFLIGHT_KEY, String(Date.now()) + ':undo'); } catch (_e) { /* no marker */ }
      await applyMergeUndo(copy, { idb: g.IDBAdapter, mediaStore: g.JournalMediaStore });
      await dropMergeUndo();
      try {
        localStorage.removeItem(MERGE_RESULT_KEY);
        localStorage.setItem(MERGE_UNDONE_KEY, copy && copy.kind === 'replace' ? 'replace' : '1');
        localStorage.setItem('vot-health-skip', '1');   // the smaller library is the reader's choice (data-safety.js)
        localStorage.removeItem(RESTORE_INFLIGHT_KEY);
      } catch (_e) { /* best-effort */ }
      if (typeof g.announceLibraryChange === 'function') g.announceLibraryChange('changed', op);
      ok = true;
    } catch (e) {
      // Nothing reloads: the page keeps saving, and the marker stays if a write landed part way.
      if (typeof g.setStoreWriteFence === 'function') g.setStoreWriteFence(false);
      if (typeof g.__freezePersistState === 'function') g.__freezePersistState(false);
      if (typeof g.announceLibraryChange === 'function') g.announceLibraryChange('unchanged', op);
      console.warn('[merge] undo failed', e);
    }
  }, waitMs);
  if (ok) { (g.location || window.location).reload(); return true; }
  if (typeof g.showToast === 'function') {
    const what = copy && copy.kind === 'replace' ? 'restore' : 'merge';
    g.showToast({ id: 'vot-toast-merge', className: 'vot-toast', text: ran ? 'Could not undo the ' + what + ' just now. Try again.' : deviceCopy('Something else on this phone is still saving. Try Undo again in a moment.'), durationMs: 6000 });
  }
  return false;
}

/** The sheet itself: mounted once, always (AppShellOverlays); it shows only when a merge left a result. */
export function MergeResultSheet() {
  const [result, setResult] = React.useState(/** @type {any} */ (() => readResult()));
  const [undoable, setUndoable] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    try {
      const undone = localStorage.getItem(MERGE_UNDONE_KEY);
      if (undone) {
        localStorage.removeItem(MERGE_UNDONE_KEY);
        const show = /** @type {any} */ (globalThis).showToast;
        const text = (undone === 'replace' ? 'Restore undone.' : 'Merge undone.') + deviceCopy(' This phone is back as it was.');
        if (typeof show === 'function') show({ id: 'vot-toast-merge', className: 'vot-toast', text, durationMs: 5000 });
      }
    } catch (_e) { /* no storage */ }
    if (!result) return;
    let live = true;
    readMergeUndo().then((copy) => {
      if (!live) return;
      const fresh = !!copy && copy.token === result.token && Date.now() - copy.at < MERGE_UNDO_KEEP_MS;
      if (copy && !fresh) void dropMergeUndo();
      setUndoable(fresh);
    });
    return () => { live = false; };
  }, [result]);
  if (!result) return null;
  const words = mergeResultWords(result);
  const done = () => {
    try { localStorage.removeItem(MERGE_RESULT_KEY); } catch (_e) { /* no storage */ }
    void dropMergeUndo();
    setResult(null);
  };
  const undo = async () => {
    if (busy) return;
    setBusy(true);
    const copy = await readMergeUndo();
    if (!copy || copy.token !== result.token) { setBusy(false); setUndoable(false); return; }
    const ok = await runMergeUndo(copy);
    if (!ok) setBusy(false);
  };
  return (
    <ActionSheet id="merge-result-sheet" open onClose={done} title={words.title} portal className="merge-result">
      {words.lines.map((l, i) => <p key={i} className="ws3-sheet-text merge-result-line">{l}</p>)}
      {!undoable && !result.failed ? null : !undoable ? <p className="ws3-sheet-text merge-result-line">The copy to undo it with is gone.</p> : null}
      <div className="merge-result-actions">
        {result.failed
          ? <>{undoable ? <UiButton kind="primary" wide disabled={busy} onClick={undo}>{busy ? 'Undoing…' : (result.kind === 'replace' ? 'Undo the restore' : 'Undo the merge')}</UiButton> : null}<UiButton wide onClick={done}>Keep as it is</UiButton></>
          : <><UiButton kind="primary" wide onClick={done}>Done</UiButton>{undoable ? <UiButton wide disabled={busy} onClick={undo}>{busy ? 'Undoing…' : 'Undo'}</UiButton> : null}</>}
      </div>
    </ActionSheet>
  );
}
