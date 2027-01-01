// @ts-check
/* Room for Google's search bar over chosen words, or none of it.
   Google's Chrome on Android lays a bar 70 px high over the foot of the page after a hold, or when a handle is let go:
   over the last row of our sheet, or a footnote card's buttons. The page is told nothing of it, so it is inferred:
   Chrome's contextmenu ends a hold and a drag, and the bar comes then. The room is made in that moment, before the
   sheet rises: more foot on the sheet (--google-sheet), or, where no sheet stands at the foot, everything there goes up
   (--google-bar, a part of --dock-sys in app.css). The bar goes when a finger scrolls the page or the words are let go;
   there is none for more than 1000 characters, nor for a choice the page makes itself. While the sheet is up its size
   stays, or its + would slip from under the finger.
   "GOOGLE'S SEARCH BAR" OFF (Settings, Reading): Chrome has no bar for words in editable text, so the reading column is
   made editable while its words are chosen, and every edit refused. What it hangs on:
   - `read-write`, not `read-write-plaintext-only`: with that one the end handle was gone at a line's end;
   - from inside the contextmenu on, when a word is chosen for sure;
   - Chrome looks at what has the focus a moment later: the column has it first, the sheet 300 ms later
   (SelectionToolbar leaves that to this).
   Not outside the reading text (a footnote's card, a heading): Android's own menu there would offer Cut and Paste. */

/** The bar, in Chrome's own px (dp), at every width and text size. */
const BAR = 70;
/** Chrome has no bar for a longer choice (characters). */
const MOST = 1000;
/** While the bar is kept away the sheet has the focus this much later (ms), after a hold and after a drag. */
const SHEET_AFTER = 300;

/** Is this Google's own Chrome on Android? No other browser has the bar; the APK's web view goes by another name. */
export function hasGoogleBar() {
  const ua = /** @type {any} */ (navigator).userAgentData;
  return !!ua && ua.platform === 'Android' && ua.brands.some((/** @type {any} */ b) => b.brand === 'Google Chrome');
}

/** px of room at the foot of the page now, and since when. */
let room = 0, since = 0;
/** How much of the window's foot is the bar's (px). */
export const barRoom = () => room;
/** @param {boolean} on @param {boolean} [all] for all that stands at the foot, not the sheet alone */
export function makeRoom(on, all) {
  if (!on && !room) return;
  // Chrome's page zoom makes the page's px bigger, not the bar.
  room = on ? Math.ceil(BAR * window.innerWidth / (window.outerWidth || window.innerWidth)) : 0;
  since = performance.now();
  const { style } = document.documentElement;
  style.setProperty('--google-sheet', (all ? 0 : room) + 'px');
  style.setProperty('--google-bar', (all ? room : 0) + 'px');
}
/**
 * The page scrolled by a finger that came down since sends the bar away; its own glide, or a card's, does not.
 * @param {number} pressedAt when a finger last came down @param {EventTarget | null} el
 */
export const scrolled = (pressedAt, el) => { if (room && pressedAt > since && el instanceof Element && el.matches('.screen-scroll')) makeRoom(false); };

/** The column whose words are chosen, while the bar is kept away. */
let kept = /** @type {HTMLElement | null} */ (null);
let handOver = /** @type {any} */ (0);
/** Is the bar being kept away now? */
export const keptAway = () => !!kept;
const refuse = (/** @type {Event} */ e) => e.preventDefault();
/** @param {HTMLElement} col @param {string} edit @param {string} rest */
const dress = (col, edit, rest) => { const s = /** @type {any} */ (col.style); s.webkitUserModify = edit; s.caretColor = s.outline = rest; };
const undress = () => {
  if (!kept) return;
  dress(kept, '', '');
  kept.removeAttribute('inputmode');
  kept.removeEventListener('beforeinput', refuse);
  document.removeEventListener('selectionchange', letGo);
  kept = null;
};
const letGo = () => { const sel = window.getSelection(); if (!sel || sel.isCollapsed) undress(); };

/**
 * Chrome chose words for a finger, or a handle was let go: its bar comes now, or is kept away.
 * @param {HTMLElement | null} col the reading column they are in; null: words elsewhere
 * @param {boolean} [beside] their sheet stands by them, not at the foot
 */
export function wordsHeld(col, beside) {
  if (!hasGoogleBar()) return;
  const s = typeof StateStore !== 'undefined' && StateStore ? StateStore.get() : null;
  if (!col || !(s && s.settings && s.settings.googleBar === false)) { makeRoom(String(window.getSelection()).length <= MOST, !col || beside); return; }
  if (kept !== col) {
    undress();
    kept = col;
    dress(col, 'read-write', 'transparent');
    col.setAttribute('inputmode', 'none');
    col.addEventListener('beforeinput', refuse);
    document.addEventListener('selectionchange', letGo);
  }
  col.focus({ preventScroll: true });
  clearTimeout(handOver);
  handOver = setTimeout(() => {
    const sheet = /** @type {HTMLElement | null} */ (document.querySelector('.sel-toolbar'));
    if (sheet && document.activeElement === col) sheet.focus({ preventScroll: true });
  }, SHEET_AFTER);
}
