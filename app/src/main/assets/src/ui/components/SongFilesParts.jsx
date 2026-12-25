/* ═══════════════════════════════════════════════════════════════════════
   SongFilesParts — songs as MP3 files, for any music player, over utils/song-files.js
   ═══════════════════════════════════════════════════════════════════════
     SongFilesSheet   the publisher's ready-made zips of one list or of several (Songs' Download, a list's size button):
                      what they hold, one button that hands them to the browser in turn, and each a row of its own
     SongFileRow      one song's "Download the MP3"
   Each zip unpacks to a folder named for its list; a list over 1 GB comes in parts that unpack into the same one. */

import { SongFiles, unpackWords } from '../../utils/song-files.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { formatSongBytes } from '../../utils/song-keep.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { useSongsOnline } from './SongKeepParts.jsx';
import { ActionSheet } from './SelectField.jsx';
import { ListGroup, ListRow, UiButton } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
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
 * A song page's "Download the MP3": the version Play plays, as "Title - Maker.mp3" in Downloads. Not drawn in the
 * Android app (no download handler there yet) or where the browser cannot.
 * @param {{ song: any }} props
 */
export function SongFileRow({ song }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  const avail = files.availability();
  if (!song || avail === 'native' || avail === 'none') return null;
  const st = files.stateOfOne(song.id);
  const meta = st === 'saving' ? 'Downloading…'
    : st === 'saved' ? 'Saved to your Downloads folder'
      : st === 'failed' ? 'Couldn’t download it. Tap to try again'
        : !online ? 'Go online to download'
          : formatSongBytes(song.b) + ' · plays in any music player';
  return (
    <ListRow noLead title="Download the MP3" meta={meta} chevron={false}
      onClick={online && st !== 'saving' ? () => { void files.downloadOne(song); } : undefined} />
  );
}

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
 * (newer than a list's file; not sorted yet, when it is everything).
 * @param {{ key: string, title: string }[]} shelves @param {boolean} [everything]
 */
export function filesPlan(shelves, everything = false) {
  let n = 0, bytes = 0, out = everything ? SongCatalog.songsForKey('unsorted', true).length : 0;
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
 * @param {{ onClose: () => void, title: string, shelves: { key: string, title: string }[], everything?: boolean }} props
 */
export function SongFilesSheet({ onClose, title, shelves, everything = false }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  const plan = filesPlan(shelves, everything);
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
      <p className="songs-keep-facts"><FileIcon /><span>{songsWord(plan.n) + ' · ' + formatSongBytes(plan.bytes) + (total > 1 ? ' · ' + total + ' zip files' : ' · one zip file')}</span></p>
      <p className="songs-keep-facts"><UiIcon name="dl" size="sm" /><span>{native ? 'Your browser saves ' + (total > 1 ? 'them' : 'it') + ' in your Downloads folder' : 'Goes to your Downloads folder'}</span></p>
      <p className="songs-keep-facts"><UiIcon name="info" size="sm" /><span>{unpackWords(total > 1)}</span></p>
      {plan.out ? <p className="songs-files-note">{(plan.out === 1 ? '1 newer song is' : songsWord(plan.out).replace(' songs', ' newer songs') + ' are') + ' not in ' + (total > 1 ? 'these files' : 'this file') + ' yet.'}</p> : null}
      {total > 1 ? <p className="songs-files-note">{native ? 'Each file opens in your browser. If one doesn’t start, tap it below.' : 'If your browser asks to download several files, tap Allow.'}</p> : null}
      {status ? <p className="songs-files-note songs-files-all-status" role="status">{status}</p> : null}
      {st.waiting ? <UiButton kind="text" className="songs-files-all-unwait" onClick={() => files.stopWaiting()}>Stop waiting</UiButton> : null}
      {total > 1 ? (
        <ListGroup label="The files" className="songs-files-all-list">
          {plan.files.map((f) => {
            const name = f.title + (f.parts > 1 ? ', part ' + f.part + ' of ' + f.parts : '');
            const done = st.started.has(f.id);
            return (
              <ListRow key={f.id} noLead title={name} meta={songsWord(f.n) + ' · ' + sizeWord(f.b)} chevron={false}
                mark={done ? { label: 'Started' } : null} ariaLabel={'Download ' + name + (done ? ', started' : '')}
                onClick={online ? () => files.downloadFile(f) : undefined} />
            );
          })}
        </ListGroup>
      ) : null}
    </ActionSheet>
  );
}
