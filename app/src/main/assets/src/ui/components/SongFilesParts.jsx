/* ═══════════════════════════════════════════════════════════════════════
   SongFilesParts — songs as MP3 files, for any music player, over utils/song-files.js
   ═══════════════════════════════════════════════════════════════════════
     SongFilesSheet   the publisher's ready-made zips of one list or of several (Songs' Download, a list's size button):
                      what they hold, one button that hands them to the browser in turn, and each a row of its own
     songFile         one song's own MP3, for its menu and its page
   Each zip unpacks to a folder named for its list; a list over 1 GB comes in parts that unpack into the same one. */

import { SongFiles, unpackWords } from '../../utils/song-files.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { formatSongBytes } from '../../utils/song-keep.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { useSongsOnline } from './SongKeepParts.jsx';
import { ActionSheet } from './SelectField.jsx';
import { ListGroup, ListRow, UiButton } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { NetStatus } from '../../utils/net-status.js';
import { sayDone } from './queue-menu.js';
import { networkType } from '../../utils/metered-link.js';

/** A music file. */
export function FileIcon() {
  return (
    <svg className="song-keep-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3.5h7l4 4V20.5H7zM14 3.5v4h4" /><path d="M12.5 17V11.5l3-1" /><circle cx="11" cy="17" r="1.5" />
    </svg>
  );
}

/** @returns {typeof SongFiles} */
function useSongFiles() {
  useStoreVersion(SongFiles);
  return SongFiles;
}

/** "63 songs" @param {number} n */
function songsWord(n) {
  return n.toLocaleString('en-US') + (n === 1 ? ' song' : ' songs');
}

/**
 * One song's own MP3, "Title - Maker.mp3", for its menu and its page. Null where the browser cannot save it, in the
 * Android app (no download handler there yet) and with no signal.
 * @param {any} song @returns {{ id: string, label: string, sub: string, icon: string, onSelect: () => void } | null}
 */
export function songFile(song) {
  if (SongFiles.availability() !== 'files' || NetStatus.isOffline()) return null;
  return {
    id: 'mp3', label: 'Download the MP3', sub: formatSongBytes(song.b) + ' · for any music player', icon: 'music',
    onSelect: () => { void SongFiles.downloadOne(song).then(() => sayDone(SongFiles.stateOfOne(song.id) === 'failed' ? 'Couldn’t download it. Try again.' : 'Saved to your Downloads folder: ' + song.t)); },
  };
}

/** What the files hold: a song both sung and spoken has an MP3 of each, so they are more than the songs. @param {number} n */
const mp3sWord = (n) => n.toLocaleString('en-US') + (n === 1 ? ' MP3' : ' MP3s');

/** "4 of 10 files" @param {number} n */
function filesWord(n) {
  return n === 1 ? '1 file' : n + ' files';
}

/** No-break: the dot holds to the word before it and a size keeps its unit (as the shelf sheet's button). */
const SEP = '\u00a0· ';
/** @param {number} b */
function sizeWord(b) {
  return formatSongBytes(b).replace(' ', '\u00a0');
}

/**
 * What the files of some lists hold, from the catalog now: the files, their songs and bytes, and the songs not in them
 * (newer than a list's file; not sorted yet, when it is everything; of a list whose file is missing).
 * @param {{ key: string, title: string }[]} shelves @param {boolean} [everything] @param {string[]} [lacking] the lists that have no file
 */
export function filesPlan(shelves, everything = false, lacking = []) {
  let n = 0, bytes = 0, out = lacking.concat(everything ? 'unsorted' : []).reduce((all, key) => all + SongCatalog.songsForKey(key, true).length, 0);
  for (const sh of shelves) {
    const z = SongFiles.zipOf(sh.key);
    if (!z) continue;
    n += z.n; bytes += z.b;
    out += Math.max(0, SongCatalog.songsForKey(sh.key, true).length - z.n);
  }
  return { files: SongFiles.everyFile(shelves), n, bytes, out };
}

/**
 * The MP3 files of a list, of a few, or of everything.
 * @param {{ onClose: () => void, title: string, shelves: { key: string, title: string }[], everything?: boolean, lacking?: string[] }} props
 */
