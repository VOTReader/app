/* Vitest setup file (Q5.1).
   ─────────────────────────
   Runs before every test. Two responsibilities:

     1. Make `React` available as a global. The codebase's hooks reference
        `React.useRef`, `React.useEffect`, etc. (no `import { useRef } from
        'react'` syntax — historical decision tied to the classic-script
        bundle approach). Tests need `React` accessible without each test
        file importing it.

     2. Stub `window.__*` runtime bridges. The hooks reach into these for
        cross-component coordination (close-sheet, open-sheet, scroll-to,
        etc.). jsdom provides `window` but not the app-specific bridges,
        so hook bodies would throw on first bridge access without stubs.

        The stub list is mechanically extracted — re-run after any hook
        edit that introduces a new bridge:

          grep -hoE 'window\.__[A-Za-z_]+' app/src/main/assets/src/hooks/*.js | sort -u

   Future setup expansion: if hook tests need other React contexts with a
   value in them, add a default `wrapper` component here that tests can opt
   into via the renderHook `wrapper` option.
*/

import * as React from 'react';
import { afterEach, vi } from 'vitest';

// A git hook exports GIT_DIR / GIT_INDEX_FILE / GIT_WORK_TREE to everything it runs, this suite included, and any
// child `git` inherits them: a test's `git init` / `git config` in a temp dir then writes to the REAL repository
// (2026-10-05 04:07: core.bare=true and a stray [user] in D:/VOTReader-studio/.git/config broke every worktree).
// No test may see them. A test that needs a repo makes its own with git -C <temp>.
for (const k of Object.keys(process.env)) {
  if (k.startsWith('GIT_')) delete process.env[k];
}
import { cleanup } from '@testing-library/react';
import { modalRegistry, useModalRegistry } from './app/src/main/assets/src/hooks/use-modal-registry.js';
import { useFocusTrap } from './app/src/main/assets/src/hooks/use-focus-trap.js';
import { useUpdateHold } from './app/src/main/assets/src/hooks/use-update-hold.js';
import { holdUpdateReload, beforeLazyReload, flushBeforeLazyReload } from './app/src/main/assets/src/utils/update-hold.js';
import { useReadTracker } from './app/src/main/assets/src/hooks/use-read-tracker.js';
import { usePlayerBeside, useRailMode } from './app/src/main/assets/src/hooks/use-rail-mode.js';
import { suppressNextHistoryPush, clearSuppressNextHistoryPush } from './app/src/main/assets/src/hooks/use-history-sync.js';
import { SheetHandle } from './app/src/main/assets/src/ui/components/SheetHandle.jsx';
import { lastPlace, withPlacesOf } from './app/src/main/assets/src/utils/tab-places.js';
/* NOT here, deliberately: the audio machinery bundle-h's Listening Library
   screens read as window slots (AudioShelf's rows and icons, the seek slider,
   the coverage badge, the audio tables). A module imported in this setup file
   is CACHED before any test file's vi.mock is registered, so the copies it
   handed out were bound to the REAL audio-player — and three of the four
   audio suites mock the player, so a row's Play reached the wrong object.
   Each of those suites installs the slots from its own graph instead. */

// A wait asks every 5 ms, not every 50: what a test waits for has mostly come after one.
const waitFor = vi.waitFor;
vi.waitFor = (fn, o) => waitFor(fn, { interval: 5, ...(typeof o === 'number' ? { timeout: o } : o) });

// (1) React as a global.
globalThis.React = React;

