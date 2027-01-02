// @ts-check
/* use-page-address: the browser's address names the page he is on (Corbin 12-29, utils/page-names.js).

   Every page he comes to puts its name in the address of its own entry (use-history-sync.js has made it), so the address bar, a
   bookmark, the browser's own Share and its list of past pages name the page. Where he is on it (#16) is written when he turns to the
   browser, to its address bar or another window: the browser lists every address a page ever had as a page of its own, so one that
   followed him down a letter filled that list. Once the passage is off the screen the address is the page's alone again.

   NOT YET, and the address stays as it is:
     while a link opens (utils/opening.js): a reload then asks for its words again;
     for the moment Cloudflare's script runs (index.html's end): it hears that somebody came, never what he reads;
     where nothing would answer to a name: a local server without the app's worker. The phone app has no address;
     while the tour shows its pages, which are nobody's place (app.jsx);
     on a start the browser has just emptied, until the library is judged: the app may put it back and load again (data-safety.js).
   A link that carried words, or a card of the Scripture Web, a song, a plan, keeps its address while he is at them: that opens
   more than the page's name does.

   A page loaded again is the page its address names. The app comes back to where he was last, in whichever window of the browser that
   was; index.html's head says what this one's address was (__votPage), and where the two differ the address is right.
   It knows one by the state of its entry. Safari, once it was ended, gives its tabs back without one, and every return to a page
   was the opening of a link, the gold line beside a verse nobody had sent him: there it knows the address he left (vot-at). */

import { askOfPage, pageKeyBase, pageName, placeOfKeyIn } from '../utils/page-names.js';
import { askForPage, askedFor, whenOpened } from '../utils/opening.js';
import { PlatformBridge } from '../utils/platform-bridge.js';

/** A link that opens more than a page and a place on it. */
const MORE = /[?&](r|web|song|plan)=/;
/** How far down the page the passage stands that he is at: a link brings its own to the middle. */
const EYE = 0.35;
const STILL_MS = 700;
/** After the browser's Back, until the app has done what Back does (use-document-title.js waits as long). */
const BACK_MS = 100;

const _win = () => /** @type {any} */ (window);
/** Where the app is on its host: "/app/". @param {any} win @returns {string} */
const folder = (win) => win.location.pathname.replace(/[^/]*$/, '');

/** The key of the passage the address asked for as the app came up, until its page is named: where his last page lies under the link's, the entry
 *  that shows it is another than the one that asked (use-history-sync.js). */
let _asked = '';

/** A page for reading asked for by its name is asked for as a link to it does, which the two that open links know (use-shared-passage-link.js,
 *  use-shared-songs-link.js). Any other page has a door of its own: __openPage. @param {any} win */
function askAsLink(win) {
  const [search, at] = (win.__votAsk || win.location.search + win.location.hash).split('#'), page = new URLSearchParams(search).get('page');
  const ask = page && !/[?&](p|songs|garden|plan)=/.test(search) && askOfPage(page, at || '');
  if (ask && ask.search) {
    const up = win.__votOpening;
    if (up) up.kind = ask.search.slice(1).split('=')[0];
    win.__votAsk = ask.search;
  }
  const q = new URLSearchParams(askedFor(win));
  _asked = q.get('page') ? '' : q.get('p') || _asked;   // `page` beside it: the page as a whole
}

/** May the address name the page, and would the name find it again? @param {any} win */
const named = (win) => !win.__votHush && !!((win.navigator.serviceWorker && win.navigator.serviceWorker.controller) || win.location.hostname === 'votreader.github.io');
/** @param {any} win @param {() => void} fn */
function whenNamed(win, fn) {
  if (win.__votHush) win.addEventListener('vot:names', () => whenNamed(win, fn), { once: true }); else if (named(win)) fn();
}

let _judged = false;
/** @param {any} win @param {() => void} fn */
function whenJudged(win, fn) {
  const safety = win.DataSafety;   // bundle-b's
  if (_judged || !safety || !safety.freshDatabase()) { fn(); return; }
  safety.whenJudged().then((/** @type {string} */ verdict) => { if (verdict === 'restored') return; _judged = true; fn(); });   // (put back: the page is on its way out)
}

/** @param {any} win @param {string} name @param {string} [at] left out: a place that stands there stays */
function put(win, name, at) {
  const { pathname, search, hash } = win.location, page = folder(win) + name;
  // Safari takes a hundred in half a minute; one it refuses is written with the next page.
  if (pathname + search !== page || !win.history.state || (at !== undefined && hash !== (at && '#' + at))) {   // (its entry marked, or a reload asks for it again)
    try { win.history.replaceState(win.history.state || { n: 0 }, '', page + (at === undefined && pathname + search === page ? hash : at ? '#' + at : '')); } catch (_e) { /* a page that may not rewrite its address */ }
  }
  try { win.localStorage.setItem('vot-at', win.location.pathname.slice(folder(win).length) + win.location.search + win.location.hash); } catch (_e) { /* no storage */ }
}

