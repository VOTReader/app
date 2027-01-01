// @ts-nocheck
/* Recordings kept by the web app: saved, updated, paused, out of room, and two tabs at once. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformStream } from 'node:stream/web';
import { OfflineAudio } from './offline-audio.js';
import { WebOfflineAudio, OFFLINE_AUDIO_CACHE, RELAY } from './offline-audio-web.js';

describe('one tab', () => {
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const SW_URL = 'https://votreader.github.io/app/service-worker.js';

  /** Cache Storage as the browser keeps it: a put reads the whole body, keys are URLs. */
  function fakeCaches() {
    const buckets = new Map();
    const bucket = (name) => {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const m = buckets.get(name);
      const k = (r) => (typeof r === 'string' ? r : r.url);
      return {
        keys: async () => [...m.keys()].map((url) => ({ url })),
        match: async (r) => { const e = m.get(k(r)); return e ? new Response(e.bytes.slice(0), { headers: e.headers }) : undefined; },
        put: async (r, res) => { const bytes = new Uint8Array(await res.arrayBuffer()); m.set(k(r), { bytes, headers: new Headers(res.headers) }); },
        delete: async (r) => m.delete(k(r)),
      };
    };
    return { open: async (name) => bucket(name), has: async (name) => buckets.has(name), _buckets: buckets };
  }

  /** The relay: a body of `n` bytes, a Content-Length of `len` (a cut-off download when they differ). */
  function relayResponse(n, len = n, status = 200) {
    return new Response(status === 200 ? new Uint8Array(n) : null, { status, headers: { 'Content-Length': String(len) } });
  }

  let caches;
  let fetchMock;
  const defs = [];
  function define(obj, name, value) {
    const had = Object.getOwnPropertyDescriptor(obj, name);
    Object.defineProperty(obj, name, { value, configurable: true, writable: true });
    defs.push(() => { if (had) Object.defineProperty(obj, name, had); else delete obj[name]; });
  }

  beforeEach(() => {
    caches = fakeCaches();
    fetchMock = vi.fn(async (url, init) => (init && init.method === 'HEAD' ? relayResponse(0, 1234) : relayResponse(5000)));
    define(window, 'isSecureContext', true);
    define(window, 'caches', caches);
    define(globalThis, 'caches', caches);
    define(globalThis, 'fetch', fetchMock);
    define(navigator, 'serviceWorker', { controller: { scriptURL: SW_URL } });
    define(navigator, 'storage', { estimate: async () => ({ quota: 1e9, usage: 1e6 }), persist: vi.fn(async () => true) });
    try { localStorage.clear(); } catch (_e) { /* no storage */ }
    WebOfflineAudio._reset();
    OfflineAudio._reset();
  });
  afterEach(() => {
    while (defs.length) defs.pop()();
    WebOfflineAudio._reset();
    OfflineAudio._reset();
  });

  const ready = () => vi.waitFor(() => expect(OfflineAudio.freeBytes()).toBeGreaterThan(0));

  describe('offline-audio-web (cf1)', () => {
    // The letter recordings lose the picture in front of them (tools/slim-audio-release.py). Chrome keeps a half-fetched
    // file and asks only for the rest; the relay's 206 is the new file's, and a file of the same size came out as the
    // front of the old one and the back of the new (12-22, measured). So the browser's own cache is passed by.
    it('a download cut off while its file was replaced starts over, and holds nothing of the old one', async () => {
      const [old, fresh] = [new Uint8Array(9000).fill(1), new Uint8Array(5000).fill(2)];
      let browserKept = null;
      fetchMock.mockImplementation(async (_url, init = {}) => {
        if (init.method === 'HEAD') return relayResponse(0, 5000);
        if (!browserKept) {
          browserKept = old.slice(0, 3000);
          return new Response(browserKept, { headers: { 'Content-Length': '9000' } });   // the connection broke
        }
        const body = fresh.slice();
        if (init.cache !== 'no-store') body.set(browserKept, 0);
        return new Response(body, { headers: { 'Content-Length': '5000' } });
      });
      WebOfflineAudio._setTiming({ retry: [5] });
      await ready();
      OfflineAudio.download([{ url: URL_OF('cut'), key: 'one:cut', title: 'Cut' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('cut'))).toBe(true));
      const kept = await (await caches.open(OFFLINE_AUDIO_CACHE)).match(URL_OF('cut'));
      expect(new Uint8Array(await kept.arrayBuffer())).toEqual(fresh);
      for (const [, init] of fetchMock.mock.calls) expect(init).toMatchObject({ cache: 'no-store' });
      expect(fetchMock.mock.calls.some(([, init]) => init.headers)).toBe(false);   // never a Range of its own
    });

    it('saves a recording through the relay, and the player loads the service worker copy, signal or none', async () => {
      await ready();
      define(navigator, 'onLine', false);
      expect(OfflineAudio.webSrc(URL_OF('a'))).toBe(URL_OF('a'));   // not saved: GitHub's own URL
      define(navigator, 'onLine', true);
      expect(OfflineAudio.download([{ url: URL_OF('a'), key: 'one:a', title: 'A Letter' }])).toBe(true);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('a'))).toBe(true));
      define(navigator, 'onLine', false);
      expect(fetchMock).toHaveBeenCalledWith(RELAY + 'audio-v1/a.mp3', expect.objectContaining({ credentials: 'omit' }));
      expect(OfflineAudio.items()).toEqual([expect.objectContaining({ url: URL_OF('a'), key: 'one:a', title: 'A Letter', bytes: 5000 })]);
      expect(OfflineAudio.totalBytes()).toBe(5000);
      expect(OfflineAudio.webSrc(URL_OF('a'))).toBe('https://votreader.github.io/app/offline-audio/audio-v1/a.mp3');
      // With a signal too, a saved recording plays its saved copy (brief section 7 item 2): on a weak signal the stream
      // failed and said "No signal" with the file on the phone.
      define(navigator, 'onLine', true);
      expect(OfflineAudio.webSrc(URL_OF('a'))).toBe('https://votreader.github.io/app/offline-audio/audio-v1/a.mp3');
      expect(navigator.storage.persist).toHaveBeenCalledTimes(1);
      const stored = await (await caches.open(OFFLINE_AUDIO_CACHE)).match(URL_OF('a'));
      expect((await stored.arrayBuffer()).byteLength).toBe(5000);
    });

    it('what was saved is still there after a reload', async () => {
      await ready();
      OfflineAudio.download([{ url: URL_OF('b'), key: 'two:b', title: 'Título “quoted”' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true));
      WebOfflineAudio._reset();
      OfflineAudio._reset();
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true));
      expect(OfflineAudio.items()[0]).toEqual(expect.objectContaining({ key: 'two:b', title: 'Título “quoted”', bytes: 5000 }));
    });

    it('a recording the browser cleared from the cache stops looking saved once the cache is read', async () => {
      await ready();
      OfflineAudio.download([{ url: URL_OF('b'), key: 'two:b', title: 'B' }, { url: URL_OF('c'), key: 'two:c', title: 'C' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('c'))).toBe(true));
      await (await caches.open(OFFLINE_AUDIO_CACHE)).delete(URL_OF('b'));   // evicted under storage pressure
      WebOfflineAudio._reset();
      OfflineAudio._reset();
      expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true);              // the index still says so for a moment
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(false));
      expect(OfflineAudio.isSaved(URL_OF('c'))).toBe(true);
      WebOfflineAudio._reset();
      OfflineAudio._reset();
      expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(false);             // and the index learned it
    });

    it('no room waits for space (said once to a screen reader), and a Remove lets it go on', async () => {
      await ready();
      OfflineAudio.download([{ url: URL_OF('g'), key: 'k', title: 't' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('g'))).toBe(true));
      navigator.storage.estimate = async () => ({ quota: 1e6, usage: 999000 });
      OfflineAudio.download([{ url: URL_OF('f'), key: 'k', title: 't' }]);
      await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
      expect(OfflineAudio.failureOf(URL_OF('f'))).toBe(null);
      expect(OfflineAudio.statusOf(URL_OF('f'))).toBe('queued');
      expect(OfflineAudio.news().text).toBe('Not enough room on this phone. Free some space, and the downloads continue.');
      navigator.storage.estimate = async () => ({ quota: 1e9, usage: 1e6 });
      OfflineAudio.remove([URL_OF('g')]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('f'))).toBe(true));
    });

    it('removes one, then all', async () => {
      await ready();
      OfflineAudio.download([{ url: URL_OF('r1'), key: 'k', title: 't' }, { url: URL_OF('r2'), key: 'k', title: 't' }]);
      await vi.waitFor(() => expect(OfflineAudio.items()).toHaveLength(2));
      define(navigator, 'onLine', false);
      OfflineAudio.remove([URL_OF('r1')]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r1'))).toBe(false));
      expect(await (await caches.open(OFFLINE_AUDIO_CACHE)).match(URL_OF('r1'))).toBeUndefined();
      expect(OfflineAudio.webSrc(URL_OF('r1'))).toBe(URL_OF('r1'));
      OfflineAudio.removeAll();
      await vi.waitFor(() => expect(OfflineAudio.items()).toHaveLength(0));
    });
  });

  /* ra6 (Corbin 2026-10-14, brief design-10): Download only on Wi-Fi. Chrome on Android reports
     navigator.connection.type; on 'cellular' with the switch on, the queue waits and the rows say so. */
  describe('offline-audio-web: Download only on Wi-Fi (ra6)', () => {
    let gate;
    let conn;
    beforeEach(async () => {
      gate = await import('./download-gate.js');
      gate._resetDownloadGate();
      conn = new EventTarget();
      conn.type = 'cellular';
      conn.move = (t) => { conn.type = t; conn.dispatchEvent(new Event('change')); };
      define(navigator, 'connection', conn);
    });
    afterEach(() => { gate._resetDownloadGate(); });
    const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD'));

    it('on mobile data a download waits, the rows hear it waits, and it goes on by itself on Wi-Fi', async () => {
      await ready();
      gate.setWifiOnly(true);
      OfflineAudio.download([{ url: URL_OF('m1'), key: 'one:m1', title: 'M1' }]);
      await new Promise((r) => setTimeout(r, 20));
      expect(gets()).toHaveLength(0);
      expect(OfflineAudio.statusOf(URL_OF('m1'))).toBe('queued');
      await vi.waitFor(() => expect(OfflineAudio.waiting()).toBe(true));
      conn.move('wifi');
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m1'))).toBe(true));
      expect(OfflineAudio.waiting()).toBe(false);
    });
  });

  // dl-d2 in a browser (BRIDGE.md, downloads brief 3f): Pause / Resume all, the saved queue, waits, left and batch.
  describe('offline-audio-web: the queue (dl-d2)', () => {
    const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD')).map((c) => c[0]);
    /** The next GET hangs until aborted, or until the returned release() answers it. */
    const hangNext = () => {
      let release = () => {};
      fetchMock.mockImplementationOnce((_u, init) => new Promise((r, j) => {
        release = () => r(relayResponse(5000));
        if (init && init.signal) init.signal.addEventListener('abort', () => j(new DOMException('aborted', 'AbortError')));
      }));
      return () => release();
    };
    const three = () => [1, 2, 3].map((i) => ({ url: URL_OF('r' + i), key: 'one:r' + i, title: 'Letter ' + i, bytes: 5000 }));

    it('Pause all stops the ones on their way and holds the queue; Resume all goes on from the head', async () => {
      await ready();
      hangNext(); hangNext();
      OfflineAudio.download(three().slice(0, 2));
      await vi.waitFor(() => expect(gets()).toHaveLength(2));   // on their way: the relay asked
      expect(OfflineAudio.pause()).toBe(true);
      await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('r1'))).toBe('queued'));
      expect(OfflineAudio.paused()).toBe(true);
      expect(OfflineAudio.reason()).toBe('paused');
      expect(OfflineAudio.failureOf(URL_OF('r1'))).toBe(null);
      await new Promise((r) => setTimeout(r, 20));
      expect(gets()).toHaveLength(2);
      expect(OfflineAudio.resume()).toBe(true);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r2'))).toBe(true));
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r1'))).toBe(true));
      expect(gets()).toEqual(['r1', 'r2', 'r1', 'r2'].map((n) => RELAY + 'audio-v1/' + n + '.mp3'));
      expect(OfflineAudio.batch()).toEqual(expect.objectContaining({ done: 2, total: 2, failed: 0, bytes: 10000, doneBytes: 10000 }));
      expect(OfflineAudio.paused()).toBe(false);
    });

    // dl-rework D (defect 15): a restored queue waited as 'closed' for a Resume tap; it goes on by itself now.
    it('a queue left when the page closed goes on by itself at the next open, titles and all', async () => {
      await ready();
      hangNext(); hangNext(); hangNext();
      OfflineAudio.download(three());
      await vi.waitFor(() => expect(gets()).toHaveLength(3));   // on their way: the relay asked
      WebOfflineAudio._reset();   // the page closes
      OfflineAudio._reset();
      fetchMock.mockClear();
      const releases = [];
      for (let i = 0; i < 3; i++) fetchMock.mockImplementationOnce(() => new Promise((r) => { releases.push(() => r(relayResponse(5000))); }));
      await ready();
      await vi.waitFor(() => expect(gets()).toHaveLength(3));
      expect(OfflineAudio.paused()).toBe(false);
      expect(OfflineAudio.queue().map((q) => q.title).sort()).toEqual(['Letter 1', 'Letter 2', 'Letter 3']);
      releases.forEach((r) => r());
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r1'))).toBe(true));
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r3'))).toBe(true));
      expect(OfflineAudio.reason()).toBe(null);
      expect(localStorage.getItem('vot.offlineAudioQueue')).toBe(null);
    });

    // dl-rework D (defect 14): a connection that stopped without an error held the browser's queue for good.
    it('a transfer with no bytes for the stall time is aborted and tried again', async () => {
      await ready();
      WebOfflineAudio._setTiming({ stall: 60, retry: [5] });
      let cancelled = false;
      fetchMock.mockImplementationOnce(async () => new Response(new ReadableStream({
        start(c) { c.enqueue(new Uint8Array(100)); },   // a first chunk, then nothing ever again
        cancel() { cancelled = true; },
      }), { headers: { 'Content-Length': '5000' } }));
      OfflineAudio.download([{ url: URL_OF('st'), key: 'k', title: 't' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('st'))).toBe(true), { timeout: 3000 });
      expect(gets()).toHaveLength(2);
      expect(cancelled).toBe(true);
      expect(OfflineAudio.items()[0].bytes).toBe(5000);
    });

    it('Cancel all empties the queue and a later download starts unpaused', async () => {
      await ready();
      hangNext(); hangNext(); hangNext();
      OfflineAudio.download(three());
      await vi.waitFor(() => expect(gets()).toHaveLength(3));   // on their way: the relay asked
      OfflineAudio.pause();
      OfflineAudio.cancelAll();
      await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('r1'))).toBe('none'));
      expect(OfflineAudio.paused()).toBe(false);
      expect(localStorage.getItem('vot.offlineAudioQueue')).toBe(null);
      OfflineAudio.download([{ url: URL_OF('r9'), key: 'k', title: 't' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r9'))).toBe(true));
    });
  });

  // lw-data-24.1 (audio review HIGH 1): a write the browser refused for room (QuotaExceededError) while the estimate still
  // said there was room, or with no estimate at all (an iPhone Home Screen app on iOS 16.4-16.x), was fetched again in
  // full every 30 s, for ever, three at a time.
  describe('offline-audio-web: a write refused for room', () => {
    const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD')).map((c) => c[0]);
    /** Every write into the downloads cache is refused for room (the body is read first, as the browser does). */
    const refuseWrites = () => {
      let refusing = true;
      const open = caches.open;
      caches.open = async (name) => {
        const b = await open(name);
        return { ...b, put: async (r, res) => { if (!refusing) return b.put(r, res); await res.arrayBuffer(); throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); } };
      };
      return () => { refusing = false; };
    };
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const asked = (ids) => ids.map((id) => ({ url: URL_OF(id), key: 'k:' + id, title: 'T ' + id }));

    it('the estimate saying there is room: the refused one is not fetched again by itself, and waits for room', async () => {
      await ready();
      WebOfflineAudio._setTiming({ space: 10 });
      refuseWrites();
      OfflineAudio.download(asked(['q1']));
      await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
      await pause(150);   // fifteen of its rechecks
      expect(gets()).toEqual([RELAY + 'audio-v1/q1.mp3']);
      expect(OfflineAudio.statusOf(URL_OF('q1'))).toBe('queued');   // no room is never a failure: it waits
      expect(OfflineAudio.failureOf(URL_OF('q1'))).toBe(null);
      expect(OfflineAudio.news().text).toBe('Not enough room on this phone. Free some space, and the downloads continue.');
    });
  });

  // lw-data-24.3 (audio review MED 3): the web never noticed a recording uploaded again (same URL, new bytes: the
  // read-along timings are made on the new ones), and Update did nothing there. The phone app reads the release listing;
  // a page may reach only the relay, so it asks the relay the size (HEAD), a few at a time, each at most every 6 h.
  describe('offline-audio-web: a recording uploaded again', () => {
    /** The relay: GETs give `body` bytes, HEADs say `head` bytes (per id; 5000 when not named). */
    const relay = (/** @type {Record<string, number>} */ head, /** @type {Record<string, number>} */ body = {}) => {
      fetchMock.mockImplementation(async (url, init) => {
        const id = String(url).split('/').pop().replace('.mp3', '');
        if (init && init.method === 'HEAD') return relayResponse(0, head[id] || 5000);
        return relayResponse(body[id] || 5000);
      });
    };
    /** Recordings saved on an earlier day (5000 bytes each): in the cache before the page reads it. */
    const saveAll = async (ids) => {
      const cache = await caches.open(OFFLINE_AUDIO_CACHE);
      for (const id of ids) {
        await cache.put(URL_OF(id), new Response(new Uint8Array(5000), { headers: {
          'Content-Type': 'audio/mpeg', 'X-Vot-Key': 'k%3A' + id, 'X-Vot-Title': 'T%20' + id, 'X-Vot-Bytes': '5000', 'X-Vot-Saved-At': '1700000000000',
        } }));
      }
      await ready();
      await vi.waitFor(() => { for (const id of ids) expect(OfflineAudio.isSaved(URL_OF(id))).toBe(true); });
    };
    const stored = async (id) => {
      const res = await (await caches.open(OFFLINE_AUDIO_CACHE)).match(URL_OF(id));
      return res ? (await res.arrayBuffer()).byteLength : 0;
    };

    it('Update fetches the new bytes; the old copy plays until the new one is whole, then it is not marked', async () => {
      await saveAll(['u3']);
      relay({ u3: 6200 }, { u3: 6200 });
      OfflineAudio.checkForUpdates();
      await vi.waitFor(() => expect(OfflineAudio.items()[0].stale).toBe(true));
      let release = () => {};
      fetchMock.mockImplementationOnce(() => new Promise((r) => { release = () => r(relayResponse(6200)); }));
      expect(OfflineAudio.update([OfflineAudio.items()[0]])).toBe(true);
      await vi.waitFor(() => expect(OfflineAudio.isUpdating(URL_OF('u3'))).toBe(true));
      expect(await stored('u3')).toBe(5000);              // still the old copy while the new one comes
      expect(OfflineAudio.isSaved(URL_OF('u3'))).toBe(true);
      release();
      await vi.waitFor(() => expect(OfflineAudio.isUpdating(URL_OF('u3'))).toBe(false));
      expect(await stored('u3')).toBe(6200);
      expect(OfflineAudio.items()[0]).toEqual(expect.objectContaining({ bytes: 6200, stale: false }));
    });
  });
});

