/* ===================================================================
   useSharedPassageLink — open the passage a shared link names (A8, 2026-09-22)
   ===================================================================
   Global-scope module. Bundled into dist/bundle-b.js; App() calls it once,
   right after useNavigateToLink.

   A shared link is PUBLIC_APP_URL?p=<public key> (utils/passage-link.js).
   On the first render: read ?p=, see that a reload or Back does not replay it
   (settleAddress), load the corpus that can resolve the key, and hand
   navigateToLink a silent jump. Letters need the VOT corpus (and the Bible
   studies, whose chapters share as letter keys) before their screen is known
   (findEntryContext); a Bible key is checked against BOOKS
   so a link to a book or chapter that does not exist opens nothing. A key
   that resolves to nothing leaves the reader where the app restored them.
   Opened by a link, the app lies under one page until it stands on the words
   (utils/opening.js, 12-22): that page says it when they cannot be had, and a
   reload half way through a slow load asks for them again. The toasts are for a key handed to an app
   that is already open.
   =================================================================== */

import { sharedPassageKey, sharedPassageWords, publicPassageKey } from '../utils/passage-link.js';
import { showToast } from '../utils/toast.js';
import { askedFor, openingUp, settleAddress, landOpening, failOpening, closeOpening } from '../utils/opening.js';
import { appWillBeReplaced } from '../components/HydrationGate.jsx';
import { pageKeyOf } from '../utils/hl-keys.js';

/* buildSourceEndpoint by its global (bundle-d's, as App is): imported here, nav-index.js would bring a second copy of
   translations.js and its state into bundle-b (tools/check-bundle-state.js). */

/** @returns {any} */
function books() { return (typeof BOOKS !== 'undefined') ? BOOKS : null; }

/* W41: on a slow start HydrationGate lets App in before every store has loaded and
   remounts it as the late ones land. A jump made by a mount that is then replaced is
   lost with it (an App over an unloaded vot-state writes nothing at all), and the key
   was already off the address. So the key is parked here, in module scope, which
   outlives remounts: every mount opens a parked key (the stores may never load, so
   the first one opens it too), and only a FINAL mount, one the gate will not
   replace, clears the park once its jump is made or the key proves to open
   nothing. Whether a mount is final is the gate's own decision, read at the
   mount's first render (useSharedPassageLink): a store that lands after the gate
   decided, even before App rendered or its effect ran, is still remounted for. */
/** @type {string | null} */
let _parkedSharedKey = null;
/** The words picked in it, parked with it. @type {import('../utils/passage-link.js').SentWords | null} */
let _parkedSharedWords = null;
/** &web= with it: the words' card on the Scripture Web, not their page (utils/scripture-web/web-link.js): which card,
 * and a passage's verses. @type {any[]} */
let _web = [];
/** &page= with it: the page's own address, which names no words of it: it opens at its top, with no line beside them. */
let _whole = false;

/** Tests only: forget a parked key. */
export function _resetSharedPassagePark() { _parkedSharedKey = null; _parkedSharedWords = null; _whole = false; }

/**
 * @param {any} win   window (injected for the tests)
 * @param {(endpoint: any, meta?: any) => void} navigateToLink
 * @param {boolean} [final]  W41: this mount is not going to be replaced (default: assume so)
 * @returns {string | null} the key it is opening, or null
 */
export function openSharedPassage(win, navigateToLink, final = true) {
  const asked = askedFor(win), key = sharedPassageKey(asked);
  if (!key) {
    // W41: a mount after one that was replaced: the key it parked.
    const parked = _parkedSharedKey;
    if (parked) openKey(win, parked, navigateToLink, final);
    else if (openingUp(win, 'p')) { settleAddress(win); notFound(win); }   // a link cut short on its way
    return parked;
  }
  _web = /[?&]web=(verse|chapter)(?:s(?::|%3A)(\d+))?(?:&|$)/i.exec(asked) || [];
  _whole = /[?&]page=/.test(asked);
  _parkedSharedWords = sharedPassageWords(asked);
  settleAddress(win);
  _parkedSharedKey = key;
  openKey(win, key, navigateToLink, final);
  return key;
}

