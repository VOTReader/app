// Service-worker install resilience (P1pwa — first SW test; P2pwa — the fix).
// The SW is a classic worker script with NO exports, so we read its source,
// run it with mocked self / caches / fetch (mirroring the real Cache.add
// semantics: a non-ok response rejects, and addAll is all-or-nothing), capture
// the registered handlers, and drive 'install'.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IDBFactory, IDBKeyRange as FakeIDBKeyRange } from 'fake-indexeddb';
// Node's Blob: jsdom's replaces the global one, and Node's Response cannot read a jsdom Blob (cf1's range tests).
import { Blob as NodeBlob, Buffer } from 'buffer';
import { readFileSync } from 'fs';
import { webcrypto, createHash } from 'crypto';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const swPath = resolve(dirname(fileURLToPath(import.meta.url)), 'service-worker.js');
const SW_SRC = readFileSync(swPath, 'utf8');
/** This build's bucket names, read from the worker's own constants. */
const CURRENT_CORE = 'vot-core-' + SW_SRC.match(/const CACHE_VERSION = '([^']+)'/)[1];
const CURRENT_CORPUS = 'vot-corpus-' + SW_SRC.match(/const CORPUS_VERSION = '([^']+)'/)[1];

class FakeCache {
  constructor(fetchFn, resolveKeys) { this.store = new Map(); this._fetch = fetchFn; this._resolve = !!resolveKeys; }
  // Real Cache keys by the request URL whether you pass a string or a Request;
  // normalize both so install (string urls) and fetch (Request objects) align.
  // resolveKeys (B5, opt-in): a real Cache also resolves './x' against the
  // worker's location, so an install-stored './dist/x' and a page fetch of
  // https://app.test/dist/x are ONE key. Off by default: the older tests below
  // address the store by the raw strings they put in.
  _key(k) {
    const u = typeof k === 'string' ? k : k.url;
    return this._resolve && u.startsWith('./') ? 'https://app.test/' + u.slice(2) : u;
  }
  async add(url) {
    const r = await this._fetch(url);
    if (!r || !r.ok) throw new TypeError('Request failed: ' + url); // mirrors Cache.add
    this.store.set(this._key(url), r);
  }
  async addAll(urls) { await Promise.all(urls.map((u) => this.add(u))); } // all-or-nothing
  async match(req, opts) {
    const key = this._key(req);
    // A real Cache answers each match with a fresh Response; a stored real Response is cloned so it reads again.
    if (this.store.has(key)) { const v = this.store.get(key); return v instanceof Response ? v.clone() : v; }
    if (opts && opts.ignoreSearch) {
      const bare = key.split('?')[0];
      for (const [k, v] of this.store) { if (k.split('?')[0] === bare) return v; }
    }
    return undefined;
  }
  async put(req, res) { this.store.set(this._key(req), res); }
  async delete(req) { return this.store.delete(this._key(req)); }
  // A real Cache lists Requests; the fake lists its URL keys (the SW reads either).
  async keys() { return [...this.store.keys()]; }
}
class FakeCaches {
  constructor(fetchFn, resolveKeys) { this.map = new Map(); this._fetch = fetchFn; this._resolve = !!resolveKeys; }
  async open(name) { if (!this.map.has(name)) this.map.set(name, new FakeCache(this._fetch, this._resolve)); return this.map.get(name); }
  async keys() { return [...this.map.keys()]; }
  async delete(name) { return this.map.delete(name); }
  // Global caches.match — search every open cache (the SW uses this in coreFirst/corpusFirst).
  async match(req, opts) {
    for (const c of this.map.values()) { const r = await c.match(req, opts); if (r) return r; }
    return undefined;
  }
}

// Minimal Request stand-in: the SW wraps every precache URL in
// `new Request(url, { cache: 'reload' })` (STALE-CACHE RESILIENCE), so the
// script needs a Request constructor in scope AND the test needs to see the
// cache mode it asked for. Keeps `.url` as the raw relative string so cache
// keys stay identical to the plain-string era.
class FakeRequest {
  constructor(url, init) { this.url = typeof url === 'string' ? url : url.url; this.cache = (init && init.cache) || 'default'; this.method = (init && init.method) || 'GET'; }
}

/**
 * Real bytes for a precache URL, or null when it isn't a file on disk.
 *
 * install() now verifies every text asset against ASSET_INTEGRITY — sha256 hashes
 * GENERATED from these exact files by tools/sync-sw-version.js. So the fake
 * network has to serve the REAL bytes, or every test would trip the integrity
 * check. That is a feature: it means these tests exercise the true hashes rather
 * than a stubbed-out check that could pass while the real one is broken.
 *
 * @param {string} url e.g. './dist/bundle-a.js'
 * @returns {Uint8Array|null}
 */
function realBytes(url) {
  if (typeof url !== 'string' || !url.startsWith('./')) return null;
  // './' is the directory index. A real server answers it with index.html's bytes
  // (GitHub Pages and tools/preview-server.py both do), and ASSET_INTEGRITY gives
  // it index.html's hash for exactly that reason — so the harness must serve the
  // same thing, or the boot document would look tampered in every test.
  const rel = url === './' ? 'index.html' : url.slice(2);
  const fp = resolve(dirname(swPath), rel);
  try { return new Uint8Array(readFileSync(fp)); } catch { return null; }
}

/** A response carrying these bytes, readable once on itself and on its clone, like a real one. */
function bytesResp(bytes, extra = {}) {
  const ab = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return { ok: true, status: 200, statusText: 'OK', redirected: false, headers: { 'content-type': 'text/javascript' }, arrayBuffer: ab, clone: () => ({ arrayBuffer: ab }), ...extra };
}
/** Another build's copy of a file: its real bytes and one more. */
function otherBuildBytes(url) {
  const b = realBytes(url);
  const t = new Uint8Array(b.length + 1);
  t.set(b);
  t[b.length] = 0x21;
  return t;
}
/** Whether a body starts with these bytes. */
async function startsWith(res, bytes) {
  const got = new Uint8Array(await res.clone().arrayBuffer());
  return got.length >= bytes.length && Buffer.from(got.subarray(0, bytes.length)).equals(Buffer.from(bytes));
}
/** What the page's window.__votOtherCorpus holds after running whatever the worker appended past `len` bytes. */
async function otherCorpusAfter(res, len) {
  const all = new Uint8Array(await res.arrayBuffer());
  const win = {};
  new Function('window', new TextDecoder().decode(all.subarray(len)))(win);
  return win.__votOtherCorpus;
}

/** An older worker is running, so this install is an update: it brings its whole library before it takes over. A first
    install keeps the shell and the letters and leaves the rest to the page's fill ('the first install of all' below). */
const AN_UPDATE = { active: {} };

function bootSW({ fail = [], corrupt = [], flakyOnce = [], fetchImpl = null, clientCount = 1, resolveKeys = false, registration = AN_UPDATE, scriptPath = undefined, windows = null, connection = undefined, caches: sharedCaches = null, src = SW_SRC, noEtag = false } = {}) {
  const handlers = {};
  const cacheModes = [];   // every mode the install precache actually requested
  const attempts = new Map();   // url -> how many times install fetched it
  const warnLog = [];      // every console.warn call, as its argument list
  const postedMessages = [];   // every message posted to an open client
  const heads = new Map();      // url -> how many HEAD requests went out (lw-engine-22: the refused file's probe)
  // An ETag per served body, as GitHub Pages sends: the corrupt copy and the real one differ.
  const etagOf = (url, wrong) => (noEtag ? null : '"' + (wrong ? 'bad-' : 'ok-') + url + '"');
  const hdrs = (url, wrong) => ({ get: (h) => (String(h).toLowerCase() === 'etag' ? etagOf(url, wrong) : null) });
  const installFetch = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (req && req.method === 'HEAD') {
      heads.set(url, (heads.get(url) || 0) + 1);
      if (fail.includes(url)) return { ok: false, status: 404, headers: hdrs(url, false) };
      return { ok: true, status: 200, headers: hdrs(url, corrupt.includes(url)) };
    }
    if (req && req.cache) cacheModes.push(req.cache);
    const n = (attempts.get(url) || 0) + 1;
    attempts.set(url, n);
    if (fail.includes(url)) return { ok: false, status: 404 };
    const real = realBytes(url);
    // corrupt: always serve wrong bytes. flakyOnce: wrong bytes on the FIRST
    // fetch only, so the SW's single retry can recover — the deploy-straddle case.
    const wrong = corrupt.includes(url) || (flakyOnce.includes(url) && n === 1);
    let bytes = real;
    if (real && wrong) { bytes = new Uint8Array(real.length + 1); bytes.set(real); bytes[real.length] = 0x21; }
    const clone = bytes
      ? { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
      : { body: url };
    return { ok: true, status: 200, body: url, headers: hdrs(url, wrong), clone: () => clone, ...(bytes ? { arrayBuffer: clone.arrayBuffer } : {}) };
  };
  // The SW's runtime `fetch` (coreFirst/corpusFirst) can be overridden per-test;
  // the FakeCaches' own fetch (for install cache.add) stays the install one.
  // fetchImpl gets the install network as its second argument, so a test can install normally and then go offline.
  const fetchFn = fetchImpl ? (req, init) => fetchImpl(req, installFetch, init) : installFetch;
  // caches: the browser's storage from an earlier boot (the same worker script installed again later); its
  // buckets now fetch through this boot's network so attempts counts this attempt alone.
  const caches = sharedCaches || new FakeCaches(installFetch, resolveKeys);
  if (sharedCaches) { caches._fetch = installFetch; for (const c of caches.map.values()) c._fetch = installFetch; }
  const claimed = { count: 0 };
  // service-worker-4: fake connected clients, so install's PRECACHE_INCOMPLETE
  // broadcast (self.clients.matchAll) has somewhere to land.
  const fakeClients = windows || Array.from({ length: clientCount }, () => ({
    postMessage: (msg) => postedMessages.push(msg),
  }));
  const skipped = { count: 0 };
  const self = {
    addEventListener: (t, fn) => { handlers[t] = fn; },
    // scriptPath: where the worker is served (the PWA's is /app/service-worker.js); unset, the location has no path.
    location: scriptPath ? { origin: 'https://app.test', pathname: scriptPath } : { origin: 'https://app.test' },
    skipWaiting: () => { if (skipped.fail) return Promise.reject(new Error('no')); skipped.count += 1; return Promise.resolve(); },
    clients: { claim: async () => { claimed.count += 1; }, matchAll: async () => fakeClients },
    registration,
    // connection: the worker's navigator.connection (Chrome exposes it in workers); unset, the worker cannot tell
    navigator: { connection },
  };
  // `crypto` is passed EXPLICITLY rather than left to resolve off globalThis:
  // the SW's integrity check needs crypto.subtle.digest, and under jsdom the
  // global `crypto` does not reliably carry .subtle. Node's webcrypto always does.
  const run = new Function('self', 'caches', 'fetch', 'console', 'Request', 'crypto', src);
  run(self, caches, fetchFn, { log() {}, warn: (...args) => warnLog.push(args), error() {} }, FakeRequest, webcrypto);
  return { handlers, caches, claimed, cacheModes, attempts, heads, warnLog, postedMessages, skipped, failSkip: () => { skipped.fail = true; } };
}

// Drive the fetch handler: returns the promise passed to respondWith, or
// undefined when the SW lets the request fall through (cross-origin / non-GET).
function fetchEvent(sw, request) {
  let p;
  sw.handlers.fetch({ request, respondWith: (promise) => { p = promise; } });
  return p;
}
// Drive the activate handler: returns the waitUntil promise.
function activate(sw) {
  let p;
  sw.handlers.activate({ waitUntil: (promise) => { p = promise; } });
  return p;
}
const getReq = (url, mode = 'cors') => ({ url, method: 'GET', mode });

// Drive the install handler: capture the promise it hands to event.waitUntil.
function install(sw) {
  let p;
  sw.handlers.install({ waitUntil: (promise) => { p = promise; } });
  return p;
}
async function coreCache(sw) {
  const name = (await sw.caches.keys()).find((k) => k.startsWith('vot-core-'));
  return sw.caches.open(name);
}

describe('nothing makes an update wait (Corbin 2026-11-20)', () => {
  /** A window of the app; it records what the worker asks it. */
  const win = (id, visibilityState, asked = []) => ({ id, type: 'window', visibilityState, postMessage: (m, ports) => { asked.push(m && m.type); if (ports && ports[0]) ports[0].postMessage({ busy: true }); } });
  async function ask(sw, source) {
    let work = Promise.resolve();
    sw.handlers.message({ data: { type: 'SKIP_WAITING' }, source, waitUntil: (p) => { work = p; } });
    await work;
  }

  it('a build that has installed skips waiting, an older worker running and a reader on screen', async () => {
    const asked = [];
    const sw = bootSW({ windows: [win('reader', 'visible', asked)], registration: { active: {} } });
    await install(sw);
    expect(sw.skipped.count).toBe(1);
    expect(asked, 'it asks the windows nothing first').toEqual([]);
  });

  it('a first install skips waiting too', async () => {
    const sw = bootSW();
    await install(sw);
    expect(sw.skipped.count).toBe(1);
  });

  it('a refused install never takes over: the previous build keeps serving', async () => {
    const sw = bootSW({ registration: { active: {} }, corrupt: ['./dist/bundle-a.js'] });
    await expect(install(sw)).rejects.toThrow();
    expect(sw.skipped.count).toBe(0);
  });

  it('a page that asks a waiting build: it takes over with another window on screen that calls itself busy', async () => {
    const asked = [];
    const sw = bootSW({ windows: [win('me', 'hidden'), win('other', 'visible', asked)] });
    await ask(sw, { id: 'me' });
    expect(sw.skipped.count).toBe(1);
    expect(asked).toEqual([]);
  });

  it('an ask with no source (an older page) is honoured', async () => {
    const sw = bootSW({ windows: [win('a', 'visible')] });
    await ask(sw, undefined);
    expect(sw.skipped.count).toBe(1);
  });

  it('a skipWaiting that fails does not fail the install: the build waits and the page asks', async () => {
    const sw = bootSW({ registration: { active: {} } });
    sw.failSkip();
    await expect(install(sw)).resolves.toBeUndefined();
  });
});

