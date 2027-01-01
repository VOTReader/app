/* The Listen pills. They only draw: the caller builds the queue and hands it to AudioPlayer. HeroListen is the one in
   the hero of Bible pages and contents pages. */

import { listenInPlan } from '../../utils/plan-mode.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { AUDIO_RESUME_END_FRACTION, AUDIO_RESUME_MIN_SEC, STUDY_BIBLE_VOL } from '../../utils/audio-track.js';
import { useAudioPositions } from './AudioShelf.jsx';
import { useSongsOnline } from './SongKeepParts.jsx';
import { NotOnPhone, useListenMinutes } from './OfflineAudioControls.jsx';
import { useStoreVersion, useStoreVersionByName } from '../../hooks/use-store-version.js';
import { audioSyncSectionsStore, audioSyncSectionsSettled, loadAudioSyncSections } from '../../utils/sync-loaders.js';
import { neutralSections, relabelOrNull } from '../../utils/section-labels.js';
import { deviceCopy } from '../../utils/device-word.js';
import { WAITING_LINE } from './player-open.js';
import { lettersOfKey } from '../../utils/collection-pages.js';
import { IconFrame } from './UiIcon.jsx';

/* The VOT corpus (index.html's __votCorpus) holds the WTLB entries a range is read from. */
const votCorpus = () => /** @type {any} */ (globalThis).__votCorpus || null;

/**
 * A compilation's rows named from its read-along file, once that is here: "Section 2 · 29–56" becomes "Section 2 ·
 * 31–58".
 * @param {ReadonlyArray<any[]> | null | undefined} sections
 */
export function useSyncedSections(sections) {
  const has = !!(sections && sections.length);
  useStoreVersion(audioSyncSectionsStore);
  const vv = useStoreVersionByName('__votCorpus');
  React.useEffect(() => { if (has) void loadAudioSyncSections(); }, [has]);
  const table = /** @type {any} */ (globalThis).AUDIO_SYNC_SECTIONS || null;
  // Until the timings and the entries they name are in, the chips carry names only, so a wrong range never shows and
  // then changes. After a failed load the hand-made labels stand.
  const vc = votCorpus();
  const corpusWaiting = !!(vc && !vc.loaded && !vc.error);
  const waiting = !table && !audioSyncSectionsSettled();
  // Never asks for the letters itself: the screen around it loads them.
  return React.useMemo(() => {
    if (!sections) return sections;
    if (table) {
      const r = relabelOrNull(sections, table, lettersOfKey);
      if (r) return r;
      return corpusWaiting ? neutralSections(sections) : sections;
    }
    return waiting ? neutralSections(sections) : sections;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- vv is the corpus's version: new entries may now resolve
  }, [sections, table, waiting, corpusWaiting, vv]);
}

/**
 * "Resume · N min left", to the nearest minute and never 0; "Resume" alone when the length isn't known.
 * @param {{ at: number, left: number }} resume
 * @returns {string}
 */
export function resumePillText(resume) {
  const left = Number(resume && resume.left) || 0;
  return left > 0 ? 'Continue · ' + Math.max(1, Math.round(left / 60)) + ' min left' : 'Continue';
}

/** About this long into a load a Listen pill owns up to it: "Still loading · Cancel" (U10.2, UX sweep 2026-10-22). */
export const STILL_LOADING_MS = 8000;

/**
 * True once `key` (the recording's url) has been loading for STILL_LOADING_MS. Another one, or the end of the load,
 * starts again.
 * @param {boolean} loading @param {string} key @returns {boolean}
 */
export function useStillLoading(loading, key) {
  const [lateFor, setLateFor] = React.useState(/** @type {string | null} */ (null));
  React.useEffect(() => {
    if (!loading) { setLateFor(null); return undefined; }
    const t = setTimeout(() => setLateFor(key), STILL_LOADING_MS);
    return () => clearTimeout(t);
  }, [loading, key]);
  return loading && lateFor === key;
}

/**
 * The recording paused here as a place to go on from, or null, by the player's own limits.
 * @param {any} st the player's state @returns {{ at: number, left: number } | null}
 */
export function pausedHere(st) {
  const t = Number(st && st.time) || 0;
  const d = Number(st && st.duration) || 0;
  if (!st || st.status !== 'paused' || t < AUDIO_RESUME_MIN_SEC || (d > 0 && t >= d * AUDIO_RESUME_END_FRACTION)) return null;
  return { at: t, left: d > t ? (d - t) / (st.rate || 1) : 0 };
}

