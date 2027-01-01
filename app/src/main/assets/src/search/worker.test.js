/* The search worker. The index, what a first search reads of it and the meaning model are made there (worker-ops.js) and
   taken in by the page a share of each frame (worker-client.js, shares.js), so a reader types and scrolls while search
   gets ready. He is without search when a worker that fails is waited for and nobody takes its work over, and without
   the app, on a small phone, when the worker and the page both hold the model. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { searchWorker, resetSearchWorker } from './worker-client.js';
import { inShares } from './shares.js';
import { startSemantic, semanticDocs, semanticStatus, configureSemantic, resetSemantic } from './semantic.js';
import Whole from 'minisearch';   // (the vendored copy leaves out loadJSON and toJSON)
import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { indexAssembler, indexParts } from './index-transfer.js';
import { messagesIn } from './bytes.js';
import { loadKept, saveKept, KEPT_INDEX, KEPT_READ, SEARCH_CACHE_NAME } from './cache.js';
import { memoryCaches } from './caches.fixture.js';
import { readWarm, readExcerpts, packedKeys, unpackStore } from './warm-read.js';
import { encodeKjvTwin, parseKjvTwin, twinView } from './kjv-twin.js';
import './search-tables.fixture.js';

const G = /** @type {any} */ (globalThis);
/** What the worker does with a message: (message, post) => void. */
/** @type {(m: any, post: (r: any) => void) => void} */ let does = () => {};
/** The worker the page made last. @type {any} */ let made = null;
/** A worker in this thread: what crosses is cloned, as postMessage does, and comes a turn later. */
class WorkerHere {
  constructor() { made = this; this.gone = false; /** @type {any} */ this.onmessage = null; /** @type {any} */ this.onerror = null; /** @type {any} */ this.onmessageerror = null; }
  postMessage(/** @type {any} */ m) {
    does(structuredClone(m), (r) => {
      const data = structuredClone({ id: m.id, ...r });
      void Promise.resolve().then(() => { if (!this.gone && this.onmessage) this.onmessage({ data }); });
    });
  }
  terminate() { this.gone = true; }
}
/** A promise's state: 'pending', or what it came to. */
function watch(/** @type {Promise<any>} */ p) {
  const s = { state: /** @type {any} */ ('pending') };
  p.then((v) => { s.state = { value: v }; }, (e) => { s.state = { error: String(e && e.message) }; });
  return s;
}
/** Time passes, and what waited on it comes. */
const pass = (/** @type {number} */ ms) => vi.advanceTimersByTimeAsync(ms);
const HOUR = 60 * 60 * 1000;

