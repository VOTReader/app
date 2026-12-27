// @ts-nocheck — the capture gate reads index.html through node:fs, which has no types under this tsconfig; the sibling update-toast.test.js is nocheck for the same reason
/* sw-register tests — P7pwa visibility-gated controllerchange reload.
   ──────────────────────────────────────────────────────────────────
   Mocks navigator.serviceWorker (capturing the controllerchange handler),
   window.location, and document.visibilityState, then drives the handler in
   each visibility state. The existing service-worker.test.js covers the SW's
   own install/fetch logic and is untouched.

   jsdom's location.reload is non-configurable, so we replace window.location
   wholesale (the `location` property on window IS configurable) with a stub
   exposing only reload — all registerServiceWorker touches.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { registerServiceWorker, warmMeaningSearch, warmMeaningFiles, olderTabs } from './sw-register.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { _resetToasts } from './toast.js';
import { UPDATE_RELOAD_FLAG } from './update-toast.js';
import { holdUpdateReload, _resetForTests as _resetHolds } from './update-hold.js';
import { DataSafety } from './data-safety.js';

// ds2: a held reload waits for the stores' writes; the cases below hand it their own.
const mockStores = vi.hoisted(() => ({ list: /** @type {any[]} */ ([]) }));
vi.mock('../stores/cached-store.js', async (importOriginal) => ({
  .../** @type {any} */ (await importOriginal()),
  registeredStores: () => mockStores.list,
}));

