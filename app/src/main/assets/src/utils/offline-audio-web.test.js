// cf1: recordings saved for offline in a browser, through the relay into Cache Storage.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OfflineAudio } from './offline-audio.js';
import { WebOfflineAudio, OFFLINE_AUDIO_CACHE, RELAY, relayUrl } from './offline-audio-web.js';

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
  it('reading the cache at boot tells a screen reader nothing: no "Download finished" with nothing downloaded', async () => {
    const heard = vi.fn();
    OfflineAudio.subscribe(heard);
    expect(OfflineAudio.items()).toEqual([]);
    await ready();
    expect(heard).toHaveBeenCalled();             // the screens still hear that the store has read its cache
    expect(OfflineAudio.news().seq).toBe(0);
  });
  // 12-27: a cache made in the first moments after Chrome's clearing could leave its count of the space without an answer, and every write
  // to the library waits on that count: the app stood there empty, its copy safe and not put back.
  it('the start makes no cache of its own: with nothing saved there is none', async () => {
    OfflineAudio.items();
    await ready();
    expect([...caches._buckets.keys()]).toEqual([]);
    expect(OfflineAudio.items()).toEqual([]);
  });
  it('says of no phone how much it has free: a browser tells what this site may use, and Chrome 10 GB everywhere', async () => {
    OfflineAudio.items();
    await ready();
    expect(OfflineAudio.freeToTell()).toBe(-1);
  });
  it('maps only votreader-assets audio releases to the relay', () => {
    expect(relayUrl(URL_OF('abc'))).toBe(RELAY + 'audio-v1/abc.mp3');
    expect(relayUrl('https://github.com/VOTReader/votreader-songs/releases/download/songs-v1/a.mp3')).toBeNull();
    expect(relayUrl('https://github.com/VOTReader/votreader-assets/releases/download/garden-standard/a.jpg')).toBeNull();
  });

  it('is offered in a browser with Cache Storage and a service worker, never in the phone app or a Safari tab', () => {
    expect(OfflineAudio.available()).toBe(true);
    expect(OfflineAudio.native()).toBe(false);
    define(window, 'AndroidBridge', {});
    expect(WebOfflineAudio.supported()).toBe(false);
    delete window.AndroidBridge;
    define(navigator, 'standalone', false);   // iOS Safari, in a tab
    expect(OfflineAudio.available()).toBe(false);
    define(navigator, 'standalone', true);    // added to the Home Screen
    expect(OfflineAudio.available()).toBe(true);
    define(window, 'isSecureContext', false);
    expect(OfflineAudio.available()).toBe(false);
  });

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

  // Brief section 7 item 3: the persist() answer was ignored, so downloads this browser may clear carried no warning.
  it('says when the browser will not promise to keep the downloads, and stays quiet when it does', async () => {
    define(navigator, 'storage', { estimate: async () => ({ quota: 1e9, usage: 1e6 }), persisted: async () => false, persist: vi.fn(async () => false) });
    await ready();
    expect(OfflineAudio.evictable()).toBe(true);
    OfflineAudio.download([{ url: URL_OF('p'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('p'))).toBe(true));
    expect(navigator.storage.persist).toHaveBeenCalledTimes(1);
    expect(OfflineAudio.evictable()).toBe(true);
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    define(navigator, 'storage', { estimate: async () => ({ quota: 1e9, usage: 1e6 }), persisted: async () => true, persist: vi.fn(async () => true) });
    await ready();
    expect(OfflineAudio.evictable()).toBe(false);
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

  // Downloads brief 2026-10-23 section 7 item 18: the cache was read one entry at a time at a cold start, so for a
  // moment nothing looked saved (Play on a saved row offline said "needs a connection").
  it('what was saved looks saved at the first look after a reload, before the cache is read', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('b'), key: 'two:b', title: 'B' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true);
    expect(WebOfflineAudio.srcFor(URL_OF('b'))).toBe('https://votreader.github.io/app/offline-audio/audio-v1/b.mp3');
    expect(OfflineAudio.items()[0]).toEqual(expect.objectContaining({ key: 'two:b', title: 'B', bytes: 5000 }));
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

  it('a removed recording does not look saved after a reload', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('b'), key: 'two:b', title: 'B' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true));
    OfflineAudio.remove([URL_OF('b')]);
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(false);
  });

  it('a cut-off download is not kept half-saved, and goes on the will-try-again list', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [] });
    fetchMock.mockImplementationOnce(async () => relayResponse(3000, 5000));
    OfflineAudio.download([{ url: URL_OF('c'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.failureOf(URL_OF('c'))).toBe('short'));
    expect(OfflineAudio.isSaved(URL_OF('c'))).toBe(false);
    expect(OfflineAudio.later().map((t) => t.url)).toEqual([URL_OF('c')]);
    expect(await (await caches.open(OFFLINE_AUDIO_CACHE)).match(URL_OF('c'))).toBeUndefined();
  });

  // dl-d2: a failed fetch is tried again at 5, 20 and 60 s; dl-rework D: then it is kept on the will-try-again list
  // (never dropped), and a 404 is the server's answer, not "no network".
  it('a relay 404 is tried 3 more times, then kept to try again later as a server answer, never dropped', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [5, 5, 5], later: [60000] });
    fetchMock.mockImplementation(async () => relayResponse(0, 0, 404));
    OfflineAudio.download([{ url: URL_OF('d'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.failureOf(URL_OF('d'))).toBe('server'));
    expect(OfflineAudio.later()[0].status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(OfflineAudio.batch()).toEqual(expect.objectContaining({ done: 0, total: 1, failed: 1 }));
    expect(OfflineAudio.reason()).toBe('later');
    expect(OfflineAudio.pending().failed.map((t) => t.url)).toEqual([URL_OF('d')]);
    expect(OfflineAudio.later()[0]).toEqual(expect.objectContaining({ reason: 'server', status: 404, tries: 4 }));
    expect(OfflineAudio.later()[0].at).toBeGreaterThan(Date.now());
  });

  /* #60's leak hunt, item 5: a relay refusal (a body with it) or a 200 with no Content-Length gave up on the job
     with the body unread, so its stream and the fetch under it stayed open until GC. Each is cancelled now. */
  it('a refusal or a size-less answer cancels the body it will not read', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [] });
    const bodies = [];
    const answer = (status, headers) => {
      const cancel = vi.fn();
      bodies.push(cancel);
      return new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(10)); }, cancel }), { status, headers });
    };
    fetchMock.mockImplementationOnce(async () => answer(503, {}));
    OfflineAudio.download([{ url: URL_OF('r1'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.failureOf(URL_OF('r1'))).toBe('server'));
    fetchMock.mockImplementationOnce(async () => answer(200, {}));
    OfflineAudio.download([{ url: URL_OF('r2'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.failureOf(URL_OF('r2'))).toBe('nosize'));
    expect(bodies.length, 'PRECONDITION: both answers were fetched').toBe(2);
    await vi.waitFor(() => {
      expect(bodies[0], 'the refusal\'s body').toHaveBeenCalledTimes(1);
      expect(bodies[1], 'the size-less body').toHaveBeenCalledTimes(1);
    });
  });

  it('a fetch that fails once waits as retrying, then saves on the next try', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [60, 60, 60] });
    fetchMock.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch'); });
    OfflineAudio.download([{ url: URL_OF('e'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('retrying'));
    expect(OfflineAudio.statusOf(URL_OF('e'))).toBe('queued');
    expect(OfflineAudio.failureOf(URL_OF('e'))).toBe(null);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('e'))).toBe(true));
    expect(OfflineAudio.reason()).toBe(null);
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

  it('with its size known, no room is seen before a byte is fetched', async () => {
    await ready();
    navigator.storage.estimate = async () => ({ quota: 1e6, usage: 999000 });
    OfflineAudio.download([{ url: URL_OF('h'), key: 'k', title: 't', bytes: 5000 }]);
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('downloads 3 at a time, and a cancel takes waiting ones off the queue', async () => {
    await ready();
    const releases = [];
    for (let i = 0; i < 3; i++) fetchMock.mockImplementationOnce(() => new Promise((r) => { releases.push(() => r(relayResponse(5000))); }));
    OfflineAudio.download([1, 2, 3, 4, 5].map((i) => ({ url: URL_OF('q' + i), key: 'k', title: 't' })));
    await vi.waitFor(() => expect(OfflineAudio.actives()).toHaveLength(3));
    expect([1, 2, 3].map((i) => OfflineAudio.statusOf(URL_OF('q' + i)))).toEqual(['downloading', 'downloading', 'downloading']);
    expect(OfflineAudio.statusOf(URL_OF('q4'))).toBe('queued');
    OfflineAudio.cancel([URL_OF('q4'), URL_OF('q5')]);
    releases.forEach((r) => r());
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('q3'))).toBe(true));
    expect(OfflineAudio.statusOf(URL_OF('q4'))).toBe('none');
    expect(fetchMock).toHaveBeenCalledTimes(3);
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

  // Sweep W63: on the web Remove all removed only what was saved; what was queued or on its way went on
  // downloading, so removed recordings came back. The phone app's removeAll cancels first.
  it('Remove all stops what is queued and on its way too: nothing comes back', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('s1'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('s1'))).toBe(true));
    let release;
    fetchMock.mockImplementationOnce((_u, init) => new Promise((r, j) => {
      release = () => r(relayResponse(5000));
      if (init && init.signal) init.signal.addEventListener('abort', () => j(new DOMException('aborted', 'AbortError')));
    }));
    OfflineAudio.download([1, 2].map((i) => ({ url: URL_OF('w' + i), key: 'k', title: 't' })));
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('w1'))).toBe('downloading'));
    OfflineAudio.removeAll();
    release();
    await vi.waitFor(() => expect(OfflineAudio.items()).toHaveLength(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(OfflineAudio.items()).toHaveLength(0);
    expect(OfflineAudio.statusOf(URL_OF('w1'))).toBe('none');
    expect(OfflineAudio.statusOf(URL_OF('w2'))).toBe('none');
    expect((await (await caches.open(OFFLINE_AUDIO_CACHE)).keys())).toEqual([]);
    // s1, then w1 and w2 side by side (3 at once): nothing after the Remove all.
    expect(fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD'))).toHaveLength(3);
  });

  it('a download whose cancel lands as its last bytes are stored does not stay saved', async () => {
    await ready();
    let put;
    const cache = await caches.open(OFFLINE_AUDIO_CACHE);
    const realOpen = caches.open;
    caches.open = async (name) => {
      const b = await realOpen(name);
      return { ...b, put: (r, res) => new Promise((ok) => { put = async () => { await b.put(r, res); ok(undefined); }; }) };
    };
    OfflineAudio.download([{ url: URL_OF('x1'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(put).toBeTypeOf('function'));
    OfflineAudio.cancel([URL_OF('x1')]);
    await put();
    caches.open = realOpen;
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('x1'))).toBe('none'));
    expect(OfflineAudio.isSaved(URL_OF('x1'))).toBe(false);
    expect(await cache.match(URL_OF('x1'))).toBeUndefined();
  });

  it('looks sizes up with HEAD through the relay', async () => {
    await ready();
    OfflineAudio.requestSizes([URL_OF('s1'), URL_OF('s2')]);
    await vi.waitFor(() => expect(OfflineAudio.sizeOf(URL_OF('s2'))).toBe(1234));
    expect(fetchMock.mock.calls.filter((c) => c[1] && c[1].method === 'HEAD')).toHaveLength(2);
  });

  it('a save asked before the cache is read never fetches a saved recording again', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('x'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('x'))).toBe(true));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    OfflineAudio.download([{ url: URL_OF('x'), key: 'k', title: 't' }]);   // looks unsaved: the cache is not read yet
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('x'))).toBe(true));
    expect(fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD'))).toHaveLength(1);
    expect(await (await caches.open(OFFLINE_AUDIO_CACHE)).match(URL_OF('x'))).toBeDefined();
  });

  it('loads the saved copy whatever the signal', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('h'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('h'))).toBe(true));
    const local = 'https://votreader.github.io/app/offline-audio/audio-v1/h.mp3';
    expect(OfflineAudio.webSrc(URL_OF('h'))).toBe(local);
    define(navigator, 'onLine', false);
    expect(OfflineAudio.webSrc(URL_OF('h'))).toBe(local);
    expect(OfflineAudio.webSameRecording(URL_OF('h'), local)).toBe(true);
    expect(OfflineAudio.webSameRecording(URL_OF('h'), URL_OF('h'))).toBe(true);
    expect(OfflineAudio.webSameRecording(URL_OF('h'), URL_OF('other'))).toBe(false);
  });

  // Refuter of dl-d0 batch A: online the element now holds the saved copy, so a Remove while paused left it holding a
  // URL that no longer counted as the same recording, and Play reloaded it from 0:00 instead of where it was paused.
  it('the saved copy the element holds is still the same recording after it is removed', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('r'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r'))).toBe(true));
    const local = OfflineAudio.webSrc(URL_OF('r'));
    expect(local).toBe('https://votreader.github.io/app/offline-audio/audio-v1/r.mp3');
    OfflineAudio.remove([URL_OF('r')]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r'))).toBe(false));
    expect(OfflineAudio.webSrc(URL_OF('r'))).toBe(URL_OF('r'));
    expect(OfflineAudio.webSameRecording(URL_OF('r'), local)).toBe(true);
    expect(OfflineAudio.webSameRecording(URL_OF('other'), local)).toBe(false);
  });

  it('with no worker controlling the page a saved recording loads the GitHub URL', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('w'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('w'))).toBe(true));
    define(navigator, 'onLine', false);
    expect(OfflineAudio.webSrc(URL_OF('w'))).not.toBe(URL_OF('w'));
    define(navigator, 'serviceWorker', { controller: null });
    expect(OfflineAudio.webSrc(URL_OF('w'))).toBe(URL_OF('w'));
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

  it('dl-d5: an automatic download never starts on mobile data; the listener’s own go past it; Wi-Fi starts it', async () => {
    await ready();   // the switch off (the default): only the automatic one waits
    OfflineAudio.download([{ url: URL_OF('a1'), key: 'k', title: 'auto', wifi: true }, { url: URL_OF('o1'), key: 'k', title: 'own' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('o1'))).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(OfflineAudio.statusOf(URL_OF('a1'))).toBe('queued');
    expect(gets().map((c) => c[0])).toEqual([RELAY + 'audio-v1/o1.mp3']);
    expect(OfflineAudio.reason()).toBe('wifi');
    expect(JSON.parse(localStorage.getItem('vot.offlineAudioQueue')).items[0].wifi).toBe(true);   // kept across a close
    conn.move('wifi');
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('a1'))).toBe(true));
  });

  it('dl-d5: the listener’s own Download of one waiting for Wi-Fi starts it on mobile data', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('a2'), key: 'k', title: 'auto', wifi: true }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(gets()).toHaveLength(0);
    OfflineAudio.download([{ url: URL_OF('a2'), key: 'k', title: 'auto' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('a2'))).toBe(true));
  });

  /* h1104-19: a close in the middle of a plan's automatic downloads left them waiting as 'closed' with a Resume the
     listener never asked for, and the auto pass would not add to a paused queue, so no plan day downloaded again
     until a tap. Automatic ones start only on Wi-Fi anyway: they come back as they were, not closed. */
  it('automatic downloads a close interrupted come back waiting for Wi-Fi, not closed, and go on by themselves', async () => {
    conn.type = 'wifi';
    await ready();
    fetchMock.mockImplementationOnce((_u, init) => new Promise((_r, j) => {   // the first one hangs until the close
      if (init && init.signal) init.signal.addEventListener('abort', () => j(new DOMException('aborted', 'AbortError')));
    }));
    OfflineAudio.download([{ url: URL_OF('p1'), key: 'k', title: 'day 1', wifi: true }, { url: URL_OF('p2'), key: 'k', title: 'day 2', wifi: true }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('p2'))).toBe(true));   // side by side: p2 lands, p1 hangs
    WebOfflineAudio._reset();   // the page closes
    OfflineAudio._reset();
    fetchMock.mockClear();
    conn.type = 'cellular';
    await ready();
    await new Promise((r) => setTimeout(r, 20));
    expect(OfflineAudio.paused()).toBe(false);
    expect(OfflineAudio.reason()).toBe('wifi');
    expect(gets()).toHaveLength(0);
    conn.move('wifi');
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('p1'))).toBe(true));
  });

  it('off (the default), mobile data downloads as before', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('m2'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m2'))).toBe(true));
    expect(OfflineAudio.waiting()).toBe(false);
  });

  it('turning the switch off lets a waiting download go on', async () => {
    await ready();
    gate.setWifiOnly(true);
    OfflineAudio.download([{ url: URL_OF('m3'), key: 'k', title: 't' }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(gets()).toHaveLength(0);
    gate.setWifiOnly(false);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m3'))).toBe(true));
  });

  it('one on its way stops when the phone moves to mobile data, keeps nothing, and starts again from the top on Wi-Fi', async () => {
    conn.type = 'wifi';
    await ready();
    gate.setWifiOnly(true);
    const hang = (_u, init) => new Promise((r, j) => {
      if (init && init.signal) init.signal.addEventListener('abort', () => j(new DOMException('aborted', 'AbortError')));
    });
    fetchMock.mockImplementationOnce(hang).mockImplementationOnce(hang);
    OfflineAudio.download([{ url: URL_OF('m4'), key: 'k', title: 't' }, { url: URL_OF('m5'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.actives()).toHaveLength(2));
    conn.move('cellular');
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('m4'))).toBe('queued'));
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('m5'))).toBe('queued'));
    expect(OfflineAudio.waiting()).toBe(true);
    expect(OfflineAudio.failureOf(URL_OF('m4'))).toBe(null);
    expect(gets()).toHaveLength(2);
    expect((await (await caches.open(OFFLINE_AUDIO_CACHE)).keys())).toEqual([]);
    conn.move('wifi');
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m5'))).toBe(true));
    expect(OfflineAudio.isSaved(URL_OF('m4'))).toBe(true);
    // Back in line in their own order: m4 again before m5.
    expect(gets().map((c) => c[0])).toEqual(['m4', 'm5', 'm4', 'm5'].map((n) => RELAY + 'audio-v1/' + n + '.mp3'));
  });

  it('a cancel while it waits takes it off the queue: Wi-Fi afterwards fetches nothing', async () => {
    await ready();
    gate.setWifiOnly(true);
    OfflineAudio.download([{ url: URL_OF('m6'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('m6'))).toBe('queued'));
    OfflineAudio.cancel([URL_OF('m6')]);
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('m6'))).toBe('none'));
    conn.move('wifi');
    await new Promise((r) => setTimeout(r, 20));
    expect(gets()).toHaveLength(0);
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

  it('left counts what is still to come with its known bytes; batch counts "N of M"; a cancel leaves the count', async () => {
    await ready();
    hangNext(); hangNext(); hangNext(); hangNext();
    OfflineAudio.download([...three(), { url: URL_OF('r4'), key: 'k', title: 'no size' }]);
    await vi.waitFor(() => expect(gets()).toHaveLength(3));   // on their way: the relay asked
    expect(OfflineAudio.left()).toEqual({ count: 4, bytes: 15000, unknown: 1 });
    expect(OfflineAudio.batch()).toEqual(expect.objectContaining({ done: 0, total: 4, failed: 0, bytes: 15000 }));
    OfflineAudio.cancel([URL_OF('r3')]);
    await vi.waitFor(() => expect(OfflineAudio.batch().total).toBe(3));
    expect(OfflineAudio.queue().map((q) => q.title)).toEqual(['Letter 1', 'Letter 2', 'no size']);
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

  // FIXA (REVIEW-offline 1): main saved a queue cut off by a close as paused: false and held it as 'closed' until
  // Resume. The update must not read that as "go": it waits, paused, until the listener starts it. One main saved
  // as paused stays paused too; a queue of only automatic (Wi-Fi) downloads goes on, as main let it.
  it('a queue the old build left, or one the listener paused, stays parked until Resume', async () => {
    const mainQueue = (paused, items) => localStorage.setItem('vot.offlineAudioQueue', JSON.stringify({
      items, paused, batch: { done: 1, total: 3, failed: 0 },
    }));
    const r = (i, wifi) => ({ url: URL_OF('m' + i), key: 'one:m' + i, title: 'Main ' + i, bytes: 5000, ...(wifi ? { wifi: true } : {}) });
    for (const paused of [false, true]) {
      WebOfflineAudio._reset(); OfflineAudio._reset(); fetchMock.mockClear();
      const at = paused ? 10 : 0;
      mainQueue(paused, [r(at + 1), r(at + 2)]);
      await ready();
      await vi.waitFor(() => expect(OfflineAudio.queue()).toHaveLength(2));
      await new Promise((res) => setTimeout(res, 20));
      expect(gets(), 'main paused: ' + paused).toEqual([]);
      expect(OfflineAudio.paused()).toBe(true);
      expect(OfflineAudio.reason()).toBe('paused');
      // Still parked after another open: the parked queue is saved in the new shape, paused.
      WebOfflineAudio._reset(); OfflineAudio._reset();
      await ready();
      await vi.waitFor(() => expect(OfflineAudio.queue()).toHaveLength(2));
      await new Promise((res) => setTimeout(res, 20));
      expect(gets()).toEqual([]);
      expect(OfflineAudio.resume()).toBe(true);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m' + (at + 2)))).toBe(true));
      localStorage.clear();
    }
    // Only automatic downloads (Wi-Fi ones, never the listener's to resume): they go on as they did on main.
    WebOfflineAudio._reset(); OfflineAudio._reset(); fetchMock.mockClear();
    mainQueue(false, [r(3, true)]);
    define(navigator, 'connection', { type: 'wifi', addEventListener() {}, removeEventListener() {} });
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m3'))).toBe(true));
    expect(OfflineAudio.paused()).toBe(false);
  });

  // dl-rework D (defects 18, 19): a failure was held in memory, so a restart forgot it and nothing tried it again.
  it('the will-try-again list survives a restart and is tried again at the next open', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [], later: [600000] });
    fetchMock.mockImplementationOnce(async () => relayResponse(0, 0, 503));
    OfflineAudio.download([{ url: URL_OF('z1'), key: 'one:z1', title: 'Zed' }]);
    await vi.waitFor(() => expect(OfflineAudio.later()).toHaveLength(1));
    expect(JSON.parse(localStorage.getItem('vot.offlineAudioQueue')).items[0]).toEqual(expect.objectContaining({ url: URL_OF('z1'), later: true, reason: 'server', status: 503 }));
    WebOfflineAudio._reset();   // the page closes
    OfflineAudio._reset();
    fetchMock.mockClear();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('z1'))).toBe(true));
    expect(gets()).toEqual([RELAY + 'audio-v1/z1.mp3']);
    expect(OfflineAudio.later()).toEqual([]);
    expect(OfflineAudio.items()[0].title).toBe('Zed');
  });

  it('the will-try-again list is tried again by itself when its time comes, and when the signal comes back', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [], later: [40, 600000] });
    fetchMock.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch'); });
    fetchMock.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch'); });
    OfflineAudio.download([{ url: URL_OF('y1'), key: 'k', title: 'Y' }]);
    // Its first gap (40 ms) passes and it is tried by itself; the second try fails too and waits 10 min.
    await vi.waitFor(() => expect(gets()).toHaveLength(2));
    await vi.waitFor(() => expect(OfflineAudio.later()[0]).toEqual(expect.objectContaining({ tries: 2, reason: 'network' })));
    window.dispatchEvent(new Event('online'));   // the signal is back: no 10 min wait
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('y1'))).toBe(true));
  });

  // PL-LISTEN 4 (REVIEW-offline 3): a link gone for good was fetched every 30 min and at every open, for ever.
  it('a recording the server keeps refusing stops being tried by itself, stays on the list, and Retry tries it', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [1, 1, 1], later: [1] });
    fetchMock.mockImplementation(async () => relayResponse(0, 0, 404));
    OfflineAudio.download([{ url: URL_OF('g1'), key: 'one:g1', title: 'Gone' }]);
    await vi.waitFor(() => expect(OfflineAudio.later()[0]).toEqual(expect.objectContaining({ stopped: true, status: 404 })));
    expect(gets()).toHaveLength(6);   // the first, 3 quick retries, then 3 from the list
    await new Promise((r) => setTimeout(r, 60));
    expect(gets()).toHaveLength(6);
    expect(OfflineAudio.statusOf(URL_OF('g1'))).toBe('failed');
    expect(JSON.parse(localStorage.getItem('vot.offlineAudioQueue')).items[0]).toEqual(expect.objectContaining({ later: true, stopped: true }));
    WebOfflineAudio._reset();   // the page closes; the next open does not fetch it
    OfflineAudio._reset();
    fetchMock.mockClear();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.later()[0]).toEqual(expect.objectContaining({ stopped: true, title: 'Gone' })));
    window.dispatchEvent(new Event('online'));
    await new Promise((r) => setTimeout(r, 30));
    expect(gets()).toEqual([]);
    fetchMock.mockImplementation(async () => relayResponse(5000));
    OfflineAudio.retryAll();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('g1'))).toBe(true));
  });

  it('a queue saved before there was a stop (no stopped field) comes back as it was and is tried at the open', async () => {
    localStorage.setItem('vot.offlineAudioQueue', JSON.stringify({ v: 2, paused: false, batch: { done: 0, total: 1, failed: 1, bytes: 0, doneBytes: 0 },
      items: [{ url: URL_OF('o1'), key: 'one:o1', title: 'Old', bytes: 0, pri: 1, later: true, tries: 9, reason: 'server', status: 404 }] }));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('o1'))).toBe(true));
    expect(OfflineAudio.items()[0].title).toBe('Old');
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

  // PL-LISTEN 3 (REVIEW-offline 2): the stall check read the wall clock, so time the page spent frozen in the
  // background counted as "no bytes" and every running download was aborted on the way back, from byte 0.
  it('time the page spent frozen is not a stall: the download goes on where it was', async () => {
    await ready();
    // The wait and the pause are far apart on purpose: at stall 60 and a 50 ms pause a timer that ran 10 ms late on a
    // busy machine was a real stall, and the test failed on and off (gates 2026-11-12). The check runs every 200 ms.
    WebOfflineAudio._setTiming({ stall: 600, retry: [5] });
    let feed;
    fetchMock.mockImplementationOnce(async () => new Response(new ReadableStream({
      start(c) { c.enqueue(new Uint8Array(100)); feed = c; },
    }), { headers: { 'Content-Length': '5000' } }));
    OfflineAudio.download([{ url: URL_OF('fz'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect((OfflineAudio.progressOf(URL_OF('fz')) || {}).bytes).toBe(100));
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 3600000;   // an hour in the background: no timer ran, no chunk was read
      await new Promise((r) => setTimeout(r, 250));   // the first tick back
      feed.enqueue(new Uint8Array(4900));
      feed.close();
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('fz'))).toBe(true));
    } finally { Date.now = realNow; }
    expect(gets()).toHaveLength(1);
  });

  it('a slow write of the last bytes is not a stall: the finished file stays', async () => {
    await ready();
    WebOfflineAudio._setTiming({ stall: 60, retry: [5] });
    const realOpen = caches.open;
    caches.open = async (name) => {
      const b = await realOpen(name);
      return { ...b, put: async (r, res) => { await b.put(r, res); await new Promise((ok) => setTimeout(ok, 250)); } };
    };
    try {
      OfflineAudio.download([{ url: URL_OF('sw'), key: 'k', title: 't' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('sw'))).toBe(true), { timeout: 3000 });
    } finally { caches.open = realOpen; }
    expect(gets()).toHaveLength(1);
  });

  // dl-rework D (defect 11): the first one that did not fit held the whole queue.
  it('one that does not fit is stepped over; the queue holds only when nothing left fits, and says the real shortfall', async () => {
    await ready();
    navigator.storage.estimate = async () => ({ quota: 8000, usage: 0 });
    OfflineAudio.download([
      { url: URL_OF('big'), key: 'k', title: 'Big', bytes: 20000 },
      { url: URL_OF('small'), key: 'k', title: 'Small', bytes: 5000 },
    ]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('small'))).toBe(true));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    expect(gets()).toEqual([RELAY + 'audio-v1/small.mp3']);
    expect(OfflineAudio.statusOf(URL_OF('big'))).toBe('queued');
    expect(OfflineAudio.need()).toBe(12000);   // 20,000 wanted, 8,000 free
  });

  // dl-rework D (defect 9): one tapped by itself waited behind a whole edition.
  it('one tapped by itself goes ahead of a set, and automatic ones go last', async () => {
    await ready();
    const releases = [];
    for (let i = 0; i < 3; i++) fetchMock.mockImplementationOnce(() => new Promise((r) => { releases.push(() => r(relayResponse(5000))); }));
    OfflineAudio.download([1, 2, 3, 4, 5].map((i) => ({ url: URL_OF('b' + i), key: 'k', title: 'set ' + i })), { priority: 'bulk' });
    await vi.waitFor(() => expect(gets()).toHaveLength(3));
    OfflineAudio.download([{ url: URL_OF('auto1'), key: 'k', title: 'auto' }], { priority: 'auto' });
    OfflineAudio.download([{ url: URL_OF('tap1'), key: 'k', title: 'tap' }]);   // one file, unsaid: a tap
    // The store's order, read again after its 'queued' event.
    await vi.waitFor(() => expect(OfflineAudio.queue().map((q) => q.title)).toEqual(['set 1', 'set 2', 'set 3', 'tap', 'set 4', 'set 5', 'auto']));
    releases[0]();
    await vi.waitFor(() => expect(gets().length).toBeGreaterThanOrEqual(4));
    expect(gets()[3]).toBe(RELAY + 'audio-v1/tap1.mp3');
    releases[1](); releases[2]();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('auto1'))).toBe(true));
    expect(gets().slice(3)).toEqual(['tap1', 'b4', 'b5', 'auto1'].map((n) => RELAY + 'audio-v1/' + n + '.mp3'));
  });

  it('a queue paused by Pause all is still paused after a reload, and fetches nothing', async () => {
    await ready();
    hangNext(); hangNext(); hangNext();
    OfflineAudio.download(three());
    await vi.waitFor(() => expect(gets()).toHaveLength(3));   // on their way: the relay asked
    OfflineAudio.pause();
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    fetchMock.mockClear();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('paused'));
    await new Promise((r) => setTimeout(r, 20));
    expect(gets()).toHaveLength(0);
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

  it('with no signal the queue waits as offline, spends no retry, and goes on when the signal is back', async () => {
    await ready();
    define(navigator, 'onLine', false);
    OfflineAudio.download(three().slice(0, 1));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('offline'));
    expect(gets()).toHaveLength(0);
    define(navigator, 'onLine', true);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r1'))).toBe(true));
  });

  it('holds a screen wake lock while a download runs in view and lets it go after', async () => {
    const lock = { release: vi.fn(async () => {}), addEventListener: vi.fn() };
    define(navigator, 'wakeLock', { request: vi.fn(async () => lock) });
    define(document, 'visibilityState', 'visible');
    await ready();
    const release = hangNext();
    OfflineAudio.download(three().slice(0, 1));
    await vi.waitFor(() => expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen'));
    release();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('r1'))).toBe(true));
    await vi.waitFor(() => expect(lock.release).toHaveBeenCalled());
  });
});

