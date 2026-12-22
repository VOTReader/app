/* ═══════════════════════════════════════════════════════════════════════
   CollectionDownload — a collection's one Download button (W3-listen, 2026-11-11)
   ═══════════════════════════════════════════════════════════════════════
   listen.html au-coll / au-dlcoll. Corbin 11-11: Downloads is the one place to
   download, so a single letter has no download control anywhere; a whole
   collection keeps ONE button beside Play all. It asks once in a short sheet
   (the count and size, the voice, the free space) and then reads
   "On this phone". Single letters or several collections: Open Downloads.
   Cluster D (bundle-d.js), with the screen that draws it. */

import { voiceOptions } from './VoicePicker.jsx';
import { DownloadConfirmSheet, holdForWifi } from './DownloadConfirm.jsx';
import { UiButton } from './UiParts.jsx';
import { SPACE_MARGIN, downloadWhenOnline, formatBytes, unitState, useOfflineAudio, useOnline } from './OfflineAudioControls.jsx';
import { countOf } from '../../utils/download-tree.js';
import { deviceCopy } from '../../utils/device-word.js';

/** The download doors' first row: the reader's Letter voice (the setting Listen plays). walk #12: said the way a
 *  reader would; the setting's own name is the label, so no line under it. */
const YOUR_LETTER_VOICE = Object.freeze({ id: '', label: 'Your Letter voice' });

/** The voice choices for a download: Your Letter voice, then each reader as the one voice sheet lists them (listen
 *  item 1). @param {string[] | null} readers the reader codes this collection has @returns {{ id: string, label: string, desc?: string }[]} */
export function downloadVoiceOptions(readers) {
  return voiceOptions({ readers, first: YOUR_LETTER_VOICE });
}

/** @param {any} t a player track @param {string} name */
function _item(t, name) {
  return { url: t.url, key: t.key || '', title: (name || t.title || '') + (t.partLabel ? ' · ' + t.partLabel : '') };
}

/**
 * @param {{ label: string, unitsFor: (voice: string) => Array<{ name: string, tracks: any[] }>, readers?: string[],
 *   onOpenDownloads: (tab: 'choose' | 'phone') => void }} props
 *   unitsFor(voice) = each recording of the collection in that voice ('' = the one Listen plays), named for the shelf
 */
export function CollectionDownload({ label, unitsFor, readers, onOpenDownloads }) {
  const off = useOfflineAudio();
  const online = useOnline();
  const [open, setOpen] = React.useState(false);
  const [voice, setVoice] = React.useState('');
  if (!off) return null;
  const units = unitsFor(voice).filter((u) => u.tracks.length);
  const urls = units.flatMap((u) => u.tracks.map((t) => t.url));
  if (!urls.length) return null;
  const u = unitState(off, urls);
  // Fix list 13: whether the collection is on the phone is decided for the voice Listen plays. A picked voice that is
  // all there keeps the sheet (it says so), or the reader could not pick back the voice they wanted.
  const base = voice ? unitState(off, unitsFor('').flatMap((x) => x.tracks.map((t) => t.url))) : u;
  if (base.status === 'saved') {
    return <UiButton icon="check" onClick={() => onOpenDownloads('phone')} ariaLabel={deviceCopy('On this phone: ') + label}>{deviceCopy("On this phone")}</UiButton>;
  }
  if (u.status === 'downloading') {
    // Of what was asked for and what is here already: one letter on its way is not "0 of 30".
    const states = units.map((x) => unitState(off, x.tracks.map((t) => t.url)).status);
    const done = states.filter((s) => s === 'saved').length;
    return <UiButton icon="dl" onClick={() => onOpenDownloads('phone')}>{'Downloading · ' + done + ' of ' + (done + states.filter((s) => s === 'downloading').length)}</UiButton>;
  }
  const todo = units.filter((x) => !x.tracks.every((t) => off.statusOf(t.url) === 'saved'));
  const tracks = todo.flatMap((x) => x.tracks.filter((t) => off.statusOf(t.url) !== 'saved').map((t) => _item(t, x.name)));
  const need = tracks.reduce((n, t) => (n === null || !off.sizeOf(t.url) ? null : n + off.sizeOf(t.url)), /** @type {number | null} */ (0));
  const free = off.freeBytes();
  const noRoom = need !== null && free > 0 && need + SPACE_MARGIN > free;
  const options = downloadVoiceOptions(readers);
  const some = units.length - todo.length;
  const ask = () => { off.refresh(); off.requestSizes(urls); setOpen(true); };
  // Another voice is other files: their sizes are asked for too (the size on the button, the room check).
  const pick = (/** @type {string} */ v) => {
    setVoice(v);
    const theirs = unitsFor(v).flatMap((x) => x.tracks.map((t) => t.url));
    if (theirs.length) off.requestSizes(theirs);
  };
  const runsClosed = typeof off.runsClosed === 'function' && off.runsClosed();
  /** @param {boolean} now */
  const apply = (now) => { if (now) downloadWhenOnline(off, tracks); else holdForWifi(off, tracks); setOpen(false); };
  return (
    <>
      <UiButton icon="dl" onClick={ask} ariaLabel={'Download ' + label}>{some && todo.length ? 'Download the other ' + todo.length : 'Download'}</UiButton>
      {/* listen item 2: the one confirm sheet, shared with the Downloads chooser's Apply. */}
      <DownloadConfirmSheet open={open} onClose={() => setOpen(false)} title={'Download ' + label}
        add={[{ id: 'c', label, line: todo.length ? [countOf(todo.length, 'recording'), need ? formatBytes(need) : ''].filter(Boolean).join(' · ') : deviceCopy('All on this phone') }]}
        addBytes={tracks.length ? need : 0} free={free > 0 ? free : -1} disabled={noRoom || !tracks.length}
        warn={noRoom ? deviceCopy('Not enough room: free some space on the phone first.') : ''}
        voice={{ value: voice, options, onPick: pick }}
        note={(runsClosed ? 'It continues with VOTReader closed.' : 'Keep VOTReader open until it finishes.')
          + (online ? '' : ' It starts when you are back online.')
          + ' To pick single letters or several collections, open Downloads.'}
        link={{ label: 'Open Downloads', onClick: () => onOpenDownloads('choose') }}
        onApply={apply} />
    </>
  );
}
