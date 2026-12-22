/*
   AudioLibraryScreen -- the LISTEN tab's root.

   Built as Home is (THE LOOK, 12-22), top to bottom:
     one card     Continue listening: what is in the player, else the newest recording played, else "Start here". A door
                  like the others (Corbin 12-22: the big one was "too gaudy"), with a round play button at its end. It IS
                  the player on this root (no mini player here), so its words open the full player, where the letter's
                  own card opens the text; with nothing in the player they play it, as every recording's row does
     four doors   the Volumes, the Bible, Studies, Songs of the Letters, with the pictures those places wear on Home
     Yours        Saved, and Downloads with its live line
     Recently     played: a tap on a row plays it, as in every list of recordings; the one in the card is not repeated
   The Letter voice left this page: it is said where it applies, on the Volumes' own listening page (and in Settings).

   The AudioPlayer remains the single source of truth for transport and queues; screen-routes for text destinations.
*/

/* Cluster H (the Listening Library) - bundle-d since lz1 (2026-10-13); it
   rode lazy bundle-h from 2026-09-22, landing 24, and the player itself did
   NOT come along: AudioPlayer, the AudioShelf rows, icons
   and position hook, AudioSeekSlider, CoverageBadge and the audio tables stay
   in bundle-d, where AudioPlayerBar and AudioManagerSheet reach them on every
   screen. This file reads them as free globals at call time — one player, one
   shelf, one copy of each table. */