/** The opening page says the link names nothing here. @param {any} win @returns {boolean} false: there is no such page */
function notFound(win) {
  return failOpening({
    text: 'Couldn’t find the words this link points to. Part of the link may be missing.',
    button: 'Open VOTReader',
    onTap: () => closeOpening(win),
  }, win);
}

/**
 * Load the corpus that can resolve a public key, then jump there silently.
 * @param {any} win @param {string} key @param {(endpoint: any, meta?: any) => void} navigateToLink
 * @param {boolean} final  W41: a final mount clears the park once the key is settled
 */
function openKey(win, key, navigateToLink, final) {
  const kind = key.split(':')[0];
  // n6-03: a first visit's first screen is the About welcome, and the corpus
  // can take seconds: say at once what is coming, and say it if it cannot.
  const toast = typeof win.showToast === 'function' ? win.showToast : showToast;
  /** @param {string} text @param {number} ms */
  const say = (text, ms) => {
    try { toast({ id: 'vot-toast-shared', className: 'vot-toast', text, durationMs: ms }); } catch (_e) { /* a toast never blocks the jump */ }
  };
  if (!openingUp(win)) say('Opening the shared words…', 4000);
  const settled = () => { if (final && _parkedSharedKey === key) _parkedSharedKey = null; };   // W41: by a mount nothing replaces
  const closeSoon = () => win.requestAnimationFrame(() => win.requestAnimationFrame(() => closeOpening(win)));   // when the app has drawn where it went
  const go = () => {
    const ep = buildSourceEndpoint(key, null, null, null, null);
    let ok = !!ep;
    if (ep && ep.type === 'bible') {
      const b = books();
      const book = b && b[ep.bookId];
      ok = !!book && (book.chapters || []).some((c) => c && c.num === ep.chapter);
    } else if (ep && ep.type !== 'study' && !ep.screen) {
      ok = false;
    }
    settled();
    if (!ok) { if (!notFound(win)) say('Couldn’t find the words this link points to.', 4000); return; }
    const [, bookId, chapter, verse] = key.split(':');
    if (_web[1] && kind === 'bible' && win.__openScriptureWeb
      && win.__openScriptureWeb(_web[1] === 'verse' ? { verse: { bookId, chapter: +chapter, verse: +verse, verseEnd: _web[2] && +verse + +_web[2] - 1 } } : { book: bookId, chapter: +chapter })) {
      closeSoon();
      return;
    }
    // U07.6: mark the passage a friend sent, and light the words themselves. The Bible's chapter does both by its verse
    // anchor; any other passage asks the scroll that finds its block to (use-dom-annotation-sync).
    const sent = _parkedSharedWords;
    if (_whole && ep) Object.assign(ep, { verse: null, key: pageKeyOf(key) });   // where he left off, or its top, as every page opens
    else if (ep && ep.type !== 'bible' && win.navHandoff) {
      win.navHandoff.set('pendingScrollFlash', ep.key || key);
      win.navHandoff.set('pendingScrollRange', sent);
    } else if (ep && sent && typeof TRANSLATION_OPTIONS !== 'undefined' && TRANSLATION_OPTIONS.some((/** @type {any} */ o) => o.id === sent.ed)) {
      ep.sent = { ...sent, key };
      if (sent.endKey) ep.verseEnd = +sent.endKey.split(':')[3];
    }
    landOpening(win, _whole);
    navigateToLink(ep, { silent: true });
  };
  const load = kind === 'bible' ? win.__loadBibleCorpus
    : kind === 'study' ? win.__loadMatthewCorpus
      : win.__loadVotCorpus;
  // n6-01: a Bible or Letter Study chapter shares as letter:<study>-ch<N>:<n>, and findEntryContext knows study chapters
  // only once the studies are in. Only such a key waits for them (12-22): they are 975 KB, and every link to a letter
  // waited 9 s for them on a slow line.
  // An answer's words are a file of their own as well: the page over the app went without them, so "Loading…" stood for the
  // words he was reading, and then the link's first line for his own (2026-12-27).
  const restToo = () => {
    const ep = kind === 'letter' || kind === 'wtlb' ? buildSourceEndpoint(key, null, null, null, null) : null;
    const rest = ep && ep.screen ? ep.screen === 'answers-entry' && openingUp(win) && win.__loadAnswersCorpus
      : /^letter:[^:]+-ch\d+:/.test(key) && win.loadBibleStudies;
    // false: their file did not come (data/translations.js), which is no word on the link
    return rest ? Promise.resolve(true).then(rest).catch(() => false).then((/** @type {any} */ ok) => { if (ok === false) throw ok; }) : null;
  };
  const ask = (/** @type {boolean} */ again) => {
    Promise.resolve(typeof load === 'function' ? load(again) : null).then(restToo).then(go, (/** @type {any} */ e) => {
      const inside = again && e === false;   // the letters are in, only the studies or the answers will not come: not a page without a way on
      const told = failOpening({
        text: 'Couldn’t load these words. Check your connection.',
        under: 'VOTReader did not finish loading. Check the connection and try again.',   // index.html's mount script says the same
        button: inside ? 'Open VOTReader' : 'Try again',
        onTap: () => {
          if (!inside) { ask(true); return; }
          const part = /^letter:((.+)-ch\d+):/.exec(key);
          const ep = part ? { type: 'study-letter', studyId: part[2], studyChapterId: part[1], key: _whole ? null : key } : buildSourceEndpoint(key, null, null, null, null);
          settled();
          if (!ep || !(part || ep.screen)) { closeOpening(win); return; }
          navigateToLink(ep, { silent: true });   // an answer or a study: its own page says the same, and tries again
          closeSoon();
        },
      }, win);
      if (told) return;
      settled();
      say('Couldn’t load these words. Check your connection, then open the link again.', 6000);
    });
  };
  ask(false);
}

