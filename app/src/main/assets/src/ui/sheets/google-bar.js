// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   google-bar — room for Google's search bar, or none of it (2026-12-27)
   ═══════════════════════════════════════════════════════════════════════
   Corbin, 12-26: "When I highlight text my phone pulls up UI element to search the text. It's actually useful, so I don't
   want to suppress it. [...] I'd like the app to bump up when google search comes up, so that it doesn't cover any UI
   elements".

   Google's own Chrome on Android lays that bar over the foot of the page, 70 px high, after a hold and after a handle is let
   go: over the last row of the sheet for the chosen words, and over all the buttons of a footnote's card. The page is told
   nothing of it: 154 kinds of event and 26 measures were the same with the bar and without it (Chrome 158). So it is inferred.
   Chrome's contextmenu ends a hold and a drag, and the bar comes in that moment. So does the room, before the sheet rises, and
   nothing jumps: 70 px more foot on the sheet (--google-sheet), which lies over all the rest there; for words that raise no
   sheet (a footnote's card, a heading), or in a window where it stands by the words, everything at the foot goes up instead
   (--google-bar, a part of --dock-sys in app.css). The bar goes when a finger scrolls the page or the words are let go, and
   there is none for more than 1000 characters, nor for a choice the page makes itself (a tap on a verse). While the sheet a
   hold raised is up its size stays: its + would slip from under the finger.

   "GOOGLE'S SEARCH BAR" OFF (Settings, Reading). Chrome has no bar for words in a text that can be edited. So the reading
   column is one while its words are chosen, and nobody can write in it: no keyboard, and every edit is refused. The handles
   stay Chrome's own. Three things it hangs on, each tried in the app itself:
   - `read-write`, not `read-write-plaintext-only`: with that one the end handle was gone once it stood at a line's end;
   - from inside the contextmenu on, when a word is chosen for sure;
   - Chrome looks at what has the focus a moment later. When the sheet took it as it rose, the bar came 9 times of 9. So the
     column has it first, and the sheet 300 ms later (SelectionToolbar leaves that to this file then).
   Not outside the reading text (a footnote's card, a heading): Android's own menu shows there, and would offer Cut and Paste.
   There the room is made either way.
   ═══════════════════════════════════════════════════════════════════════ */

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
/** Make the room, or take it back. @param {boolean} on @param {boolean} [all] for all that stands at the foot, not the sheet alone */
export function makeRoom(on, all) {
  if (!on && !room) return;
  // Chrome's page zoom makes the page's px bigger, not the bar.
  room = on ? Math.ceil(BAR * window.innerWidth / (window.outerWidth || window.innerWidth)) : 0;
  since = performance.now();
  const { style } = document.documentElement;
  style.setProperty('--google-sheet', (all ? 0 : room) + 'px');
  style.setProperty('--google-bar', (all ? room : 0) + 'px');
}
/** Something scrolls. The page, under a finger that came down since, sends the bar away; its own glide to the words does not, nor
 *  a card's to what a tap opened in it. @param {number} pressedAt when a finger last came down @param {EventTarget | null} el */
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

/** Chrome chose words for a finger, or a finger let go of a handle: its bar comes now, or it is kept away.
 *  @param {HTMLElement | null} col the reading column they are in; null: words elsewhere
 *  @param {boolean} [beside] their sheet stands by them, not at the foot */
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
