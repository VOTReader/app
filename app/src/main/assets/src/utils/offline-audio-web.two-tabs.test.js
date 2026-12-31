// @ts-nocheck - two module copies, fake caches and Web Locks in jsdom
// lw-data-24.8 (audio review LOW 8): two tabs of the app (two windows of the installed app, a tab beside it) each read
// the saved queue and downloaded all of it: the data spent twice. One tab downloads at a time (a Web Lock), and the
// other learns from the cache what the first one saved instead of fetching it again.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TransformStream } from 'node:stream/web';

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

  it('a queue two tabs both bring back from a close is downloaded once', async () => {
    localStorage.setItem('vot.offlineAudioQueue', JSON.stringify({ v: 2, paused: false, batch: { done: 0, total: 3 },
      items: ['y1', 'y2', 'y3'].map((id) => ({ url: URL_OF(id), key: 'k:' + id, title: 'T ' + id, bytes: 5000, pri: 1 })) }));
    const a = await openTab();
    const b = await openTab();
    tabs = [a, b];
    a.offlineAudioState(); b.offlineAudioState();
    const all = ['y1', 'y2', 'y3'].map(URL_OF).sort();
    await vi.waitFor(() => { expect(savedIn(a)).toEqual(all); expect(savedIn(b)).toEqual(all); }, { timeout: 3000 });
    expect(gets()).toHaveLength(3);
  });

  it('the tab that downloads next first learns all the other saved, not only what it asked', async () => {
    const a = await openTab();
    const b = await openTab();
    tabs = [a, b];
    a.offlineAudioState(); b.offlineAudioState();
    await vi.waitFor(() => expect(JSON.parse(b.offlineAudioState()).items).toEqual([]));
    a.offlineAudioSave(JSON.stringify(['z1', 'z2'].map((id) => ({ url: URL_OF(id), key: 'k:' + id, title: 'T ' + id }))));
    await vi.waitFor(() => expect(savedIn(a)).toHaveLength(2));
    b.offlineAudioSave(JSON.stringify([{ url: URL_OF('z3'), key: 'k:z3', title: 'T z3' }]));
    await vi.waitFor(() => expect(savedIn(b)).toEqual(['z1', 'z2', 'z3'].map(URL_OF).sort()));
  });

  it('without Web Locks a recording another tab saved meanwhile is not fetched again', async () => {
    delete navigator.locks;
    const a = await openTab();
    const b = await openTab();
    tabs = [a, b];
    a.offlineAudioState(); b.offlineAudioState();
    await vi.waitFor(() => expect(JSON.parse(b.offlineAudioState()).items).toEqual([]));
    const one = JSON.stringify([{ url: URL_OF('w1'), key: 'k:w1', title: 'T w1' }]);
    a.offlineAudioSave(one);
    await vi.waitFor(() => expect(savedIn(a)).toEqual([URL_OF('w1')]));
    b.offlineAudioSave(one);
    await vi.waitFor(() => expect(savedIn(b)).toEqual([URL_OF('w1')]));
    expect(gets()).toHaveLength(1);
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

  it('a tab whose downloads wait for the other tab says so, and goes on when that one is done', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (url, init) => { if (String(url).includes('q1') && !(init && init.method === 'HEAD')) await gate; return base(url, init); });
    const a = await openTab();
    const b = await openTab();
    tabs = [a, b];
    a.offlineAudioState(); b.offlineAudioState();
    await vi.waitFor(() => expect(JSON.parse(b.offlineAudioState()).items).toEqual([]));
    a.offlineAudioSave(JSON.stringify([{ url: URL_OF('q1'), key: 'k:q1', title: 'T q1' }]));
    await vi.waitFor(() => expect(gets().some((u) => String(u).includes('q1'))).toBe(true));
    b.offlineAudioSave(JSON.stringify([{ url: URL_OF('q2'), key: 'k:q2', title: 'T q2' }]));
    await vi.waitFor(() => expect(JSON.parse(b.offlineAudioState()).reason).toBe('tab'), { timeout: 3000 });
    release();
    await vi.waitFor(() => expect(savedIn(b)).toContain(URL_OF('q2')), { timeout: 3000 });
    expect(JSON.parse(b.offlineAudioState()).reason).toBe(null);
  });
});
