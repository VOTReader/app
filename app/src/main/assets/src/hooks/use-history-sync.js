/* useHistorySync: an entry in the browser's history for each step in the app, so that the browser's Back has something
   to take. In bundle-b.

   The app's own stack is the truth. An entry holds its number and nothing else ({ n }): popstate (useAndroidBack) calls
   handleAndroidBack and restores nothing from it. The number only tells Forward, which does nothing, from Back.

   - suppressNextHistoryPush() before a navigation that is a Back (popstate), noteOwnBack() for the app's own Back: the
   next run of the effect then pushes nothing, or Back would need two presses.
   - window.__historyReady, set after the first mount: Firefox fires a popstate while loading.

   The key's fields are the tab's place. Add one only for what is a step of its own, never for what changes within a
   screen. Nothing of this in the phone app, whose Back comes through window.handleAndroidBack. */

import { disarm as _disarmRootExit } from '../utils/root-exit-toast.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { askedFor, openingUp, plainAddress, whenOpened } from '../utils/opening.js';
import { modalRegistry } from './use-modal-registry.js';

// The next run of the effect reads and clears it. 'own': set by noteOwnBack().
let _suppressNextPush = /** @type {boolean | 'own'} */ (false);

// Entries pushed above the page's own that no popstate has used: without one, the browser's Back leaves the app. A
// count, for history.length also holds what lies ahead and before the app. A reload starts it at 0: too many entries
// cost presses at Home, never an exit.
let _ownEntries = 0;
let _bootSeeded = false;
// The page a link opened the app on: Back from it goes back to the chat, so it needs no entry of ours.
let _opened = '';
// The page he is on, and its key.
let _screen = /** @type {string | null | undefined} */ (null), _key = '', _heard = false;
// How many pages deep he is inside the screen (use-inner-back).
let _inner = 0;
// The app itself is stepping back over an entry (noteOwnBack): the popstate that comes of it is no Back to answer.
let _stepping = false;

// The number of the entry the page stands on. The page's own first entry, and any an earlier version pushed, has none: 0.
let _at = 0;
/** @param {any} state @returns {number} */
const _numberOf = (state) => (state && state.n) || 0;

/**
 * Push nothing for the next navigation: call it right BEFORE one that is a Back. When handleAndroidBack then returns
 * "false" nothing changes and no effect runs, so the caller MUST call clearSuppressNextHistoryPush(), or the next real
 * step is swallowed.
 * @returns {void}
 */
export function suppressNextHistoryPush() {
  _suppressNextPush = true;
}

/**
 * For a Back that is not the browser's (the pill, the bar's): its entry is still there, so the effect steps back over it.
 * @returns {void}
 */
export function noteOwnBack() {
  _suppressNextPush = _suppressNextPush || 'own';   // popstate's Back router runs the pill's own Back: its entry is used
}

/**
 * Only when the suppressed navigation did not come (see above).
 * @returns {void}
 */
export function clearSuppressNextHistoryPush() {
  _suppressNextPush = false;
}

/**
 * Read by popstate right after handleAndroidBack: where only a sheet or a level closed, that cleared it itself, and the
 * screen stayed.
 * @returns {boolean}
 */
export function isHistoryPushSuppressed() {
  return !!_suppressNextPush;
}

/**
 * One numbered entry. False where pushState is blocked (an iframe's sandbox): the app works on.
 * @returns {boolean}
 */
export function pushHistoryEntry() {
  try {
    // The entry a link opened keeps the link's address (settleAddress); every later one has the app's plain one.
    const link = /[?&](p|songs|garden|plan|page)=/.test(askedFor());
    // Without the link in it: a reload after a Back would go to its words again. Not where the app was in this window
    // already, for the page below is then one of its own.
    if (link && !history.state) history.replaceState({ n: _at }, '', plainAddress());
    history.pushState({ n: _at + 1 }, '', link ? plainAddress() : '');
  } catch (_e) {
    return false;
  }
  _at++;
  _ownEntries++;
  return true;
}

/**
 * Back over one of its entries, or forward onto one.
 * @param {any} state  the entry's own (event.state)
 * @returns {boolean} true: it was the browser's Forward or the app's own step back, neither the app's to answer
 */
export function noteHistoryPop(state) {
  const n = _numberOf(state), on = n - _at, own = _stepping && on >= 0;
  _stepping = own && on > 0;   // two steps at once may come as one popstate or as two
  if (own) return true;
  _at = n;
  _ownEntries = Math.max(0, _ownEntries + (on || -1));   // no number: an earlier version's entry
  return on > 0;
}

/**
 * A Back that leaves the reader on `screen` with no entry gets one, so that the next reaches the app. Not at Home,
 * where Back leads out.
 * @param {string | null | undefined} screen
 * @returns {void}
 */
export function keepBackEntry(screen) {
  if (PlatformBridge.isAndroid || !screen || screen === 'home' || _onLinksPage() || _ownEntries > 0) return;
  pushHistoryEntry();
}

/** @returns {boolean} he is on the page a link opened the app on */
const _onLinksPage = () => !!_opened && _key === _opened;

/**
 * A Back has come down to the entry of the page a link opened, and nothing is open over it or in it: it is the way back to the chat.
 *
 * @returns {boolean}
 */
export function backLeadsOut() {
  return _onLinksPage() && !_ownEntries && !window.__screenBack && !modalRegistry.isAnyOpen();
}

