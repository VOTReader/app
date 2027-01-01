/* The full player: the bar's tap opens it full screen (on a wide window a panel at the right, beside the page where there
   is room for both); ⌄ or a drag down on its head closes it.
   head ⌄ · "VOLUME ONE · 3 OF 30" · the Save star
   body a reading: its title, "Read by …", the words being read, "Open the letter ›"; a compilation names the letter
   under the clock. A song has a page of its own: SongPlayer.jsx dock always at the thumb: the scrubber, the transport,
   and the bottom row (Speed · Sleep · Voice · Up next), each tool with its value and its small sheet (PlayerSheets.jsx)
   Only a controller: all playing, queueing and saving is in utils/audio-player.js. */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { useMedia } from '../../hooks/use-media.js';
import { keepReadersLine } from '../../utils/keep-line.js';
import { IconFrame, UiIcon } from './UiIcon.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { BIBLE_AUDIO_EDITIONS, STUDY_BIBLE_VOL, bibleAudioOffered, displayPartLabel, songIdOfKey } from '../../utils/audio-track.js';
import { songById } from '../../utils/song-catalog.js';
import { ShuffleIcon, RepeatIcon, NextIcon, PrevIcon } from './SongParts.jsx';
import { SongNext, SongPlayer } from './SongPlayer.jsx';
import { AudioSeekSlider } from './AudioSeekSlider.jsx';
import { formatClock as formatTime } from '../../utils/format-clock.js';
import { useDragToClose } from './SheetHandle.jsx';
import { hasTextDestination, PlayIcon, PauseIcon, SpinnerIcon } from './AudioShelf.jsx';
import { useStillLoading } from './AudioPlayButton.jsx';
import { SpeedSheet, SleepSheet, VoiceSheet, UpNextSheet, placeWord, upNextLeft, useWholeQueue } from './PlayerSheets.jsx';
import { PlayerWords } from './PlayerWords.jsx';
import { toTheVoice } from './ReadAlongHighlight.jsx';
import { toggleSavedRecording } from '../../utils/saved-shelf.js';
import { deviceCopy } from '../../utils/device-word.js';
import { WAITING_LINE } from './player-open.js';
import { loadAudioSync, loadBibleSync } from '../../utils/sync-loaders.js';
import { collectionOf, pagesIn } from '../../utils/collection-pages.js';

/** Room for the player beside the page, which goes on; on a narrower window it lies over the page's edge. */
const BESIDE = '(min-width: 1260px) and (min-height: 500px)';

/** @returns {any | null} */
function libraryStore() {
  return /** @type {any} */ (globalThis).AudioLibraryStore || null;
}

/**
 * A track's key ("volKey:letterId") in its halves, or null when it has none (a compilation).
 * @param {any} track
 * @returns {{ volKey: string, id: string } | null}
 */
function splitTrackKey(track) {
  const key = track && typeof track.key === 'string' ? track.key : '';
  const divider = key.indexOf(':');
  if (divider < 1 || divider >= key.length - 1) return null;
  return { volKey: key.slice(0, divider), id: key.slice(divider + 1) };
}

/**
 * The chapter a Bible track is playing, by its label "Chapter N"; a whole-book recording has none and starts at 1.
 * @param {any} track
 * @returns {number}
 */
function chapterOfTrack(track) {
  const match = track && typeof track.partLabel === 'string' ? track.partLabel.match(/^Chapter (\d+)$/) : null;
  return match ? Number(match[1]) : 1;
}

/**
 * The voices this recording can be heard in; null when there is only one.
 * @param {any} current - the playing track
 * select() rebuilds the queue from the corpus (a plain queue rebuilds to itself) and says whether an edition started:
 * false when the phone refuses it offline. swap() makes the switch in place on a queue the listener made, keeping its
 * shape: false when it cannot (the sheet then asks to rebuild), 'refused' when the phone refuses the edition offline, true when made.
 *
 * @returns {{ kind: 'reader'|'edition', activeLabel: string, ready: () => void, chips: Array<{ id: string, label: string, note?: string, active: boolean, select: () => boolean | void, swap: () => boolean | 'refused' }> } | null}
 */
