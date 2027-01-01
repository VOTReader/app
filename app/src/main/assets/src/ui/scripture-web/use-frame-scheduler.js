/* The Scripture Web's one frame loop: schedule() asks for one frame, which calls whatever draw is in drawRef. Nothing
   here is React state: gestures run it hundreds of times a second.
   animate(step, onEnd) runs the camera's one motion (a fly or a fling) just before the draw, in the same frame; a newer
   one ends the one running with onEnd(false). onFrame(fn) runs fn after each draw, for the DOM that rides the camera,
   and returns its own unsubscribe. */

import { PICTURE_EVENT } from '../../utils/page-picture.js';

// see live() below
const LIVE_HOLD_MS = 150;
const FADE_MS = 250;
/** The most fade time one drawn frame may cover, ms: a third, so the fade always shows in 3 frames or more. */
const FADE_STEP_MS = FADE_MS / 3;

/**
 * One frame of a motion: ms since its last frame (16 on its first). Return false when it has
 * arrived; anything else asks for another frame.
 * @typedef {(ms: number, now: number) => (boolean | void)} MotionStep
 */
/**
 * @returns {{ drawRef: { current: () => void }, schedule: () => void,
 *   live: () => void, capFractionNow: () => number,
 *   animate: (step: MotionStep, onEnd?: ((arrived: boolean) => void) | null) => () => void,
 *   onFrame: (fn: () => void) => () => void }}
 */
export function useFrameScheduler() {
  const rafRef = React.useRef(0);
  // schedule() keeps a stable identity (gesture listeners bind it once), so it calls the latest draw through a ref.
  const drawRef = React.useRef(() => {});

  // the camera's one motion: { step, onEnd, last }
  const motionRef = React.useRef(null);
  const afterRef = React.useRef(/** @type {Set<() => void>} */ (new Set()));

  // false once the screen has gone: a frame asked for after that (a gesture's last event, a fade's next step) is never
  // requested
  const aliveRef = React.useRef(true);

  const schedule = React.useCallback(() => {
    if (rafRef.current || !aliveRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const m = motionRef.current;
      if (m) {
        const now = performance.now();
        const ms = m.last ? now - m.last : 16;
        m.last = now;
        let more = false, threw = false;
        try { more = m.step(ms, now) !== false; } catch (_e) { threw = true; }
        if (motionRef.current === m) {
          if (more) schedule();
          // a step that threw has not arrived, so a fly's promise never says it landed
          else { motionRef.current = null; if (m.onEnd) m.onEnd(!threw); }
        }
      }
      drawRef.current();
      for (const fn of afterRef.current) { try { fn(); } catch (_e) { /* one listener never stops the frame */ } }
    });
  }, []);

  const onFrame = React.useCallback((fn) => {
    afterRef.current.add(fn);
    return () => { afterRef.current.delete(fn); };
  }, []);

  const animate = React.useCallback((step, onEnd) => {
    const prev = motionRef.current;
    const m = { step, onEnd: onEnd || null, last: 0 };
    motionRef.current = m;
    if (prev && prev.onEnd) prev.onEnd(false);
    schedule();
    return () => {
      if (motionRef.current !== m) return;
      motionRef.current = null;
      if (m.onEnd) m.onEnd(false);
    };
  }, [schedule]);
  // When the screen goes, a running motion ends, so a fly's promise never hangs; the pending frame and its callbacks go
  // too, so nothing draws on a screen that is gone.
  React.useEffect(() => {
    aliveRef.current = true;
    const after = afterRef.current; // one Set for the hook's life
    return () => {
      aliveRef.current = false;
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
      after.clear();
      const m = motionRef.current;
      motionRef.current = null;
      if (m && m.onEnd) m.onEnd(false);
    };
  }, []);

  // While a gesture is live My Web's corridors keep LIVE_CAP layers a bin, a phone's frame budget; at rest, every
  // layer. A wheel notch holds "live" for LIVE_HOLD_MS, so a run of notches never flickers between the two; the way
  // back is a fade of FADE_MS, brightness only.
  const liveUntilRef = React.useRef(0);
  const releaseAtRef = React.useRef(0);
  // the fade's last drawn fraction and when it was drawn
  const fadeRef = React.useRef({ f: 0, at: 0 });
  const live = React.useCallback(() => {
    liveUntilRef.current = performance.now() + LIVE_HOLD_MS;
    releaseAtRef.current = 0;
  }, []);

  /** 0 while live, rising to 1 over FADE_MS after the hold; schedules the next frame while fading. */
  const capFractionNow = React.useCallback(() => {
    const now = performance.now();
    // a frame is kept pending through the hold, so the fade starts the moment it ends
    if (now < liveUntilRef.current) { schedule(); return 0; }
    if (!liveUntilRef.current) return 1;
    if (!releaseAtRef.current) { releaseAtRef.current = now; fadeRef.current = { f: 0, at: now }; }
    // The fade goes on from the last drawn fraction, by at most FADE_STEP_MS a frame: the first full-layer draws can
    // take 100 ms, and on the pure clock the rails would jump halfway. A second call in the same frame does not move
    // it.
    const last = fadeRef.current;
    const f = Math.min(1, last.f + Math.min(now - last.at, FADE_STEP_MS) / FADE_MS);
    fadeRef.current = { f, at: now };
    if (f >= 1) { liveUntilRef.current = 0; releaseAtRef.current = 0; return 1; }
    schedule();
    return f;
  }, [schedule]);

  // A frame requested while the page is hidden never runs, so rafRef stays set and every later schedule() returns
  // early: the web would come back from the background frozen. So the stale handle is cleared.
  React.useEffect(() => {
    const revive = () => {
      if (document.visibilityState === 'hidden') return;
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
      schedule();
    };
    document.addEventListener('visibilitychange', revive);
    window.addEventListener('pageshow', revive);
    window.addEventListener('focus', revive);
    return () => {
      document.removeEventListener('visibilitychange', revive);
      window.removeEventListener('pageshow', revive);
      window.removeEventListener('focus', revive);
    };
  }, [schedule]);

  // WebGL keeps no frame once it is shown, so a tab's picture of the web would be black: the picture asks for a draw in
  // its own task and reads the canvases straight after (page-picture.js askForFrames)
  React.useEffect(() => {
    const drawNow = () => { if (aliveRef.current) drawRef.current(); };
    document.addEventListener(PICTURE_EVENT, drawNow);
    return () => document.removeEventListener(PICTURE_EVENT, drawNow);
  }, []);

  return { drawRef, schedule, live, capFractionNow, animate, onFrame };
}