beforeEach(() => { vi.stubGlobal('Worker', WorkerHere); resetSearchWorker(); resetSemantic(); });
afterEach(() => { resetSearchWorker(); resetSemantic(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('the page and a worker that may fail', () => {
  /** @type {Record<string, (post: (r: any) => void) => void>} */ let answers = {};
  const READY = { done: true, ok: true, status: 'ready', units: 3 };
  const ask = (/** @type {string} */ op, onPart = (/** @type {any} */ _m) => {}) => watch(/** @type {any} */ (searchWorker()).request(op, {}, onPart, 20000));
  /** `n` parts, one every 5 s, then the end. */
  const slowly = (/** @type {number} */ n, /** @type {any} */ part, /** @type {any} */ last) => (/** @type {(r: any) => void} */ post) => {
    let i = 0;
    const t = setInterval(() => { if (i++ < n) post(part); else { clearInterval(t); post(last); } }, 5000);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    answers = { hello: (post) => post({ done: true }) };
    does = (m, post) => { if (answers[m.op]) answers[m.op](post); };
    configureSemantic({ worker: searchWorker, load: () => Promise.reject(new Error('no files here')) });   // (this page's own start fails at once)
  });

  it('waits while an answer keeps coming, and gives up one that stopped', async () => {
    answers.restore = slowly(6, { part: 'p' }, { done: true });
    const parts = /** @type {any[]} */ ([]), slow = ask('restore', (m) => parts.push(m.part));
    await pass(40000);
    expect([slow.state.value?.done, parts.length]).toEqual([true, 6]);
    answers.restore = (post) => post({ part: 'p' });
    const quiet = ask('restore');
    await pass(19000);
    expect(quiet.state).toBe('pending');
    await pass(2000);
    expect(quiet.state.error).toMatch(/no answer/);
    expect(searchWorker()).toBeNull();
  });

  it('a worker that ran and died refuses what it was asked, and is there again after a while, three times', async () => {
    for (let i = 0; i < 4; i++) {
      const open = ask('never answered');
      await pass(0);
      (i % 2 ? made.onmessageerror : made.onerror)();
      await pass(0);
      expect(open.state.error).toBeTruthy();
      expect([made.gone, searchWorker()]).toEqual([true, null]);
      await pass(11 * 60 * 1000);
    }
    await pass(HOUR);
    expect(searchWorker()).toBeNull();
  });

  it('gone quiet on a meaning search, and given up by its caller as well, it is there again all the same', async () => {
    answers['meaning-start'] = (post) => post(READY);
    expect(await startSemantic()).toBe(true);
    const quiet = made, asked = watch(semanticDocs('love', (k) => k));
    await pass(20000);
    expect(asked.state).toEqual({ value: null });
    await pass(31000);
    expect(searchWorker()).not.toBeNull();
    expect([made === quiet, made.gone]).toEqual([false, false]);
  });

  it('where no worker can run, none is asked for again', async () => {
    answers = {};   // the first: its file never loads, so it never answers
    for (const W of [WorkerHere, undefined, class { constructor() { throw new Error('no workers here'); } }]) {
      resetSearchWorker();
      vi.stubGlobal('Worker', W);
      searchWorker();
      await pass(9000);
      expect(searchWorker()).toBeNull();
      await pass(HOUR);
      expect(searchWorker()).toBeNull();
    }
  });

  it('a part the page cannot take ends that request, never on half an index', async () => {
    answers.restore = (post) => { post({ part: 'p' }); post({ done: true }); };
    const r = ask('restore', () => { throw new Error('cannot take it'); });
    await pass(1000);
    expect(r.state).toEqual({ error: 'cannot take it' });
    expect(made.gone).toBe(false);
  });

  // Parts taken back to back left no frame between them: letters typed meanwhile showed up to 2 s late.
  it.each(['seen', 'hidden', 'drawing no frames'])('takes what comes a share of each frame, in order: a page %s', async (page) => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    if (page === 'hidden') vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');   // (its timers run once a second)
    if (page === 'drawing no frames') vi.stubGlobal('requestAnimationFrame', () => 0);
    answers.restore = (post) => { for (let i = 1; i <= 7; i++) post({ part: i }); post({ done: true }); };
    searchWorker();
    await pass(200);
    const parts = /** @type {number[]} */ ([]), r = ask('restore', (m) => { parts.push(m.part); clock += 9; });
    await pass(0);
    expect(parts).toEqual(page === 'hidden' ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3]);
    await pass(300);
    expect([parts, r.state.value?.done]).toEqual([[1, 2, 3, 4, 5, 6, 7], true]);
    // the page's own long reads the same, until nobody wants them
    let wanted = true;
    const steps = /** @type {number[]} */ ([]), read = function* () { for (let i = 1; i <= 7; i++) { steps.push(i); clock += 9; yield; } return 'read'; };
    const whole = watch(inShares(read())), dropped = watch(inShares(read(), () => wanted));
    wanted = false;
    await pass(300);
    expect([whole.state, dropped.state]).toEqual([{ value: 'read' }, { value: page === 'hidden' ? 'read' : undefined }]);
  });

  it('a slow download of the model is waited for; a worker gone quiet over it is not', async () => {
    answers['meaning-start'] = slowly(11, { alive: true }, READY);
    const slow = watch(startSemantic());
    await pass(61000);
    expect([slow.state, semanticStatus().where]).toEqual([{ value: true }, 'worker']);
    resetSemantic();
    delete answers['meaning-start'];
    const quiet = watch(startSemantic());
    await pass(31000);
    expect([quiet.state, semanticStatus().where]).toEqual([{ value: false }, 'page']);
  });

  it.each(['answers with an error', 'goes quiet', 'has died'])('the page takes the model over from a worker that %s, and never beside it', async (how) => {
    answers['meaning-start'] = (post) => post(READY);
    if (how === 'answers with an error') answers.meaning = (post) => post({ done: true, error: 'no session' });
    const beside = /** @type {string[]} */ ([]);
    configureSemantic({ load: (/** @type {string} */ f) => { if (!made.gone) beside.push(f); return Promise.reject(new Error('no files here')); } });
    await startSemantic();
    const first = made;
    if (how === 'has died') made.onerror();
    const q = watch(semanticDocs('love', (k) => k));
    await pass(11000);
    expect([q.state, semanticStatus().where, first.gone, beside]).toEqual([{ value: null }, 'page', true, []]);
    // the worker that comes back later takes the index, and never the model again
    let asked = 0;
    answers['meaning-start'] = () => { asked++; };
    await pass(HOUR);
    searchWorker();
    await semanticDocs('love', (k) => k);
    await pass(HOUR);
    expect(asked).toBe(0);
  });
});

