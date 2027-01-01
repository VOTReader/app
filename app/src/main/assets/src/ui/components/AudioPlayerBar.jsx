/* THE mini player: one bar at the bottom, mounted once (AppShellOverlays), with no props: it reads the AudioPlayer
   store itself, so a tick renders this bar and nothing else. Idle, it draws nothing. On the screen, the body has
   `audio-bar-open` and
   :root its measured
   height (--audio-bar-h), by which the page and everything docked above it make room (AUDIO PLAYER in app.css). No seek
   here: that is in the player it opens. */

import { AudioPlayer } from '../../utils/audio-player.js';
import { displayPartLabel, queuePlace, queuePlaceOnPhone, songIdOfKey } from '../../utils/audio-track.js';
import { songById } from '../../utils/song-catalog.js';
import { songCredit } from '../../utils/song-credit.js';
import { showUndoToast } from '../../utils/toast.js';
import { SongCover, NextIcon } from './SongParts.jsx';
import { useSongsOnline } from './SongKeepParts.jsx';
import { SongKeep } from '../../utils/song-keep.js';
import { OfflineAudio } from '../../utils/offline-audio.js';
import { PlayIcon, PauseIcon, SpinnerIcon } from './AudioShelf.jsx';
import { AudioManagerSheet } from './AudioManagerSheet.jsx';
import { placeWord } from './PlayerSheets.jsx';
import { useStillLoading } from './AudioPlayButton.jsx';
import { formatClock as fmt } from '../../utils/format-clock.js';
import { onFullPlayerRequest, playerFailLine } from './player-open.js';
import { useStoreVersion } from '../../hooks/use-store-version.js';
import { deviceCopy } from '../../utils/device-word.js';
import { IconFrame } from './UiIcon.jsx';

/**
 * Offline, a unit plays when some reading of it is on the phone (playableNow); one without a key when its own file is.
 * @param {any[]} unit @returns {boolean}
 */
function unitOnPhone(unit) {
  const t = unit[0];
  const key = t && typeof t.key === 'string' ? t.key : '';
  const cut = key.indexOf(':');
  if (cut < 1) return unit.every((x) => OfflineAudio.isSaved(x.url));
  return AudioPlayer.playableNow(key.slice(0, cut), key.slice(cut + 1), AudioPlayer.bibleChapterOfTrack(t) || undefined);
}

export const STOPPED_TOAST_ID = 'vot-toast-audio-stopped';
/** How long Close's "Stopped · Undo" stays up (brief 3a). */
const UNDO_MS = 5000;

/**
 * In the Garden and the Scripture Web nothing plays (the owner's choice): entering pauses the player, the one beside
 * the page closes, the bar hides, and on leaving it is back, paused at the same place.
 */
export function useNoAudioHere() {
  React.useEffect(() => { AudioPlayer.pauseIfPlaying(); modalRegistry.dismiss('audio-manager-sheet'); }, []);
}

/** Stops now, with an Undo for 5 s that brings the session back. */
function closeWithUndo() {
  const token = AudioPlayer.stopWithUndo();
  if (!token) return;
  undoToast(STOPPED_TOAST_ID, 'Stopped', 'Undo', () => AudioPlayer.undoStop(token));
}

export const SKIPPED_TOAST_ID = 'vot-toast-audio-skipped';

/**
 * A toast whose one button puts things back. There is one place for toasts, so any other steps aside.
 * @param {string} id @param {string} text @param {string} label @param {() => void} onUndo
 */
function undoToast(id, text, label, onUndo) {
  showUndoToast(id, text, onUndo, { label, durationMs: UNDO_MS });
}

/**
 * A swipe left or right: the next or previous, with a 5 s "Back to Christmas 3:25". After the last one it does nothing:
 * ending the session is Close.
 * @param {1 | -1} dir @returns {boolean} whether it moved
 */
