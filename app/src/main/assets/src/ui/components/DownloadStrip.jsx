/* The Downloads screen's progress: the queue by count and bytes, a time left once the speed is known, and each wait in
   its own words ("Waiting for storage space · Needs 340 MB more room"); "No connection" only when nothing else explains
   it. Cancel asks first. An older store without the queue calls is read by pending() and waiting(). */

import { formatBytes, useOnline } from './OfflineAudioControls.jsx';
import { UiButton } from './UiParts.jsx';
import { ConfirmStrip } from './ConfirmStrip.jsx';
import { countOf, formatLength } from '../../utils/download-tree.js';
import { deviceCopy } from '../../utils/device-word.js';

/** @param {any} off @param {string} name @returns {any} the store's answer, or undefined where it has no such call */
function _ask(off, name) {
  return typeof off[name] === 'function' ? off[name]() : undefined;
}

/** "1.2 of 4.4 GB", or '' unknown. @param {number} done @param {number} total */
function _ofBytes(done, total) {
  if (!(total > 0)) return '';
  const a = formatBytes(done) || '0 MB';
  const b = formatBytes(total);
  const unit = (s) => s.replace(/^[\d.,]+\s*/, '');
  return unit(a) === unit(b) ? a.replace(/\s*[A-Za-z]+$/, '') + ' of ' + b : a + ' of ' + b;
}

/**
 * What it says (the Downloads row on Listen says line1 too), or null with nothing on its way or to try again.
 * @param {any} off @param {boolean} online
 * @returns {{ reason: string | null, line1: string, line2: string, cls: string, count: number, later: number,
 * leftBytes: string, done: number, total: number, pct: number | null } | null}
 */
export function stripModel(off, online) {
  const pending = typeof off.pending === 'function' ? off.pending() : { busy: 0, failed: [] };
  const paused = _ask(off, 'paused') === true;
  const left = _ask(off, 'left');
  const batch = _ask(off, 'batch');
  const count = left && left.count >= 0 ? left.count : pending.busy;
  const later = pending && Array.isArray(pending.failed) ? pending.failed.length : 0;
  if (!count && !(later && typeof off.later === 'function')) return null;
  let reason = _ask(off, 'reason');
  if (reason === undefined) reason = typeof off.waiting === 'function' && off.waiting() ? 'wifi' : null;
  if (!count) reason = 'later';
  // No connection only where nothing else explains the wait: space and a retry keep their own words (defect 25).
  if (!online && !paused && reason == null) reason = 'offline';
  if (paused && count) reason = 'paused';
  const leftBytes = left && left.bytes > 0 ? formatBytes(left.bytes) : '';
  const total = batch && batch.total > 0 ? batch.total : 0;
  const done = total ? Math.min(batch.done, total) : 0;
  const o = _ask(off, 'overall');
  const bytes = o ? _ofBytes(o.doneBytes, o.totalBytes) : '';
  const counts = total ? done.toLocaleString('en-US') + ' of ' + countOf(total, 'recording') : '';
  const soon = o && o.secondsLeft ? 'about ' + formatLength(o.secondsLeft) + ' left' : '';
  const laterWords = later ? countOf(later, 'recording') + ' didn’t download yet' : '';
  const need = _ask(off, 'need');
  let line1 = '';
  let line2 = '';
  let cls = '';
  if (reason === 'later') {
    line1 = 'Didn’t download yet · ' + countOf(later, 'recording');
    line2 = 'It tries again by itself';
    cls = 'is-waiting';
  } else if (reason === 'paused') {
    line1 = 'Paused' + (counts ? ' · ' + counts : ' · ' + countOf(count, 'recording') + ' left');
    line2 = [bytes || (leftBytes ? leftBytes + ' left' : ''), laterWords].filter(Boolean).join(' · ');
    cls = 'is-paused';
  } else if (reason === 'wifi') {
    line1 = 'Waiting for Wi-Fi · ' + count + ' left';
    line2 = leftBytes;
    cls = 'is-waiting';
  } else if (reason === 'space') {
    line1 = 'Waiting for room · ' + count + ' left';
    // The real shortfall (defect 24: it said the bytes left, not the room missing).
    line2 = need > 0 ? 'Needs ' + formatBytes(need) + ' more room' : 'Remove some downloads to continue';
    cls = 'is-waiting';
  } else if (reason === 'offline') {
    line1 = 'You’re offline · ' + count + ' left';
    line2 = 'Starts again when you’re online';
    cls = 'is-waiting';
  } else if (reason === 'tab') {
    // lw-data-24b: the app open in another tab (or window) is downloading; this one goes on when it is done.
    line1 = 'Waiting for another tab · ' + count + ' left';
    line2 = 'This one continues when the other is done';
    cls = 'is-waiting';
  } else if (reason === 'retrying') {
    line1 = 'Trying again · ' + count + ' left';
    line2 = 'The server didn’t answer';
    cls = 'is-waiting';
  } else {
    line1 = 'Downloading ' + (counts ? '· ' + counts : '· ' + countOf(count, 'recording') + ' to go');
    line2 = [bytes || (leftBytes ? leftBytes + ' left' : ''), soon, laterWords].filter(Boolean).join(' · ');
  }
  let pct = null;
  if (o && o.totalBytes > 0) pct = Math.round((o.doneBytes / o.totalBytes) * 100);
  else if (total) pct = Math.round((done / total) * 100);
  return { reason, line1, line2, cls, count, later, leftBytes, done, total, pct };
}