describe('service-worker install (P1pwa / P2pwa)', () => {
  it('caches the critical shell AND best-effort assets on a clean install', async () => {
    const sw = bootSW();
    await install(sw);
    const core = await coreCache(sw);
    expect(await core.match('./index.html')).toBeTruthy();
    expect(await core.match('./dist/bundle-a.js')).toBeTruthy();
    expect(await core.match('./dist/app.min.css')).toBeTruthy();
    expect(await core.match('./offline.html')).toBeTruthy(); // best-effort, cached
  });

  it('SURVIVES a best-effort asset 404 — install still resolves (P2pwa)', async () => {
    const sw = bootSW({ fail: ['./offline.html', './study-cover-lamb.jpg'] });
    await expect(install(sw)).resolves.toBeUndefined();
    const core = await coreCache(sw);
    expect(await core.match('./index.html')).toBeTruthy(); // critical still cached
    expect(await core.match('./offline.html')).toBeFalsy(); // the failed one skipped, not fatal
  });

  it('FAILS install when a CRITICAL asset 404s — all-or-nothing (P2pwa)', async () => {
    const sw = bootSW({ fail: ['./index.html'] });
    await expect(install(sw)).rejects.toBeTruthy();
  });

  /* STALE-CACHE RESILIENCE: cache.add()/addAll() may satisfy themselves from
     the browser HTTP cache, which would fill a brand-new vot-core-<newhash>
     bucket with the PREVIOUS deploy's bytes and pin them there until the NEXT
     version bump — the exact "installed the PWA, got an old build" symptom.
     Every precache fetch must therefore go out as cache:'reload'. */
  it('an update precaches every asset with cache:reload — never from the HTTP cache', async () => {
    const sw = bootSW({ registration: { active: {} } });
    await install(sw);
    expect(sw.cacheModes.length).toBeGreaterThan(0);
    expect(sw.cacheModes.every((m) => m === 'reload')).toBe(true);
  });

  /* 12-22: on a first visit the page has just downloaded these files; a slow phone waited for them twice. */
  it('the first install of all takes the browser\'s own copy of a file it can check, and only of those', async () => {
    const seen = new Map();
    const sw = bootSW({ registration: {}, fetchImpl: (req, net) => { if (req.cache) seen.set(req.url, [...(seen.get(req.url) || []), req.cache]); return net(req); } });
    await install(sw);
    expect(seen.get('./dist/bundle-d.js')).toEqual(['default']);
    expect(seen.get('./dist/bundle-a-vot.js')).toEqual(['default']);
    const unchecked = sw.cacheModes.length - [...seen.values()].flat().length;
    expect(unchecked, 'what has no hash still goes past the cache').toBe(sw.cacheModes.filter((m) => m === 'reload').length);
  });

  it('...and a copy whose bytes are not this build\'s is fetched past the cache', async () => {
    const modes = [];
    const sw = bootSW({ registration: {}, flakyOnce: ['./dist/bundle-d.js'], fetchImpl: (req, net) => { if (req.url === './dist/bundle-d.js') modes.push(req.cache); return net(req); } });
    await install(sw);
    expect(modes).toEqual(['default', 'reload']);
  });

  /* INTEGRITY-VERIFIED PRECACHE. A fresh CACHE_VERSION proves the cache KEY is
     new, not that the BYTES are — `cache: 'reload'` only bypasses the LOCAL HTTP
     cache and has no authority over the CDN in front of Pages. Since coreFirst is
     unconditional cache-first with no revalidation, wrong bytes written into
     vot-core-<newhash> stay pinned until the NEXT deploy. install() therefore
     verifies each text asset against ASSET_INTEGRITY (generated by
     tools/sync-sw-version.js from the same files that produce CACHE_VERSION) and
     refuses the build rather than pinning bytes it cannot vouch for. */
  it('ASSET_INTEGRITY is populated — an empty map would silently verify nothing', () => {
    const block = SW_SRC.match(/const ASSET_INTEGRITY = \{([\s\S]*?)\};/);
    expect(block).toBeTruthy();
    const entries = [...block[1].matchAll(/'([^']+)':\s*'([0-9a-f]{64})'/g)];
    expect(entries.length).toBeGreaterThanOrEqual(8);
    // The four eager bundles + the shell must all be covered, or the boot path
    // is exactly the part that goes unverified.
    const covered = entries.map((m) => m[1]);
    for (const must of ['./index.html', './dist/bundle-a.js', './dist/bundle-b.js',
      './dist/bundle-c.js', './dist/bundle-d.js', './dist/app.min.css']) {
      expect(covered).toContain(must);
    }
  });

  it('FAILS install when a CRITICAL asset\'s bytes do not match its hash', async () => {
    const sw = bootSW({ corrupt: ['./dist/bundle-a.js'] });
    await expect(install(sw)).rejects.toThrow(/integrity check failed/);
    // The safe direction: nothing half-written is left claiming to be this build.
    const name = (await sw.caches.keys()).find((k) => k.startsWith('vot-core-'));
    const core = name ? await sw.caches.open(name) : null;
    if (core) expect(await core.match('./dist/bundle-a.js')).toBeFalsy();
  });

  it('RETRIES once and SUCCEEDS when only the first fetch was wrong (deploy straddle)', async () => {
    const sw = bootSW({ flakyOnce: ['./dist/bundle-a.js'] });
    await expect(install(sw)).resolves.toBeUndefined();
    expect(sw.attempts.get('./dist/bundle-a.js')).toBe(2);   // one retry, not a loop
    const core = await coreCache(sw);
    expect(await core.match('./dist/bundle-a.js')).toBeTruthy();
  });

  it('does NOT fail the whole install when a NON-critical asset fails integrity', async () => {
    // the fonts and offline.html are not needed to boot, so refusing the entire
    // update over one of them would trade a working new build for a broken feature.
    // (lz1, 2026-10-13: these tests used the lazy screen bundles e-h, now folded into
    // bundle-d and CRITICAL, as their best-effort example.)
    const sw = bootSW({ corrupt: ['./dist/bundle-w.js'] });
    await expect(install(sw)).resolves.toBeUndefined();
    const core = await coreCache(sw);
    expect(await core.match('./dist/bundle-a.js')).toBeTruthy();   // shell still cached
    expect(await core.match('./dist/bundle-w.js')).toBeFalsy();    // suspect bytes not pinned
  });

  it('verifies against the REAL generated hashes — a clean install passes them', async () => {
    // Guards the whole mechanism: if sync-sw-version's hashing and the SW's hashing
    // ever disagree (CR handling, encoding), every install would fail.
    const sw = bootSW();
    await expect(install(sw)).resolves.toBeUndefined();
    expect(sw.attempts.get('./dist/bundle-a.js')).toBe(1);   // matched first time
  });

  /* The assertion above would ALSO hold if verification were skipped entirely, so on
     its own it proves nothing about the real map. These two close that gap: the first
     proves the REAL generated hash is what gets compared (tamper any single verified
     asset and the real map rejects it), and the second proves the check is actually
     reached for every asset the map covers rather than for a lucky subset. */
  it('the REAL map rejects a tamper on EVERY critical verified asset, one at a time', async () => {
    const critical = ['./index.html', './dist/app.min.css', './dist/bundle-a.js',
      './dist/bundle-b.js', './dist/bundle-c.js', './dist/bundle-d.js'];
    for (const target of critical) {
      const sw = bootSW({ corrupt: [target] });
      await expect(install(sw), 'tampering ' + target + ' must fail install')
        .rejects.toThrow(/integrity check failed/);
    }
  });

  it('fetches and verifies EVERY asset the generated map covers', async () => {
    const block = SW_SRC.match(/const ASSET_INTEGRITY = \{([\s\S]*?)\};/);
    const covered = [...block[1].matchAll(/'([^']+)':\s*'[0-9a-f]{64}'/g)].map((m) => m[1]);
    const sw = bootSW();
    await install(sw);
    // Every covered asset was fetched during install — so none was silently
    // skipped by a key-format mismatch between the generator and the worker.
    const unfetched = covered.filter((u) => !sw.attempts.has(u));
    expect(unfetched).toEqual([]);
  });

  it('registers install/activate/message/fetch handlers', () => {
    const sw = bootSW();
    expect(typeof sw.handlers.install).toBe('function');
    expect(typeof sw.handlers.activate).toBe('function');
    expect(typeof sw.handlers.message).toBe('function');
    expect(typeof sw.handlers.fetch).toBe('function');
  });
});

/* service-worker-4 (2026-09-04): the corpus precache loop (CORPUS_PRECACHE +
   READING_FONT_PRECACHE) is best-effort by design — a miss must not fail
   install — but it used to swallow every failure with NO counter, NO
   console.warn, NO client message. Install still resolved and Settings
   reported the new CACHE_VERSION as if everything were healthy, while the
   reader was silently not offline-capable: corpusFirst's miss branch would
   only 503 much later, offline, with nothing pointing back at install time.
   Mirrors the CORE best-effort path's warn (lines above) and additionally
   posts PRECACHE_INCOMPLETE to every open client. */
describe('service-worker install — corpus precache failures (service-worker-4)', () => {
  it('does not warn or message clients when every corpus asset precaches cleanly', async () => {
    const sw = bootSW();
    await install(sw);
    expect(sw.warnLog.filter((args) => String(args[0]).includes('corpus asset'))).toEqual([]);
    expect(sw.postedMessages).toEqual([]);
  });

  it('warns with the count and list, and still resolves install, on a corpus miss', async () => {
    const sw = bootSW({ fail: ['./dist/bundle-a-bible.js'] });
    await expect(install(sw)).resolves.toBeUndefined();
    const warned = sw.warnLog.find((args) => String(args[0]).includes('corpus asset(s) not precached'));
    expect(warned, 'expected a corpus-precache warning; got: ' + JSON.stringify(sw.warnLog)).toBeTruthy();
    expect(warned[0]).toContain('1 corpus asset(s) not precached');
    expect(warned[1]).toEqual(['./dist/bundle-a-bible.js']);
  });

  it('posts PRECACHE_INCOMPLETE to every open client on a corpus miss', async () => {
    const sw = bootSW({ fail: ['./dist/bundle-a-bible.js'], clientCount: 2 });
    await install(sw);
    expect(sw.postedMessages.length).toBe(2);   // one per open client
    for (const msg of sw.postedMessages) {
      expect(msg).toEqual({ type: 'PRECACHE_INCOMPLETE', count: 1, urls: ['./dist/bundle-a-bible.js'] });
    }
  });

  it('lists every failed URL when more than one corpus asset misses', async () => {
    const failing = ['./dist/bundle-a-bible.js', './src/data/bible-studies.js'];
    const sw = bootSW({ fail: failing });
    await install(sw);
    const [msg] = sw.postedMessages;
    expect(msg.count).toBe(2);
    expect(msg.urls.sort()).toEqual([...failing].sort());
  });
});

/* service-worker-5 (2026-09-04): a refused install (ASSET_INTEGRITY disagrees
   with the published bundles, or a CRITICAL asset 404s) used to pin every
   client on the PREVIOUS build with no signal reaching the page at all — the
   only trace was a console.warn in a devtools panel a phone cannot open.
   Failing the install is still correct (the old worker keeps serving); the
   page should at least get to say something. */
describe('service-worker install — refused install reports itself (service-worker-5)', () => {
  it('posts INSTALL_REFUSED with the url + hash prefixes when a CRITICAL asset fails integrity', async () => {
    const sw = bootSW({ corrupt: ['./dist/bundle-a.js'] });
    await expect(install(sw)).rejects.toThrow(/integrity check failed/);
    expect(sw.postedMessages.length).toBe(1);
    const [msg] = sw.postedMessages;
    expect(msg.type).toBe('INSTALL_REFUSED');
    expect(msg.url).toBe('./dist/bundle-a.js');
    expect(msg.expected).toMatch(/^[0-9a-f]{12}$/);
    expect(msg.actual).toMatch(/^[0-9a-f]{12}$/);
    expect(msg.expected).not.toBe(msg.actual);
    expect(msg.message).toContain('./dist/bundle-a.js');
  });

  it('posts INSTALL_REFUSED (no hash prefixes) when a CRITICAL asset 404s', async () => {
    const sw = bootSW({ fail: ['./dist/bundle-a.js'] });
    await expect(install(sw)).rejects.toThrow();
    expect(sw.postedMessages.length).toBe(1);
    const [msg] = sw.postedMessages;
    expect(msg.type).toBe('INSTALL_REFUSED');
    expect(msg.url).toBe('./dist/bundle-a.js');
    expect(msg.expected).toBeNull();
    expect(msg.actual).toBeNull();
  });

  it('does not post INSTALL_REFUSED on a clean install', async () => {
    const sw = bootSW();
    await install(sw);
    expect(sw.postedMessages.filter((m) => m.type === 'INSTALL_REFUSED')).toEqual([]);
  });

  it('still fails the install after reporting it — the previous worker keeps serving', async () => {
    const sw = bootSW({ corrupt: ['./dist/bundle-a.js'] });
    await expect(install(sw)).rejects.toBeTruthy();
    const name = (await sw.caches.keys()).find((k) => k.startsWith('vot-core-'));
    const core = name ? await sw.caches.open(name) : null;
    if (core) expect(await core.match('./dist/bundle-a.js')).toBeFalsy();
  });
});

/* lw-engine-22 (review-sw MED 1): a build the worker refuses (one checked file never matches its hash) was
   installed again on every return to the app and hourly (sw-register pokeUpdate), and each attempt fetched
   every changed shell file again with cache:'reload' (bundle-d 2.1 MB, CSS 0.5 MB) and posted INSTALL_REFUSED
   (a 6 s toast), with no end until a good build was published. Readers staying on the old build is right. */
