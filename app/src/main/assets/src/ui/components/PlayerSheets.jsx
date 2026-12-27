/* ═══════════════════════════════════════════════════════════════════════
   PlayerSheets — the full player's small sheets (player brief 3b/3c, pl-l2;
   pictures 10-13 in $SWARM/calls/player-mockups/). Cluster D, beside
   AudioManagerSheet, which opens one at a time from its bottom row:

     SpeedSheet    the presets and the 1 % stepper (AudioSpeedControl)
     SleepSheet    15/30/45/60 min, end of this recording, end of the queue,
                   Custom, Off; the head counts down
     VoiceSheet    the readers (or Bible editions) of this recording in the one
                   voice sheet (VoicePicker); a tap switches, keeping Up next
     UpNextSheet   the whole queue: the playing row pinned with its own
                   Play/Pause and Next, played rows folded under "Earlier (N)",
                   the upcoming rows to drag or swipe away (with Undo), Clear
                   upcoming (with Undo), lengths and the time left

   Each is a bottom sheet over the player in the app's select-sheet grammar:
   the modal registry (Escape, Android Back), a focus trap, the handle. Like
   the player, a sheet is only a controller over the one AudioPlayer.
   ═══════════════════════════════════════════════════════════════════════ */

import { AudioPlayer } from '../../utils/audio-player.js';
import { secondsOf, lengthsReady, lengthsStore } from '../../utils/audio-lengths.js';
import { displayPartLabel, queuePlace, songIdOfKey, upNextWord } from '../../utils/audio-track.js';
import { AudioSpeedControl, AudioSpeedReadout } from './AudioSpeedControl.jsx';
import { ActionSheet } from './SelectField.jsx';
import { VoicePickSheet, voiceKind, voiceRank } from './VoicePicker.jsx';
import { SheetHandle } from './SheetHandle.jsx';
import { TrackOnPhone } from './OfflineAudioControls.jsx';
import { PlayIcon, PauseIcon, chapterTitleOf, readingPace } from './AudioShelf.jsx';

export { chapterTitleOf };
import { formatClock } from './AudioSeekSlider.jsx';
import { NextIcon, songwriterOf } from './SongParts.jsx';
import { songById } from '../../utils/song-catalog.js';
import { versionWord } from '../../utils/song-people.js';
import { UiIcon } from './UiIcon.jsx';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceWord } from '../../utils/device-word.js';
import { offerMs, TOAST_SAY_MS } from '../../utils/toast.js';
import { studyTitleParts } from '../../utils/study-titles.js';
import { COL_BY_KEY, _boundaryShort } from '../../data/scripture-resolution.js';

/** @param {string | null | undefined} value @returns {string} */
function trackLabel(value) { return value || 'Untitled recording'; }

/** "14:52" for a countdown. @param {number} seconds */
function countdown(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/**
 * One sheet over the player.
 * @param {{ id: string, title: string, sub?: string, aside?: any, onClose: () => void, className?: string, children: any }} props
 */
export function PlayerSheet({ id, title, sub, aside, onClose, className = '', children }) {
  useModalRegistry({ id, dismiss: onClose, active: true });
  const trapRef = useFocusTrap(true);
  if (typeof document === 'undefined') return null;
  return ReactDOM.createPortal(
    <>
      <div className="np-sheet-backdrop" aria-hidden="true" onClick={onClose} />
      <section
        className={'np-sheet ' + className}
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id + '-title'}
        onClick={(event) => event.stopPropagation()}
      >
        <SheetHandle onClose={onClose} />
        <div className="np-sheet-head">
          <div className="np-sheet-titles">
            <h2 className="np-sheet-title" id={id + '-title'}>{title}</h2>
            {sub ? <p className="np-sheet-sub">{sub}</p> : null}
          </div>
          {aside}
        </div>
        {children}
      </section>
    </>,
    document.body
  );
}

/** `rate` is the reading speed, also while a song plays (it stays at 1×), so a tap shows (fix list 14). @param {{ rate: number, onClose: () => void }} props */
export function SpeedSheet({ rate, onClose }) {
  return (
    <PlayerSheet id="np-speed" title="Speed" aside={<AudioSpeedReadout rate={rate} />} onClose={onClose} className="np-speed-sheet">
      <AudioSpeedControl rate={rate} />
      <p className="np-sheet-note">Songs always play at 1×.</p>
    </PlayerSheet>
  );
}