/**
 * What a Listen pill says for its recording: Pause while it plays; Loading…, then Still loading · Cancel; that it waits
 * for a connection; else Resume · N min left, or Listen (· 12 min). `pause`: the glyph and the pressed state; `busy`:
 * the loading look.
 * @param {{ playing: boolean, loading: boolean, late: boolean, waiting?: boolean, resume: { at: number, left: number } | null, minutes?: number | null }} s
 * @returns {{ text: string, label: string, pause: boolean, busy: boolean }}
 */
export function listenFace({ playing, loading, late, waiting = false, resume, minutes = null }) {
  if (playing) return { text: 'Pause', label: 'Pause the reading', pause: true, busy: false };
  if (waiting) return { text: WAITING_LINE, label: WAITING_LINE + '. Cancel', pause: true, busy: true };
  if (loading && late) return { text: 'Still loading · Cancel', label: 'Still loading. Cancel', pause: true, busy: true };
  if (loading) return { text: 'Loading…', label: 'Loading the recording', pause: true, busy: true };
  const text = resume ? resumePillText(resume) : minutes ? 'Listen · ' + minutes + ' min' : 'Listen';
  return { text, label: text, pause: false, busy: false };
}

/**
 * @param {object} props
 * @param {string} [props.label] an aria-label override
 * @param {() => void} [props.onClick]
 * @param {{ at: number, left: number } | null} [props.resume] the pill reads Resume · N min left
 * @param {{ text: string, label: string, pause: boolean, busy: boolean } | null} [props.face] the pill's
 *   words and state while its recording is the one in the player (listenFace); it outranks `resume`
 * @param {number | null} [props.minutes] the pill reads Listen · 12 min
 * @param {string|number} [props.key] list key — declared because this repo's
 *   `React` is a global `any`, so JSX adds no React.Attributes of its own and
 *   an undeclared `key=` fails `npm run typecheck`.
 */
export function AudioPlayButton({ label, onClick, resume = null, face = null, minutes = null }) {
  const listen = face || listenFace({ playing: false, loading: false, late: false, resume, minutes });

  return (
    <button
      type="button"
      className={'hero-play-pill' + (listen.pause ? ' is-playing' : '') + (listen.busy ? ' is-loading' : '')}
      onClick={onClick}
      aria-busy={listen.busy ? true : undefined}
      aria-label={label || listen.label}
    >
      {listen.pause ? (
        <IconFrame solid>
          <path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" />
        </IconFrame>
      ) : (
        <IconFrame solid>
          <path d="M8 5v14l11-7z" />
        </IconFrame>
      )}
      {/* RC.8: at large text "· N min left" drops (app.css .vot-large-text .pill-left), so Resume fits the phone. */}
      {listen.text.startsWith('Continue · ')
        ? <span>Continue<span className="pill-left">{listen.text.slice('Continue'.length)}</span></span>
        : <span>{listen.text}</span>}
    </button>
  );
}

/**
 * The hero's Listen for a Bible chapter or book; its questions are asked again at every render and player change.
 * canPlay false: disabled, with one line on why (offline and not on the phone: "Not on this phone") resume a place to
 * go on from, or null here is this the recording in the player? Then it says Pause, Loading… or Resume by the bar's
 * clock, and toggles the player tracks what it plays, for its minutes and the downloads alt another edition's copy that
 * IS on the phone ("Playing KJV · BRM, the copy on this phone")
 * @param {object} props
 * @param {() => void} props.onClick
 * @param {() => boolean} props.canPlay
 * @param {() => ({ at: number, left: number } | null)} [props.resume]
 * @param {() => boolean} [props.here]
 * @param {() => any[]} [props.tracks]
 * @param {string} [props.name] names a download ("Ruth · Chapter 1")
 * @param {() => ({ short: string, onClick: () => void } | null)} [props.alt]
 */
