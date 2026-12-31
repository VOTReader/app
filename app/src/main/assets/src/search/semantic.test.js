// @ts-nocheck — reads the shipped model files and builds stand-in packs with node buffers.
/* The on-device meaning search (semantic.js, path to 500 step 1, 2026-10-05): the tokenizer
   matches the one the passage vectors were built with (tools/build-semantic.py, HF tokenizers),
   a small pack ranks by meaning and names where the passage starts, bad stored bytes are
   refused, and the shipped model finds a verse no typed word names. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { wordPieceIds, configureSemantic, startSemantic, semanticDocs, semanticStatus, resetSemantic, docUnitKey, meaningText, fetchSemanticFile, semanticReady, semanticStored } from './semantic.js';
import { searchWorker } from './worker-client.js';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const vocabMap = new Map(fs.readFileSync(path.join(ASSETS, 'semantic/vocab.txt'), 'utf8').split('\n').filter(Boolean).map((w, i) => [w, i]));
const buf = (/** @type {Buffer|Uint8Array} */ b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const sha = (/** @type {Buffer|Uint8Array} */ b) => crypto.createHash('sha256').update(b).digest('hex');

describe('wordPieceIds: the tokenizer the passage vectors were built with', () => {
  // ids from HF tokenizers' BertWordPieceTokenizer over semantic/vocab.txt (lowercase, accents off)
  const CASES = [
    ['Hearken unto Me, O Israel; begat YahuShua!', [2963, 7520, 19662, 2033, 1010, 1051, 3956, 1025, 11693, 4017, 8038, 9825, 14691, 999]],
    ['Café naïve — “quoted” words… and 144,000 sealed', [7668, 15743, 1517, 1523, 9339, 1524, 2616, 1529, 1998, 14748, 1010, 2199, 10203]],
    ['thou god seest me', [15223, 2643, 5927, 2102, 2033]],
    ['antidisestablishmentarianism'.repeat(5), [100]],
    ['the lord’s sabbath-day 中文 x', [1996, 2935, 1521, 1055, 19546, 1011, 2154, 1746, 1861, 1060]],
  ];
  for (const [text, ids] of CASES) it(JSON.stringify(text).slice(0, 40), () => expect(wordPieceIds(String(text), vocabMap)).toEqual(ids));
});

describe('meaningText: His name as the model learned it', () => {
  it('a restored spelling reads "Jesus" (the model never learned YahuShua)', () => expect(meaningText('went out one by one and YahuShua was left alone')).toBe('went out one by one and Jesus was left alone'));
  it('every spelling readers use, whole words only', () => expect(meaningText('yeshua, Yahshua and yahusha; yeshurun stays')).toBe('Jesus, Jesus and Jesus; yeshurun stays'));
});

describe('docUnitKey: how the pack names a document', () => {
  it('a verse by its book, chapter and verse within its collection', () => expect(docUnitKey({ kind: 'verse', volumeId: 'bible', bookId: 'joel', chapterNum: 2, verseNum: 27 })).toBe('bible/joel:2:27'));
  it('a study chapter by its chapter id', () => expect(docUnitKey({ kind: 'bible-study', letterId: 'purity', studyChapterId: 'purity-ch1' })).toBe('bible-studies/purity-ch1'));
  it('a letter by its collection and id', () => expect(docUnitKey({ kind: 'letter', volumeId: 'v1', letterId: 'a-word' })).toBe('v1/a-word'));
});

