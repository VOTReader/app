/* ═══════════════════════════════════════════════════════════════════════
   useHistorySync — push browser history on every meaningful navigation
   ═══════════════════════════════════════════════════════════════════════
   Global-scope module. Bundled into dist/bundle-b.js.

   THE PROBLEM W1.5(d) NEEDS THIS TO SOLVE:
     Today the app navigates via React state only — no browser history
     entries are created. popstate would never fire because there's
     nothing to pop. The PWA's browser back button becomes inert
     (Chrome's back navigates the browser tab; with empty history that
     means "exit the PWA," silently bypassing the app's nav logic).

   FIX:
     Watch a tuple representing the per-active-tab nav state. On every
     change, push an empty-state history entry. The internal nav stack
     stays the source of truth; the browser history is a parallel
     "events to consume" log that popstate dispatches against.

   OPTION B PUSHSTATE (locked in PLAN.txt + [[root-of-history-pwa]]):
     The state object passed to pushState holds the entry's number and
     nothing else ({ n }). popstate handlers in W1.5(d) do NOT try to
     restore state from event.state — they call handleAndroidBack and let
     the app's internal nav stack do the work. Trade-off: browser
     forward-button is dead (no state to forward into). Matches Android
     behavior (no forward button on phones either). Avoids a second source
     of truth that could disagree with the in-memory tab state. The number
     only tells Forward from Back (12-24): both arrive as a popstate, and
     Forward used to go one page further BACK. Now it does nothing.

   OWNS:
     - A useRef-backed init/idempotency check so the FIRST mount (or
       StrictMode's mount-cleanup-mount cycle) doesn't push a redundant
       entry on top of the bootstrap state.
     - The window.__historyReady flag, set after the first mount-skip,
       used by W1.5(d)'s popstate listener to ignore Firefox's
       popstate-on-load (Firefox fires popstate on initial page load
       per older HTML5 spec; Chrome doesn't). Without this guard,
       handleAndroidBack would fire at boot on Firefox.
     - A module-level _suppressNextPush flag + suppressNextHistoryPush()
       helper for use by W1.5(d); noteOwnBack() for Escape (c) and the
       "Back to ..." pill. Set the flag BEFORE invoking a
       back-induced navigation (popstate or Escape routing through
       handleAndroidBack); the next effect run consumes and clears
       it without pushing. Prevents the "back-button doubles back-stack"
       bug where popstate consumes an entry, handleAndroidBack mutates
       state, the effect fires, and a new pushState restores the
       entry — back navigation now requires two presses.

   DOES NOT OWN:
     - The popstate listener (W1.5(d), in useAndroidBack).
     - The Escape key listener (W1.5(c), in useAndroidBack).
     - The root-of-stack double-tap exit handling (W1.5(d)).
     - Replacement-entry pushes performed by (d)'s root-exit branch —
       those are explicit, not nav-key-triggered.

   PARAMS:
     A nav-key object. Every field is a per-tab nav state slot. When
     any field changes, the effect re-runs and may push. Add new fields
     here ONLY for screen-level transitions; do NOT add sub-screen
     state (tab switches within a screen, scroll position, etc.) or
     the back stack will bloat (rapid taps = many entries = many
     back-presses to return).

   PLATFORM GUARD:
     Skips entirely on Android (PlatformBridge.isAndroid). The
     Android back button is handled by Kotlin's MainActivity routing
     through window.handleAndroidBack; browser history would be
     pointless overhead and could interfere with WebView lifecycle.

   KNOWN UX ROUGH EDGES (documented in PLAN.txt):
     - Rapid navigation = inflated back-stack. Tapping through 10
       screens fast = 10 history entries = 10 back-presses to return.
       Acceptable for W1.5; future polish could replaceState for
       sub-screen state and pushState for meaningful jumps.
     - Forward button is dead under Option B (it changes nothing).
       Matches Android. Polish phase could land Option A if anyone
       misses it.
   ═══════════════════════════════════════════════════════════════════════ */

import { disarm as _disarmRootExit } from '../utils/root-exit-toast.js';
import { PlatformBridge } from '../utils/platform-bridge.js';
import { askedFor, openingUp, plainAddress, whenOpened } from '../utils/opening.js';
import { modalRegistry } from './use-modal-registry.js';

// Module-level suppress flag — set by suppressNextHistoryPush(), consumed
// by the next effect run. Persists across renders intentionally; the
// effect always reads-and-clears in one step so a stale flag can't strand.
// 'own': noteOwnBack() set it.
let _suppressNextPush = /** @type {boolean | 'own'} */ (false);

