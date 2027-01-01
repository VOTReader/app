/* The ONE scrubber, in the mini player and the full one. A drag is local and the seek lands ONCE, on release: each seek
   also writes the place. React's onChange is the native `input` event, which can't tell a drag from a key, so a pointer
   flag does: down
   = preview only,
   up = a key, and it seeks at once. A cancelled drag drops the preview. So does a TAP on the thumb: the input holds the
   floored clock, and seeking there would go back by up to a second.
   The played part is painted by --seek-pct, set inline, which both engines' track pseudo-elements inherit. */

import { AudioPlayer } from '../../utils/audio-player.js';

/**
 * m:ss — floored, zero-padded seconds. Minutes are uncapped on purpose: a
 * 90-minute letter reads "90:00", not "1:30:00".
 *
 * @param {number} seconds
 * @returns {string}
 */
export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const rest = total % 60;
  return Math.floor(total / 60) + ':' + (rest < 10 ? '0' : '') + rest;
}

/**
 * @param {{
 *   className: string,
 *   ariaLabel: string,
 *   time: number,
 *   duration: number,
 *   playing?: boolean,
 * }} props
 */
/** The longest the spoken position holds while playing, in seconds (lw-check-fix-7b). */
const HOLD_S = 30;

export function AudioSeekSlider({ className, ariaLabel, time, duration, playing = false }) {
  /** Preview position while a finger is on the thumb; null = not scrubbing. */
  const [scrub, setScrub] = React.useState(/** @type {number | null} */ (null));
  const dragging = React.useRef(false);
  /** a ref, so a release before React renders still sees it */
  const previewed = React.useRef(false);

  // An unknown length: max 1, disabled, painted EMPTY; max=0 is a fault to a screen reader, and a real time in it would
  // show a full bar.
  const dur = Math.max(0, Math.floor(Number(duration) || 0));
  const max = Math.max(1, dur);
  const pos = dur === 0 ? 0 : Math.min(max, Math.max(0, Math.floor(Number(time) || 0)));
  const shown = scrub == null ? pos : Math.max(0, Math.min(max, scrub));
  // The spoken position is the true clock when idle, and the thumb's while it is dragged.
  const clock = Number(time) || 0;
  // While it plays the spoken position HOLDS, or TalkBack would say a new one each second over the recording. It is
  // true again when playback stops, after a jump of more than 2.5 s, after his own step, when the focus comes, and
  // after HOLD_S at most.
  const held = React.useRef(/** @type {{ at: number, last: number } | null} */ (null));
  const [, retake] = React.useState(0);
  if (!playing || scrub != null || !held.current || Math.abs(clock - held.current.last) > 2.5 || clock - held.current.at >= HOLD_S) {
    held.current = { at: clock, last: clock };
  } else held.current.last = clock;
  const spoken = scrub != null ? shown : playing ? held.current.at : clock;
  // The thumb moves by the value PROPERTY alone: the attribute, which a controlled input writes too, makes TalkBack
  // speak each second.
  const inputRef = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  React.useLayoutEffect(() => {
    const el = inputRef.current;
    if (el && el.value !== String(shown)) el.value = String(shown);
  });
  const pct = dur === 0 ? 0 : (shown / max) * 100;

  /** @param {number} value */
  const commit = (value) => {
    held.current = { at: value, last: value };
    dragging.current = false;
    previewed.current = false;
    setScrub(null);
    AudioPlayer.seek(value);
  };

  /** End of a pointer gesture: seek only if it moved the thumb.
   *  @param {{ currentTarget: HTMLInputElement }} event */
  const release = (event) => {
    if (previewed.current) commit(Number(event.currentTarget.value));
    else dragging.current = false;
  };

  return (
    <div className="audio-seek-wrap">
      <input
        type="range"
        className={className}
        min={0}
        max={max}
        step={1}
        ref={inputRef}
        disabled={dur === 0}
        aria-label={ariaLabel}
        onFocus={() => { held.current = null; retake((n) => n + 1); }}
        aria-valuetext={formatClock(spoken) + ' of ' + (dur ? formatClock(dur) : 'unknown length')}
        style={/** @type {any} */ ({ '--seek-pct': pct.toFixed(2) + '%' })}
        onPointerDown={() => { dragging.current = true; previewed.current = false; }}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (dragging.current) { previewed.current = true; setScrub(value); }
          else commit(value);
        }}
        onPointerUp={release}
        /* A finger lifted off the control may give no pointerup here. Committing twice is harmless; a stuck preview
           isn't. */
        onLostPointerCapture={(event) => { if (dragging.current) release(event); }}
        onPointerCancel={() => { dragging.current = false; previewed.current = false; setScrub(null); }}
      />
      {scrub == null ? null : (
        <span
          className="audio-seek-bubble"
          /* The bubble's centre on the thumb's, which stands half its width in at either end. */
          style={{ left: 'calc(' + pct.toFixed(2) + '% + ' + (7 - pct * 0.14).toFixed(2) + 'px)' }}
          aria-hidden="true"
        >
          {formatClock(shown)}
        </span>
      )}
    </div>
  );
}