/** A three-unit pack of rows of eight (nearest.wat reads eight at a time) and a stand-in runtime whose "model" says what the test tells it to. */
function tinyPack(/** @type {{badUnits?: boolean, failLoads?: number, failGlue?: number, noSession?: boolean, cutUnits?: boolean, loads?: {manifest: number}}} */ o = {}) {
  const dim = 8;
  const vecs = [[1, 0, 0], [0, 1, 0], [0, 0.6, 0.8]].map((v) => v.concat(0, 0, 0, 0, 0));
  const q = new Int8Array(vecs.flatMap((v) => v.map((x) => Math.round(x * 127))));
  const scale = new Float32Array(vecs.map(() => 1 / 127));
  const key = new Uint32Array([0, 1, 1]);
  const start = new Int32Array([0, 10, 42]);
  const units = Buffer.concat([Buffer.from(q.buffer), Buffer.from(scale.buffer), Buffer.from(key.buffer), Buffer.from(start.buffer)]);
  const model = Buffer.from('not a real model');
  const man = {
    version: 1, model: 'm.onnx', modelSha256: sha(model), queryPrefix: 'q: ', dim, count: 3, units: 'u.bin',
    unitsSha256: o.badUnits ? '0'.repeat(64) : sha(units), ort: 'ort/', files: [], keys: ['bible/joel:2:27', 'v1/letter'],
  };
  /** @type {Record<string, Buffer>} */
  const files = { 'semantic/manifest.json': Buffer.from(JSON.stringify(man)), 'semantic/vocab.txt': Buffer.from('[PAD]\n'), 'semantic/u.bin': units, 'semantic/m.onnx': model, 'semantic/ort/ort-wasm-simd-threaded.wasm': Buffer.from(''), 'semantic/ort/ort-wasm-simd-threaded.mjs': Buffer.from('') };
  const said = { vec: [0, 0, 1, 0] };
  const ort = {
    env: { wasm: {} },
    Tensor: class { constructor(/** @type {string} */ t, /** @type {any} */ d, /** @type {number[]} */ s) { Object.assign(this, { t, d, s }); } },
    InferenceSession: { create: async () => (o.noSession ? Promise.reject(new Error('no wasm')) : { inputNames: ['input_ids', 'attention_mask'], outputNames: ['h'], run: async () => ({ h: { data: Float32Array.from(said.vec.concat(0, 0, 0, 0)) } }) }) },
  };
  configureSemantic({
    url: (p) => 'mem:' + p,
    load: async (p) => {
      if (o.loads && p.endsWith('manifest.json')) o.loads.manifest++;
      if (o.failLoads && p.endsWith('manifest.json')) { o.failLoads--; throw new Error('semantic: ' + p + ' 503'); }
      if (o.failGlue && p.endsWith('threaded.mjs')) { o.failGlue--; throw new Error('semantic: ' + p + ' 503'); }
      if (!files[p]) throw new Error('missing ' + p);
      return buf(o.cutUnits && p.endsWith('u.bin') ? files[p].subarray(0, 9) : files[p]);
    },
    importModule: async () => ort,
  });
  return said;
}

