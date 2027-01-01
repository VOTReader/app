/* ═══════════════════════════════════════════════════════════════
   OTHER TABS — another tab's Clear All, Import or Restore is the library now (W8)
   ═══════════════════════════════════════════════════════════════
   ES module. Bundled into bundle-b: HydrationGate starts the watch; Clear All and
   Import (utils/backup-flow.js, bundle-d) reach announceLibraryChange through the
   window global _entry-b.js publishes; data-safety's Restore imports it.

   The bug (sweep 2026-10-13, W8). Tab A clears everything (deletes 'votreader') or
   imports a backup (writes into it). Tab B, still open on the old library, saved its
   history, reading stats, streak or audio positions next: a whole-value put that
   recreated the deleted database, or wrote the old copy over the import.

   Two signals reach tab B:
   - IndexedDB's versionchange (idb-adapter.js onVersionChange): another connection
     deleted the database, or a newer build is upgrading it. Every build sends it, so
     an old build's Clear All in another tab is caught too.
   - A message on the 'votreader-library' BroadcastChannel, for what versionchange
     cannot see (an Import or Restore writes into the database it keeps): 'changing'
     before the first write, then 'changed', or 'unchanged' when the operation stopped
     before writing anything. A tab that starts says 'asking', and one that is changing
     the library says 'changing' again: opened in the middle, it had heard nothing.
     One that sleeps in the background answers nothing: a restore's marker and the backup
     lock together say it too, once the lock is held for a second (a tab that tidies up
     after a dead restore holds it for a moment). And one that is closed in the middle says
     no more: once nobody holds the lock, what was changing has changed.
   The same channel carries 'saved' with a store's name, for a mark made in one window to show in the other (SHOWN).
   Told either of the two, tab B raises the remote write fence (stores/cached-store.js): no save
   reaches the database, so nothing old lands on the new library, and StorageHealth's
   banner asks for a reload. Every announcement names its operation (one page can start
   two); once every operation that said 'changing' said 'unchanged', the fence comes down
   and every save it held runs. 'changed' is final for the page. A
   database a newer build upgraded gets the "newer version" banner instead (v04-03),
   with the same hold.

   This page's own operation announces 'changing' first, so the versionchange its own
   Clear All sends this page is not another tab's, and a second tab that merely TRIES an
   import meanwhile (the backup lock refuses it) does not hold the page that is writing:
   a hold asked for during this page's operation starts when it ends. A page already held
   refuses its own Import and Restore (heldByOtherTab): their writes would not land. A
   message carrying this page's id is never another tab's, even from a second copy of
   this module bundled elsewhere (BroadcastChannel delivers to every OTHER channel
   object, same page or not).
═══════════════════════════════════════════════════════════════ */

import { IDBAdapter } from '../stores/idb-adapter.js';
import { setRemoteWriteFence, onMergeSaved, registeredStores } from '../stores/cached-store.js';
import { StorageHealth } from './storage-health.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { backupLockBusy, whenBackupLockFree } from './backup-lock.js';
import { RESTORE_INFLIGHT_KEY } from './restore-marker.js';

const CHANNEL = 'votreader-library';

/** This page's id, shared by every copy of this module in it. */
function _pageId() {
  const g = /** @type {any} */ (globalThis);
  if (!g.__votLibraryPageId) g.__votLibraryPageId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  return /** @type {string} */ (g.__votLibraryPageId);
}

/** @type {BroadcastChannel | null} */
let _channel = null;
/** @returns {BroadcastChannel | null} */
function _getChannel() {
  if (_channel) return _channel;
  try { if (typeof BroadcastChannel === 'function') _channel = new BroadcastChannel(CHANNEL); } catch (_e) { _channel = null; }
  return _channel;
}

