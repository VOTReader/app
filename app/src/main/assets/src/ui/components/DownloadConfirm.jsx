/* The one sheet that asks before anything is downloaded or removed, for a collection's Download (CollectionDownload)
   and the chooser's Apply. It says what is added and removed, the size, the room left after, and the voice. Off Wi-Fi,
   past 100 MB, its buttons become Wait for Wi-Fi and Download now: no second sheet. */

import { ActionSheet } from './SelectField.jsx';
import { ListGroup, ListRow, Notice, UiButton } from './UiParts.jsx';
import { DownloadIcon, formatBytes } from './OfflineAudioControls.jsx';
import { VoicePickSheet } from './VoicePicker.jsx';
import { networkType } from '../../utils/download-gate.js';
import { deviceCopy } from '../../utils/device-word.js';
import { IconFrame } from './UiIcon.jsx';

/** On mobile data, a download past this asks about Wi-Fi first (brief 3e). */
export const MOBILE_ASK_BYTES = 100e6;

export function TrashIcon() {
  return <IconFrame className="offline-icon"><path d="M5 7h14" /><path d="M9 7V5h6v2" /><path d="M7 7l1 12h8l1-12" /><path d="M10.5 10.5v5.5" /><path d="M13.5 10.5v5.5" /></IconFrame>;
}

/**
 * "Wait for Wi-Fi": the items go to the store at once as Wi-Fi only, so they outlive a close. Kept here is only what
 * the chooser says: how many still wait while the connection is mobile. The open chooser subscribes (subscribeHeld).
 */
let _held = /** @type {null | { off: any, urls: Set<string> }} */ (null);
/** @type {Set<() => void>} */
const _heldSubs = new Set();
function _heldChanged() {
  for (const cb of [..._heldSubs]) { try { cb(); } catch (_e) { /* one listener never stops the rest */ } }
}
/** @param {() => void} cb @returns {() => void} unsubscribe */
export function subscribeHeld(cb) {
  _heldSubs.add(cb);
  return () => { _heldSubs.delete(cb); };
}
function _connection() {
  const n = typeof navigator !== 'undefined' ? /** @type {any} */ (navigator) : null;
  return n ? n.connection || n.mozConnection || n.webkitConnection || null : null;
}
/** The connection changed: the store starts the plan on Wi-Fi itself; the line re-reads. */
function _onConnection() { _heldChanged(); }
/** @param {any} off @param {any[]} items */
export function holdForWifi(off, items) {
  off.download(items.map((i) => ({ ...i, wifi: true })));
  const urls = new Set(_held && _held.off === off ? _held.urls : []);
  for (const i of items) urls.add(i.url);
  _held = { off, urls };
  const c = _connection();
  if (c && typeof c.addEventListener === 'function') {
    if (typeof c.removeEventListener === 'function') c.removeEventListener('change', _onConnection);
    c.addEventListener('change', _onConnection);
  }
  _heldChanged();
}
/** @returns {number} the held plan's recordings still waiting for Wi-Fi now */
export function heldForWifi() {
  if (!_held || networkType() !== 'cellular') return 0;
  let n = 0;
  for (const u of _held.urls) if (_held.off.statusOf(u) === 'queued') n += 1;
  return n;
}

/** @typedef {{ id: string, label: string, line: string }} ConfirmRow a collection or book: its name, and what of it moves */

/**
 * @param {{ open: boolean, onClose: () => void, title: string, add?: ConfirmRow[], remove?: ConfirmRow[], split?: string,
 *   addBytes?: number | null, addKnown?: number, removeBytes?: number, free?: number, disabled?: boolean, warn?: string,
 *   note?: string, voice?: { value: string, options: Array<{ id: string, label: string }>, onPick: (id: string) => void } | null,
 *   link?: { label: string, onClick: () => void } | null, onApply: (now: boolean) => void }} props
 *   addBytes = the bytes to fetch (null while a size is unknown; addKnown is then what is known); free = free bytes
 *   (negative when the phone cannot tell); onApply(true) fetches now, onApply(false) holds it for Wi-Fi.
 */