/* A library of its own, the worker's side and the page's: a verse with its King James wording, letters, and answers that cite them. */
const KJV = { alpha: { 1: [{ n: 1, text: 'The lamp of the watchman burneth in the tower; and the gate is shut. Thou shalt keep the gate.' }, { n: 2, text: 'Whereof the keeper spake unto the porter, saying, Open thou the gate!' }] } };
const KJV_FILE = JSON.stringify(encodeKjvTwin(KJV, 'fixture')), KJV_URL = 'http://localhost/search-kjv-twin.json';
const LONG = 'The porter keeps the door of the house and the porter watches over the gate of the city by night. ';
const docs = [
  { id: 'v1', kind: 'verse', bookId: 'alpha', chapterNum: 1, verseNum: 1, translation: 'nkjv', title: '', text: 'The watchman lights his lamp in the tower, and the gate is closed. You shall keep the gate.' },
  { id: 'v2', kind: 'verse', bookId: 'alpha', chapterNum: 1, verseNum: 2, translation: 'nkjv', title: '', text: 'About this the keeper spoke to the doorman, saying, Open the gate!' },
  ...Array.from({ length: 40 }, (_, i) => ({ id: 'l' + i, kind: i % 3 ? 'letter' : 'answers', title: 'Letter ' + i, text: LONG.repeat(1 + (i % 4)) + 'YahuShua said the word ' + i + ' to the porter of the house.' })),
  { id: 'cites', kind: 'answers', title: 'Of Gates', text: 'The porter keeps the door. ~ [From “Letter 1” ~ Volume 3] ✦ The gate is shut by night. ~ [From “Nowhere At All” ~ Volume 2] ✦ No source here.' },
];