import { studiesSummary } from './AudioStudiesScreen.jsx';
import { useOfflineAudio, formatBytes, OfflineNote, useOnline } from '../components/OfflineAudioControls.jsx';
import { stripModel } from '../components/DownloadStrip.jsx';
import { showUndoToast } from '../../utils/toast.js';
import { secondsOf } from '../../utils/audio-lengths.js';
import { rootNavStart, RootGear } from '../components/RootNav.jsx';
import { voiceOptions, AUTOMATIC_VOICE } from '../components/VoicePicker.jsx';
import { DoorCard, LeadCard, ListGroup, ListRow, RowPlay } from '../components/UiParts.jsx';
import { toggleSavedRecording } from '../../utils/saved-shelf.js';
import { audioPositionsStore, remainingLabel, relativePlayedAt } from '../components/AudioShelf.jsx';
import { requestFullPlayer, playerFailLine } from '../components/player-open.js';
import { useStoreVersionByName, useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';

/** Rows shown before "Show all" — enough to recognize the trail, short enough
 *  that Browse stays reachable without a long scroll. */
const RECENT_PREVIEW = 5;

/**
 * The offline line counts what is on the phone (RC.2, UX re-check 2026-10-22): "Recordings on this phone still
 * play" over a phone with none on it promised what it could not keep.
 * @param {any} off the offline store, or null where recordings cannot be kept
 * @returns {string}
 */
function offlineShelfLine(off) {
  const n = off && typeof off.items === 'function' ? off.items().length : 0;
  if (!n) return deviceCopy('You’re offline. No recordings are saved on this phone yet.');
  return 'You’re offline. ' + (n === 1 ? deviceCopy('1 recording on this phone still plays.') : n + deviceCopy(' recordings on this phone still play.'));
}

/**
 * The length under the scrubber (RC.7): the recording's own once it loads, the build's baked length before that,
 * and offline with neither, why. Never 'Streaming', which is not a length.
 * @param {any} state @returns {string}
 */
export function lengthText(state) {
  if (state.duration) return clock(state.duration);
  const track = Array.isArray(state.queue) ? state.queue[state.qi] : null;
  const baked = track ? secondsOf(track.url) : null;
  if (baked) return clock(baked);
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'Go online to listen' : '–:––';
}

/** Clear history, with a 5 s Undo (s18.8: it emptied the list at one tap with no way back). @param {any} library */
function clearHistory(library) {
  if (!library) return;
  const gone = library.clearRecent();
  if (Array.isArray(gone) && gone.length && typeof library.restoreRecent === 'function') {
    showUndoToast('vot-toast-history-cleared', 'History cleared', () => library.restoreRecent(gone));
  }
}

/** @param {number} value @returns {string} */
function clock(value) {
  const seconds = Math.max(0, Math.floor(Number(value) || 0));
  const mins = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return mins + ':' + (rest < 10 ? '0' : '') + rest;
}

/** Books this Bible edition actually ships, counted off the manifest rather
 *  than assumed to be 66 — a partial edition must not overstate itself. @param {string} volKey */
export function bibleBookCount(volKey) {
  if (typeof BIBLE_AUDIO_MANIFEST === 'undefined' || !BIBLE_AUDIO_MANIFEST) return 0;
  const prefix = volKey + ':';
  let count = 0;
  for (const key in BIBLE_AUDIO_MANIFEST) {
    if (key.lastIndexOf(prefix, 0) === 0) count++;
  }
  return count;
}

/** The Downloads row's live line, the Downloads strip's own words (picture 02): 'Downloading · 3 of 30 recordings ·
 *  191 MB left', 'Paused · 3 of 30 recordings', 'Didn't download yet · 2 recordings'; then what is on the phone.
 *  A restored queue goes on by itself since dl-rework, so there is no 'closed' wait to name. @returns {string} */
function downloadsLine(/** @type {any} */ offline, /** @type {any} */ queueLine, /** @type {number} */ busy, /** @type {any[]} */ downloads) {
  if (queueLine) {
    return queueLine.line1 + (queueLine.reason == null && queueLine.leftBytes ? ' · ' + queueLine.leftBytes + ' left' : '');
  }
  if (busy) return 'Downloading · ' + (busy === 1 ? '1 recording' : busy + ' recordings') + ' to go';
  if (!downloads.length) return 'Download for offline listening';
  // listen.html au-root: "29 recordings · 238 MB".
  return (downloads.length === 1 ? '1 recording' : downloads.length + ' recordings') + ' · ' + formatBytes(offline.totalBytes());
}

/** The Letter Voice choices, one list for Settings > Listening and the Volumes' listening page (listen item 1, the one voice
 *  sheet): Automatic, then every reader in the registry's rank (VoicePicker voiceOptions). */
export function letterVoiceOptions() {
  return voiceOptions({ first: AUTOMATIC_VOICE });
}

/** The Letter voice row's value at the right (au-root): "Automatic", or the reader. @param {string | undefined} code */
export function letterVoiceValue(code) {
  const readers = /** @type {any} */ (globalThis).AUDIO_READERS || {};
  return code && code !== 'auto' && readers[code] ? String(readers[code]) : 'Automatic';
}

/** A Bible edition's short name for The Bible row's line ("KJV · NKJV · WEB · Matthew"). @param {any} edition */
const editionShort = (edition) => String(edition.short || edition.label || '').split(' · ')[0];

/** The Continue card's title: the recording's name, with its part unless the name already says it (a per-chapter
 *  Bible edition titles "Genesis 1"; its "Chapter 1" would say it twice). @param {any} track @returns {string} */
export function continueTitle(track) {
  const name = trackName(track);
  const part = track && track.partLabel;
  const ch = part ? /^Chapter (\d+)$/.exec(part) : null;
  if (!part || (ch && name.endsWith(' ' + ch[1]))) return name;
  return name + ' · ' + part;
}

/** "12 min left" of a recording at `t` of `d` seconds, or '' while its length is unknown. @param {any} t @param {any} d */
function minutesLeft(t, d) {
  if (!d) return '';
  const left = Math.max(0, Math.round((d - (t || 0)) / 60));
  return left < 1 ? 'under a minute left' : left + ' min left';
}

/** How far a recording is, as the card's line. @param {{ t: any, d: any }} props */
function PlayedLine({ t, d }) {
  const pct = d ? Math.min(100, Math.max(0, (t / d) * 100)) : 0;
  return (
    <span className="ui-progress" role="progressbar" aria-label="Playback position" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <span style={{ width: pct + '%' }} />
    </span>
  );
}

/** The player's own line: the one part that moves every second, so the one that re-renders. */
function ContinueProgress() {
  useStoreVersion(AudioPlayer);
  const state = AudioPlayer.getState();
  return <PlayedLine t={state.time} d={state.duration} />;
}

/**
 * @param {{
 *   onOpenBible?: () => void,
 *   onOpenVolumes: () => void,
 *   onOpenSaved: () => void,
 *   onOpenStudies?: () => void,
 *   onOpenOffline?: () => void,
 *   onOpenSongs?: () => void,
 *   startHere?: { name: string, facts: string, onPlay: () => void } | null,
 *   onSearch: () => void,
 *   onSettings: () => void,
 * }} props
 */
export function AudioLibraryScreen({ onOpenVolumes, onOpenSaved, onOpenStudies, onOpenBible, onOpenOffline, onOpenSongs, startHere = null, onSearch, onSettings }) {
  const library = audioLibraryStore();
  React.useSyncExternalStore(
    React.useCallback((callback) => library && typeof library.subscribe === 'function' ? library.subscribe(callback) : () => {}, [library]),
    React.useCallback(() => library && typeof library.getVersion === 'function' ? library.getVersion() : 0, [library])
  );
  // Not the 1 Hz clock: only the card's progress line draws it, and it subscribes on its own (s18.3).
  React.useSyncExternalStore(React.useCallback((cb) => AudioPlayer.subscribe(cb), []), AudioPlayer.getShape);
  useAudioPositions();

  // The VOT registry and manifest are lazy. Warming them here lets the rows name real available recordings
  // without duplicating a catalog. The Bible editions ride bundle-a and are NEVER gated behind this.
  React.useEffect(() => {
    if (typeof window.__loadVotCorpus === 'function') void window.__loadVotCorpus();
  }, []);
  useStoreVersionByName('__votCorpus');
  // The studies are their own lazy file (bible-studies.js); re-render once the registry lands.
  const [, setStudiesLanded] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    const load = /** @type {any} */ (window).loadBibleStudies;
    if (typeof load === 'function') Promise.resolve(load()).then(() => { if (live) setStudiesLanded((n) => n + 1); }, () => {});
    return () => { live = false; };
  }, []);

  const [recentAll, setRecentAll] = React.useState(false);

  const state = AudioPlayer.getState();
  const queue = Array.isArray(state.queue) ? state.queue : [];
  const current = queue[state.qi] || null;
  const saved = library && typeof library.saved === 'function' ? library.saved() : [];
  // The Saved shelf holds starred songs too (its row says so): they count.
  const savedSongs = library && typeof library.songSaved === 'function' ? library.songSaved().length : 0;
  const recent = library && typeof library.recent === 'function' ? library.recent() : [];
  // Every edition the registry OFFERS — one whose assets are not on the release is a row that opens onto 404s.
  const editions = Object.values(BIBLE_AUDIO_EDITIONS).filter(bibleAudioOffered);
  // One doorway for the Bible/Letter Studies, shown once a study has a recording: a row that opens onto nothing to
  // hear is a dead end.
  const studies = studiesSummary();
  // Downloads to the phone (item 8): wherever this app keeps recordings.
  const offline = useOfflineAudio();
  // Songs of the Letters (L2): the row names the real count once the catalog is in (fetched once per launch).
  const songs = typeof SongCatalog !== 'undefined' ? SongCatalog : null;
  React.useSyncExternalStore(
    React.useCallback((cb) => (songs ? songs.subscribe(cb) : () => {}), [songs]),
    React.useCallback(() => (songs ? songs.getVersion() : 0), [songs])
  );
  React.useEffect(() => { if (songs && !songs.loaded) void songs.load(); }, [songs]);
  // The number the Songs page itself says: a song sung in several versions is one song.
  const songTotal = songs && songs.loaded ? songs.familiesFor({}).length : 0;
  const downloads = offline ? offline.items() : [];
  const busy = offline && typeof offline.pending === 'function' ? offline.pending().busy : 0;
  const online = useOnline();
  const queueLine = offline ? stripModel(offline, online) : null;
  const isPlaying = state.status === 'playing';
  const isLoading = state.status === 'loading';
  const active = isPlaying || isLoading;
  // Continue listening: what is in the player, else the newest recording played.
  // A recording heard to its end goes on with the one after it in its volume (AudioPlayer.goesOnWith).
  const resume = current || (recent[0] && AudioPlayer.goesOnWith(recent[0])) || recent[0] || null;
  const kept = !current && resume && audioPositionsStore() ? audioPositionsStore().getPosition(resume) : null;
  const left = current ? minutesLeft(state.time, state.duration) : kept ? minutesLeft(kept.t, kept.d) : '';
  const failLine = current ? playerFailLine(state) : null;
  // The card already holds the newest one: the trail under it starts with what came before.
  const trail = resume ? recent.filter((track) => track.url !== resume.url) : recent;
  const shownRecent = recentAll ? trail : trail.slice(0, RECENT_PREVIEW);
  const savedCount = saved.length + savedSongs;

  let lead = null;
  if (resume) {
    const title = continueTitle(resume), facts = failLine || resume.sub || trackMeta(resume);
    const says = [title, facts, failLine ? '' : left].filter(Boolean).join(', ').replace(/ · /g, ', ').replace(/\.$/, '');
    const play = () => (current ? AudioPlayer.toggle() : AudioPlayer.playTrack(resume));
    lead = (
      <LeadCard icon="head" label="Continue listening" name={title} facts={facts} failed={!!failLine} aside={failLine ? null : left}
        progress={current ? <ContinueProgress /> : kept ? <PlayedLine t={kept.t} d={kept.d} /> : null}
        open={current ? { onClick: () => requestFullPlayer(), label: 'Open the player: ' + says } : { onClick: play, label: 'Listen: ' + says }}
        action={{ icon: active ? 'pause' : 'play', busy: isLoading, label: (active ? 'Pause: ' : 'Play: ') + title, onClick: play }} />
    );
  } else if (startHere) {
    lead = (
      <LeadCard icon="head" label="Start here" name={startHere.name} facts={startHere.facts}
        open={{ onClick: startHere.onPlay, label: 'Listen: ' + startHere.name + ', ' + startHere.facts.replace(' · ', ', ') }}
        action={{ icon: 'play', label: 'Play: ' + startHere.name, onClick: startHere.onPlay }} />
    );
  }

  return (
    <ScreenLayout root navChildren={rootNavStart({ title: 'Listen', onSearch })} navEnd={<RootGear onSettings={onSettings} />}>
      <div className="root-screen listen-root">
        <OfflineNote text={offlineShelfLine(offline)} />

        <div className="ui-doors">
          {lead}
          <h2 className="sr-only">Listen to</h2>
          <DoorCard icon="letters" name="The Volumes of Truth" line="The letters, read aloud" onClick={onOpenVolumes} />
          {editions.length ? <DoorCard icon="bible" name="The Bible" line={editions.map(editionShort).join(' · ')} onClick={() => { if (onOpenBible) onOpenBible(); }} /> : null}
          {studies.recorded > 0 ? (
            <DoorCard icon="studies" name="Studies" line={(studies.recorded < studies.count ? studies.recorded + ' of ' : '') + studies.count + ' read aloud'} onClick={() => { if (onOpenStudies) onOpenStudies(); }} />
          ) : null}
          {onOpenSongs ? <DoorCard icon="songs" name="Songs of the Letters" line={songTotal ? songCountLabel(songTotal) + ' · sung by the flock' : 'Sung by the flock'} onClick={() => onOpenSongs()} /> : null}
        </div>

        {/* walk #50: "On this phone" is kept for files on the phone, so it does not name this group. */}
        <ListGroup label="Yours">
          <ListRow icon="star" title="Saved" meta={savedCount ? 'Recordings and songs you starred' : 'What you star is listed here'} value={savedCount ? savedCount.toLocaleString('en-US') : null} onClick={onOpenSaved} />
          {offline ? (
            <ListRow icon="dl" title="Downloads" className="listen-downloads" meta={downloadsLine(offline, queueLine, busy, downloads)} onClick={() => { if (onOpenOffline) onOpenOffline(); }} />
          ) : null}
        </ListGroup>

        {trail.length ? (
          <ListGroup label="Recently played" aside="Clear" asideLabel="Clear recently played" onAside={() => clearHistory(library)} className="listen-recent">
            {shownRecent.map((track) => {
              const name = trackName(track);
              const starred = !!(library && typeof library.isSaved === 'function' && library.isSaved(track));
              return (
                <ListRow key={track.url} lead={<RowPlay label={'Play ' + name} onClick={() => AudioPlayer.playTrack(track)} />}
                  title={name} meta={[track.sub || trackMeta(track), remainingLabel(track) || relativePlayedAt(track.playedAt)].filter(Boolean).join(' · ')}
                  onClick={() => AudioPlayer.playTrack(track)} chevron={false}
                  star={{ on: starred, label: starred ? 'Remove ' + name + ' from Saved' : 'Save ' + name, onClick: () => toggleSavedRecording(library, track) }}
                  remove={{ label: 'Remove ' + name + ' from recently played', onClick: () => { if (library) library.removeRecent(track.url); } }} />
              );
            })}
          </ListGroup>
        ) : null}
        {trail.length > shownRecent.length ? (
          <button type="button" className="ui-link listen-recent-more" onClick={() => setRecentAll(true)}>Show all {trail.length}</button>
        ) : null}
      </div>
    </ScreenLayout>
  );
}