function voiceChoices(current) {
  const split = splitTrackKey(current);
  if (!split) return null;

  if (split.volKey === STUDY_BIBLE_VOL) return null;   // the Study Bible's text has this one recording
  if (split.volKey.lastIndexOf('bible-', 0) === 0) {
    // Only editions that are offered AND have this book, or the chip would lead to silence. Not the Study Bible's own:
    // it reads another text.
    const editions = Object.entries(BIBLE_AUDIO_EDITIONS)
      .filter(([, edition]) => edition.volKey !== STUDY_BIBLE_VOL && bibleAudioOffered(edition) && AudioPlayer.hasAudio(edition.volKey, split.id));
    if (editions.length < 2) return null;
    const active = editions.find(([, edition]) => edition.volKey === split.volKey);
    const chapterNum = chapterOfTrack(current);
    const keep = (/** @type {string} */ id) => {
      const setting = typeof window !== 'undefined' ? /** @type {any} */ (window).__setBibleAudioEdition : null;
      if (typeof setting === 'function') setting(id);
    };
    return {
      kind: 'edition',
      activeLabel: active ? (active[1].short || active[1].label) : 'This voice',
      ready: () => { for (const [, edition] of editions) void loadBibleSync(edition.volKey); },
      chips: editions.map(([id, edition]) => ({
        id,
        label: edition.short || edition.label,
        active: edition.volKey === split.volKey,
        select: () => {
          // A plain queue whose edition the phone refuses offline starts nothing (playBibleBook says so): not saved.
          const started = AudioPlayer.playBibleBook({ volKey: edition.volKey, bookId: split.id, chapterNum, label: edition.label, noResume: true });
          if (!started) return false;
          // The voice chosen here becomes THE voice (settings.bibleAudio), or the next chapter would go back to the old
          // one.
          keep(id);
          return true;
        },
        swap: () => {
          const switched = AudioPlayer.switchVoiceInPlace({ volKey: edition.volKey, label: edition.label });
          // Saved only when the switch was made; 'refused' (offline, not on this phone) has shown its notice.
          if (switched === true) keep(id);
          return switched;
        },
      })),
    };
  }

  const renditions = AudioPlayer.renditionsFor(split.volKey, { id: split.id, title: current.title }, current.sub);
  if (renditions.length < 2) return null;
  const activeRendition = renditions.find((rendition) => rendition.reader === current.readerCode);
  return {
    kind: 'reader',
    activeLabel: (activeRendition && AudioPlayer.readerLabel(activeRendition.reader)) || 'This voice',
    ready: () => { void loadAudioSync(); },
    chips: renditions.map((rendition) => ({
      id: rendition.reader || 'primary',
      label: AudioPlayer.readerLabel(rendition.reader) || 'This voice',
      note: rendition.note,
      active: rendition.reader === current.readerCode,
      select: () => {
        // When the switch can't be made in place: the letter from its top in the chosen voice, the rest of the
        // collection behind it; the letter alone while the letters aren't loaded.
        const items = pagesIn(collectionOf(split.volKey));
        if (items.some((item) => item && item.id === split.id)) {
          AudioPlayer.playCollection({
            volKey: split.volKey, items, collectionLabel: current.sub,
            startId: split.id, startReader: rendition.reader, noResume: true,
          });
          return;
        }
        AudioPlayer.playLetter({
          volKey: split.volKey, letter: { id: split.id, title: current.title },
          collectionLabel: current.sub, reader: rendition.reader, noResume: true,
        });
      },
      swap: () => AudioPlayer.switchVoiceInPlace({ volKey: split.volKey, reader: rendition.reader }),
    })),
  };
}

/* ── icons (the pictures' line set) ─────────────────────────────────────── */
function DownIcon() { return <IconFrame w="2" round><path d="M5 9l7 7 7-7" /></IconFrame>; }
function PrevItemIcon() { return <IconFrame w="1.7" round><path d="M17 5L9 12l8 7z" /><path d="M6.5 5v14" /></IconFrame>; }
function NextItemIcon() { return <IconFrame w="1.7" round><path d="M7 5l8 7-8 7z" /><path d="M17.5 5v14" /></IconFrame>; }
/**
 * A curved arrow round the skip step: back (dir -1) or forward (dir 1). @param {{ dir: number, sec: number }} props
 */
