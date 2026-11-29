/* ═══════════════════════════════════════════════════════════════════════
   SongFilesParts — "Download the files" beside Keep (songs-sort, Corbin
   2026-11-28), over utils/song-files.js
   ═══════════════════════════════════════════════════════════════════════
     SongFilesAction  a playlist's line under Play all: the button, then how
                      far the download got, how it ended, Go on
     SongFilesSheet   what the download is before it starts: how many, how
                      big, where the files go, and the other way (keep in
                      the app)
     SongFileRow      a song page's "Download the MP3"
   Words: "Keep" is in the app (plays with no signal); "Download the files"
   is MP3s outside it. The sheet says both, so the two are told apart.
   ═══════════════════════════════════════════════════════════════════════ */

import { SongFiles, unpackWords } from '../../utils/song-files.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { formatSongBytes } from '../../utils/song-keep.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { useSongsOnline } from './SongKeepParts.jsx';
import { ActionSheet } from './SelectField.jsx';
import { ListGroup, ListRow } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';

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

/** The bytes of a list of songs. @param {any[]} songs */
function bytesOf(songs) {
  let b = 0;
  for (const s of songs) b += s && s.b > 0 ? s.b : 0;
  return b;
}

/**
 * What a playlist's download would be here: its way, how many songs and how big.
 * @param {string} pkey @param {any[]} songs
 */
function planOf(pkey, songs) {
  const way = SongFiles.wayFor(pkey);
  const z = way === 'zip' ? SongFiles.zipOf(pkey) : null;
  // A ready-made zip is rebuilt at most weekly for new songs: it can hold fewer than the set plays now. It is built
  // from each song's first basis, so a hybrid listed here by its second (a guest) is not in it and never joins it:
  // the sheet says so rather than counting it as newer (hub 11-28).
  const guests = z ? songs.filter((s) => SongCatalog.isShelfGuest(pkey, s)).length : 0;
  return { way, n: z ? z.n : songs.length, bytes: z ? z.b : bytesOf(songs), parts: z && z.p.length ? z.p.length : 1,
    newer: z ? Math.max(0, songs.length - guests - z.n) : 0, guests };
}

/**
 * Download the files of a playlist, before it starts (picture files-sheet).
 * @param {{ open: boolean, onClose: () => void, pkey: string, title: string, songs: any[], onKeep?: (() => void) | null }} props
 */
export function SongFilesSheet({ open, onClose, pkey, title, songs, onKeep = null }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  const { way, n, bytes, parts, newer, guests } = planOf(pkey, songs);
  if (!way) return null;
  const native = files.availability() === 'native';
  const where = way === 'zip'
    ? (native ? 'Opens your browser, which saves it to your Downloads folder' : 'Saved to your Downloads folder')
    : way === 'folder' ? 'Saved in a folder you choose' : 'Saved to your Downloads folder, one song at a time';  // The button is half the sheet wide: at 360 px "Download · 937 MB" wrapped as "Download" / "· 937 MB". The dot holds
  // to the word before it (no-break space, as answers-browse's SEP) and the size keeps its unit, so a wrap falls after the dot.
  const sep = ' · ';
  const size = formatSongBytes(bytes).replace(' ', ' ');
  const label = !online ? 'Needs a connection'
    : way === 'zip' ? (parts > 1 ? 'Download ' + parts + ' files' : 'Download') + sep + size
      : way === 'folder' ? 'Choose a folder' : 'Download ' + songsWord(n) + sep + size;
  const go = () => { void files.downloadSet(pkey, title, songs); };
  return (
    <ActionSheet open={open} onClose={onClose} title="Download the files" className="songs-keep-sheet songs-files-sheet"
      confirm={{ label, onConfirm: go, disabled: !online }}>
      <p className="songs-keep-for">{title}</p>
      <p className="songs-keep-facts"><FileIcon /><span>{songsWord(n) + ' · ' + formatSongBytes(bytes) + ' · MP3'}</span></p>
      <p className="songs-keep-facts"><UiIcon name="list" size="sm" /><span>{way === 'zip' ? (parts > 1 ? 'In ' + parts + ' zip files' : 'One zip file') + ', the songs numbered in playlist order, with a playlist file' : 'Numbered in playlist order, with a playlist file'}</span></p>
      {newer ? <p className="songs-files-note">{'The file has ' + n.toLocaleString('en-US') + '; ' + (newer === 1 ? '1 newer song plays here and joins it' : newer + ' newer songs play here and join it') + ' within a week.'}</p> : null}
      {guests ? <p className="songs-files-note">{(guests === 1 ? '1 song here sits on two shelves: it is in the other shelf\'s file, not this one.' : guests + ' songs here sit on two shelves: they are in the other shelf\'s file, not this one.')}</p> : null}
      <p className="songs-keep-facts"><UiIcon name="dl" size="sm" /><span>{where}</span></p>
      {way === 'zip' ? <p className="songs-keep-facts"><UiIcon name="info" size="sm" /><span>{unpackWords()}</span></p> : null}
      <p className="songs-keep-facts"><UiIcon name="music" size="sm" /><span>They play in any music player and can be passed on</span></p>
      {way === 'files' ? <p className="songs-files-note">Your browser may ask once to allow several downloads.</p> : null}
      {onKeep ? (
        <ListGroup className="songs-files-other">
          <ListRow noLead title="Or keep them in the app" meta="Plays here with no signal" onClick={onKeep} />
        </ListGroup>
      ) : null}
    </ActionSheet>
  );
}