describe('registerServiceWorker — P7pwa visibility-gated reload', () => {
  let controllerChangeHandler;
  let reloadSpy;
  let origSW, origLocation, origVisibility;

  beforeEach(() => {
    controllerChangeHandler = null;
    reloadSpy = vi.fn();
    // The takeover flag lives on the shared window: a reload in an earlier case
    // leaves it set, and the ordering pin below would then read a leak as a pass.
    delete window.__votSwTookOver;
    const swMock = {
      controller: {}, // a controller exists → it's an UPDATE, not first install
      addEventListener: (type, cb) => { if (type === 'controllerchange') controllerChangeHandler = cb; },
      register: () => Promise.resolve({
        waiting: null, installing: null,
        addEventListener: () => {}, update: () => {},
      }),
    };
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: swMock });
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: reloadSpy } });
    origVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  });

  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    if (origVisibility) Object.defineProperty(document, 'visibilityState', origVisibility);
    vi.restoreAllMocks();
  });

  function setVisibility(state) {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  }

  it('reloads immediately during the boot window (invisible — still first paint)', () => {
    setVisibility('visible');
    registerServiceWorker();
    expect(typeof controllerChangeHandler).toBe('function');
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('reloads immediately when the app is backgrounded (invisible)', () => {
    setVisibility('hidden');
    registerServiceWorker();
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  /* INVISIBLE-RELOAD: past the boot window with the app in the foreground, the
     user is mid-letter — reloading there yanks them out. Wait for the next
     background instead; they come back to the new build. */
  it('reloads a mid-session VISIBLE page immediately — wherever the reader is (Corbin, 2026-09-10)', () => {
    // "toast and update should happen no matter what screen user happens to be
    // on." The visible-mid-session deferral (wait for backgrounding, or offer a
    // Reload toast) is gone; the app's own state restore across the reload is
    // the safety. No toast is offered. The takeover flag IS set, before the
    // reload: reload() does not unload the page in the same tick, and a lazy
    // load in that gap must refuse (service-worker-1.contract.test.js drives
    // the loader itself; this pins the flag's ordering).
    vi.useFakeTimers();
    try {
      setVisibility('visible');
      registerServiceWorker();
      vi.advanceTimersByTime(60_000);         // well past the old boot window
      let flagAtReload, eventsAtReload = -1, events = 0;
      const onBefore = () => { events += 1; };
      window.addEventListener('vot:before-update-reload', onBefore);
      reloadSpy.mockImplementationOnce(() => { flagAtReload = window.__votSwTookOver; eventsAtReload = events; });
      controllerChangeHandler();
      window.removeEventListener('vot:before-update-reload', onBefore);
      expect(reloadSpy).toHaveBeenCalledTimes(1);
      expect(window.__votSwTookOver).toBe(true);
      expect(flagAtReload, 'the flag must be visible to a loader that runs before the reload lands').toBe(true);
      // The reload is ours, so the restore record is written synchronously first:
      // one window event, dispatched before reload(), that the scroll memory and
      // the audio player answer inline (Corbin: "land reader back exactly where
      // they were" — exactly, not "as of the last debounce").
      expect(events, 'vot:before-update-reload fires exactly once').toBe(1);
      expect(eventsAtReload, 'and it fires BEFORE location.reload()').toBe(1);
      expect(document.getElementById('vot-toast-update')).toBeNull();
    } finally {
      vi.useRealTimers();
      delete window.__votSwTookOver;
    }
  });

  it('a first visit by a link: the worker waits until the words are on the page; one already there does not (12-22)', () => {
    const register = vi.spyOn(navigator.serviceWorker, 'register');
    const o = window.__votOpening = { el: document.createElement('div'), after: [] };
    try {
      registerServiceWorker();
      expect(register, 'a page with a worker is served from its library: nothing to wait for').toHaveBeenCalledTimes(1);
      navigator.serviceWorker.controller = null;
      registerServiceWorker();
      expect(register).toHaveBeenCalledTimes(1);
      o.el = null; o.after.splice(0).forEach((f) => f());
      expect(register).toHaveBeenCalledTimes(2);
    } finally { delete window.__votOpening; }
  });

  it('every first visit: the letters are asked for once the app is in, and the worker comes after them (12-23)', async () => {
    const register = vi.spyOn(navigator.serviceWorker, 'register');
    /** @type {() => void} */ let arrive = () => {};
    window.__votCorpus = { loaded: false };
    window.__loadVotCorpus = vi.fn(() => new Promise((r) => { arrive = () => r(undefined); }));
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    try {
      registerServiceWorker();
      expect(register, 'an app that has a worker asks for nothing').toHaveBeenCalledTimes(1);
      expect(window.__loadVotCorpus).not.toHaveBeenCalled();
      navigator.serviceWorker.controller = null;
      registerServiceWorker();
      expect(window.__loadVotCorpus, 'not on the line the app itself comes by').not.toHaveBeenCalled();
      window.dispatchEvent(new Event('load'));
      expect(window.__loadVotCorpus).toHaveBeenCalledTimes(1);
      expect(register).toHaveBeenCalledTimes(1);
      arrive();
      await new Promise((r) => setTimeout(r, 0));
      expect(register).toHaveBeenCalledTimes(2);
    } finally { delete window.__votCorpus; delete window.__loadVotCorpus; state.mockRestore(); }
  });

  it('a first install the line dropped is tried again when the connection is back (12-23)', () => {
    const register = vi.spyOn(navigator.serviceWorker, 'register');
    navigator.serviceWorker.controller = null;
    registerServiceWorker();
    expect(register).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('online'));
    const tried = register.mock.calls.length;   // the cases above left their own listeners on this window
    expect(tried).toBeGreaterThan(1);
    navigator.serviceWorker.controller = {};
    window.dispatchEvent(new Event('online'));
    expect(register, 'an app that has its worker has nothing to try').toHaveBeenCalledTimes(tried);
  });

  /* Chrome throws a site's storage away on a nearly full phone, the open page's worker with it (2026-12-26). The page took that
     for an update and was gone 40 ms later: with it what had been made since the last copy, and with no signal the app itself. */
  describe('the worker is gone: the site was cleared under the open page', () => {
    const settle = () => new Promise((r) => setTimeout(r, 0));
    let hidden;
    beforeEach(() => { hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); sessionStorage.clear(); });

    it('REPRO: the page stays; once the worker is back and the last of it saved, it reloads, and calls it no update', async () => {
      const save = vi.spyOn(DataSafety, 'saveLatest').mockResolvedValue('unchanged');
      const register = vi.spyOn(navigator.serviceWorker, 'register');
      registerServiceWorker();
      navigator.serviceWorker.controller = null;
      controllerChangeHandler();
      await settle();
      expect([reloadSpy.mock.calls.length, save.mock.calls.length, register.mock.calls.length]).toEqual([0, 0, 2]);
      navigator.serviceWorker.controller = {};
      controllerChangeHandler();
      expect(reloadSpy, 'not before the copy').not.toHaveBeenCalled();
      await settle();
      expect([reloadSpy.mock.calls.length, save.mock.calls.length]).toEqual([1, 2]);
      expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG)).toBeNull();
    });

    it('no signal: the page stays as it is, and the worker is asked for again with the signal', async () => {
      const register = vi.spyOn(navigator.serviceWorker, 'register');
      registerServiceWorker();
      register.mockRejectedValue(new TypeError('Failed to fetch'));
      navigator.serviceWorker.controller = null;
      controllerChangeHandler();
      await settle();
      const asked = register.mock.calls.length;
      window.dispatchEvent(new Event('online'));
      await settle();
      expect(register.mock.calls.length).toBeGreaterThan(asked);
      expect(reloadSpy).not.toHaveBeenCalled();
    });

    it('a page behind another one saves nothing over it', async () => {
      const save = vi.spyOn(DataSafety, 'saveLatest').mockResolvedValue('unchanged');
      hidden.mockReturnValue(true);
      registerServiceWorker();
      navigator.serviceWorker.controller = null;
      controllerChangeHandler();
      navigator.serviceWorker.controller = {};
      controllerChangeHandler();
      await settle();
      expect([reloadSpy.mock.calls.length, save.mock.calls.length]).toEqual([1, 0]);
    });
  });

  it('does not double-reload on a second controllerchange', () => {
    setVisibility('visible');
    registerServiceWorker();
    controllerChangeHandler();
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  /* SW-CLAIM (2026-07-30): the SW's activate calls clients.claim(), which gives
     an UNCONTROLLED page a controller — firing controllerchange on a page that
     is already newest. Reloading there is a spurious first-launch reload for
     users, and it broke smoke:ci outright (all 3 attempts died with "Execution
     context was destroyed, most likely because of a navigation"). */
  it('does NOT reload when the page had no controller (first load + clients.claim)', () => {
    Object.defineProperty(navigator.serviceWorker, 'controller', { configurable: true, value: null });
    setVisibility('visible');
    registerServiceWorker();
    controllerChangeHandler();
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  /* W26 (sweep 2026-10-13): the first claim is skipped, and that used to be every change for the life of the
     tab: hadController was a const read once, so a first-visit tab left open across a deploy kept the old
     code while its lazy loads came from the new build. Only the change FROM no controller is skipped now. */
  it('a first-visit tab: no reload when its own worker claims it, a reload when the NEXT build takes over', async () => {
    const sw = navigator.serviceWorker;
    Object.defineProperty(sw, 'controller', { configurable: true, writable: true, value: null });
    setVisibility('visible');
    registerServiceWorker();
    await Promise.resolve(); await Promise.resolve();   // register() resolves with nothing active yet (installing)
    sw.controller = { id: 'A' };                         // A's activate claims the page: it is already A's build
    controllerChangeHandler();
    expect(reloadSpy).not.toHaveBeenCalled();
    sw.controller = { id: 'B' };                         // a deploy: B claims it
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  /* A HARD RELOAD bypasses the worker: the page loads uncontrolled although a worker (A) is active, and the
     next worker's claim is the page's first. That page is A's build at best, so B's claim must reload it;
     only a first claim by the worker that was active when the page registered is A's own and skipped. */
  it('a hard-reloaded tab (a worker active, none controlling): the next build\'s first claim reloads it', async () => {
    const sw = navigator.serviceWorker;
    const A = { id: 'A' };
    Object.defineProperty(sw, 'controller', { configurable: true, writable: true, value: null });
    sw.register = () => Promise.resolve({ active: A, waiting: null, installing: null, addEventListener: () => {}, update: () => {} });
    setVisibility('visible');
    registerServiceWorker();
    await Promise.resolve(); await Promise.resolve();
    sw.controller = { id: 'B' };
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('a hard-reloaded tab claimed by the worker that was already active: no reload (the same build)', async () => {
    const sw = navigator.serviceWorker;
    const A = { id: 'A' };
    Object.defineProperty(sw, 'controller', { configurable: true, writable: true, value: null });
    sw.register = () => Promise.resolve({ active: A, waiting: null, installing: null, addEventListener: () => {}, update: () => {} });
    setVisibility('visible');
    registerServiceWorker();
    await Promise.resolve(); await Promise.resolve();
    sw.controller = A;
    controllerChangeHandler();
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('reloads a long-backgrounded app immediately (past the boot window, still hidden)', () => {
    vi.useFakeTimers();
    try {
      setVisibility('hidden');
      registerServiceWorker();
      vi.advanceTimersByTime(60_000);
      controllerChangeHandler();
      expect(reloadSpy).toHaveBeenCalledTimes(1);   // a real update is never suppressed
    } finally {
      vi.useRealTimers();
    }
  });

  it('registers with updateViaCache:none so the SW script is never HTTP-cached', () => {
    const spy = vi.fn(() => Promise.resolve({
      waiting: null, installing: null, addEventListener: () => {}, update: () => {},
    }));
    Object.defineProperty(navigator.serviceWorker, 'register', { configurable: true, value: spy });
    setVisibility('visible');
    registerServiceWorker();
    expect(spy).toHaveBeenCalledWith('./service-worker.js', { updateViaCache: 'none' });
  });
});

/* THE HOLD (ds2, 2026-10-13). The reload lands wherever the reader is, but a note being typed,
   a voice memo and a backup import cannot ride it: while one is open it waits, then reloads
   once the last lets go, a beat later and after the closing save's write has landed. */
describe('registerServiceWorker — the update reload waits for unsaved work (ds2)', () => {
  let controllerChangeHandler, reloadSpy, origSW, origLocation;

  beforeEach(() => {
    vi.useFakeTimers();
    _resetHolds();
    mockStores.list = [];
    controllerChangeHandler = null;
    reloadSpy = vi.fn();
    delete window.__votSwTookOver;
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      controller: {},
      addEventListener: (type, cb) => { if (type === 'controllerchange') controllerChangeHandler = cb; },
      register: () => Promise.resolve({ waiting: null, installing: null, addEventListener: () => {}, update: () => {} }),
    } });
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: reloadSpy } });
  });

  afterEach(() => {
    vi.useRealTimers();
    _resetHolds();
    mockStores.list = [];
    delete window.__votSwTookOver;
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    vi.restoreAllMocks();
  });

  it('waits while a note and a voice memo are open; the restore record is written at the reload, not before', async () => {
    let events = 0;
    const onBefore = () => { events += 1; };
    window.addEventListener('vot:before-update-reload', onBefore);
    try {
      registerServiceWorker();
      const releaseNote = holdUpdateReload('note');
      const releaseMemo = holdUpdateReload('recording');
      controllerChangeHandler();
      expect(reloadSpy).not.toHaveBeenCalled();
      expect(window.__votSwTookOver, 'a lazy load in the wait still refuses to mix builds').toBe(true);
      expect(events).toBe(0);
      releaseNote();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(reloadSpy, 'the memo still holds it').not.toHaveBeenCalled();
      releaseMemo();
      await vi.advanceTimersByTimeAsync(399);
      expect(reloadSpy, 'a beat for the closing save to issue its write').not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(reloadSpy).toHaveBeenCalledTimes(1);
      expect(events).toBe(1);
      expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG)).toBeTruthy();
      controllerChangeHandler();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(reloadSpy).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('vot:before-update-reload', onBefore);
      try { sessionStorage.removeItem(UPDATE_RELOAD_FLAG); } catch (_e) { /* jsdom */ }
    }
  });

  it('the note Save closed lands before the reload (it waits for the store write, up to 3 s)', async () => {
    let landed;
    mockStores.list = [{ whenSaved: () => new Promise((r) => { landed = () => r(true); }) }];
    registerServiceWorker();
    const release = holdUpdateReload('note');
    controllerChangeHandler();
    release();
    await vi.advanceTimersByTimeAsync(1000);
    expect(reloadSpy).not.toHaveBeenCalled();
    landed();
    await vi.advanceTimersByTimeAsync(0);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('a write that never settles holds the reload no longer than the cap', async () => {
    mockStores.list = [{ whenSaved: () => new Promise(() => {}) }];
    registerServiceWorker();
    const release = holdUpdateReload('backup');
    controllerChangeHandler();
    release();
    await vi.advanceTimersByTimeAsync(400 + 2999);
    expect(reloadSpy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('a hold taken in the beat after the last release waits again', async () => {
    registerServiceWorker();
    const release = holdUpdateReload('note');
    controllerChangeHandler();
    release();
    await vi.advanceTimersByTimeAsync(200);
    const again = holdUpdateReload('note');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reloadSpy).not.toHaveBeenCalled();
    again();
    await vi.advanceTimersByTimeAsync(400);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('nothing open: the reload is immediate, as before', () => {
    registerServiceWorker();
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});

/* THE RELOAD FLAG AND THE EARLY CLAIM (w-toast-reload-flag, 2026-09-11). doReload() writes a
   sessionStorage flag before location.reload() so the document that follows knows it was
   reloaded for an update (update-toast.js toasts on it). And a takeover that happened BEFORE
   this listener existed — the controller at registration is not the one captured inline at
   document start (index.html) — reloads through the same door: that page runs the OLD build
   under the NEW worker, and the controllerchange that announced it had nobody to hear it. */
describe('registerServiceWorker — the update-reload flag and the early claim', () => {
  let controllerChangeHandler, reloadSpy, flagAtReload;
  let origSW, origLocation;
  const A = { scriptURL: 'sw.js#A' }, B = { scriptURL: 'sw.js#B' };
  const stub = (controller) => {
    const swMock = {
      controller,
      addEventListener: (type, cb) => { if (type === 'controllerchange') controllerChangeHandler = cb; },
      register: () => Promise.resolve({ waiting: null, installing: null, addEventListener: () => {}, update: () => {} }),
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: swMock });
  };
  beforeEach(() => {
    controllerChangeHandler = null; flagAtReload = 'unread';
    reloadSpy = vi.fn(() => { flagAtReload = sessionStorage.getItem(UPDATE_RELOAD_FLAG); });
    delete window.__votSwTookOver; delete window.__votController0;
    sessionStorage.clear();
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: reloadSpy } });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW); else delete /** @type {any} */ (navigator).serviceWorker;
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    delete window.__votSwTookOver; delete window.__votController0;
    sessionStorage.clear();
  });

  it('doReload() writes the flag BEFORE location.reload(), beside the restore record', () => {
    stub(A); window.__votController0 = A;
    let flagAtRecord = 'unread';
    window.addEventListener('vot:before-update-reload', () => { flagAtRecord = sessionStorage.getItem(UPDATE_RELOAD_FLAG); }, { once: true });
    registerServiceWorker();
    expect(reloadSpy).not.toHaveBeenCalled();
    controllerChangeHandler();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(flagAtReload, 'set when reload() is called').toBe('1');
    expect(flagAtRecord, 'already set when the restore record is written').toBe('1');
  });

  it('EARLY CLAIM: the controller at registration is not the one captured at document start → reload through doReload(), once, with the flag', () => {
    window.__votController0 = A;                       // index.html, before any bundle
    stub(B);                                           // B claimed while the bundles were still parsing
    registerServiceWorker();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(flagAtReload).toBe('1');
    expect(window.__votSwTookOver).toBe(true);
    if (controllerChangeHandler) controllerChangeHandler();   // a later event must not reload twice
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('the same worker since document start: no reload (the anti-loop control — every plain boot reads EQUAL)', () => {
    window.__votController0 = A; stub(A);
    registerServiceWorker();
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(UPDATE_RELOAD_FLAG)).toBeNull();
  });

  it('no worker at document start, one at registration (a first visit whose install claimed before registration): no reload', () => {
    window.__votController0 = null; stub(A);
    registerServiceWorker();
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it('index.html captures the controller in its FIRST inline script, before dist/bundle-a.js — the compare above is silently off without it', () => {
    const html = fs.readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../index.html'), 'utf8');
    const capture = html.indexOf('window.__votController0 = (navigator.serviceWorker && navigator.serviceWorker.controller) || null;');
    const firstScript = html.indexOf('<script>');
    const bundleA = html.indexOf('dist/bundle-a.js');
    expect(capture, 'the capture line is present').toBeGreaterThan(-1);
    expect(firstScript, 'precondition: an inline script exists').toBeGreaterThan(-1);
    expect(capture, 'inside the first inline script').toBeGreaterThan(firstScript);
    expect(html.indexOf('</script>', firstScript), 'that script closes after the capture').toBeGreaterThan(capture);
    expect(bundleA, 'before the first bundle').toBeGreaterThan(capture);
  });

  it('no capture at all (a document without the inline script): no reload', () => {
    stub(A);
    registerServiceWorker();
    expect(reloadSpy).not.toHaveBeenCalled();
  });
});

describe('registerServiceWorker — auto-update (no toast)', () => {
  let origSW, origLocation;

  beforeEach(() => {
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: vi.fn() } });
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    vi.restoreAllMocks();
  });

  function fakeWorker() {
    const listeners = {};
    const w = {
      state: 'installing',
      postMessage: vi.fn(),
      addEventListener: (type, cb) => { listeners[type] = cb; },
      fireState: (s) => { w.state = s; if (listeners.statechange) listeners.statechange(); },
    };
    return w;
  }
  function mockSW({ waiting = null, installing = null }) {
    const regListeners = {};
    const reg = {
      waiting, installing,
      addEventListener: (type, cb) => { regListeners[type] = cb; },
      update: () => {},
      _fire: (type) => { if (regListeners[type]) regListeners[type](); },
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      controller: {}, addEventListener: () => {}, register: () => Promise.resolve(reg),
    }});
    return reg;
  }
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

  it('immediately posts SKIP_WAITING when a worker is already waiting', async () => {
    const waiting = fakeWorker();
    mockSW({ waiting });
    registerServiceWorker();
    await flush();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });

  describe('nothing makes an update wait (Corbin 2026-11-20)', () => {
    /** @type {(e: any) => void} */ let deliver = () => {};
    const setVisibility = (v) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: v });
      Object.defineProperty(document, 'hidden', { configurable: true, value: v === 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    afterEach(() => {
      delete (/** @type {any} */ (document)).visibilityState;
      delete (/** @type {any} */ (document)).hidden;
      try { navigator.mediaSession.playbackState = 'none'; } catch (_e) { /* jsdom without mediaSession */ }
    });
    /** The app is open; `installing` is a build being downloaded, `waiting` one found waiting. */
    async function open({ installing = null, waiting = null } = {}) {
      const regListeners = {};
      const reg = { waiting, installing, update: () => {}, addEventListener: (t, cb) => { regListeners[t] = cb; }, _fire: (t) => regListeners[t] && regListeners[t]() };
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
        controller: {}, register: () => Promise.resolve(reg),
        addEventListener: (type, cb) => { if (type === 'message') deliver = cb; },
      }});
      registerServiceWorker();
      await flush();
      return reg;
    }

    it('a build that finishes installing is asked to take over at once, three hours into a read', async () => {
      let now = 5_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      const incoming = fakeWorker();
      const reg = await open({ installing: incoming });
      window.dispatchEvent(new Event('pointerdown'));
      window.dispatchEvent(new Event('keydown'));
      now += 3 * 60 * 60 * 1000;
      reg._fire('updatefound');
      incoming.fireState('installed');
      expect(incoming.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    it('while a recording plays and a note is open: asked all the same (the note holds the reload, never the takeover)', async () => {
      if (!(/** @type {any} */ (navigator).mediaSession)) Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { playbackState: 'none' } });
      const incoming = fakeWorker();
      const reg = await open({ installing: incoming });
      navigator.mediaSession.playbackState = 'playing';
      const release = holdUpdateReload('note');
      reg._fire('updatefound');
      incoming.fireState('installed');
      release();
      expect(incoming.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    it('a recording he asked for comes before the download: the build is told to hold while it is on its way, a minute at most (12-24)', async () => {
      let coming = true;
      vi.stubGlobal('AudioPlayer', { needsLine: () => coming });
      vi.useFakeTimers();
      try {
        const incoming = fakeWorker();
        const holds = () => incoming.postMessage.mock.calls.filter(([m]) => m.type === 'HOLD_OFFLINE').length;
        await open({ installing: incoming });   // found before this page asked
        expect(holds()).toBe(1);
        vi.advanceTimersByTime(5000);
        expect(holds()).toBe(6);
        coming = false;
        vi.advanceTimersByTime(5000);
        expect(holds()).toBe(6);
        coming = true;
        vi.advanceTimersByTime(120000);
        expect(holds()).toBe(60);
        incoming.fireState('installed');
        const next = fakeWorker();
        const reg = await open({ installing: next });
        next.fireState('installed');
        reg._fire('updatefound');
        vi.advanceTimersByTime(5000);
        expect(next.postMessage.mock.calls.filter(([m]) => m.type === 'HOLD_OFFLINE')).toHaveLength(1);   // the one at the open
      } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
    });

    it('not before it has installed', async () => {
      const incoming = fakeWorker();
      const reg = await open({ installing: incoming });
      reg._fire('updatefound');
      incoming.fireState('installing');
      expect(incoming.postMessage).not.toHaveBeenCalled();
    });

    it('a build found waiting when the app comes back on screen is asked, however short the time away', async () => {
      const reg = await open();
      const w = fakeWorker();
      reg.waiting = w;                 // left waiting by an older worker, or its own skipWaiting failed
      setVisibility('hidden');
      setVisibility('visible');
      expect(w.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    it('LINE (search’s files are coming): the worker is told to hold while a recording he asked for needs the line, else nothing', async () => {
      let coming = false;
      vi.stubGlobal('AudioPlayer', { needsLine: () => coming });
      try {
        await open();
        const source = { postMessage: vi.fn() };
        deliver({ data: { type: 'LINE' }, source });
        expect(source.postMessage).not.toHaveBeenCalled();
        coming = true;
        deliver({ data: { type: 'LINE' }, source });
        expect(source.postMessage).toHaveBeenCalledWith({ type: 'HOLD_OFFLINE' });
      } finally { vi.unstubAllGlobals(); }
    });

    it('ANOTHER_BUILD (this build could not serve what the reader asked for, W27): a waiting build is asked, playing or not', async () => {
      if (!(/** @type {any} */ (navigator).mediaSession)) Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { playbackState: 'none' } });
      const reg = await open();
      const w = fakeWorker();
      reg.waiting = w;
      navigator.mediaSession.playbackState = 'playing';
      deliver({ data: { type: 'ANOTHER_BUILD' } });
      expect(w.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
      expect(document.getElementById('vot-toast-update-ready'), 'nothing is offered: nothing is left to ask the reader').toBeNull();
    });

    it('ANOTHER_BUILD with nothing waiting yet: nothing to ask; the build is asked when it has installed', async () => {
      const incoming = fakeWorker();
      const reg = await open({ installing: incoming });
      deliver({ data: { type: 'ANOTHER_BUILD' } });
      expect(incoming.postMessage).not.toHaveBeenCalled();
      reg._fire('updatefound');
      incoming.fireState('installed');
      expect(incoming.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    });

    it('a worker from the up1 weeks asks BUSY before it takes over: the answer is no, whatever plays or is held', async () => {
      if (!(/** @type {any} */ (navigator).mediaSession)) Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { playbackState: 'none' } });
      await open();
      const answers = [];
      const port = { postMessage: (m) => answers.push(m.busy) };
      deliver({ data: { type: 'BUSY' }, ports: [port] });
      navigator.mediaSession.playbackState = 'playing';
      const release = holdUpdateReload('recording');
      deliver({ data: { type: 'BUSY' }, ports: [port] });
      release();
      expect(answers).toEqual([false, false]);
    });

    it('and it says that it finds photos and voice notes where they are moved to (2026-12-27)', async () => {
      await open();
      const port = { postMessage: vi.fn() };
      deliver({ data: { type: 'BUSY' }, ports: [port] });
      expect(port.postMessage).toHaveBeenCalledWith({ busy: false, kept: 1 });
    });
  });

  it('does not post SKIP_WAITING when there is no waiting worker', async () => {
    const reg = mockSW({});
    registerServiceWorker();
    await flush();
    reg._fire('updatefound'); // no installing worker either
    // nothing to assert — just no error + no spurious postMessage
    expect(reg.waiting).toBeNull();
  });

  it('swallows a rejected reg.update() so an offline poll never surfaces as an unhandled rejection', async () => {
    const reg = mockSW({});
    const catchSpy = vi.fn();
    reg.update = () => ({ catch: catchSpy });   // a rejecting promise, observably
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    try {
      registerServiceWorker();
      await flush();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(catchSpy).toHaveBeenCalledTimes(1);
    } finally {
      delete (/** @type {any} */ (document)).visibilityState;
    }
  });
});

/* service-worker-4 (2026-09-04): the SW's install-time corpus precache now
   posts PRECACHE_INCOMPLETE when the best-effort loop misses a file — this
   is the page-side half, recording it via DiagnosticLog so Settings' export
   carries a trace instead of the failure vanishing the moment the tab closes. */
describe('registerServiceWorker — PRECACHE_INCOMPLETE diagnostic (service-worker-4)', () => {
  let messageHandler;
  let origSW;

  beforeEach(() => {
    messageHandler = null;
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: {},
        addEventListener: (type, cb) => { if (type === 'message') messageHandler = cb; },
        register: () => Promise.resolve({
          waiting: null, installing: null, addEventListener: () => {}, update: () => {},
        }),
      },
    });
    DiagnosticLog.clear();
  });

  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    DiagnosticLog.clear();
  });

  it('records install-time corpus precache failures via DiagnosticLog', () => {
    registerServiceWorker();
    expect(typeof messageHandler).toBe('function');
    messageHandler({ data: { type: 'PRECACHE_INCOMPLETE', count: 2, urls: ['./a.js', './b.js'] } });
    const entry = DiagnosticLog.entries().find((e) => e.tag === 'sw' && e.msg.includes('corpus precache incomplete'));
    expect(entry, JSON.stringify(DiagnosticLog.entries())).toBeTruthy();
    expect(entry.msg).toContain('2 file(s)');
    expect(entry.msg).toContain('./a.js');
    expect(entry.msg).toContain('./b.js');
  });

  it('ignores an unrelated message type', () => {
    registerServiceWorker();
    messageHandler({ data: { type: 'SOMETHING_ELSE' } });
    expect(DiagnosticLog.entries()).toEqual([]);
  });
});

