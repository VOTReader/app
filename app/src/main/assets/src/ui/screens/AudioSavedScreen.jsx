/*
   AudioSavedScreen -- Saved (listen.html au-saved, au-saved0): one list for the recordings and the songs you starred.

   Split out of the Listen root so the root can stay a menu. The search lives HERE, where the list it filters is; the
   root carries only the one row that leads to it. A row: round play, title, one meta line, its star, and (for a
   recording) one menu: Play next, Add to the end of Up next, Open the letter. The star takes a row off the list.
*/

/* Cluster H (the Listening Library) - bundle-d since lz1 (2026-10-13). AudioPlayer, the AudioShelf helpers and the
   audio tables are read as free globals at call time - one player, one shelf, one copy of each table. */

import { ActionSheet } from '../components/SelectField.jsx';
import { ListNone, ListSearch } from '../components/LibraryList.jsx';
import { EmptyState, ListGroup, ListRow, RowPlay, SectionLabel } from '../components/UiParts.jsx';
import { toggleSavedRecording } from '../../utils/saved-shelf.js';
import { queueMenuItems } from '../components/queue-menu.js';
import { SongCatalog } from '../../utils/song-catalog.js';
import { SongRows, starOff } from '../components/SongRows.jsx';
import { songLine, songsOfIds, tellApart } from '../../utils/song-places.js';
import { remainingLabel, textKeyOf } from '../components/AudioShelf.jsx';
import { pageWord } from '../../utils/reading-order.js';
import { formatClock } from '../components/AudioSeekSlider.jsx';
import { secondsOf } from '../../utils/audio-lengths.js';
import { readerName } from '../../utils/download-tree.js';
import { useStoreVersionByName, useStoreVersion, usePlayerShape } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';
import { foldLower } from '../../utils/fold-accents.js';

/** The saved song ids as songs. @param {any} library @returns {any[]} */
const savedSongs = (library) => (library && typeof library.songSaved === 'function' ? songsOfIds(library.songSaved()) : []);

/** "N saved", and "N of M saved" while a search narrows it. @param {number} shown @param {number} total */
function savedLabel(shown, total) {
  return shown === total ? total + ' saved' : shown + ' of ' + total + ' saved';
}

/**
 * @param {{
 *   onBack: () => void,
 *   backLabel?: string,
 *   onOpenTrack: (track: any) => void,
 *   onOpenVolumes?: () => void,
 * }} props
 */