/** @param {{ done: number, total: number }} p */
function FilesBar({ done, total }) {
  const pct = total ? Math.max(4, Math.min(100, Math.round((done / total) * 100))) : 0;
  return <span className="song-keep-bar" aria-hidden="true"><span style={{ width: pct + '%' }} /></span>;
}

/**
 * A playlist's "Download the files" line: the button (it asks first, the sheet), or how far the download got.
 * Nothing where this device cannot download the files (the Android app before its set has a ready-made zip).
 * @param {{ pkey: string, title: string, songs: any[], onAsk: () => void }} props
 */
export function SongFilesAction({ pkey, title, songs, onAsk }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  const { way, n, parts } = planOf(pkey, songs);
  if (!way || !songs.length) return null;
  const { cur, before } = files.progressOf(pkey, songs.map((s) => s.id));
  const into = cur && cur.where ? cur.where : 'your Downloads folder';
  let body;
  if (cur && cur.busy) {
    body = (
      <div className="song-keep-line is-busy">
        <span className="song-keep-line-label" role="status"><FileIcon /><span>{'Saving ' + Math.min(cur.total, cur.done + 1) + ' of ' + cur.total + '…'}</span></span>
        <button type="button" className="song-keep-cancel" onClick={() => files.cancel(pkey)}>Stop</button>
        <FilesBar done={cur.done} total={cur.total} />
      </div>
    );
  } else if (cur && cur.end === 'done') {
    body = <p className="song-keep-line is-kept"><FileIcon /><span>{'All ' + cur.total + ' saved to ' + into}</span></p>;
  } else if (cur && cur.end === 'started') {
    const thing = parts > 1 ? parts + ' zip files' : 'the zip';
    // The browser owns the download: the app cannot see it finish, so it says where to look and what comes next.
    body = (
      <>
        <p className="song-keep-line is-kept" role="status"><FileIcon /><span>{(files.availability() === 'native' ? 'Your browser is saving ' : 'Downloading ') + thing + ' to your Downloads folder'}</span></p>
        <p className="song-files-after">{'Your browser shows how far it has got. It is done when ' + (parts > 1 ? 'the files are' : 'the file is') + ' in your Downloads folder.'}</p>
        <p className="song-files-after">{unpackWords() + '.'}</p>
      </>
    );
  } else {
    const left = cur && (cur.end === 'stopped' || cur.end === 'failed') ? cur.total - cur.done : before ? n - before : 0;
    // The count and size are the sheet's to show before it starts; the button stays short beside Share.
    const words = left ? 'Download the other ' + left.toLocaleString('en-US') : 'Download the files';
    body = (
      <>
        {cur && cur.end ? <p className="song-keep-note" role="status">{'Stopped at ' + cur.done + ' of ' + cur.total + '. Tap to go on where it stopped.'}</p> : null}
        <button type="button" className="songs-outline-action song-files-btn" disabled={!online} aria-haspopup="dialog" onClick={onAsk}>
          <FileIcon /><span>{words}</span>
        </button>
      </>
    );
  }
  return (
    <div className="song-files-action" data-way={way} aria-label={'Download the files of ' + title}>
      {body}
    </div>
  );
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
      : st === 'failed' ? 'Could not download. Tap to try again'
        : !online ? 'Needs a connection'
          : formatSongBytes(song.b) + ' · plays in any music player';
  return (
    <ListRow icon="dl" title="Download the MP3" meta={meta} chevron={false}
      onClick={online && st !== 'saving' ? () => { void files.downloadOne(song); } : undefined} />
  );
}