describe('offline-audio-web: tests-9 item 8', () => {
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

  it('relayUrl takes only strings, and a saved recording loads its GitHub URL with no worker', async () => {
    expect(relayUrl(null)).toBeNull();
    expect(relayUrl(/** @type {any} */ (42))).toBeNull();
    expect(relayUrl(undefined)).toBeNull();
    await ready();
    OfflineAudio.download([{ url: URL_OF('nw'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('nw'))).toBe(true));
    define(navigator, 'serviceWorker', undefined);
    expect(OfflineAudio.webSrc(URL_OF('nw'))).toBe(URL_OF('nw'));
  });

  it('an installed app reports supported when the display-mode query matches', () => {
    define(globalThis, 'matchMedia', () => ({ matches: true }));
    define(navigator, 'standalone', false);   // iOS Safari, in a tab - but a standalone display
    expect(WebOfflineAudio.supported()).toBe(true);
  });

  it('a non-array index is ignored, and bad seed entries are skipped', () => {
    localStorage.setItem('vot.offlineAudioIndex', JSON.stringify({ x: 1 }));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    expect(OfflineAudio.items()).toEqual([]);
    localStorage.setItem('vot.offlineAudioIndex', JSON.stringify([
      null,
      { url: 5 },
      { url: 'https://example.com/x.mp3' },
      { url: URL_OF('good'), key: 'k', title: 'Good', bytes: 5000, savedAt: 7 },
      { url: URL_OF('good'), key: 'k2', title: 'Dup', bytes: 1, savedAt: 1 },
    ]));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    expect(OfflineAudio.items()).toEqual([expect.objectContaining({ url: URL_OF('good'), key: 'k', title: 'Good', bytes: 5000 })]);
  });

  it('cache entries with a missing response, missing headers, or bad %-encoding are read without crashing', async () => {
    const cache = await caches.open(OFFLINE_AUDIO_CACHE);
    caches._buckets.get(OFFLINE_AUDIO_CACHE).set(URL_OF('ghost'), undefined);
    await cache.put(URL_OF('nohdr'), new Response(new Uint8Array(5), { headers: {} }));
    await cache.put(URL_OF('badenc'), new Response(new Uint8Array(5), { headers: { 'X-Vot-Key': '%E0%A4%A', 'X-Vot-Title': '%ZZ', 'X-Vot-Bytes': '5', 'X-Vot-Saved-At': '9' } }));
    await ready();
    const items = OfflineAudio.items();
    expect(items.map((i) => i.url).sort()).toEqual([URL_OF('badenc'), URL_OF('nohdr')].sort());
    expect(items.find((i) => i.url === URL_OF('badenc'))).toEqual(expect.objectContaining({ key: '', title: '', bytes: 5, savedAt: 9 }));
    expect(items.find((i) => i.url === URL_OF('nohdr'))).toEqual(expect.objectContaining({ key: '', title: '', bytes: 0, savedAt: 0 }));
  });

  it('state is null with nothing saved, and a retry before the load starts nothing', () => {
    expect(WebOfflineAudio.offlineAudioState()).toBeNull();
    WebOfflineAudio.offlineAudioRetry();
    expect(WebOfflineAudio.offlineAudioState()).toBeNull();
  });

  it('a save skips what is null, unsaved-shaped, already saved, or already on its way - and a save with nothing new returns', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('a'), key: 'k', title: 'A' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('a'))).toBe(true));
    const releases = [];
    fetchMock.mockImplementationOnce(() => new Promise((r) => { releases.push(() => r(relayResponse(5000))); }));
    OfflineAudio.download([{ url: URL_OF('b'), key: 'k', title: 'B' }]);
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('b'))).toBe('downloading'));
    const before = fetchMock.mock.calls.length;
    WebOfflineAudio.offlineAudioSave(JSON.stringify([null, 42, { url: URL_OF('a'), key: 'k', title: 'A' }, { url: URL_OF('b'), key: 'k', title: 'B' }, { url: 'https://example.com/x.mp3', key: 'k', title: 'X' }]));
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchMock.mock.calls.length).toBe(before);
    expect(OfflineAudio.statusOf(URL_OF('b'))).toBe('downloading');
    releases.forEach((r) => r());
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('b'))).toBe(true));
    const before2 = fetchMock.mock.calls.length;
    WebOfflineAudio.offlineAudioSave(JSON.stringify([{ url: URL_OF('a'), key: 'k', title: 'A' }]));
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchMock.mock.calls.length).toBe(before2);
  });

  it('a re-asked later recording starts again, and a keyless save keeps empty key and title', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [], later: [600000] });
    fetchMock.mockImplementationOnce(async () => relayResponse(0, 0, 503));
    OfflineAudio.download([{ url: URL_OF('l1'), key: 'k', title: 'L' }]);
    await vi.waitFor(() => expect(OfflineAudio.later()).toHaveLength(1));
    OfflineAudio.download([{ url: URL_OF('l1'), key: 'k', title: 'L' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('l1'))).toBe(true));
    expect(OfflineAudio.later()).toEqual([]);
    OfflineAudio.download(/** @type {any} */ ([{ url: URL_OF('bare') }]));
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('bare'))).toBe(true));
    expect(OfflineAudio.items().find((i) => i.url === URL_OF('bare'))).toEqual(expect.objectContaining({ key: '', title: '' }));
  });

  it('remove of what was never saved, sizes of nothing valid, and a save of a non-array fetch nothing', async () => {
    await ready();
    const before = fetchMock.mock.calls.length;
    WebOfflineAudio.offlineAudioRemove(JSON.stringify([URL_OF('never')]));
    WebOfflineAudio.offlineAudioSizes(JSON.stringify(['https://example.com/x.mp3', 42]));
    WebOfflineAudio.offlineAudioSave(JSON.stringify({ x: 1 }));
    await new Promise((r) => setTimeout(r, 30));
    expect(fetchMock.mock.calls.length).toBe(before);
    expect(OfflineAudio.items()).toEqual([]);
  });

  it('pause twice and resume unpaused are no-ops', async () => {
    await ready();
    WebOfflineAudio.offlineAudioPause();
    expect(OfflineAudio.paused()).toBe(true);
    WebOfflineAudio.offlineAudioPause();
    expect(OfflineAudio.paused()).toBe(true);
    WebOfflineAudio.offlineAudioResume();
    expect(OfflineAudio.paused()).toBe(false);
    WebOfflineAudio.offlineAudioResume();
    expect(OfflineAudio.paused()).toBe(false);
  });

  it('removing two at once reports no single url', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('d1'), key: 'k', title: 't' }, { url: URL_OF('d2'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.items()).toHaveLength(2));
    // The mirror's subscribe gets a bare nudge, not the event: watch the raw
    // event the web store sends through window.__votOfflineAudio instead.
    const seen = [];
    const orig = window.__votOfflineAudio;
    define(window, '__votOfflineAudio', (e) => { seen.push(e); if (typeof orig === 'function') orig(e); });
    OfflineAudio.remove([URL_OF('d1'), URL_OF('d2')]);
    await vi.waitFor(() => expect(OfflineAudio.items()).toHaveLength(0));
    await vi.waitFor(() => expect(seen.some((e) => e && e.type === 'removed' && e.url === null)).toBe(true));
  });

  it('a queue left by a close comes back with its bad entries skipped and its later one retried', async () => {
    await ready();
    OfflineAudio.download([{ url: URL_OF('s1'), key: 'k', title: 'S' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('s1'))).toBe(true));
    localStorage.setItem('vot.offlineAudioQueue', JSON.stringify({
      v: 2, paused: false,
      items: [
        { url: URL_OF('s1'), key: 'k', title: 'S', bytes: 5000, pri: 1 },
        null,
        { url: 5 },
        { url: 'https://example.com/x.mp3' },
        { url: URL_OF('ok'), bytes: 5000, pri: 1 },
        { url: URL_OF('lt'), key: 'k', title: 'L', bytes: 0, pri: 1, later: true },
      ],
    }));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('ok'))).toBe(true));
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('lt'))).toBe(true));
    expect(OfflineAudio.items().find((i) => i.url === URL_OF('ok'))).toEqual(expect.objectContaining({ key: '', title: '' }));
    expect(OfflineAudio.later()).toEqual([]);
  });

  it('a queue of only bad entries comes back empty and leaves no queue behind', async () => {
    localStorage.setItem('vot.offlineAudioQueue', JSON.stringify({
      v: 2, paused: false, batch: { done: 0, total: 1, failed: 0, bytes: 0, doneBytes: 0 },
      items: [null, { url: 5 }, { url: 'https://example.com/x.mp3' }],
    }));
    WebOfflineAudio._reset();
    OfflineAudio._reset();
    await ready();
    expect(OfflineAudio.queue()).toEqual([]);
    expect(localStorage.getItem('vot.offlineAudioQueue')).toBeNull();
  });

  it('one too big is stepped over at the pump, and the shortfall counts the smallest gap', async () => {
    await ready();
    WebOfflineAudio._setTiming({ retry: [], later: [600000] });
    fetchMock.mockImplementationOnce(async () => { throw new TypeError('Failed to fetch'); });
    OfflineAudio.download([{ url: URL_OF('fl'), key: 'k', title: 'F' }]);
    await vi.waitFor(() => expect(OfflineAudio.later()).toHaveLength(1));
    navigator.storage.estimate = async () => ({ quota: 8000, usage: 0 });
    OfflineAudio.download([
      { url: URL_OF('big'), key: 'k', title: 'Big', bytes: 20000 },
      { url: URL_OF('mid'), key: 'k', title: 'Mid', bytes: 10000 },
      { url: URL_OF('small'), key: 'k', title: 'Small', bytes: 5000 },
    ]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('small'))).toBe(true));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    expect(gets()).toEqual([RELAY + 'audio-v1/fl.mp3', RELAY + 'audio-v1/small.mp3']);
    expect(OfflineAudio.statusOf(URL_OF('big'))).toBe('queued');
    expect(OfflineAudio.statusOf(URL_OF('mid'))).toBe('queued');
    expect(OfflineAudio.need()).toBe(2000);
  });

  it('when the storage estimate fails the queue treats room as unbounded', async () => {
    navigator.storage.estimate = async () => { throw new Error('no estimate'); };
    OfflineAudio.download([{ url: URL_OF('free'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('free'))).toBe(true));
  });

  it('a wake lock that lets go while a download runs clears the held lock', async () => {
    const lock = { release: vi.fn(async () => {}), addEventListener: vi.fn() };
    define(navigator, 'wakeLock', { request: vi.fn(async () => lock) });
    define(document, 'visibilityState', 'visible');
    await ready();
    const releaseFetch = hangNext();
    OfflineAudio.download([{ url: URL_OF('w1'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(navigator.wakeLock.request).toHaveBeenCalledWith('screen'));
    await vi.waitFor(() => expect(lock.addEventListener).toHaveBeenCalledWith('release', expect.any(Function)));
    const handler = lock.addEventListener.mock.calls.find((c) => c[0] === 'release')[1];
    handler();
    releaseFetch();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('w1'))).toBe(true));
    OfflineAudio.download([{ url: URL_OF('w2'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('w2'))).toBe(true));
    expect(navigator.wakeLock.request).toHaveBeenCalledTimes(2);
  });

  it('a wake lock granted after the download ended is let go at once', async () => {
    let resolveRequest;
    const lock = { release: vi.fn(async () => {}), addEventListener: vi.fn() };
    define(navigator, 'wakeLock', { request: vi.fn(() => new Promise((r) => { resolveRequest = () => r(lock); })) });
    define(document, 'visibilityState', 'visible');
    await ready();
    OfflineAudio.download([{ url: URL_OF('w3'), key: 'k', title: 't' }]);
    await vi.waitFor(() => expect(typeof resolveRequest).toBe('function'));
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('w3'))).toBe(true));
    expect(lock.release).not.toHaveBeenCalled();
    resolveRequest();
    await vi.waitFor(() => expect(lock.release).toHaveBeenCalled());
  });

  it('a cancel that lands while the size check waits stops the download before any fetch', async () => {
    await ready();
    let releaseEstimate;
    navigator.storage.estimate = () => new Promise((r) => { releaseEstimate = () => r({ quota: 1e9, usage: 1e6 }); });
    OfflineAudio.download([{ url: URL_OF('ab'), key: 'k', title: 't', bytes: 5000 }]);
    await vi.waitFor(() => expect(typeof releaseEstimate).toBe('function'));
    OfflineAudio.cancel([URL_OF('ab')]);
    releaseEstimate();
    await new Promise((r) => setTimeout(r, 30));
    expect(OfflineAudio.statusOf(URL_OF('ab'))).toBe('none');
    expect(OfflineAudio.isSaved(URL_OF('ab'))).toBe(false);
    expect(gets()).toEqual([]);
  });
});

