// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   opening — the page over the app while a link's words are on their way
   ═══════════════════════════════════════════════════════════════════════
   Most people meet the app through a link somebody sent (?p= a passage, ?songs= a set of songs). Until 12-22
   such a link opened the Welcome page (or the reader's last page), and the words replaced it when they had loaded:
   2 s later on a fast line, 27 s on a slow one, under a finger already on "Begin reading". Now index.html lays one
   page over the app before any of it has loaded (window.__votOpening: the splash), and it goes when the app stands on
   the words. This file is the app's side of it:

     openingUp        it is there (a landing then scrolls at once, and pushes no history entry: Back goes back to
                      the chat the link came from)
     whenOpened       run this when it has gone (at once where there is none)
     landOpening      the app is on its way to the words: take the page away when it stands on them
     failOpening      it says what went wrong instead, with one button
     closeOpening     take it away now

   Without the page (an ordinary open, the installed app handed a link while it runs) every one of them does nothing
   or runs at once. One object on the window, because each bundle has its own copy of this module.
   ═══════════════════════════════════════════════════════════════════════ */

/** The longest wait for a landing that never announces itself (a link to a block a later edition no longer has). */
const LAND_MS = 2500;
const LOOK_MS = 30;

/** @param {any} win @returns {any} the page's own object while it is up */
function cover(win) {
  const o = win && win.__votOpening;
  return o && o.el ? o : null;
}
const _win = () => /** @type {any} */ (typeof window !== 'undefined' ? window : null);

/** @param {any} [win] @param {'p' | 'songs'} [kind] only for a link of this kind */
export function openingUp(win = _win(), kind) {
  const o = cover(win);
  return !!o && (!kind || o.kind === kind);
}

/** @param {any} [win] */
export function closeOpening(win = _win()) {
  const o = cover(win);
  if (o) o.close();
}

/** @param {() => void} fn @param {any} [win] */
export function whenOpened(fn, win = _win()) {
  const o = cover(win);
  if (o) o.after.push(fn); else fn();
}

/**
 * Take the page away two frames after the app has announced its landing (utils/scroll-place.js), so what shows is the
 * words in their place and never the way there. @param {any} [win]
 */
export function landOpening(win = _win()) {
  const o = cover(win);
  if (!o) return;
  const doc = win.document;
  const t0 = Date.now();
  let landed = false;
  const onLand = () => { landed = true; };
  doc.addEventListener('vot:landing', onLand, true);
  const look = () => {
    if (o.el && !landed && Date.now() - t0 < LAND_MS) { win.setTimeout(look, LOOK_MS); return; }
    doc.removeEventListener('vot:landing', onLand, true);
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => closeOpening(win)));
  };
  look();
}

/**
 * The words will not come: say so in the page's place. False where there is no such page.
 * @param {{ text: string, button: string, onTap: () => void }} say @param {any} [win]
 */
export function failOpening(say, win = _win()) {
  const o = cover(win);
  if (!o) return false;
  const doc = win.document;
  const box = doc.createElement('div');
  box.className = 'hydration-loading boot-failed';
  box.setAttribute('role', 'alert');
  const name = doc.createElement('div');
  name.className = 'hydration-loading-text';
  name.textContent = 'VOTReader';
  const text = doc.createElement('p');
  text.className = 'boot-failed-text';
  text.textContent = say.text;
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'boot-failed-retry';
  button.textContent = say.button;
  button.addEventListener('click', () => { o.wait(); say.onTap(); });
  box.append(name, text, button);
  o.el.replaceChildren(box);
  return true;
}