/** Operations other tabs said were 'changing' and have not ended, as 'pageId|opId'. @type {Set<string>} */
const _changing = new Set();
/** Another tab changed the library or deleted the database: final for this page. */
let _changed = false;
/** A newer build upgraded the database: this build can never write it again. */
let _newer = false;
/** This page's own running operations (Clear All, Import, Restore), by the id 'changing' returned.
 *  One page can start two: its Restore holds the backup lock and writes while an Import tapped
 *  there meanwhile is refused (W8 refuter round 3). @type {Set<string>} */
const _ownOps = new Set();
let _opSeq = 0;
/** What the banner shows now. @type {'changing' | 'changed' | null} */
let _held = null;
/** @type {(() => void) | null} */
let _stop = null;

/** What the reader made himself shows in every window at once; the rest (history, totals) joins at a window's next save. */
const SHOWN = new Set(['vot-annotations', 'vot-links', 'vot-notes', 'vot-notebooks', 'vot-bookmarks', 'vot-journal', 'vot-journal-notebooks', 'vot-reading-plans']);
/** Saved by another window and not taken in yet. @type {Set<string>} */
const _saved = new Set();
/** Not while nobody looks at this window, nor while he writes in it: a note or an entry deleted over there would close with his words in it. */
function _takeSaved() {
  if (!_saved.size || document.visibilityState === 'hidden' || document.querySelector('textarea')) return;
  for (const s of registeredStores()) if (_saved.has(s._idbStoreName)) void s._takeIn();
  _saved.clear();
}

/** @param {'changing' | 'changed' | 'unchanged' | 'asking' | 'saved'} kind @param {string} [op] */
function _tell(kind, op) {
  const ch = _getChannel();
  if (ch) { try { ch.postMessage({ kind: kind, from: _pageId(), op: op }); } catch (_e) { /* best-effort: their versionchange still covers a Clear All */ } }
}

/**
 * Tell the other open tabs what this one is doing to the library. Never throws.
 * 'changing' starts one of this page's operations and returns its id; 'changed' or 'unchanged'
 * ends the operation that id names (every one of them when none is given).
 * @param {'changing' | 'changed' | 'unchanged'} kind
 * @param {string} [op]
 * @returns {string | undefined}
 */
export function announceLibraryChange(kind, op) {
  let id = op;
  if (kind === 'changing') { id = _pageId() + '#' + (++_opSeq); _ownOps.add(id); }
  else if (id) _ownOps.delete(id);
  else _ownOps.clear();
  _tell(kind, id);
  if (!_ownOps.size) _sync();   // a hold another tab asked for while this page's operations ran starts now
  return kind === 'changing' ? id : undefined;
}

/**
 * Is another tab changing the library, or has one changed it, under this page? Then this page's
 * writes are held, and its own Import or Restore would land nothing (backup-flow, data-safety).
 * @returns {boolean}
 */
export function heldByOtherTab() { return _changed || _changing.size > 0; }

/** Bring the hold, the fence and the banner in line with what the other tabs said. */
function _sync() {
  const want = _changed ? 'changed' : (_changing.size ? 'changing' : null);
  // This page's own operation is writing: a hold another tab asks for meanwhile starts when it
  // ends (an import that tab tries is refused by the backup lock); one already up stays up.
  if (!(_ownOps.size && _held === null) && want !== _held) {
    _held = want;
    try { StorageHealth.setLibraryElsewhere(want); } catch (_e) { /* the fence is what matters */ }
    try {
      DiagnosticLog.warn('data-health', want === null ? 'another tab stopped before changing the library; this tab saves again'
        : 'another tab ' + (want === 'changing' ? 'is changing' : 'changed') + ' the library (Clear All, Import or Restore); this tab saves nothing until it reloads');
    } catch (_e) { /* logging never breaks the hold */ }
  }
  setRemoteWriteFence(_newer || _held !== null);
}

/** @type {(() => void) | null} */
let _stopLock = null;
/** An operation is under way in `key`; it ends with the backup lock at the latest. @param {string} key */
function _underWay(key) {
  _changing.add(key);
  if (!_stopLock) _stopLock = whenBackupLockFree(() => {
    _stopLock = null;
    if (_changing.size) { _changing.clear(); _changed = true; _sync(); }
  });
}

