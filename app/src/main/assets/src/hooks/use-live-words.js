/* use-live-words — the words that go with the sound in the full player: a song's words (SongPlayer) and a
   reading's text (PlayerWords). Which line the voice is in, kept to the frame, and a box that keeps that line in
   view until a finger takes it. */
import { AudioPlayer } from '../utils/audio-player.js';
import { scrollBehavior } from '../utils/reduced-motion.js';

/** How long a hand in the box keeps the voice from scrolling it, in ms (so-lyrbox, Corbin 10-24). */
const HAND_HOLD_MS = 5000;

/**
 * The line under the clock. The player tells the page the time once a second, so a line lit from that is up to a
 * second late (n3-10): while it plays, the element's own clock is read each frame (getPreciseTime, as the read-along
 * does) and the page re-renders only when the line changes. Paused, the page's time is exact enough.
 * @param {((t: number) => number) | null} find the line at a time; hold it still (a memo), or the frame loop restarts
 * @param {number} time the page's time
 * @returns {number} -1 when no line is under the clock
 */
export function useLiveIndex(find, time) {
  const playing = AudioPlayer.getState().status === 'playing';
  // null = no frame reading yet; -1 is a real answer (a gap between lines) and must not fall back to the page's
  // older time, which still names the last line for up to a second (sweep 2026-10-13). Kept with the lines it was found
  // in: in the next recording's the last one's number is another line, far down, and the box stood there.
  const [live, setLive] = React.useState(/** @type {{ find: (t: number) => number, i: number } | null} */ (null));
  React.useEffect(() => {
    if (!find || !playing || typeof requestAnimationFrame !== 'function' || typeof AudioPlayer.getPreciseTime !== 'function') return undefined;
    let raf = 0;
    const tick = () => {
      const i = find(AudioPlayer.getPreciseTime());
      setLive((prev) => (prev && prev.find === find && prev.i === i ? prev : { find, i }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setLive(null); };
  }, [find, playing]);
  if (!find) return -1;
  return playing && live && live.find === find ? live.i : find(time);
}

/**
 * Keeps the lit words (`.is-now`) of a box in view, about two fifths down, inside the box and never on the page's own
 * scroller. Words taller than most of the box (a long verse is one timing) roll through it with the voice. A finger,
 * wheel or key in the box has it for a few seconds; paused, it stays where the hand left it. The box is
 * position:relative, so the words' offsetTop is measured from it.
 * @param {string} id what the box holds: another id starts at its top
 * @param {number} now the lit line
 * @param {{ follow?: boolean, through?: () => number }} [opts] through: how far the voice is through the lit words, 0..1
 * @returns {{ ref: any, hand: () => void, letGo: () => void }} hand: on the box's touch, wheel and key events
 */
export function useFollowWords(id, now, { follow = true, through } = {}) {
  const ref = React.useRef(/** @type {HTMLElement | null} */ (null));
  const at = React.useRef({ id: '', now: NaN, aim: NaN, hand: 0 });
  React.useLayoutEffect(() => {
    const box = ref.current;
    const s = at.current;
    if (!box) return;
    const fresh = s.id !== id;
    if (fresh) { at.current = { id, now: NaN, aim: NaN, hand: 0 }; if (s.id) box.scrollTop = 0; }
    const st = at.current;
    const lit = follow ? box.querySelectorAll('.is-now') : [];
    if (Date.now() - st.hand < HAND_HOLD_MS) { st.now = now; return; }
    if (!lit.length) return;
    if (st.hand && st.now === now && AudioPlayer.getState().status !== 'playing') return;
    const first = /** @type {HTMLElement} */ (lit[0]);
    const last = /** @type {HTMLElement} */ (lit[lit.length - 1]);
    const top = first.offsetTop;
    const tall = last.offsetTop + last.offsetHeight - top;
    const room = box.clientHeight;
    let aim = top - (room - tall) * 0.4;
    if (tall > room * 0.6) aim = Math.max(top - room * 0.1, Math.min(top + tall - room * 0.9, top + (through ? through() : 0) * tall - room * 0.4));
    aim = Math.max(0, Math.min(Math.max(0, box.scrollHeight - room), Math.round(aim)));
    st.now = now;
    st.hand = 0;
    if (Math.abs(aim - st.aim) < 12) return;   // less than half a line is not worth a move
    const still = Number.isNaN(st.aim) && fresh;
    st.aim = aim;
    if (typeof box.scrollTo === 'function') box.scrollTo({ top: aim, behavior: still ? 'instant' : scrollBehavior() }); else box.scrollTop = aim;
  });
  const hand = React.useCallback(() => { at.current.hand = Date.now(); at.current.aim = NaN; }, []);
  const letGo = React.useCallback(() => { at.current.hand = 0; }, []);
  return { ref, hand, letGo };
}