describe('semanticDocs over a pack', () => {
  beforeEach(() => resetSemantic());
  /* A start still running when its test ends goes on in the next one: resetSemantic() cannot stop it, and every
     load after its next await goes through the module's io, which the next test's tinyPack() has replaced. CI run
     38677036479 (2026-10-14): 'starts once' left its start waiting on the sha-256 check, it woke inside the glue
     test, read the runtime's glue file first and used up that test's one failed download (failGlue), and the
     glue test's own start then loaded it and answered true (--sequence.shuffle, which can put the two side by side,
     failed 9 runs in 50 the same way). So every start ends inside the test that made it. */
  afterEach(() => expect(semanticStatus().status, 'a start is still running after its test').not.toBe('loading'));
  it('answers null until the model is ready', async () => {
    tinyPack();
    expect(await semanticDocs('anything', (k) => k)).toBeNull();
  });
  it('ranks documents by their best passage and names where it starts', async () => {
    const said = tinyPack();
    expect(await startSemantic()).toBe(true);
    expect(semanticStatus().status).toBe('ready');
    said.vec = [0, 0, 1, 0]; // nearest the third unit: the letter's passage at 42
    let r = /** @type {any[]} */ (await semanticDocs('q', (k) => 'id:' + k));
    expect(r.map((x) => x.id)).toEqual(['id:v1/letter', 'id:bible/joel:2:27']);
    expect(r[0].start).toBe(42);
    said.vec = [1, 0, 0, 0];
    r = /** @type {any[]} */ (await semanticDocs('q', (k) => 'id:' + k));
    expect(r[0]).toMatchObject({ id: 'id:bible/joel:2:27', start: 0 });
    expect(r[0].score).toBeCloseTo(1, 2);
  });
  it('has the sums a plain loop has, over rows and a search of every size of number (nearest.wat)', async () => {
    const n = 53;
    const d = 24;
    const some = (/** @type {number} */ k) => Math.sin(k * 12.9898) * 43758.5453 % 1;   // (the same numbers each run)
    const rows = Int8Array.from({ length: n * d }, (_, k) => (k < d ? [127, -127, -128][k % 3] : Math.round(some(k) * 127)));
    const scale = Float32Array.from({ length: n }, (_, u) => 1 / Math.hypot(...rows.subarray(u * d, u * d + d)));   // (a passage is one long)
    const units = Buffer.concat([rows, scale, Uint32Array.from({ length: n }, (_, u) => u), new Int32Array(n)].map((a) => Buffer.from(a.buffer)));
    const man = { model: 'm.onnx', units: 'u.bin', ort: 'ort/', count: n, dim: d, queryPrefix: '', keys: Array.from({ length: n }, (_, u) => 'v1/' + u) };
    const files = /** @type {Record<string, Buffer>} */ ({ 'manifest.json': Buffer.from(JSON.stringify(man)), 'vocab.txt': Buffer.from('[PAD]\n'), 'u.bin': units });
    const said = Float32Array.from({ length: d }, (_, k) => (k ? some(k + 900) : -1));
    configureSemantic({
      url: (p) => 'mem:' + p,
      load: async (p) => buf(files[p.slice(9)] || Buffer.from('any')),
      importModule: async () => ({ env: { wasm: {} }, Tensor: class {}, InferenceSession: { create: async () => ({ inputNames: ['input_ids'], outputNames: ['h'], run: async () => ({ h: { data: said } }) }) } }),
      worker: () => null,
    });
    expect(await startSemantic()).toBe(true);
    const r = /** @type {any[]} */ (await semanticDocs('q', (k) => k, n));
    const long = Math.hypot(...said);
    const plain = man.keys.map((id, u) => ({ id, score: said.reduce((sum, x, k) => sum + rows[u * d + k] * x / long, 0) * scale[u] })).sort((a, b) => b.score - a.score);
    r.forEach((x, i) => expect(x.score, x.id).toBeCloseTo(plain[i].score, 4));
    expect(r.map((x) => x.id)).toEqual(plain.map((x) => x.id));
  });
  it('leaves out a document the index does not hold', async () => {
    tinyPack();
    await startSemantic();
    const r = /** @type {any[]} */ (await semanticDocs('q', (k) => (k === 'v1/letter' ? undefined : k)));
    expect(r.map((x) => x.id)).toEqual(['bible/joel:2:27']);
  });
  it('refuses stored bytes that are not the files the manifest names', async () => {
    tinyPack({ badUnits: true });
    expect(await startSemantic()).toBe(false);
    expect(semanticStatus()).toMatchObject({ status: 'failed' });
    expect(await semanticDocs('q', (k) => k)).toBeNull();
  });
  it('drops a file cut off in the download, so the next start fetches it again', async () => {
    const dropped = /** @type {string[]} */ ([]);
    vi.stubGlobal('caches', { open: async () => ({ delete: async (/** @type {string} */ u) => { dropped.push(u); return true; }, keys: async () => [] }) });
    try {
      tinyPack({ cutUnits: true });
      expect(await startSemantic()).toBe(false);
      expect(dropped).toEqual(['mem:semantic/u.bin']);
    } finally { vi.unstubAllGlobals(); }
  });
  it('starts once', async () => {
    tinyPack();
    const run = startSemantic();
    expect(startSemantic()).toBe(run);
    expect(await run).toBe(true); // ends here, not in a later test (the afterEach above)
  });
  /* A worker that goes quiet under several searches (sweep 2026-10-14 v017): each waiting search fell back to this
     thread, and each fallback dropped the load already under way and started another, a copy of the ~70 MB model
     per search in a 2-3 GB phone's heap. One load serves them all. */
  it('a worker that dies under several searches gives this thread one load of the model', async () => {
    const loads = { manifest: 0 };
    tinyPack({ loads });
    const quiet = { request: (/** @type {string} */ op) => (op === 'meaning-start' ? Promise.resolve({ ok: true, units: 3 }) : Promise.reject(new Error('search worker quiet'))) };
    configureSemantic({ worker: () => quiet });
    try {
      expect(await startSemantic()).toBe(true);
      expect(semanticStatus().where).toBe('worker');
      const waiting = [semanticDocs('q', (k) => k), semanticDocs('q', (k) => k), semanticDocs('q', (k) => k)];
      expect(await Promise.all(waiting)).toEqual([null, null, null]);
      expect(await startSemantic()).toBe(true);
      expect(semanticStatus()).toMatchObject({ status: 'ready', where: 'page' });
      expect(loads.manifest, 'loads of the model on this thread').toBe(1);
    } finally {
      configureSemantic({ worker: () => searchWorker() });
    }
  });
  // sweep W35 (2026-10-13): one failed start (a dropped download, a 503) turned meaning search off for the page's life
  it('a failed start is tried again after a wait, and a search past the wait starts it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      tinyPack({ failLoads: 2 });
      expect(await startSemantic()).toBe(false);
      expect(semanticStatus().status).toBe('failed');
      expect(await startSemantic()).toBe(false);          // within the wait: not asked again
      vi.setSystemTime(Date.now() + 31 * 1000);
      expect(await startSemantic()).toBe(false);          // the second try fails too: the wait doubles
      vi.setSystemTime(Date.now() + 31 * 1000);
      expect(await semanticDocs('q', (k) => k)).toBeNull();
      expect(semanticStatus().status).toBe('failed');
      vi.setSystemTime(Date.now() + 31 * 1000);
      expect(await semanticDocs('q', (k) => k)).toBeNull(); // answers now, and starts it again behind the search
      expect(await startSemantic()).toBe(true);
      expect(semanticStatus().status).toBe('ready');
    } finally {
      vi.useRealTimers();
    }
  });
  it('a failed start answers the searches waiting on it with false, and a later wait is not held', async () => {
    tinyPack({ noSession: true }); // a device that cannot run the model: never tried again
    const waiting = semanticReady();
    expect(await startSemantic()).toBe(false);
    expect(await waiting).toBe(false);
    expect(await semanticReady()).toBe(false);
  });
  it('the runtime’s glue file failing to arrive is a load, tried again (W35 refuter r1)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      tinyPack({ failGlue: 1 });
      expect(await startSemantic()).toBe(false);
      vi.setSystemTime(Date.now() + 31 * 1000);
      expect(await startSemantic()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  it('a redirected answer (a captive portal) is a failed load, never the file (W35 refuter r2)', async () => {
    configureSemantic({ url: (p) => 'https://app.test/' + p });
    const real = globalThis.fetch;
    try {
      globalThis.fetch = /** @type {any} */ (async () => ({ ok: true, status: 200, redirected: true, arrayBuffer: async () => new ArrayBuffer(4) }));
      await expect(fetchSemanticFile('semantic/ort/ort-wasm-simd-threaded.mjs')).rejects.toThrow('redirected');
      globalThis.fetch = /** @type {any} */ (async () => ({ ok: true, status: 200, redirected: false, arrayBuffer: async () => new ArrayBuffer(4) }));
      expect((await fetchSemanticFile('semantic/vocab.txt')).byteLength).toBe(4);
    } finally {
      globalThis.fetch = real;
    }
  });
  /* search200 bugcheck #10: a file whose download hung (no answer, or an answer whose bytes stopped) held the
     model at 'loading' for good: the worker's alive beat kept the page waiting and nothing ever failed, so nothing
     was tried again. A file that makes no progress for the stall time is a failed load. */
  it('a download that stops making progress is a failed load, before or after its headers', async () => {
    configureSemantic({ url: (p) => 'https://app.test/' + p });
    const real = globalThis.fetch;
    const guard = (/** @type {Promise<any>} */ p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('hung')), 3000))]);
    const aborted = (/** @type {any} */ opts) => new Promise((_, no) => {
      const sig = opts && opts.signal;
      if (sig) sig.addEventListener('abort', () => no(new Error('aborted')));
    });
    try {
      globalThis.fetch = /** @type {any} */ ((_u, opts) => aborted(opts));
      await expect(guard(fetchSemanticFile('semantic/model.onnx', 30))).rejects.toThrow('aborted');
      globalThis.fetch = /** @type {any} */ (async (_u, opts) => ({
        ok: true, status: 200, redirected: false,
        body: { getReader: () => { let n = 0; return { read: () => (n++ ? aborted(opts) : Promise.resolve({ done: false, value: new Uint8Array(3) })) }; } },
      }));
      await expect(guard(fetchSemanticFile('semantic/model.onnx', 30))).rejects.toThrow('aborted');
      // bytes that keep coming are a download, however slow in all
      globalThis.fetch = /** @type {any} */ (async () => ({
        ok: true, status: 200, redirected: false,
        body: { getReader: () => { let n = 0; return { read: () => new Promise((ok) => setTimeout(() => ok(n++ < 8 ? { done: false, value: new Uint8Array([n]) } : { done: true }), 50)) }; } },
      }));
      expect(new Uint8Array(await guard(fetchSemanticFile('semantic/vocab.txt', 300)))).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
    } finally {
      globalThis.fetch = real;
    }
  });
  it('a device that cannot run the model (every file in, no session) is not asked again', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      tinyPack({ noSession: true });
      expect(await startSemantic()).toBe(false);
      vi.setSystemTime(Date.now() + 24 * 3600 * 1000);
      expect(await semanticDocs('q', (k) => k)).toBeNull();
      expect(await startSemantic()).toBe(false);
      expect(semanticStatus().failure).toContain('no wasm');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the shipped model', () => {
  it('finds the verse a reader describes in other words', async () => {
    resetSemantic();
    configureSemantic({
      url: (p) => pathToFileURL(path.join(ASSETS, p)).href,
      load: async (p) => buf(fs.readFileSync(path.join(ASSETS, p))),
      importModule: (p) => import(pathToFileURL(path.join(ASSETS, p)).href),
    });
    expect(await startSemantic()).toBe(true);
    const r = /** @type {any[]} */ (await semanticDocs('god says he lives among israel and his people will never be ashamed', (k) => k, 5));
    expect(r[0].id).toBe('bible/joel:2:27');
  }, 30000);
});