// (1b) W1.5(a.2) — useModalRegistry + modalRegistry as globals.
//      ConfirmStrip (and any other component that participates in the
//      Escape-key gate) references useModalRegistry as a free variable
//      at function-call time — matches the production reality, where
//      _entry-b.js Object.assigns it onto window. Without this, tests
//      that render ConfirmStrip (or any registered modal component)
//      throw "useModalRegistry is not defined".
globalThis.useModalRegistry = useModalRegistry;
globalThis.modalRegistry = modalRegistry;
// (1c) [13] — useFocusTrap as a global, same free-variable reality for
//      every trapped sheet/dialog (NoteSheet, pickers, TabActionSheet…).
globalThis.useFocusTrap = useFocusTrap;
// (1c') ds2 — the app-update hold, the same free globals bundle-b hands the sheets and backup.js.
globalThis.useUpdateHold = useUpdateHold;
globalThis.holdUpdateReload = holdUpdateReload;
globalThis.beforeLazyReload = beforeLazyReload;
globalThis.flushBeforeLazyReload = flushBeforeLazyReload;
// (1d) SheetHandle — the shared grabber/close module every bottom sheet
//      renders as a free variable (same production reality as above).
globalThis.SheetHandle = SheetHandle;
// (1d'') where a page was read last, over all tabs: bundle-d's globals, called by name from bundle-b's hooks.
Object.assign(globalThis, { lastPlace, withPlacesOf });
// (1e) useReadTracker — ScreenLayout calls it as a free variable on every
//      screen (2026-08-03 read detector). The REAL hook, not a stub: it
//      self-disarms when no reading view holds the __onReadingComplete
//      bridge, so it is inert in ordinary screen tests, and a test that
//      wants the detector live just sets the bridge + fake timers.
globalThis.useReadTracker = useReadTracker;
// (1f) useRailMode — WhatsNewSheet calls it as a free variable, AnswersTopic usePlayerBeside
//      (2026-08-03 companion rail). The REAL hook: without matchMedia
//      (jsdom default) it returns false, so every existing sheet test keeps
//      bottom-sheet modality; rail tests stub matchMedia wide.
Object.assign(globalThis, { usePlayerBeside, useRailMode });
// (1f') TabsContext — TabsNavBtn reads it as a free variable (ScreenLayout's bar and the Scripture Web's own bar
//      both render the button). No tabs by default, so the button is not there; a test that wants it gives its own.
globalThis.TabsContext = React.createContext(null);
// (1g) suppressNextHistoryPush / clearSuppressNextHistoryPush — the SAME
//      free-variable reality as the rest of this list: _entry-b.js
//      Object.assigns them onto window, and useAndroidBack's Escape/
//      popstate handlers (and, as of navigation-tabs-2, several
//      handleAndroidBack branches) call them as bare identifiers.
globalThis.suppressNextHistoryPush = suppressNextHistoryPush;
globalThis.clearSuppressNextHistoryPush = clearSuppressNextHistoryPush;

// (2) window.__* bridges. Stub each as a no-op so hook bodies that touch
//     them at attach time (window.__screenBack = fn, etc.) don't
//     throw. Tests that care about a specific bridge can override the
//     stub in beforeEach.
const _bridgeStubs = [
  '__bookmarkCreate',
  '__bookmarkEdit',
  '__hideSelectionToolbar',
  '__onReadingComplete',
  '__open',
  '__openBookmarkPopover',
  '__openJournalInbound',
  '__openLinkPicker',
  '__openLinkPickerForTarget',
  '__openLinkSidebar',
  '__openNote',
  '__openX',
  '__pendingHighlight',
  '__pendingLinkExcerpt',
  '__pendingScrollHlKey',
  '__showAnnChip',
  '__showMultiNote',
];

// A node-environment test file (@vitest-environment node) has no window/document:
// the page-only stubs below stand down there instead of failing the suite at setup.
const _noop = () => {};
if (typeof window !== 'undefined') {
  for (const name of _bridgeStubs) {
    if (!(name in window)) {
      window[name] = _noop;
    }
  }
}

// (NOISE-1, 2026-08-09 external-audit follow-up) — quiet jsdom's
// "Not implemented" environment-gap notices so REAL warnings stand out in
// the run output. These are jsdomErrors piped straight to stderr, so
// vitest's onConsoleLog can't filter them (verified: the filter never
// fired); the fix is API-level shims with BYTE-IDENTICAL observable
// behavior — only the log line disappears.
//
// (a) Canvas. jsdom without the optional `canvas` package logs
//     "Not implemented: HTMLCanvasElement's getContext()/toDataURL()" and
//     returns null / undefined. The shims return the SAME values silently,
//     so platform-bridge's downscale + uniformity probe (and any thumbnail
//     path) behave exactly as before — tests that stub their own canvases
//     override per-instance and never reach these prototypes.
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = function () { return null; };
  HTMLCanvasElement.prototype.toDataURL = function () { return undefined; };
}
// (b) Download anchors. webSaveToFile / openExportSink's Blob fallback
//     click a real `<a download href="blob:…">`; jsdom implements neither
//     downloads nor navigation, so the click's default action logs
//     "Not implemented: navigation to another Document". preventDefault on
//     download-attributed anchors stops the navigation ATTEMPT — which was
//     always a no-op — while a real (non-download) accidental navigation
//     still logs. Capture phase so it runs before any test listeners.
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  const t = /** @type {any} */ (e.target);
  if (t && t.tagName === 'A' && t.hasAttribute && t.hasAttribute('download')) {
    e.preventDefault();
  }
}, true);
// Debug tip: when a stray jsdom "Not implemented" notice appears with no
// obvious source, its Error carries the trigger STACK that vitest never
// prints — attach `window._virtualConsole.on('jsdomError', e => console
// .error(e.stack))` here temporarily to see exactly who navigated (this is
// how the SettingsScreen leaked-reload-timer was found, 2026-08-09).