export function skipWithUndo(dir) {
  const st = AudioPlayer.getState();
  const queue = st.queue || [];
  const from = queue[st.qi];
  if (!from || st.restoring || st.status === 'idle') return false;
  const qi = st.qi;
  const at = Math.max(0, Number(st.time) || 0);
  if (dir > 0 && qi + 1 >= queue.length && !(songIdOfKey(from.key) && st.repeat === 'all')) return false;
  if (dir < 0 && qi === 0 && at < 1) return false;
  if (dir > 0) AudioPlayer.next(); else AudioPlayer.prev();
  const now = AudioPlayer.getState();
  const moved = now.qi !== qi || (now.queue || [])[qi] !== from;
  // Refused (offline, nothing on the phone that way): the player said why, and nothing moved.
  if (now.status === 'idle' || (dir > 0 && !moved)) return false;
  const name = (from.title || 'the last one');
  undoToast(SKIPPED_TOAST_ID, moved ? (dir > 0 ? 'Skipped' : 'Went back') : 'Started over', 'Back to ' + name + '\u00a0' + fmt(at), () => {
    const s = AudioPlayer.getState();
    const q = s.queue || [];
    const i = q[qi] === from ? qi : q.findIndex((t) => t && t.url === from.url && t.key === from.key);
    if (i < 0) return;
    if (i === s.qi) AudioPlayer.seek(at);
    else AudioPlayer.playAt(i, at > 0 ? at : undefined);
  });
  return true;
}

/** A light tick as a swipe lands: the APK's haptic, or 10 ms of buzz on the web. */
function tick() {
  try {
    if (typeof PlatformBridge !== 'undefined' && PlatformBridge.isAndroid) PlatformBridge.haptic(0);
    else if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(10);
  } catch (_e) { /* no haptics here */ }
}

/** past this a touch is a swipe; past SWIPE_PX, or a quick flick past FLICK_PX, it acts */
const SLOP_PX = 10;
const SWIPE_PX = 64;
const FLICK_PX = 24;
/** A click this soon after a swipe ends is the swipe's own, never a tap. */
const SWIPE_CLICK_MS = 400;

/** "12 min left", or "0:42 left" under a minute, at the speed it plays. */
function timeLeft(time, dur, rate) {
  const left = Math.max(0, dur - (Number(time) || 0)) / (rate || 1);
  return left < 60 ? fmt(left) + ' left' : Math.round(left / 60) + ' min left';
}

/** The rate as the speed sheet writes it: "1.5×", "0.85×". */
function rateLabel(rate) {
  return String(Math.round(rate * 100) / 100) + '×';
}

function BookMark() {
  return (
    <IconFrame w="1.5" strokeLinejoin="round">
      <path d="M3 5.8c3.2-1.1 6.2-.8 9 1.1 2.8-1.9 5.8-2.2 9-1.1v12.6c-3.2-1.1-6.2-.8-9 1.1-2.8-1.9-5.8-2.2-9-1.1z" />
      <path d="M12 6.9v12.6" />
    </IconFrame>
  );
}

/** @param {{ sec: number }} props */
function BackIcon({ sec }) {
  return (
    <IconFrame w="1.5" round>
      <path d="M11.5 4.1A8.4 8.4 0 1 1 4.3 9" />
      <path d="M13.9 1.7L11.4 4.1l2.5 2.4" />
      <text x="12.4" y="16" textAnchor="middle" fontSize="7.6" fill="currentColor" stroke="none">{sec}</text>
    </IconFrame>
  );
}

function MoonIcon() {
  return (
    <IconFrame w="1.8" strokeLinejoin="round">
      <path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z" />
    </IconFrame>
  );
}

function CloseGlyph() {
  return (
    <IconFrame w="1.8" cap>
      <path d="M6 6l12 12M18 6L6 18" />
    </IconFrame>
  );
}

/**
 * After the queue ran out: "Finished · Volume One", or "Today's listening is done" for a plan, with Replay and ✕, for
 * 10 s.
 * @param {{ fin: { queue: any[], label: string, portion: boolean, title: string }, barRef: any }} props
 */