/**
 * The state, the set's name when one is on its way, the counts, the bar, and Pause | Cancel.
 * @param {{ off: any, name?: string, onMakeRoom?: () => void }} props onMakeRoom = show what is on the phone (the On
 * this phone tab); name = the one set on its way ("Volume Two"), else ''
 */
export function DownloadStrip({ off, name = '', onMakeRoom }) {
  const online = useOnline();
  const [asking, setAsking] = React.useState(false);
  const m = stripModel(off, online);
  if (!m) return null;
  const { reason, line1, line2, cls, pct, count, later } = m;
  const canPause = typeof off.pause === 'function';
  const stop = () => { off.cancelAll(); setAsking(false); };
  const n = count + later;
  const cut = line1.indexOf(' · ');
  const head = cut > 0 ? line1.slice(0, cut) : line1;
  const rest = cut > 0 ? line1.slice(cut + 3) : '';
  const title = name || rest || head;
  const sub = [name ? rest : '', line2].filter(Boolean).join(' · ');
  return (
    <div className={'ui-card dl-strip ' + cls}>
      {/* heard when it changes (Paused, Waiting for Wi-Fi), never at each count */}
      <p className="dl-strip-head" role="status">{head}</p>
      <p className="dl-strip-line1">{title}</p>
      {sub ? <p className="dl-strip-line2">{sub}</p> : null}
      {pct != null && (reason == null || reason === 'paused') ? (
        <span className="ui-progress dl-strip-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={'Downloads ' + pct + '% done'}>
          <span style={{ width: Math.max(2, pct) + '%' }} />
        </span>
      ) : null}
      <div className="dl-strip-actions">
        {reason === 'space' && onMakeRoom ? <UiButton small onClick={onMakeRoom}>Make room</UiButton> : null}
        {/* room made outside the app (photos taken off the phone) is not seen here: he says so */}
        {(reason === 'later' || reason === 'space') && typeof off.retryAll === 'function' ? <UiButton small onClick={() => off.retryAll()}>Try again now</UiButton> : null}
        {canPause && reason === 'paused' ? <UiButton small icon="play" onClick={() => off.resume()}>Continue</UiButton> : null}
        {canPause && count && reason !== 'paused' && reason !== 'space' ? <UiButton small icon="pause" onClick={() => off.pause()}>Pause</UiButton> : null}
        <button type="button" className="ui-btn is-small" onClick={() => setAsking(true)} aria-expanded={asking}>{canPause ? 'Cancel' : 'Cancel all'}</button>
      </div>
      {asking ? (
        <ConfirmStrip card className="dl-cancel-ask" label="Cancel downloads"          question={'Cancel ' + (n === 1 ? 'this download' : 'all ' + n.toLocaleString('en-US') + ' downloads') + '?'}
          lines={[deviceCopy('What is already on this phone stays.')]}
          cancelLabel="Keep downloading" yesLabel="Cancel downloads" onCancel={() => setAsking(false)} onConfirm={stop} />
      ) : null}
    </div>
  );
}
