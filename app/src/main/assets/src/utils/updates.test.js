// @ts-nocheck
/* The app updates itself under the reader, and not while he writes. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { registerServiceWorker, warmMeaningFiles, warmMeaningSearch } from './sw-register.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { _resetToasts } from './toast.js';
import { UPDATE_RELOAD_FLAG } from './update-toast.js';
import { holdUpdateReload, _resetForTests as _resetHolds, updateHolds, whenUpdateUnheld, _resetForTests, readerIsTyping, TYPING_IDLE_MS, TYPING_RECHECK_MS, UPDATE_PAUSE_MS } from './update-hold.js';
import { DataSafety } from './data-safety.js';

const mockStores = vi.hoisted(() => ({ list: /** @type {any[]} */ ([]) }));
vi.mock('../stores/cached-store.js', async (importOriginal) => ({
  .../** @type {any} */ (await importOriginal()),
  registeredStores: () => mockStores.list,
}));

// ds2: a held reload waits for the stores' writes; the cases below hand it their own.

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

  /* INVISIBLE-RELOAD: past the boot window with the app in the foreground, the
     user is mid-letter — reloading there yanks them out. Wait for the next
     background instead; they come back to the new build. */
  it('reloads a mid-session VISIBLE page immediately — wherever the reader is (Corbin, 2026-09-10)', () => {
    // "toast and update should happen no matter what screen user happens to be
    // on." The visible-mid-session deferral (wait for backgrounding, or offer a
    // Reload toast) is gone; the app's own state restore across the reload is
    // the safety. No toast is offered. The takeover flag IS set, before the
    // reload: reload() does not unload the page in the same tick, and a lazy
    // load in that gap must refuse (lazy-loader.test.js drives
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
    beforeEach(() => { vi.spyOn(document, 'hidden', 'get').mockReturnValue(false); sessionStorage.clear(); });

    it('REPRO: the page stays and asks for the worker when Chrome is done deleting, not before; once it is back and the last of it saved, it reloads, and calls it no update', async () => {
      const save = vi.spyOn(DataSafety, 'saveLatest').mockResolvedValue('unchanged');
      const register = vi.spyOn(navigator.serviceWorker, 'register');
      registerServiceWorker();
      navigator.serviceWorker.controller = null;
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      controllerChangeHandler();
      await vi.advanceTimersByTimeAsync(1000);
      const soon = register.mock.calls.length;   // asked for at once, the site's storage answered nothing more until Chrome was started again (12-31)
      await vi.advanceTimersByTimeAsync(9000);
      vi.useRealTimers();
      expect([soon, reloadSpy.mock.calls.length, save.mock.calls.length, register.mock.calls.length]).toEqual([1, 0, 0, 2]);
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

    it('a build found waiting when the app comes back on screen is asked, however short the time away', async () => {
      const reg = await open();
      const w = fakeWorker();
      reg.waiting = w;                 // left waiting by an older worker, or its own skipWaiting failed
      setVisibility('hidden');
      setVisibility('visible');
      expect(w.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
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
    expect(toastEl.textContent).toMatch(/didn’t install/i);
  });

  it('on a first visit it is recorded and nothing is said: no app here "works as before" (12-23)', () => {
    /** @type {any} */ (navigator.serviceWorker).controller = null;
    registerServiceWorker();
    messageHandler({ data: { type: 'INSTALL_REFUSED', url: './dist/bundle-a.js' } });
    expect(DiagnosticLog.entries().some((e) => e.msg.includes('install refused'))).toBe(true);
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

describe('the files of the meaning search', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete /** @type {any} */ (navigator).serviceWorker;
  });

  /** navigator.serviceWorker with a controller (or none) that can announce a takeover. */
  function stubWorker(/** @type {boolean} */ controlled) {
    const sw = Object.assign(new EventTarget(), { controller: controlled ? {} : null });
    Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
    return sw;
  }

  /** fetch that names what it was asked for, and a manifest naming three files. */
  function stubFetch(/** @type {string[]} */ got) {
    vi.stubGlobal('fetch', async (/** @type {URL} */ u) => {
      got.push(String(u).replace(/^.*\/semantic\//, ''));
      return String(u).endsWith('manifest.json')
        ? { ok: true, json: async () => ({ files: ['vocab.txt', 'model.onnx', 'units-1.bin'] }) }
        : { ok: true, blob: async () => new Blob(['x']) };
    });
  }

  describe('warmMeaningFiles', () => {
    it('fetches the manifest, then every file it names, reading each through', async () => {
      stubWorker(true);
      const got = [];
      stubFetch(got);
      await warmMeaningFiles();
      expect(got).toEqual(['manifest.json', 'vocab.txt', 'model.onnx', 'units-1.bin']);
    });
    it('begins no further file while a recording he asked for is on its way (12-24)', async () => {
      stubWorker(true);
      const got = [];
      stubFetch(got);
      let coming = true;
      vi.stubGlobal('AudioPlayer', { needsLine: () => coming });
      vi.useFakeTimers();
      const done = warmMeaningFiles();
      await vi.advanceTimersByTimeAsync(30000);
      expect(got).toEqual(['manifest.json']);
      coming = false;
      await vi.advanceTimersByTimeAsync(500);
      await done;
      expect(got).toHaveLength(4);
    });
    it('a file already in the worker’s store is not read again', async () => {
      stubWorker(true);
      const got = [];
      stubFetch(got);
      vi.stubGlobal('caches', {
        open: async (/** @type {string} */ name) => ({
          match: async (/** @type {string} */ u) => (name === 'vot-semantic-v1' && /\/(vocab\.txt|model\.onnx)$/.test(String(u)) ? { ok: true } : undefined),
        }),
      });
      await warmMeaningFiles();
      expect(got).toEqual(['manifest.json', 'units-1.bin']);
    });
  });

  describe('warmMeaningSearch', () => {
    /* platform-2 (audit 2026-11-23): "Data Saver on: they wait" held only for this warm-up; the same gate as the
       launch build's (download-gate bulkDownloadsOk) now holds it on mobile data and on a phone that cannot tell. */
    it('Data Saver, mobile data or an iPhone: no warm-up at all', async () => {
      vi.useFakeTimers();
      stubWorker(true);
      for (const [conn, ua] of /** @type {Array<[any, string]>} */ ([[{ type: 'wifi', saveData: true }, 'Windows NT'], [{ type: 'cellular' }, 'Android Mobile'], [undefined, 'iPhone']])) {
        Object.defineProperty(navigator, 'connection', { value: conn, configurable: true });
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
        const got = [];
        stubFetch(got);
        warmMeaningSearch();
        await vi.advanceTimersByTimeAsync(120 * 1000);
        expect(got).toEqual([]);
      }
      delete /** @type {any} */ (navigator).connection;
    });
    it('an iPhone, or a phone with mobile data alone, that holds the files looks once in two weeks for what changed; not on Data Saver or with Download only on Wi-Fi', async () => {
      const DAY = 24 * 60 * 60 * 1000, looks = async (/** @type {any} */ conn, /** @type {any} */ settings = {}) => {
        Object.defineProperty(navigator, 'connection', { value: conn, configurable: true });
        vi.stubGlobal('StateStore', { get: () => ({ settings }) });
        const got = [];
        stubFetch(got);
        warmMeaningSearch();
        await vi.advanceTimersByTimeAsync(120 * 1000);
        return got;
      };
      vi.useFakeTimers();
      stubWorker(true);
      localStorage.removeItem('vot-meaning-looked');
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
      vi.stubGlobal('caches', { open: async () => ({ keys: async () => [{ url: 'https://x/semantic/units-0.bin' }], match: async (/** @type {string} */ u) => (/\/(vocab\.txt|model\.onnx)$/.test(String(u)) ? { ok: true } : undefined) }) });
      for (const [conn, set] of [[{ type: 'cellular', saveData: true }, {}], [{ type: 'cellular' }, { downloadWifiOnly: true }]]) expect(await looks(conn, set)).toEqual([]);
      expect(await looks(undefined)).toEqual(['manifest.json', 'units-1.bin']);
      expect(await looks(undefined)).toEqual([]);
      await vi.advanceTimersByTimeAsync(14 * DAY);
      expect(await looks({ type: 'cellular' })).toEqual(['manifest.json', 'units-1.bin']);
      delete /** @type {any} */ (navigator).connection;
      localStorage.removeItem('vot-meaning-looked');
    });
  });
});

describe('held while he writes', () => {
  beforeEach(() => _resetForTests());

  describe('the update hold', () => {
    it('names what holds it, and runs the waiters only when the LAST hold lets go', () => {
      const fn = vi.fn();
      whenUpdateUnheld(fn);
      expect(fn).toHaveBeenCalledTimes(1);              // nothing held: at once
      const releaseNote = holdUpdateReload('note');
      const releaseMemo = holdUpdateReload('recording');
      expect(updateHolds()).toEqual(['note', 'recording']);
      whenUpdateUnheld(fn);
      releaseNote();
      expect(fn).toHaveBeenCalledTimes(1);
      releaseNote();                                    // twice is harmless: it does not free the memo's hold
      expect(updateHolds()).toEqual(['recording']);
      releaseMemo();
      expect(fn).toHaveBeenCalledTimes(2);
      expect(updateHolds()).toEqual([]);
      releaseMemo();
      expect(fn).toHaveBeenCalledTimes(2);              // a waiter runs once
    });

    it('a waiter that throws does not stop the next', () => {
      const release = holdUpdateReload('backup');
      const after = vi.fn();
      whenUpdateUnheld(() => { throw new Error('x'); });
      whenUpdateUnheld(after);
      release();
      expect(after).toHaveBeenCalledTimes(1);
    });
  });

  // 2026-12-23: an update reloaded the page between two words of a journal entry, and dropped a name typed in a sheet.
  describe('the keys hold it too', () => {
    beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = '<textarea id="page"></textarea><input type="checkbox" id="box"><div role="dialog"><input id="name"></div>'; });
    afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });
    const type = (id, value) => {
      const el = /** @type {any} */ (document.getElementById(id));
      el.focus(); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true }));
      return el;
    };

    // Corbin 11-20: a reader in the middle of something does not make an update wait. So never between two letters, and
    // no longer than the first short pause, though the field keeps the focus.
    it('on a page: until the field is left, or the first short pause', () => {
      const fn = vi.fn();
      const el = type('page', 'a word');
      expect(updateHolds()).toEqual(['typing']);
      whenUpdateUnheld(fn);
      vi.advanceTimersByTime(UPDATE_PAUSE_MS - 2000);
      type('page', 'a word more');
      vi.advanceTimersByTime(UPDATE_PAUSE_MS - 2000);
      expect(fn).not.toHaveBeenCalled();
      vi.advanceTimersByTime(2000 + TYPING_RECHECK_MS);
      expect(fn).toHaveBeenCalledTimes(1);
      expect(updateHolds()).toEqual([]);
      expect(readerIsTyping(), 'the late-load remount waits longer').toBe(true);
      vi.advanceTimersByTime(TYPING_IDLE_MS);
      expect(readerIsTyping()).toBe(false);
      type('page', 'again');
      whenUpdateUnheld(fn);
      el.blur();
      vi.advanceTimersByTime(TYPING_RECHECK_MS);
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('in a sheet: as long as there are words in its field, the phone\'s Done or not; a box ticked holds nothing', () => {
      const el = type('name', 'My noteb');
      vi.advanceTimersByTime(TYPING_IDLE_MS * 10);
      expect(updateHolds()).toEqual(['typing']);
      el.blur();
      expect(updateHolds(), 'the keyboard is down, the name is not saved').toEqual(['typing']);
      el.value = '';
      expect(updateHolds(), 'nothing in it to lose').toEqual([]);
      el.value = 'My notebook';
      el.closest('div').remove();
      expect(updateHolds()).toEqual([]);
      type('box', 'on');
      expect(updateHolds()).toEqual([]);
    });
  });
});