describe('what the worker makes is what the page would', () => {
  /** @type {typeof import('./worker-ops.js')} */ let ops;
  /** @type {any} */ let fetched;
  /** A worker newly started. */
  const fresh = async () => { vi.resetModules(); ops = await import('./worker-ops.js'); };
  beforeEach(async () => {
    vi.stubGlobal('caches', memoryCaches());
    fetched = vi.fn(async () => new Response(KJV_FILE));
    vi.stubGlobal('fetch', fetched);
    await fresh();
  });
  /** What the worker answers a message with, as it crosses. */
  const told = async (/** @type {any} */ m) => { const all = /** @type {any[]} */ ([]); await ops.handleWorkerMessage(m, (r) => all.push(structuredClone(r))); return all; };
  const pageIndex = (/** @type {Iterable<any>} */ parts) => { const a = indexAssembler(MiniSearch, buildMiniSearchOptions()); for (const m of parts) if (!m.done) a.take(m); return /** @type {any} */ (a.ms); };
  const json = (/** @type {any} */ ms) => JSON.stringify(Whole.prototype.toJSON.call(ms));
  /** Its index of the library, sent in two parts. */
  const built = async (/** @type {any} */ end = {}) => {
    await told({ op: 'build-add', key: 'k', first: true, docs: docs.slice(0, 20) });
    await told({ op: 'build-add', key: 'k', docs: docs.slice(20) });
    return pageIndex(await told({ op: 'build-end', key: 'k', save: null, ...end }));
  };
  /** What a first search needs of it, as the page receives it. */
  const warm = async (/** @type {string|null} */ twin, key = 'k') => {
    const all = await told({ op: 'warm', key, twin }), part = (/** @type {string} */ p) => all.find((m) => m.part === p);
    const end = all[all.length - 1];
    if (end.error) return { end };
    return { end, O: part('originals').keys, S: part('shingles').keys, store: unpackStore(part('store').store), X: all.filter((m) => m.part === 'excerpts').flatMap((m) => m.entries) };
  };
  /** The same, read by the page of its own index. */
  function expectPageRead(/** @type {any} */ got, /** @type {any} */ ms, /** @type {boolean} */ withKjv) {
    const want = readWarm(ms, withKjv ? twinView(parseKjvTwin(JSON.parse(KJV_FILE)), ms) : null);
    for (const [keys, map] of [[got.O, want.O], [got.S, want.S]]) {
      expect(keys.keys.length).toBe(map.size);
      for (const [k, texts] of map) expect(Array.from(packedKeys(keys).get(k) || [])).toEqual(texts);
      for (const k of [0, 9, 4294967294]) expect(packedKeys(keys).get(k)).toBeUndefined();   // a line no text has
    }
    const plain = (/** @type {any} */ st) => Object.fromEntries(Object.entries(st).filter(([k]) => k !== 'ms').map(([k, v]) => [k, ArrayBuffer.isView(v) ? Array.from(/** @type {any} */ (v)) : v]));
    expect(plain(got.store)).toEqual(plain(want.store));
    expect(got.X).toEqual([...readExcerpts(ms)].map(([id, ps]) => [id, ps.map((p) => ({ toks: p.toks.join(' '), src: p.src }))]));
  }

  it('the index, kept under the name the page gives, and not without one', async () => {
    const page = new MiniSearch(buildMiniSearchOptions());
    page.addAll(docs);
    const same = json(Whole.loadJSON(json(page), buildMiniSearchOptions()));
    expect(json(await built({ save: null })) === same).toBe(true);
    expect(G.caches.stores.size).toBe(0);
    await built({ save: 'mine' });
    expect(json(pageIndex(messagesIn(/** @type {ArrayBuffer} */ (await loadKept(KEPT_INDEX, 'mine'))))) === same).toBe(true);
  });

  it('what a first search reads, with the King James words, the answers\u2019 excerpts and the letters they cite', async () => {
    const ms = await built();
    const got = /** @type {any} */ (await warm(KJV_URL));
    expectPageRead(got, ms, true);
    expect(got.X.find((/** @type {any} */ x) => x[0] === 'cites')[1].map((/** @type {any} */ p) => p.src)).toEqual(['l1', null, null]);
    expect((await warm(KJV_URL)).end.error).toMatch(/no index/);   // it let the index go: the page reads from here on
  });

  it('reads ahead with the words it is told of, and again when the page asks with others', async () => {
    let ms = await built({ warm: { twin: KJV_URL } });
    let got = /** @type {any} */ (await warm(KJV_URL));
    expect(got.end.ahead).toBe(true);
    expectPageRead(got, ms, true);
    ms = await built({ warm: { twin: KJV_URL } });
    got = await warm(null);
    expect(got.end.ahead).toBe(false);
    expectPageRead(got, ms, false);
    fetched.mockImplementation(async () => new Response('gone', { status: 404 }));
    await fresh();
    await built({ warm: { twin: KJV_URL } });
    expect((await warm(KJV_URL)).end.error).toMatch(/404/);
  });

  it('keeps that read: the next open makes none, and never takes another\u2019s', async () => {
    /** An open of the app: a new worker takes the kept index in. */
    const open = async (/** @type {string} */ sig, /** @type {string|null} */ twin) => {
      await fresh();
      const ms = pageIndex(await told({ op: 'restore', sig, key: 'r', warm: { twin } }));
      return { ms, got: /** @type {any} */ (await warm(twin, 'r')) };
    };
    for (const sig of ['mine', 'another']) {
      await saveKept(KEPT_INDEX, sig, indexParts(await built()));
      const first = await open(sig, KJV_URL);
      expect(first.got.end.kept).toBe(false);
      expectPageRead(first.got, first.ms, true);
      const before = fetched.mock.calls.length, second = await open(sig, KJV_URL);
      expect([second.got.end.kept, fetched.mock.calls.length]).toEqual([true, before]);
      expectPageRead(second.got, second.ms, true);
      const without = await open(sig, null);
      expect(without.got.end.kept).toBe(false);
      expectPageRead(without.got, without.ms, false);
      expect((await open(sig, KJV_URL)).got.end.kept).toBe(false);
    }
    // one cut short on the disk is made anew
    const c = await G.caches.open(SEARCH_CACHE_NAME), was = await c.match(KEPT_READ);
    await c.put(KEPT_READ, new Response((await was.clone().arrayBuffer()).slice(0, -5), { headers: was.headers }));
    expect((await open('another', KJV_URL)).got.end.kept).toBe(false);
    expect((await open('another', KJV_URL)).got.end.kept).toBe(true);
  });

  it('an index is kept even when its read is never asked for', async () => {
    const kept = async () => !!(await loadKept(KEPT_INDEX, 'mine'));
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    await built({ save: 'mine', warm: { twin: KJV_URL } });
    expect(await kept()).toBe(false);   // (the read a search waits for comes first)
    await pass(3000);
    vi.useRealTimers();
    await vi.waitFor(async () => { expect(await kept()).toBe(true); });
    await G.caches.delete(SEARCH_CACHE_NAME);
    await built({ save: 'mine', warm: { twin: KJV_URL } });
    await told({ op: 'let-go', key: 'k' });
    expect(await kept()).toBe(true);
  });

  it('says it is alive while the model comes in, and that it did not', async () => {
    vi.useFakeTimers();
    const sem = await import('./semantic.js');
    sem.configureSemantic({ load: () => new Promise((_r, no) => { setTimeout(() => no(new Error('dropped')), 12000); }) });
    const said = /** @type {any[]} */ ([]);
    void ops.handleWorkerMessage({ id: 7, op: 'meaning-start', base: 'http://localhost/' }, (m) => said.push(m));
    await pass(HOUR);
    expect(said).toEqual([{ id: 7, alive: true }, { id: 7, alive: true }, expect.objectContaining({ id: 7, done: true, ok: false })]);
  });

  it('reads the other translations\u2019 words once, lets them go when nobody asks, and asks again for a file that failed', async () => {
    const [{ gzipSync }, { DecompressionStream }, { packOf }] = await Promise.all(['node:zlib', 'node:stream/web', '../../../../../../tools/build-wordings.mjs'].map((m) => import(/* @vite-ignore */ m)));
    vi.stubGlobal('DecompressionStream', DecompressionStream);   // (a worker has it; the test page may not)
    const said = { nkjv: 'The LORD shall preserve you from all evil.', ebr: 'Yahweh, will keep thee from all harm, He will keep thy life.' };
    const texts = Object.fromEntries(Object.entries(said).map(([id, text]) => [id, { psalms: { 1: new Map([[1, text]]) }, matthew: { 1: new Map([[1, 'And the porter opened the door.']]) } }]));
    const file = gzipSync(packOf(texts, ['psalms', 'matthew'], Object.keys(said)).whole);
    fetched.mockReset().mockImplementationOnce(async () => new Response('no such file')).mockImplementation(async () => new Response(file));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const ask = async (/** @type {any} */ words) => (await told({ op: 'wordings', url: 'http://localhost/wordings.bin', ask: words }))[0];
    const line = { typed: 'he will keep thy life', own: 'nkjv', ownNew: 'nkjv', small: [], forms: [] };
    expect((await ask({})).error).toBeTruthy();
    expect(await ask({})).toMatchObject({ answer: null });
    expect((await ask(line)).answer.line[0].says.map((/** @type {any} */ s) => s[0])).toContain('ebr');
    expect(fetched).toHaveBeenCalledTimes(2);
    await pass(6 * 60 * 1000);
    await ask(line);
    expect(fetched).toHaveBeenCalledTimes(3);
  });
});