/* service-worker-5 (2026-09-04): the page-side half of a refused install —
   record it via DiagnosticLog (Settings' export) AND show a toast naming the
   asset, since the SW console is unreachable on a phone (the s12 lesson
   again: "new work committed, nothing changing on screen"). */
describe('registerServiceWorker — INSTALL_REFUSED diagnostic + toast (service-worker-5)', () => {
  let messageHandler;
  let origSW;

  beforeEach(() => {
    messageHandler = null;
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: {},
        addEventListener: (type, cb) => { if (type === 'message') messageHandler = cb; },
        register: () => Promise.resolve({
          waiting: null, installing: null, addEventListener: () => {}, update: () => {},
        }),
      },
    });
    DiagnosticLog.clear();
    _resetToasts();
  });

  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    DiagnosticLog.clear();
    _resetToasts();
  });

  it('records a refused install via DiagnosticLog and shows a toast naming the asset', () => {
    registerServiceWorker();
    messageHandler({
      data: {
        type: 'INSTALL_REFUSED',
        message: '[sw] integrity check failed for ./dist/bundle-a.js after a refetch — refusing to install this build so the previous one keeps serving.',
        url: './dist/bundle-a.js',
        expected: 'abc123def456',
        actual: '999999999999',
      },
    });
    const entry = DiagnosticLog.entries().find((e) => e.tag === 'sw' && e.lvl === 'E' && e.msg.includes('install refused'));
    expect(entry, JSON.stringify(DiagnosticLog.entries())).toBeTruthy();
    expect(entry.msg).toContain('./dist/bundle-a.js');
    expect(entry.msg).toContain('abc123def456');
    const toastEl = document.getElementById('vot-toast-sw-refused');
    expect(toastEl, 'expected an INSTALL_REFUSED toast element').toBeTruthy();
    expect(toastEl.textContent).toContain('An update didn’t install.');
  });

  it('on a first visit it is recorded and nothing is said: no app here "works as before" (12-23)', () => {
    /** @type {any} */ (navigator.serviceWorker).controller = null;
    registerServiceWorker();
    messageHandler({ data: { type: 'INSTALL_REFUSED', url: './dist/bundle-a.js' } });
    expect(DiagnosticLog.entries().some((e) => e.msg.includes('install refused'))).toBe(true);
    expect(document.getElementById('vot-toast-sw-refused')).toBeFalsy();
  });

  it('ignores an unrelated message type (no toast, no DiagnosticLog entry)', () => {
    registerServiceWorker();
    messageHandler({ data: { type: 'SOMETHING_ELSE' } });
    expect(DiagnosticLog.entries()).toEqual([]);
    expect(document.getElementById('vot-toast-sw-refused')).toBeFalsy();
  });
});