// lw-data-24.1 (audio review HIGH 1): a write the browser refused for room (QuotaExceededError) while the estimate still
// said there was room, or with no estimate at all (an iPhone Home Screen app on iOS 16.4-16.x), was fetched again in
// full every 30 s, for ever, three at a time.
describe('offline-audio-web: a write refused for room', () => {
  const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD')).map((c) => c[0]);
  /** Every write into the downloads cache is refused for room (the body is read first, as the browser does). */
  let refused = 0;
  const refuseWrites = () => {
    let refusing = true;
    refused = 0;
    const open = caches.open;
    caches.open = async (name) => {
      const b = await open(name);
      return { ...b, put: async (r, res) => { if (!refusing) return b.put(r, res); await res.arrayBuffer(); refused++; throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); } };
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

  it('with no estimate at all, a refused write is never followed by "unlimited room": the queue stops after 3 tries', async () => {
    define(navigator, 'storage', { persist: vi.fn(async () => true) });   // iOS 16: no storage.estimate
    WebOfflineAudio._setTiming({ space: 10 });
    refuseWrites();
    // Smaller and smaller, so each refusal leaves room "known" for the next: only the stop after 3 holds them.
    const size = { n1: 6000, n2: 5000, n3: 4000, n4: 3000, n5: 2000, n6: 1000 };
    fetchMock.mockImplementation(async (url, init) => {
      const id = String(url).split('/').pop().replace('.mp3', '');
      return init && init.method === 'HEAD' ? relayResponse(0, 1234) : relayResponse(size[id] || 900);
    });
    /** @type {string[]} */ const said = [];
    let seen = OfflineAudio.news().seq;
    OfflineAudio.subscribe(() => { const n = OfflineAudio.news(); if (n.seq !== seen) { seen = n.seq; said.push(n.text); } });
    OfflineAudio.download([
      ...Object.entries(size).map(([id, bytes]) => ({ url: URL_OF(id), key: 'k:' + id, title: 'T ' + id, bytes })),
      { url: URL_OF('n7'), key: 'k:n7', title: 'T n7' },   // its size not known
    ]);
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    await pause(150);
    expect(refused).toBe(3);
    expect(gets()).toEqual([RELAY + 'audio-v1/n1.mp3', RELAY + 'audio-v1/n2.mp3', RELAY + 'audio-v1/n3.mp3']);
    expect(OfflineAudio.reason()).toBe('space');
    expect(OfflineAudio.need()).toBe(0);   // the room missing is not known: "Remove some downloads to continue"
    for (const id of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7']) expect(OfflineAudio.statusOf(URL_OF(id))).toBe('queued');
    // Told once, in the Downloads words.
    expect(said.filter((t) => /not enough room/i.test(t))).toEqual(['Not enough room on this phone. Free some space, and the downloads continue.']);
  });

  it('a refused write outranks an estimate that has room: "needs more room" is not guessed from it', async () => {
    await ready();
    WebOfflineAudio._setTiming({ space: 10 });
    navigator.storage.estimate = async () => ({ quota: 1e6, usage: 1e6 - 3000 });   // says 3000 free
    refuseWrites();
    OfflineAudio.download([{ url: URL_OF('s1'), key: 'k', title: 't', bytes: 2500 }, { url: URL_OF('s2'), key: 'k', title: 't', bytes: 5000 }]);
    fetchMock.mockImplementation(async () => relayResponse(2500));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    await pause(50);
    expect(refused).toBe(1);
    expect(OfflineAudio.need()).toBe(0);
  });

  it('a reload remembers it: the queue does not fetch the file again to learn there is no room', async () => {
    await ready();
    WebOfflineAudio._setTiming({ space: 10 });
    refuseWrites();
    OfflineAudio.download(asked(['r1']));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    WebOfflineAudio._reset();   // the page closes; the estimate still says there is room
    OfflineAudio._reset();
    WebOfflineAudio._setTiming({ space: 10 });
    fetchMock.mockClear();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.statusOf(URL_OF('r1'))).toBe('queued'));
    await pause(150);
    expect(gets()).toEqual([]);
    expect(OfflineAudio.reason()).toBe('space');
  });

  it('Remove makes room: what fits in the room it made goes on; Retry tries again at once', async () => {
    await ready();
    WebOfflineAudio._setTiming({ space: 10 });
    OfflineAudio.download(asked(['have']));
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('have'))).toBe(true));
    const allow = refuseWrites();
    OfflineAudio.download(asked(['m1']));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    allow();
    OfflineAudio.remove([URL_OF('have')]);   // 5000 bytes made: the 5000-byte one fits now
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m1'))).toBe(true));
    // Retry: the listener says try now, whatever was refused before.
    const allow2 = refuseWrites();
    OfflineAudio.download(asked(['m2']));
    await vi.waitFor(() => expect(OfflineAudio.reason()).toBe('space'));
    allow2();
    OfflineAudio.retryAll();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('m2'))).toBe(true));
  });
});