function FinishedBar({ fin, barRef }) {
  const queue = fin.queue;
  const last = queue[queue.length - 1] || {};
  const songId = songIdOfKey(last.key);
  const n = queuePlace(queue, queue.length - 1).of;
  // One that crossed into other collections is named by none of them. Songs come from many as they are.
  const crossed = !songId && !!queue[0] && queue[0].sub !== last.sub;
  const name = fin.portion || crossed ? '' : fin.label || (n < 2 ? fin.title : '');
  const head = fin.portion ? 'Today’s listening is done' : 'Finished';
  const line = n >= 2 ? 'All ' + n + (songId ? ' songs' : ' recordings') + ' played' : name === fin.title ? '' : fin.title;
  return (
    <div ref={barRef} className={'audio-bar is-finished' + (songId ? ' is-song' : '')} role="region" aria-label="Audio player">
      <span className="audio-bar-line" aria-hidden="true"><span style={{ width: '100%' }} /></span>
      <div className="audio-bar-summary" role="status">
        <span className="audio-bar-mark" aria-hidden="true">
          {songId ? <SongCover song={songById(songId) || { id: songId }} className="audio-bar-cover" /> : <BookMark />}
        </span>
        <span className="audio-bar-summary-text">
          <span className="audio-bar-title">
            {head}
            {name ? <span className="audio-bar-part">{' · '}<em className="audio-bar-fin-name">{name}</em></span> : null}
          </span>
          {line ? <span className="audio-bar-sub"><span className="audio-bar-line2"><span className="audio-bar-seg">{line}</span></span></span> : null}
        </span>
      </div>
      <div className="audio-bar-controls">
        <button type="button" className="audio-bar-act audio-bar-replay" onClick={() => AudioPlayer.replayFinished()} aria-label={'Replay ' + (fin.portion ? 'today’s listening' : name || 'from the start')}>Replay</button>
        <button type="button" className="audio-bar-close" onClick={() => AudioPlayer.dismissFinished()} aria-label="Close player">
          <CloseGlyph />
        </button>
      </div>
    </div>
  );
}