describe('registerServiceWorker — the platform gates', () => {
  let origSW;
  beforeEach(() => {
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    delete window.AndroidBridge;
    vi.resetModules();
  });

  it('does nothing on Android (the APK bundles its assets; a SW would double-cache)', async () => {
    const register = vi.fn(() => Promise.resolve({}));
    const addEventListener = vi.fn();
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: {}, register, addEventListener } });
    window.AndroidBridge = {};
    vi.resetModules();
    const { registerServiceWorker: reg } = await import('./sw-register.js');
    reg();
    expect(register).not.toHaveBeenCalled();
    expect(addEventListener).not.toHaveBeenCalled();
  });

  it('does nothing where service workers do not exist', () => {
    delete navigator.serviceWorker;
    expect('serviceWorker' in navigator).toBe(false);
    expect(() => registerServiceWorker()).not.toThrow();
  });
});

describe('registerServiceWorker — a refused registration is recorded', () => {
  let origSW, origLocation, warnSpy;
  beforeEach(() => {
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: vi.fn() } });
    DiagnosticLog.clear();
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    DiagnosticLog.clear();
    vi.restoreAllMocks();
  });
  const stubRegister = (impl) => Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { controller: {}, addEventListener: () => {}, register: impl },
  });
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

  it('an Error rejection names its message', async () => {
    stubRegister(() => Promise.reject(new Error('nope')));
    registerServiceWorker();
    await flush();
    expect(warnSpy).toHaveBeenCalled();
    expect(DiagnosticLog.entries().some((e) => e.msg.includes('registration failed: nope'))).toBe(true);
  });

  it('a non-Error rejection is recorded as itself', async () => {
    stubRegister(() => Promise.reject('plain string'));
    registerServiceWorker();
    await flush();
    expect(DiagnosticLog.entries().some((e) => e.msg.includes('registration failed: plain string'))).toBe(true);
  });
});

