/* A collection's one Download button, beside Play all. It asks once (size, voice, room left), then reads "On this
   phone". A single letter has none (the owner's choice). */

import { voiceOptions } from './VoicePicker.jsx';
import { DownloadConfirmSheet, holdForWifi } from './DownloadConfirm.jsx';
import { stripModel } from './DownloadStrip.jsx';
import { UiButton } from './UiParts.jsx';
import { SPACE_MARGIN, downloadWhenOnline, formatBytes, unitState, useOfflineAudio, useOnline } from './OfflineAudioControls.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { countOf } from '../../utils/download-tree.js';
import { deviceCopy } from '../../utils/device-word.js';

/** the first row: the setting Listen plays by, and who that is */
const yourLetterVoice = () => ({ id: '', label: 'Your Letter voice', desc: AudioPlayer.readerLabel(AudioPlayer.preferredReader()) || 'Each recording’s own reader' });

/**
 * Your Letter voice, then each reader. @param {string[] | null} readers the codes this collection has @returns {{ id:
 * string, label: string, desc?: string }[]}
 */
export function downloadVoiceOptions(readers) {
  return voiceOptions({ readers, first: yourLetterVoice() });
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
  // Whether it is on the phone goes by the voice Listen plays; a picked voice that is all there keeps the sheet, or he
  // couldn't pick another back.
  const base = voice ? unitState(off, unitsFor('').flatMap((x) => x.tracks.map((t) => t.url))) : u;
  if (base.status === 'saved') {
    return <UiButton icon="check" onClick={() => onOpenDownloads('phone')} ariaLabel={deviceCopy('On this phone: ') + label}>{deviceCopy("On this phone")}</UiButton>;
  }
  if (u.status === 'downloading') {
    // Of what was asked for and what is here already: one letter on its way is not "0 of 30".
    const states = units.map((x) => unitState(off, x.tracks.map((t) => t.url)).status);
    const done = states.filter((s) => s === 'saved').length;
    // Paused, or waiting for room or Wi-Fi: it says so, as Downloads does.
    const now = stripModel(off, online);
    return <UiButton icon="dl" onClick={() => onOpenDownloads('phone')}>{(now ? now.line1.split(' · ')[0] : 'Downloading') + ' · ' + done + ' of ' + (done + states.filter((s) => s === 'downloading').length)}</UiButton>;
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
        addBytes={tracks.length ? need : 0} free={off.freeToTell()} disabled={noRoom || !tracks.length}
        warn={noRoom ? deviceCopy('Not enough room: free some space on the phone first.') : ''}
        voice={{ value: voice, options, onPick: pick }}
        note={[runsClosed ? '' : 'Keep VOTReader open until it finishes.', online ? '' : 'It starts when you are back online.'].filter(Boolean).join(' ')}
        link={{ label: 'Choose in Downloads', onClick: () => onOpenDownloads('choose') }}
        onApply={apply} />
    </>
  );
}
