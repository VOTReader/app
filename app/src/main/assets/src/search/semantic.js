/* ═══════════════════════════════════════════════════════════════════════
src/search/semantic.js: search by meaning, with a model on the device
═══════════════════════════════════════════════════════════════════════
A reader often remembers what a passage says, not its words. bge-small-en-v1.5, taught with these texts (int8 ONNX,
onnxruntime-web on wasm, one thread; docs/SEARCH-MAINTENANCE.md), makes a vector of the query, compared with one vector per
passage (semantic/units-<hash>.bin, built offline by tools/build-semantic.py from the same model file). No account, no key,
no network once the files are in: the APK bundles them, the PWA fetches them once and the service worker keeps them.
Until they are in, or on a device that cannot run them, the words answer alone: semanticDocs() gives null, nothing waits.

A passage ("unit") is a verse, three sentences of any other text, or a title; it names its document by unitKey and where it
starts in the document's indexed text, so a hit the meaning found can land on that passage.

THE MODEL RUNS ON THE SEARCH WORKER (worker-client.js) where a page can have one: a query would hold the page's thread. The
page asks for the best documents and gets them by unitKey. A worker that cannot load the model, or dies, hands it to this
thread for the rest of the session; one that cannot run a query is given up first, so the two never hold a copy each.
═══════════════════════════════════════════════════════════════════════ */

import { fetchFile } from './data-file.js';

const SEM_DIR = 'semantic/';
const CLS = 101;
const SEP = 102;
const UNK = 100;
const MAX_LEN = 64; // a query is a sentence or two; the model's own limit is 512
/** A file of the pack, fetched. @param {string} p @param {number} [stallMs] */
export const fetchSemanticFile = (p, stallMs) => fetchFile(io.url(p), stallMs);

/** @type {{url: (p: string) => string, load: (p: string) => Promise<ArrayBuffer>, importModule: (p: string) => Promise<any>, worker: () => any}} */
const io = {
  // bundle-d is a classic script: a path resolves against the page, never the bundle
  url: (p) => String(new URL(p, document.baseURI)),
  load: fetchSemanticFile,
  importModule: (p) => import(/* @vite-ignore */ io.url(p)),
  // the search worker the model runs on, which the page names (engine.js); null: this thread
  worker: () => null,
};

/** How the files are reached: the page's own base by default; node passes file loaders (the benchmark, tests). */
export function configureSemantic(/** @type {Partial<typeof io>} */ opts) {
  Object.assign(io, opts || {});
}

/** @type {'off'|'loading'|'ready'|'failed'} */
let status = 'off';
/** @type {Promise<boolean>|null} */
let starting = null;
/** @type {any} */ let session = null;
/** @type {any} */ let ort = null;
/** @type {Map<string, number>|null} */ let vocab = null;
/** @type {any} */ let man = null;
/* A search is compared with all 53,096 passages, 384 numbers each. nearest.wat does eight numbers at once, on whole numbers
(1.7 ms on a PC for 26): the passages stand in its memory from 0, the search after them, then one sum for each passage. */
const NEAREST_WASM = 'AGFzbQEAAAABBwFgA39/fwACCAEBZQFtAgABAwIBAAcFAQFmAAAKfwF9AgJ/AXsDQP0MAAAAAAAAAAAAAAAAAAAAACEFQQAhBANAIAUgA/0BAwAgACAEQQF0av0ABAD9ugH9rgEhBSADQQhqIQMgBEEIaiIEIAJJDQALIAEgBf0bACAF/RsBaiAF/RsCIAX9GwNqajYCACABQQRqIQEgAyAASQ0ACws=';
/** The passages' sums for a search's vector, and what one is to be divided by. @type {((v: Float32Array) => [Int32Array, number])|null} */ let sumsOf = null;
/** @type {Float32Array|null} */ let SCALE = null;
/** @type {Uint32Array|null} */ let KEY = null;
/** @type {Int32Array|null} */ let START = null;
/** @type {string|null} */ let failure = null;
/** Where the model is: on the search worker, or on this thread. */
/** @type {'worker'|'page'} */ let where = 'page';
/** The worker could not hold it: this thread does, for the session. */
let pageOnly = false;
/** What the pack is, as the thread that holds it says: its passages, and the subjects' weights (subjectIn). @type {{ units: number, subjects?: any }} */
let pack = { units: 0 };
/** The worker that holds the model; a worker started after it failed (worker-client.js) does not. @type {any} */
let onWorker = null;
/** The model runs one query at a time (nearest): the queue's tail. */
let inferChain = Promise.resolve();