describe('registerServiceWorker — message fallbacks (BUSY / precache / refused)', () => {
  let messageHandler;
  let origSW;
  beforeEach(() => {
    messageHandler = null;
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: {},
        addEventListener: (type, cb) => { if (type === 'message') messageHandler = cb; },
        register: () => Promise.resolve({ waiting: null, installing: null, addEventListener: () => {}, update: () => {} }),
      },
    });
    DiagnosticLog.clear();
    _resetToasts();
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    DiagnosticLog.clear();
    _resetToasts();
  });

  it('BUSY with no port, and with a port that has given up, answers nothing and throws nothing', () => {
    registerServiceWorker();
    expect(() => messageHandler({ data: { type: 'BUSY' } })).not.toThrow();
    expect(() => messageHandler({ data: { type: 'BUSY' }, ports: [] })).not.toThrow();
    expect(() => messageHandler({ data: { type: 'BUSY' }, ports: [{ postMessage: () => { throw new Error('gone'); } }] })).not.toThrow();
    expect(() => messageHandler({})).not.toThrow();
    expect(() => messageHandler(null)).not.toThrow();
  });

  it('PRECACHE_INCOMPLETE without a url list still records the count', () => {
    registerServiceWorker();
    messageHandler({ data: { type: 'PRECACHE_INCOMPLETE', count: 1, urls: 'not-a-list' } });
    const entry = DiagnosticLog.entries().find((e) => e.msg.includes('corpus precache incomplete'));
    expect(entry).toBeTruthy();
    expect(entry.msg).toContain('1 file(s)');
  });

  it('INSTALL_REFUSED with only a url builds its own message and names the asset', () => {
    registerServiceWorker();
    messageHandler({ data: { type: 'INSTALL_REFUSED', url: './dist/bundle-b.js' } });
    const entry = DiagnosticLog.entries().find((e) => e.msg.includes('install refused'));
    expect(entry).toBeTruthy();
    expect(entry.msg).toContain('integrity check failed for ./dist/bundle-b.js');
    expect(entry.msg).not.toContain('expected');
    expect(document.getElementById('vot-toast-sw-refused').textContent).toContain('An update didn’t install.');
  });

  it('INSTALL_REFUSED with nothing at all still toasts, naming no asset', () => {
    registerServiceWorker();
    messageHandler({ data: { type: 'INSTALL_REFUSED' } });
    const entry = DiagnosticLog.entries().find((e) => e.msg.includes('install refused'));
    expect(entry).toBeTruthy();
    expect(document.getElementById('vot-toast-sw-refused').textContent).toContain('An update didn’t install.');
  });
});