/** Another tab's restore may sleep, and say nothing: the backup lock taken at two looks a second apart is one under way
 *  (a tab that tidies up holds it for a moment), and free it is none. @param {number} [first] */
function _look(first) {
  void backupLockBusy().then((busy) => {
    if (!_stop) return;
    if (!busy) _changing.delete('lock');
    else if (first) { setTimeout(_look, 1000); return; } else _underWay('lock');
    _sync();
  });
}

/** @param {any} data */
function _onMessage(data) {
  if (!data || typeof data !== 'object' || typeof data.from !== 'string' || data.from === _pageId()) return;
  if (data.kind === 'asking') { for (const op of _ownOps) _tell('changing', op); return; }
  if (data.kind === 'saved') { _saved.add(data.op); _takeSaved(); return; }
  const key = data.from + '|' + (typeof data.op === 'string' ? data.op : '');
  /** End the operation named, or every one of that page's when none is named. */
  const end = () => {
    if (typeof data.op === 'string') { _changing.delete(key); return; }
    for (const k of Array.from(_changing)) if (k.indexOf(data.from + '|') === 0) _changing.delete(k);
  };
  if (data.kind === 'changing') _underWay(key);
  else if (data.kind === 'changed') { end(); _changed = true; }
  else if (data.kind === 'unchanged') { end(); if (_changing.has('lock')) _look(1); }   // that one's, or another's
  else return;
  _sync();
}

/** @param {{ newVersion?: number | null }} ev */
function _onVersionChange(ev) {
  const next = ev && typeof ev.newVersion === 'number' ? ev.newVersion : null;
  if (next !== null && next > IDBAdapter.DB_VERSION) {
    _newer = true;
    try { StorageHealth.setVersionTooNew(true); } catch (_e) { /* the fence is what matters */ }
    try { DiagnosticLog.warn('data-health', 'a newer VOTReader (v' + next + ') upgraded the database in another tab; this tab saves nothing'); } catch (_e) { /* logging only */ }
    _sync();
    return;
  }
  // This page's own Clear All deleted it (it announced 'changing' first): its reload follows.
  if (_ownOps.size) return;
  _changed = true;
  _sync();
}

/**
 * Start watching for the other tabs (HydrationGate, once, before the stores load).
 * Idempotent. Returns the stop.
 * @returns {() => void}
 */
export function watchOtherTabs() {
  if (_stop) return _stop;
  const offVersion = IDBAdapter.onVersionChange(_onVersionChange);
  const ch = _getChannel();
  /** @param {MessageEvent} e */
  const onMessage = (e) => _onMessage(e && e.data);
  if (ch) ch.addEventListener('message', onMessage);
  _tell('asking');
  onMergeSaved((name) => { if (SHOWN.has(name)) _tell('saved', name); _takeSaved(); });
  document.addEventListener('visibilitychange', _takeSaved);
  let marker = null;
  try { marker = localStorage.getItem(RESTORE_INFLIGHT_KEY); } catch (_e) { /* no storage */ }
  if (marker) _look(1);
  _stop = () => {
    if (offVersion) offVersion();
    if (ch) ch.removeEventListener('message', onMessage);
    onMergeSaved(null);
    document.removeEventListener('visibilitychange', _takeSaved);
    _stop = null;
  };
  return _stop;
}

/** TEST-ONLY: stop the watch, close the channel, lift the hold. */
export function _resetOtherTabsForTests() {
  if (_stop) _stop();
  if (_channel) { try { _channel.close(); } catch (_e) { /* already closed */ } }
  _channel = null;
  if (_stopLock) _stopLock();
  _stopLock = null;
  _changing.clear();
  _changed = false;
  _newer = false;
  _ownOps.clear();
  _held = null;
  setRemoteWriteFence(false);
}
