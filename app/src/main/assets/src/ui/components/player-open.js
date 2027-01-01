import { deviceCopy } from '../../utils/device-word.js';
/* The full player (AudioManagerSheet) is mounted by the mini bar, which hides on the Listen root because the Continue
   card is the player there (listen.html au-root). The card asks for the full player through here; the bar, hidden or
   not, listens and opens it. No React state crosses the two: one listener set, one call. */

/** @type {Set<() => void>} */
const listeners = new Set();
let unheard = false;

/** Ask the mounted player bar to open the full player. As the app opens a screen can ask before the bar is there: the
 *  bar hears it as it comes. @returns {boolean} whether anything listened */
export function requestFullPlayer() {
  unheard = !listeners.size;
  listeners.forEach((fn) => fn());
  return !unheard;
}

/** @param {() => void} fn @returns {() => void} */
export function onFullPlayerRequest(fn) {
  listeners.add(fn);
  if (unheard) { unheard = false; fn(); }
  return () => { listeners.delete(fn); };
}

/** Where the sleep timer and Up next are, as both searches say it. */
export const IN_PLAYER = 'In the player, while something plays';

/** What the player says while it waits for the connection (audio-player/wait.js). */
export const WAITING_LINE = 'Waiting for a connection';

/**
 * Why there is no sound: waiting for the connection, or why the last start failed while the player sits paused on it
 * (player brief 3g). The bar's line 2, and the Continue card's meta on the Listen root where the bar hides.
 * @param {{ status?: string, failed?: any, waiting?: boolean, qi?: number, queue?: any[] }} st @returns {string | null}
 */
export function playerFailLine(st) {
  if (st && st.waiting) return WAITING_LINE;
  const failed = st && st.status === 'paused' ? st.failed : null;
  if (!failed) return null;
  const queue = Array.isArray(st.queue) ? st.queue : [];
  if (failed === 'offline') return (st.qi || 0) < queue.length - 1 ? deviceCopy('Nothing ahead is on this phone') : deviceCopy('Not on this phone');
  return failed === 'signal' ? 'You’re offline. Your place is kept.' : 'Couldn’t load';
}