/** @param {any} win @returns {Element | null} */
const onScreen = (win) => win.document.querySelector('#root .pager-page.is-active .screen-scroll') || win.document.querySelector('#root .screen-scroll');

/** The passages of the page on screen, down the page: [what its address calls it, where it stands]. @param {string} base @param {Element} page */
function* passages(base, page) {
  for (const el of page.querySelectorAll('[data-hl-key^="' + base + ':"]:not(.is-beside *)')) {
    const at = placeOfKeyIn(el.getAttribute('data-hl-key') || '', base), r = at ? el.getBoundingClientRect() : null;
    if (r && r.height) yield /** @type {[string, DOMRect]} */ ([at, r]);   // no height: in a card that is shut
  }
}

/** The passage he is at; '' at the top of the page, or where it has none. @param {any} win @param {string} base */
function placeNow(win, base) {
  const page = base && onScreen(win);
  if (!page) return '';
  const box = page.getBoundingClientRect();
  let here = '';
  for (const [at, r] of passages(base, page)) {
    if (!here && r.bottom > box.top) return '';   // the first of them still shows
    if (here && r.top > box.top + box.height * EYE) break;
    here = at;
  }
  return here;
}

/** Is that passage on the screen? @param {any} win @param {string} base @param {string} at */
function shows(win, base, at) {
  const page = base && at && onScreen(win), box = page && page.getBoundingClientRect();
  if (!page || !box) return false;
  for (const [a, r] of passages(base, page)) if (a === at && r.bottom > box.top && r.top < box.bottom) return true;
  return false;
}

/** The place on this page that the address asked for, once: '' for another page, or for a page as a whole. @param {string} base */
function placeAsked(base) {
  const at = base && placeOfKeyIn(_asked, base);
  if (at) _asked = '';
  return at;
}

/** The page the address named that he loaded again: said once. @param {any} win @returns {[string, string]} its name, the place on it */
function loadedAgain(win) {
  const [name, at] = String(win.__votPage || '').split('#');
  win.__votPage = '';
  return [name, at || ''];
}

/** @param {any} nav the active tab's fields, null while they are not his @param {any} [win] @returns {void} */
export function usePageAddress(nav, win = _win()) {
  const final = React.useRef(/** @type {boolean | null} */ (null));
  if (final.current === null) {
    final.current = !(typeof appWillBeReplaced === 'function' && appWillBeReplaced());   // bundle-b's (HydrationGate.jsx): an App before every store is in shows no page of his yet
    askAsLink(win);   // before the links are opened: that is an effect of this mount
  }
  const name = pageName(nav), base = pageKeyBase(nav);
  React.useEffect(() => {
    if (!final.current || PlatformBridge.isAndroid) return undefined;
    let left = false, on = false, timer = 0;
    const live = () => on && !left && !win.__votHush;
    /** The link he came by still says more than the page's name would. */
    const linked = () => MORE.test(win.location.search);
    /** @param {string} [at] */
    const say = (at) => put(win, name || '', at);
    whenOpened(() => { if (!left) win.__votAsk = ''; }, win);   // the app stands on it
    whenOpened(() => whenNamed(win, () => whenJudged(win, () => {
      if (left || name === null) return;
      const [was, at] = loadedAgain(win);
      if (was && was !== name.split('?')[0] && askOfPage(was)) { askForPage(win, was, at); return; }
      on = true;
      const asked = placeAsked(base);
      if (!linked()) say(was ? at : asked);
    })), win);
    const onBlur = () => {
      // An installed app shows no address: only what its page is called.
      if (!live() || !win.matchMedia('(display-mode: browser)').matches) return;
      const p = new URLSearchParams(win.location.search).get('p') || '';
      if (!linked() || (base && !shows(win, base, placeOfKeyIn(p, base)))) say(placeNow(win, base));   // else he is still at what he was sent
    };
    const onScroll = () => {
      if (!win.location.hash) return;
      clearTimeout(timer);
      timer = win.setTimeout(() => { if (live() && win.location.hash && !shows(win, base, win.location.hash.slice(1))) say(''); }, STILL_MS);
    };
    const onPop = () => { win.setTimeout(() => { if (live() && !linked()) say(); }, BACK_MS); };
    win.addEventListener('blur', onBlur);
    win.addEventListener('popstate', onPop);
    win.document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      left = true;
      clearTimeout(timer);
      win.removeEventListener('blur', onBlur);
      win.removeEventListener('popstate', onPop);
      win.document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [name, base, win]);
}