/** The end time of the countdown Your own's Start armed (fix list 15); a chip's countdown has another. */
let _ownSleepEndsAt = 0;

/** Custom sleep: the stepper's bounds and step, in minutes (setSleepTimer takes 1-120). */
const CUSTOM_MIN = 5;
const CUSTOM_MAX = 120;
const CUSTOM_STEP = 5;

/**
 * @param {{ state: any, noun: string, onClose: () => void }} props noun names what "End of this …" ends: letter,
 *   chapter, recording or song
 */
export function SleepSheet({ state, noun, onClose }) {
  // Paused, no playback tick re-renders the sheet: one coarse tick keeps the countdown honest.
  const [, tick] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    if (!state.sleepEndsAt) return undefined;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [state.sleepEndsAt]);
  const left = AudioPlayer.getSleepRemainingSeconds();
  const preset = [15, 30, 45, 60];
  // A countdown armed at a length no chip names is the listener's own one, and so is one Your own's Start armed at a
  // length a chip also names (fix list 15: Start at 15 lit the 15 min chip). Kept by its end time, so it outlives the sheet.
  const customArmed = !!state.sleepEndsAt && (preset.indexOf(state.sleepMinutes) < 0 || state.sleepEndsAt === _ownSleepEndsAt);
  const [custom, setCustom] = React.useState(customArmed ? state.sleepMinutes : 20);
  const off = !state.sleepEndsAt && !state.sleepAtTrackEnd && !state.sleepAtQueueEnd;
  const status = state.sleepAtTrackEnd ? 'Stops after this ' + noun
    : state.sleepAtQueueEnd ? 'Stops when Up next ends'
      : left > 0 ? 'Stops in ' + countdown(left) : '';
  // listen item 3: while off the head line stays empty (the lit wide Off button already says it); a screen reader
  // is still told Off.
  // lw-check-7: the countdown above ticks every second, and as a live region TalkBack spoke each tick over the
  // recording. The eye keeps the ticking line (aria-hidden); a screen reader is told in whole minutes, and only
  // when the timer itself changes (armed, changed, cleared), so the words hold while it runs.
  const timerKey = [state.sleepEndsAt, state.sleepAtTrackEnd, state.sleepAtQueueEnd, off].join('|');
  const said = React.useRef(/** @type {{ key: string, text: string } | null} */ (null));
  if (!said.current || said.current.key !== timerKey) {
    const mins = Math.ceil(left / 60);
    const opening = !said.current && off;   // the lit Off button says it: nothing is spoken as the sheet opens
    said.current = { key: timerKey, text: opening ? '' : left > 0 && !state.sleepAtTrackEnd && !state.sleepAtQueueEnd ? 'Stops in ' + mins + (mins === 1 ? ' minute' : ' minutes') : off ? 'Off' : status };
  }
  // The custom length is told only when a step changes it (a live region already holding "20 min" was spoken as
  // the sheet opened).
  const [customSaid, setCustomSaid] = React.useState('');
  /** @param {number} m */
  const stepCustom = (m) => { setCustom(m); setCustomSaid(m + ' min'); };
  /** @param {string} key a stable key (the presets render from a list) @param {string} label @param {boolean} on @param {() => void} act */
  const chip = (key, label, on, act) => (
    <button key={key} type="button" className={on ? 'is-active ' : ''} role="switch" aria-checked={on} onClick={act}>{label}</button>
  );
  // listen.html au-sleep: four lengths, the two ends, your own time as a row of its own (no Custom chip to open
  // first), Off as one wide button.
  return (
    <PlayerSheet
      id="np-sleep" title="Sleep timer" onClose={onClose} className="np-sleep-sheet"
      aside={<><span className="np-sheet-status" aria-hidden="true">{status}</span><span className="sr-only" aria-live="polite">{said.current.text}</span></>}
    >
      <div className="np-grid np-sleep-mins" role="group" aria-label="Sleep after">
        {preset.map((m) => chip('min-' + m, m + ' min', !customArmed && state.sleepMinutes === m, () => AudioPlayer.setSleepTimer(m)))}
      </div>
      <div className="np-grid np-sleep-ends" role="group" aria-label="Sleep at the end">
        {chip('track-end', 'End of this ' + noun, !!state.sleepAtTrackEnd, () => AudioPlayer.setSleepAtTrackEnd())}
        {/* intuit-fix #83: the player calls its list Up next everywhere else */}
        {chip('queue-end', 'End of Up next', !!state.sleepAtQueueEnd, () => AudioPlayer.setSleepAtQueueEnd())}
      </div>
      <div className={'np-custom' + (customArmed ? ' is-active' : '')} role="group" aria-label="Your own time">
        <span className="np-custom-label">Your own</span>
        <span className="ui-stepper">
          <button type="button" aria-label="5 minutes less" disabled={custom <= CUSTOM_MIN}
            onClick={() => stepCustom(Math.max(CUSTOM_MIN, custom - CUSTOM_STEP))}><UiIcon name="minus" size="sm" /></button>
          <span className="ui-stepper-value np-custom-value">{custom} min</span>
          <button type="button" aria-label="5 minutes more" disabled={custom >= CUSTOM_MAX}
            onClick={() => stepCustom(Math.min(CUSTOM_MAX, custom + CUSTOM_STEP))}><UiIcon name="plus" size="sm" /></button>
        </span>
        <span className="sr-only" aria-live="polite">{customSaid}</span>
        <button type="button" className="np-custom-go" role="switch" aria-checked={customArmed && state.sleepMinutes === custom}
          onClick={() => { AudioPlayer.setSleepTimer(custom); _ownSleepEndsAt = AudioPlayer.getState().sleepEndsAt || 0; }}>Start</button>
      </div>
      <div className="np-grid np-sleep-off">
        {chip('off', 'Off', off, () => AudioPlayer.clearSleepTimer())}
      </div>
    </PlayerSheet>
  );
}