describe('the engine, with the worker and without', () => {
  const entry = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ text) => ({ id, num: 1, title, paragraphs: [{ text }] });
  const WORDS = ['shepherd', 'still', 'waters', 'righteous', 'cedar', 'lebanon', 'mercy', 'grace'];
  const LIBRARY = {
    BOOKS: { psalms: { id: 'psalms', title: 'Psalms', chapters: [{ num: 23, sections: [{ heading: '', verses: Array.from({ length: 1200 }, (_, i) => ({ n: i + 1, text: 'The LORD is my ' + WORDS[i % 8] + ' and ' + WORDS[(i * 3) % 8] + ' verse ' + i })) }] }] } },
    WTLB_ONE: [entry('w1', 'The Gate Kept', 'Keep the gate of the house by night and by day, for the porter watches.'), entry('w2', 'Still Waters', 'Beside the still waters the lamb lies down.')],
    ANSWERS: [entry('a1', 'Of Gates', 'Keep the gate of the house by night. ~ [From “The Gate Kept” ~ Words To Live By: Part One] ✦ The lamb lies down. ~ [From “Still Waters” ~ Words To Live By: Part One]')],
  };
  const ASKED = ['shepherd waters', 'the lord is my cedar', 'verse 1199', 'keep the gate of the house', 'still waters lamb'];
  /** The engine of a page opened now, and what it answers. */
  async function opened() {
    vi.resetModules();
    const E = (await import('./engine.js')).VotSearchMini;
    await E.init();
    const found = [];
    for (const q of ASKED) found.push((await E.search(q)).results.map((/** @type {any} */ r) => r.doc.ref + ' ' + r.doc.title));
    return { found, stats: E.getStats(), state: E.getState() };
  }
  /** What a page with no worker answers. @type {any} */ let alone;
  /** @type {typeof import('./worker-ops.js').handleWorkerMessage} */ let worker;
  beforeEach(async () => {
    for (const [k, v] of Object.entries(LIBRARY)) vi.stubGlobal(k, v);
    vi.stubGlobal('caches', memoryCaches());
    if (!alone) { vi.stubGlobal('Worker', undefined); alone = await opened(); }
    vi.stubGlobal('Worker', WorkerHere);
    vi.stubGlobal('caches', memoryCaches());
    worker = (await import('./worker-ops.js')).handleWorkerMessage;
  });

  it('answers the same, from what the worker built and read, and from what it kept', async () => {
    expect(alone.found.every((/** @type {any[]} */ f) => f.length)).toBe(true);
    expect(alone.stats.builtIn).toBeUndefined();
    does = (m, post) => { void worker(m, post); };
    const first = await opened();
    expect(first.stats).toMatchObject({ builtIn: 'worker', warmIn: 'worker', excerptsIn: 'worker', docCount: 1203 });
    expect(first.found).toEqual(alone.found);
    await vi.waitFor(() => { expect(G.caches.stores.get(SEARCH_CACHE_NAME)?.size).toBe(2); });
    const next = await opened();
    expect(next.stats).toMatchObject({ cached: true, restoredIn: 'worker', warmIn: 'worker' });
    expect(next.found).toEqual(alone.found);
  });

  it.each(['restore', 'build-add', 'build-end', 'warm'])('does for itself what the worker fails at: %s', async (op) => {
    does = (m, post) => { if (m.op === op) post({ done: true, error: 'refused' }); else void worker(m, post); };
    const E = await opened();
    expect(E.found).toEqual(alone.found);
    expect(E.state).toMatchObject({ ready: true, originals: 'ready' });
  });
});