/** Chrome on an Android phone: use-back-watch.js hears its Back over an open layer, no entry used. @returns {boolean} */
export function backIsWatched() {
  return typeof /** @type {any} */ (window).CloseWatcher === 'function' && /Android/i.test(navigator.userAgent);
}

/**
 * In every other browser a menu, card or sheet has an entry for the Back that closes it, or that Back would leave the
 * app or use up the page's.
 */
export function keepLayerEntries() {
  if (!window.__historyReady || !_screen || openingUp() || backIsWatched()) return;
  const layers = modalRegistry.openIds().length, page = _screen === 'home' || _onLinksPage() ? 0 : 1;
  if (layers) while (_ownEntries < layers + _inner + page && pushHistoryEntry());
}

/**
 * A page within the screen (a group of Settings, a plan's Pace) is a step of its own. On a link's page one left by its
 * arrow has its entry still.
 * @param {number} depth  how many deep he is now
 * @param {boolean} opened  he has just gone one deeper
 * @returns {void}
 */
export function noteInner(depth, opened) {
  _inner = depth;
  if (!opened || PlatformBridge.isAndroid || !window.__historyReady || openingUp()) return;
  if (!_onLinksPage() || _ownEntries < depth) pushHistoryEntry();
}

/**
 * Does Back at Home lead out: to the page before the app, or out of it on an Android phone? On an iPhone's Home Screen
 * neither. Asked right after a push, when nothing lies ahead.
 * @returns {boolean}
 */
export function hasWayOut() {
  return /Android/i.test(navigator.userAgent) || history.length - 1 > _at;
}

/**
 * Out, over every entry the app has here. Chrome's own Back does that by itself; Safari's took them one by one (12-27).
 *
 * @returns {void}
 */
export function leaveApp() {
  history.go(-1 - _at);
}

/**
 * Is the page before this one the app too? A link may open in the window the installed app has already. (Safari before
 * 26.2 does not tell.) @returns {boolean}
 */
function appIsBehind() {
  const nav = /** @type {any} */ (window).navigation;
  return !!(nav && nav.currentEntry && nav.currentEntry.index > 0);
}

/** Test seam: forget the page's entry count and number, boot seed and flag. @returns {void} */
export function _resetHistoryEntries() {
  _suppressNextPush = _bootSeeded = _stepping = false;
  _ownEntries = _at = _inner = 0;
  _opened = _key = '';
  _screen = null;
}

/**
 * See above.
 * @param {{
 * screen: any,
 * bookId: any,
 * chapterNum: any,
 * letterId: any,
 * studyId: any,
 * studyChapterId: any,
 * genreId: any,
 * gardenPage: any,
 * journalEntryId?: any,
 * inPage?: number,
 * }} navKey
 * @returns {void}
 */
export function useHistorySync({
  screen, bookId, chapterNum, letterId, studyId, studyChapterId, genreId, gardenPage, journalEntryId = null, inPage = 0,
}) {
  // The last key; null before the first run. Compared, for StrictMode runs the effect twice.
  const lastKeyRef = React.useRef(null);
  React.useEffect(() => {
    // MainActivity handles Back there.
    if (PlatformBridge.isAndroid) return;
    if (typeof history === 'undefined' || typeof history.pushState !== 'function') return;

    // journalEntryId: from one entry to another the screen stays the same. inPage and a page inside Songs: each has a
    // Back of its own.
    const key = `${screen}|${bookId}|${chapterNum}|${letterId}|${studyId}|${studyChapterId}|${genreId}|${gardenPage}|${journalEntryId}|${inPage}`;

    _screen = screen;
    _key = key;
    if (!_heard) {
      _heard = true;
      modalRegistry.subscribe(keepLayerEntries);
    }

    if (lastKeyRef.current === null) {
      // The first run: the page has its entry already.
      lastKeyRef.current = key;
      _at = _numberOf(history.state);   // loaded again in the middle of its entries
      window.__historyReady = true;
      // Started on a restored screen the page's own entry is the only one, and the first Back would leave the app: one
      // more, once. Not where a link opened it: Back goes where that came from.
      if (!_bootSeeded && screen && screen !== 'home' && !openingUp()) {
        _bootSeeded = true;
        pushHistoryEntry();
      } else if (!_bootSeeded && openingUp()) {
        if (appIsBehind()) {
          _bootSeeded = true;
          whenOpened(pushHistoryEntry);
        } else _opened = key;
      }
      return;
    }

    if (lastKeyRef.current === key) {
      // Same key as last commit — StrictMode re-invocation, or a
      // re-render that didn't actually change the watched deps. No-op.
      return;
    }

    lastKeyRef.current = key;
    if (openingUp()) {   // the app going to the link's words, under the opening page: the page's own entry is theirs
      _opened = _opened && key;
      return;
    }

    if (_suppressNextPush) {
      // A Back pushes nothing, but where it lands with no entry left it adds the one its Back needs.
      const own = _suppressNextPush === 'own', needs = key === _opened ? 0 : 1;
      _suppressNextPush = false;
      if (own && _ownEntries > needs) {
        _ownEntries--;
        _at--;
        _stepping = true;
        history.back();
      } else if (needs) keepBackEntry(screen);
      return;
    }

    // A step forward: a Back at Home before it no longer counts toward leaving (root-exit-toast.js).
    _disarmRootExit();

    // Blocked pushState does no harm.
    pushHistoryEntry();
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, genreId, gardenPage, journalEntryId, inPage]);
}
