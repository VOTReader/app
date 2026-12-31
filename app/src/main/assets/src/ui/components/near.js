/* ═══════════════════════════════════════════════════════════════════════
   near — where a menu or a small sheet stands in a window with room (Cluster D, bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   A phone's menus and sheets rise from the foot of the screen, by the thumb.
   On a computer or a tablet that is the far end of the window from the click
   that opened them. There (app.css "A WINDOW WITH ROOM", the same query as
   ROOM below) a menu drops from its button and the sheet of a mark or a
   selection stands by its words. These two hooks only measure and write
   --near-top / --near-right / --near-left; the stylesheet reads them in that
   window alone, so a phone draws what it always drew.
   ═══════════════════════════════════════════════════════════════════════ */

import { barRoom } from '../sheets/google-bar.js';

/** Pairs with app.css's "A WINDOW WITH ROOM" block: 500 px of height keeps a phone on its side out. */
export const ROOM = '(min-width: 768px) and (min-height: 500px)';

/** Whether the window has room. False without matchMedia (jsdom). */
export function hasRoom() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(ROOM).matches;
}

/**
 * The place under a button for the menu it opens, as an inline style; null until the button is measured. A resize
 * re-anchors rather than closes: mobile browsers resize as their URL bar slides, and a rotation keeps the same bar.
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

/** The window's right edge, or that of the footnote standing beside the page (NoteCard's rail), which no sheet covers. */
const sideEdge = () => document.querySelector('.note-card.rail.open')?.getBoundingClientRect().left || document.documentElement.clientWidth;

/** Whether a sheet this high can stand under the words or over them, clear of them and of the top bar. Where it cannot (a
 *  verse in the middle of a laptop's window) it stands at the foot, and the page moves from under it as on a phone
 *  (SelectionToolbar's clearWords). @param {{ top: number, bottom: number }} words @param {number} height */
export const standsClear = (words, height) => Math.max(words.top - barFoot(), foot() - words.bottom) >= height + GAP + EDGE;

/**
 * Under the words; over them when the foot of the window is too near; at the foot when they fill the window. Words
 * scrolled out of sight leave the sheet at the edge they went over. The top bar is no room: the sheet stays under it.
 * `seat`: where the sheet is, when it is to stay there; only the window's edges move it.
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
 * Keeps a sheet by the words it is about, while the window has room: at each draw (its own height changes as a
 * question replaces its buttons), on a resize, and as the page scrolls under it.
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
