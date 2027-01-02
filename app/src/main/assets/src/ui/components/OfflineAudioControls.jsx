/* What every screen shares that says something about a download: the store and the signal as hooks, sizes in words, the
   marks for what is here, a Remove with Undo. Choosing and confirming: DownloadChooser.jsx, DownloadConfirm.jsx. The
   words are "Download" and "On this phone", never "Save", which is for favourites. OfflineAudio and AudioPlayer are
   read as globals; without a store nothing here draws. */

import { showToast, showUndoToast } from '../../utils/toast.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';
import { phoneSize as formatBytes } from '../../utils/format-bytes.js';
import { IconFrame } from './UiIcon.jsx';

/** The phone keeps this much free beyond a download (OfflineAudioStore's SPACE_MARGIN). */
export const SPACE_MARGIN = 200 * 1024 * 1024;

/** @returns {any} the bundle-d store, or null on a host without it */
function _store() {
  return typeof OfflineAudio !== 'undefined' ? OfflineAudio : null;
}

/**
 * The store, where downloads are possible here (the Android app, or a browser that keeps recordings), else null.
 * Renders on every change.
 * @returns {any}
 */
export function useOfflineAudio() {
  const s = _store();
  useStoreVersion(s);
  // A Remove waiting out its Undo, or a download held for a signal, changes what every count says.
  React.useSyncExternalStore(_subPage, _pageVersion);
  const off = s && s.available() ? s : null;
  React.useEffect(() => { _announce(off); });
  return off;
}

/**
 * The app's one polite live region for downloads, made with the first control, so it is there before the first news.
 */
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
 * False with no signal, or when a request just failed at the network (NetStatus).
 * @returns {boolean}
 */
export function useOnline() {
  const net = typeof NetStatus !== 'undefined' ? NetStatus : null;
  useStoreVersion(net);
  return net ? !net.isOffline() : typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * One line at the top of a listening screen while there is no signal.
 * @param {{ text: string }} props
 */
export function OfflineNote({ text }) {
  if (useOnline()) return null;
  return <p className="offline-note" role="status">{text}</p>;
}

export { formatBytes };

/**
 * Where a unit (a row's reading, a whole collection) stands: all here, some on the way, or neither; and how many are
 * here.
 * @param {any} off the store
 * @param {string[]} urls
 */
export function unitState(off, urls) {
  let saved = 0;
  let busy = false;
  for (const u of urls) {
    const status = _leaving.has(u) ? 'none' : off.statusOf(u);
    if (status === 'saved') saved++;
    else if (status === 'downloading' || status === 'queued' || _held.some((it) => it.url === u)) busy = true;
  }
  const count = urls.length;
  return { status: count > 0 && saved === count ? 'saved' : busy ? 'downloading' : 'none', saved, count };
}

/* On top of the store: recordings whose Remove waits out its Undo (they count as gone), and downloads asked for with no
   signal on a store that can't wait for one. */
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
 * Remove with a 5 s Undo: every count drops it at once, the file goes with the toast, so Undo keeps the very file.
 * @param {any} off @param {string[]} urls @param {string} text the toast, "Removed Ruth · Chapter 2 · 3.3 MB"
 */
export function removeWithUndo(off, urls, text) {
  let undone = false;
  for (const u of urls) _leaving.add(u);
  _bumpPage();
  const back = () => { for (const u of urls) _leaving.delete(u); _bumpPage(); };
  showUndoToast(REMOVED_TOAST_ID, text, () => { undone = true; }, {
    durationMs: REMOVE_UNDO_MS, onHide: () => { if (!undone) off.remove(urls); back(); },
  });
}

/** @type {null | (() => void)} */
let _heldUnsub = null;

/**
 * Queued now, started when the signal is back. A store that waits by itself takes it at once; any other gets it from
 * here (only while the app is open).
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
  return <IconFrame className="offline-icon"><path d="M12 4v11" /><path d="M7 10.5l5 5 5-5" /><path d="M5 19.5h14" /></IconFrame>;
}
export function AlertIcon() {
  return <IconFrame className="offline-icon"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5" /><path d="M12 16.5v.01" /></IconFrame>;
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
    <IconFrame className="offline-ring">
      <circle className="offline-ring-track" cx="12" cy="12" r="9" />
      {all ? <path className="offline-ring-tick" d="M8 12.3l2.7 2.7L16 9.6" />
        : <circle className="offline-ring-arc" cx="12" cy="12" r="9" strokeDasharray={(c * Math.max(0.04, share)).toFixed(2) + ' ' + c.toFixed(2)} transform="rotate(-90 12 12)" />}
    </IconFrame>
  );
}

/** The small tick that ends a row's line once its recording is on the phone (pictures 14, 17). */
export function OnPhoneTick() {
  return <span className="offline-tick" role="img" aria-label={deviceCopy("On this phone")}><OnPhoneRing share={1} /></span>;
}

/**
 * "12 of 30 on this phone" beside a ring, or "All 30 on this phone"; nothing while none is here.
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
 * 'saved', 'part' (some chapters of a book), 'busy' (on its way) or 'none'.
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
 * The whole minutes a Listen plays, from the built-in lengths (loaded on first use); null while one is unknown.
 * `paced`: at his playback speed; songs always play at 1×.
 * @param {Array<{ url?: string }>} tracks @param {boolean} [paced] @returns {number | null}
 */
export function useListenMinutes(tracks, paced = false) {
  const store = /** @type {any} */ (globalThis).AudioLibraryStore;
  const lib = store && typeof store.getPlaybackRate === 'function' ? store : null;
  useStoreVersion(lib);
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
  return <IconFrame className="offline-icon"><path d="M7.5 18.5h9.8a3.7 3.7 0 0 0 .9-7.3 5.6 5.6 0 0 0-9.4-3" /><path d="M6.3 9.2A4.7 4.7 0 0 0 7.5 18.5" /><path d="M4 4l16 16" /></IconFrame>;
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

/** No signal, and it isn't here: the pill says so and this line says why. No download here (the owner's choice). */
export function NotOnPhone() {
  return (
    <>
      <div className="hero-play-row is-off"><NotOnPhonePill /></div>
      <p className="hero-offline-line" role="status">{deviceCopy('You’re offline. This recording isn’t on this phone.')}</p>
    </>
  );
}

/**
 * The tick in a history or Up next row whose recording is here.
 * @param {{ url?: string }} props
 */
export function TrackOnPhone({ url }) {
  const off = useOfflineAudio();
  if (!off || typeof url !== 'string' || _leaving.has(url) || off.statusOf(url) !== 'saved') return null;
  return <>{' '}<OnPhoneTick /></>;
}