describe('service-worker — a refused build is not fetched again and again (lw-engine-22)', () => {
  const BAD = './dist/bundle-a.js';
  const GOOD = './dist/app.min.css';
  const MIN = 60 * 1000;
  // An update: a worker is already active (self.registration.active). A first-ever install has none (LOW 1, below).
  const boot = (o = {}) => bootSW({ registration: { active: {} }, ...o });
  const refusedPosts = (sw) => sw.postedMessages.filter((m) => m.type === 'INSTALL_REFUSED');
  const totalFetches = (sw) => [...sw.attempts.values()].reduce((a, b) => a + b, 0);
  const at = (ms) => vi.setSystemTime(new Date(Date.UTC(2026, 11, 7, 0, 0, 0) + ms));
  const withClock = (fn) => async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try { at(0); await fn(); } finally { vi.useRealTimers(); }
  };

  it('files verified on an earlier attempt for the same build are kept, not fetched again', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toThrow(/integrity check failed/);
    expect(first.attempts.get(GOOD)).toBe(1);
    at(25 * 60 * MIN);   // well past any back-off
    const again = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(again)).rejects.toThrow(/integrity check failed/);
    expect(again.attempts.get(GOOD) || 0, "the CSS was verified last time; its copy is still in this build's bucket").toBe(0);
    expect(again.attempts.get(BAD), 'the file that failed is the one tried again').toBe(2);
  }));

  it('a kept copy is checked again: one whose bytes no longer match is fetched', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    const core = await first.caches.open(CURRENT_CORE);
    await core.put(GOOD, bytesResp(otherBuildBytes(GOOD)));
    at(25 * 60 * MIN);
    const again = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(again)).rejects.toBeTruthy();
    expect(again.attempts.get(GOOD)).toBe(1);
  }));

  it('attempts at the same refused build back off: right after a refusal nothing is fetched', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);   // the reader switches back to the app a minute later
    const poke = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(poke)).rejects.toThrow(/refused/);
    expect(totalFetches(poke), 'no body is downloaded').toBe(0);
    expect(poke.heads.get(BAD), 'one HEAD asks whether the refused file changed').toBe(1);
    expect(refusedPosts(poke)).toEqual([]);
  }));

  it('the same build fixed on the server (no new build id) installs at the next attempt, back-off or not', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const fixed = boot({ caches: first.caches });   // the edge now serves the right bytes, new ETag
    await install(fixed);
    expect(fixed.skipped.count, 'it took over').toBe(1);
    expect(fixed.attempts.get(BAD)).toBe(1);
    expect(fixed.attempts.get(GOOD) || 0).toBe(0);
  }));

  it('a refused file that answered 404 and now answers is tried at once', withClock(async () => {
    const first = boot({ fail: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const still = boot({ fail: [BAD], caches: first.caches });
    await expect(install(still)).rejects.toThrow(/refused/);
    expect(totalFetches(still)).toBe(0);
    at(2 * MIN);
    const back = boot({ caches: first.caches });
    await install(back);
    expect(back.skipped.count).toBe(1);
  }));

  it('with no ETag or Last-Modified to compare, the back-off holds (the HEAD cannot tell)', withClock(async () => {
    const first = boot({ corrupt: [BAD], noEtag: true });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const poke = boot({ noEtag: true, caches: first.caches });
    await expect(install(poke)).rejects.toThrow(/refused/);
    expect(totalFetches(poke)).toBe(0);
  }));

  // lw-engine-22c (refuter LOW 3, narrowed by the hub 12-07): an answer that came through a redirect is a captive
  // portal's or a rewriting proxy's, not the server's: it is not counted.
  it('a portal that redirects the file to its own 200 page is not counted, ETag or not', withClock(async () => {
    const portal = async (req, net) => {
      const res = await net(req);
      return (req.url || req) === BAD && req.method !== 'HEAD' ? { ...res, redirected: true } : res;
    };
    const first = boot({ corrupt: [BAD], fetchImpl: portal });
    await expect(install(first)).rejects.toThrow(/integrity/);
    expect(refusedPosts(first).length, 'the reader is told once').toBe(1);
    at(1 * MIN);
    const again = boot({ corrupt: [BAD], fetchImpl: portal, caches: first.caches });
    await expect(install(again)).rejects.toThrow(/integrity/);
    expect(again.attempts.get(BAD), 'fetched again a minute later').toBe(2);
    expect(again.heads.get(BAD) || 0, 'no HEAD: nothing was held').toBe(0);

    const firstNoEtag = boot({ corrupt: [BAD], fetchImpl: portal, noEtag: true });
    await expect(install(firstNoEtag)).rejects.toThrow(/integrity/);
    expect(refusedPosts(firstNoEtag).length, 'the reader is told once (no ETag)').toBe(1);
    at(2 * MIN);
    const againNoEtag = boot({ corrupt: [BAD], fetchImpl: portal, noEtag: true, caches: firstNoEtag.caches });
    await expect(install(againNoEtag)).rejects.toThrow(/integrity/);
    expect(againNoEtag.attempts.get(BAD), 'fetched again a minute later (no ETag)').toBe(2);
    expect(againNoEtag.heads.get(BAD) || 0, 'no HEAD: nothing was held (no ETag)').toBe(0);
  }));

  it('first try through a redirect and second try a plain wrong file: the refusal IS counted', withClock(async () => {
    let calls = 0;
    const portalThenPlain = async (req, net) => {
      const res = await net(req);
      if ((req.url || req) === BAD && req.method !== 'HEAD') {
        calls++;
        if (calls === 1) return { ...res, redirected: true };
      }
      return res;
    };
    const first = boot({ corrupt: [BAD], fetchImpl: portalThenPlain });
    await expect(install(first)).rejects.toThrow(/integrity/);
    at(1 * MIN);
    const poke = boot({ corrupt: [BAD], fetchImpl: portalThenPlain, caches: first.caches });
    await expect(install(poke)).rejects.toThrow(/refused/);
    expect(totalFetches(poke), 'no body is downloaded').toBe(0);
    expect(poke.heads.get(BAD), 'one HEAD asks whether the refused file changed').toBe(1);
  }));

  it('a redirect that lands on a 404 is not counted either', withClock(async () => {
    const portal = async (req, net) => ((req.url || req) === BAD && req.method !== 'HEAD'
      ? { ok: false, status: 404, redirected: true, headers: { get: () => null } } : net(req));
    const first = boot({ fetchImpl: portal });
    await expect(install(first)).rejects.toThrow(/HTTP 404/);
    at(1 * MIN);
    const again = boot({ fetchImpl: portal, caches: first.caches });
    await expect(install(again)).rejects.toThrow(/HTTP 404/);
    expect(again.heads.get(BAD) || 0, 'no HEAD: nothing was held').toBe(0);
  }));

  // lw-engine-22c (refuter LOW 1): a new reader's very first visit that meets a stale CDN copy has no worker to fall
  // back on. Holding the next visits would leave them online-only for up to 24 h; every visit tries again instead.
  it('a first-ever install (no active worker) is never held back', withClock(async () => {
    const first = bootSW({ registration: {}, corrupt: [BAD] });
    await expect(install(first)).rejects.toThrow(/integrity/);
    at(1 * MIN);
    const second = bootSW({ registration: {}, corrupt: [BAD], caches: first.caches });
    await expect(install(second)).rejects.toThrow(/integrity/);
    expect(second.attempts.get(BAD), 'tried, not held').toBe(2);
    at(2 * MIN);
    const fixed = bootSW({ registration: {}, caches: first.caches });
    await install(fixed);
    expect(fixed.skipped.count).toBe(1);
  }));

  // lw-engine-22c (refuter LOW 2): a refusal written while the clock ran ahead would hold until that future moment
  // plus the wait, past the 24 h cap. A record from the future is treated as expired.
  it('a refusal stamped in the future (clock set back since) does not hold', withClock(async () => {
    at(30 * 24 * 60 * MIN);   // the clock runs a month ahead
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);              // corrected
    const again = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(again)).rejects.toThrow(/integrity/);
    expect(again.attempts.get(BAD), 'tried, not held').toBe(2);
    at(2 * MIN);              // and the new record, stamped on the right clock, holds as usual
    const poke = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(poke)).rejects.toThrow(/refused/);
    expect(totalFetches(poke)).toBe(0);
  }));

  it('the failure message is posted once per refused build, not at every attempt', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    expect(refusedPosts(first).length).toBe(1);
    expect(refusedPosts(first)[0].build).toContain(CURRENT_CORE.slice('vot-core-'.length));
    at(25 * 60 * MIN);
    const later = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(later)).rejects.toBeTruthy();
    expect(refusedPosts(later)).toEqual([]);
  }));

  it('a day of hourly checks and app switches fetches the shell once and the bad file a few times', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    let caches = first.caches;
    let bad = first.attempts.get(BAD);
    let good = first.attempts.get(GOOD);
    let posts = refusedPosts(first).length;
    // every 20 minutes for 24 hours: hourly checks plus returns to the app (72 attempts)
    for (let t = 20; t <= 24 * 60; t += 20) {
      at(t * MIN);
      const sw = boot({ corrupt: [BAD], caches });
      await install(sw).catch(() => {});
      bad += sw.attempts.get(BAD) || 0;
      good += sw.attempts.get(GOOD) || 0;
      posts += refusedPosts(sw).length;
      caches = sw.caches;
    }
    expect(good, 'the CSS is downloaded once for this build').toBe(1);
    // 73 attempts used to fetch the bad file 2 x 73 = 146 times (and the CSS 73 times); backed off, a handful.
    expect(bad).toBeLessThanOrEqual(2 * 6);
    expect(posts).toBe(1);
  }));

  it("a newly published build is tried at once, whatever the refused one's back-off", withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const version = SW_SRC.match(/const CACHE_VERSION = '([^']+)'/)[1];
    const nextSrc = SW_SRC.replace("const CACHE_VERSION = '" + version + "'", "const CACHE_VERSION = 'v-next-build'");
    const next = boot({ caches: first.caches, src: nextSrc });
    await install(next);
    expect(next.attempts.get(BAD)).toBe(1);
    expect(await (await next.caches.open('vot-core-v-next-build')).match(BAD)).toBeTruthy();
  }));

  /** A publish as the build makes it: the source changed, then the fingerprint line regenerated (sync-sw-version.js). */
  const published = (src) => {
    const re = /const WORKER_FINGERPRINT = '[^']*';/;
    const blank = src.replace(re, "const WORKER_FINGERPRINT = '';");
    const fp = createHash('sha256').update(Buffer.from(blank, 'utf8').filter((b) => b !== 0x0d)).digest('hex').slice(0, 12);
    return src.replace(re, "const WORKER_FINGERPRINT = '" + fp + "';");
  };

  it('the committed worker carries its own fingerprint (regenerate with npm run build:sw)', () => {
    expect(SW_SRC).toMatch(/const WORKER_FINGERPRINT = '[0-9a-f]{12}';/);
    expect(published(SW_SRC)).toBe(SW_SRC);
  });

  it('a publish that changes only the corpus version is tried at once (same CACHE_VERSION)', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const v = SW_SRC.match(/const CORPUS_VERSION = '([^']+)'/)[1];
    const src = published(SW_SRC.replace("const CORPUS_VERSION = '" + v + "'", "const CORPUS_VERSION = 'c-next'"));
    // the server still has the bad copy (its HEAD unchanged): only the new build's own key can let it try
    const next = boot({ corrupt: [BAD], caches: first.caches, src });
    await expect(install(next)).rejects.toThrow(/integrity/);
    expect(next.attempts.get(BAD), 'tried, not held').toBe(2);
  }));

  it('a publish that changes only the worker code is tried at once (same CACHE_VERSION)', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const src = published(SW_SRC.replace('async function takeOver() {', 'async function takeOver() {\n  /* a worker-only fix */'));
    const next = boot({ corrupt: [BAD], caches: first.caches, src });
    await expect(install(next)).rejects.toThrow(/integrity/);
    expect(next.attempts.get(BAD), 'tried, not held').toBe(2);
  }));

  it('a network drop is not counted: a real refusal after it still waits only the first step', withClock(async () => {
    const dropped = async (req, net) => { if ((req.url || req) === BAD && req.method !== 'HEAD') throw new TypeError('Failed to fetch'); return net(req); };
    const first = boot({ fetchImpl: dropped });
    await expect(install(first)).rejects.toBeTruthy();
    at(1 * MIN);
    const refused = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(refused)).rejects.toThrow(/integrity/);
    expect(refusedPosts(refused), 'the reader was told at the drop').toEqual([]);
    at(1 * MIN + 16 * MIN);   // past the first step (15 min), inside the second (1 h)
    const later = boot({ corrupt: [BAD], caches: first.caches });
    await expect(install(later)).rejects.toThrow(/integrity/);
    expect(later.attempts.get(BAD)).toBe(2);
  }));

  it('a 5xx or any status but 404/410 is not held: the next attempt fetches again', withClock(async () => {
    let asked = 0;
    const busy = async (req, net) => {
      if ((req.url || req) !== BAD || req.method === 'HEAD') return net(req);
      asked++;
      return { ok: false, status: 503, headers: { get: () => null } };
    };
    const first = boot({ fetchImpl: busy });
    await expect(install(first)).rejects.toThrow(/HTTP 503/);
    at(1 * MIN);
    const before = asked;
    const again = boot({ fetchImpl: busy, caches: first.caches });
    await expect(install(again)).rejects.toThrow(/HTTP 503/);
    expect(asked - before, 'fetched again a minute later').toBe(1);
    expect(refusedPosts(again), 'told once').toEqual([]);
  }));

  it('a refusal the network caused (no answer at all) does not hold the next attempt back', withClock(async () => {
    const dropped = async (req, net) => { if ((req.url || req) === BAD) throw new TypeError('Failed to fetch'); return net(req); };
    const first = boot({ fetchImpl: dropped });
    await expect(install(first)).rejects.toBeTruthy();
    expect(refusedPosts(first).length).toBe(1);
    at(1 * MIN);
    const back = boot({ caches: first.caches });   // signal back
    await install(back);
    expect(back.attempts.get(BAD)).toBe(1);
    expect(back.attempts.get(GOOD) || 0, 'the CSS fetched before the drop is kept').toBe(0);
  }));

  it('once the build installs, its refusal is forgotten', withClock(async () => {
    const first = boot({ corrupt: [BAD] });
    await expect(install(first)).rejects.toBeTruthy();
    at(25 * 60 * MIN);
    const fixed = boot({ caches: first.caches });   // the CDN finally serves the right bytes
    await install(fixed);
    expect(fixed.skipped.count).toBe(1);
    // refused again later (another bad edge): that is news, the reader is told
    at(26 * 60 * MIN);
    const again = boot({ corrupt: [BAD], caches: fixed.caches });
    await (await again.caches.open(CURRENT_CORE)).delete(BAD);
    await expect(install(again)).rejects.toBeTruthy();
    expect(refusedPosts(again).length).toBe(1);
  }));
});

describe('service-worker fetch + activate runtime (TEST-2)', () => {
  it('serves a cached core asset from cache — no network hit', async () => {
    const netCalls = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); return { ok: true }; } });
    const core = await sw.caches.open(CURRENT_CORE);
    const cachedResp = { body: 'cached-bundle' };
    await core.put('https://app.test/dist/bundle-a.js', cachedResp);
    const res = await fetchEvent(sw, getReq('https://app.test/dist/bundle-a.js'));
    expect(res).toBe(cachedResp);
    expect(netCalls).toEqual([]);                 // cache hit ⇒ network never touched
  });

  it('fetches a corpus bundle on miss and caches it (cache-on-use)', async () => {
    const fetched = bytesResp(realBytes('./dist/bundle-a-bible.js'));
    const sw = bootSW({ fetchImpl: async () => fetched });
    const res = await fetchEvent(sw, getReq('https://app.test/dist/bundle-a-bible.js'));
    expect(res).toBe(fetched);
    const corpusName = (await sw.caches.keys()).find((k) => k.startsWith('vot-corpus-'));
    const corpus = await sw.caches.open(corpusName);
    expect(await corpus.match('https://app.test/dist/bundle-a-bible.js')).toBeTruthy();
  });

  it('routes a lazily fetched src/data timings file through the corpus cache (c41)', async () => {
    // audio-sync.js left bundle-a-vot for a lazy src/data fetch. It must be
    // pinned under vot-corpus-<CORPUS_VERSION> like every other corpus asset —
    // which is also why tools/check-corpus-version.js fingerprints it — and
    // never land in a core bucket the CACHE_VERSION hash cannot see.
    const fetched = bytesResp(realBytes('./src/data/audio-sync.js'));
    const sw = bootSW({ fetchImpl: async () => fetched });
    const res = await fetchEvent(sw, getReq('https://app.test/src/data/audio-sync.js'));
    expect(res).toBe(fetched);
    const names = await sw.caches.keys();
    const corpusName = names.find((k) => k.startsWith('vot-corpus-'));
    expect(corpusName).toBeTruthy();
    const corpus = await sw.caches.open(corpusName);
    expect(await corpus.match('https://app.test/src/data/audio-sync.js')).toBeTruthy();
    for (const core of names.filter((k) => k.startsWith('vot-core-'))) {
      expect(await (await sw.caches.open(core)).match('https://app.test/src/data/audio-sync.js')).toBeFalsy();
    }
  });

  it('does NOT cache a REDIRECTED corpus response (SW-4)', async () => {
    const fetched = { ok: true, redirected: true, clone: () => ({}) };
    const sw = bootSW({ fetchImpl: async () => fetched });
    await fetchEvent(sw, getReq('https://app.test/dist/bundle-a-vot.js'));
    const corpusName = (await sw.caches.keys()).find((k) => k.startsWith('vot-corpus-'));
    if (corpusName) {
      const corpus = await sw.caches.open(corpusName);
      expect(await corpus.match('https://app.test/dist/bundle-a-vot.js')).toBeFalsy();
    }
  });

  it('falls back to the precached shell on an offline navigation with a query string (SW-2)', async () => {
    const sw = bootSW({ fetchImpl: async () => { throw new Error('offline'); } });
    const core = await sw.caches.open(CURRENT_CORE);
    const shell = { body: 'app-shell' };
    await core.put('./index.html', shell);
    const res = await fetchEvent(sw, { url: 'https://app.test/index.html?utm=x', method: 'GET', mode: 'navigate' });
    expect(res).toBe(shell);                      // ignoreSearch hit, not the offline page
  });

  it('a shared link opens the app on its passage with no signal; the same address asked for by a page is left alone', async () => {
    const sw = bootSW({ fetchImpl: async () => { throw new Error('offline'); } });
    for (const [at, to] of [['the-wide-path?p=letter:the-wide-path:3', '?p=letter:the-wide-path:3'], ['john-3?p=bible:john:3:16&fbclid=x', '?p=bible:john:3:16&fbclid=x']]) {
      const res = await fetchEvent(sw, { url: 'https://app.test/' + at, method: 'GET', mode: 'navigate' });
      expect([res.status, res.headers.get('location')], at).toEqual([302, 'https://app.test/' + to]);
    }
    const res = await fetchEvent(sw, { url: 'https://app.test/the-wide-path?p=letter:the-wide-path:3', method: 'GET', mode: 'cors' });
    expect(res.status).toBe(503);
  });

  it('a page’s own address opens the app with no signal; the site’s own two pages and a file are not taken for one', async () => {
    const seen = [];
    const sw = bootSW({ fetchImpl: async (/** @type {any} */ r) => { seen.push(new URL(r.url || r).pathname); throw new Error('offline'); } });
    const shell = { body: 'app-shell' };
    await (await sw.caches.open(CURRENT_CORE)).put('./index.html', shell);
    const go = (/** @type {string} */ at, mode = 'navigate') => fetchEvent(sw, { url: 'https://app.test/' + at, method: 'GET', mode });
    for (const at of ['the-wide-path', 'john-3?fbclid=x', 'settings', 'The_Wide_Path', 'no-such-page']) expect(await go(at), at).toBe(shell);
    expect(seen, 'nothing was asked of the network').toEqual([]);
    for (const at of ['privacy', 'offline']) { await go(at); expect(seen.pop(), at).toBe('/' + at); }
    expect((await go('john-3', 'cors')).status, 'the same name asked for by a page').toBe(503);
  });

  it('serves offline.html when navigating offline with no cached shell', async () => {
    const sw = bootSW({ fetchImpl: async () => { throw new Error('offline'); } });
    const core = await sw.caches.open('vot-core-seed');
    const offline = { body: 'offline-page' };
    await core.put('./offline.html', offline);
    const res = await fetchEvent(sw, { url: 'https://app.test/deep/link', method: 'GET', mode: 'navigate' });
    expect(res).toBe(offline);
  });

  it('ignores cross-origin + non-GET requests (no respondWith)', async () => {
    const sw = bootSW({ fetchImpl: async () => ({ ok: true }) });
    expect(fetchEvent(sw, getReq('https://github.com/x/y.jpg'))).toBeUndefined();   // cross-origin
    expect(fetchEvent(sw, { url: 'https://app.test/x', method: 'POST', mode: 'cors' })).toBeUndefined();
  });

  it('activate evicts STALE versioned caches, keeps the current ones', async () => {
    const sw = bootSW();
    // stale buckets are older than the install that replaces them (a worker prunes only older ones)
    await sw.caches.open('vot-core-OLD');
    await sw.caches.open('vot-corpus-OLD');
    await install(sw);                              // creates the current vot-core-* / vot-corpus-*
    const before = await sw.caches.keys();
    const curCore = before.find((k) => k.startsWith('vot-core-') && k !== 'vot-core-OLD');
    const curCorpus = before.find((k) => k.startsWith('vot-corpus-') && k !== 'vot-corpus-OLD');
    await activate(sw);
    const after = await sw.caches.keys();
    expect(after).toContain(curCore);
    expect(after).toContain(curCorpus);
    expect(after).not.toContain('vot-core-OLD');   // stale core evicted (CACHE_VERSION bust)
    expect(after).not.toContain('vot-corpus-OLD'); // stale corpus evicted (CORPUS_VERSION bust)
    // clients.claim() must run during activation: skipWaiting alone never
    // fires controllerchange in open tabs, so without claim() an existing tab
    // keeps the old controller while its old core cache is deleted above —
    // sw-register's reload never happens and the tab 503s offline.
    expect(sw.claimed.count).toBe(1);
  });
});

