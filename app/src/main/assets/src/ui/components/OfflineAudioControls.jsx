/* ═══════════════════════════════════════════════════════════════════════
   OfflineAudioControls — Cluster H (bundle-d since lz1): downloads to the phone
   ═══════════════════════════════════════════════════════════════════════
   What every screen that says something about a download shares: the store
   and the signal as hooks, sizes in words, the marks for what is on this
   phone, and a Remove that can be taken back. Choosing and confirming a
   download is DownloadChooser.jsx and DownloadConfirm.jsx. Words:
   "Download" and "On this phone" - never "Save", which already means the
   listener's favorites.

   In the Android app and, since cf1 (2026-09-26), in a browser that keeps
   recordings (the PWA; an iPhone only from its Home Screen): OfflineAudio
   (utils/offline-audio.js) and AudioPlayer live in bundle-d and are read here
   as FREE GLOBALS: one store and one player for the whole app (see
   _entry-d.js). Where no store exists, nothing here renders.
   ═══════════════════════════════════════════════════════════════════════ */

import { hideToast, showToast } from '../../utils/toast.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';

/** The phone keeps this much free beyond a download (OfflineAudioStore's SPACE_MARGIN). */
export const SPACE_MARGIN = 200 * 1024 * 1024;

/** @returns {any} the bundle-d store, or null on a host without it */
function _store() {
  return typeof OfflineAudio !== 'undefined' ? OfflineAudio : null;
}

/**
 * Re-render on every download change. The store when downloads are possible here (the Android app, or a browser
 * that keeps recordings: cf1), else null.
 * @returns {any}
 */
export function useOfflineAudio() {
  const s = _store();
  React.useSyncExternalStore(
    React.useCallback((cb) => (s ? s.subscribe(cb) : () => {}), [s]),
    () => (s ? s.getVersion() : 0),
  );
  // A Remove waiting out its Undo, or a download held for a signal, changes what every count says.
  React.useSyncExternalStore(_subPage, _pageVersion);
  const off = s && s.available() ? s : null;
  React.useEffect(() => { _announce(off); });
  return off;
}

/** The app's one polite live region for downloads (n2-06), made at the first control's mount so it is there before
 *  the first news. The seq last read out: news from before it is not read. */
let _liveEl = /** @type {HTMLElement | null} */ (null);
let _heardSeq = -1;

/** Read the store's latest news out once (a batch started, the queue finished, a download failed). @param {any} off */
function _announce(off) {
  if (!off || typeof off.news !== 'function' || typeof document === 'undefined') return;
  const n = off.news();
  if (!n) return;
  if (!_liveEl || !_liveEl.isConnected) {
    _liveEl = document.createElement('p');
    _liveEl.className = 'sr-only';
    _liveEl.setAttribute('role', 'status');
    _liveEl.setAttribute('aria-live', 'polite');
    _liveEl.id = 'offline-audio-status';
    document.body.appendChild(_liveEl);
    if (_heardSeq < 0) _heardSeq = n.seq;
  }
  if (n.seq === _heardSeq) return;
  _heardSeq = n.seq;
  _liveEl.textContent = n.text;
}

/**
 * false while the phone has no signal, or a request just failed at the network: bundle-d's NetStatus global (one
 * store for the app, 2026-10-05). A host without it (a test) reads navigator.onLine.
 * @returns {boolean}
 */