/**
 * n6-15: the installed app opens shared links itself (an App Links VIEW filter,
 * MainActivity + SharedLink.kt). At a cold start it boots index.html?p=<key>
 * (openSharedPassage); when the app is already open it hands the key to the
 * running page here, so nothing reloads (a letter playing keeps playing).
 * True only when the key is a public passage key and is being opened.
 * @param {any} win @param {(endpoint: any, meta?: any) => void} navigateToLink
 * @param {boolean} [final]  W41: the installing mount is not going to be replaced
 */
export function installSharedPassageHook(win, navigateToLink, final = true) {
  win.__votOpenSharedPassage = (/** @type {unknown} */ k) => {
    const key = publicPassageKey(k);
    if (!key) return false;
    _web = [];
    _whole = false;
    _parkedSharedWords = null;   // the installed app hands over the key alone
    _parkedSharedKey = key; // W41: handed to a mount that is then replaced, it outlives it too
    openKey(win, key, navigateToLink, final);
    return true;
  };
}

/**
 * @param {(endpoint: any, meta?: any) => void} navigateToLink  identity-stable (use-navigate-to-link.js)
 * @param {any} [tab]  the tab the words open in: the way back is named after the page it was on, by the name it
 *   remembers (use-tab-title-memo.js): that page's text is often not loaded now, and the arrow said "Back to Letter"
 * @returns {void}
 */
export function useSharedPassageLink(navigateToLink, tab) {
  const tabRef = React.useRef(tab);
  tabRef.current = tab;
  // W41: final = HydrationGate will not replace this mount, as the gate decided
  // when it rendered it (read at the FIRST render, never at effect time).
  const finalRef = React.useRef(/** @type {boolean | null} */ (null));
  if (finalRef.current === null) finalRef.current = !appWillBeReplaced();
  React.useEffect(() => {
    const final = finalRef.current !== false;
    const open = (/** @type {any} */ endpoint, /** @type {any} */ meta) => navigateToLink(endpoint,
      { ...meta, sourceLetterTitle: (tabRef.current && tabRef.current.title) || null });
    installSharedPassageHook(window, open, final);
    openSharedPassage(window, open, final);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at boot; navigateToLink never changes identity
  }, []);
}
