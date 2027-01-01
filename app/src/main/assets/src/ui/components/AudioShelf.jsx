/* What the listening screens say about a recording: its name, source and reader, when it was played, what is left, and
   whether its words can be opened. */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { AUDIO_RESUME_END_FRACTION, STUDY_BIBLE_VOL, isSongKey, songIdOfKey } from '../../utils/audio-track.js';
import { songById } from '../../utils/song-catalog.js';
import { formatClock } from '../../utils/format-clock.js';
import { relativeDate } from '../../utils/dates.js';
import { readerName } from '../../utils/download-tree.js';
import { psalmName } from '../../utils/chapter-name.js';
import { chapterHeading } from '../../utils/chapter-heading.js';
import { IconFrame } from './UiIcon.jsx';

/** AudioLibraryStore lives in bundle-b; resolved at call time, never imported. */
export function audioLibraryStore() { return /** @type {any} */ (globalThis).AudioLibraryStore || null; }
/** The speed readings play at, so a time left is the time it takes; a song's is always 1. @returns {number} */
export function readingPace() {
  const library = audioLibraryStore();
  return (library && typeof library.getPlaybackRate === 'function' && Number(library.getPlaybackRate())) || 1;
}

/** AudioPositionsStore — same bundle, same call-time bridge. */
export function audioPositionsStore() { return /** @type {any} */ (globalThis).AudioPositionsStore || null; }

/**
 * Draws again when a place in a recording changes, so "left" is never an old number.
 * @returns {void}
 */
export function useAudioPositions() {
  const store = audioPositionsStore();
  useStoreVersion(store);
}

/**
 * "2:10 left", a finished mark, or '' where there is nothing to say. Never without a length: it would be a guess.
 * @param {any} track - a Track-shaped object or its release URL
 * @returns {string}
 */
export function remainingLabel(track) {
  const store = audioPositionsStore();
  if (!store || typeof store.getPosition !== 'function') return '';
  const saved = store.getPosition(track);
  if (!saved || !(saved.d > 0) || !(saved.t > 0)) return '';
  // the player's own limit: past it a tap starts from the top
  if (saved.t >= saved.d * AUDIO_RESUME_END_FRACTION) return 'Finished';
  return formatClock((saved.d - saved.t) / readingPace()) + ' left';
}

/**
 * For a whole reading of several parts: the FIRST remembered part is where he is, as a finished part's record is
 * deleted.
 * @param {any[] | null | undefined} tracks
 * @returns {string}
 */
export function renditionRemainingLabel(tracks) {
  if (!Array.isArray(tracks)) return '';
  for (const track of tracks) {
    const label = remainingLabel(track);
    if (label) return label;
  }
  return '';
}

/** @param {any} track @returns {string} */
export function trackName(track) { return psalmName(track && track.title) || 'Untitled recording'; }

/**
 * A chapter's heading ("The Fall"), or ''. There are two Matthews: Timothy's recording reads the Study Bible's, every
 * other the Bible's
 * ('matthew-plain'), as use-audio-follow.js opens them.
 * @param {any} track @returns {string}
 */
export function chapterTitleOf(track) {
  const key = track && typeof track.key === 'string' ? track.key : '';
  const m = track && typeof track.partLabel === 'string' ? track.partLabel.match(/^Chapter (\d+)$/) : null;
  if (!m || key.lastIndexOf('bible-', 0) !== 0) return '';
  const book = key.slice(key.indexOf(':') + 1);
  return chapterHeading(book === 'matthew' && !key.startsWith(STUDY_BIBLE_VOL) ? 'matthew-plain' : book, m[1]);
}

/** "KJV · BRM · Chapter 3 · The Fall" @param {any} track @returns {string} */
export function trackMeta(track) {
  return [track && track.sub, track && track.partLabel, chapterTitleOf(track)].filter(Boolean).join(' · ') || 'The Volumes of Truth';
}

/**
 * What a search matches: the row's words and the reader's name as shown, never the code. @param {any} track @returns
 * {string}
 */
export function trackSearchText(track) {
  return [trackName(track), track && track.sub, track && track.partLabel, readerName(track && track.readerCode)]
    .filter(Boolean).join(' ').toLocaleLowerCase();
}

// No play time here is older than this (2020-01-01): a smaller stamp is a malformed import, not a date (sweep 2026-10-13).
const PLAYED_AT_FLOOR = 1577836800000;

/** @param {any} stamp @returns {boolean} */
function playedAtKnown(stamp) {
  return typeof stamp === 'number' && stamp >= PLAYED_AT_FLOOR;
}

/** @param {any} stamp @returns {string} '' when the play time is unknown */
export function relativePlayedAt(stamp) {
  if (!playedAtKnown(stamp)) return '';
  return relativeDate(Math.min(stamp, Date.now()));   // in the words of every other list: "yesterday", "3 days ago", "Jan 14"
}

/**
 * Is there a page to open: a letter's, for a collection with a screen for them, a Bible's chapter, or a study's.
 * Without one a tap would do nothing. Must agree with _openAudioText in screen-routes.
 * @param {any} track
 * @returns {boolean}
 */
/**
 * The "volKey:id" of the text it reads: its own key; for a compilation the letter under the clock while it is loaded,
 * else its section's first (null until the timings are here); for a song the letter it was made from, if the catalog is
 * sure enough, never the song's own key.
 * @param {any} track
 * @returns {string | null}
 */
export function textKeyOf(track) {
  if (!track) return null;
  if (isSongKey(track.key)) {
    const song = songById(songIdOfKey(track.key));
    const src = song && song.src;
    return src && src.k === 'letter' && src.id && (src.c === 'h' || src.c === 'm') ? src.id : null;
  }
  if (typeof track.key === 'string') return track.key;
  const st = AudioPlayer.getState();
  const cur = st && Array.isArray(st.queue) ? st.queue[st.qi] : null;
  const live = cur && cur.url === track.url ? AudioPlayer.sectionLetterKeyAt(track, st.time) : null;
  return live || AudioPlayer.sectionOpeningKey(track);
}

export function hasTextDestination(track) {
  const key = textKeyOf(track) || '';
  const divider = key.indexOf(':');
  if (divider < 1 || divider >= key.length - 1) return false;
  if (key.indexOf('bible-') === 0) return true;
  if (key.indexOf('study:') === 0) return true;
  if (typeof COL_BY_KEY === 'undefined') return false;
  const collection = COL_BY_KEY.get(key.slice(0, divider));
  return !!(collection && collection.letterScreen);
}

export function PlayIcon() {
  return <IconFrame solid><path d="M7.2 4.4v15.2L19.4 12 7.2 4.4z" /></IconFrame>;
}

export function PauseIcon() {
  return <IconFrame solid><path d="M6.6 4.5h4.2v15H6.6zM13.2 4.5h4.2v15h-4.2z" /></IconFrame>;
}

/** On the play button while a recording is on its way, in the bar and in the full player. */
export function SpinnerIcon() {
  return (
    <IconFrame className="audio-bar-spinner" w="2.4" cap>
      <path d="M12 4.5a7.5 7.5 0 1 1-7.1 5.1" />
    </IconFrame>
  );
}