/* THE RETIRED SCREEN BUNDLES ANSWER A RELOAD (lz1, 2026-10-13). bundle-e..h and their screens-e..h.min.css were folded
   into bundle-d / app.min.css. An OLD page this worker claims still lazy-loads them by name; sw-register reloads a claimed
   page only when it started controlled, so a page whose FIRST worker claimed it never learns of the takeover, and the
   server no longer has the files: "Couldn't load this section." with a Try again that 404s forever (lz1 refuter round 1).
   This worker answers those names itself, offline too: the script reloads the page onto this build, once. */
describe('service-worker — the retired screen bundles answer a reload (lz1)', () => {
  const RETIRED = ['bundle-e', 'bundle-f', 'bundle-g', 'bundle-h'];

  it('answers an old page\'s dist/bundle-e..h.js with a reload script, never the network', async () => {
    for (const name of RETIRED) {
      const netCalls = [];
      const fetchImpl = async (r) => { netCalls.push(r.url); return { ok: false, status: 404 }; };
      const atRoot = bootSW({ fetchImpl });
      const atApp = bootSW({ fetchImpl, scriptPath: '/app/service-worker.js' });   // the PWA's worker
      for (const [sw, url] of [[atRoot, 'https://app.test/dist/' + name + '.js'], [atApp, 'https://app.test/app/dist/' + name + '.js?v=1']]) {
        const res = await fetchEvent(sw, getReq(url));
        expect(res.status).toBe(200);
        expect(res.headers.get('Content-Type')).toMatch(/^text\/javascript/);
        expect(await res.text()).toContain('location.reload()');
      }
      expect(netCalls).toEqual([]);
    }
  });

  it('touches only its own dist/: the same names in another folder of the origin go to the network', async () => {
    const netCalls = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); return { ok: true, status: 200 }; }, scriptPath: '/app/service-worker.js' });
    for (const url of ['https://app.test/preview/dist/bundle-e.js', 'https://app.test/app/old/dist/bundle-g.js', 'https://app.test/dist/screens-h.min.css']) {
      await fetchEvent(sw, getReq(url));
    }
    expect(netCalls).toHaveLength(3);
  });

  it('answers the retired screens-e..h.min.css with an empty stylesheet (the old loader waits on it before the script)', async () => {
    const netCalls = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); throw new Error('offline'); } });
    for (const letter of ['e', 'f', 'g', 'h']) {
      const res = await fetchEvent(sw, getReq('https://app.test/dist/screens-' + letter + '.min.css'));
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toMatch(/^text\/css/);
      expect(await res.text()).toBe('');
    }
    expect(netCalls).toEqual([]);
  });

  it('leaves every live dist file to the normal routes', async () => {
    const netCalls = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); return { ok: true, status: 200 }; } });
    for (const url of ['https://app.test/dist/bundle-d.js', 'https://app.test/dist/bundle-a.js', 'https://app.test/dist/app.min.css',
      'https://app.test/dist/bundle-i.js', 'https://app.test/src/bundle-e.js']) {
      await fetchEvent(sw, getReq(url));
    }
    expect(netCalls).toHaveLength(5);
  });

  it('the script reloads the page the way an update does, and only once a minute (no loop)', async () => {
    const sw = bootSW({ fetchImpl: async () => ({ ok: false, status: 404 }) });
    const src = await (await fetchEvent(sw, getReq('https://app.test/dist/bundle-g.js'))).text();
    const store = new Map();
    const sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
    const location = { reload: vi.fn() };
    const events = [];
    const win = { dispatchEvent: (e) => events.push(e.type) };
    const runStub =() => new Function('window', 'sessionStorage', 'location', 'Event', src)(win, sessionStorage, location, Event);
    runStub();
    expect(location.reload).toHaveBeenCalledTimes(1);
    expect(win.__votSwTookOver).toBe(true);                       // any other lazy load in the gap reloads too
    expect(store.get('vot-update-reload')).toBe('1');             // update-toast.js: "VOTReader was just updated."
    expect(events).toEqual(['vot:before-update-reload']);         // scroll, tabs and the playing clock are saved first
    runStub();                                                    // the reloaded page asked again: something is wrong
    expect(location.reload).toHaveBeenCalledTimes(1);             // no reload loop
  });

  it('this build neither ships nor precaches any retired name', () => {
    for (const name of RETIRED) {
      expect(SW_SRC).not.toContain("'./dist/" + name + ".js'");
      expect(realBytes('./dist/' + name + '.js')).toBeNull();
    }
    for (const letter of ['e', 'f', 'g', 'h']) {
      expect(SW_SRC).not.toContain("'./dist/screens-" + letter + ".min.css'");
      expect(realBytes('./dist/screens-' + letter + '.min.css')).toBeNull();
    }
  });
});

/* THE OLD LIBRARY STAYS UNTIL THE NEW ONE IS WHOLE (REPORT #10, v06-03, 2026-09-25). A phone that lost signal
   halfway through a new corpus used to lose the old one at activate too: offline, the Bible answered 503. */
describe('service-worker — an incomplete install keeps the previous library (v06-03)', () => {
  const BIBLE = './dist/bundle-a-bible.js';
  const BIBLE_URL = 'https://app.test/dist/bundle-a-bible.js';
  async function seedOld(sw) {
    const oldCorpus = await sw.caches.open('vot-corpus-OLD');
    await oldCorpus.put(BIBLE_URL, bytesResp(otherBuildBytes(BIBLE)));
    const oldCore = await sw.caches.open('vot-core-OLD');
    await oldCore.put('https://app.test/dist/bundle-w.js', { body: 'old-e' });
    return { oldCorpus, oldCore };
  }

  it('activate keeps the previous corpus while the new one misses a file', async () => {
    const sw = bootSW({ fail: [BIBLE], resolveKeys: true });
    await seedOld(sw);
    await install(sw);
    await activate(sw);
    const after = await sw.caches.keys();
    expect(after).toContain('vot-corpus-OLD');
    // the core bucket was installed whole: its stale predecessor goes as before
    expect(after).not.toContain('vot-core-OLD');
  });

  it('offline after that install, the Bible still reads, from the previous corpus', async () => {
    let offline = false;
    const sw = bootSW({ fail: [BIBLE], resolveKeys: true, fetchImpl: async (r, inst) => { if (offline) throw new Error('offline'); return inst(r); } });
    await seedOld(sw);
    await install(sw);
    await activate(sw);
    offline = true;
    const res = await fetchEvent(sw, getReq(BIBLE_URL));
    expect(await startsWith(res, otherBuildBytes(BIBLE)), 'the previous corpus\'s own bytes').toBe(true);
    // W27: and marked as another build's, so search never keeps an index built from it under this build's name
    expect(await otherCorpusAfter(res, otherBuildBytes(BIBLE).length)).toEqual(['./dist/bundle-a-bible.js']);
  });

  it('online, a file the new bucket lacks comes from the network, never the old build', async () => {
    const net = bytesResp(realBytes(BIBLE));
    let installed = false;
    const sw = bootSW({ fail: [BIBLE], resolveKeys: true, fetchImpl: async (r, inst) => (installed ? net : inst(r)) });
    await seedOld(sw);
    await install(sw);
    await activate(sw);
    installed = true;
    const res = await fetchEvent(sw, getReq(BIBLE_URL));
    expect(res).toBe(net);
    const core = await sw.caches.open('vot-core-OLD2');
    await core.put('https://app.test/dist/bundle-d.js', { body: 'old-d' });
    const d = await fetchEvent(sw, getReq('https://app.test/dist/bundle-d.js'));
    expect(d.body, 'core: this build\'s own copy, not an older bucket\'s').not.toBe('old-d');
  });

  it('keeps only the newest stale bucket of a kind while the new one is incomplete', async () => {
    const sw = bootSW({ fail: [BIBLE], resolveKeys: true });
    await sw.caches.open('vot-corpus-OLDER');
    await seedOld(sw);
    await install(sw);
    await activate(sw);
    const after = await sw.caches.keys();
    expect(after).toContain('vot-corpus-OLD');
    expect(after).not.toContain('vot-corpus-OLDER');
  });

  it('once a repair makes the new library whole, the previous one is deleted', async () => {
    const fail = [BIBLE];
    const sw = bootSW({ fail, resolveKeys: true });
    await seedOld(sw);
    await install(sw);
    await activate(sw);
    expect(await sw.caches.keys()).toContain('vot-corpus-OLD');
    // the network is back: the repair fetches the Bible into the new bucket
    fail.length = 0;
    let reply;
    sw.handlers.message({ data: { type: 'REPAIR_OFFLINE' }, ports: [{ postMessage: (m) => { reply = m; } }], waitUntil: () => {} });
    await vi.waitFor(() => expect(reply).toBeTruthy());
    expect(reply.complete).toBe(true);
    expect(await sw.caches.keys()).not.toContain('vot-corpus-OLD');
  });

  it('two short installs in a row keep the bucket that still has the Bible, not just the newest', async () => {
    const sw = bootSW({ fail: [BIBLE], resolveKeys: true });
    const whole = await sw.caches.open('vot-corpus-c61');
    await whole.put(BIBLE, { body: 'c61-bible' });
    await sw.caches.open('vot-corpus-c62');           // the first short install: no Bible either
    await install(sw);
    await activate(sw);
    const after = await sw.caches.keys();
    expect(after).toContain('vot-corpus-c61');
    expect(after).not.toContain('vot-corpus-c62');
  });

  it('offline, an older build\'s CODE is never served next to the new one; its pictures are', async () => {
    let offline = false;
    const sw = bootSW({ fail: ['./dist/bundle-w.js', './study-cover-lamb.jpg'], resolveKeys: true, fetchImpl: async (r, inst) => { if (offline) throw new Error('offline'); return inst(r); } });
    const oldCore = await sw.caches.open('vot-core-OLD');
    await oldCore.put('https://app.test/dist/bundle-w.js', { body: 'old-g' });
    await oldCore.put('https://app.test/study-cover-lamb.jpg', { body: 'old-jpg' });
    await install(sw);
    await activate(sw);
    expect(await sw.caches.keys()).toContain('vot-core-OLD');
    offline = true;
    const g = await fetchEvent(sw, getReq('https://app.test/dist/bundle-w.js'));
    expect(g.status, 'a 503 the caller handles, not old code').toBe(503);
    const jpg = await fetchEvent(sw, getReq('https://app.test/study-cover-lamb.jpg'));
    expect(jpg.body).toBe('old-jpg');
  });

  it('an older core bucket is not kept only for code it may never serve', async () => {
    const sw = bootSW({ fail: ['./dist/bundle-w.js'], resolveKeys: true });
    const oldCore = await sw.caches.open('vot-core-OLD');
    await oldCore.put('./dist/bundle-w.js', { body: 'old-g' });
    await install(sw);
    await activate(sw);
    expect(await sw.caches.keys()).not.toContain('vot-core-OLD');
  });

  it('an older core bucket kept for one missing picture keeps only that picture, not its code (lw-engine-22, LOW 5)', async () => {
    const sw = bootSW({ fail: ['./study-cover-lamb.jpg'], resolveKeys: true });
    const oldCore = await sw.caches.open('vot-core-OLD');
    await oldCore.put('https://app.test/study-cover-lamb.jpg', { body: 'old-jpg' });
    await oldCore.put('https://app.test/dist/bundle-d.js', { body: 'old 2.1 MB bundle' });
    await oldCore.put('https://app.test/dist/app.min.css', { body: 'old css' });
    await install(sw);
    await activate(sw);
    expect(await sw.caches.keys()).toContain('vot-core-OLD');
    expect(await oldCore.keys(), 'on a full phone the old code was ~4 MB kept for one picture').toEqual(['https://app.test/study-cover-lamb.jpg']);
  });

  it('offline, a deep link boots THIS build\'s shell even with an older core bucket kept', async () => {
    let offline = false;
    const sw = bootSW({ fail: ['./dist/bundle-w.js'], resolveKeys: true, fetchImpl: async (r, inst) => { if (offline) throw new Error('offline'); return inst(r); } });
    const oldCore = await sw.caches.open('vot-core-OLD');
    await oldCore.put('./index.html', { body: 'OLD-shell' });
    await install(sw);
    await activate(sw);
    offline = true;
    const res = await fetchEvent(sw, { url: 'https://app.test/index.html?utm=x', method: 'GET', mode: 'navigate' });
    expect(res.body).not.toBe('OLD-shell');
    expect(res).toBe(await (await sw.caches.open(CURRENT_CORE)).match('./index.html'));
  });
});

