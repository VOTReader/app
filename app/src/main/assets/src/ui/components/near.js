/* Where a menu or a small sheet stands in a window with room. On a phone they rise from the foot, by the thumb; on a
   computer that is far from the click, so there (app.css "A WINDOW WITH ROOM", the same query as ROOM below) a menu
   drops from its button and a mark's sheet stands by its words. These hooks only write --near-top / --near-right /
   --near-left, which the stylesheet reads in that window
   alone. */

import { barRoom } from '../sheets/google-bar.js';

/** Pairs with app.css's "A WINDOW WITH ROOM" block: 500 px of height keeps a phone on its side out. */
export const ROOM = '(min-width: 768px) and (min-height: 500px)';

/** Whether the window has room. False without matchMedia (jsdom). */
export function hasRoom() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(ROOM).matches;
}

/**
 * The place under a button for its menu, as an inline style; null until measured. A resize moves it and doesn't close
 * it: a phone's browser resizes as its URL bar slides.
 * @param {{ current: HTMLElement | null }} btnRef
 * @param {boolean} open
 * @returns {Record<string, string> | null}
 */
export function useUnderButton(btnRef, open) {
  const [style, setStyle] = React.useState(/** @type {Record<string, string> | null} */ (null));
  React.useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      if (!btnRef.current) return;
      const r = btnRef.current.getBoundingClientRect();
      setStyle({ '--near-top': Math.round(r.bottom + 6) + 'px', '--near-right': Math.max(8, Math.round(document.documentElement.clientWidth - r.right)) + 'px' });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, btnRef]);
  return style;
}

/** The foot of the window, or the top of Google's search bar over it (google-bar.js). */
const foot = () => window.innerHeight - barRoom();
const GAP = 12;    // between the words and the sheet
const EDGE = 12;   // between the sheet and the window

/** The foot of the page's top bar, which no sheet covers: Search stands in it. 0 where the bar is away (full screen). */
const barFoot = () => Math.max(0, ...Array.from(document.querySelectorAll('.top-nav'), (bar) => bar.getBoundingClientRect().bottom));

/** The window's right edge, or that of the footnote or the player standing beside the page, which no sheet covers. */
const sideEdge = () => document.querySelector('.note-card.rail.open, .audio-manager-sheet.is-beside')?.getBoundingClientRect().left || document.documentElement.clientWidth;

/**
 * Can a sheet this high stand under the words or over them, clear of the bar? Else it stands at the foot, and the page
 * moves from under it (SelectionToolbar's clearWords). @param {{ top: number, bottom: number }} words @param {number}
 * height
 */
export const standsClear = (words, height) => Math.max(words.top - barFoot(), foot() - words.bottom) >= height + GAP + EDGE;

/**
 * Under the words; over them when the foot is too near; at the foot when they fill the window. Words out of sight leave
 * it at the edge they went over. `seat`: where it is, when it is to stay; only the window's edges move it.
 * @param {{ top: number, bottom: number, left: number, right: number }} words
 * @param {{ width: number, height: number }} sheet
 * @param {{ width: number, height: number, bar?: number }} win  bar: how far down the top bar reaches
 * @param {{ top: number, left: number } | null} [seat]
 */
export function nearSpot(words, sheet, win, seat) {
  const last = win.height - EDGE - sheet.height, first = Math.max(EDGE, Math.min(EDGE + (win.bar || 0), last));
  const under = words.bottom + GAP;
  const over = words.top - GAP - sheet.height;
  const { top, left } = seat || { top: under <= last ? under : over >= first ? over : last, left: (words.left + words.right - sheet.width) / 2 };
  const hold = (/** @type {number} */ v, /** @type {number} */ min, /** @type {number} */ max) => Math.round(Math.max(min, Math.min(v, max)));
  return { top: hold(top, first, last), left: hold(left, EDGE, win.width - EDGE - sheet.width) };
}

/**
 * Keeps a sheet by its words: at each draw (its height changes), on a resize, and as the page scrolls.
 * @param {{ current: HTMLElement | null }} ref
 * @param {boolean} on
 * @param {() => ({ top: number, bottom: number, left: number, right: number } | null)} wordsOf
 * @param {() => boolean} [stays] the sheet keeps its seat until the window is another size: one of its buttons is being pressed again and again
 */
export function useNearWords(ref, on, wordsOf, stays) {
  const words = React.useRef(wordsOf), seat = React.useRef(/** @type {{ top: number, left: number } | null} */ (null));
  words.current = wordsOf;
  React.useLayoutEffect(() => {
    if (!on) { seat.current = null; return undefined; }
    const place = (/** @type {Event | void} */ e) => {
      const el = ref.current;
      const box = el && hasRoom() ? words.current() : null;
      if (!el || !box) return;
      const at = seat.current = nearSpot(box, { width: el.offsetWidth, height: el.offsetHeight }, { width: sideEdge(), height: foot(), bar: barFoot() },
        stays && stays() && !(e && e.type === 'resize') ? seat.current : null);
      el.style.setProperty('--near-top', at.top + 'px');
      el.style.setProperty('--near-left', at.left + 'px');
    };
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, { capture: true, passive: true });
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  });
}