describe('registerServiceWorker — ANOTHER_BUILD before the registration lands', () => {
  let origSW, origLocation;
  beforeEach(() => {
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: vi.fn() } });
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
  });

  it('a waiting build is asked the moment the registration resolves', async () => {
    let deliver = () => {};
    const waiting = { postMessage: vi.fn() };
    const reg = { waiting, installing: null, addEventListener: () => {}, update: () => {} };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: {},
        addEventListener: (type, cb) => { if (type === 'message') deliver = cb; },
        register: () => Promise.resolve(reg),
      },
    });
    registerServiceWorker();
    deliver({ data: { type: 'ANOTHER_BUILD' } }); // before register() resolves
    expect(waiting.postMessage).not.toHaveBeenCalled();
    await Promise.resolve(); await Promise.resolve();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
  });
});

describe('registerServiceWorker — holds taken while the closing writes land (ds2)', () => {
  let controllerChangeHandler, reloadSpy, origSW, origLocation;
  beforeEach(() => {
    vi.useFakeTimers();
    _resetHolds();
    mockStores.list = [];
    controllerChangeHandler = null;
    reloadSpy = vi.fn();
    delete window.__votSwTookOver;
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
      controller: {},
      addEventListener: (type, cb) => { if (type === 'controllerchange') controllerChangeHandler = cb; },
      register: () => Promise.resolve({ waiting: null, installing: null, addEventListener: () => {}, update: () => {} }),
    } });
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: reloadSpy } });
  });
  afterEach(() => {
    vi.useRealTimers();
    _resetHolds();
    mockStores.list = [];
    delete window.__votSwTookOver;
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    vi.restoreAllMocks();
  });

  it('a hold taken while the closing writes land waits again', async () => {
    let landed;
    let calls = 0;
    mockStores.list = [{ whenSaved: () => (++calls === 1
      ? new Promise((r) => { landed = () => r(true); })
      : Promise.resolve(true)) }];
    registerServiceWorker();
    const release = holdUpdateReload('note');
    controllerChangeHandler();
    release();
    await vi.advanceTimersByTimeAsync(400); // settle beat done; the write is still landing
    const again = holdUpdateReload('note');
    landed();
    await vi.advanceTimersByTimeAsync(0);
    expect(reloadSpy, 'the new note holds it').not.toHaveBeenCalled();
    again();
    await vi.advanceTimersByTimeAsync(400);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('a word half typed holds it; the pause after it lets it go (2026-12-23)', async () => {
    const box = document.body.appendChild(document.createElement('textarea'));
    registerServiceWorker();
    box.focus(); box.dispatchEvent(new Event('input', { bubbles: true }));
    controllerChangeHandler();
    await vi.advanceTimersByTimeAsync(4000);
    expect(reloadSpy, 'typed 4 s ago').not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(reloadSpy, 'the first pause, though he is still in the field').toHaveBeenCalledTimes(1);
    box.remove();
  });

  it('a store write that fails does not stop the reload', async () => {
    mockStores.list = [{ whenSaved: () => Promise.reject(new Error('disk')) }];
    registerServiceWorker();
    const release = holdUpdateReload('note');
    controllerChangeHandler();
    release();
    await vi.advanceTimersByTimeAsync(400);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});

describe('registerServiceWorker — the hourly poke survives a throwing update()', () => {
  let origSW, origLocation;
  beforeEach(() => {
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    origLocation = Object.getOwnPropertyDescriptor(window, 'location');
    Object.defineProperty(window, 'location', { configurable: true, value: { reload: vi.fn() } });
  });
  afterEach(() => {
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    if (origLocation) Object.defineProperty(window, 'location', origLocation);
    delete document.visibilityState;
  });
  const open = (update) => {
    const reg = { waiting: null, installing: null, addEventListener: () => {}, update };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: {}, addEventListener: () => {}, register: () => Promise.resolve(reg) },
    });
    registerServiceWorker();
    return reg;
  };
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

  it('update() throwing synchronously is swallowed', async () => {
    open(() => { throw new Error('offline'); });
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    expect(() => document.dispatchEvent(new Event('visibilitychange'))).not.toThrow();
  });

  it('a rejected update() promise is caught, not left unhandled', async () => {
    open(() => Promise.reject(new Error('offline')));
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
  });

  it('update() returning nothing is fine too', async () => {
    open(() => undefined);
    await flush();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    expect(() => document.dispatchEvent(new Event('visibilitychange'))).not.toThrow();
  });
});