export function AudioSavedScreen({ onBack, backLabel = 'Back to Listen', onOpenTrack, onOpenVolumes }) {
  const library = audioLibraryStore();
  useStoreVersion(library);
  // Not the 1 Hz clock: nothing here draws it (s18.3).
  usePlayerShape();
  useAudioPositions();
  // The VOT registry and manifest are lazy, and a row REBUILDS its collection around itself rather than playing alone
  // (2026-08-10), which it can only do once those have landed. This screen is reachable directly (a restored tab).
  React.useEffect(() => {
    if (typeof window.__loadVotCorpus === 'function') void window.__loadVotCorpus();
  }, []);
  useStoreVersionByName('__votCorpus');
  // The song catalog is fetched once per launch; the saved songs name themselves once it is in.
  useStoreVersion(SongCatalog);
  React.useEffect(() => { if (!SongCatalog.loaded) void SongCatalog.load(); }, []);

  const [query, setQuery] = React.useState('');
  const [menuFor, setMenuFor] = React.useState(/** @type {string | null} */ (null));
  const saved = library && typeof library.saved === 'function' ? library.saved() : [];
  const songs = savedSongs(library);
  const q = foldLower(query.trim());
  const shownTracks = q ? saved.filter((track) => foldLower(trackSearchText(track)).includes(q)) : saved;
  const shownSongs = q ? songs.filter((s) => foldLower([s.t, s.cr].filter(Boolean).join(' ')).includes(q)) : songs;
  const total = saved.length + songs.length;
  const shown = shownTracks.length + shownSongs.length;

  const state = AudioPlayer.getState();
  const queue = Array.isArray(state.queue) ? state.queue : [];
  const current = queue[state.qi] || null;
  const active = state.status === 'playing' || state.status === 'loading';
  const menuTrack = menuFor ? saved.find((t) => t.url === menuFor) : null;

  /** @param {any} track */
  const playTrack = (track) => { if (current && current.url === track.url) AudioPlayer.toggle(); else AudioPlayer.playTrack(track); };
  const utility = { title: 'Saved', onBack, backLabel };
  // Songs are starred but their list (the song catalog) is not in yet: that is not "Nothing saved yet".
  const songIds = library && typeof library.songSaved === 'function' ? library.songSaved().length : 0;
  if (!total && songIds && !SongCatalog.loaded) {
    return (
      <ScreenLayout utility={utility}>
        <div className="root-screen listen-saved">
          {SongCatalog.error ? (
            <EmptyState icon="star" title="You’re offline"
              text={(songIds === 1 ? '1 song is saved.' : songIds + ' songs are saved.') + deviceCopy(' The list loads once you’re online.')} />
          ) : (
            <EmptyState icon="star" title="Loading your saved songs" />
          )}
        </div>
      </ScreenLayout>
    );
  }
  if (!total) {
    return (
      <ScreenLayout utility={utility}>
        <div className="root-screen listen-saved">
          <EmptyState icon="star" title="Nothing saved yet"
            text="Tap the star beside a recording, or Save in a song’s menu."
            action={onOpenVolumes ? { label: 'Browse The Volumes of Truth', onClick: onOpenVolumes } : undefined} />
        </div>
      </ScreenLayout>
    );
  }

  // The row a song has on every list, and its star, which takes it off this one.
  const songRows = shownSongs.length ? (
    <SongRows single rows={tellApart(shownSongs.map((s) => songLine([s], { group: 'yours', one: true })))} leads={songs} label="Saved" action={starOff}
      heading={() => <SectionLabel aside="Newest first">{shownTracks.length ? 'Songs' : savedLabel(shown, total)}</SectionLabel>} />
  ) : null;
  return (
    <ScreenLayout utility={utility}>
      <div className="root-screen listen-saved">
        <ListSearch placeholder="Search what you saved" value={query} onChange={setQuery} />

        {/* Fix list 30: songs carry no saved time, so they cannot merge into the recordings' order; each kind is its own
            group, newest first, and with both the songs have their own heading. */}
        {shownTracks.length ? <ListGroup label={savedLabel(shown, total)} aside={shownSongs.length ? 'Recordings, newest first' : 'Newest first'}>
          {shownTracks.map((track) => {
            const name = trackName(track);
            const playing = !!(current && current.url === track.url && active);
            // au-saved: "Volume Two · Text-to-speech · 1:43": where it is from, the voice, and its length (or time left)
            const secs = secondsOf(track.url);
            // FINAL1: the names shorten, never the time
            const head = [trackMeta(track), readerName(track.readerCode)].filter(Boolean).join(' · ');
            const time = remainingLabel(track) || (secs ? formatClock(secs) : '');
            const meta = time ? <><span className="ui-meta-cut">{head}</span><span className="ui-meta-keep">{(head ? ' · ' : '') + time}</span></> : head;
            return (
              <ListRow key={track.url} current={!!(current && current.url === track.url)}
                lead={<RowPlay label={(playing ? 'Pause ' : 'Play ') + name} playing={playing} onClick={() => playTrack(track)} />}
                title={name} meta={meta}
                star={{ on: true, label: 'Remove ' + name + ' from Saved', onClick: () => toggleSavedRecording(library, track) }}
                menu={{ label: 'More for ' + name, onClick: () => setMenuFor(track.url) }} />
            );
          })}
        </ListGroup> : null}
        {songRows}
        {!shown ? <ListNone noun="saved recordings or songs" typed={query} /> : null}
      </div>
      {menuTrack ? (
        <ActionSheet open onClose={() => setMenuFor(null)} title={trackName(menuTrack)} sub={trackMeta(menuTrack)}
          actions={[
            ...queueMenuItems({ tracks: [menuTrack], name: trackName(menuTrack) }).map((m) => ({
              id: m.id, icon: m.id === 'next' ? 'next' : 'plus', label: m.id === 'queue' ? 'Add to Up next' : m.text, onSelect: m.onSelect,
            })),
            ...(hasTextDestination(menuTrack) ? [{ id: 'open', icon: 'book', label: 'Open the ' + pageWord(textKeyOf(menuTrack) || ''), onSelect: () => onOpenTrack(menuTrack) }] : []),
          ]} />
      ) : null}
    </ScreenLayout>
  );
}
