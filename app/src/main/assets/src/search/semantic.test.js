// @ts-nocheck — reads the shipped model's files, and makes small packs of its own with node's buffers.
/* Search by meaning: the model comes in whole or not at all, and no search waits for it. A file that did not come, or came broken, is
   asked for again; a phone goes on with the pack it holds while the next one comes. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { wordPieceIds, configureSemantic, startSemantic, semanticDocs, semanticStatus, resetSemantic, meaningText, fetchSemanticFile, semanticReady, semanticStored } from './semantic.js';
import { searchWorker } from './worker-client.js';
import { memoryCaches } from './caches.fixture.js';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const own = (/** @type {Uint8Array} */ b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const sha = (/** @type {Uint8Array} */ b) => crypto.createHash('sha256').update(b).digest('hex');
const ids = (/** @type {any[]|null} */ found) => found && found.map((x) => x.id);
const SECOND = 1000, HOUR = 3600 * SECOND;

/** A pack's files: `rows`, the passages' vectors, each of the text `of` names and from where it starts in it. */
function pack(name, rows, of, starts, keys) {
  const scale = rows.map((r) => 1 / Math.hypot(...r));   // (a passage is one long)
  const units = Buffer.concat([Int8Array.from(rows.flat()), Float32Array.from(scale), Uint32Array.from(of), Int32Array.from(starts)].map((a) => Buffer.from(a.buffer)));
  const model = Buffer.from('the model ' + name), U = 'units-' + name + '.bin', M = name + '.onnx';
  const man = { version: 1, model: M, modelSha256: sha(model), queryPrefix: '', dim: rows[0].length, count: rows.length, units: U, unitsSha256: sha(units), ort: 'ort/', files: ['vocab.txt', U, M], keys };
  return { 'manifest.json': Buffer.from(JSON.stringify(man)), 'vocab.txt': Buffer.from('[PAD]\nsheep\nhouse\nrain\n'), [U]: units, [M]: model, 'ort/ort-wasm-simd-threaded.wasm': Buffer.from('runtime'), 'ort/ort-wasm-simd-threaded.mjs': Buffer.from('runtime') };
}
/** Joel in one passage ("sheep"), and a letter in two ("house", and "rain" from its 42nd letter on). */
const small = (/** @type {string} */ name, keys = ['bible/joel:2:27', 'v1/letter']) => pack(name, [[127, 0, 0, 0, 0, 0, 0, 0], [0, 127, 0, 0, 0, 0, 0, 0], [0, 0, 127, 0, 0, 0, 0, 0]], [0, 1, 1], [0, 10, 42], keys);

/** A phone: the files it keeps (as the service worker keeps what it fetched), those it asked the server for, the server's, and how often it made the model ready. */
function phone(server = small('a'), { runs = true } = {}) {
  const caches = memoryCaches(), asked = /** @type {string[]} */ ([]), at = (/** @type {string} */ f) => 'https://app.test/semantic/' + f;
  vi.stubGlobal('caches', caches);
  const kept = () => [...(caches.stores.get('vot-semantic-v1') || new Map()).keys()].map((u) => u.slice(at('').length)).sort();
  const keep = async (/** @type {Record<string, any>} */ files) => { const c = await caches.open('vot-semantic-v1'); for (const f in files) await c.put(at(f), new Response(files[f])); };
  let busy = false, made = 0;
  const run = async ({ input_ids }) => {
    if (busy) throw new Error('two at once');
    busy = true;
    await new Promise((go) => setTimeout(go, 0));
    busy = false;
    const said = new Float32Array(8);
    said[Number(input_ids.data[1]) - 1] = 1;
    return { h: { data: said } };
  };
  configureSemantic({
    url: (p) => 'https://app.test/' + p,
    worker: () => null,
    load: async (p) => {
      const f = p.slice('semantic/'.length), held = await (await caches.open('vot-semantic-v1')).match(at(f));
      if (held) return held.arrayBuffer();
      asked.push(f);
      if (!server[f]) throw new Error(f + ' 503');
      await keep({ [f]: server[f] });
      return own(server[f]);
    },
    importModule: async () => ({ env: { wasm: {} }, Tensor: class { constructor(_, data) { this.data = data; } }, InferenceSession: { create: async () => { made++; if (!runs) throw new Error('no wasm here'); return { inputNames: ['input_ids'], outputNames: ['h'], run }; } } }),
  });
  return { server, asked, kept, keep, made: () => made };
}
const found = (q = 'rain', limit = 60) => semanticDocs(q, (k) => k, limit);