export function DownloadConfirmSheet({ open, onClose, title, add = [], remove = [], split = '', addBytes = null, addKnown = 0,
  removeBytes = 0, free = -1, disabled = false, warn = '', note = '', voice = null, link = null, onApply }) {
  const [picking, setPicking] = React.useState(false);
  if (!open) return null;
  if (picking && voice) {
    return (
      <VoicePickSheet open near={false} onClose={() => setPicking(false)} title="Which voice to download" value={voice.value}
        options={voice.options} onChange={voice.onPick} />
    );
  }
  const adding = add.length > 0 && (addBytes == null || addBytes > 0 || addKnown > 0);
  const removing = remove.length > 0;
  const size = addBytes != null ? (addBytes ? formatBytes(addBytes) : '') : addKnown ? 'at least ' + formatBytes(addKnown) : '';
  const after = free >= 0 && addBytes != null ? free - addBytes + removeBytes : -1;
  // One thing, nothing removed: its row and the button say the size, so the summary says only the room left.
  const single = add.length === 1 && !removing;
  const summary = [
    adding && size && !single ? 'Downloads ' + size : '',
    removing && removeBytes ? 'frees ' + formatBytes(removeBytes) : '',
    after > 0 ? formatBytes(after) + ' left after' : '',
  ].filter(Boolean).join(' · ');
  // Off Wi-Fi past 100 MB waiting is the gold button, and "Download now" names the size it spends.
  const wifi = adding && (addBytes || 0) > MOBILE_ASK_BYTES && networkType() === 'cellular';
  const spend = formatBytes(addBytes || addKnown);
  // The button says what it does: "Download 238 MB", "Remove", "Download and remove". Number and unit in one nowrap
  // span: .ui-btn is inline-flex, so bare text beside it would be two items that never wrap.
  const go = adding && removing ? 'Download and remove'
    : removing && !adding ? 'Remove'
      : <span>Download{size && addBytes != null ? <>{' '}<span className="ui-nowrap">{size}</span></> : null}</span>;
  const voiceName = voice ? (voice.options.find((o) => o.id === voice.value) || voice.options[0] || { label: '' }).label : '';
  /** @param {ConfirmRow} g @param {boolean} out */
  const row = (g, out) => (
    <div key={(out ? 'r' : 'a') + g.id} className={'dl-sheet-row' + (out ? ' is-remove' : '')}>
      {out ? <TrashIcon /> : <DownloadIcon />}<span><strong>{g.label}</strong><small>{g.line}</small></span>
    </div>
  );
  return (
    <ActionSheet open onClose={onClose} title={title} className="dl-sheet listen-dl-sheet dl-confirm-sheet"
      confirm={wifi
        ? { label: 'Wait for Wi-Fi', disabled, onConfirm: () => onApply(false), stacked: true,
          alt: { label: spend ? 'Download now · ' + spend : 'Download now', onClick: () => onApply(true) } }
        : { label: /** @type {any} */ (go), disabled, onConfirm: () => onApply(true) }}>
      <div className="dl-sheet-body">
        {split ? <p className="dl-sheet-split">{split}</p> : null}
        {add.length && !single ? <div className="dl-sheet-kicker">Add</div> : null}
        {add.map((g) => row(g, false))}
        {removing ? <div className="dl-sheet-kicker is-remove">Remove</div> : null}
        {remove.map((g) => row(g, true))}
      </div>
      {summary ? <p className="dl-sheet-summary">{summary}</p> : null}
      {voice ? (
        <ListGroup inset ariaLabel="Which voice to download">
          <ListRow noLead one title="Voice" value={voiceName} onClick={() => setPicking(true)} />
        </ListGroup>
      ) : null}
      {warn ? <p className="listen-dl-warn" role="alert">{warn}</p> : null}
      {wifi ? <Notice icon="wifi" className="dl-confirm-wifi" title={deviceCopy('The phone is not on Wi-Fi')} /> : null}
      {note ? <p className="listen-dl-note">{note}</p> : null}
      {link ? <UiButton kind="text" small className="dl-confirm-link" onClick={() => { onClose(); link.onClick(); }}>{link.label}</UiButton> : null}
    </ActionSheet>
  );
}