/* AN UPDATE DOWNLOADS ONLY WHAT CHANGED (REPORT #10, v06-02/04, 2026-09-25). A new bucket name (a CACHE_VERSION
   or CORPUS_VERSION bump) used to fetch every file again: ~17 MB of corpus for a timings-only bump, ~3 MB of
   unchanged pictures for a deploy. Install now copies a file from the previous bucket when its bytes hash to
   the generated revision, and fetches the rest. */
describe('service-worker — copy unchanged files forward (v06-02/04)', () => {
  /** A cached response carrying the file's real bytes (or tampered ones). */
  const realResp = (url, tamper = false) => {
    let bytes = realBytes(url);
    if (tamper) { const b = new Uint8Array(bytes.length + 1); b.set(bytes); b[bytes.length] = 0x21; bytes = b; }
    const ab = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { ok: true, status: 200, statusText: 'OK', headers: { 'content-type': 'text/javascript' }, arrayBuffer: ab, clone: () => ({ arrayBuffer: ab }) };
  };

  it('a corpus file whose bytes did not change is copied from the previous bucket, not downloaded', async () => {
    const sw = bootSW({ resolveKeys: true });
    const old = await sw.caches.open('vot-corpus-OLD');
    await old.put('./dist/bundle-a-bible.js', realResp('./dist/bundle-a-bible.js'));
    await install(sw);
    expect(sw.attempts.get('./dist/bundle-a-bible.js') || 0).toBe(0);
    const cur = await sw.caches.open(CURRENT_CORPUS);
    const copied = await cur.match('./dist/bundle-a-bible.js');
    expect(new Uint8Array(await copied.arrayBuffer()).length).toBe(realBytes('./dist/bundle-a-bible.js').length);
    expect(copied.headers.get('content-type'), 'the copy keeps its headers').toBe('text/javascript');
  });

  it('a previous copy whose bytes differ is never used: the file is downloaded', async () => {
    const sw = bootSW({ resolveKeys: true });
    const old = await sw.caches.open('vot-corpus-OLD');
    await old.put('./dist/bundle-a-bible.js', realResp('./dist/bundle-a-bible.js', true));
    await install(sw);
    expect(sw.attempts.get('./dist/bundle-a-bible.js')).toBe(1);
  });

  it('core pictures and code carry over too (by revision and by integrity hash)', async () => {
    const sw = bootSW({ resolveKeys: true });
    const old = await sw.caches.open('vot-core-OLD');
    await old.put('./study-cover-lamb.jpg', realResp('./study-cover-lamb.jpg'));
    await old.put('./dist/bundle-w.js', realResp('./dist/bundle-w.js'));
    await install(sw);
    expect(sw.attempts.get('./study-cover-lamb.jpg') || 0).toBe(0);
    expect(sw.attempts.get('./dist/bundle-w.js') || 0).toBe(0);
    expect(await (await sw.caches.open(CURRENT_CORE)).match('./dist/bundle-w.js')).toBeTruthy();
  });

  it('an alternate translation the reader had opened comes along, unchanged, without a download', async () => {
    const sw = bootSW({ resolveKeys: true });
    const old = await sw.caches.open('vot-corpus-OLD');
    await old.put('./src/data/bible-kjv.js', realResp('./src/data/bible-kjv.js'));
    await install(sw);
    expect(sw.attempts.get('./src/data/bible-kjv.js') || 0).toBe(0);
    expect(await (await sw.caches.open(CURRENT_CORPUS)).match('./src/data/bible-kjv.js')).toBeTruthy();
    // and one never opened is not fetched by the install either
    expect(await (await sw.caches.open(CURRENT_CORPUS)).match('./src/data/bible-web.js')).toBeFalsy();
  });

  it('the generated revisions cover the corpus, the fonts, the core pictures and the runtime data', () => {
    const block = SW_SRC.match(/const ASSET_REVISIONS = \{([\s\S]*?)\};/)[1];
    for (const p of ['./dist/bundle-a-bible.js', './src/data/answers.js', './study-cover-lamb.jpg', './src/data/bible-kjv.js', './src/data/audio-sync.js']) {
      expect(block, p).toContain(`'${p}': '`);
    }
    expect(block.match(/fonts\/reading\//g).length).toBeGreaterThan(40);
  });
});

/* What a reader kept by using it is his library too (r13): an update that mended his Bible edition dropped it with the old
   bucket, and with no signal the app said "KJV isn't on this phone yet" of a Bible he had downloaded. */
describe('service-worker — a Bible the reader has kept outlives the update that changes it (r13)', () => {
  const KJV = './src/data/bible-kjv.js';
  const KJV_URL = 'https://app.test/src/data/bible-kjv.js';
  const WORDS = './src/data/words-ruth.js';
  const ask = (sw, type) => new Promise((done) => {
    sw.handlers.message({ data: { type }, ports: [{ postMessage: done }], waitUntil: () => {} });
  });
  async function updated(net = { down: false }) {
    const sw = bootSW({ resolveKeys: true, fetchImpl: async (r, inst) => { if (net.down) throw new Error('offline'); return inst(r); } });
    const old = await sw.caches.open('vot-corpus-OLD');
    await old.put(KJV_URL, bytesResp(otherBuildBytes(KJV)));
    await old.put('https://app.test/' + WORDS.slice(2), bytesResp(otherBuildBytes(WORDS)));
    await old.put('https://app.test/src/data/bible-gone.js', bytesResp(new Uint8Array([1])));   // an edition this build no longer has
    await install(sw);
    await activate(sw);
    return sw;
  }

  it('with no signal after the update, it opens from the copy he had', async () => {
    const net = { down: false };
    const sw = await updated(net);
    expect(sw.attempts.get(KJV) || 0, 'the install itself fetches none of it').toBe(0);
    net.down = true;
    const res = await fetchEvent(sw, getReq(KJV_URL));
    expect(res.status).toBe(200);
    expect(await startsWith(res, otherBuildBytes(KJV))).toBe(true);
  });

  it('the check counts it, the repair brings this build\'s, and only then the old copy goes', async () => {
    const sw = await updated();
    const status = await ask(sw, 'CHECK_OFFLINE');
    expect([...status.missing].sort()).toEqual([KJV, WORDS].sort());
    expect(status.total).toBeGreaterThan(status.missing.length);
    expect(await sw.caches.keys()).toContain('vot-corpus-OLD');
    const after = await ask(sw, 'REPAIR_OFFLINE');
    expect(after.complete).toBe(true);
    expect(await sw.caches.keys()).not.toContain('vot-corpus-OLD');
    const cur = await sw.caches.open(CURRENT_CORPUS);
    expect(await startsWith(await cur.match(KJV), realBytes(KJV))).toBe(true);
    expect(sw.attempts.get('./src/data/bible-web.js') || 0, 'one he never opened is not fetched').toBe(0);
  });
});

describe('service-worker — an older worker never prunes a newer one\'s buckets (the refutation, round 3)', () => {
  const check = (sw) => new Promise((done) => {
    sw.handlers.message({ data: { type: 'CHECK_OFFLINE' }, ports: [{ postMessage: done }], waitUntil: () => {} });
  });

  it('CHECK_OFFLINE on a whole library leaves a bucket created after this worker\'s own', async () => {
    const sw = bootSW({ resolveKeys: true });
    await sw.caches.open('vot-core-OLDER');
    await install(sw);
    await sw.caches.open('vot-core-NEWER');        // a newer worker installing right now
    await sw.caches.open('vot-corpus-NEWER');
    const status = await check(sw);
    expect(status.complete).toBe(true);
    const keys = await sw.caches.keys();
    expect(keys).toContain('vot-core-NEWER');
    expect(keys).toContain('vot-corpus-NEWER');
    expect(keys).not.toContain('vot-core-OLDER');
  });

  it('nothing is pruned while a newer worker is installing or waiting', async () => {
    const sw = bootSW({ resolveKeys: true, registration: { installing: {}, waiting: null } });
    await sw.caches.open('vot-core-OLDER');
    await install(sw);
    await check(sw);
    expect(await sw.caches.keys()).toContain('vot-core-OLDER');
  });

  it('install recovers when its core bucket is deleted halfway (an older worker without the guard)', async () => {
    let swRef = null;
    let struck = false;
    const sw = bootSW({
      resolveKeys: true,
      fetchImpl: async (r, inst) => {
        const url = typeof r === 'string' ? r : r.url;
        if (!struck && url === './dist/bundle-w.js') { struck = true; await swRef.caches.delete(CURRENT_CORE); }
        return inst(r);
      },
    });
    swRef = sw;
    await install(sw);
    expect(struck).toBe(true);
    const core = await sw.caches.open(CURRENT_CORE);
    expect(await core.match('./index.html'), 'the boot shell is back in this build\'s bucket').toBeTruthy();
    expect(await core.match('./dist/bundle-a.js')).toBeTruthy();
  });
});
describe('service-worker — Songs of the Letters routes (2026-09-24)', () => {
  const songsCache = async (sw) => sw.caches.open('vot-songs-v1');

  it('lets the mp3 shards pass straight through — never proxied, never cached', async () => {
    const netCalls = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); return { ok: true }; } });
    expect(fetchEvent(sw, getReq('https://app.test/songs-1/3fa9c1d2e4b5.mp3'))).toBeUndefined();
    expect(fetchEvent(sw, getReq('https://app.test/songs-12/000000000000.mp3'))).toBeUndefined();
    expect(netCalls).toEqual([]);                    // the browser fetched it, not the worker
    // A look-alike path is NOT a shard: it takes the ordinary route.
    expect(fetchEvent(sw, getReq('https://app.test/app/songs-1/x.mp3'))).toBeDefined();
  });

  /* platform-8 (audit 2026-11-23): a cover is named by its song id and never changes, yet every view asked the network
     again. A kept cover answers alone; a lyric (text, which can be corrected) stays stale-while-revalidate. */
  it('a kept cover answers alone: no network ask', async () => {
    const url = 'https://app.test/songs/thumbs/512/3fa9c1d2e4b5.webp';
    const netCalls = [];
    const waited = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); return { ok: true, redirected: false, body: 'x', clone: () => ({ body: 'x' }) }; } });
    const cache = await songsCache(sw);
    const kept = { body: 'thumb-v1' };
    await cache.put(url, kept);
    let p;
    sw.handlers.fetch({ request: getReq(url), respondWith: (promise) => { p = promise; }, waitUntil: (w) => { waited.push(w); } });
    expect(await p).toBe(kept);
    await Promise.all(waited);
    expect(netCalls).toEqual([]);
    const fresh = 'https://app.test/songs/thumbs/512/aaaaaaaaaaa1.webp';
    expect((await fetchEvent(sw, getReq(fresh))).body).toBe('x');      // one not kept is fetched and kept
    expect(await cache.match(fresh)).toEqual({ body: 'x' });
  });

  it('serves lyrics stale-while-revalidate: the cached copy at once, the fresh one stored for next time', async () => {
    const url = 'https://app.test/songs/lyrics/3fa9c1d2e4b5.json';
    const fresh = { ok: true, redirected: false, body: 'thumb-v2', clone: () => ({ body: 'thumb-v2' }) };
    const netCalls = [];
    const waited = [];
    const sw = bootSW({ fetchImpl: async (r) => { netCalls.push(r.url); return fresh; } });
    const cache = await songsCache(sw);
    const stale = { body: 'thumb-v1' };
    await cache.put(url, stale);
    let p;
    sw.handlers.fetch({
      request: getReq(url),
      respondWith: (promise) => { p = promise; },
      waitUntil: (promise) => { waited.push(promise); },
    });
    expect(await p).toBe(stale);                    // stale, immediately
    expect(waited).toHaveLength(1);                 // the refresh keeps the worker alive…
    await waited[0];
    expect(netCalls).toEqual([url]);
    expect(await cache.match(url)).toEqual({ body: 'thumb-v2' });   // …and lands
  });

  /* n3-06: the catalog is the one songs file that changes in place (a takedown
     hides a song). Stale-while-revalidate answered with the previous launch's
     copy, so a takedown reached a web reader one launch late. */
  describe('the catalog is network-first (n3-06)', () => {
    const CAT = 'https://app.test/songs/catalog.json';
    function catalogEvent(sw) {
      let p;
      const waited = [];
      sw.handlers.fetch({ request: getReq(CAT), respondWith: (promise) => { p = promise; }, waitUntil: (w) => { waited.push(w); } });
      return { res: p, waited };
    }

    it('a fresh answer wins over the cached copy and is kept', async () => {
      const fresh = { ok: true, redirected: false, body: 'catalog-v2', clone: () => ({ body: 'catalog-v2' }) };
      const sw = bootSW({ fetchImpl: async () => fresh });
      const cache = await songsCache(sw);
      await cache.put(CAT, { body: 'catalog-v1' });
      const { res, waited } = catalogEvent(sw);
      expect(await res).toBe(fresh);                  // unmarked: the network's own answer
      await Promise.all(waited);
      expect(await cache.match(CAT)).toEqual({ body: 'catalog-v2' });
    });

    it('offline, a 404, a 5xx or a redirect: the cached copy answers and stays', async () => {
      for (const net of [
        async () => { throw new TypeError('offline'); },
        async () => ({ ok: false, status: 404, clone: () => ({}) }),
        async () => ({ ok: false, status: 503, clone: () => ({}) }),
        async () => ({ ok: true, redirected: true, clone: () => ({ body: 'portal' }) }),
      ]) {
        const sw = bootSW({ fetchImpl: net });
        const cache = await songsCache(sw);
        const kept = { body: 'catalog-v1' };
        await cache.put(CAT, kept);
        const { res, waited } = catalogEvent(sw);
        const got = await res;
        expect(await got.text()).toBe('catalog-v1');
        expect(got.headers.get('X-VOT-Fallback')).toBe('1');   // the page knows it is not fresh
        await Promise.all(waited);
        expect(await cache.match(CAT)).toBe(kept);
      }
    });

    it('a network slower than the wait: the copy answers, and the fresh one still lands for the next ask', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        let release;
        const fresh = { ok: true, redirected: false, body: 'catalog-v2', clone: () => ({ body: 'catalog-v2' }) };
        const sw = bootSW({ fetchImpl: () => new Promise((r) => { release = () => r(fresh); }) });
        const cache = await songsCache(sw);
        const kept = { body: 'catalog-v1' };
        await cache.put(CAT, kept);
        const { res, waited } = catalogEvent(sw);
        let answered = null;
        res.then((r) => { answered = r; });
        await vi.advanceTimersByTimeAsync(3000);
        expect(answered).toBe(null);                  // still waiting on the network
        await vi.advanceTimersByTimeAsync(1500);
        expect(await answered.text()).toBe('catalog-v1');   // the wait is over: the copy, marked
        expect(answered.headers.get('X-VOT-Fallback')).toBe('1');
        expect(waited.length).toBeGreaterThan(0);     // the request keeps the worker alive…
        release();
        await Promise.all(waited);
        expect(await cache.match(CAT)).toEqual({ body: 'catalog-v2' });   // …and lands
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('with nothing cached, answers from the network and keeps the copy (thumbs and lyrics too)', async () => {
    const fresh = { ok: true, redirected: false, clone: () => ({ body: 'x' }) };
    const sw = bootSW({ fetchImpl: async () => fresh });
    for (const url of ['https://app.test/songs/catalog.json', 'https://app.test/songs/thumbs/512/3fa9c1d2e4b5.webp',
      'https://app.test/songs/lyrics/3fa9c1d2e4b5.json']) {
      expect(await fetchEvent(sw, getReq(url))).toBe(fresh);
      expect(await (await songsCache(sw)).match(url)).toBeTruthy();
    }
  });

  it('never stores a failed or redirected answer over the copy', async () => {
    const sw = bootSW({ fetchImpl: async () => ({ ok: false, status: 404, clone: () => ({}) }) });
    await fetchEvent(sw, getReq('https://app.test/songs/catalog.json'));
    expect(await (await songsCache(sw)).match('https://app.test/songs/catalog.json')).toBeFalsy();
    const sw2 = bootSW({ fetchImpl: async () => ({ ok: true, redirected: true, clone: () => ({}) }) });
    await fetchEvent(sw2, getReq('https://app.test/songs/catalog.json'));
    expect(await (await songsCache(sw2)).match('https://app.test/songs/catalog.json')).toBeFalsy();
  });

  it('offline with nothing cached: a 503, not a thrown fetch', async () => {
    const sw = bootSW({ fetchImpl: async () => { throw new Error('offline'); } });
    const res = await fetchEvent(sw, getReq('https://app.test/songs/catalog.json'));
    expect(res.status).toBe(503);
  });

  it('activate keeps the songs bucket (it is not this build’s to evict)', async () => {
    const sw = bootSW();
    await install(sw);
    await sw.caches.open('vot-songs-v1');
    await activate(sw);
    expect(await sw.caches.keys()).toContain('vot-songs-v1');
  });

  /* mw16 (seam walk 2026-10-22, O2): a letter first opened offline showed the note
     tile for its song covers: a cover was cached only once seen online. A fresh
     catalog now warms every listed song's 256 px cover in the background. */
  describe('a fresh catalog warms the song covers (mw16 O2)', () => {
    const CAT = 'https://app.test/songs/catalog.json';
    const thumb = (id) => 'https://app.test/songs/thumbs/256/' + id + '.webp';
    const A = 'aaaaaaaaaaa1', B = 'bbbbbbbbbbb2', C = 'ccccccccccc3', HID = 'ddddddddddd4';
    const catalogBody = { songs: [{ id: A }, { id: B }, { id: C }, { id: HID, hid: true }, { id: '../x' }] };
    const catalogResp = () => ({ ok: true, redirected: false, clone: () => ({ json: async () => catalogBody }) });
    async function run(fetchImpl, seed, connection) {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const sw = bootSW({ fetchImpl, connection });
        const cache = await songsCache(sw);
        if (seed) await seed(cache);
        const waited = [];
        let p;
        sw.handlers.fetch({ request: getReq(CAT), respondWith: (x) => { p = x; }, waitUntil: (w) => { waited.push(w); } });
        await p;
        await vi.advanceTimersByTimeAsync(20000);
        // waitUntil grows while the catalog lands: settle until no new promise joins.
        for (let n = -1; n !== waited.length;) { n = waited.length; await Promise.all(waited); }
        return cache;
      } finally {
        vi.useRealTimers();
      }
    }

    it('fetches each listed cover the bucket lacks, never a hidden song or a malformed id', async () => {
      const calls = [];
      const cache = await run(async (r) => {
        const url = typeof r === 'string' ? r : r.url;
        calls.push(url);
        return url === CAT ? catalogResp() : { ok: true, redirected: false, body: url };
      }, async (c) => { await c.put(thumb(B), { body: 'kept' }); });
      const covers = calls.filter((u) => u !== CAT);
      expect(covers.sort()).toEqual([thumb(A), thumb(C)]);
      expect(await cache.match(thumb(A))).toEqual({ ok: true, redirected: false, body: thumb(A) });
      expect(await cache.match(thumb(B))).toEqual({ body: 'kept' });
      expect(await cache.match(thumb(HID))).toBeFalsy();
    });

    /* web-platform-n2 (audit 2026-11-23): the warm-up pulled 1,613 covers, 13.85 MB, on Data Saver and mobile data
       too. On such a link the covers come as the reader sees them. */
    /* platform-8 (audit 2026-11-23): covers and lyrics stayed after a takedown (537 of 2,150 songs hidden). A fresh
       catalog drops those of songs it hides or no longer lists, on any link; a catalog listing no songs drops nothing. */
    it('a fresh catalog drops the covers and lyrics of songs it hides or no longer lists', async () => {
      const lyric = (id) => 'https://app.test/songs/lyrics/' + id + '.json';
      const big = (id) => 'https://app.test/songs/thumbs/512/' + id + '.webp';
      const GONE = 'fffffffffff9';
      const cache = await run(async (r) => {
        const url = typeof r === 'string' ? r : r.url;
        return url === CAT ? catalogResp() : { ok: true, redirected: false, body: url };
      }, async (c) => {
        for (const u of [thumb(A), big(A), lyric(A), thumb(HID), big(HID), lyric(HID), thumb(GONE), lyric(GONE)]) await c.put(u, { body: 'kept' });
      }, { type: 'cellular' });
      for (const u of [thumb(A), big(A), lyric(A), CAT]) expect(await cache.match(u), u).toBeTruthy();
      for (const u of [thumb(HID), big(HID), lyric(HID), thumb(GONE), lyric(GONE)]) expect(await cache.match(u), u).toBeFalsy();
    });

    it('a catalog listing no songs drops nothing', async () => {
      const empty = { ok: true, redirected: false, clone: () => ({ json: async () => ({ songs: [] }) }) };
      const cache = await run(async (r) => ((typeof r === 'string' ? r : r.url) === CAT ? empty : { ok: true, body: 'x' }),
        async (c) => { await c.put(thumb(A), { body: 'kept' }); });
      expect(await cache.match(thumb(A))).toBeTruthy();
    });

    it('Data Saver or mobile data: no cover is fetched; Wi-Fi warms them', async () => {
      for (const [connection, want] of [[{ type: 'wifi', saveData: true }, 0], [{ type: 'cellular' }, 0], [{ type: 'wifi' }, 3]]) {
        const calls = [];
        await run(async (r) => {
          const url = typeof r === 'string' ? r : r.url;
          calls.push(url);
          return url === CAT ? catalogResp() : { ok: true, redirected: false, body: url };
        }, null, connection);
        expect(calls.filter((u) => u !== CAT)).toHaveLength(want);
      }
    });

    it('a catalog that lands during a run is warmed after it (refuter)', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const NEW = 'eeeeeeeeeee5';
        let body = catalogBody;
        const calls = [];
        const sw = bootSW({ fetchImpl: async (r) => {
          const url = typeof r === 'string' ? r : r.url;
          calls.push(url);
          if (url !== CAT) return { ok: true, redirected: false, body: url };
          const b = body;
          return { ok: true, redirected: false, clone: () => ({ json: async () => b }) };
        } });
        const waited = [];
        const ask = async () => { let p; sw.handlers.fetch({ request: getReq(CAT), respondWith: (x) => { p = x; }, waitUntil: (w) => { waited.push(w); } }); await p; };
        await ask();
        await vi.advanceTimersByTimeAsync(5000);
        body = { songs: [...catalogBody.songs, { id: NEW }] };
        await ask();                                    // lands inside the first run's pause
        await vi.advanceTimersByTimeAsync(40000);
        for (let n = -1; n !== waited.length;) { n = waited.length; await Promise.all(waited); }
        expect(calls).toContain(thumb(NEW));
        expect(calls.filter((u) => u === thumb(A))).toHaveLength(1);   // the second run skips what the first kept
      } finally {
        vi.useRealTimers();
      }
    });

    it('a 404 cover is skipped, and a network failure stops the run', async () => {
      const calls = [];
      const cache = await run(async (r) => {
        const url = typeof r === 'string' ? r : r.url;
        calls.push(url);
        if (url === CAT) return catalogResp();
        if (url === thumb(A)) return { ok: false, status: 404 };
        throw new TypeError('offline');
      });
      expect(await cache.match(thumb(A))).toBeFalsy();
      expect(calls.filter((u) => u !== CAT).length).toBeLessThanOrEqual(3);   // no retry storm
    });

    it('waits before it starts, so a launch’s own requests go first', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const calls = [];
        const sw = bootSW({ fetchImpl: async (r) => { const url = typeof r === 'string' ? r : r.url; calls.push(url); return url === CAT ? catalogResp() : { ok: true }; } });
        let p;
        sw.handlers.fetch({ request: getReq(CAT), respondWith: (x) => { p = x; }, waitUntil: () => {} });
        await p;
        await vi.advanceTimersByTimeAsync(10000);
        expect(calls).toEqual([CAT]);
        await vi.advanceTimersByTimeAsync(10000);
        expect(calls.length).toBe(4);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('service-worker — recordings saved for offline on the web (cf1)', () => {
  const GH = 'https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/abc.mp3';
  const LOCAL = 'https://app.test/app/offline-audio/audio-v1/abc.mp3';
  const bytes = Uint8Array.from({ length: 100 }, (_, i) => i);
  const ranged = (url, range) => ({ ...getReq(url, 'no-cors'), headers: { get: (h) => (h === 'Range' ? range : null) } });
  async function saved() {
    const sw = bootSW({ fetchImpl: async () => { throw new Error('offline'); } });
    // A real Cache hands out a fresh response per match; the fake one hands back what was put, so put a readable-forever one.
    await (await sw.caches.open('vot-offline-audio-v1')).put(GH, { blob: async () => new NodeBlob([bytes]) });
    return sw;
  }
  const body = async (res) => [...new Uint8Array(await res.arrayBuffer())];

  it('answers a range with a 206 cut from the saved bytes (Safari asks bytes=0-1 first)', async () => {
    const sw = await saved();
    const r = await fetchEvent(sw, ranged(LOCAL, 'bytes=0-1'));
    expect(r.status).toBe(206);
    expect(r.headers.get('Content-Range')).toBe('bytes 0-1/100');
    expect(r.headers.get('Content-Length')).toBe('2');
    expect(r.headers.get('Accept-Ranges')).toBe('bytes');
    expect(await body(r)).toEqual([0, 1]);
    const open = await fetchEvent(sw, ranged(LOCAL, 'bytes=98-'));
    expect(open.headers.get('Content-Range')).toBe('bytes 98-99/100');
    expect(await body(open)).toEqual([98, 99]);
    const suffix = await fetchEvent(sw, ranged(LOCAL, 'bytes=-3'));
    expect(await body(suffix)).toEqual([97, 98, 99]);
    const past = await fetchEvent(sw, ranged(LOCAL, 'bytes=50-500'));
    expect(past.headers.get('Content-Range')).toBe('bytes 50-99/100');
  });

  it('answers no range with the whole file, and an impossible range with 416', async () => {
    const sw = await saved();
    const whole = await fetchEvent(sw, getReq(LOCAL, 'no-cors'));
    expect(whole.status).toBe(200);
    expect(whole.headers.get('Content-Length')).toBe('100');
    expect((await body(whole)).length).toBe(100);
    const bad = await fetchEvent(sw, ranged(LOCAL, 'bytes=100-'));
    expect(bad.status).toBe(416);
    expect(bad.headers.get('Content-Range')).toBe('bytes */100');
  });

  it('a recording not saved (removed while it played) redirects to the release itself', async () => {
    const sw = bootSW();
    const r = await fetchEvent(sw, ranged('https://app.test/app/offline-audio/audio-v1/gone.mp3', 'bytes=0-'));
    expect(r.status).toBe(302);
    expect(r.headers.get('Location')).toBe('https://github.com/VOTReader/votreader-assets/releases/download/audio-v1/gone.mp3');
  });

  it('streaming is untouched: the release URL itself passes straight to the network', () => {
    const sw = bootSW();
    expect(fetchEvent(sw, getReq(GH, 'no-cors'))).toBeUndefined();
    expect(fetchEvent(sw, getReq('https://audio.votreader.workers.dev/audio-v1/abc.mp3'))).toBeUndefined();
  });

  it('activate never deletes the reader\u2019s saved recordings', async () => {
    const sw = bootSW();
    await (await sw.caches.open('vot-offline-audio-v1')).put(GH, { blob: async () => new NodeBlob([bytes]) });
    await install(sw);
    await activate(sw);
    expect(await sw.caches.keys()).toContain('vot-offline-audio-v1');
  });
});

describe('service-worker — the meaning search’s files, kept (path to 500, 2026-10-05)', () => {
  const MODEL = 'https://app.test/app/semantic/bge-small-en-v1.5-int8.onnx';
  const MAN = 'https://app.test/app/semantic/manifest.json';
  const net = (calls) => async (req, _install, init) => {
    calls.push([req.url, init && init.cache]);
    return { ok: true, status: 200, redirected: false, body: 'net:' + req.url, clone() { return { ok: true, body: 'stored:' + req.url }; } };
  };

  it('a file is fetched once, stored, and answered from the store after', async () => {
    const calls = [];
    const sw = bootSW({ fetchImpl: net(calls) });
    const first = await fetchEvent(sw, getReq(MODEL));
    expect(first.body).toBe('net:' + MODEL);
    const again = await fetchEvent(sw, getReq(MODEL));
    expect(again.body).toBe('stored:' + MODEL);
    expect(calls.map((c) => c[0])).toEqual([MODEL]);
    expect(await sw.caches.keys()).toContain('vot-semantic-v1');
  });

  it('the manifest asks the network first, and answers from the store offline', async () => {
    const calls = [];
    let online = true;
    const sw = bootSW({ fetchImpl: async (req, i, init) => { if (!online) throw new Error('offline'); return net(calls)(req, i, init); } });
    await fetchEvent(sw, getReq(MAN));
    await fetchEvent(sw, getReq(MAN));
    expect(calls.filter((c) => c[0] === MAN).length).toBe(2);
    expect(calls[0][1]).toBe('no-cache');
    online = false;
    expect((await fetchEvent(sw, getReq(MAN))).body).toBe('stored:' + MAN);
    expect((await fetchEvent(sw, getReq('https://app.test/app/semantic/units-00000000.bin'))).status).toBe(503);
  });

  it('a redirected answer (a captive portal) is passed on, never stored', async () => {
    const sw = bootSW({ fetchImpl: async (req) => ({ ok: true, status: 200, redirected: true, body: 'portal', clone() { return { body: 'portal' }; } }) });
    await fetchEvent(sw, getReq(MODEL));
    expect(await (await sw.caches.open('vot-semantic-v1')).match(MODEL)).toBeUndefined();
  });

  // sweep W35 (2026-10-13): a store that refused the copy (full storage, common on iOS) turned the good download into
  // a 503, and the page's meaning search failed for the session.
  it('a full store keeps the download: the page gets the file, only the copy is lost', async () => {
    const calls = [];
    const sw = bootSW({ fetchImpl: net(calls) });
    const store = await sw.caches.open('vot-semantic-v1');
    store.put = async () => { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; };
    const got = await fetchEvent(sw, getReq(MODEL));
    expect(got.status).toBe(200);
    expect(got.body).toBe('net:' + MODEL);
    expect((await fetchEvent(sw, getReq(MAN))).body).toBe('net:' + MAN);
  });

  /* web-platform-n1 (audit 2026-11-23): the worker stored the whole file before answering, so on a link under about
     7 Mbps the page got no headers inside semantic.js's 45 s stall limit, gave up, and a second download started. */
  it('the page gets the answer before the copy is stored', async () => {
    const sw = bootSW({ fetchImpl: net([]) });
    const store = await sw.caches.open('vot-semantic-v1');
    store.put = () => new Promise(() => {});        // a body that never ends: the copy never finishes
    const waited = [];
    let p;
    sw.handlers.fetch({ request: getReq(MODEL), respondWith: (x) => { p = x; }, waitUntil: (w) => { waited.push(w); } });
    const got = await Promise.race([p, new Promise((res) => setTimeout(() => res('held'), 200))]);
    expect(got.body).toBe('net:' + MODEL);
    expect(waited).toHaveLength(1);                 // the worker stays up for the copy
  });

  it('two asks at once make one download: the second is answered from the first one’s copy', async () => {
    const calls = [];
    const sw = bootSW({ fetchImpl: net(calls) });
    const store = await sw.caches.open('vot-semantic-v1');
    const put = store.put.bind(store);
    let release;
    const gate = new Promise((res) => { release = res; });
    store.put = async (req, res) => { await gate; return put(req, res); };
    const one = fetchEvent(sw, getReq(MODEL));
    const two = fetchEvent(sw, getReq(MODEL));
    expect((await one).body).toBe('net:' + MODEL);
    release();
    expect((await two).body).toBe('stored:' + MODEL);
    expect(calls.filter((c) => c[0] === MODEL)).toHaveLength(1);
  });

  it('a download that fails lets the next ask try again', async () => {
    let n = 0;
    const sw = bootSW({ fetchImpl: async (req) => { n++; if (n === 1) throw new Error('offline'); return { ok: true, status: 200, redirected: false, body: 'net', clone() { return { body: 'stored' }; } }; } });
    expect((await fetchEvent(sw, getReq(MODEL))).status).toBe(503);
    expect((await fetchEvent(sw, getReq(MODEL))).body).toBe('net');
  });

  /* WHAT HE TAPS COMES FIRST (2026-12-31): on a line of 0.8 Mbit/s a letter was silent 70 s after his tap beside these files. */
  describe('while something he asked for needs the line', () => {
    const FILE = Uint8Array.from({ length: 4000 }, (_, i) => i % 251);
    /** A line that sends FILE 100 bytes every 100 ms until its ask is cut. `answers`: how it takes an ask for the rest. */
    function slowLine(answers = 'part') {
      const asks = [];
      const impl = async (req, _install, init = {}) => {
        const url = typeof req === 'string' ? req : req.url;
        if (!url.includes('/semantic/')) return new Promise((res) => { asks.push({ url, res }); });
        const from = Number((/bytes=(\d+)-/.exec((init.headers || {}).Range || '') || [])[1] || 0);
        const ask = { url, from, cut: false };
        asks.push(ask);
        let at = answers === 'part' ? from : 0;
        const body = new ReadableStream({
          start(c) {
            const t = setInterval(() => {
              if (init.signal.aborted) { ask.cut = true; clearInterval(t); c.error(new DOMException('cut', 'AbortError')); return; }
              c.enqueue(FILE.slice(at, at += 100));
              if (at >= FILE.length) { clearInterval(t); c.close(); }
            }, 100);
          },
        });
        const part = from && answers !== 'whole';
        const headers = part ? { 'Content-Range': 'bytes ' + from + '-3999/4000', ...(answers === 'packed' ? { 'Content-Encoding': 'gzip' } : {}) } : { 'Content-Type': 'application/wasm' };
        return new Response(body, { status: part ? 206 : 200, headers });
      };
      return { asks, impl };
    }
    /** The bytes a page has got of an answer so far. */
    function reading(res) {
      const r = { bytes: [], done: false, failed: false };
      (async () => { const rd = res.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) { r.done = true; return; } r.bytes.push(...value); } })().catch(() => { r.failed = true; });
      return r;
    }
    const hold = (sw) => sw.handlers.message({ data: { type: 'HOLD_OFFLINE' } });
    const run = (ms) => vi.advanceTimersByTimeAsync(ms);
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    for (const answers of ['part', 'whole', 'packed']) {
      it('the file is cut and goes on after, every byte once (the server answers with ' + answers + ')', async () => {
        const line = slowLine(answers);
        const sw = bootSW({ fetchImpl: line.impl });
        const p = fetchEvent(sw, getReq(MODEL));
        await run(1000);
        const page = reading(await p);
        expect(sw.postedMessages, 'the page is asked whether a recording needs the line').toContainEqual({ type: 'LINE' });
        hold(sw);
        await run(600);
        expect(line.asks.map((a) => a.cut)).toEqual([true]);
        const had = page.bytes.length;
        expect(had).toBeGreaterThan(0);
        await run(2000);
        expect([line.asks.length, page.bytes.length]).toEqual([1, had]);
        await run(20000);
        expect(line.asks[1].from).toBeGreaterThan(had - 1);
        expect(page.done).toBe(true);
        expect(page.bytes).toEqual([...FILE]);
        expect(new Uint8Array(await (await (await sw.caches.open('vot-semantic-v1')).match(MODEL)).arrayBuffer())).toEqual(FILE);
      });
    }

    it('another Bible he chose goes first too, and one that never comes holds it a minute, no longer', async () => {
      const line = slowLine();
      const sw = bootSW({ fetchImpl: line.impl });
      const p = fetchEvent(sw, getReq(MODEL));
      await run(1000);
      const page = reading(await p);
      void fetchEvent(sw, getReq('https://app.test/app/src/data/bible-kjv.js'));
      await run(600);
      expect(line.asks[0].cut).toBe(true);
      const had = page.bytes.length;
      await run(50000);
      expect(page.bytes.length, 'a byte now and then: the page gives a silent file up after 45 s').toBe(had + 2);
      expect(line.asks.filter((a) => a.from)).toEqual([]);
      await run(30000);
      expect(page.bytes).toEqual([...FILE]);
    });

    it('asked for while the line is taken, it waits before its first byte', async () => {
      const line = slowLine();
      const sw = bootSW({ fetchImpl: line.impl });
      hold(sw);
      void fetchEvent(sw, getReq(MODEL));
      await run(2500);
      expect(line.asks).toEqual([]);
      await run(1000);
      expect(line.asks).toHaveLength(1);
    });

    it('the signal gone when it would go on: a failed download, nothing kept, and the next ask tries again', async () => {
      const line = slowLine();
      let gone = false;
      const sw = bootSW({ fetchImpl: (...a) => (gone ? Promise.reject(new TypeError('Failed to fetch')) : line.impl(...a)) });
      const store = await sw.caches.open('vot-semantic-v1');
      const put = store.put.bind(store);
      store.put = async (req, res) => put(req, new Response(await res.arrayBuffer()));   // as a browser's: a body that breaks off is not kept
      const p = fetchEvent(sw, getReq(MODEL));
      await run(1000);
      const page = reading(await p);
      gone = true;
      hold(sw);
      await run(5000);
      expect([page.done, page.failed]).toEqual([false, true]);
      expect(await (await sw.caches.open('vot-semantic-v1')).match(MODEL)).toBeUndefined();
      gone = false;
      const again = fetchEvent(sw, getReq(MODEL));
      await run(500);
      expect((await again).status).toBe(200);
    });
  });

  it('activate never deletes them', async () => {
    const sw = bootSW();
    await (await sw.caches.open('vot-semantic-v1')).put(MODEL, { body: 'kept' });
    await install(sw);
    await activate(sw);
    expect(await sw.caches.keys()).toContain('vot-semantic-v1');
  });
});

/* B5 (2026-09-22): an incomplete offline install is visible and repairable.
   The page asks CHECK_OFFLINE and gets the truth read back from the caches;
   REPAIR_OFFLINE refetches ONLY what is missing and reports complete only when
   the caches really hold every file. */
describe('service-worker offline library — status and repair (B5)', () => {
  /** Send a message the way a page does (MessageChannel port) and await the reply. */
  async function ask(sw, type) {
    let reply;
    let work;
    sw.handlers.message({
      data: { type },
      ports: [{ postMessage: (m) => { reply = m; } }],
      waitUntil: (p) => { work = p; },
    });
    expect(work, type + ' must keep the worker alive with waitUntil').toBeTruthy();
    await work;
    return reply;
  }

  it('a clean install reports the offline library complete', async () => {
    const sw = bootSW();
    await install(sw);
    const status = await ask(sw, 'CHECK_OFFLINE');
    expect(status.type).toBe('OFFLINE_STATUS');
    expect(status.complete).toBe(true);
    expect(status.missing).toEqual([]);
    expect(status.total).toBeGreaterThan(10);
  });

  it('reports exactly the files a failed install left out, read from the caches', async () => {
    const sw = bootSW({ fail: ['./dist/bundle-a-bible.js', './src/data/bible-studies.js'] });
    await install(sw);
    const status = await ask(sw, 'CHECK_OFFLINE');
    expect(status.complete).toBe(false);
    expect([...status.missing].sort()).toEqual(['./dist/bundle-a-bible.js', './src/data/bible-studies.js']);
  });

  it('counts a best-effort CORE asset the install skipped as missing too', async () => {
    const skipped = './dist/bundle-w.js';
    const sw = bootSW({ fail: [skipped] });
    await install(sw);
    const status = await ask(sw, 'CHECK_OFFLINE');
    expect(status.missing).toEqual([skipped]);
  });

  it('REPAIR_OFFLINE refetches only the missing files, then reports complete', async () => {
    const fail = ['./dist/bundle-a-bible.js', './dist/bundle-w.js'];
    const sw = bootSW({ fail });
    await install(sw);
    const before = new Map(sw.attempts);
    fail.length = 0;                     // the connection is back
    const status = await ask(sw, 'REPAIR_OFFLINE');
    expect(status.complete).toBe(true);
    expect(status.missing).toEqual([]);
    const refetched = [...sw.attempts].filter(([url, n]) => n !== (before.get(url) || 0)).map(([url]) => url).sort();
    expect(refetched).toEqual(['./dist/bundle-a-bible.js', './dist/bundle-w.js']);
  });

  it('HOLD_OFFLINE while an update installs: it begins no further file for three seconds, then installs whole (12-24)', async () => {
    const sw = bootSW();
    vi.useFakeTimers();
    try {
      const done = install(sw);
      sw.handlers.message({ data: { type: 'HOLD_OFFLINE' }, ports: [] });
      await vi.advanceTimersByTimeAsync(2400);
      expect(sw.attempts.size, 'the four it had begun').toBeLessThanOrEqual(4);
      await vi.advanceTimersByTimeAsync(1200);
      await done;
      expect(sw.attempts.size).toBeGreaterThan(30);
    } finally { vi.useRealTimers(); }
  });

  it('HOLD_OFFLINE: the repair begins no further file for three seconds, then goes on to the end (12-24)', async () => {
    const fail = ['./dist/bundle-a-bible.js', './dist/bundle-w.js'];
    const sw = bootSW({ fail });
    await install(sw);
    const before = sw.attempts.get('./dist/bundle-a-bible.js') || 0;
    fail.length = 0;
    vi.useFakeTimers();
    try {
      sw.handlers.message({ data: { type: 'HOLD_OFFLINE' }, ports: [] });
      const status = ask(sw, 'REPAIR_OFFLINE');
      await vi.advanceTimersByTimeAsync(2400);
      expect(sw.attempts.get('./dist/bundle-a-bible.js') || 0).toBe(before);
      await vi.advanceTimersByTimeAsync(1200);
      expect((await status).complete).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  /* 12-23: a first install waited for the whole library, so the app did not open on a plane until all of it was in. */
  describe('the first install of all: the shell and the letters, and the rest behind the reader', () => {
    const LETTERS = './dist/bundle-a-vot.js';
    const BIBLE = './dist/bundle-a-bible.js';
    it('is done once the shell, the letters and the offline page are kept, and takes over', async () => {
      const sw = bootSW({ registration: {} });
      await install(sw);
      expect(sw.skipped.count).toBe(1);
      expect([...sw.attempts.keys()].filter((u) => !/^\.\/($|index\.html|dist\/(app\.min\.css|bundle-[abcd]\.js)$|fonts\/reading\/source-serif-4)/.test(u)).sort())
        .toEqual([LETTERS, './offline.html']);
      const status = await ask(sw, 'CHECK_OFFLINE');
      expect(status.complete).toBe(false);
      expect(status.missing).not.toContain(LETTERS);
      expect(status.missing).toContain(BIBLE);
    });
    it('the repair the page asks for brings the rest: the Bible first, nothing twice, nothing past the browser\'s own copy', async () => {
      const order = [];
      const reg = /** @type {any} */ ({});
      const sw = bootSW({ registration: reg, fetchImpl: (req, net) => { order.push(req.url + ' ' + req.cache); return net(req); } });
      await install(sw);
      reg.active = {};
      const kept = order.length;
      const status = await ask(sw, 'REPAIR_OFFLINE');
      expect(status.complete).toBe(true);
      expect(order[kept]).toBe(BIBLE + ' default');
      // (the interface face is a file of both libraries, the app's own and the reading fonts')
      expect([...sw.attempts].filter(([u, n]) => n > 1 && !/source-serif-4/.test(u))).toEqual([]);
    });
    it('letters that do not come do not cost the install; the repair fetches them before all else', async () => {
      const fail = [LETTERS];
      const order = [];
      const sw = bootSW({ registration: {}, fail, fetchImpl: (req, net) => { order.push(req.url); return net(req); } });
      await install(sw);
      expect(sw.skipped.count).toBe(1);
      fail.length = 0;
      const kept = order.length;
      expect((await ask(sw, 'REPAIR_OFFLINE')).complete).toBe(true);
      expect(order[kept]).toBe(LETTERS);
    });
    it('the reader opens the Bible while it is on its way: he waits for that copy, no second download', async () => {
      let let_go = () => {};
      const held = new Promise((r) => { let_go = () => r(undefined); });
      const reg = /** @type {any} */ ({});
      const sw = bootSW({
        registration: reg, resolveKeys: true, scriptPath: '/service-worker.js',
        fetchImpl: async (req, net) => { if (/bundle-a-bible/.test(req.url)) await held; return net(req); },
      });
      await install(sw);
      reg.active = {};
      const repair = ask(sw, 'REPAIR_OFFLINE');
      await vi.waitFor(() => expect(sw.caches.map.size).toBeGreaterThan(1));
      await new Promise((r) => setTimeout(r, 20));
      const page = fetchEvent(sw, getReq('https://app.test/dist/bundle-a-bible.js', 'no-cors'));
      let_go();
      expect((await page).ok).toBe(true);
      expect((await repair).complete).toBe(true);
      expect(sw.attempts.get(BIBLE)).toBe(1);
      expect(sw.attempts.get('https://app.test/dist/bundle-a-bible.js')).toBeUndefined();
    });
  });

  it('two repairs at once share one download (refuter LOW, 2026-09-22): each missing file is fetched once', async () => {
    const fail = ['./dist/bundle-a-bible.js'];
    const sw = bootSW({ fail });
    await install(sw);
    const before = sw.attempts.get('./dist/bundle-a-bible.js') || 0;
    fail.length = 0;
    const [a, b] = await Promise.all([ask(sw, 'REPAIR_OFFLINE'), ask(sw, 'REPAIR_OFFLINE')]);
    expect(a.complete).toBe(true);
    expect(b.complete).toBe(true);
    expect((sw.attempts.get('./dist/bundle-a-bible.js') || 0) - before).toBe(1);
  });

  it('a repair that fails again stays incomplete: never a false "complete"', async () => {
    const sw = bootSW({ fail: ['./src/data/scripture-web-data.js'] });
    await install(sw);
    const status = await ask(sw, 'REPAIR_OFFLINE');
    expect(status.complete).toBe(false);
    expect(status.missing).toEqual(['./src/data/scripture-web-data.js']);
  });

  it('after a repair, a passage never opened before opens offline (no 503)', async () => {
    const fail = ['./dist/bundle-a-vot.js'];
    let offline = false;
    const sw = bootSW({
      fail,
      resolveKeys: true,   // a real Cache resolves './x' against the worker's origin
      fetchImpl: async (req) => {
        if (offline) throw new TypeError('Failed to fetch');
        const url = typeof req === 'string' ? req : req.url;
        if (fail.includes(url)) return { ok: false, status: 404 };
        const bytes = realBytes(url);
        const clone = bytes
          ? { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
          : { body: url };
        return { ok: true, status: 200, body: url, clone: () => clone };
      },
    });
    await install(sw);
    expect((await ask(sw, 'CHECK_OFFLINE')).missing).toEqual(['./dist/bundle-a-vot.js']);
    fail.length = 0;                     // the connection is back
    expect((await ask(sw, 'REPAIR_OFFLINE')).complete).toBe(true);
    offline = true;                      // and gone again, before the reader ever opened it
    const res = await fetchEvent(sw, getReq('https://app.test/dist/bundle-a-vot.js'));
    expect(res.status).not.toBe(503);
    expect(res.body).toBe('./dist/bundle-a-vot.js');
  });
});

/* THIS BUILD'S CODE AND TIMINGS, NEVER ANOTHER'S (sweep W27, 2026-10-13). A file this worker's buckets lack went to
   the network and was served, and corpus files were kept, with no check of their bytes: right after a deploy the
   network holds the NEXT build, so another build's code could run inside this page and another generation's
   timings could be kept under this one's name; offline, an older library's timings painted over a new recording.
   Every file the build names a hash for (ASSET_INTEGRITY, ASSET_REVISIONS) is served from the network only when
   its bytes are this build's; a mismatch is never kept, and the worker looks for its update at once. */
describe('service-worker — this build\'s code and timings only (W27)', () => {
  const BW = './dist/bundle-w.js';
  const BW_URL = 'https://app.test/dist/bundle-w.js';
  const TIMINGS = './src/data/audio-sync.js';
  const TIMINGS_URL = 'https://app.test/src/data/audio-sync.js';
  const KJV = './src/data/bible-kjv.js';
  const KJV_URL = 'https://app.test/src/data/bible-kjv.js';
  const updates = () => { const reg = { count: 0, update: async () => { reg.count += 1; } }; return reg; };

  it('a code file this build lacks: another build\'s bytes from the network answer 503, are never kept, and the worker looks for its update', async () => {
    const registration = updates();
    const sw = bootSW({ fail: [BW], resolveKeys: true, registration, fetchImpl: async (r, inst) => (r.url === BW_URL ? bytesResp(otherBuildBytes(BW)) : inst(r)) });
    await install(sw);
    await activate(sw);
    const res = await fetchEvent(sw, getReq(BW_URL));
    expect(res.status).toBe(503);
    expect(await (await sw.caches.open(CURRENT_CORE)).match(BW)).toBeFalsy();
    expect(registration.count).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(sw.postedMessages.filter((m) => m && m.type === 'ANOTHER_BUILD').length, 'the pages are told (up1)').toBe(1);
  });

  it('a code file this build lacks: its own bytes from the network are served and kept', async () => {
    const net = bytesResp(realBytes(BW));
    const sw = bootSW({ fail: [BW], resolveKeys: true, fetchImpl: async (r, inst) => (r.url === BW_URL ? net : inst(r)) });
    await install(sw);
    const res = await fetchEvent(sw, getReq(BW_URL));
    expect(res).toBe(net);
    expect(await (await sw.caches.open(CURRENT_CORE)).match(BW)).toBeTruthy();
  });

  /* h1104-19: a picture, icon or UI font the install's best-effort pass missed (the signal dropped) was fetched from
     the network every time it showed and never kept, because only ASSET_INTEGRITY files were kept on use: the reader
     saw it online and lost it offline, and the offline library stayed incomplete until someone tapped Retry. */
  /** A response whose clone is a whole response too (status and all), as a real one's is. */
  const clonable = (bytes) => ({ ...bytesResp(bytes), clone: () => clonable(bytes) });
  it('a picture or UI font the install missed is kept the first time it loads online, so it shows offline too', async () => {
    const GLYPHS = './fonts/vot-glyphs.woff2';
    const GLYPHS_URL = 'https://app.test/fonts/vot-glyphs.woff2';
    let online = true;
    const sw = bootSW({ fail: [GLYPHS], resolveKeys: true, fetchImpl: async (r, inst) => {
      if (!online) throw new TypeError('Failed to fetch');
      return r.url === GLYPHS_URL ? clonable(realBytes(GLYPHS)) : inst(r);
    } });
    await install(sw);
    await activate(sw);
    expect(await (await sw.caches.open(CURRENT_CORE)).match(GLYPHS), 'the install missed it').toBeFalsy();
    expect((await fetchEvent(sw, getReq(GLYPHS_URL))).status).toBe(200);
    expect(await (await sw.caches.open(CURRENT_CORE)).match(GLYPHS), 'kept on use').toBeTruthy();
    online = false;
    const res = await fetchEvent(sw, getReq(GLYPHS_URL));
    expect(res.status).toBe(200);
    expect(await startsWith(res, realBytes(GLYPHS))).toBe(true);
  });

  it('a picture whose bytes are another build\'s is shown but never kept under this build\'s name', async () => {
    const PIC = './study-cover-lamb.jpg';
    const PIC_URL = 'https://app.test/study-cover-lamb.jpg';
    const sw = bootSW({ fail: [PIC], resolveKeys: true, fetchImpl: async (r, inst) => (r.url === PIC_URL ? bytesResp(otherBuildBytes(PIC)) : inst(r)) });
    await install(sw);
    const res = await fetchEvent(sw, getReq(PIC_URL));
    expect(res.status).toBe(200);
    expect(await (await sw.caches.open(CURRENT_CORE)).match(PIC)).toBeFalsy();
  });

  it('online, a share link with a query (?p=) boots the cached shell, not the network\'s (another build after a deploy)', async () => {
    const net = [];
    const sw = bootSW({ resolveKeys: true, fetchImpl: async (r, inst) => { if (/^https:/.test(r.url)) net.push(r.url); return inst(r); } });
    await install(sw);
    const res = await fetchEvent(sw, { url: 'https://app.test/?p=abc', method: 'GET', mode: 'navigate' });
    expect(net).toEqual([]);
    expect(res).toBe(await (await sw.caches.open(CURRENT_CORE)).match('./'));
  });

  it('online, another build\'s timings are refused (503) and never kept', async () => {
    const registration = updates();
    const sw = bootSW({ resolveKeys: true, registration, fetchImpl: async () => bytesResp(otherBuildBytes(TIMINGS)) });
    const res = await fetchEvent(sw, getReq(TIMINGS_URL));
    expect(res.status).toBe(503);
    expect(await (await sw.caches.open(CURRENT_CORPUS)).match(TIMINGS)).toBeFalsy();
    expect(registration.count).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(sw.postedMessages.filter((m) => m && m.type === 'ANOTHER_BUILD').length, 'the pages are told (up1)').toBe(1);
  });

  it('online, another build\'s corpus text is served for now, never kept, and marked for search', async () => {
    const registration = updates();
    const sw = bootSW({ resolveKeys: true, registration, fetchImpl: async () => bytesResp(otherBuildBytes(KJV)) });
    const res = await fetchEvent(sw, getReq(KJV_URL));
    expect(res.status).toBe(200);
    expect(await startsWith(res, otherBuildBytes(KJV))).toBe(true);
    expect(await otherCorpusAfter(res, otherBuildBytes(KJV).length)).toEqual([KJV]);
    expect(await (await sw.caches.open(CURRENT_CORPUS)).match(KJV)).toBeFalsy();
    expect(registration.count).toBe(1);
    await new Promise((r) => setTimeout(r, 0));
    expect(sw.postedMessages.filter((m) => m && m.type === 'ANOTHER_BUILD').length, 'text that loaded tells nobody: the reader is reading it (up1 r2)').toBe(0);
  });

  it('this build\'s own corpus bytes carry no mark', async () => {
    const sw = bootSW({ resolveKeys: true, fetchImpl: async () => bytesResp(realBytes(KJV)) });
    const res = await fetchEvent(sw, getReq(KJV_URL));
    expect(await otherCorpusAfter(res, realBytes(KJV).length)).toBeUndefined();
    expect(await (await sw.caches.open(CURRENT_CORPUS)).match(KJV)).toBeTruthy();
  });

  it('offline, an older library\'s timings are served only when they are this build\'s bytes', async () => {
    const offline = async () => { throw new TypeError('Failed to fetch'); };
    const changed = bootSW({ resolveKeys: true, fetchImpl: offline });
    await (await changed.caches.open('vot-corpus-OLD')).put(TIMINGS, bytesResp(otherBuildBytes(TIMINGS)));
    await changed.caches.open(CURRENT_CORPUS);
    expect((await fetchEvent(changed, getReq(TIMINGS_URL))).status, 'old timings over a new recording').toBe(503);

    const same = bootSW({ resolveKeys: true, fetchImpl: offline });
    await (await same.caches.open('vot-corpus-OLD')).put(TIMINGS, bytesResp(realBytes(TIMINGS)));
    await same.caches.open(CURRENT_CORPUS);
    const res = await fetchEvent(same, getReq(TIMINGS_URL));
    expect(res.status).toBe(200);
    expect(await startsWith(res, realBytes(TIMINGS))).toBe(true);
    expect(await (await same.caches.open(CURRENT_CORPUS)).match(TIMINGS), 'and carried into this build\'s bucket').toBeTruthy();
  });

  it('install: a corpus file whose bytes are another build\'s is fetched once more, then left out and reported', async () => {
    const answers = './src/data/answers.js';
    const sw = bootSW({ corrupt: [answers] });
    await install(sw);
    expect(sw.attempts.get(answers)).toBe(2);
    expect(await (await sw.caches.open(CURRENT_CORPUS)).match(answers)).toBeFalsy();
    const incomplete = sw.postedMessages.find((m) => m.type === 'PRECACHE_INCOMPLETE');
    expect(incomplete && incomplete.urls).toContain(answers);
  });

  it('a repair never keeps another build\'s corpus bytes either', async () => {
    const answers = './src/data/answers.js';
    const fail = [answers];
    const corrupt = [];
    const sw = bootSW({ fail, corrupt });
    await install(sw);
    fail.length = 0;
    corrupt.push(answers);
    let reply;
    let work;
    sw.handlers.message({ data: { type: 'REPAIR_OFFLINE' }, ports: [{ postMessage: (m) => { reply = m; } }], waitUntil: (p) => { work = p; } });
    await work;
    expect(reply.complete).toBe(false);
    expect(reply.missing).toEqual([answers]);
  });
});

describe('service-worker song-votes sync and metered thumb warm', () => {
  it('closes votreader IDB before network fetch, reassembles chunked outbox, passes AbortSignal, and cleans stale chunks', async () => {
    const idbFactory = new IDBFactory();
    const prevIdb = globalThis.indexedDB;
    const prevRange = globalThis.IDBKeyRange;
    globalThis.indexedDB = idbFactory;
    globalThis.IDBKeyRange = FakeIDBKeyRange;
    try {
      const db = await new Promise((resolve, reject) => {
        const req = idbFactory.open('votreader', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('meta');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const outbox = {
        aaaaaaaaaaaa: { install: 'i'.repeat(16), song: 'aaaaaaaaaaaa', v: 1, at: Date.now() },
        bbbbbbbbbbbb: { install: 'i'.repeat(16), song: 'bbbbbbbbbbbb', v: 0, at: Date.now() + 1 },
      };
      const json = JSON.stringify(outbox);
      const mid = Math.ceil(json.length / 2);
      await new Promise((resolve, reject) => {
        const tx = db.transaction('meta', 'readwrite');
        const st = tx.objectStore('meta');
        st.put(json.slice(0, mid), 'song-votes-outbox#chunk:g1:00000');
        st.put(json.slice(mid), 'song-votes-outbox#chunk:g1:00001');
        st.put({ __votChunks: 1, gen: 'g1', n: 2, len: json.length }, 'song-votes-outbox');
        tx.oncomplete = () => resolve(undefined);
        tx.onerror = () => reject(tx.error);
      });
      db.close();

      let closedBeforeFetch = false;
      const origOpen = idbFactory.open.bind(idbFactory);
      let openCount = 0;
      let closeCount = 0;
      idbFactory.open = (...args) => {
        const req = origOpen(...args);
        const origSuccess = req.onsuccess;
        Object.defineProperty(req, 'onsuccess', {
          configurable: true,
          set(fn) {
            const wrapped = (ev) => {
              const opened = req.result;
              openCount++;
              const origClose = opened.close.bind(opened);
              opened.close = () => { closeCount++; return origClose(); };
              fn(ev);
            };
            Object.defineProperty(req, '_onsuc', { value: wrapped, configurable: true });
            origSuccess;
          },
          get() { return req._onsuc; },
        });
        return req;
      };
      const origOpenSimple = origOpen;
      idbFactory.open = (...args) => {
        const req = origOpenSimple(...args);
        openCount++;
        req.addEventListener('success', () => {
          const opened = req.result;
          const origClose = opened.close.bind(opened);
          opened.close = () => { closeCount++; return origClose(); };
        });
        return req;
      };

      const fetchSignals = [];
      const sw = bootSW({
        fetchImpl: async (url, _inst, init) => {
          if (String(url).includes('/v1/vote')) {
            closedBeforeFetch = closeCount >= openCount;
            fetchSignals.push(Boolean(init && init.signal));
            return { ok: true, status: 204 };
          }
          return { ok: true, status: 200 };
        },
      });
      let work;
      sw.handlers.sync({ tag: 'song-votes', waitUntil: (p) => { work = p; } });
      await work;
      expect(closedBeforeFetch).toBe(true);
      expect(fetchSignals).toEqual([true, true]);

      const checkDb = await new Promise((resolve) => {
        const r = origOpenSimple('votreader', 1);
        r.onsuccess = () => resolve(r.result);
      });
      const keys = await new Promise((resolve) => {
        const tx = checkDb.transaction('meta', 'readonly');
        const kr = tx.objectStore('meta').getAllKeys();
        kr.onsuccess = () => resolve(kr.result);
      });
      const remaining = await new Promise((resolve) => {
        const tx = checkDb.transaction('meta', 'readonly');
        const gr = tx.objectStore('meta').get('song-votes-outbox');
        gr.onsuccess = () => resolve(gr.result);
      });
      checkDb.close();
      expect(remaining).toEqual({});
      expect(keys.filter((k) => String(k).includes('#chunk:'))).toEqual([]);
    } finally {
      globalThis.indexedDB = prevIdb;
      globalThis.IDBKeyRange = prevRange;
    }
  });

  it('runSongThumbWarm stops fetching when connection switches to metered mid-loop', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const CAT = 'https://app.test/songs/catalog.json';
      const ids = Array.from({ length: 12 }, (_, i) => String(i).padStart(12, 'a'));
      const connection = { type: 'wifi', saveData: false };
      const fetched = [];
      const sw = bootSW({
        connection,
        fetchImpl: async (r) => {
          const u = typeof r === 'string' ? r : r.url;
          if (u === CAT) return { ok: true, redirected: false, clone: () => ({ json: async () => ({ songs: ids.map((id) => ({ id })) }) }) };
          fetched.push(u);
          if (fetched.length >= 2) connection.saveData = true;
          return { ok: true, redirected: false, body: u };
        },
      });
      const waited = [];
      let p;
      sw.handlers.fetch({ request: getReq(CAT), respondWith: (x) => { p = x; }, waitUntil: (w) => { waited.push(w); } });
      await p;
      await vi.advanceTimersByTimeAsync(20000);
      for (let n = -1; n !== waited.length;) { n = waited.length; await Promise.all(waited); }
      expect(fetched.length).toBeLessThan(ids.length);
    } finally {
      vi.useRealTimers();
    }
  });
});
