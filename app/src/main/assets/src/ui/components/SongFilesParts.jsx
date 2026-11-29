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
     SongFilesAllRow  the Songs landing's "Download everything" (download-all,
     SongFilesAllSheet  Corbin 11-29): every sorted shelf's files, one sheet
   Words: "Keep" is in the app (plays with no signal); "Download the files"
   is MP3s outside it. The sheet says both, so the two are told apart.
   ═══════════════════════════════════════════════════════════════════════ */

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
 * `compact` (songs-modern, the playlist's tool row): the button is a small tile beside Keep and Share, named in full
 * for a screen reader; how far a download got stays a line under the row.
 * @param {{ pkey: string, title: string, songs: any[], onAsk: () => void, compact?: boolean }} props
 */
export function SongFilesAction({ pkey, title, songs, onAsk, compact = false }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  const { way, n, parts } = planOf(pkey, songs);
  if (!way || !songs.length) return null;
  const { cur, before } = files.progressOf(pkey, songs.map((s) => s.id));
  const into = cur && cur.where ? cur.where : 'your Downloads folder';
  let body;
  let tile = false;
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
    tile = compact;
    body = (
      <>
        {cur && cur.end ? <p className="song-keep-note" role="status">{'Stopped at ' + cur.done + ' of ' + cur.total + '. Tap to go on where it stopped.'}</p> : null}
        {compact ? (
          <button type="button" className="songs-tool song-files-btn" disabled={!online} aria-haspopup="dialog" aria-label={words} onClick={onAsk}>
            <FileIcon /><span className="songs-tool-name">{left ? 'Download the rest' : 'Download'}</span><span className="songs-tool-sub">MP3 files</span>
          </button>
        ) : (
          <button type="button" className="songs-outline-action song-files-btn" disabled={!online} aria-haspopup="dialog" onClick={onAsk}>
            <FileIcon /><span>{words}</span>
          </button>
        )}
      </>
    );
  }
  return (
    <div className={'song-files-action' + (tile ? ' is-tile' : '')} data-way={way} aria-label={'Download the files of ' + title}>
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

/* ── Download everything (fix-ui-a download-all, Corbin 2026-11-29: "There's no way to download a playlist of
   EVERYTHING, already sorted?") ─────────────────────────────────────────
   One row on the Songs landing, one sheet: every sorted shelf's ready-made files (song-files everyFile), their
   songs and size from the catalog, one gold button that hands them to the browser in turn, and each file a row of
   its own so a blocked or failed one is fetched alone. Each file unpacks to a folder named for its shelf
   ("Inspired by the Letters - VOTReader", checked in the published zips 11-29); a shelf in parts unpacks all its
   parts into that one folder, each part carrying the shelf's whole playlist file. */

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
 * What Download everything holds, from the catalog now: the files, their songs and bytes, and the songs not in them
 * (Not sorted yet, and those newer than a shelf's file or on a shelf with no file).
 * @param {{ key: string, title: string }[]} shelves
 */
export function everythingPlan(shelves) {
  const files = SongFiles.everyFile(shelves);
  let n = 0;
  let bytes = 0;
  let newer = 0;
  for (const sh of shelves) {
    const songs = SongCatalog.songsForKey(sh.key, true);
    const z = SongFiles.zipOf(sh.key);
    if (!z) { newer += songs.length; continue; }
    const guests = songs.filter((s) => SongCatalog.isShelfGuest(sh.key, s)).length;
    n += z.n; bytes += z.b;
    newer += Math.max(0, songs.length - guests - z.n);
  }
  const unsorted = SongCatalog.songsForKey('unsorted', true).length;
  return { files, n, bytes, newer, unsorted, shelves: new Set(files.map((f) => f.key)).size };
}

/** The songs not in the files, said plainly (no promise they join). @param {number} unsorted @param {number} newer */
function notInWords(unsorted, newer) {
  if (unsorted && newer) return songsWord(unsorted + newer) + ' are not in these files: ' + unsorted.toLocaleString('en-US') + ' not sorted yet, and ' + newer.toLocaleString('en-US') + ' newer than the files.';
  if (unsorted) return (unsorted === 1 ? 'The 1 song not sorted yet is' : 'The ' + songsWord(unsorted) + ' not sorted yet are') + ' not in these files.';
  if (newer) return (newer === 1 ? '1 newer song is' : songsWord(newer) + ' newer than the files are') + ' not in these files.';
  return '';
}

/**
 * The Songs landing's row: what it holds, or how the run stands.
 * @param {{ shelves: { key: string, title: string }[], onOpen: () => void }} props
 */
export function SongFilesAllRow({ shelves, onOpen }) {
  const files = useSongFiles();
  if (files.availability() === 'none') return null;
  const list = files.everyFile(shelves);
  if (!list.length) return null;
  const st = files.allState();
  const started = list.filter((f) => st.started.has(f.id)).length;
  let bytes = 0;
  for (const f of list) bytes += f.b;
  const count = new Set(list.map((f) => f.key)).size;
  const meta = st.busy ? 'Starting ' + st.at + ' of ' + st.total + '…'
    : st.waiting ? 'Waiting for Wi-Fi'
      : started === list.length ? 'All ' + filesWord(list.length) + ' started'
        : started ? started + ' of ' + filesWord(list.length) + ' started'
          : (count === 1 ? '1 playlist' : 'All ' + count + ' playlists') + ' · ' + filesWord(list.length) + ' · ' + formatSongBytes(bytes);
  return (
    <ListGroup className="songs-files-all" ariaLabel="Download everything">
      <ListRow icon="dl" title="Download everything" meta={meta} onClick={onOpen} />
    </ListGroup>
  );
}

/**
 * Download everything's sheet (pictures out/download-all): the files, what they hold, and the one button.
 * @param {{ open: boolean, onClose: () => void, shelves: { key: string, title: string }[] }} props
 */
export function SongFilesAllSheet({ open, onClose, shelves }) {
  const files = useSongFiles();
  const online = useSongsOnline();
  if (!open) return null;
  const plan = everythingPlan(shelves);
  if (!plan.files.length) return null;
  const st = files.allState();
  const total = plan.files.length;
  const left = plan.files.filter((f) => !st.started.has(f.id));
  let leftBytes = 0;
  for (const f of left) leftBytes += f.b;
  const native = files.availability() === 'native';
  const cellular = networkType() === 'cellular';
  const inParts = plan.files.some((f) => f.parts > 1);
  const all = () => { void files.downloadAll(plan.files); return false; };
  const now = 'Download\u00a0now' + SEP + sizeWord(leftBytes);
  /** @type {any} */
  let confirm;
  if (st.busy) confirm = { label: 'Close', onConfirm: () => {}, alt: { label: 'Stop', onClick: () => { files.stopAll(); return false; } } };
  else if (!left.length) confirm = { label: 'Done', onConfirm: () => {}, only: true };
  else if (!online) confirm = { label: 'Needs a connection', onConfirm: () => false, disabled: true };
  else if (st.waiting) confirm = { label: 'Keep waiting', onConfirm: () => {}, alt: { label: now, onClick: all } };
  // held4's rule on mobile data: waiting is the gold button, Download now the plain one with the size it spends.
  else if (cellular) confirm = { label: 'Wait for Wi-Fi', onConfirm: () => { files.waitForWifi(plan.files); return false; }, alt: { label: now, onClick: all } };
  else confirm = { label: (left.length === total ? 'Download all ' + total : 'Download the other ' + left.length) + SEP + sizeWord(leftBytes), onConfirm: all };
  const startedN = total - left.length;
  const status = st.busy ? 'Handing file ' + st.at + ' of ' + st.total + ' to your browser…'
    : st.waiting ? 'Waiting for Wi-Fi. Keep the app open: the files start by themselves once the phone is on Wi-Fi.'
      : !left.length ? 'All ' + filesWord(total) + ' started. Your browser shows how far each has got; they are done when they are in your Downloads folder.'
        : startedN ? startedN + ' of ' + filesWord(total) + ' started.'
          : cellular && online ? 'The phone is not on Wi-Fi. Waiting starts the files by themselves once it is, while the app is open.' : '';
  const notIn = notInWords(plan.unsorted, plan.newer);
  return (
    <ActionSheet open={open} onClose={onClose} title="Download everything" className="songs-keep-sheet songs-files-sheet songs-files-all-sheet"
      confirm={confirm}>
      <p className="songs-keep-for">{plan.shelves === 1 ? 'One playlist, sorted' : 'All ' + plan.shelves + ' playlists, sorted'}</p>
      <p className="songs-keep-facts"><FileIcon /><span>{songsWord(plan.n) + ' · ' + formatSongBytes(plan.bytes) + ' · MP3'}</span></p>
      <p className="songs-keep-facts"><UiIcon name="list" size="sm" /><span>{'In ' + total + (total === 1 ? ' zip file' : ' zip files') + '. Each unpacks to its own folder, named for its playlist, with its playlist file' + (inParts ? '; a playlist in parts unpacks into one folder' : '')}</span></p>
      <p className="songs-keep-facts"><UiIcon name="dl" size="sm" /><span>{native ? 'Opens your browser, which saves them to your Downloads folder' : 'Saved to your Downloads folder'}</span></p>
      <p className="songs-keep-facts"><UiIcon name="info" size="sm" /><span>{unpackWords(total > 1)}</span></p>
      {notIn ? <p className="songs-files-note">{notIn}</p> : null}
      <p className="songs-files-note">{native ? 'Each file opens in your browser. If one does not start, tap it below.' : 'Your browser may ask to allow several downloads. Allow it, or tap a file below to get it by itself.'}</p>
      {status ? <p className="songs-files-note songs-files-all-status" role="status">{status}</p> : null}
      {st.waiting ? <UiButton kind="text" className="songs-files-all-unwait" onClick={() => files.stopWaiting()}>Stop waiting</UiButton> : null}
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
    </ActionSheet>
  );
}