describe('one query at a time', () => {
  it('overlapping queries run in turn, and every one is answered', async () => {
    resetSemantic();
    let active = 0;
    let maxActive = 0;
    /** @type {string[]} */ const ran = [];
    let releaseFirst = () => {};
    const firstGate = new Promise((res) => { releaseFirst = /** @type {() => void} */ (res); });
    const units = 2; const dim = 8;
    const raw = new ArrayBuffer(units * dim + units * 12);
    new Int8Array(raw, 0, units * dim).fill(1);
    new Float32Array(raw, units * dim, units).fill(1);
    const manJson = JSON.stringify({ model: 'm.onnx', units: 'u.bin', ort: 'o/', count: units, dim, queryPrefix: '', keys: ['v1/a', 'v2/b'] });
    const files = {
      'semantic/manifest.json': new TextEncoder().encode(manJson).buffer,
      'semantic/vocab.txt': new TextEncoder().encode('[UNK]\n[CLS]\n[SEP]\nfirst\nsecond\nthird\n').buffer,
      'semantic/u.bin': raw,
      'semantic/m.onnx': new ArrayBuffer(4),
      'semantic/o/ort-wasm-simd-threaded.wasm': new ArrayBuffer(4),
      'semantic/o/ort-wasm-simd-threaded.mjs': new ArrayBuffer(4),
    };
    configureSemantic({
      url: (p) => 'https://app.test/' + p,
      load: async (p) => files[/** @type {keyof typeof files} */ (p)].slice(0),
      worker: () => null,
      importModule: async () => ({
        env: { wasm: {} },
        Tensor: class { constructor(/** @type {any} */ t, /** @type {any} */ d, /** @type {any} */ s) { this.type = t; this.data = d; this.dims = s; } },
        InferenceSession: {
          create: async () => ({
            inputNames: ['input_ids', 'attention_mask'],
            outputNames: ['out'],
            run: async (/** @type {any} */ feeds) => {
              active++;
              maxActive = Math.max(maxActive, active);
              try {
                const tok = Number(feeds.input_ids.data[1]);
                ran.push(tok === 3 ? 'first' : tok === 4 ? 'second' : 'third');
                if (tok === 3) await firstGate;
                return { out: { data: new Float32Array([1, 0, 0, 0, 0, 0, 0, 0]) } };
              } finally {
                active--;
              }
            },
          }),
        },
      }),
    });
    try {
      expect(await startSemantic()).toBe(true);
      const p1 = semanticDocs('first', (k) => k);
      await new Promise((r) => setTimeout(r, 0));
      const p2 = semanticDocs('second', (k) => k);
      const p3 = semanticDocs('third', (k) => k);
      releaseFirst();
      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
      expect(maxActive).toBe(1);
      expect(ran).toEqual(['first', 'second', 'third']);
      expect(r1).toHaveLength(2);
      expect(r2).toHaveLength(2);
      expect(r3).toHaveLength(2);
    } finally {
      resetSemantic();
      configureSemantic({ worker: () => searchWorker() });
    }
  });

  it('a model that crashed in the worker ("Aborted(OOM)") gives the worker up, so the page can load it', async () => {
    resetSemantic();
    const close = vi.fn();
    const w = {
      request: async (/** @type {string} */ op) => (op === 'meaning-start'
        ? { ok: true, units: 3 }
        : Promise.reject(new Error('Aborted(OOM). Build with -sASSERTIONS for more info.'))),
      close,
    };
    configureSemantic({ worker: () => w });
    try {
      expect(await startSemantic()).toBe(true);
      expect(await semanticDocs('q', (k) => k)).toBeNull();
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      resetSemantic();
      configureSemantic({ worker: () => searchWorker() });
    }
  });
});