/**
 * The player's door to the one voice sheet (listen item 1, VoicePicker): this recording's readers (or a Bible
 * chapter's editions) as the sheet's rows, the reader rows in the registry's order, and a tap switches, as at every
 * other door ("Use this voice" is gone). The one ask that stays: on a queue the listener made, a switch that cannot be
 * made in place rebuilds the queue and drops their changes to it, so that one asks first (Cancel goes back to the
 * voices). A switch goes on from the same words, and the note under the rows says so before the tap.
 * @param {{ voices: { kind: 'reader'|'edition', ready?: () => void, chips: Array<{ id: string, label: string, note?: string, active: boolean, select: () => boolean | void, swap: () => boolean | 'refused' }> },
 *   needsConfirm: boolean, single: boolean, onClose: () => void }} props single: nothing comes after it
 */
export function VoiceSheet({ voices, needsConfirm, single, onClose }) {
  const edition = voices.kind === 'edition';
  const active = voices.chips.find((c) => c.active);
  const [asking, setAsking] = React.useState('');
  // The timings a switch goes on by are fetched while the listener chooses, so the tap finds them here.
  React.useEffect(() => { if (voices.ready) voices.ready(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // A tap that opens the ask must not let the sheet's own close (SelectSheet closes after every pick) close the player's.
  const held = React.useRef(false);
  const chips = edition ? voices.chips : voices.chips.slice().sort((a, b) => voiceRank(a.id) - voiceRank(b.id));
  const options = chips.map((c) => ({
    id: c.id, label: c.label,
    // A reading shorter than its letter says so before it is picked (r11): "Part of the letter".
    desc: [c.active ? 'Playing now' : edition ? 'Another recording' : voiceKind(c.id), c.note].filter(Boolean).join(' · ') || undefined,
  }));
  /** @param {string} id */
  const pick = (id) => {
    const chip = voices.chips.find((c) => c.id === id);
    // The voice already playing switches nothing: a rebuild would start the letter again from its top (sweep v003).
    if (!chip || chip.active) return;
    // The switch is made in place, from the same words. When it cannot be, a plain queue rebuilds to itself, and one
    // the listener made asks first: the rebuild would drop their edits.
    if (chip.swap()) return;
    if (!needsConfirm) { chip.select(); return; }
    held.current = true;
    setAsking(chip.id);
  };
  const close = () => {
    if (held.current) { held.current = false; return; }
    onClose();
  };
  // Read afresh each render: a voice that started some other way while the ask is up has nothing left to ask (sweep v003).
  const askChip = asking ? voices.chips.find((c) => c.id === asking && !c.active) : null;
  if (askChip) {
    return (
      <ActionSheet open portal className="audio-manager-voice-confirm" title={'Change to ' + askChip.label + '?'}
        sub={single ? 'Up next is filled again in the new voice.' : 'Up next is filled again in the new voice. What you moved or took out is lost.'}
        onClose={() => setAsking('')}
        confirm={{ label: 'Yes, change', onConfirm: () => { askChip.select(); onClose(); return false; } }} />
    );
  }
  return (
    <VoicePickSheet open portal id="np-voice" className="np-voice-sheet" title="Voice"
      value={active ? active.id : ''} options={options} onChange={pick} onClose={close}
      note={single ? '' : edition ? 'The chapters after it use this voice too.' : 'Up next uses this voice too, where it has a recording.'} />
  );
}

/* ── Up next (brief 3c, picture 10) ──────────────────────────────────────
   The queue as a picker (owner directive 2026-08-09): the WHOLE queue, so a
   played chapter can be picked again. A whole Bible edition queues 1,189
   chapters, and 1,189 rows of DOM is a real cost for a sheet that opens on a
   phone, so a long queue renders a WINDOW of upcoming rows with "Show more"
   expanders; the played rows fold under "Earlier (N)".
   Editing (pl-l2 L3): a row's grip drags it up or down (arrow keys on the grip
   move it one place, Delete removes it); a sideways swipe removes it, a red
   strip under it saying so; every removal and Clear upcoming says what went
   with an Undo for 5 s. Every upcoming row has a visible × that removes it
   the same way (listen.html au-upnext); screen readers keep a Move earlier /
   Move later button per row. Rows carry their length ("Volume One · 6:12"), a
   Bible chapter its title, the head the time left in the queue. */

/** Above this many rows the window applies; below it the queue renders whole. */
const QUEUE_WINDOW_MIN = 80;
/** Rows past the current one, and the step each expander adds. */
const QUEUE_PAGE = 40;
/** How far a row slides sideways before letting go removes it. */
const SWIPE_REMOVE_PX = 96;
/** How long a removal's Undo stays. */
const UNDO_MS = 5000;

/** "3 h 10 min", "42 min", "under a minute". @param {number} seconds */
export function queueTime(seconds) {
  const m = Math.round(seconds / 60);
  if (m < 1) return 'under a minute';
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
}

/** A recording's length in seconds: a song's from its catalog, a reading's from the table of lengths. @param {any} track @returns {number | null} */
function trackSeconds(track) {
  const id = songIdOfKey(track.key);
  return (id && Number((songById(id) || {}).d)) || secondsOf(track.url);
}

/**
 * A row's two lines: a song "I AM" over its songwriter and length, as every song row reads (its sounds and its volume
 * filled the row, with no length); "Christmas, part 2" over "Volume One · 7:08"; a chapter "Genesis 3" over "The Fall · 4:40".
 * @param {any} track @param {boolean} [twin] a song beside one of the same name: how it sounds tells them apart
 * @returns {{ title: string, sub: string }}
 */
export function queueRowWords(track, twin = false) {
  const secs = trackSeconds(track), id = songIdOfKey(track.key), song = twin && id ? songById(id) : null;
  if (id) return { title: trackLabel(track.title), sub: [songwriterOf(track), song && versionWord(song), secs ? formatClock(secs) : ''].filter(Boolean).join(' · ') };
  const part = typeof track.partLabel === 'string' ? track.partLabel : '';
  const n = part.match(/^Part (\d+)$/);
  const title = trackLabel(track.title) + (n && Number(n[1]) > 1 ? ', part ' + n[1] : '');
  const label = n ? '' : displayPartLabel(track.title, track.partLabel);
  const sub = [label, chapterTitleOf(track) || track.sub, secs ? formatClock(secs) : ''].filter(Boolean).join('\u00a0· ');   // no line starts with the dot
  return { title, sub };
}

/**
 * How many rows a grip drag of dy px passes (negative: upward). A title takes one to three lines (look-6), so the rows
 * differ in height: a row is passed once the drag is past its middle, counted by each passed row's own height (the
 * old count divided by the dragged row's height, which is wrong next to a taller or shorter row).
 * @param {number} dy
 * @param {number[]} above  the heights of the rows above, nearest first
 * @param {number[]} below  the heights of the rows below, nearest first
 * @returns {number}
 */
export function rowsPassed(dy, above, below) {
  const rows = dy > 0 ? below : above;
  const far = Math.abs(dy);
  let n = 0;
  let passed = 0;
  for (const h of rows) {
    if (far <= passed + h / 2) break;
    n++;
    passed += h;
  }
  return dy < 0 ? -n : n;
}

/** The heights of a row's sibling rows in one direction, nearest first. @param {Element | null} li @param {-1|1} dir */
function rowHeights(li, dir) {
  const out = [];
  for (let s = li && (dir > 0 ? li.nextElementSibling : li.previousElementSibling); s; s = dir > 0 ? s.nextElementSibling : s.previousElementSibling) {
    if (s.tagName === 'LI') out.push(s.getBoundingClientRect().height || 64);   // 64: a row before layout (and in jsdom)
  }
  return out;
}

/**
 * One upcoming (or played) row; `fixed` in a queue the player has not rebuilt yet, which can be played from, not edited.
 * @param {{ track: any, index: number, qi: number, count: number, played: boolean, fixed: boolean, twin: boolean, nowSub?: string, onRemove: (index: number) => void,
 *   onMove: (index: number, to: number, by: string) => void }} props
 */
function QueueRow({ track, index, qi, count, played, fixed, twin, nowSub, onRemove, onMove }) {
  // On a phone the grip is a finger's: a double tap on it did nothing, and the two Move buttons do its work.
  const keys = deviceWord() === 'computer';
  // The collection the playing one is from is said once, on it; a row repeats only what differs (au-upnext: "3:19").
  const words = queueRowWords(nowSub && track.sub === nowSub && !chapterTitleOf(track) ? { ...track, sub: '' } : track, twin);
  const ref = React.useRef(/** @type {HTMLLIElement | null} */ (null));
  const drag = React.useRef(/** @type {null | { x: number, y: number, mode: 'grip' | 'swipe', id: number }} */ (null));
  const [shift, setShift] = React.useState({ x: 0, y: 0 });
  const canMoveUp = index > qi + 1;
  const canMoveDown = index < count - 1;
  const start = (/** @type {'grip'|'swipe'} */ mode) => (/** @type {any} */ e) => {
    if (played || fixed) return;
    if (mode === 'grip') e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_e) { /* a synthetic pointer */ }
    drag.current = { x: e.clientX, y: e.clientY, mode, id: e.pointerId };
  };
  const move = (/** @type {any} */ e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (d.mode === 'grip') setShift({ x: 0, y: e.clientY - d.y });
    else if (Math.abs(e.clientX - d.x) > Math.abs(e.clientY - d.y) && Math.abs(e.clientX - d.x) > 8) setShift({ x: e.clientX - d.x, y: 0 });
  };
  const end = (/** @type {any} */ e) => {
    const d = drag.current;
    drag.current = null;
    setShift({ x: 0, y: 0 });
    if (!d || e.pointerId !== d.id) return;
    if (d.mode === 'grip') {
      const to = Math.max(qi + 1, Math.min(count - 1, index + rowsPassed(e.clientY - d.y, rowHeights(ref.current, -1), rowHeights(ref.current, 1))));
      if (to !== index) onMove(index, to, '.np-grip');
    } else if (Math.abs(e.clientX - d.x) >= SWIPE_REMOVE_PX) {
      onRemove(index);
    }
  };
  const cancel = () => { drag.current = null; setShift({ x: 0, y: 0 }); };
  const moving = shift.x || shift.y;
  return (
    <li ref={ref} className={(played ? 'is-played' : '') + (moving ? ' is-moving' : '') + (shift.y ? ' is-dragging' : '')}>
      {shift.x ? <span className={'np-row-remove' + (shift.x > 0 ? ' is-right' : '')} aria-hidden="true">Remove</span> : null}
      <div className="np-row" style={moving ? { transform: 'translate(' + shift.x + 'px,' + shift.y + 'px)' } : undefined}
        onPointerDown={played || fixed ? undefined : start('swipe')} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel}>
        {/* listen.html au-upnext: grip | title over meta | ×; the row number went (the order is the list's own). */}
        {played || fixed ? <span className="np-grip is-spacer" aria-hidden="true" /> : (
          <button type="button" className="np-grip" aria-label={'Reorder ' + words.title} aria-keyshortcuts="ArrowUp ArrowDown Delete" aria-hidden={keys ? undefined : true} tabIndex={keys ? undefined : -1}
            onPointerDown={start('grip')} onPointerMove={move} onPointerUp={end} onPointerCancel={cancel}
            onKeyDown={(e) => {
              if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(index); return; }
              const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
              if (by && index + by > qi && index + by < count) { e.preventDefault(); onMove(index, index + by, '.np-grip'); }
            }}>
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M5 9h14M5 15h14" /></svg>
          </button>
        )}
        <button
          type="button"
          className="audio-manager-queue-main"
          onClick={() => { if (fixed) AudioPlayer.playRestoredAt(index, track); else if (!moving) AudioPlayer.playAt(index); }}
          aria-label={(played ? 'Play again: ' : 'Play now: ') + words.title}
        >
          <span>
            <strong>{words.title}</strong>
            <small>{words.sub}<TrackOnPhone url={track.url} /></small>
          </span>
        </button>
        {played || fixed ? null : (
          <>
            {/* What a finger does by drag, as buttons a screen reader can reach; with keys the grip does it. */}
            <span className="np-row-sr">
              <button type="button" className="sr-only" tabIndex={keys ? -1 : 0} disabled={!canMoveUp} onClick={() => onMove(index, index - 1, '.sr-only')} aria-label={'Move ' + words.title + ' earlier'} />
              <button type="button" className="sr-only" tabIndex={keys ? -1 : 0} disabled={!canMoveDown} onClick={() => onMove(index, index + 1, '.sr-only + .sr-only')} aria-label={'Move ' + words.title + ' later'} />
            </span>
            {/* listen.html au-upnext: × takes one out, the same removal (and Undo) as the swipe. Its press starts no swipe. */}
            <button type="button" className="ui-row-menu np-row-x" aria-label={'Remove ' + words.title + ' from Up next'} title="Remove"
              onPointerDown={(e) => e.stopPropagation()} onClick={() => onRemove(index)}>
              <UiIcon name="x" />
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/**
 * Where a recording stands, "6 of 67": in its own collection as that numbers it, else (a compilation, a corpus not
 * here yet) in the queue. '' for a song, for one alone and for a preface, which has no number.
 * @param {any} track @param {any[]} queue @param {number} qi @returns {string}
 */
export function placeWord(track, queue, qi) {
  if (songIdOfKey(track.key)) return '';
  const p = AudioPlayer.placeOf(track) || queuePlace(queue, qi);
  return p.at > 0 && p.of > 1 ? p.at + ' of ' + p.of : '';
}

/**
 * What comes after the playing recording, for the Up next tile and its sheet: "12 left". On the last of a volume, a book
 * or a study it is where the player goes on by itself, "then The Lord's Rebuke": "31 left" stood there beside "66 of 66"
 * (12-25). A list the listener made keeps its count. `short`: the tile's three narrow lines hold "The Lamb of God" and
 * "Holy Days" whole.
 * @param {any} state @param {any[]} queue @param {number} qi @param {boolean} [short] @returns {string}
 */
export function upNextLeft(state, queue, qi, short) {
  const next = queue[qi + 1];
  // One Bible edition has one name for all its books, so there a book is told by its key.
  const unit = (/** @type {any} */ t) => (isBible(t) ? t.key : t.sub);
  if (!next || !next.key || songIdOfKey(next.key) || state.sourceMode === 'custom' || unit(queue[qi]) === unit(next)) return upNextWord(queue, qi);
  const books = /** @type {any} */ (globalThis).BIBLE_AUDIO_BOOKS || [];
  const book = isBible(next) && books.find((/** @type {any} */ b) => next.key.endsWith(':' + b[0]));
  const name = book ? book[1] : studyTitleParts(next.sub || '').head || trackLabel(next.title), at = (/** @type {any} */ t) => COL_BY_KEY.get(String(t.key).split(':')[0]);
  return 'then ' + (!short ? name : at(next) ? _boundaryShort(at(queue[qi]), at(next)) : name.split(', ').pop());
}
/** @param {any} t */
const isBible = (t) => String((t && t.key) || '').startsWith('bible-');

/**
 * The queue and the place in it. After a restart the player holds one recording until the first Play rebuilds the
 * rest, so until then the queue is read for the eye alone (AudioPlayer.peekRestored): `known` says it is here.
 * @param {any} state
 * @param {boolean} open whether anything shows it: a bar nobody opened loads no corpus
 * @returns {{ queue: any[], qi: number, known: boolean }}
 */
export function useWholeQueue(state, open) {
  const restoring = !!state.restoring;
  const [seen, setSeen] = React.useState(/** @type {{ queue: any[], qi: number } | null} */ (null));
  React.useEffect(() => {
    if (!restoring || !open) { setSeen(null); return undefined; }
    let on = true;
    AudioPlayer.peekRestored().then((whole) => { if (on && whole) setSeen(whole); });
    return () => { on = false; };
  }, [restoring, open]);
  if (restoring && seen) return { ...seen, known: true };
  return { queue: Array.isArray(state.queue) ? state.queue : [], qi: state.qi, known: !restoring };
}

/** @param {{ state: any, onClose: () => void }} props */
export function UpNextSheet({ state, onClose }) {
  const { queue, qi, known } = useWholeQueue(state, true);
  const current = queue[qi] || null;
  const [earlier, setEarlier] = React.useState(false);
  const [laterPages, setLaterPages] = React.useState(0);
  const [earlierPages, setEarlierPages] = React.useState(0);
  // What an expander did, announced politely. Rendered EMPTY and always present: a live region created together
  // with its content announces nothing.
  const [note, setNote] = React.useState('');
  /** The last removal or Clear, with its way back, for UNDO_MS. */
  const [undo, setUndo] = React.useState(/** @type {{ text: string, ms: number, act: () => void } | null} */ (null));
  React.useEffect(() => {
    if (!undo) return undefined;
    const timer = setTimeout(() => setUndo(null), undo.ms);
    return () => clearTimeout(timer);
  }, [undo]);
  // A row is keyed by its place, so a row that moves or goes takes the pressed button with it, and the focus fell to
  // nothing: one arrow key, one move, and the list was lost. `stand` says where it goes on, once the rows are drawn.
  const list = React.useRef(/** @type {HTMLOListElement | null} */ (null));
  const stand = React.useRef(/** @type {{ at: number, on: string } | null} */ (null));
  React.useLayoutEffect(() => {
    const s = stand.current;
    if (!s || !list.current) return;
    stand.current = null;
    const rows = list.current.children;
    const row = rows[Math.min(s.at, rows.length - 1)];
    const el = row ? row.querySelector(s.on + ':enabled') || row.querySelector('.sr-only:enabled, .np-row-x')
      : /** @type {any} */ (list.current.parentNode).querySelector('.np-undo button');
    if (el) el.focus();
  });
  // Said a beat after the list has changed: Android drops the words that come in the same moment.
  const tell = (/** @type {string} */ words) => { setTimeout(() => setNote(words), TOAST_SAY_MS); };
  // The lengths are their own lazy table: asked for when the sheet opens, the rows re-render when it lands.
  useStoreVersion(lengthsStore);
  React.useEffect(() => { void lengthsReady(); }, []);
  if (!current) return null;
  const restoring = !!state.restoring;
  const upcoming = queue.length - (qi + 1);
  const place = placeWord(current, queue, qi);
  const playing = state.status === 'playing' || state.status === 'loading';
  // Time left in the queue, at the speed each plays: the playing one's rest and every upcoming row's length, when all
  // of them are known.
  const pace = readingPace();
  let left = Math.max(0, (Number(state.duration) || trackSeconds(current) || 0) - (Number(state.time) || 0)) / (state.rate || 1);
  for (let i = qi + 1; i < queue.length && left >= 0; i++) { const s = trackSeconds(queue[i]); left = s ? left + s / (songIdOfKey(queue[i].key) ? 1 : pace) : -1; }
  const sub = !known ? '' : [upcoming > 0 ? upNextLeft(state, queue, qi).replace(/^t/, 'T') : 'Nothing after this one', upcoming > 0 && left > 0 ? queueTime(left) : ''].filter(Boolean).join(' · ');
  const curLeft = Math.max(0, (Number(state.duration) || 0) - (Number(state.time) || 0)) / (state.rate || 1);
  const windowed = queue.length > QUEUE_WINDOW_MIN;
  const to = windowed ? Math.min(queue.length, qi + 1 + QUEUE_PAGE + laterPages * QUEUE_PAGE) : queue.length;
  const playedFrom = windowed ? Math.max(0, qi - QUEUE_PAGE - earlierPages * QUEUE_PAGE) : 0;
  const offer = (/** @type {string} */ text, /** @type {() => void} */ act) => {
    setUndo({ text, act, ms: offerMs(UNDO_MS) });
    tell(text + '. Undo is at the end.');
  };
  const remove = (/** @type {number} */ index) => {
    const track = queue[index];
    if (!track || !AudioPlayer.removeUpcoming(index)) return;
    stand.current = { at: index - qi - 1, on: '.np-row-x' };
    offer('Removed ' + queueRowWords(track).title, () => { AudioPlayer.insertUpcoming(index, track); stand.current = { at: index - qi - 1, on: '.np-row-x' }; });
  };
  const move = (/** @type {number} */ index, /** @type {number} */ to, /** @type {string} */ by) => {
    const track = queue[index];
    if (!track || !AudioPlayer.moveUpcoming(index, to)) return;
    stand.current = { at: to - qi - 1, on: by };
    tell(queueRowWords(track).title + ': ' + (to - qi) + ' of ' + upcoming);
  };
  const clear = () => {
    const token = AudioPlayer.clearUpcomingWithUndo();
    if (!token) return;
    stand.current = { at: 0, on: '.np-row-x' };
    offer('Cleared ' + token.after.length + ' from Up next', () => { AudioPlayer.undoClearUpcoming(token); stand.current = { at: 0, on: '.audio-manager-queue-main' }; });
  };
  /** @param {any} track @param {number} index */
  const row = (track, index) => (
    <QueueRow key={track.url + ':' + index} track={track} index={index} qi={qi} count={queue.length} played={index < qi} fixed={restoring} nowSub={current.sub} onRemove={remove} onMove={move}
      twin={[index - 1, index + 1].some((i) => queue[i] && queue[i].title === track.title)} />
  );
  return (
    <PlayerSheet
      id="np-upnext" title="Up next" sub={sub} onClose={onClose} className="np-upnext-sheet audio-manager-queue"
    >
      <div className="np-upnext-now" aria-current="true">
        <span className="np-upnext-now-copy">
          <strong>{queueRowWords(current).title}</strong>
          <small>{[known ? place : '', songIdOfKey(current.key) ? songwriterOf(current) : current.sub, curLeft > 0 ? formatClock(curLeft) + ' left' : ''].filter(Boolean).join(' · ')}<TrackOnPhone url={current.url} /></small>
        </span>
        <button type="button" className="audio-manager-round np-upnext-play" onClick={() => AudioPlayer.toggle()} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button type="button" className="audio-manager-round" onClick={() => AudioPlayer.next()} disabled={!restoring && upcoming < 1} aria-label="Next recording">
          <NextIcon />
        </button>
      </div>
      <p className="sr-only" aria-live="polite">{note}</p>
      {qi > 0 ? (
        <button type="button" className="np-upnext-earlier" aria-expanded={earlier} onClick={() => setEarlier(!earlier)}>
          Earlier ({qi})<UiIcon name={earlier ? 'down' : 'chev'} size="sm" className="ui-inline-chev" />
        </button>
      ) : null}
      {earlier && qi > 0 ? (
        <>
          {playedFrom > 0 ? (
            <button type="button" className="audio-manager-queue-page" onClick={() => {
              setEarlierPages((n) => n + 1);
              setNote('Showing ' + (qi - Math.max(0, playedFrom - QUEUE_PAGE)) + ' earlier recordings.');
            }}>{'Show ' + Math.min(QUEUE_PAGE, playedFrom) + ' earlier'}</button>
          ) : null}
          <ol className="np-upnext-played">{queue.slice(playedFrom, qi).map((t, i) => row(t, playedFrom + i))}</ol>
        </>
      ) : null}
      <ol className="np-upnext-list" ref={list}>{queue.slice(qi + 1, to).map((t, i) => row(t, qi + 1 + i))}</ol>
      {to < queue.length ? (
        <button type="button" className="audio-manager-queue-page" onClick={() => {
          setLaterPages((n) => n + 1);
          setNote('Showing ' + (Math.min(queue.length, to + QUEUE_PAGE) - qi - 1) + ' of ' + upcoming + ' upcoming recordings.');
        }}>{'Show ' + Math.min(QUEUE_PAGE, queue.length - to) + ' later'}</button>
      ) : null}
      {/* At the foot, under what it clears, a thumb's width from nothing (walk #53: it sat beside the sheet's ×). */}
      {upcoming > 0 && !restoring ? (
        <div className="np-upnext-foot"><button type="button" className="ui-link np-sheet-link" onClick={clear}>Clear Up next</button></div>
      ) : null}
      {upcoming > 0 ? null : <p className="audio-manager-empty">{known ? 'To add more, tap Add to Up next in a recording’s menu.' : 'What comes after shows here once you tap Play.'}</p>}
      {undo ? (
        <div className="np-undo">
          <span>{undo.text}</span>
          <button type="button" className="ui-link np-sheet-link" onClick={() => { undo.act(); setUndo(null); }}>Undo</button>
        </div>
      ) : null}
    </PlayerSheet>
  );
}