// (3) navigator.locks shim (STORE-1). jsdom has no Web Locks API, but the
//     cross-tab-safe store flush (cached-store.js _saveMerged) serializes its
//     read-merge-write through navigator.locks.request(). A faithful minimal
//     shim: an exclusive per-name mutex backed by a promise chain, so two
//     "tabs" (two store instances) sharing a mocked IDB serialize exactly as
//     they would in a real PWA. Real production navigator.locks is native on
//     the chrome108 floor; this only fills the test gap.
if (typeof navigator !== 'undefined' && navigator && !navigator.locks) {
  /** @type {Map<string, Promise<any>>} */
  const _lockTails = new Map();
  const locks = {
    /**
     * @param {string} name
     * @param {any} optsOrCb
     * @param {any} [maybeCb]
     * @returns {Promise<any>}
     */
    request(name, optsOrCb, maybeCb) {
      const cb = typeof optsOrCb === 'function' ? optsOrCb : maybeCb;
      if (typeof optsOrCb === 'object' && optsOrCb.ifAvailable && _lockTails.has(name)) return Promise.resolve().then(() => cb(null));
      const prev = _lockTails.get(name) || Promise.resolve();
      let releaseChain;
      const chain = new Promise((r) => { releaseChain = r; });
      _lockTails.set(name, chain);
      // cb runs only after the previous holder settles; the returned promise
      // carries cb's result/rejection. The chain releases (success OR failure)
      // so one rejection can't deadlock the lock.
      // Free again before its holder hears that it is done, as in the browser: a second ifAvailable right after it gets the lock.
      return prev.then(() => cb({ name, mode: 'exclusive' })).finally(() => {
        if (_lockTails.get(name) === chain) _lockTails.delete(name);
        releaseChain();
      });
    },
  };
  try { navigator.locks = locks; }
  catch (_e) {
    try { Object.defineProperty(navigator, 'locks', { value: locks, configurable: true }); }
    catch (_e2) { /* environment refuses — merge path falls back to blob write */ }
  }
}

// (4) The files that run side by side are threads of one process, and a BroadcastChannel reaches them all: the player that
// began in one file paused the one in another (audio-player/media-session.js). Each file has its channels to itself.
if (typeof BroadcastChannel === 'function') {
  const own = ' ' + Math.random();
  const Shared = BroadcastChannel;
  globalThis.BroadcastChannel = class extends Shared { constructor(/** @type {string} */ name) { super(name + own); } };
}

// (7) Unmount what a test rendered, after EVERY test. Testing Library only
// registers its own auto-cleanup when `afterEach` is a global, and this config
// runs with globals off, so it never did: 113 files call cleanup() by hand and
// the rest left every rendered tree MOUNTED into the next test, listeners,
// timers, portals and body classes included. The flake hunt's shuffled runs
// caught it through use-scroll-memory: a hook left mid-restore kept
// body.scroll-restoring on, and the next file-order test saw it
// (--sequence.shuffle --sequence.seed=11 / 2 / 3333). cleanup() is idempotent,
// so the files that already call it are unaffected.
afterEach(() => { cleanup(); });
// The hand-off slots live as long as the app runs (utils/nav-handoff.js), a list's search words among them: a test's end is the app's.
afterEach(() => { /** @type {any} */ (globalThis).__navHandoffSlots?.clear(); });

// (8) Shared module state (utils/shared-state.js) lives on window.__votShared, one object for every copy of a
// module, as bundles b and d each carry one (BRIDGES.md §14). A test that re-imports after vi.resetModules() wants
// the module as a fresh page loads it, but the re-import would find the old copy's state there: diagnostic-log's
// buffer, the toast stack, Search's carried words. So a module reset drops the shared state too.
const _resetModules = vi.resetModules;
vi.resetModules = function resetModulesAndSharedState(...args) {
  if (typeof window !== 'undefined') delete (/** @type {any} */ (window)).__votShared;
  delete (/** @type {any} */ (globalThis)).__votShared;
  return _resetModules.apply(this, args);
};
