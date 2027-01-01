/* Where a menu or a small sheet stands in a window with room. On a phone they rise from the foot, by the thumb; on a
   computer that is far from the click, so there (app.css "A WINDOW WITH ROOM", the same query as ROOM below) a menu
   drops from its button and a mark's sheet stands by its words. These hooks only write the --near-* places, which the
   stylesheet reads in that window alone. */

import { barRoom } from '../sheets/google-bar.js';
import { inThisBible } from '../../renderer/mark-keys.js';
import { markPieces } from '../../utils/passage-copy.js';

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

/** The last thing pressed, and where it stood then: it may go with the menu before. By a right click, the place of that.
 * @type {{ box: { top: number, bottom: number, left: number, right: number }, at: number } | null} */
let pressed = null;
const PRESSED_MS = 1000;   // what opens later opened by itself
if (typeof document !== 'undefined') {
  const note = (/** @type {MouseEvent} */ e) => {
    const el = e.target instanceof Element ? e.target.closest('button, a, mark, [role="button"], [role="link"]') : null;
    const box = e.type === 'contextmenu' ? { top: e.clientY, bottom: e.clientY, left: e.clientX, right: e.clientX } : el && el.getBoundingClientRect();
    pressed = box && hasRoom() ? { box, at: performance.now() } : null;
  };
  document.addEventListener('click', note, true);
  document.addEventListener('contextmenu', note, true);
}

/** The foot of the window, or the top of Google's search bar over it (google-bar.js). */
const foot = () => window.innerHeight - barRoom();
const GAP = 12;    // between the words and the sheet
const EDGE = 12;   // between the sheet and the window

/** The foot of the page's top bar, which no sheet covers: Search stands in it. 0 where the bar is away (full screen). */
const barFoot = () => Math.max(0, ...Array.from(document.querySelectorAll('.top-nav'), (bar) => bar.getBoundingClientRect().bottom));

/**
 * The box around a mark on the page, all its lines; null where none of it is drawn. Of a study note that stands twice
 * on the page (renderer/mark-keys.js) it is the copy with this key; of two Bibles side by side, the one pressed.
 * @param {string} groupId @param {string} hlKey
 */
export function markBox(groupId, hlKey) {
  const here = (/** @type {Element} */ m) => { const copy = m.closest('[data-hl-also]'); return inThisBible(m) && (!copy || copy.getAttribute('data-hl-key') === hlKey); };
  const marks = markPieces(groupId).filter(here).map((m) => m.getBoundingClientRect()).filter((r) => r.width);
  return marks.length ? { top: Math.min(...marks.map((r) => r.top)), bottom: Math.max(...marks.map((r) => r.bottom)),
    left: Math.min(...marks.map((r) => r.left)), right: Math.max(...marks.map((r) => r.right)) } : null;
}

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

/**
 * Under what was pressed, or over it; where neither side holds the whole menu, beside it. It lines up with the pressed
 * thing on the side of the window that one stands on.
 * @param {{ top: number, bottom: number, left: number, right: number }} from
 * @param {{ width: number, height: number }} sheet
 * @param {{ top: number, bottom: number, left: number, right: number }} room
 */
export function dropSpot(from, sheet, room) {
  const gap = 6, under = from.bottom + gap, over = from.top - gap - sheet.height;
  const onRight = from.left + from.right > room.left + room.right;
  const fits = under + sheet.height <= room.bottom || over >= room.top;
  const top = !fits ? from.top : under + sheet.height <= room.bottom ? under : over;
  const left = onRight ? (fits ? from.right : from.left - gap) - sheet.width : fits ? from.left : from.right + gap;
  const hold = (/** @type {number} */ v, /** @type {number} */ min, /** @type {number} */ max) => Math.round(Math.max(min, Math.min(v, max)));
  return { top: hold(top, room.top, room.bottom - sheet.height), left: hold(left, room.left, room.right - sheet.width) };
}

/**
 * Drops a menu from what was pressed to open it. False: there is nothing to stand by, and it stands in the middle.
 * @param {{ current: HTMLElement | null }} ref
 * @param {boolean} on
 */
export function useAtPress(ref, on) {
  const from = React.useMemo(() => (on && pressed && performance.now() - pressed.at < PRESSED_MS ? pressed.box : null), [on]);
  React.useLayoutEffect(() => {
    if (!from) return undefined;
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const side = sideEdge(), past = from.left >= side;   // pressed in what stands beside the page: there it stays
      const room = { top: EDGE, bottom: foot() - EDGE, left: (past ? side : 0) + EDGE, right: (past ? document.documentElement.clientWidth : side) - EDGE };
      const put = (/** @type {string} */ name, /** @type {number} */ px) => el.style.setProperty('--near-' + name, px + 'px');
      put('width', room.right - room.left);
      put('height', room.bottom - room.top);
      const at = dropSpot(from, { width: el.offsetWidth, height: el.offsetHeight }, room);
      put('top', at.top);
      put('left', at.left);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  });
  return !!from;
}