export function SongFilesSheet({ onClose, title, shelves, everything = false, lacking }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  const plan = filesPlan(shelves, everything, lacking);
  if (!plan.files.length) return null;
  const st = files.allState();
  const total = plan.files.length;
  const left = plan.files.filter((f) => !st.started.has(f.id));
  let leftBytes = 0;
  for (const f of left) leftBytes += f.b;
  const native = files.availability() === 'native';
  const cellular = networkType() === 'cellular';
  const all = () => { void files.downloadAll(plan.files); return false; };
  const now = 'Download\u00a0now' + SEP + sizeWord(leftBytes);
  /** @type {any} */
  let confirm;
  if (st.busy) confirm = { label: 'Close', onConfirm: () => {}, alt: { label: 'Stop', onClick: () => { files.stopAll(); return false; } } };
  else if (!left.length) confirm = { label: 'Done', onConfirm: () => {}, only: true };
  else if (!online) confirm = { label: 'Go online to download', onConfirm: () => false, disabled: true };
  else if (st.waiting) confirm = { label: 'Keep waiting', onConfirm: () => {}, alt: { label: now, onClick: all } };
  // held4's rule on mobile data: waiting is the gold button, Download now the plain one with the size it spends.
  else if (cellular) confirm = { label: 'Wait for Wi-Fi', onConfirm: () => { files.waitForWifi(plan.files); return false; }, alt: { label: now, onClick: all } };
  else confirm = { label: (left.length === total ? 'Download' : 'Download the other ' + left.length) + SEP + sizeWord(leftBytes), onConfirm: all };
  const startedN = total - left.length;
  const status = st.busy ? 'Sending file ' + st.at + ' of ' + st.total + ' to your browser…'
    : st.waiting ? 'Waiting for Wi-Fi. Leave the app open.'
      : !left.length ? (total === 1 ? 'Started. Your browser shows how far it is.' : 'All ' + filesWord(total) + ' started. Your browser shows how far each one is.')
        : startedN ? startedN + ' of ' + filesWord(total) + ' started.'
          : cellular && online ? 'You aren’t on Wi-Fi. If you wait, leave the app open.' : '';
  return (
    <ActionSheet open onClose={onClose} title="MP3 files" sub={title} className="songs-keep-sheet songs-files-sheet songs-files-all-sheet" confirm={confirm}>
      <p className="songs-keep-facts"><FileIcon /><span>{mp3sWord(plan.n) + (plan.n > 1 ? ', one version of each song' : '') + SEP + sizeWord(plan.bytes) + SEP + (total > 1 ? total + '\u00a0zip\u00a0files' : 'one\u00a0zip\u00a0file')}</span></p>
      <p className="songs-keep-facts"><UiIcon name="dl" size="sm" /><span>{native ? 'Your browser saves ' + (total > 1 ? 'them' : 'it') + ' in your Downloads folder' : 'Goes to your Downloads folder'}</span></p>
      <p className="songs-keep-facts"><UiIcon name="info" size="sm" /><span>{unpackWords(total > 1)}</span></p>
      {plan.out ? <p className="songs-files-note">{(plan.out === 1 ? '1 song is' : songsWord(plan.out) + ' are') + ' not in ' + (total > 1 ? 'these files' : 'this file') + ' yet.'}</p> : null}
      {total > 1 ? <p className="songs-files-note">{native ? 'Each file opens in your browser. If one doesn’t start, tap it below.' : 'If your browser asks to download several files, tap Allow.'}</p> : null}
      {status ? <p className="songs-files-note songs-files-all-status" role="status">{status}</p> : null}
      {st.waiting ? <UiButton kind="text" className="songs-files-all-unwait" onClick={() => files.stopWaiting()}>Stop waiting</UiButton> : null}
      {total > 1 ? (
        <ListGroup label="The files" className="songs-files-all-list">
          {plan.files.map((f) => {
            const name = f.title + (f.parts > 1 ? ', part ' + f.part + ' of ' + f.parts : '');
            const done = st.started.has(f.id);
            return (
              <ListRow key={f.id} noLead title={name} meta={mp3sWord(f.n) + ' · ' + sizeWord(f.b)} chevron={false}
                mark={done ? { label: 'Started' } : null} ariaLabel={'Download ' + name + (done ? ', started' : '')}
                onClick={online ? () => files.downloadFile(f) : undefined} />
            );
          })}
        </ListGroup>
      ) : null}
    </ActionSheet>
  );
}