export function AudioPlayerBar({ hidden = false } = {}) {
  useStoreVersion(AudioPlayer);
  // Listens for online and offline itself, as the player renders it only on its own events; and to the store of kept
  // songs.
  const online = useSongsOnline();
  useStoreVersion(SongKeep);
  const st = AudioPlayer.getState();
  const open = st.status !== 'idle';
  // 10 s as Finished: the bar never just vanishes.
  const fin = open ? null : AudioPlayer.finished();
  const finShown = !!fin;
  // On the Listen root the Continue card is the player: no second bar under it.
  const shown = !hidden && (open || finShown);
  const [managerOpen, setManagerOpen] = React.useState(false);
  const barRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // Swipes, each with a button that does the same: left and right = Next and Previous, down = Close, up = the player.
  const drag = React.useRef(/** @type {{ id: number, x: number, y: number, t: number, axis: string | null } | null} */ (null));
  // Only the click right after a swipe is the swipe's own. A flag kept until the next click would eat a later Enter.
  const swipedAt = React.useRef(0);
  const settle = () => {
    const el = barRef.current;
    if (!el) return;
    el.classList.remove('is-dragging');
    el.style.transform = '';
    el.style.opacity = '';
  };
  const onPointerDown = (/** @type {any} */ e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), axis: null };
    swipedAt.current = 0;
  };
  const onPointerMove = (/** @type {any} */ e) => {
    const d = drag.current;
    const el = barRef.current;
    if (!d || d.id !== e.pointerId || !el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
      d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      try { el.setPointerCapture(e.pointerId); } catch (_e) { /* a synthetic pointer has nothing to capture */ }
      el.classList.add('is-dragging');
    }
    if (d.axis === 'x') el.style.transform = 'translateX(' + Math.round(dx * 0.6) + 'px)';
    else {
      el.style.transform = 'translateY(' + Math.round(dy > 0 ? dy : dy * 0.25) + 'px)';
      el.style.opacity = dy > 0 ? String(Math.max(0.4, 1 - dy / 200)) : '';
    }
  };
  const onPointerUp = (/** @type {any} */ e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    settle();
    if (!d.axis) return;
    swipedAt.current = Date.now();
    const dist = d.axis === 'x' ? e.clientX - d.x : e.clientY - d.y;
    const far = Math.abs(dist) >= SWIPE_PX || (Math.abs(dist) >= FLICK_PX && Math.abs(dist) / Math.max(1, Date.now() - d.t) > 0.5);
    if (!far) return;
    if (d.axis === 'x') { if (skipWithUndo(dist < 0 ? 1 : -1)) tick(); }
    else if (dist > 0) closeWithUndo();
    else setManagerOpen(true);
  };
  const onPointerCancel = () => { drag.current = null; settle(); };
  const onClickCapture = (/** @type {any} */ e) => {
    if (!swipedAt.current || Date.now() - swipedAt.current > SWIPE_CLICK_MS) return;
    swipedAt.current = 0;
    e.stopPropagation();
    e.preventDefault();
  };

  // Above the early return, and it takes the class off on unmount and when idle: left on, every screen would keep room
  // for no bar.
  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return undefined;
    document.body.classList.toggle('audio-bar-open', shown);
    return () => document.body.classList.remove('audio-bar-open');
  }, [shown]);

  // The bar grows with the text size, so its real height is measured, without the phone's own inset.
  React.useLayoutEffect(() => {
    const el = barRef.current;
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (!shown || !el || !root) return undefined;
    const measure = () => {
      const cs = getComputedStyle(el);
      const sys = Math.max(0, (parseFloat(cs.paddingBottom) || 0) - (parseFloat(cs.paddingTop) || 0));
      const h = Math.round(el.getBoundingClientRect().height - sys);
      if (h > 0) root.style.setProperty('--audio-bar-h', h + 'px');
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el);
    return () => { if (ro) ro.disconnect(); root.style.removeProperty('--audio-bar-h'); };
  }, [shown, finShown]);

  // When playback ends from elsewhere (a headset, the close button), the open player goes too.
  React.useEffect(() => {
    if (!open) setManagerOpen(false);
  }, [open]);
  // The Listen root's Continue card opens the full player through here.
  React.useEffect(() => onFullPlayerRequest(() => { if (AudioPlayer.getState().status !== 'idle') setManagerOpen(true); }), []);

  // Loading… while a recording hasn't started, and Still loading with Cancel after STILL_LOADING_MS. A hook, so above
  // the early return.
  const head = (st.queue || [])[st.qi];
  const starting = st.status === 'loading' && !(st.duration > 0) && !((Number(st.time) || 0) >= 1);
  const lateStart = useStillLoading(starting, (head && head.url) || '');

  // One place in the tree for both: beside the page it stays as it is from page to page.
  const full = <AudioManagerSheet open={managerOpen} state={st} onClose={() => setManagerOpen(false)} />;
  if (hidden) return open ? <>{null}{full}</> : null;
  if (!open) return fin ? <FinishedBar fin={fin} barRef={barRef} /> : null;

  const queue = st.queue || [];
  /** @type {Partial<import('../../utils/audio-player.js').Track>} */
  const track = queue[st.qi] || {};
  const part = displayPartLabel(track.title, track.partLabel);
  // In a compilation the letter being read is the title, and the section stands beside it. Null for any other track,
  // and until the table is there.
  const live = AudioPlayer.liveLetter();
  const liveTitle = live && live.title ? live.title : null;
  // The first track after the player went on into another collection names it in the title: "Volume Two · Solo Letter".
  const before = st.qi > 0 ? queue[st.qi - 1] : null;
  const crossed = !!(before && track.sub && before.sub !== track.sub);
  // Loading counts as playing: toggle() pauses it, so the button must say Pause (as in AudioManagerSheet).
  const active = st.status === 'playing' || st.status === 'loading';
  const dur = Math.max(0, Math.floor(st.duration || 0));
  const pct = dur ? Math.min(100, Math.max(0, (st.time / dur) * 100)) : 0;
  // After a restart one track stands for a whole queue, which the first tap rebuilds.
  const restoring = !!st.restoring;
  const single = !restoring && queue.length < 2;
  // "6 of 67" is its place in the collection. With no signal it counts what will be played, and says how many are
  // passed over.
  const onPhone = !online && !restoring && !single && !songIdOfKey(track.key) ? queuePlaceOnPhone(queue, st.qi, unitOnPhone) : null;
  // A Bible chapter says its title and the time left, not its place in the book's queue.
  const bibleChapter = /^Chapter \d+$/.test(String(track.partLabel || '').trim());
  const own = bibleChapter ? '' : placeWord(track, queue, st.qi);
  const skips = !!(onPhone && onPhone.skipped && onPhone.at);
  const place = onPhone && skips && onPhone.of > 1 ? onPhone.at + ' of ' + onPhone.of : own;
  const skippedLine = onPhone && skips ? 'Skipped ' + onPhone.skipped + deviceCopy(' not on this phone') : null;
  // Why the last start failed, while it sits paused on it.
  const failed = st.status === 'paused' ? st.failed : null;
  const failLine = playerFailLine(st);
  const left = dur && !starting ? timeLeft(st.time, dur, st.rate) : null;
  // a small moon "15m" when sleep is set, "1.5×" when the speed isn't 1×
  const sleepSec = st.sleepEndsAt ? AudioPlayer.getSleepRemainingSeconds() : 0;
  const sleepChip = st.sleepAtTrackEnd || st.sleepAtQueueEnd ? 'End' : sleepSec > 0 ? Math.max(1, Math.ceil(sleepSec / 60)) + 'm' : null;
  const speedChip = st.rate && st.rate !== 1 ? rateLabel(st.rate) : null;

  const songId = songIdOfKey(track.key);
  const song = songId ? songById(songId) : null;
  // a song kept on this phone plays without a signal, and says nothing
  const songOffline = !!songId && !online && !active && !SongKeep.isKept(songId);

  const title = songId
    ? (track.title || '')
    : (crossed ? track.sub + ' · ' : '') + (liveTitle || track.title || '');
  // not when it only repeats the title ("Genesis 2", "Chapter 2": displayPartLabel)
  const titlePart = songId ? null : liveTitle ? track.title || null : part;

  /** @type {string} */
  let line2;
  let lineClass = '';
  if (failLine) {
    line2 = failLine;
    lineClass = st.waiting ? ' is-failed is-waiting' : ' is-failed';
  } else if (starting) {
    line2 = restoring ? 'Loading…' : lateStart ? 'Still loading' : 'Loading…';
  } else if (songOffline) {
    line2 = deviceCopy('Not on this phone');
    lineClass = ' is-offline';
  } else if (restoring) {
    line2 = [left || (st.time >= 1 ? 'Continue · ' + fmt(st.time) : 'Continue'), left && !songId ? track.sub : null].filter(Boolean).join(' · ');
  } else if (songId) {
    line2 = [songCredit(track), sleepChip || speedChip ? null : left].filter(Boolean).join(' · ');
  } else {
    // The time left first, the source last: a narrow phone shows only the parts it has room for. With a chip beside it
    // the time left goes.
    line2 = [skippedLine || (sleepChip || speedChip ? null : left), place, track.sub].filter(Boolean).join(' · ');
  }

  const segs = line2.split(' · ');

  // s13.1: the summary says what is playing, as the bar shows it, then what it opens.
  const summaryLabel = (st.status === 'playing' ? 'Now playing ' : st.status === 'loading' ? 'Loading ' : 'Paused on ') + [
    title + (titlePart ? ', ' + titlePart : ''),
    songId ? 'Songs of The Volumes of Truth' : track.sub,
    !starting && dur ? fmt(st.time) + ' of ' + fmt(dur) : null,
    failLine ? failLine.replace(/\.$/, '') : null,
    sleepChip ? (sleepChip === 'End' ? 'sleep at the end of this recording' : 'sleep in ' + sleepChip.slice(0, -1) + ' min') : null,
    speedChip ? 'speed ' + speedChip : null,
  ].filter(Boolean).join(', ') + '. Open listening controls.';

  // Back (the skip step) left of Play. While it can't work, its slot holds Cancel after 8 s of loading; after a failure
  // Play reads Retry.
  // Not a link in line 2: a button inside a button is out of a screen reader's reach.
  const skipSec = AudioPlayer.skipSeconds();
  const retry = failed && !songId;
  let slot = null;
  if (!songId) {
    if (retry || st.waiting) {
      slot = null;   // the words have the room; while it waits, Pause is what takes it back
    } else if (starting && lateStart) {
      slot = <button type="button" className="audio-bar-act" onClick={() => AudioPlayer.toggle()} aria-label="Cancel loading">Cancel</button>;
    } else {
      slot = (
        <button type="button" className="audio-bar-back" onClick={() => AudioPlayer.skip(-skipSec)} disabled={starting} aria-label={'Back ' + skipSec + ' seconds'}>
          <BackIcon sec={skipSec} />
        </button>
      );
    }
  }

  return (
    <>
    <div
      ref={barRef}
      className={'audio-bar' + (songId ? ' is-song' : '')}
      role="region"
      aria-label="Audio player"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClickCapture={onClickCapture}
    >
      <span className="audio-bar-line" aria-hidden="true"><span style={{ width: pct + '%' }} /></span>
      <button
        type="button"
        className="audio-bar-summary"
        onClick={() => setManagerOpen(true)}
        aria-label={summaryLabel}
        aria-expanded={managerOpen}
      >
        {/* readers.html r-listen: a letter shows its number as the cover; what has none, the book. */}
        <span className={'audio-bar-mark' + (!songId && own ? ' is-num' : '')} aria-hidden="true">
          {songId ? <SongCover song={song || { id: songId }} className="audio-bar-cover" /> : own ? own.slice(0, own.indexOf(' ')) : <BookMark />}
        </span>
        <span className="audio-bar-summary-text">
          <span className="audio-bar-title">
            {title}
            {titlePart ? <span className="audio-bar-part">{' · ' + titlePart}</span> : null}
          </span>
          <span className="audio-bar-sub">
            {sleepChip ? <span className="audio-bar-chip"><MoonIcon />{sleepChip}</span> : null}
            {speedChip ? <span className="audio-bar-chip">{speedChip}</span> : null}
            <span className={'audio-bar-line2' + lineClass}>
              {/* It breaks only between its parts, never inside "6 min left" (picture 04). */}
              {segs.map((p, i) => (
                <React.Fragment key={i}>{i ? ' ' : null}<span className="audio-bar-seg">{i ? <span className="audio-bar-dot">· </span> : null}{p}</span></React.Fragment>
              ))}
            </span>
          </span>
        </span>
      </button>
      <div className="audio-bar-controls">
      {slot}
      <button
        type="button"
        className={retry ? 'audio-bar-act' : 'audio-bar-play' + (st.status === 'loading' && !st.waiting ? ' is-loading' : '') + (songOffline ? ' is-unavailable' : '')}
        onClick={() => AudioPlayer.toggle()}
        aria-label={retry ? undefined : active ? 'Pause' : 'Play'}
        aria-busy={st.status === 'loading'}
      >
        {retry ? 'Try again' : st.status === 'loading' && !st.waiting ? <SpinnerIcon /> : active ? <PauseIcon /> : <PlayIcon />}
      </button>
      {songId && !single ? (
        <button type="button" className="audio-bar-next" onClick={() => AudioPlayer.next()} disabled={!restoring && st.qi + 1 >= queue.length && st.repeat !== 'all'} aria-label="Next song"><NextIcon /></button>
      ) : null}
      <button type="button" className="audio-bar-close" onClick={closeWithUndo} aria-label="Stop and close player">{/* the full player's arrow is "Close player": it folds away, the sound goes on */}
        <CloseGlyph />
      </button>
      </div>
    </div>
    {full}
    </>
  );
}
