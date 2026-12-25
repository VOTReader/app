/* ═══════════════════════════════════════════════════════════════════════
   AudioShelf — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   What the Listening Library's screens say about a recording: its name, its
   source and reader, when it was played, what is left of it, and whether its
   words can be opened.
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { AUDIO_RESUME_END_FRACTION, STUDY_BIBLE_VOL, isSongKey, songIdOfKey } from '../../utils/audio-track.js';
import { songById } from '../../utils/song-catalog.js';
import { formatClock } from './AudioSeekSlider.jsx';
import { relativeDate } from '../../utils/dates.js';
import { readerName } from '../../utils/download-tree.js';
import { psalmName } from '../../utils/chapter-name.js';
import { chapterHeading } from '../../utils/chapter-heading.js';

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
 * Re-render a listening surface when the per-recording positions change, so a
 * row's "left" figure is never a stale number from the last time it mounted.
 * A harness without bundle-b subscribes to nothing and renders no figures.
 *
 * @returns {void}
 */
export function useAudioPositions() {
  const store = audioPositionsStore();
  useStoreVersion(store);
}

/**
 * What the positions store has to say about one recording: "2:10 left", a
 * finished mark, or '' when it has nothing worth showing.
 *
 * A LENGTH IS REQUIRED. Without it "left" would be a guess, so a record whose
 * duration never arrived stays silent rather than inventing a number — the row
 * keeps whatever it showed before.
 *
 * @param {any} track - a Track-shaped object or its release URL
 * @returns {string}
 */
export function remainingLabel(track) {
  const store = audioPositionsStore();
  if (!store || typeof store.getPosition !== 'function') return '';
  const saved = store.getPosition(track);
  if (!saved || !(saved.d > 0) || !(saved.t > 0)) return '';
  // Same threshold the player refuses to resume past — a row must not promise
  // "0:04 left" for a tap that will restart the recording from the top.
  if (saved.t >= saved.d * AUDIO_RESUME_END_FRACTION) return 'Finished';
  return formatClock((saved.d - saved.t) / readingPace()) + ' left';
}

/**
 * The same figure for a whole rendition — one row, but a multi-part letter is
 * several recordings. The FIRST remembered part is where the reader is: parts
 * played through to their end have their records deleted as they finish.
 *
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
 * A Bible chapter's heading ("The Fall"), or ''. The recordings have one Matthew and the app two: Timothy's reads the
 * Study Bible's, every other the Bible's ('matthew-plain'), as use-audio-follow.js opens them.
 * @param {any} track @returns {string}
 */
export function chapterTitleOf(track) {
  const key = track && typeof track.key === 'string' ? track.key : '';
  const m = track && typeof track.partLabel === 'string' ? track.partLabel.match(/^Chapter (\d+)$/) : null;
  if (!m || key.lastIndexOf('bible-', 0) !== 0) return '';
  const book = key.slice(key.indexOf(':') + 1);
  return chapterHeading(book === 'matthew' && !key.startsWith(STUDY_BIBLE_VOL) ? 'matthew-plain' : book, m[1]);
}

/** "KJV · BRM · Chapter 3 · The Fall" (U04.6: a chapter carries its title in audio lists too). @param {any} track @returns {string} */
export function trackMeta(track) {
  return [track && track.sub, track && track.partLabel, chapterTitleOf(track)].filter(Boolean).join(' · ') || 'The Volumes of Truth';
}

/** What a search matches: the row's words, its reader by the name the row shows (fix list 8), never the reader's code. @param {any} track @returns {string} */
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
 * A text destination exists for a VOT collection track whose collection
 * declares a letter screen, and (since the 2026-08-09 desk-title jump) for
 * any Bible-edition track — those open the playing book's chapter in the
 * reader. Range compilations (key null)
 * still have none — without this test the Text icon / desk title renders a
 * tap that silently does nothing. A study recording (study:<chapterId>) is
 * the study chapter LetterView renders in studyMode — screen-routes'
 * _openAudioText has the arm; the two must agree (ruling (4), 2026-09-11).
 *
 * @param {any} track
 * @returns {boolean}
 */
/**
 * The "volKey:id" of the text a track is a reading OF. A keyed track is its own
 * key. A WTLB compilation (key null: one file, many letters, 2026-09-20) is the
 * letter under the clock while it is the loaded track, else the section's first
 * letter (AudioPlayer.sectionLetterKeyAt / sectionOpeningKey); null until its
 * timings land, which keeps the tap inert exactly as it was.
 * A SONG (`song:<id>`, 2026-09-25) is not a reading of anything: its text is
 * the letter it was made from, when the catalog links it with medium or high
 * confidence (README §1.4), else it has none — never the song key itself.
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
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M7.2 4.4v15.2L19.4 12 7.2 4.4z" /></svg>;
}

export function PauseIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M6.6 4.5h4.2v15H6.6zM13.2 4.5h4.2v15h-4.2z" /></svg>;
}

/** On the play button while a recording is on its way, in the bar and in the full player. */
export function SpinnerIcon() {
  return (
    <svg className="audio-bar-spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M12 4.5a7.5 7.5 0 1 1-7.1 5.1" />
    </svg>
  );
}

