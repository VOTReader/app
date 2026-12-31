/* ═══════════════════════════════════════════════════════════════════════
   useBackWatch: the phone's Back in Chrome, where the browser would leave the app
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js. Web on an Android phone only; the APK's Back is Kotlin's.

   The browser's Back reaches the app as a popstate, one history entry a press (use-history-sync,
   use-android-back). Two presses never got that far, and the app was gone from the glass:

     1. Home as the app opens has one entry, its own. A sheet or the player opened over it adds none,
        so the Back meant to close it left the app.
     2. Chrome's Back passes over every entry of a page that added one with no touch since the last
        Back (its guard against pages that trap Back). The app adds those: the one under a page it
        opens on, and the one a Back puts back when it only closed something. So the next Back,
        pressed before anything on the page was touched, left from two or three pages deep.

   Chrome 126 has a word for "Back closes this": CloseWatcher. While it is wanted, one is held:
     - something is open over the page (the modal registry): Back closes the top one, no entry used;
     - the entries are thin (case 2) and the page is not Home: the press goes on as history.back(),
       which the guard does not touch, so popstate and the Back router do what they always do.
   At Home with nothing open none is held: that Back is the way out.
   Every other browser: an open layer has an entry of its own (use-history-sync).
   ═══════════════════════════════════════════════════════════════════════ */

import { PlatformBridge } from '../utils/platform-bridge.js';
import { backIsWatched } from './use-history-sync.js';

/** @type {any} */
let _watcher = null;
/** @type {string | null | undefined} */
let _screen = null;
let _on = false;
let _touched = false;   // since the page opened, or since the last Back that moved
let _thin = false;      // an entry was added with no touch: Chrome's Back passes over the page's entries

const _layerOpen = () => typeof modalRegistry !== 'undefined' && modalRegistry.isAnyOpen();

function _sync() {
  const wanted = _layerOpen() || (_thin && !!_screen && _screen !== 'home');
  if (wanted && !_watcher) _hold();
  else if (!wanted && _watcher) {
    const w = _watcher;
    _watcher = null;
    w.destroy();
  }
}

function _hold() {
  /** @type {any} */
  let w;
  try { w = new /** @type {any} */ (window).CloseWatcher(); } catch (_e) { return; }   // a page being left
  w.onclose = () => {
    if (_watcher !== w) return;
    _watcher = null;   // one press, one watcher
    try {
      const top = _layerOpen() ? modalRegistry.peek() : null;
      if (top) top.dismiss('back');
      else history.back();
    } catch (e) {
      console.error('[back] closing the top one threw', e);
    }
    _sync();   // what asked to stay open, or lies under it, has the next press
  };
  _watcher = w;
}

function _onTouch() {
  const ua = /** @type {any} */ (navigator).userActivation;
  if (ua && !ua.isActive) return;
  _touched = true;
  if (_thin) { _thin = false; _sync(); }   // a touch gives Chrome's Back every entry again
}

/** @param {any} e */
function _onEntry(e) {
  if (e.navigationType === 'traverse') _touched = false;
  else if (e.navigationType === 'push' && !_touched) { _thin = true; _sync(); }
}

function _start() {
  if (_on || PlatformBridge.isAndroid || typeof window === 'undefined') return;
  if (!backIsWatched()) return;
  const win = /** @type {any} */ (window);
  _on = true;
  modalRegistry.subscribe(_sync);
  if (win.navigation) win.navigation.addEventListener('currententrychange', _onEntry);
  for (const type of ['pointerup', 'click', 'keydown']) document.addEventListener(type, _onTouch, true);
}

/**
 * Called before useHistorySync, whose first run may add the entry under a restored page.
 *
 * @param {string | null | undefined} screen
 * @returns {void}
 */
export function useBackWatch(screen) {
  React.useEffect(() => {
    _screen = screen;
    _start();
    if (_on) _sync();
  }, [screen]);
}