export function useOnline() {
  const net = typeof NetStatus !== 'undefined' ? NetStatus : null;
  useStoreVersion(net);
  return net ? !net.isOffline() : typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * One calm line at the top of a listening screen while network-only features are off (Corbin 2026-10-05: "Disable
 * certain features when offline"). Renders nothing online.
 * @param {{ text: string }} props
 */
export function OfflineNote({ text }) {
  if (useOnline()) return null;
  return <p className="offline-note" role="status">{text}</p>;
}

/**
 * "18 MB", "6.4 MB", "1.5 GB" (decimal units, as a phone's storage screen shows them); '' for nothing.
 * @param {number} n bytes
 * @returns {string}
 */
export function formatBytes(n) {
  if (!(n > 0)) return '';
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, '') + ' GB';
  const mb = n / 1e6;
  return (mb < 10 ? mb.toFixed(1).replace(/\.0$/, '') : String(Math.round(mb))) + ' MB';
}

/**
 * Where a unit of recordings (one row's reading, or a whole collection) stands on the phone.
 * @param {any} off the store
 * @param {string[]} urls
 */
export function unitState(off, urls) {
  let saved = 0;
  let busy = 0;
  let moving = 0;
  /** @type {string | null} */
  let failed = null;
  let total = 0;
  let known = true;
  let savedBytes = 0;
  let doneBytes = 0;
  for (const u of urls) {
    const status = _leaving.has(u) ? 'none' : off.statusOf(u);
    const size = off.sizeOf(u);
    if (size) total += size; else known = false;
    if (status === 'saved') { saved++; savedBytes += size || 0; doneBytes += size || 0; }
    else if (status === 'downloading') { busy++; moving++; const p = off.progressOf(u); if (p) doneBytes += p.bytes; }
    else if (status === 'queued' || _held.some((it) => it.url === u)) busy++;
    else if (status === 'failed' && !failed) failed = off.failureOf(u) || 'network';
  }
  const n = urls.length;
  const status = n > 0 && saved === n ? 'saved' : busy ? 'downloading' : failed ? 'failed' : 'none';
  const percent = known && total > 0 ? Math.floor((doneBytes / total) * 100) : n ? Math.floor((saved / n) * 100) : 0;
  return {
    status, saved, count: n, failed, percent: Math.max(0, Math.min(99, percent)),
    // Queued behind other downloads, nothing of it on the phone or on its way yet: it says Waiting, not 0%.
    started: moving > 0 || saved > 0,
    bytes: known ? total : null,
    remaining: known ? total - savedBytes : null,
  };
}

/* What the page holds on top of the store: recordings whose Remove waits out its Undo (they count as gone at once),
   and downloads asked for with no signal on a store that cannot wait for one itself. */
const _leaving = new Set();
/** @type {Array<{ url: string, key: string, title: string }>} */
let _held = [];
let _pageVer = 0;
const _pageSubs = new Set();
/** @param {() => void} cb */
function _subPage(cb) { _pageSubs.add(cb); return () => { _pageSubs.delete(cb); }; }
function _pageVersion() { return _pageVer; }
function _bumpPage() { _pageVer++; for (const cb of [..._pageSubs]) cb(); }

/** A Remove is waiting out its Undo: the recording already reads as gone. @param {string} url */
export function isLeaving(url) { return _leaving.has(url); }

const REMOVE_UNDO_MS = 5000;
export const REMOVED_TOAST_ID = 'vot-toast-offline-removed';

/**
 * Remove with a 5 s Undo (brief section 7 item 14): every count drops it at once and the file goes when the toast
 * does, so Undo keeps the very file rather than downloading it again.
 * @param {any} off @param {string[]} urls @param {string} text the toast, "Removed Ruth · Chapter 2 · 3.3 MB"
 */
export function removeWithUndo(off, urls, text) {
  let undone = false;
  for (const u of urls) _leaving.add(u);
  _bumpPage();
  const back = () => { for (const u of urls) _leaving.delete(u); _bumpPage(); };
  // Toasts share one spot; this one carries an action, so the others step aside.
  document.querySelectorAll('.vot-toast.show').forEach((el) => { if (el.id && el.id !== REMOVED_TOAST_ID) hideToast(el.id); });
  showToast({
    id: REMOVED_TOAST_ID, className: 'vot-toast vot-toast-undo', durationMs: REMOVE_UNDO_MS, text,
    onHide: () => { if (!undone) off.remove(urls); back(); },
  });
  const el = document.getElementById(REMOVED_TOAST_ID);
  if (!el) return;
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'vot-undo-btn';
  undo.textContent = 'Undo';
  undo.addEventListener('click', () => { undone = true; hideToast(REMOVED_TOAST_ID); }, { once: true });
  el.appendChild(undo);
}

/** @type {null | (() => void)} */
let _heldUnsub = null;

/**
 * "Download when online" (brief 3j): queue it now; it starts when the signal returns. A store that waits for a
 * signal itself (dl-d2's `reason`: the phone app holds the head with reason 'offline') takes it at once; any other
 * store gets it from here the moment NetStatus says online (held for this visit to the app only).
 * @param {any} off @param {Array<{ url: string, key: string, title: string }>} items
 */
export function downloadWhenOnline(off, items) {
  const net = typeof NetStatus !== 'undefined' ? NetStatus : null;
  if (typeof off.reason === 'function' || !net || !net.isOffline()) { off.download(items); return; }
  _held = _held.concat(items.filter((it) => !_held.some((h) => h.url === it.url)));
  _bumpPage();
  showToast({ id: 'vot-toast-offline-held', className: 'vot-toast', ariaLive: 'polite', text: 'It will download when you’re back online.' });
  if (_heldUnsub) return;
  _heldUnsub = net.subscribe(() => {
    if (net.isOffline() || !_heldUnsub) return;
    const go = _held;
    _held = [];
    _heldUnsub();
    _heldUnsub = null;
    _bumpPage();
    if (go.length) off.download(go);
  });
}

export function DownloadIcon() {
  return <svg className="offline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11" /><path d="M7 10.5l5 5 5-5" /><path d="M5 19.5h14" /></svg>;
}
export function AlertIcon() {
  return <svg className="offline-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5" /><path d="M12 16.5v.01" /></svg>;
}

/** @param {any[][]} units each row's reading @returns {any[][]} the rows that have a recording */
function _rows(units) {
  return (Array.isArray(units) ? units : []).map((r) => (Array.isArray(r) ? r.filter((t) => t && typeof t.url === 'string') : [])).filter((r) => r.length);
}

/** @param {any} off @param {any[]} row */
function _rowSaved(off, row) {
  return row.every((t) => !_leaving.has(t.url) && off.statusOf(t.url) === 'saved');
}

/** A thin ring with a gold arc for the share on the phone; a tick in it once all of it is. @param {{ share: number }} props */
export function OnPhoneRing({ share }) {
  const all = share >= 1;
  const c = 2 * Math.PI * 9;
  return (
    <svg className="offline-ring" viewBox="0 0 24 24" aria-hidden="true">
      <circle className="offline-ring-track" cx="12" cy="12" r="9" />
      {all ? <path className="offline-ring-tick" d="M8 12.3l2.7 2.7L16 9.6" />
        : <circle className="offline-ring-arc" cx="12" cy="12" r="9" strokeDasharray={(c * Math.max(0.04, share)).toFixed(2) + ' ' + c.toFixed(2)} transform="rotate(-90 12 12)" />}
    </svg>
  );
}

/** The small tick that ends a row's line once its recording is on the phone (pictures 14, 17). */
export function OnPhoneTick() {
  return <span className="offline-tick" role="img" aria-label={deviceCopy("On this phone")}><OnPhoneRing share={1} /></span>;
}

/**
 * Under a collection's title: "12 of 30 on this phone" beside a ring, or "All 30 on this phone" (pictures 10, 14, 17).
 * Nothing while none of it is on the phone, or where downloads are not possible here.
 * @param {{ units: any[][] }} props units = each row's reading, counted as the rows count (Christmas once)
 */
export function OfflineCollectionMark({ units }) {
  const off = useOfflineAudio();
  if (!off) return null;
  const rows = _rows(units);
  const saved = rows.filter((r) => _rowSaved(off, r)).length;
  if (!saved) return null;
  const all = saved === rows.length;
  return (
    <p className={'offline-mark' + (all ? ' is-all' : '')}>
      <OnPhoneRing share={saved / rows.length} />
      <span>{all ? (rows.length === 1 ? deviceCopy('On this phone') : 'All ' + rows.length + deviceCopy(' on this phone')) : saved + ' of ' + rows.length + deviceCopy(' on this phone')}</span>
    </p>
  );
}

/**
 * Where a row's reading stands for its tick and its line: 'saved', 'part' (some chapters of a book on the phone),
 * 'busy' (on its way), or 'none'.
 * @param {any} off @param {any[]} tracks @returns {{ state: 'saved' | 'part' | 'none' | 'busy', saved: number, count: number }}
 */
export function rowOnPhone(off, tracks) {
  const urls = (Array.isArray(tracks) ? tracks : []).map((t) => t && t.url).filter((x) => typeof x === 'string');
  if (!off || !urls.length) return { state: 'none', saved: 0, count: urls.length };
  const u = unitState(off, urls);
  return { state: u.status === 'saved' ? 'saved' : u.status === 'downloading' ? 'busy' : u.saved ? 'part' : 'none', saved: u.saved, count: u.count };
}

/* ── The Listen hero (D4b; downloads brief 3a, 3j; pictures 15, 16, 21) ─────────────────────────────────────────── */

/**
 * The whole minutes a Listen plays, for "Listen · 12 min" (player brief 3f), from the lengths baked at build time
 * (D1, the lazy AudioLengths table, loaded here on first use); null while any recording of it has none.
 * `paced` (a reading, not a song): the minutes at the reader's playback speed, since that is how long it plays (C5:
 * "12 min" for a portion that plays in 8 at 1.5×). Songs always play at 1×, so their callers leave it off.
 * @param {Array<{ url?: string }>} tracks @param {boolean} [paced] @returns {number | null}
 */
export function useListenMinutes(tracks, paced = false) {
  const store = /** @type {any} */ (globalThis).AudioLibraryStore;
  const lib = store && typeof store.getPlaybackRate === 'function' ? store : null;
  React.useSyncExternalStore(
    React.useCallback((/** @type {() => void} */ cb) => (lib && typeof lib.subscribe === 'function' ? lib.subscribe(cb) : () => {}), [lib]),
    () => (lib && typeof lib.getVersion === 'function' ? lib.getVersion() : 0),
  );
  const rate = paced && lib ? Number(lib.getPlaybackRate()) : 1;
  const lengths = typeof AudioLengths !== 'undefined' ? AudioLengths : null;
  useStoreVersion(lengths ? lengths.lengthsStore : null);
  React.useEffect(() => { if (lengths && !lengths.lengthsLoaded()) void lengths.lengthsReady(); }, [lengths]);
  const list = Array.isArray(tracks) ? tracks : [];
  if (!lengths || !list.length) return null;
  let sec = 0;
  for (const t of list) {
    const s = t && typeof t.url === 'string' ? lengths.secondsOf(t.url) : null;
    if (s == null) return null;
    sec += s;
  }
  return Math.max(1, Math.round(sec / (rate > 0 && isFinite(rate) ? rate : 1) / 60));
}

export function CloudOffIcon() {
  return <svg className="offline-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 18.5h9.8a3.7 3.7 0 0 0 .9-7.3 5.6 5.6 0 0 0-9.4-3" /><path d="M6.3 9.2A4.7 4.7 0 0 0 7.5 18.5" /><path d="M4 4l16 16" /></svg>;
}

/** "4 of 10 MB": the unit said once when both halves share it. @param {number} done @param {number} total */
export function ofBytes(done, total) {
  const a = formatBytes(done) || '0 MB';
  const b = formatBytes(total);
  const unit = / (MB|GB)$/.exec(b);
  return (unit && a.endsWith(unit[0]) ? a.slice(0, -unit[0].length) : a) + ' of ' + b;
}

/** The disabled pill in a Listen's place, offline, for a recording not on the phone (pictures 15, 21). */
export function NotOnPhonePill() {
  return <button type="button" className="hero-play-pill is-off" disabled aria-label={deviceCopy("Not on this phone")}><CloudOffIcon /><span>{deviceCopy("Not on this phone")}</span></button>;
}

/**
 * Offline, and the Listen's recording is not on the phone (pictures 15, 21): the pill itself says "Not on this phone"
 * and the line says why. No download here (Corbin 11-11): Downloads is the one place to download.
 * @param {{ tracks?: any[], name?: string, line?: string }} props
 */
export function NotOnPhone({ line = deviceCopy('You’re offline. This isn’t on this phone.') }) {
  return (
    <>
      <div className="hero-play-row is-off"><NotOnPhonePill /></div>
      <p className="hero-offline-line" role="status">{line}</p>
    </>
  );
}

/**
 * The tick after a history or Up next row's line when its recording is on the phone (downloads brief 3h). Nothing
 * where downloads are not possible here.
 * @param {{ url?: string }} props
 */
export function TrackOnPhone({ url }) {
  const off = useOfflineAudio();
  if (!off || typeof url !== 'string' || _leaving.has(url) || off.statusOf(url) !== 'saved') return null;
  return <>{' '}<OnPhoneTick /></>;
}