describe('two tabs', () => {
  const URL_OF = (id) => 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/' + id + '.mp3';
  const SW_URL = 'https://votreader.github.io/app/service-worker.js';

  /** Cache Storage shared by both tabs. */
  function fakeCaches() {
    const buckets = new Map();
    const bucket = (name) => {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const m = buckets.get(name);
      const k = (r) => (typeof r === 'string' ? r : r.url);
      return {
        keys: async () => [...m.keys()].map((url) => ({ url })),
        match: async (r) => { const e = m.get(k(r)); return e ? new Response(e.bytes.slice(0), { headers: e.headers }) : undefined; },
        put: async (r, res) => { const bytes = new Uint8Array(await res.arrayBuffer()); m.set(k(r), { bytes, headers: new Headers(res.headers) }); },
        delete: async (r) => m.delete(k(r)),
      };
    };
    return { open: async (name) => bucket(name), has: async (name) => buckets.has(name), delete: async (name) => buckets.delete(name) };
  }

  /** navigator.locks: exclusive, granted in the order asked; a lock goes when its callback's promise settles. */
  function fakeLocks() {
    /** @type {Map<string, Array<() => void>>} */
    const lines = new Map();
    return {
      request(name, opts, cb) {
        if (typeof opts === 'function') { cb = opts; opts = {}; }
        return new Promise((resolve, reject) => {
          const run = () => {
            Promise.resolve().then(() => cb({ name })).then(resolve, reject).finally(() => {
              const q = lines.get(name);
              q.shift();
              if (q.length) q[0](); else lines.delete(name);
            });
          };
          if (!lines.has(name)) { lines.set(name, [run]); run(); return; }
          if (opts && opts.ifAvailable) { Promise.resolve(cb(null)).then(resolve, reject); return; }
          lines.get(name).push(run);
        });
      },
    };
  }

  let fetchMock;
  const defs = [];
  function define(obj, name, value) {
    const had = Object.getOwnPropertyDescriptor(obj, name);
    Object.defineProperty(obj, name, { value, configurable: true, writable: true });
    defs.push(() => { if (had) Object.defineProperty(obj, name, had); else delete obj[name]; });
  }
  const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD')).map((c) => c[0]);
  /** One tab: its own copy of the store module. */
  async function openTab() {
    vi.resetModules();
    return (await import('./offline-audio-web.js')).WebOfflineAudio;
  }
  const savedIn = (tab) => (JSON.parse(tab.offlineAudioState() || '{"items":[]}').items || []).map((it) => it.url).sort();

  let tabs = [];
  beforeEach(() => {
    const caches = fakeCaches();
    fetchMock = vi.fn(async (url, init) => {
      if (init && init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Length': '5000' } });
      // A little time on the wire, so both tabs are at it at once.
      await new Promise((r) => setTimeout(r, 15));
      return new Response(new Uint8Array(5000), { status: 200, headers: { 'Content-Length': '5000' } });
    });
    define(window, 'isSecureContext', true);
    define(window, 'caches', caches);
    define(globalThis, 'caches', caches);
    define(globalThis, 'fetch', fetchMock);
    // vmThreads' jsdom VM context omits WHATWG Streams globals (unlike forks, which inherit Node's).
    // offline-audio-web's _run() uses TransformStream to count bytes, so without it every download throws
    // ReferenceError (caught as a 'network' retry) and all 6 tests time out with savedIn === [].
    if (typeof globalThis.TransformStream !== 'function') define(globalThis, 'TransformStream', TransformStream);
    define(navigator, 'serviceWorker', { controller: { scriptURL: SW_URL } });
    define(navigator, 'storage', { estimate: async () => ({ quota: 1e9, usage: 1e6 }), persist: vi.fn(async () => true) });
    define(navigator, 'locks', fakeLocks());
    try { localStorage.clear(); } catch (_e) { /* none */ }
    tabs = [];
  });
  afterEach(() => {
    for (const t of tabs) t._reset();
    while (defs.length) defs.pop()();
  });

  describe('offline-audio-web: two tabs', () => {
    it('the same recordings asked in two tabs are downloaded once, and both tabs know them saved', async () => {
      const a = await openTab();
      const b = await openTab();
      tabs = [a, b];
      const list = JSON.stringify(['x1', 'x2', 'x3', 'x4'].map((id) => ({ url: URL_OF(id), key: 'k:' + id, title: 'T ' + id })));
      a.offlineAudioState(); b.offlineAudioState();   // both read the cache
      await vi.waitFor(() => expect(JSON.parse(a.offlineAudioState()).items).toEqual([]));
      a.offlineAudioSave(list);
      b.offlineAudioSave(list);
      const all = ['x1', 'x2', 'x3', 'x4'].map(URL_OF).sort();
      await vi.waitFor(() => { expect(savedIn(a)).toEqual(all); expect(savedIn(b)).toEqual(all); }, { timeout: 3000 });
      expect(gets()).toHaveLength(4);
      expect(new Set(gets()).size).toBe(4);
    });

    // lw-data-24b (review MED 2): Pause all (or the Wi-Fi gate) returned before the lock was let go, so the other tab's
    // downloads sat in line, with no reason shown, until this one resumed or closed.
    it('Pause all in one tab lets the other tab download', async () => {
      // A's downloads hang until they are stopped (Pause aborts them).
      const base = fetchMock.getMockImplementation();
      fetchMock.mockImplementation((url, init) => (/pp\d/.test(String(url)) && !(init && init.method === 'HEAD')
        ? new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))
        : base(url, init)));
      const a = await openTab();
      const b = await openTab();
      tabs = [a, b];
      a.offlineAudioState(); b.offlineAudioState();
      await vi.waitFor(() => expect(JSON.parse(b.offlineAudioState()).items).toEqual([]));
      a.offlineAudioSave(JSON.stringify(['pp1', 'pp2', 'pp3', 'pp4'].map((id) => ({ url: URL_OF(id), key: 'k:' + id, title: 'T ' + id }))));
      await vi.waitFor(() => expect(JSON.parse(a.offlineAudioState()).actives.length).toBeGreaterThan(0));
      a.offlineAudioPause();
      await vi.waitFor(() => expect(JSON.parse(a.offlineAudioState()).actives).toEqual([]));
      b.offlineAudioSave(JSON.stringify([{ url: URL_OF('p9'), key: 'k:p9', title: 'T p9' }]));
      await vi.waitFor(() => expect(savedIn(b)).toContain(URL_OF('p9')), { timeout: 3000 });
    });
  });
});