function SkipIcon({ dir, sec }) {
  return (
    <IconFrame w="1.6" round>
      {dir < 0
        ? <><path d="M9 4.5L6 7.5l3 3" /><path d="M6.5 7.5H13a6.5 6.5 0 1 1-6.4 7.6" /></>
        : <><path d="M15 4.5l3 3-3 3" /><path d="M17.5 7.5H11a6.5 6.5 0 1 0 6.4 7.6" /></>}
      <text x="12" y="17.4" textAnchor="middle" fontSize="7.6" fontWeight="600" fill="currentColor" stroke="none" fontFamily="inherit">{sec}</text>
    </IconFrame>
  );
}
function MoonIcon() { return <IconFrame w="1.7" round><path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" /></IconFrame>; }
function ListIcon() { return <IconFrame w="1.7" round><path d="M5 7h14M5 12h14M5 17h9" /></IconFrame>; }

/**
 * What the top line counts: "Letter 3 of 30", "Chapter 3 of 50", "Recording 2 of 6".
 * @param {any} track @returns {string}
 */
function placeNoun(track) {
  const key = track && typeof track.key === 'string' ? track.key : '';
  if (!key) return 'Recording';
  if (key.lastIndexOf('bible-', 0) === 0 || key.lastIndexOf('study:', 0) === 0) return 'Chapter';
  return 'Letter';
}

/** What "End of this …" in the sleep sheet ends. @param {any} track @param {boolean} isSong @returns {string} */
function sleepNoun(track, isSong) {
  if (isSong) return 'song';
  const noun = placeNoun(track);
  return noun === 'Recording' ? 'recording' : noun.toLowerCase();
}

/**
 * One button of the bottom row: an icon or the speed, its word under it.
 * @param {{ label: string, word: string, value?: string, onClick: () => void, children: any, on?: boolean, disabled?: boolean, className?: string }} props
 */
function Tool({ label, word, value = '', onClick, children, on = false, disabled = false, className = '' }) {
  return (
    <button
      type="button"
      className={'np-tool' + (on ? ' is-on' : '') + (className ? ' ' + className : '')}
      aria-label={label}
      aria-haspopup="dialog"
      disabled={disabled}
      onClick={onClick}
    >
      <span className="np-tool-box">{children}</span>
      <span className="np-tool-word" aria-hidden="true">{word}</span>
      {value ? <span className="np-tool-value" aria-hidden="true">{value}</span> : null}
    </button>
  );
}

/**
 * The time gone and the time it still takes at this speed; a compilation's letters are ticks along it.
 * @param {{ state: any, marks: Array<{ key: string, start: number, title: string | null }> | null, children?: any }} props children: what stands between the two times
 */
function Scrubber({ state, marks, children }) {
  const duration = Math.max(0, Number(state.duration) || 0);
  const time = Math.max(0, Number(state.time) || 0);
  // The clock stays hidden until the length is known (brief 3g): no "0:00 / 0:00" while it loads.
  const known = duration > 0;
  // Not sounding yet: said as the bar says it. A stall in the middle keeps the clock.
  const track = (state.queue || [])[state.qi];
  const starting = state.status === 'loading' && !state.waiting && time < 1;
  const late = useStillLoading(starting, (track && track.url) || '');
  const word = starting ? (late ? 'Still loading' : 'Loading…') : '';
  return (
    <div className="np-scrub audio-manager-progress">
      {known && marks && marks.length > 1 ? (
        <div className="np-ticks" aria-hidden="true">
          {marks.map((m) => <span key={m.key} style={{ left: Math.min(100, (m.start / duration) * 100).toFixed(2) + '%' }} />)}
        </div>
      ) : null}
      <AudioSeekSlider className="audio-manager-seek" ariaLabel="Playback position" time={state.time} duration={state.duration} playing={state.status === 'playing'} />
      <div className="audio-manager-time np-times">{/* the slider says them */}
        <span aria-hidden="true">{word || (known ? formatTime(time) : '')}</span>
        {children}
        <span aria-hidden="true">{known && !word ? '−' + formatTime(Math.max(0, duration - time) / (state.rate || 1)) : ''}</span>
      </div>
      <p className="sr-only" role="status">{word}</p>
    </div>
  );
}

/**
 * @param {{ open: boolean, state: import('../../utils/audio-player.js').AudioPlayerState, onClose: () => void }} props
 */
/**
 * Why it didn't start, as the bar says it.
 * @param {string} failed  the engine's state.failed: load | signal | offline
 */
/**
 * The reader's name alone, or a Bible's letters ("KJV"): the tile is narrow. Its label has the whole name.
 * @param {string | null | undefined} label  a reader label ("Read by Benjamin", "Text-to-speech", "KJV · Biblical Restoration")
 * @returns {string}
 */
export function voiceTileWord(label) {
  return String(label || '').replace(/^Read by /, '').replace(/^([A-Z]{3,5}) · .*$/, '$1');
}

export function sheetFailLine(failed) {
  if (failed === 'load') return 'Couldn’t load this recording.';
  if (failed === 'signal') return 'You’re offline. Your place is kept.';
  return deviceCopy('This recording isn’t on this phone.');
}

export function AudioManagerSheet({ open, state, onClose }) {
  // With nothing to show it must not register as a sheet: an unseen one on top would swallow Back.
  const hasCurrent = !!(Array.isArray(state.queue) && state.queue[state.qi]);
  const renders = open && hasCurrent;
  const beside = useMedia(BESIDE), docked = renders && beside;
  const trapRef = useFocusTrap(renders, { modal: !beside });
  useModalRegistry({ id: 'audio-manager-sheet', dismiss: onClose, active: renders, beside });
  React.useLayoutEffect(() => {
    if (!docked) return undefined;
    const room = (/** @type {boolean} */ on) => {
      keepReadersLine(() => { document.body.classList.toggle('player-beside', on); });
      window.dispatchEvent(new Event('resize'));   // for the page it is one: what measures itself does so again
    };
    room(true);
    return () => room(false);
  }, [docked]);
  // It begins on Play there too, as the bar he pressed is gone, and holds the focus no longer than that.
  React.useEffect(() => {
    const root = docked ? trapRef.current : null, on = root && /** @type {HTMLElement | null} */ (root.querySelector('[data-autofocus]'));
    if (root && on && !root.contains(document.activeElement)) on.focus({ preventScroll: true });
  }, [docked, trapRef]);
  /** Which small sheet is up over the player, if any. */
  const [sheet, setSheet] = React.useState(/** @type {''|'speed'|'sleep'|'voice'|'upnext'} */ (''));
  React.useEffect(() => { if (!open) setSheet(''); }, [open]);
  const closeSheet = React.useCallback(() => setSheet(''), []);

  // AudioLibraryStore is bundle-b's: read at render, as an import would make a second copy of it here.
  const library = libraryStore();
  useStoreVersion(library);

  // The whole screen follows a drag down on its head, and closes past the line (U06.8).
  const grab = useDragToClose(onClose, (target) => /** @type {HTMLElement | null} */ (target.closest('.audio-manager-sheet')));

  const { queue, qi, known } = useWholeQueue(state, renders);

  if (!open || typeof document === 'undefined') return null;
  const current = queue[qi] || null;
  if (!current) return null;

  const playing = state.status === 'playing';
  const loading = state.status === 'loading';
  const active = playing || loading;
  const reader = AudioPlayer.readerLabel(current.readerCode);
  const saved = !!(library && typeof library.isSaved === 'function' && library.isSaved(current));
  const upcoming = Math.max(0, queue.length - (qi + 1));
  const songId = songIdOfKey(current.key);
  const song = songId ? songById(songId) : null;
  const voices = songId ? null : voiceChoices(current);
  // After a restart nothing is said of the queue until it has been read again (useWholeQueue). In a queue of one,
  // Previous is a Restart.
  const single = known && queue.length < 2;
  const skipSec = AudioPlayer.skipSeconds();
  // A WTLB compilation: the letter under the clock is the title, its place among the file's letters under it.
  const live = AudioPlayer.liveLetter();
  const liveTitle = live && live.title ? live.title : null;
  const marks = songId ? null : AudioPlayer.sectionMarks();
  const entry = live && marks ? marks.findIndex((m) => m.key === live.key) : -1;
  const heading = liveTitle || current.title;
  const kickerAt = placeWord(current, queue, qi);
  const kickerFrom = current.sub || (kickerAt ? '' : 'The Volumes of Truth');
  // not when it only repeats the title ("Genesis 2", "Chapter 2": displayPartLabel)
  const part = liveTitle ? current.title : displayPartLabel(current.title, current.partLabel);
  const byline = [
    entry >= 0 && marks ? 'Entry ' + (entry + 1) + ' of ' + marks.length + ' in this recording' : null,
    part,
    reader || null,   // readerLabel says it whole: 'Read by Benjamin', 'Text-to-speech'
  ].filter(Boolean).join(' · ');
  const canRead = !(beside && voiceOnPage()) && hasTextDestination(current) && typeof window !== 'undefined' && typeof window.__openAudioText === 'function';
  /** A page opened from it takes its place; beside the page it stays. */
  const leave = beside ? () => {} : onClose;
  const openReading = () => { toTheVoice(); window.__openAudioText(current); leave(); };
  // A queue he made switches voice IN PLACE (switchVoiceInPlace); only when that can't be done does it ask, as the
  // rebuild would drop it.
  const needsVoiceConfirm = state.sourceMode === 'custom';
  const sleepOn = !!(state.sleepEndsAt || state.sleepAtTrackEnd || state.sleepAtQueueEnd);
  const sleepLeft = AudioPlayer.getSleepRemainingSeconds();
  const sleepWord = state.sleepAtTrackEnd ? 'End of ' + sleepNoun(current, !!songId) : state.sleepAtQueueEnd ? 'End of Up next'
    : sleepLeft > 0 ? Math.max(1, Math.ceil(sleepLeft / 60)) + ' min' : 'Sleep';

  const name = heading || current.title || 'this recording';
  const toggleStar = () => toggleSavedRecording(library, current);
  const rateWord = (Math.round(state.rate * 100) / 100) + '×';
  const upLeft = upNextLeft(state, queue, qi);
  const upWord = !known ? '' : upNextLeft(state, queue, qi, true) || 'None left';

  const play = (
    <button
      type="button"
      className={'audio-manager-play np-play' + (loading ? ' is-loading' : '')}
      onClick={() => AudioPlayer.toggle()}
      data-autofocus /* the space bar plays and pauses, and a screen reader starts on what the player is for, not on "Close player" */
      aria-label={active ? 'Pause' : 'Play'}
      aria-busy={loading}
    >
      {loading && !state.waiting ? <SpinnerIcon /> : active ? <PauseIcon /> : <PlayIcon />}
    </button>
  );
  const repeat = state.repeat || 'off';
  const nextRepeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
  const mixed = state.sourceMode !== 'songs';   // readings among the songs: neither shuffled nor repeated
  const songDock = songId ? (
    <div className="np-dock">
      <Scrubber state={state} marks={null}>{known ? <SongNext song={song} queue={queue} qi={qi} onOpen={() => setSheet('upnext')} /> : null}</Scrubber>
      <div className="audio-manager-transport np-transport is-song" aria-label="Playback controls">
        <button type="button" className={'np-flat' + (state.shuffle ? ' is-on' : '')} role="switch" aria-checked={!!state.shuffle} aria-label="Shuffle" disabled={mixed} onClick={() => AudioPlayer.setShuffle(!state.shuffle)}><ShuffleIcon /></button>
        <button type="button" className="audio-manager-round" onClick={() => AudioPlayer.prev()} aria-label="Previous song"><PrevIcon /></button>
        {play}
        <button type="button" className="audio-manager-round" onClick={() => AudioPlayer.next()} disabled={known && upcoming < 1 && repeat !== 'all'} aria-label="Next song"><NextIcon /></button>
        <button type="button" className={'np-flat' + (repeat !== 'off' ? ' is-on' : '')}
          aria-label={repeat === 'one' ? 'Repeat: this song' : repeat === 'all' ? 'Repeat: all songs' : 'Repeat: off'} disabled={mixed}
          onClick={() => AudioPlayer.setRepeat(nextRepeat)}><RepeatIcon one={repeat === 'one'} /></button>
      </div>
    </div>
  ) : null;

  return ReactDOM.createPortal(
    <>
      {beside ? null : <div className="audio-manager-backdrop np-backdrop" aria-hidden="true" onClick={onClose} />}
      <section
        className={'audio-manager-sheet now-playing' + (songId ? ' is-song' : '') + (beside ? ' is-beside' : '')}
        ref={trapRef}
        role={beside ? 'complementary' : 'dialog'}
        aria-modal={beside ? undefined : 'true'}
        aria-labelledby="audio-manager-title"
        onClick={(event) => event.stopPropagation()}
      >
        {songId ? (
          <SongPlayer state={state} track={current} song={song} dock={songDock} onClose={onClose} onLeave={leave} onSheet={setSheet}
            sleepValue={sleepOn ? sleepWord : 'Off'} upValue={upWord} />
        ) : (<>
        <header className="np-head">
          <button type="button" className="sheet-handle-back np-close" onClick={onClose} aria-label="Close player"><DownIcon /></button>
          {/* The head is the drag zone (the kicker's words are not a control): a drag down closes the screen. */}
          {/* Nothing is cut: a long name wraps, and the count goes to the second line with the name's last word. */}
          <div className="np-kicker" {...grab} onClick={undefined}>
            <span className="np-kicker-line">
              {kickerFrom ? <span className="np-kicker-from">{kickerFrom}</span> : null}
              <span className="np-kicker-end">
                {kickerFrom && kickerAt ? <span className="np-kicker-dot" aria-hidden="true">{' · '}</span> : null}
                {kickerAt ? <span className="np-kicker-at">{kickerAt}</span> : null}
              </span>
            </span>
          </div>
          <button type="button" className={'np-star' + (saved ? ' is-on' : '')} onClick={toggleStar}
            aria-label={saved ? 'Remove ' + name + ' from Saved' : 'Save ' + name} title={saved ? 'Saved' : 'Save'}>
            <UiIcon name="star" filled={saved} />
          </button>
        </header>

        <div className="np-body np-body-spoken">
              <h2 className="np-title" id="audio-manager-title">{heading || 'Untitled recording'}</h2>
              <div className="np-byrow">
                {byline ? <p className="np-byline">{byline}</p> : null}
              </div>
              {state.waiting ? <p className="np-status" role="status">{WAITING_LINE}. It goes on by itself.</p> : null}
              {state.failed ? (
                <p className="np-status" role="status">
                  {sheetFailLine(state.failed)}
                  {' '}<button type="button" className="ui-link np-sheet-link" onClick={() => AudioPlayer.toggle()}>Try again</button>
                </p>
              ) : null}
              <PlayerWords track={current} time={state.time} title={heading || ''} onOpen={canRead ? openReading : null} />
        </div>

        <div className="np-dock">
          <Scrubber state={state} marks={marks} />
            <div className="audio-manager-transport np-transport" aria-label="Playback controls">
              <button type="button" className="audio-manager-round" onClick={() => AudioPlayer.prev()} aria-label={single ? 'Start again' : 'Previous recording'}><PrevItemIcon /></button>
              <button type="button" className="audio-manager-round np-skip" onClick={() => AudioPlayer.skip(-skipSec)} aria-label={'Back ' + skipSec + ' seconds'}><SkipIcon dir={-1} sec={skipSec} /></button>
              {play}
              <button type="button" className="audio-manager-round np-skip" onClick={() => AudioPlayer.skip(skipSec)} aria-label={'Forward ' + skipSec + ' seconds'}><SkipIcon dir={1} sec={skipSec} /></button>
              {/* live until the queue is known: the placeholder's length says nothing */}
              <button type="button" className="audio-manager-round" onClick={() => AudioPlayer.next()} disabled={known && upcoming < 1} aria-label="Next recording"><NextItemIcon /></button>
            </div>
          <div className="np-tools">
              <Tool label={'Speed, ' + rateWord} word="Speed" value={rateWord} on={Math.abs(state.rate - 1) > 0.005} onClick={() => setSheet('speed')}>
                <UiIcon name="clock" />
              </Tool>
            <Tool label={sleepOn ? 'Sleep timer: ' + sleepWord : 'Sleep timer, off'} word="Sleep" value={sleepOn ? sleepWord : 'Off'} on={sleepOn} onClick={() => setSheet('sleep')}><MoonIcon /></Tool>
              <Tool label={voices ? 'Voice, ' + voices.activeLabel :'Voice: ' + (reader || 'this recording has one')} word="Voice"
                value={voiceTileWord(voices ? voices.activeLabel : reader)} disabled={!voices} className="np-tool-voice" onClick={() => setSheet('voice')}><UiIcon name="mic" /></Tool>
            <Tool label={'Up next' + (upLeft ? ', ' + upLeft : '')} word="Up next" value={upWord} onClick={() => setSheet('upnext')}><ListIcon /></Tool>
          </div>
        </div>
        </>)}

        {sheet === 'speed' ? <SpeedSheet rate={state.rate} onClose={closeSheet} /> : null}
        {sheet === 'sleep' ? <SleepSheet state={state} noun={sleepNoun(current, !!songId)} onClose={closeSheet} /> : null}
        {sheet === 'voice' && voices ? <VoiceSheet voices={voices} needsConfirm={needsVoiceConfirm} single={single} onClose={closeSheet} /> : null}
        {sheet === 'upnext' ? <UpNextSheet state={state} onClose={closeSheet} /> : null}
      </section>
    </>,
    document.body
  );
}
