// @ts-nocheck
/* What's new: the changes since he last looked, once. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { unseenItems, takeNewItems, openWhatsNew, LAST_SEEN_NOTE_KEY, OPEN_EVENT, RECENT_COUNT } from './whats-new.js';
import { getBuildVersion, fetchServerBuildVersion } from './build-version.js';

describe('the list', () => {
  const day = (s, h = 12) => new Date(s + 'T00:00:00').getTime() + h * 3600000;
  const DOC = { since: day('2026-10-22'), items: [
    { t: day('2026-10-23', 9), text: 'Build your own reading plan.' },
    { t: day('2026-10-23', 8), text: 'The daily reminder.' },
    { t: day('2026-10-21'), text: 'An older change.' },
  ] };
  const serve = (body, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body })));

  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  describe('unseenItems', () => {
    it('the items newer than what the profile was told; the first time, newer than the release\'s since', () => {
      expect(unseenItems(DOC, null).map((i) => i.text)).toEqual(['Build your own reading plan.', 'The daily reminder.']);
      expect(unseenItems(DOC, day('2026-10-23', 8)).map((i) => i.text)).toEqual(['Build your own reading plan.']);
      expect(unseenItems(DOC, day('2026-10-24'))).toEqual([]);
    });
  });

  describe('takeNewItems', () => {
    const real = setTimeout;
    beforeEach(() => { vi.stubGlobal('setTimeout', (fn, ms) => real(fn, ms / 20)); });   // a clock twenty times as fast: one window waits for the other
    it('returns what is new once, then nothing: the key moves to the newest item', async () => {
      serve(DOC);
      expect((await takeNewItems()).length).toBe(2);
      expect(localStorage.getItem(LAST_SEEN_NOTE_KEY)).toBe(String(day('2026-10-23', 9)));
      expect(await takeNewItems()).toEqual([]);
    });
    it('two windows that come up together: one is told (12-31: both were, now and then)', async () => {
      serve(DOC);
      // What one window writes reaches the other 50 ms later; the browser's locks are the same for both.
      let kept = null, last = Promise.resolve();
      vi.stubGlobal('localStorage', { getItem: () => kept, setItem: (_k, v) => { setTimeout(() => { kept = v; }, 50); } });
      vi.stubGlobal('navigator', { locks: { request: (_n, fn) => { const p = last.then(fn); last = p; return p; } } });
      expect((await Promise.all([takeNewItems(), takeNewItems()])).map((i) => i.length).sort()).toEqual([0, 2]);
      vi.stubGlobal('navigator', { locks: { request: () => Promise.reject(new Error('refused')) } });
      kept = null;
      expect((await takeNewItems()).length, 'no lock to be had: told all the same').toBe(2);
    });
    it('a list that cannot be read says nothing and leaves the key alone', async () => {
      localStorage.setItem(LAST_SEEN_NOTE_KEY, '5');
      serve({}, false);
      expect(await takeNewItems()).toEqual([]);
      vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
      expect(await takeNewItems()).toEqual([]);
      serve({ items: 'nope' });
      expect(await takeNewItems()).toEqual([]);
      expect(localStorage.getItem(LAST_SEEN_NOTE_KEY)).toBe('5');
    });
  });

  describe('openWhatsNew', () => {
    it('opens the sheet with the given items, or the newest from the file (Settings)', async () => {
      const seen = [];
      const on = (e) => seen.push(e.detail.items.length);
      window.addEventListener(OPEN_EVENT, on);
      try {
        await openWhatsNew([DOC.items[0]]);
        const many = { since: 0, items: Array.from({ length: RECENT_COUNT + 5 }, (_, i) => ({ t: 100 - i, text: 'Change ' + i + '.' })) };
        serve(many);
        await openWhatsNew();
        serve({}, false);
        await openWhatsNew();
      } finally { window.removeEventListener(OPEN_EVENT, on); }
      expect(seen).toEqual([1, RECENT_COUNT, 0]);
    });
  });
});

describe('the version', () => {
  const realSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  const realMC = globalThis.MessageChannel;
  const realFetch = globalThis.fetch;

  function setServiceWorker(value) {
    Object.defineProperty(navigator, 'serviceWorker', { value, configurable: true, writable: true });
  }

  /** A MessageChannel stand-in whose port2 is handed to the SW mock. */
  class FakeChannel {
    constructor() {
      this.port1 = { onmessage: null };
      this.port2 = { _channel: this };
    }
  }

  /** A controller that replies (asynchronously) with `reply` on port2. */
  function controllerReplying(reply) {
    return {
      postMessage: vi.fn((msg, ports) => {
        const ch = ports[0]._channel;
        queueMicrotask(() => ch.port1.onmessage(reply));
      }),
    };
  }

  describe('getBuildVersion', () => {
    beforeEach(() => { globalThis.MessageChannel = FakeChannel; });
    afterEach(() => {
      vi.useRealTimers();
      globalThis.MessageChannel = realMC;
      if (realSW) Object.defineProperty(navigator, 'serviceWorker', realSW);
      else delete navigator.serviceWorker;
    });

    it('asks with GET_VERSION over port2 and returns the VERSION reply', async () => {
      const ctrl = controllerReplying({ data: { type: 'VERSION', cacheVersion: 'v1.0.2-abc', corpusVersion: 'c42' } });
      setServiceWorker({ controller: ctrl });
      await expect(getBuildVersion()).resolves.toEqual({ cacheVersion: 'v1.0.2-abc', corpusVersion: 'c42' });
      const [msg, ports] = ctrl.postMessage.mock.calls[0];
      expect(msg).toEqual({ type: 'GET_VERSION' });
      expect(ports).toHaveLength(1);
    });

    it('times out to null after 3 s when an old SW never answers, and ignores a late reply', async () => {
      vi.useFakeTimers();
      let channel;
      setServiceWorker({ controller: { postMessage: (_m, ports) => { channel = ports[0]._channel; } } });
      const p = getBuildVersion();
      let result = 'pending';
      p.then((v) => { result = v; });
      await vi.advanceTimersByTimeAsync(2999);
      expect(result).toBe('pending');
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toBeNull();
      // A reply arriving after the timeout must not re-resolve with a value.
      channel.port1.onmessage({ data: { type: 'VERSION', cacheVersion: 'late' } });
      await expect(p).resolves.toBeNull();
    });
  });

  describe('fetchServerBuildVersion', () => {
    afterEach(() => { globalThis.fetch = realFetch; });

    const respond = (text, ok = true) => vi.fn(async () => ({ ok, text: async () => text }));

    it('reads the deployed SW with cache:no-store and scrapes both literals', async () => {
      globalThis.fetch = respond("const CACHE_VERSION = 'v1.0.2-6ace992e72';\nconst CORPUS_VERSION = 'corpus-9';\n");
      await expect(fetchServerBuildVersion()).resolves.toEqual({ cacheVersion: 'v1.0.2-6ace992e72', corpusVersion: 'corpus-9' });
      expect(globalThis.fetch).toHaveBeenCalledWith('./service-worker.js', { cache: 'no-store' });
    });
  });
});