beforeEach(() => resetSemantic());
afterEach(async () => {
  expect(semanticStatus().status, 'a start still runs after its test').not.toBe('loading');
  vi.unstubAllGlobals();
  vi.useRealTimers();
  resetSemantic();
  configureSemantic({ worker: () => searchWorker() });
});

describe('once it is in', () => {
  it('a search is answered by the texts nearest in meaning, each at its passage; till then by nothing, at once', async () => {
    const t = phone();
    expect(await found()).toBeNull();
    const starting = [startSemantic(), startSemantic()];
    expect(await found()).toBeNull();
    expect([await Promise.all(starting), t.asked.filter((f) => f === 'manifest.json')]).toEqual([[true, true], ['manifest.json']]);   // (one load)
    expect([...await found('rain')]).toMatchObject([{ id: 'v1/letter', start: 42 }, { id: 'bible/joel:2:27' }]);
    expect([...await found('sheep')]).toMatchObject([{ id: 'bible/joel:2:27', start: 0 }, { id: 'v1/letter' }]);
    expect(ids(await semanticDocs('rain', (k) => (k === 'v1/letter' ? undefined : k)))).toEqual(['bible/joel:2:27']);   // (a text this index has not)
  });

  it('each with the subject it speaks of, where one is sure, from the worker as from the page', async () => {
    // "sheep" is the flock, "house" hardly so, and "rain" is a line of a text
    const subjects = { names: ['the flock'], rows: Buffer.from(Int8Array.from([100, 5, -100, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0, 0]).buffer).toString('base64'), by: [0.1, 0.1], plus: [0, 0] };
    const server = small('a'), man = JSON.parse(String(server['manifest.json']));
    phone({ ...server, 'manifest.json': Buffer.from(JSON.stringify({ ...man, subjects })) });
    await startSemantic();
    const of = async () => [(await found('sheep')).speaksOf, (await found('house')).speaksOf, (await found('rain')).speaksOf];
    expect(await of()).toEqual(['the flock', '', '']);
    resetSemantic();
    const at = { sheep: 0, house: 1, rain: 2 }, q = (/** @type {number} */ i) => Float32Array.from({ length: 8 }, (_, k) => +(k === i));
    const worker = { request: async (op, m) => (op === 'meaning-start' ? { ok: true, units: 3, subjects } : { docs: [], q: q(at[m.query]) }) };
    configureSemantic({ worker: () => worker });
    await startSemantic();
    expect([semanticStatus().where, await of()]).toEqual(['worker', ['the flock', '', '']]);
  });
  it('...and what violence is told with is not what the line is of ("my husband drinks and beats me")', async () => {
    // "sheep" is drinking with abuse in it, "house" drinking, "rain" the flock with abuse in it
    const rows = [[100, 100, 0], [80, 60, 80], [0, 0, 100], [0, 0, 0]].flatMap((r) => [...r, 0, 0, 0, 0, 0]);
    const subjects = { names: ['drinking', 'abuse', 'the flock'], rows: Buffer.from(Int8Array.from(rows).buffer).toString('base64'), by: [0.1, 0.1, 0.1, 0.1], plus: [0, 0, 0, 0] };
    const server = small('a'), man = JSON.parse(String(server['manifest.json']));
    phone({ ...server, 'manifest.json': Buffer.from(JSON.stringify({ ...man, subjects })) });
    await startSemantic();
    expect([(await found('sheep')).speaksOf, (await found('house')).speaksOf, (await found('rain')).speaksOf]).toEqual(['abuse', 'drinking', 'the flock']);
  });
  it('searches that overlap are answered in turn, each with its own', async () => {
    phone();
    await startSemantic();
    expect((await Promise.all(['sheep', 'house', 'rain', 'sheep'].map((q) => found(q, 1)))).map((r) => [r[0].id, r[0].start])).toEqual([['bible/joel:2:27', 0], ['v1/letter', 10], ['v1/letter', 42], ['bible/joel:2:27', 0]]);
  });

  it('has the sums of a plain loop, over rows and a search of every size of number', async () => {
    const n = 53, d = 24, some = (/** @type {number} */ k) => Math.sin(k * 12.9898) * 43758.5453 % 1;   // (the same numbers each run)
    const rows = Array.from({ length: n }, (_, u) => Array.from({ length: d }, (__, k) => (u ? Math.round(some(u * d + k) * 127) : [127, -127, -128][k % 3])));
    const said = Float32Array.from({ length: d }, (_, k) => (k ? some(k + 900) : -1)), long = Math.hypot(...said);
    phone(pack('big', rows, rows.map((_, u) => u), rows.map(() => 0), rows.map((_, u) => 'v1/' + u)));
    configureSemantic({ importModule: async () => ({ env: { wasm: {} }, Tensor: class {}, InferenceSession: { create: async () => ({ inputNames: ['input_ids'], outputNames: ['h'], run: async () => ({ h: { data: said } }) }) } }) });
    await startSemantic();
    const plain = rows.map((r, u) => ({ id: 'v1/' + u, score: r.reduce((sum, x, k) => sum + x * said[k] / long, 0) / Math.hypot(...r) })).sort((a, b) => b.score - a.score);
    const got = await found('any', n);
    expect(ids(got)).toEqual(ids(plain));
    got.forEach((x, i) => expect(x.score, x.id).toBeCloseTo(plain[i].score, 4));
  });
});