describe('the pack a phone holds goes on while the server names a new one (2026-12-25)', () => {
  /** Two packs of one passage each, a store as the service worker keeps it, and a server that has only the new one. */
  function twoPacks() {
    const pack = (/** @type {string} */ name) => {
      const units = Buffer.concat([Buffer.from(new Int8Array([127, 0, 0, 0, 0, 0, 0, 0])), Buffer.from(new Float32Array([1 / 127]).buffer), Buffer.from(new Uint32Array([0]).buffer), Buffer.from(new Int32Array([0]).buffer)]);
      const model = Buffer.from('model ' + name);
      const man = { version: 1, model: name + '.onnx', modelSha256: sha(model), queryPrefix: '', dim: 8, count: 1, units: 'units-' + name + '.bin', unitsSha256: sha(units), ort: 'ort/', files: ['vocab.txt', 'units-' + name + '.bin', name + '.onnx'], keys: ['v1/' + name] };
      return { 'manifest.json': Buffer.from(JSON.stringify(man)), 'vocab.txt': Buffer.from('[PAD]\n'), ['units-' + name + '.bin']: units, [name + '.onnx']: model };
    };
    const runtime = { 'ort/ort-wasm-simd-threaded.wasm': Buffer.from('w'), 'ort/ort-wasm-simd-threaded.mjs': Buffer.from('g') };
    const old = /** @type {Record<string, Buffer>} */ (pack('old'));
    const server = /** @type {Record<string, Buffer>} */ ({ ...pack('new'), ...runtime });
    const store = new Map(Object.entries(old).map(([f, b]) => ['mem:semantic/' + f, b]));
    const asked = /** @type {string[]} */ ([]);
    vi.stubGlobal('caches', { open: async () => ({
      match: async (/** @type {string} */ u) => (store.has(u) ? new Response(/** @type {any} */ (store.get(u))) : undefined),
      put: async (/** @type {string} */ u, /** @type {Response} */ r) => { store.set(u, Buffer.from(await r.arrayBuffer())); },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (/** @type {any} */ r) => store.delete(r.url || r),
    }) });
    configureSemantic({
      url: (p) => 'mem:' + p,
      load: async (p) => { asked.push(p.slice(9)); const b = server[p.slice(9)]; if (!b) throw new Error('semantic: ' + p + ' 404'); return buf(b); },
      importModule: async () => ({ env: { wasm: {} }, Tensor: class {}, InferenceSession: { create: async () => ({ inputNames: ['input_ids'], outputNames: ['h'], run: async () => ({ h: { data: new Float32Array([1, 0, 0, 0, 0, 0, 0, 0]) } }) }) } }),
      worker: () => null,
    });
    const arrive = (/** @type {string[]} */ files) => { for (const f of files) store.set('mem:semantic/' + f, server[f]); };
    const held = () => [...store.keys()].map((u) => u.slice(13)).sort();
    const answers = async () => /** @type {any[]} */ (await semanticDocs('q', (k) => k)).map((x) => x.id);
    return { asked, arrive, held, answers, store };
  }
  beforeEach(() => resetSemantic());
  afterEach(() => { vi.unstubAllGlobals(); resetSemantic(); configureSemantic({ worker: () => searchWorker() }); });

  it('starts as it is, asking for nothing of the pack', async () => {
    const t = twoPacks();
    expect(await semanticStored()).toBe(true);
    expect(await startSemantic()).toBe(true);
    expect(await t.answers()).toEqual(['v1/old']);
    expect(t.asked.filter((f) => !f.startsWith('ort/'))).toEqual([]);
  });
  it('goes on while the new one is half in, whose files are kept, and gives way once it is whole', async () => {
    const t = twoPacks();
    expect(await startSemantic()).toBe(true);
    await vi.waitFor(() => expect(t.held()).toContain('manifest-held.json'));
    t.arrive(['manifest.json', 'units-new.bin']);   // the warm-up began on Wi-Fi, and the reader left
    resetSemantic();
    expect(await startSemantic()).toBe(true);
    expect(await t.answers()).toEqual(['v1/old']);
    expect(t.held()).toEqual(expect.arrayContaining(['units-new.bin', 'units-old.bin', 'old.onnx']));
    t.arrive(['new.onnx']);
    resetSemantic();
    expect(await startSemantic()).toBe(true);
    expect(await t.answers()).toEqual(['v1/new']);
    await vi.waitFor(() => expect(t.held()).toEqual(['manifest-held.json', 'manifest.json', 'new.onnx', 'units-new.bin', 'vocab.txt']));
  });
  it('leaves the other translations’ words alone: a phone that never takes the new list fetched them with every open (12-31)', async () => {
    const t = twoPacks();
    t.store.set('mem:semantic/wordings-new.bin', Buffer.from('w'));
    t.store.set('mem:semantic/units-older.bin', Buffer.from('u'));
    expect(await startSemantic()).toBe(true);
    await vi.waitFor(() => expect(t.held()).not.toContain('units-older.bin'));
    expect(t.held()).toContain('wordings-new.bin');
  });
  it('a first visit asks the server, as before', async () => {
    const t = twoPacks();
    t.store.clear();
    expect(await semanticStored()).toBe(false);
    expect(await startSemantic()).toBe(true);
    expect(t.asked).toEqual(expect.arrayContaining(['manifest.json', 'vocab.txt', 'units-new.bin', 'new.onnx']));
  });
});
