// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   opening — the page over the app while a link's words are on their way
   ═══════════════════════════════════════════════════════════════════════
   Most people meet the app through a link somebody sent (?p= a passage, ?songs= a set of songs). Until 12-22
   such a link opened the Welcome page (or the reader's last page), and the words replaced it when they had loaded:
   2 s later on a fast line, 27 s on a slow one, under a finger already on "Begin reading". Now index.html lays one
   page over the app before any of it has loaded (window.__votOpening): the splash, and as soon as they come (a few KB,
   tools/first-words.mjs) the words themselves. It goes when the app stands on them. This file is the app's side of it:

     openingUp        it is there (a landing then scrolls at once, and pushes no history entry: Back goes back to
                      the chat the link came from)
     whenOpened       run this when it has gone (at once where there is none)
     whenLineFree     run this when nothing he came for is still on its way: what fetches a lot behind him starts here,
                      and one that fetches many files asks again before each
     whenAway         run this once the tab is in the back (at once where it is)
     whenSeen         run this once he looks at the tab (at once where he does)
     lineTaken        a recording he asked for is on its way
     landOpening      the app is on its way to the words: when it stands on them, bring it to the line he is reading
                      and take the page away
     failOpening      it says what went wrong, with one button: in its place, or under the words where they show
     closeOpening     take it away now
     settleAddress    what the address says once it has gone
     linkAgain        the app's own reload opens the link's words again
     leaveAddress     the app's own reload does not come back to this page

   Without the page (an ordinary open, the installed app handed a link while it runs) every one of them does nothing
   or runs at once. One object on the window, because each bundle has its own copy of this module.
   ═══════════════════════════════════════════════════════════════════════ */

/** The longest wait for a landing that never announces itself (a link to a block a later edition no longer has). */
const LAND_MS = 2500;
const LOOK_MS = 30;
/** How often a download that waits for the line looks again. */
const LINE_LOOK_MS = 500;
/** Words he is reading are changed for the app's only while they stand still: no finger on them, no scroll for this long. */
const STILL_MS = 260;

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
 * EVERY FIRST VISIT: THE LETTERS BEFORE THE LIBRARY (12-23). On a slow line "Begin reading" showed "Loading…" for 40
 * seconds: the offline copy of the whole library, pictures and all, was coming by the line his first letter needed. So
 * once the app itself is in, a page with no worker behind it asks for the letters (what he reads next, and the worker
 * keeps that same copy), and what fetches a lot waits until they are here or will not come. With a worker, or in the
 * phone app, the library is on the phone and nothing waits.
 * A RECORDING HE ASKED FOR COMES FIRST TOO (12-24), worker or not: with the library, the search and the worker's own
 * copy beside it, a letter spoke 99 to 134 s after his tap on a 1.5 Mbit/s line, against 33 s by itself.
 * @param {() => void} fn @param {any} [win]
 */
export function whenLineFree(fn, win = _win()) {
  let done = false, stay = () => {};
  const go = () => {
    if (done) return;
    if (lineTaken(win)) { setTimeout(go, LINE_LOOK_MS); return; }
    done = true;
    stay();
    fn();
  };
  whenLettersHere(go, win);
  if (!done) stay = whenAway(go, win);
}

/**
 * IN A TAB IN THE BACK NOBODY WAITS FOR THE LINE (Corbin 2027-01-01: "even if left in a back/unopened tab for many days"). The browser
 * draws no frame of such a tab, so the page over the app never went and the worker was never asked for: a link opened in a tab of its own,
 * looked at days later with no connection, was the browser's error page. And the tab may be put to sleep or thrown out at any time: what
 * it needs by then comes now.
 * @param {() => void} fn run once @param {any} [win] @returns {() => void} not any more
 */
export function whenAway(fn, win = _win()) {
  const doc = win && win.document;
  if (!doc || !doc.addEventListener) return () => {};
  const off = () => doc.removeEventListener('visibilitychange', look);
  const look = () => { if (doc.visibilityState === 'hidden') { off(); fn(); } };
  doc.addEventListener('visibilitychange', look);
  look();
  return off;
}

/** What is made for his eyes alone, and holds much memory: a phone that runs short ends the largest pages in the back first.
 *  @param {() => void} fn run once he looks at the tab @param {any} [win] */
export function whenSeen(fn, win = _win()) {
  const doc = win && win.document;
  if (!doc || !doc.addEventListener || doc.visibilityState !== 'hidden') { fn(); return; }
  const look = () => { if (doc.visibilityState !== 'hidden') { doc.removeEventListener('visibilitychange', look); fn(); } };
  doc.addEventListener('visibilitychange', look);
}

/** @param {any} [win] @returns {boolean} a recording he asked for is on its way and needs the line (AudioPlayer.needsLine) */
export function lineTaken(win = _win()) {
  const player = win && win.AudioPlayer;
  return !!(player && player.needsLine && player.needsLine());
}

/** @param {() => void} fn @param {any} win */
function whenLettersHere(fn, win) {
  whenOpened(() => {
    const sw = win.navigator.serviceWorker;
    const letters = win.__votCorpus;
    const here = (sw && sw.controller) || (win.PlatformBridge && win.PlatformBridge.isAndroid);
    if (here || !letters || letters.loaded || letters.error || typeof win.__loadVotCorpus !== 'function') { fn(); return; }
    const go = () => { win.__loadVotCorpus().then(fn, fn); };
    if (win.document.readyState === 'complete') go(); else win.addEventListener('load', go, { once: true });
  }, win);
}

/** What the address asked for as the app came up, as a link's "?" says it: a page's own name asks for that page (index.html's head).
 *  @param {any} [win] @returns {string} */
export function askedFor(win = _win()) { return win.__votAsk || (win.location && win.location.search) || ''; }

/** The app's own address, which names no page and asks for no words. @param {any} [win] */
export function plainAddress(win = _win()) { return new URL(win.location.href).pathname.replace(/\/[\w-]+$/, '/'); }

/** A page is asked for by its name (utils/page-names.js), as if by a link: a new document, for the entries under this one belong to the old.
 *  @param {any} win @param {string} name @param {string} at the place on it, or '' */
export function askForPage(win, name, at) { win.location.replace(plainAddress(win) + '?page=' + name + (at && '#' + at)); }

/** What stands after the "#" of the address was changed by hand: no Back of his, but that place asked for.
 *  @param {any} win @param {any} state the entry's own @returns {boolean} */
export function placeTyped(win, state) {
  const { pathname, hash } = win.location, name = pathname.slice(pathname.lastIndexOf('/') + 1);
  if (state || !hash) return false;
  if (/^[\w-]+$/.test(name)) askForPage(win, name, hash.slice(1));
  return true;
}

/**
 * The address of a link that opened keeps naming the words while he is on their page: "Open in Chrome" in the browser
 * inside a chat app (it cannot install or keep anything itself), a bookmark and the browser's own Share all hand on the
 * address, and a plain one opened the Welcome page in their place. It is marked as opened, so a reload goes back to
 * where he was reading (index.html's head takes it off first), and his next page has the plain address
 * (use-history-sync.js). With no page over the app the address is plain at once. @param {any} [win]
 */
export function settleAddress(win = _win()) {
  const up = openingUp(win);
  whenOpened(() => {
    try { win.history.replaceState(win.history.state || {}, '', up ? undefined : plainAddress(win)); } catch (_e) { /* an address we cannot rewrite still opens the words */ }
  }, win);
}

/**
 * The app loads itself again, not he: where the address still names the link's words they open once more. The mark goes, and
 * what waits for the page over the app, which would set it again before the reload comes. (A page's own address needs none of
 * this: loaded again, it is that page.) @param {any} [win]
 */
export function linkAgain(win = _win()) {
  const o = cover(win);
  if (o) o.after.length = 0;
  if (!/[?&](p|songs|garden|plan|page)=/.test(askedFor(win))) return;
  try { win.history.replaceState(null, ''); } catch (_e) { /* no history: the app opens where he was */ }
}

/** The app loads itself again and is not to come back to this page: one that keeps failing, or another library in the place of his.
 *  @param {any} [win] */
export function leaveAddress(win = _win()) {
  try { win.history.replaceState(win.history.state, '', plainAddress(win)); } catch (_e) { /* no history: no address either */ }
}

/** The page being read, over the app's own copy of it: put the app's at the same line. @param {any} o @param {any} doc */
function sameLine(o, doc) {
  const app = doc.querySelector('#root .pager-page.is-active .screen-scroll');
  if (!app) return;
  app.querySelectorAll('[data-led-to]').forEach((e) => e.setAttribute('data-led-to', 'still'));   // its line is drawn already
  // The first block that begins on the screen; where one fills it, that one.
  const box = o.words.getBoundingClientRect();
  let line = /** @type {any} */ (null), at = 0;
  for (const b of o.words.querySelectorAll('[data-k]')) {
    const r = b.getBoundingClientRect();
    if (r.bottom <= box.top + 1) continue;
    if (line && r.top > box.top + o.words.clientHeight * 0.7) break;
    line = b; at = r.top;
    if (r.top >= box.top) break;
  }
  const same = line && app.querySelector('[data-hl-key="' + line.getAttribute('data-k') + '"]');
  if (same) app.scrollTop += same.getBoundingClientRect().top - at;
}

/**
 * Take the page away two frames after the app has announced its landing (utils/scroll-place.js), so what shows is the
 * words in their place and never the way there. Where he is already reading them, the change waits until they stand
 * still, and the app comes in at the same line. A page as a whole (`whole`) announces none: it is there as soon as it is drawn.
 * @param {any} [win] @param {boolean} [whole]
 */
export function landOpening(win = _win(), whole = false) {
  const o = cover(win);
  if (!o) return;
  const doc = win.document;
  const t0 = Date.now();
  let landed = whole ? t0 : 0;
  const onLand = () => { landed = Date.now(); };
  doc.addEventListener('vot:landing', onLand, true);
  const still = () => {
    const sel = win.getSelection && win.getSelection();
    return !o.held && Date.now() - Math.max(o.moved, landed) > STILL_MS && !(sel && !sel.isCollapsed);
  };
  const look = () => {
    if (!o.el) { doc.removeEventListener('vot:landing', onLand, true); return; }
    const here = landed || Date.now() - t0 > LAND_MS;
    if (here && !o.words) o.landed = true;   // words still on their way are not wanted any more
    if (!here || (o.words && !still())) { win.setTimeout(look, LOOK_MS); return; }
    doc.removeEventListener('vot:landing', onLand, true);
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
      if (o.words && !still()) { look(); return; }
      if (o.words) sameLine(o, doc);
      closeOpening(win);
    }));
  };
  look();
}

/**
 * The words will not come: the page says so (`under`: what it says where he has them already, and only the app is
 * missing). False where there is no such page.
 * @param {{ text: string, under?: string, button: string, onTap: () => void }} say @param {any} [win]
 */
export function failOpening(say, win = _win()) {
  const o = cover(win);
  if (!o) return false;
  o.say(say.text, say.button, say.onTap, say.under);
  return true;
}