describe('a start that failed', () => {
  const U = 'units-a.bin', GLUE = 'ort/ort-wasm-simd-threaded.mjs', PAGE = Buffer.from('<html>Sign in to this Wi-Fi</html>');
  it.each([
    ['no list of files', 'manifest.json', null], ['a page in place of the list', 'manifest.json', PAGE], ['no model', 'a.onnx', null], ['a page in place of the model', 'a.onnx', PAGE], ['no passages', U, null], ['the passages cut off', U, small('a')[U].subarray(0, 9)],
    ['no runtime', 'ort/ort-wasm-simd-threaded.wasm', null], ['not all of the runtime', GLUE, null],
  ])('with %s is made again after a while, behind a search', async (_, file, bytes) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = phone(), whole = t.server[file];
    t.server[file] = bytes;
    const waiting = semanticReady();
    expect([await startSemantic(), await waiting, await found(), await startSemantic()]).toEqual([false, false, null, false]);
    t.server[file] = whole;
    if (bytes === PAGE && file === 'manifest.json') await t.keep({ [file]: whole });   // (the service worker keeps no such page)
    expect([await startSemantic(), semanticStatus().status]).toEqual([false, 'failed']);   // (too soon)
    vi.setSystemTime(Date.now() + 31 * SECOND);
    expect(await found()).toBeNull();   // (and starts it)
    expect([await startSemantic(), ids(await found())]).toEqual([true, ['v1/letter', 'bible/joel:2:27']]);
  });

  it('again and again is asked for less and less often', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = phone({}), tries = [];
    for (let s = 0; s < 1200; s += 10) {
      const before = t.asked.length;
      await startSemantic();
      if (t.asked.length > before) tries.push(s);
      vi.setSystemTime(Date.now() + 10 * SECOND);
    }
    expect(tries).toEqual([0, 30, 90, 210, 450, 930]);
  });

  it('on a phone that cannot run it is the last', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = phone(small('a'), { runs: false });
    expect(await startSemantic()).toBe(false);
    vi.setSystemTime(Date.now() + 24 * HOUR);
    expect([await found(), await startSemantic(), await semanticReady(), t.made()]).toEqual([null, false, false, 1]);
  });

  it('on the worker, under several searches, is one load on the page', async () => {
    const t = phone(), dying = { request: async (op) => { if (op === 'meaning-start') return { ok: true, units: 3 }; throw new Error('search worker quiet'); } };
    configureSemantic({ worker: () => dying });
    expect([await startSemantic(), semanticStatus().where]).toEqual([true, 'worker']);
    expect(await Promise.all([found(), found(), found()])).toEqual([null, null, null]);
    expect([await startSemantic(), semanticStatus().where, t.made()]).toEqual([true, 'page', 1]);
  });
});

describe('a file on its way', () => {
  const until = (/** @type {AbortSignal} */ signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('given up'))));
  const sent = (read) => ({ ok: true, status: 200, redirected: false, body: { getReader: () => { let n = 0; return { read: () => read(n++) }; } } });
  it.each([
    ['that never answers is given up', (signal) => until(signal), 'given up'],
    ['that stops half way is given up', async (signal) => sent((n) => (n ? until(signal) : Promise.resolve({ value: new Uint8Array(3) }))), 'given up'],
    ['that is slow and goes on is waited for', async (signal) => sent((n) => Promise.race([until(signal), new Promise((go) => setTimeout(() => go(n < 8 ? { value: new Uint8Array([n]) } : { done: true }), 20))])), [0, 1, 2, 3, 4, 5, 6, 7]],
    ['that is another page is no file', async () => ({ ok: true, status: 200, redirected: true, arrayBuffer: async () => new ArrayBuffer(4) }), 'redirected'],
    ['that is not there is no file', async () => ({ ok: false, status: 404, redirected: false }), '404'],
  ])('%s', async (_, answer, what) => {
    vi.stubGlobal('fetch', (url, { signal }) => answer(signal));
    const got = await fetchSemanticFile('semantic/vocab.txt', 100).then((b) => [...new Uint8Array(b)], (e) => e.message);
    if (Array.isArray(what)) expect(got).toEqual(what); else expect(got).toContain(what);
  });
});

