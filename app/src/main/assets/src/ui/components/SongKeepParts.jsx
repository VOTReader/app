/* ═══════════════════════════════════════════════════════════════════════
   SongKeepParts — "Keep on this phone" for Songs of the Letters (K1;
   README 3.9, picture mockups/images/r2-more-screens.png, third panel)
   ═══════════════════════════════════════════════════════════════════════
   The keep controls every songs surface draws, over utils/song-keep.js:

     SongKeepAction   keep, keeping and kept on one line, for a letter's
                      songs card and a list of songs
     songDownload     one song's own, for its menu and its page

   Sizes are the catalog's bytes. A refusal ("Not enough room: needs 380 MB,
   212 MB free.") shows under the control that asked. An iPhone in a Safari
   tab is told to add the app to its Home Screen instead of being offered a
   keep that Safari would clear within a week. Words: "Keep" and "On this
   phone", never "Save" (the listener's favourites) nor "Download" (the
   recordings' own words).

   Cluster D beside the bar and the letter card; the Songs screens read
   these as globals.
   ═══════════════════════════════════════════════════════════════════════ */

import { deviceCopy } from '../../utils/device-word.js';
import { SongKeep, formatSongBytes, IOS_TAB_TEXT } from '../../utils/song-keep.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { NetStatus } from '../../utils/net-status.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { sayDone } from './queue-menu.js';

/** Re-render on every keep change and every catalog change. @returns {typeof SongKeep} */
export function useSongKeep() {
  useStoreVersion(SongKeep);
  useStoreVersion(SongCatalog);
  return SongKeep;
}

/**
 * false while network-only features are off: the phone has no signal, or a request just failed at the network
 * (NetStatus, Corbin 2026-10-05). Re-renders when it changes. The app's one online hook: bundle-d's parts import it,
 * the lazy screens read it as the useSongsOnline global.
 * @returns {boolean}
 */
export function useSongsOnline() {
  useStoreVersion(NetStatus);
  return !NetStatus.isOffline();
}

export function KeepIcon() {
  return <svg className="song-keep-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11" /><path d="M7 10.5l5 5 5-5" /><path d="M5 19.5h14" /></svg>;
}

export function KeptIcon() {
  return <svg className="song-keep-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

/**
 * One song's own download, for its menu and its page: what a tap does now, in words. Null where the app keeps no songs
 * and, for a song that is not on the phone, with no signal.
 * @param {any} song @param {string} name @returns {{ id: string, label: string, sub: string, icon: string, onSelect: () => void } | null}
 */
export function songDownload(song, name) {
  const ids = [String(song.id)];
  const st = SongKeep.statusOf(ids[0]);
  if (SongKeep.availability() !== 'ok' || (st !== 'kept' && NetStatus.isOffline())) return null;
  const size = formatSongBytes(song.b);
  if (st === 'kept') return { id: 'keep', label: deviceCopy('Remove from this phone'), sub: size, icon: 'x', onSelect: () => { void SongKeep.remove(ids); } };
  if (st === 'keeping' || st === 'queued') return { id: 'keep', label: 'Stop the download', sub: size, icon: 'x', onSelect: () => SongKeep.cancel(ids) };
  return {
    id: 'keep', label: 'Download', sub: size + ' · plays here offline', icon: 'dl',
    onSelect: () => { void SongKeep.keep(ids).then((r) => sayDone(r.text || 'Downloading: ' + name)); },
  };
}

/** @param {{ kept: number, total: number }} props */
function KeepBar({ kept, total }) {
  const pct = total ? Math.max(4, Math.min(100, Math.round((kept / total) * 100))) : 0;
  return <span className="song-keep-bar" aria-hidden="true"><span style={{ width: pct + '%' }} /></span>;
}

/** "Downloading 3 of 19…" — or "Downloading…" for one song. @param {{ kept: number, total: number }} p */
function keepingWords(p, keep) {
  if (waitsForWifi(keep)) return WAITING_WORDS;
  return p.total > 1 ? 'Downloading ' + Math.min(p.total, p.kept + 1) + ' of ' + p.total + '…' : 'Downloading…';
}

/** Download only on Wi-Fi (ra6): what is on its way waits while the phone is on mobile data. */
const WAITING_WORDS = 'Waiting for Wi-Fi';
/** @param {any} keep @returns {boolean} */
function waitsForWifi(keep) {
  return !!keep && typeof keep.waiting === 'function' && keep.waiting();
}

/**
 * One line of keep: a letter card's "Download these songs · 10 MB", how far it has got, what is on the phone.
 * `label` is the words before the size, or holds `{size}` where it goes.
 * `quiet` (under a list's size button, SongsDownload): only how far it has got and why it did not.
 * @param {{ ids: string[], noteKey: string, label: string, quiet?: boolean }} props
 */
export function SongKeepAction({ ids, noteKey, label, quiet = false }) {
  const keep = useSongKeep();
  const online = useSongsOnline();
  const avail = keep.availability();
  const list = Array.isArray(ids) ? ids : [];
  if (avail === 'none' || !list.length) return null;
  const p = keep.progressOf(list);
  const note = keep.noteFor(noteKey);
  let body = null;
  if (p.busy && p.kept + p.busy + p.failed >= p.total) {   // one song of the list on its way is that song's own
    body = (
      <div className="song-keep-line is-busy">
        <span className="song-keep-line-label" role="status"><KeepIcon /><span>{keepingWords(p, keep)}</span></span>
        <button type="button" className="song-keep-cancel" onClick={() => keep.cancel(list)}>Cancel</button>
        <KeepBar kept={p.kept} total={p.total} />
      </div>
    );
  } else if (quiet) {
    if (!note) return null;
  } else if (avail === 'ios-tab') {
    body = <p className="song-keep-line is-note"><KeepIcon /><span>{IOS_TAB_TEXT}</span></p>;
  } else if (p.kept === p.total) {
    body = <p className="song-keep-line is-kept"><KeptIcon /><span>{deviceCopy(p.total > 1 ? 'All ' + p.total + ' on this phone' : 'On this phone') + ' · ' + formatSongBytes(p.bytes)}</span></p>;
  } else {
    const size = formatSongBytes(p.needBytes);
    body = (
      <button type="button" className="songs-outline-action song-keep-btn" disabled={!online} onClick={() => { void keep.keep(list, noteKey); }}>
        <KeepIcon /><span>{label.indexOf('{size}') >= 0 ? label.replace('{size}', size) : label + ' · ' + size}</span>
      </button>
    );
  }
  return (
    <div className="song-keep-action">
      {body}
      {!quiet && avail === 'ok' && !online && p.kept < p.total && !p.busy ? <p className="song-keep-note">Go online to download</p> : null}
      {note ? <p className="song-keep-note" role="status">{note}</p> : null}
    </div>
  );
}