export function semanticStatus() { return { status, failure, ...pack, where }; }

/* A failed start (a dropped download, a refused store) is tried again by the next one (an index build, a search past the wait),
after a wait that doubles from 30 s up to 10 min. A runtime that cannot make a session of files that all arrived is not asked
again. */
const RETRY_FIRST_MS = 30 * 1000;
const RETRY_MAX_MS = 10 * 60 * 1000;
let retryMs = 0;
let retryAt = 0;

/* A worker that goes quiet is given up: a start is waited for while the worker says it is alive (every 5 s, worker-ops.js),
however long the download; a query it has not answered in QUERY_WAIT_MS it will not. Either way this thread takes the model. */
const START_QUIET_MS = 30 * 1000;
const QUERY_WAIT_MS = 10 * 1000;

/* A search can come before the model, which starts when the page is idle: it runs on the words alone, and the screen waits here
to search again, starting nothing. */
/** @type {Array<(ok: boolean) => void>} */ let readyWaits = [];
/** Resolves true once meaning search is ready, false when its start failed; never starts it. A failed model is
*  only tried again behind a later search, which asks again, so nothing is held waiting on a start nobody made. */
export function semanticReady() {
  if (status === 'ready') return Promise.resolve(true);
  if (status === 'failed') return Promise.resolve(false);
  return new Promise((res) => { readyWaits.push(res); });
}
/** @param {boolean} ok */
function releaseWaits(ok) {
  const waits = readyWaits;
  readyWaits = [];
  for (const res of waits) res(ok);
}

const tooSoon = () => status === 'failed' && Date.now() < retryAt;
/** The start under way, or the one that came through: a failed one is forgotten, so it can be tried again. */
function started(/** @type {Promise<boolean>} */ run) {
  starting = run;
  void run.then((ok) => { if (!ok && starting === run) starting = null; });
  return run;
}

/** Load the model and the passage vectors where this page runs them, once: on the search worker, else on this thread.
 *  Resolves true when meaning search is ready. */
export function startSemantic() {
  const w = starting || tooSoon() || pageOnly ? null : io.worker();
  if (w) status = 'loading';
  const run = !w ? loadSemantic() : started(w.request('meaning-start', { base: io.url('') }, undefined, START_QUIET_MS).then((/** @type {any} */ r) => {
    if (!r.ok) throw new Error(r.failure || 'semantic: the worker could not load the model');
    where = 'worker';
    onWorker = w;
    failure = null;
    pack = { units: r.units || 0, subjects: r.subjects };
    status = 'ready';
    return true;
  }).catch(() => toPage()));
  void run.then(releaseWaits);
  return run;
}