describe('a phone that holds a pack', () => {
  const PACK = (/** @type {string} */ name) => { const { [name + '.onnx']: model, ['units-' + name + '.bin']: units, 'vocab.txt': vocab, 'manifest.json': list } = small(name, ['v1/' + name, 'v1/other']); return { [name + '.onnx']: model, ['units-' + name + '.bin']: units, 'vocab.txt': vocab, 'manifest.json': list }; };
  const again = async () => { resetSemantic(); return [await startSemantic(), ids(await found('sheep', 1))]; };
  it('starts on it, and asks for nothing of it; one that holds none asks for it all', async () => {
    const t = phone({ ...small('new'), ...PACK('new') });
    expect(await semanticStored()).toBe(false);
    await t.keep(PACK('old'));
    expect([await semanticStored(), await again(), t.asked.filter((f) => !f.startsWith('ort/'))]).toEqual([true, [true, ['v1/old']], []]);
  });
  it('goes on with it while the next one comes, and has the next one once it is whole', async () => {
    const t = phone({ ...small('new'), ...PACK('new') }), next = PACK('new');
    await t.keep({ ...PACK('old'), 'units-older.bin': 'x', 'wordings-new.bin': 'the other translations’ words' });
    await again();
    await vi.waitFor(() => expect(t.kept()).not.toContain('units-older.bin'));
    await t.keep({ 'manifest.json': next['manifest.json'], 'units-new.bin': next['units-new.bin'] });
    expect(await again()).toEqual([true, ['v1/old']]);
    expect(t.kept()).toEqual(expect.arrayContaining(['units-new.bin', 'units-old.bin', 'old.onnx']));
    await t.keep({ 'new.onnx': next['new.onnx'] });
    expect(await again()).toEqual([true, ['v1/new']]);
    await vi.waitFor(() => expect(t.kept().filter((f) => !f.startsWith('ort/'))).toEqual(['manifest-held.json', 'manifest.json', 'new.onnx', 'units-new.bin', 'vocab.txt', 'wordings-new.bin']));
  });
});

describe('the shipped model', () => {
  const vocab = new Map(fs.readFileSync(path.join(ASSETS, 'semantic/vocab.txt'), 'utf8').split('\n').filter(Boolean).map((w, i) => [w, i]));
  it('reads a line as it was taught to, and His name as it learned it', () => {
    for (const [line, read] of [
      ['Hearken unto Me, O Israel; begat YahuShua!', [2963, 7520, 19662, 2033, 1010, 1051, 3956, 1025, 11693, 4017, 8038, 9825, 14691, 999]], ['Café naïve — “quoted” words… and 144,000 sealed', [7668, 15743, 1517, 1523, 9339, 1524, 2616, 1529, 1998, 14748, 1010, 2199, 10203]],
      ['antidisestablishmentarianism'.repeat(5), [100]], ['the lord’s sabbath-day 中文 x', [1996, 2935, 1521, 1055, 19546, 1011, 2154, 1746, 1861, 1060]],
    ]) expect([line, wordPieceIds(line, vocab)]).toEqual([line, read]);
    expect(meaningText('yeshua, Yahshua and YahuShua; yeshurun stays')).toBe('Jesus, Jesus and Jesus; yeshurun stays');
  });
  it('finds the verse a reader tells in other words', async () => {
    const at = (/** @type {string} */ p) => path.join(ASSETS, p);
    configureSemantic({ worker: () => null, url: (p) => pathToFileURL(at(p)).href, load: async (p) => own(fs.readFileSync(at(p))), importModule: (p) => import(pathToFileURL(at(p)).href) });
    expect(await startSemantic()).toBe(true);
    expect((await found('god says he lives among israel and his people will never be ashamed', 5))[0].id).toBe('bible/joel:2:27');
  }, 30000);
});
