/* The Scripture Web is landscape on a phone: by a real orientation lock where the platform gives one, else by turning
   the root with CSS. Also immersive mode while the web is open. loc() maps a pointer's viewport coordinates into the
   turned screen's own CSS space. */

import { rotatePointer } from '../../utils/scripture-web/geometry.js';
import { useFullscreenExit } from '../../hooks/use-fullscreen-exit.js';

/**
 * The longest short side, CSS px, that is a phone's. Read off the screen too: an iPad beside another app gives the web
 * a narrow window, and turning the iPad never turns that.
 */
export const PHONE_SHORT_SIDE = 600;

/**
 * Whether the web turns itself on its side: a portrait viewport, a coarse primary pointer, and a phone's short side.
 * @returns {boolean}
 */
export function wantsRotation() {
  if (typeof window === 'undefined') return false;
  const w = window.innerWidth, h = window.innerHeight;
  if (!(h > w) || Math.max(w, Math.min(window.screen.width, window.screen.height)) > PHONE_SHORT_SIDE) return false;
  try {
    return typeof window.matchMedia === 'function' && !!window.matchMedia('(pointer: coarse)').matches;
  } catch (_e) { return false; }
}

/**
 * @param {() => void} schedule  the frame loop's (use-frame-scheduler.js)
 * @param {() => void} [onLeave]  the web's Back: one step, and out of the web only when nothing is open on it
 * @returns {{ rotated: boolean, loc: (e: { clientX: number, clientY: number }) => { x: number, y: number } }}
 */
export function useForcedLandscape(schedule, onLeave) {
  // Always landscape on a phone, with no hint, control or preference: the owner's choice. Where the lock is refused,
  // absent, or resolves without flipping, the root is turned 90° by CSS. A real flip arrives as a resize, and the
  // resize handler un-rotates by itself.
  const [rotated, setRotated] = React.useState(wantsRotation);
  React.useEffect(() => {
    const onResize = () => setRotated(wantsRotation());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const rotatedRef = React.useRef(rotated);
  React.useEffect(() => {
    if (!rotated) return undefined;
    const orientation = typeof screen !== 'undefined' && screen.orientation;
    if (!orientation || typeof orientation.lock !== 'function') return undefined;
    // A refusal is no error: the CSS rotation covers it. lock() can reject or throw, by browser.
    const ask = () => {
      try { Promise.resolve(orientation.lock('landscape')).catch(() => {}); } catch (_e) { /* covered */ }
    };
    ask();
    // Chrome refuses a lock outside fullscreen, and this runs before requestFullscreen has landed, so ask once more
    // when it has: a real lock turns the keyboard and the system bars too.
    if (typeof document === 'undefined' || document.fullscreenElement) return undefined;
    const onFull = () => {
      if (!document.fullscreenElement) return;
      document.removeEventListener('fullscreenchange', onFull);
      ask();
    };
    document.addEventListener('fullscreenchange', onFull);
    return () => document.removeEventListener('fullscreenchange', onFull);
  }, [rotated]);

  /** Viewport coords -> the rotated screen's own CSS space. */
  const loc = React.useCallback((e) => (rotatedRef.current
    ? rotatePointer(e.clientX, e.clientY, window.innerWidth)
    : { x: e.clientX, y: e.clientY }), []);

  // Immersive while the web is open.
  React.useEffect(() => {
    if (typeof PlatformBridge !== 'undefined') PlatformBridge.setImmersiveMode(true);
    return () => {
      if (typeof PlatformBridge !== 'undefined') PlatformBridge.setImmersiveMode(false);
      // Leaving without unlocking strands every other screen on its side. No orientation API, and a throw when nothing
      // was locked, are both normal.
      try { screen.orientation.unlock(); } catch (_e) { /* nothing to unlock */ }
    };
  }, []);

  // The browser's way out of fullscreen is Back here, one step like any other. A web that is still up asks for
  // fullscreen again at the next tap on the picture, and only there: a tap on a button may leave the web, and the
  // fullscreen would come up over the page after it.
  const againRef = React.useRef(false);
  useFullscreenExit(() => { againRef.current = true; if (onLeave) onLeave(); });
  React.useEffect(() => {
    const onTap = (/** @type {any} */ e) => {
      if (!againRef.current || document.fullscreenElement || !(e.target && e.target.matches && e.target.matches('.sw-root, .sw-canvas'))) return;
      againRef.current = false;
      if (typeof PlatformBridge !== 'undefined') PlatformBridge.setImmersiveMode(true);
    };
    document.addEventListener('click', onTap, true);
    return () => document.removeEventListener('click', onTap, true);
  }, []);

  // loc() reads the rotation from a ref, so it stays identity-stable
  React.useEffect(() => { rotatedRef.current = rotated; schedule(); }, [rotated, schedule]);

  return { rotated, loc };
}