/** Load the model and the passage vectors on this thread, once: all the search worker needs of a start. */
export function loadSemantic() {
  if (starting) return starting;
  if (tooSoon()) return Promise.resolve(false);
  status = 'loading';
  let arrived = false;
  return started((async () => {
    try {
      const [held, load] = await packHeld();
      const text = async (/** @type {string} */ f) => new TextDecoder().decode(await load(SEM_DIR + f));
      const [manText, words] = await Promise.all([held ? '' : text('manifest.json'), text('vocab.txt')]);
      man = held || JSON.parse(manText);
      vocab = new Map();
      words.split('\n').forEach((w, i) => { if (w) vocab.set(w, i); });
      const [unitsBuf, modelBuf] = await Promise.all([load(SEM_DIR + man.units), load(SEM_DIR + man.model)]);
      // stored bytes that are not the files the manifest names (a proxy, a cut-off download) are
      // dropped, so the next start fetches them again instead of failing on them for good
      const [unitsOk, modelOk] = await Promise.all([sha256(unitsBuf, man.unitsSha256), sha256(modelBuf, man.modelSha256)]);
      if (!unitsOk || !modelOk) {
        await forget([!unitsOk && man.units, !modelOk && man.model]);
        throw new Error('semantic: files differ');
      }
      const n = man.count;
      const d = man.dim;
      if (unitsBuf.byteLength !== n * d + n * 12) throw new Error('semantic: ' + man.units + ' size');
      const mem = new WebAssembly.Memory({ initial: Math.ceil((n * (d + 4) + d * 2) / 65536) });
      new Int8Array(mem.buffer).set(new Int8Array(unitsBuf, 0, n * d));
      const { exports } = (await WebAssembly.instantiate(Uint8Array.from(atob(NEAREST_WASM), (c) => c.charCodeAt(0)), { e: { m: mem } })).instance;
      const q = new Int16Array(mem.buffer, n * d, d);
      const sums = new Int32Array(mem.buffer, n * d + d * 2, n);
      sumsOf = (v) => {
        const f = 32767 / Math.max(...v.map(Math.abs));
        q.set(v.map((x) => x * f));
        /** @type {any} */ (exports).f(n * d, n * d + d * 2, d);
        return [sums, f];
      };
      const [scale, key, start] = [0, 1, 2].map((k) => unitsBuf.slice(n * (d + k * 4), n * (d + k * 4 + 4)));
      SCALE = new Float32Array(scale);
      KEY = new Uint32Array(key);
      START = new Int32Array(start);
      const ortDir = SEM_DIR + man.ort;
      ort = await io.importModule(ortDir + 'ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmBinary = await io.load(ortDir + 'ort-wasm-simd-threaded.wasm');
      ort.env.wasm.wasmPaths = { mjs: io.url(ortDir + 'ort-wasm-simd-threaded.mjs') };
      // the runtime imports this glue inside create(): read first, a failed download of it is a load that is tried again, not a
      // device that cannot run the model
      await io.load(ortDir + 'ort-wasm-simd-threaded.mjs');
      arrived = true;
      session = await ort.InferenceSession.create(new Uint8Array(modelBuf), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      pack = { units: n, subjects: man.subjects };
      status = 'ready';
      retryMs = 0;
      pruneStored();
      return true;
    } catch (e) {
      status = 'failed';
      failure = String((e && /** @type {any} */ (e).message) || e);
      session = null;
      retryMs = Math.min(RETRY_MAX_MS, retryMs ? retryMs * 2 : RETRY_FIRST_MS);
      retryAt = arrived ? Infinity : Date.now() + retryMs;
      return false;
    }
  })());
}

/** The worker could not load the model, or died: this thread loads it, from now on. Once: every search waiting on a quiet
*  worker comes here, and each would hold a copy of its own. */
function toPage() {
  if (pageOnly && starting) return starting;
  pageOnly = true;
  where = 'page';
  status = 'off';
  starting = null;
  return startSemantic();
}

/** True when the bytes are the ones named (no Web Crypto: trusted, as the APK's own assets are). */
async function sha256(/** @type {ArrayBuffer} */ buf, /** @type {string} */ want) {
  const subtle = typeof crypto !== 'undefined' && crypto.subtle;
  if (!subtle || !want) return true;
  const h = new Uint8Array(await subtle.digest('SHA-256', buf));
  let hex = '';
  for (const b of h) hex += b.toString(16).padStart(2, '0');
  return hex === want;
}

/** The service worker's stored copy of the meaning files, for the page or the search worker (throws where there is none). */
const storedCache = () => caches.open('vot-semantic-v1');

/** The manifest of the pack last started, beside the service worker's copy of the server's. */
const HELD = 'manifest-held.json';
const at = (/** @type {string} */ f) => io.url(SEM_DIR + f);
/** @returns {Promise<any>} */
const manifestIn = async (/** @type {Cache} */ c, /** @type {string} */ name) => { const r = await c.match(at(name)); return r && r.json(); };

/* The pack this device holds goes on. An update of the app can name a new pack, the model with it (~55 MB): the one kept starts
as it is and asks the network nothing. The new one comes behind it on Wi-Fi (sw-register.js warmMeaningFiles) and starts with
the next open, once all of it is in. */
/** @returns {Promise<[any, typeof io.load]>} its manifest (null: none) and what reads its files */
async function packHeld() {
  try {
    const c = await storedCache();
    for (const name of ['manifest.json', HELD]) {
      const m = await manifestIn(c, name);
      // read from the store itself: the server has only the new pack's files
      if (m && (await Promise.all(m.files.map((/** @type {string} */ f) => c.match(at(f))))).every(Boolean)) return [m, async (/** @type {string} */ p) => /** @type {Response} */ (await c.match(io.url(p))).arrayBuffer()];
    }
  } catch { /* no store to read: the files are asked for as on a first visit */ }
  return [null, io.load];
}

/** A whole pack is kept on this device, so a start downloads nothing. */
export async function semanticStored() { return !!(await packHeld())[0]; }

/** Drop stored files by name (bad bytes). */
async function forget(/** @type {Array<string|false>} */ names) {
  try {
    const c = await storedCache();
    for (const n of names) if (n) await c.delete(at(n));
  } catch { /* no store */ }
}

/** Name the pack that started as the one held, and drop the files neither it nor the server's manifest names (an older
 *  units pack, an older runtime). A newer pack on its way keeps what is in, and the other translations' words are no
 *  part of a pack (other-bibles.js dropOlder). */
async function pruneStored() {
  try {
    const c = await storedCache();
    const next = await manifestIn(c, 'manifest.json');   // (none: nothing is kept here, the phone app's own files)
    const keep = ['manifest.json', HELD, ...man.files, ...next.files].map(at);
    if ((await manifestIn(c, HELD))?.units !== man.units) await c.put(at(HELD), new Response(JSON.stringify(man)));
    for (const req of await c.keys()) if (!keep.includes(req.url) && !req.url.includes('/wordings-')) await c.delete(req);
  } catch { /* no store, or it refused: the old files only cost space */ }
}

// ── tokenizer: BERT's (lowercase, accents off, punctuation split) + WordPiece ──
const isPunct = (/** @type {string} */ c) => {
  const o = /** @type {number} */ (c.codePointAt(0));
  return (o >= 33 && o <= 47) || (o >= 58 && o <= 64) || (o >= 91 && o <= 96) || (o >= 123 && o <= 126) || /\p{P}/u.test(c);
};
const isCjk = (/** @type {number} */ o) => (o >= 0x4e00 && o <= 0x9fff) || (o >= 0x3400 && o <= 0x4dbf) || (o >= 0x20000 && o <= 0x2a6df) ||
  (o >= 0x2a700 && o <= 0x2b73f) || (o >= 0x2b740 && o <= 0x2b81f) || (o >= 0x2b820 && o <= 0x2ceaf) || (o >= 0xf900 && o <= 0xfaff) || (o >= 0x2f800 && o <= 0x2fa1f);

/** WordPiece ids of a text, without [CLS]/[SEP]. */
export function wordPieceIds(/** @type {string} */ text, /** @type {Map<string, number>} */ vocabMap = /** @type {any} */ (vocab)) {
  let s = '';
  for (const c of String(text)) {
    const o = /** @type {number} */ (c.codePointAt(0));
    if (o === 0 || o === 0xfffd || (/\p{Cc}/u.test(c) && !/\s/.test(c))) continue;
    s += /\s/.test(c) ? ' ' : isCjk(o) ? ' ' + c + ' ' : c;
  }
  s = s.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
  const words = [];
  for (const chunk of s.split(' ')) {
    let w = '';
    for (const c of chunk) { if (isPunct(c)) { if (w) words.push(w); words.push(c); w = ''; } else w += c; }
    if (w) words.push(w);
  }
  const out = [];
  for (const w of words) {
    if ([...w].length > 100) { out.push(UNK); continue; }
    const pieces = [];
    let start = 0;
    let bad = false;
    while (start < w.length) {
      let end = w.length;
      let cur = -1;
      while (start < end) {
        const id = vocabMap.get((start > 0 ? '##' : '') + w.slice(start, end));
        if (id != null) { cur = id; break; }
        end--;
      }
      if (cur < 0) { bad = true; break; }
      pieces.push(cur);
      start = end;
    }
    if (bad) out.push(UNK); else out.push(...pieces);
  }
  return out;
}

/* The model learned His name as "Jesus"; the Volumes and the readers write it restored
   ("yahushua was left alone" is John 8:9). For the model only, the name reads as it learned it,
   on the query and on every passage alike (tools/build-semantic.py does the same). */
const NAME_RESTORED = /\b(?:yahushua|yeshua|yahshua|yahusha|yeshu)\b/gi;
export const meaningText = (/** @type {string} */ s) => String(s).replace(NAME_RESTORED, 'Jesus');

/** The query's unit-length vector. */
async function embed(/** @type {string} */ query) {
  const ids = [CLS].concat(wordPieceIds(man.queryPrefix + meaningText(query)).slice(0, MAX_LEN - 2), [SEP]);
  const L = ids.length;
  const big = (/** @type {number[]} */ a) => BigInt64Array.from(a, (x) => BigInt(x));
  const feeds = /** @type {any} */ ({
    input_ids: new ort.Tensor('int64', big(ids), [1, L]),
    attention_mask: new ort.Tensor('int64', big(ids.map(() => 1)), [1, L]),
  });
  if (session.inputNames.includes('token_type_ids')) feeds.token_type_ids = new ort.Tensor('int64', big(ids.map(() => 0)), [1, L]);
  const res = await session.run(feeds);
  const h = /** @type {Float32Array} */ (res[session.outputNames[0]].data).slice(0, man.dim);
  const n = Math.hypot(...h) || 1;
  return h.map((x) => x / n);
}

/** The `limit` documents (key indexes) whose passages mean most nearly the query, best first, with every passage's score. */
function nearest(/** @type {string} */ query, /** @type {number} */ limit) {
  // One session, one run at a time. Every query asked for is answered: two parts of a screen ask at once (an empty
  // search's shorter query and its nearest texts), and a search the reader typed past stops before it gets here.
  const run = async () => {
    if (!loadedHere()) return null;
    const q = await embed(query);
    if (!loadedHere()) return null;
    const [sums, f] = /** @type {NonNullable<typeof sumsOf>} */ (sumsOf)(q);
    const scale = /** @type {Float32Array} */ (SCALE);
    const keyOf = /** @type {Uint32Array} */ (KEY);
    const n = man.count;
    const nk = man.keys.length;
    const best = new Float32Array(nk).fill(-2);
    const bestUnit = new Int32Array(nk).fill(-1);
    const scores = new Float32Array(n);
    for (let u = 0; u < n; u++) {
      const s = scores[u] = sums[u] / f * scale[u];
      const key = keyOf[u];
      if (s > best[key]) { best[key] = s; bestUnit[key] = u; }
    }
    // the `limit` best documents: a bounded insertion list (limit << documents)
    /** @type {number[]} */ const top = [];
    for (let k = 0; k < nk; k++) {
      const s = best[k];
      if (top.length === limit && s <= best[top[limit - 1]]) continue;
      let i = top.length < limit ? top.length : limit - 1;
      if (top.length < limit) top.push(k);
      while (i > 0 && best[top[i - 1]] < s) { top[i] = top[i - 1]; i--; }
      top[i] = k;
    }
    return { top, best, bestUnit, scores, q };
  };
  const next = inferChain.then(run, run);
  inferChain = next.then(() => {}, () => {});
  return next;
}

/** The model is loaded here, on this thread (its session comes last, after the passages). */
const loadedHere = () => status === 'ready' && !!session;

/* WHAT A SEARCH SPEAKS OF, by its meaning: "my roommate steals from me" is of stealing, and no list has the sentence. Each subject of
the letters (tools/letter-topics) has a row of weights, learned from the names readers type for it (build-semantic.py --subjects),
and one more row stands for none of them, learned from lines of the texts. The worker gives them with its start, and each search's
vector with its answer; the sum is done here. */
/** @type {Int8Array|null} */ let rows = null;
/** The least a subject weighs of it, and the most that none may. */
const OF_IT = 0.5, OF_NONE = 0.04;
/** What violence is told with is heard before it ("my husband drinks and beats me"): abuse that weighs this much is what the line is of. */
const TOLD_WITH = /^(?:drinking|addiction|anger|marriage trouble)$/, ABUSED = 0.06;
/** The subject's name, '' where the model is not sure of one. @param {Float32Array|undefined} q @returns {string} */
function subjectIn(q) {
  const s = pack.subjects;
  if (!s || !q) return '';
  const W = rows = rows || Int8Array.from(atob(s.rows), (c) => c.charCodeAt(0));
  const z = s.by.map((/** @type {number} */ by, /** @type {number} */ k) => q.reduce((a, x, i) => a + W[k * q.length + i] * x, 0) * by + s.plus[k]);
  const most = Math.max(...z), all = z.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + Math.exp(x - most), 0);
  const part = (/** @type {number} */ k) => Math.exp(z[k] - most) / all, name = s.names[z.indexOf(most)];
  if (1 / all < OF_IT || part(z.length - 1) > OF_NONE) return '';
  return TOLD_WITH.test(name) && part(s.names.indexOf('abuse')) >= ABUSED ? 'abuse' : name;
}

/**
 * The documents whose passages mean most nearly what the query says, best first, with the subject it speaks of (`speaksOf`).
 * `idOfKey` maps a unitKey to the engine's document id. Null while the model is not ready.
 * @returns {Promise<(Array<{id: string, score: number, start: number, passages: () => Array<[number, number]>}> & { speaksOf?: string })|null>}
 */
export async function semanticDocs(/** @type {string} */ query, /** @type {(key: string) => string|undefined} */ idOfKey, limit = 60) {
  const named = (/** @type {Awaited<ReturnType<typeof semanticKeys>>} */ r) => r && r.docs && Object.assign(r.docs.flatMap(({ key, score, start, passages }) => {
    const id = idOfKey(key);
    return id == null ? [] : [{ id, score, start, passages: () => passages }];
  }), { speaksOf: subjectIn(r.q) });
  if (where === 'worker') {
    const w = io.worker();
    /** @type {any} */ let r = null;
    try {
      if (!w || w !== onWorker) throw new Error('search worker gone');
      r = await w.request('meaning', { query, limit }, undefined, QUERY_WAIT_MS);
    } catch {
      // the worker died, went quiet, or answered that it could not run the model. One that answered is alive and still
      // holds its copy: it is given up first, so this thread's copy never sits beside it
      if (w && w === onWorker && w.close) w.close('search worker: could not run the meaning model');
      void toPage(); // this thread loads the model, behind this search
      return null;
    }
    return named(r);
  }
  if (status === 'failed' && !tooSoon()) void startSemantic(); // behind this search, never in its way
  return named(await semanticKeys(query, limit).catch(() => null));
}

/**
 * The documents as this thread's model has them: by unitKey, each with its passages (the search worker answers so: a
 * function does not cross to the page), and the query's vector. Null while the model is not ready.
 * @returns {Promise<{docs: Array<{key: string, score: number, start: number, passages: Array<[number, number]>}>, q: Float32Array}|null>}
 */
export async function semanticKeys(/** @type {string} */ query, limit = 60) {
  if (status === 'failed' && !tooSoon()) void loadSemantic();
  if (!loadedHere()) return null;
  const r = await nearest(query, limit);
  if (!r) return null;
  const { top, best, bestUnit, scores, q } = r;
  const n = man.count;
  const keyOf = /** @type {Uint32Array} */ (KEY);
  const startOf = /** @type {Int32Array} */ (START);
  /** @type {Map<number, Array<[number, number]>>} */ const passagesOf = new Map(top.map((k) => [k, []]));
  for (let u = 0; u < n; u++) {
    const list = passagesOf.get(keyOf[u]);
    if (list && startOf[u] >= 0) list.push([startOf[u], scores[u]]);
  }
  return { q, docs: top.map((k) => ({
    key: man.keys[k], score: best[k], start: startOf[bestUnit[k]],
    passages: /** @type {Array<[number, number]>} */ (passagesOf.get(k)).sort((a, b) => a[0] - b[0]),
  })) };
}

/** The unitKey of an engine document: what the pack names documents by (tools/search-bench/corpus.mjs unitKey). */
export function docUnitKey(/** @type {any} */ doc) {
  if (!doc) return '';
  if (doc.kind === 'verse') return (doc.volumeId || 'bible') + '/' + doc.bookId + ':' + doc.chapterNum + ':' + doc.verseNum;
  if (doc.kind === 'bible-study') return 'bible-studies/' + (doc.studyChapterId || doc.letterId);
  return doc.volumeId + '/' + doc.letterId;
}

/** For tests: forget everything loaded. */
export function resetSemantic() {
  status = 'off'; starting = null; session = null; ort = null; vocab = null; man = null;
  sumsOf = null; SCALE = null; KEY = null; START = null; failure = null; retryMs = 0; retryAt = 0;
  where = 'page'; pageOnly = false; pack = { units: 0 }; rows = null; onWorker = null; readyWaits = [];
  inferChain = Promise.resolve();
}