describe('warmMeaningSearch / warmMeaningFiles', () => {
  let origSW, origFetch, origCaches, origOnLine, origConn, origRic;
  beforeEach(() => {
    vi.useFakeTimers();
    origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    origFetch = globalThis.fetch;
    origCaches = globalThis.caches;
    origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    origConn = Object.getOwnPropertyDescriptor(navigator, 'connection');
    origRic = globalThis.requestIdleCallback;
    globalThis.requestIdleCallback = undefined; // the WebKit path: onIdle falls back to a timer
  });
  afterEach(() => {
    vi.useRealTimers();
    if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
    else delete navigator.serviceWorker;
    globalThis.fetch = origFetch;
    globalThis.caches = origCaches;
    if (origOnLine) Object.defineProperty(navigator, 'onLine', origOnLine);
    else delete navigator.onLine;
    if (origConn) Object.defineProperty(navigator, 'connection', origConn);
    else delete navigator.connection;
    globalThis.requestIdleCallback = origRic;
    vi.restoreAllMocks();
  });
  const setSW = (sw) => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: sw });
  const manifestFetch = (files) => vi.fn(async (url) => (String(url).includes('manifest.json')
    ? { ok: true, json: async () => ({ files }) }
    : { ok: true, blob: async () => new Blob(['x']) }));

  it('Data Saver on: the files wait until Search needs them', async () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } });
    setSW({ controller: {}, addEventListener: () => {} });
    globalThis.fetch = manifestFetch([]);
    warmMeaningSearch();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('a controlled page warms a minute after boot, at an idle moment', async () => {
    Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: false } });
    setSW({ controller: {}, addEventListener: () => {} });
    globalThis.fetch = manifestFetch([]);
    warmMeaningSearch();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000); // the minute, plus the idle fallback beat
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(String(globalThis.fetch.mock.calls[0][0])).toContain('semantic/manifest.json');
  });

  it('an uncontrolled page warms when the worker takes it over, not before', async () => {
    let claim = () => {};
    const sw = { controller: null, addEventListener: (type, cb) => { if (type === 'controllerchange') claim = () => { sw.controller = {}; cb(); }; } };
    setSW(sw);
    globalThis.fetch = manifestFetch([]);
    warmMeaningSearch();
    await vi.advanceTimersByTimeAsync(61_000);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    claim();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('no service worker at the minute mark: nothing happens', async () => {
    setSW({ controller: {}, addEventListener: () => {} });
    globalThis.fetch = manifestFetch([]);
    warmMeaningSearch();
    setSW(undefined);
    await vi.advanceTimersByTimeAsync(61_000);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('offline, or uncontrolled: warmMeaningFiles fetches nothing', async () => {
    globalThis.fetch = manifestFetch(['a.bin']);
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    setSW({ controller: {} });
    await warmMeaningFiles();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    setSW({ controller: null });
    await warmMeaningFiles();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('a manifest that does not answer ends the warm', async () => {
    setSW({ controller: {} });
    globalThis.fetch = vi.fn(async () => ({ ok: false }));
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('a manifest with no files (or no manifest at all) fetches nothing more', async () => {
    setSW({ controller: {} });
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => null }));
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('stored files are skipped; the rest are read through, failures passed over', async () => {
    setSW({ controller: {} });
    const blob = vi.fn(async () => new Blob(['x']));
    globalThis.fetch = vi.fn(async (url) => {
      const u = String(url);
      if (u.includes('manifest.json')) return { ok: true, json: async () => ({ files: ['a.bin', 'b.bin', 'c.bin'] }) };
      if (u.includes('c.bin')) return { ok: false };
      return { ok: true, blob };
    });
    globalThis.caches = {
      open: async () => ({ match: async (u) => (String(u).includes('a.bin') ? {} : undefined) }),
    };
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(3); // manifest + b + c; a was already stored
    expect(blob).toHaveBeenCalledTimes(1);
  });

  it('no cache store to ask: every file is read through', async () => {
    setSW({ controller: {} });
    globalThis.caches = undefined;
    globalThis.fetch = manifestFetch(['a.bin']);
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('a cache store that refuses to open, or a match that fails, still warms', async () => {
    setSW({ controller: {} });
    globalThis.fetch = manifestFetch(['a.bin']);
    globalThis.caches = { open: async () => { throw new Error('denied'); } };
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    globalThis.fetch = manifestFetch(['a.bin']);
    globalThis.caches = { open: async () => ({ match: async () => { throw new Error('gone'); } }) };
    await warmMeaningFiles();
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('a fetch that throws is swallowed: Search fetches them when it needs them', async () => {
    setSW({ controller: {} });
    globalThis.fetch = vi.fn(async () => { throw new Error('offline'); });
    await expect(warmMeaningFiles()).resolves.toBeUndefined();
  });
});

describe('olderTabs: what the worker says of the app’s tabs', () => {
  const setSW = (value) => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value });
  const answers = (n) => ({ postMessage: vi.fn((m, [port]) => { if (m.type === 'OLDER_TABS') port.postMessage(n); }) });
  it('passes on what it says, asks the active worker of a page that has no controller, and is 0 with no worker', async () => {
    setSW({ controller: answers(2) });
    expect(await olderTabs()).toBe(2);
    setSW({ controller: null, getRegistration: async () => ({ active: answers(1) }) });
    expect(await olderTabs()).toBe(1);
    setSW({ controller: null, getRegistration: async () => undefined });
    expect(await olderTabs()).toBe(0);
  });
  it('a worker that says nothing (an older one) counts as a tab that does not answer', async () => {
    vi.useFakeTimers();
    setSW({ controller: { postMessage() {} } });
    const said = olderTabs();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await said).toBe(1);
    vi.useRealTimers();
  });
});