export function HeroListen({ onClick, canPlay, resume, here, tracks, name = '', alt }) {
  useSongsOnline();
  useStoreVersion(AudioPlayer);
  useAudioPositions();
  const st = AudioPlayer.getState();
  const isHere = !!(st && st.status !== 'idle' && here && here());
  const cur = isHere && Array.isArray(st.queue) ? st.queue[st.qi] : null;
  const playing = isHere && st.status === 'playing';
  const loading = isHere && st.status === 'loading';
  const late = useStillLoading(loading, (cur && cur.url) || '');
  const list = tracks ? tracks() : [];
  const minutes = useListenMinutes(list, true);
  // The recording already sounding here can always pause, offline or not.
  const off = !isHere && !canPlay();
  const other = off && alt ? alt() : null;
  if (off && !other) return <NotOnPhone />;
  // In a plan day, Listen plays the day from this page to its end, and no further (utils/plan-mode.js).
  const start = () => { if (!listenInPlan()) onClick(); };
  const pickUp = off || playing || loading ? null : isHere ? pausedHere(st) : resume ? resume() : null;
  const face = isHere ? listenFace({ playing, loading, late, waiting: !!st.waiting, resume: pickUp, minutes }) : null;
  return (
    <>
      <div className="hero-play-row">
        {/* To a screen reader "Listen to <name>": the tab bar has a Listen of its own. */}
        <AudioPlayButton onClick={isHere ? () => AudioPlayer.toggle() : other ? other.onClick : start} resume={pickUp} face={face} minutes={minutes}
          label={!face && !pickUp && !minutes && name ? 'Listen to ' + name : undefined} />
      </div>
      {other ? <p className="hero-alt-line">{'Playing ' + other.short + deviceCopy(', the copy on this phone')}</p> : null}
    </>
  );
}

/**
 * The Listen of a contents page: the whole of it from its first page on, and Pause while any of it plays.
 * @param {{ volKey: string, items: Array<{ id?: string, title?: string }>, label: string }} props
 */
export function CollectionListen({ volKey, items, label }) {
  return (
    <HeroListen name={label}
      onClick={() => AudioPlayer.playCollection({ volKey, items, collectionLabel: label })}
      canPlay={() => items.some((item) => AudioPlayer.playableNow(volKey, item.id))}
      here={() => items.some((letter) => AudioPlayer.listenHere({ volKey, letter }))} />
  );
}

/**
 * What a Bible chapter's (or, without `chapterNum`, a book's) HeroListen asks: its edition's recording, and offline
 * another offered edition's copy on the phone.
 * @param {{ volKey: string, label: string }} bibleAudio
 * @param {{ id: string, title?: string }} book
 * @param {number} [chapterNum]
 */
export function bibleHero(bibleAudio, book, chapterNum) {
  const at = { volKey: bibleAudio.volKey, bookId: book.id, chapterNum };
  const chapterOf = (/** @type {string} */ volKey) => (AudioPlayer.renditionsFor(volKey, { id: book.id }, null)[0] || { tracks: [] }).tracks
    .filter((/** @type {any} */ t) => AudioPlayer.bibleChapterOfTrack(t) === chapterNum);
  return {
    onClick: () => AudioPlayer.playBibleBook({ ...at, label: bibleAudio.label }),
    canPlay: () => AudioPlayer.playableNow(bibleAudio.volKey, book.id, chapterNum),
    resume: () => AudioPlayer.listenResume(at),
    here: () => AudioPlayer.listenHere(at),
    // A book's Listen is the whole book: no Download beside it (a book downloads from its row or the Downloads tree).
    tracks: () => (chapterNum ? chapterOf(bibleAudio.volKey) : []),
    name: (book.title || book.id) + (chapterNum ? ' · Chapter ' + chapterNum : ''),
    alt: () => {
      // The Study Bible is read by its own recording alone, and that one reads no other page (STUDY_BIBLE_VOL).
      if (!chapterNum || bibleAudio.volKey === STUDY_BIBLE_VOL) return null;
      const eds = typeof BIBLE_AUDIO_EDITIONS !== 'undefined' ? Object.values(BIBLE_AUDIO_EDITIONS) : [];
      const ed = eds.find((e) => e && e.volKey !== bibleAudio.volKey && e.volKey !== STUDY_BIBLE_VOL && !e.unreleased && AudioPlayer.hasAudio(e.volKey, book.id)
        && AudioPlayer.playableNow(e.volKey, book.id, chapterNum) && chapterOf(e.volKey).length > 0);
      return ed ? { short: ed.short || ed.label, onClick: () => AudioPlayer.playBibleBook({ volKey: ed.volKey, bookId: book.id, label: ed.label, chapterNum }) } : null;
    },
  };
}