// lw-data-24.3 (audio review MED 3): the web never noticed a recording uploaded again (same URL, new bytes: the
// read-along timings are made on the new ones), and Update did nothing there. The phone app reads the release listing;
// a page may reach only the relay, so it asks the relay the size (HEAD), a few at a time, each at most every 6 h.
describe('offline-audio-web: a recording uploaded again', () => {
  const heads = () => fetchMock.mock.calls.filter((c) => c[1] && c[1].method === 'HEAD').map((c) => c[0]);
  const gets = () => fetchMock.mock.calls.filter((c) => !(c[1] && c[1].method === 'HEAD')).map((c) => c[0]);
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

  it('the shelf opening asks the relay: one at another size than the copy here is marked, the same size is not', async () => {
    await saveAll(['u1', 'u2']);
    relay({ u1: 6200 });
    fetchMock.mockClear();
    OfflineAudio.checkForUpdates();
    await vi.waitFor(() => expect(OfflineAudio.items().find((it) => it.url === URL_OF('u1')).stale).toBe(true));
    expect(OfflineAudio.items().find((it) => it.url === URL_OF('u2')).stale).toBe(false);
    expect(heads().sort()).toEqual([RELAY + 'audio-v1/u1.mp3', RELAY + 'audio-v1/u2.mp3']);
    expect(gets()).toEqual([]);   // asking is not downloading
  });

  it('the same sound without the picture in front of it is not an update', async () => {
    // The letter recordings carried a 4 MB picture (an ID3 tag) before the first sound; the release has them without.
    const cache = await caches.open(OFFLINE_AUDIO_CACHE);
    const tagged = new Uint8Array(5000);
    tagged.set([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0x17, 0x62]);   // "ID3", then 0x17 << 7 | 0x62 = 3042 bytes after these ten
    for (const id of ['t1', 't2']) {
      await cache.put(URL_OF(id), new Response(tagged, { headers: { 'Content-Type': 'audio/mpeg', 'X-Vot-Key': 'k', 'X-Vot-Title': 'T', 'X-Vot-Bytes': '5000', 'X-Vot-Saved-At': '1700000000000' } }));
    }
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('t2'))).toBe(true));
    relay({ t1: 5000 - 3052, t2: 1900 });
    OfflineAudio.checkForUpdates();
    await vi.waitFor(() => expect(OfflineAudio.items().find((it) => it.url === URL_OF('t2')).stale).toBe(true));   // other sound
    expect(OfflineAudio.items().find((it) => it.url === URL_OF('t1')).stale).toBe(false);
    WebOfflineAudio._reset(); OfflineAudio._reset();                  // the next opening: remembered, not asked again
    fetchMock.mockClear();
    await ready();
    expect(OfflineAudio.items().find((it) => it.url === URL_OF('t1')).stale).toBe(false);
  });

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

  it('an update cut short keeps the old copy, still saved and still marked', async () => {
    await saveAll(['u4']);
    relay({ u4: 6200 });
    OfflineAudio.checkForUpdates();
    await vi.waitFor(() => expect(OfflineAudio.items()[0].stale).toBe(true));
    WebOfflineAudio._setTiming({ retry: [], later: [600000] });
    fetchMock.mockImplementation(async (url, init) => (init && init.method === 'HEAD' ? relayResponse(0, 6200) : relayResponse(3000, 6200)));
    OfflineAudio.update([OfflineAudio.items()[0]]);
    // It waits on the "will try again" list as a short download; it is not taken as done.
    await vi.waitFor(() => expect(JSON.parse(WebOfflineAudio.offlineAudioState()).later).toEqual([expect.objectContaining({ url: URL_OF('u4'), reason: 'short' })]));
    expect(OfflineAudio.isUpdating(URL_OF('u4'))).toBe(false);
    expect(await stored('u4')).toBe(5000);
    expect(OfflineAudio.isSaved(URL_OF('u4'))).toBe(true);
    expect(OfflineAudio.items()[0]).toEqual(expect.objectContaining({ bytes: 5000, stale: true }));
  });

  // lw-data-24b (review LOW 5): Remove while the new copy took the old one's place brought the recording back.
  it('Remove while an update takes over the old copy: the recording stays removed', async () => {
    await saveAll(['u6']);
    relay({ u6: 6200 }, { u6: 6200 });
    OfflineAudio.checkForUpdates();
    await vi.waitFor(() => expect(OfflineAudio.items()[0].stale).toBe(true));
    let put;
    const realOpen = caches.open;
    caches.open = async (name) => {
      const b = await realOpen(name);
      if (name !== OFFLINE_AUDIO_CACHE) return b;
      return { ...b, put: (r, res) => new Promise((ok) => { put = async () => { await b.put(r, res); ok(undefined); }; }) };
    };
    OfflineAudio.update([OfflineAudio.items()[0]]);
    await vi.waitFor(() => expect(put).toBeTypeOf('function'));   // the swap into the main cache is on its way
    OfflineAudio.remove([URL_OF('u6')]);
    await new Promise((r) => setTimeout(r, 10));
    await put();
    caches.open = realOpen;
    await vi.waitFor(() => expect(OfflineAudio.isUpdating(URL_OF('u6'))).toBe(false));
    await new Promise((r) => setTimeout(r, 30));
    expect(OfflineAudio.isSaved(URL_OF('u6'))).toBe(false);
    expect(await stored('u6')).toBe(0);
  });

  it('asks a few at a time: each recording at most every 6 h, so a whole edition is never a thousand requests at once', async () => {
    const ids = Array.from({ length: 70 }, (_u, i) => 'e' + i);
    await saveAll(ids);
    relay({});
    fetchMock.mockClear();
    OfflineAudio.checkForUpdates();
    await vi.waitFor(() => expect(heads().length).toBe(40));
    await new Promise((r) => setTimeout(r, 30));
    expect(heads().length).toBe(40);
    OfflineAudio.checkForUpdates();   // the next opening asks the rest
    await vi.waitFor(() => expect(heads().length).toBe(70));
    OfflineAudio.checkForUpdates();   // all asked within 6 h: nothing
    await new Promise((r) => setTimeout(r, 30));
    expect(heads().length).toBe(70);
    expect(new Set(heads()).size).toBe(70);
  });

  it('a download that just landed is the release as it is now: an older answer does not mark it', async () => {
    await saveAll(['u5']);
    relay({ u5: 6200 }, { u5: 7000 });   // uploaded again once more between the check and the update
    OfflineAudio.checkForUpdates();
    await vi.waitFor(() => expect(OfflineAudio.items()[0].stale).toBe(true));
    OfflineAudio.update([OfflineAudio.items()[0]]);
    await vi.waitFor(() => expect(OfflineAudio.items()[0].bytes).toBe(7000));
    expect(OfflineAudio.items()[0].stale).toBe(false);
    WebOfflineAudio._reset();   // a reload: the answers are kept
    OfflineAudio._reset();
    await ready();
    await vi.waitFor(() => expect(OfflineAudio.items()).toHaveLength(1));
    expect(OfflineAudio.items()[0].stale).toBe(false);
  });

  it('skips silent navigator.storage.persist() on Safari and Firefox per StorageHealth policy', async () => {
    /** @type {any} */ (globalThis).StorageHealth = { getPlatform: () => 'safari-tab' };
    try {
      await ready();
      OfflineAudio.download([{ url: URL_OF('saf'), key: 'k:saf', title: 'S' }]);
      await vi.waitFor(() => expect(OfflineAudio.isSaved(URL_OF('saf'))).toBe(true));
      expect(navigator.storage.persist).not.toHaveBeenCalled();
    } finally {
      delete /** @type {any} */ (globalThis).StorageHealth;
    }
  });
});