// W38: entries this page pushed above its own that no popstate has used yet.
// The browser's Back reaches the app only while one is left; at the page's own
// entry it leaves the PWA. A forward nav pushes one, but a boot onto a restored
// screen pushed none and a Back that only closed something used up a screen's,
// so Back left the app from screens deep. A count, not history.length (that
// also holds forward entries and the pages before the app). A reload restarts
// it at 0 with entries behind: a surplus costs presses at Home, never an exit.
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
 * Suppress the NEXT pushState that would otherwise fire from the
 * useHistorySync effect. Call this immediately BEFORE invoking a back-
 * induced navigation (handleAndroidBack from W1.5(c)'s Escape handler
 * or W1.5(d)'s popstate handler). Without this guard, the effect run
 * triggered by the resulting state mutation would re-push a history
 * entry, restoring the user's back action as forward — back button
 * would require two presses per nav step.
 *
 * One-shot: cleared on consumption (read-and-clear in the effect).
 * Idempotent: multiple calls in the same render are equivalent to one.
 *
 * STRANDING GUARD: if handleAndroidBack returns "false" (root of stack
 * — no state change → effect never fires → flag stays set), the caller
 * MUST call clearSuppressNextHistoryPush() to avoid stranding the flag
 * onto the next legitimate user navigation. (c)/(d) handlers handle
 * this in their "false" branches; the root-of-stack double-tap flow
 * does its own explicit pushState anyway.
 *
 * @returns {void}
 */
export function suppressNextHistoryPush() {
  _suppressNextPush = true;
}

/**
 * The same for a Back that is not the browser's: the "Back to ..." pill, Escape. The entry the browser's Back would have
 * used is still there, so the effect steps back over it. Left standing, it cost a press more on the way out of the app,
 * back to the chat whose link he had opened.
 *
 * @returns {void}
 */
export function noteOwnBack() {
  _suppressNextPush = _suppressNextPush || 'own';   // popstate's Back router runs the pill's own Back: its entry is used
}

/**
 * Clear the pending pushState suppression. Use ONLY when you called
 * suppressNextHistoryPush() but the resulting handleAndroidBack
 * returned "false" (no state change → effect never fires → flag would
 * strand). See the stranding-guard note on suppressNextHistoryPush.
 *
 * @returns {void}
 */
export function clearSuppressNextHistoryPush() {
  _suppressNextPush = false;
}

/**
 * Whether a back-induced navigation is still waiting to consume the flag.
 * popstate reads it right after handleAndroidBack: a branch that only closed
 * something (a sheet, the tabs overview, a notebook level, a songs frame)
 * cleared it itself, so the screen stayed put (W38).
 *
 * @returns {boolean}
 */
export function isHistoryPushSuppressed() {
  return !!_suppressNextPush;
}

/**
 * Push one in-app entry (Option B), numbered, and count it. False when the host
 * blocks pushState (iframe sandbox): the app works on, without browser Back.
 *
 * @returns {boolean}
 */
export function pushHistoryEntry() {
  try {
    // The entry a link opened keeps the link's address (settleAddress); every later one has the app's plain one.
    const link = /[?&](p|songs|garden|plan|page)=/.test(askedFor());
    // Not where the app was in this window already: what lies under the link's page there is the page he was on, and an
    // address that still named the link took every reload after a Back to its words again.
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
 * A popstate moved the page to another of its entries (W38 count): back over
 * one it had used, or forward onto one a Back had left.
 *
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
 * W38: a Back that leaves the reader on `screen` with no entry left gets one,
 * so the next browser Back reaches the app instead of leaving it. Home is the
 * root: its Back runs the root-exit flow (W1.5(d)) and needs no extra entry.
 *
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

/** Every other browser: a menu, a card or a sheet that opens has an entry for the Back that closes it. Without one that Back
 *  left the app from Home and from a link's page, and anywhere else it used up the page's own. */
export function keepLayerEntries() {
  if (!window.__historyReady || !_screen || openingUp() || backIsWatched()) return;
  const layers = modalRegistry.openIds().length, page = _screen === 'home' || _onLinksPage() ? 0 : 1;
  if (layers) while (_ownEntries < layers + _inner + page && pushHistoryEntry());
}

/**
 * A page inside the screen (a group of Settings, a plan's Pace) is a step of its own. On a link's page one he left by its
 * arrow has its entry there still.
 *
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
 * Does Back at Home lead out: to the page before the app in this window, or, on an Android phone, out of the app?
 * On an iPhone's Home Screen it has neither. Asked right after a push: no entry lies ahead then.
 *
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

/** Is the page before this one the app too? A link opened in the installed app comes up in the window it already has, where
 *  Back would load the app again only to show the same words. (Not told: Safari before 26.2.) @returns {boolean} */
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
 * Sync the per-active-tab nav state into browser history. Pushes one
 * numbered entry every time the nav-key tuple changes (with the
 * suppression carve-out above for back-induced navigations).
 *
 * Skips on Android (PlatformBridge.isAndroid). Skips on the very
 * first mount so the bootstrap state doesn't create a redundant
 * entry. Sets window.__historyReady after first-mount-skip for the
 * Firefox popstate-on-load guard in W1.5(d).
 *
 * Per [[root-of-history-pwa]] Option B: popstate handlers do not try to
 * restore from event.state; its number only tells Forward from Back.
 *
 * @param {{
 *   screen: any,
 *   bookId: any,
 *   chapterNum: any,
 *   letterId: any,
 *   studyId: any,
 *   studyChapterId: any,
 *   genreId: any,
 *   gardenPage: any,
 *   journalEntryId?: any,
 *   inPage?: number,
 * }} navKey
 * @returns {void}
 */
export function useHistorySync({
  screen, bookId, chapterNum, letterId, studyId, studyChapterId, genreId, gardenPage, journalEntryId = null, inPage = 0,
}) {
  // Track the last-serialized nav-key. Compare-and-skip on equality so
  // React StrictMode's setup-cleanup-setup-on-mount cycle doesn't
  // produce a spurious push on the second invocation (same deps, but
  // useEffect still re-runs because mount is mount). Also serves as
  // the initial-mount guard: lastKeyRef.current === null on first run.
  const lastKeyRef = React.useRef(null);
  React.useEffect(() => {
    // Android: Kotlin MainActivity handles back via window.handleAndroidBack.
    // No browser back button to consume history entries; pushState would
    // be pure overhead. (U14: via the bridge, not a direct AndroidBridge probe.)
    if (PlatformBridge.isAndroid) return;
    if (typeof history === 'undefined' || typeof history.pushState !== 'function') return;

    // journalEntryId (mw17 s03.1): an entry-to-entry link keeps the screen at journal-viewer,
    // so without it entry A to B pushed nothing and web Back ran out of entries early.
    // inPage the same: a link to another place of the page has a Back of its own, which used up the page's entry; so has a page inside Songs.
    const key = `${screen}|${bookId}|${chapterNum}|${letterId}|${studyId}|${studyChapterId}|${genreId}|${gardenPage}|${journalEntryId}|${inPage}`;

    _screen = screen;
    _key = key;
    if (!_heard) {
      _heard = true;
      modalRegistry.subscribe(keepLayerEntries);
    }

    if (lastKeyRef.current === null) {
      // Initial mount. Don't push — the bootstrap state is already the
      // current browser entry. Record the key + flip __historyReady so
      // W1.5(d)'s popstate listener can ignore Firefox's spurious
      // popstate-on-load (older HTML5 spec interpretation).
      lastKeyRef.current = key;
      _at = _numberOf(history.state);   // loaded again in the middle of its entries
      window.__historyReady = true;
      // W38: booted onto a restored screen (not Home), the page's own entry
      // was the only one, so the first Back left the app. Seed one, once per
      // page (a throwaway first mount and the real one share it).
      // Not where a link opened the page (12-22): Back goes back to the chat it came from, not to a page he never saw.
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
      // This nav was triggered by Escape or popstate via handleAndroidBack
      // (W1.5(c)/(d)). Don't double-push or back would require N+1 presses.
      // W38: but where it lands with no entry left, add the one its Back needs.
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

    // Forward navigation about to push → disarm any pending root-exit
    // toast per the TIMER-CLEAR-ON-FORWARD-NAV invariant
    // ([[root-of-history-pwa]]). Without this, a user who pressed back
    // at root (arming the timer), then navigated forward via a tile,
    // then returned to root, would silently exit on a single back press
    // because the earlier timer was still armed.
    _disarmRootExit();

    // Iframe sandbox / unusual hosting may block pushState. Non-fatal:
    // the app continues to work, just without browser-back support
    // (handleAndroidBack still routes via the in-app back affordances).
    pushHistoryEntry();
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, genreId, gardenPage, journalEntryId, inPage]);
}
