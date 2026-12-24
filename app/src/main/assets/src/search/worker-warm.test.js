/* The warm read on the search worker (search200 h8 round 2, 2026-11-04): the originals' keys, the runs and the token
   store the worker reads of the index it just built or restored, with the KJV wording read from the page's file,
   arrive on the page as the page reads them itself (warm-read.js readWarm on the page's own index and wording). A key
   it does not hold, or a wording file it cannot read, is an error: the page reads them then. Synthetic texts only. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { indexAssembler } from './index-transfer.js';
import { readWarm, readExcerpts, packKeys, packedKeys, originalDocs, keyNumber, sentenceKey } from './warm-read.js';
import { encodeKjvTwin, parseKjvTwin, twinView } from './kjv-twin.js';

const BIBLE = {
  alpha: {
    1: [
      { n: 1, text: 'The lamp of the watchman burneth in the tower; and the gate is shut. Thou shalt keep the gate.' },
      { n: 2, text: 'Whereof the keeper spake unto the porter, saying, Open thou the gate!' },
    ],
  },
};
const TWIN_JSON = JSON.stringify(encodeKjvTwin(BIBLE, 'fixture'));
const LONG = 'The porter keeps the door of the house and the porter watches over the gate of the city by night. ';
/** Its first sentence's key: a verse's KJV wording is keyed beside its own. */
const KJV_SENTENCE = keyNumber(/** @type {string} */ (sentenceKey('The lamp of the watchman burneth in the tower')));
const docs = [
  { id: 'v1', kind: 'verse', bookId: 'alpha', chapterNum: 1, verseNum: 1, translation: 'nkjv', title: '', text: 'The watchman lights his lamp in the tower, and the gate is closed. You shall keep the gate.' },
  { id: 'v2', kind: 'verse', bookId: 'alpha', chapterNum: 1, verseNum: 2, translation: 'nkjv', title: '', text: 'About this the keeper spoke to the doorman, saying, Open the gate!' },
  ...Array.from({ length: 40 }, (_, i) => ({ id: 'l' + i, kind: i % 3 ? 'letter' : 'answers', title: 'Letter ' + i, text: LONG.repeat(1 + (i % 4)) + 'YahuShua said the word ' + i + ' to the porter of the house.' })),
  { id: 'w1', kind: 'wtlb', title: 'Words', text: LONG + 'Ears to Hear.' },
  { id: 'a-cite', kind: 'answers', title: 'Of Gates', text: 'The porter keeps the door. ~ [From “Letter 1” ~ Volume 3] ✦ The gate is shut by night. ~ [From “Nowhere At All” ~ Volume 2] ✦ No source here.' },
];

/* worker-ops.js keeps the index it last built and the KJV wording it last read (by its file) at module scope, as the
   worker does for a session; each test starts on a fresh worker, so a wording an earlier test read is not taken as
   read here (a test that asks for the file must see it fetched). */
/** @type {typeof import('./worker-ops.js').handleWorkerMessage} */
let handleWorkerMessage;
beforeEach(async () => {
  vi.resetModules();
  ({ handleWorkerMessage } = await import('./worker-ops.js'));
});
afterEach(() => vi.unstubAllGlobals());

/** The index the page makes of the messages. */
function pageIndex(/** @type {any[]} */ msgs) {
  const asm = indexAssembler(MiniSearch, buildMiniSearchOptions());
  for (const m of msgs) asm.take(m);
  return asm.ms;
}
/** Build on the worker, under `key`; the page's index as it assembles it from the parts. `end`: more of build-end's message. */
async function buildThere(/** @type {string} */ key, /** @type {any} */ end = {}) {
  const posts = /** @type {any[]} */ ([]);
  await handleWorkerMessage({ id: 1, op: 'build-add', key, first: true, docs: structuredClone(docs) }, (m) => posts.push(structuredClone(m)));
  await handleWorkerMessage({ id: 2, op: 'build-end', key, save: null, ...end }, (m) => posts.push(structuredClone(m)));
  return pageIndex(posts.filter((p) => p.id === 2 && !p.done));
}
/** Ask the worker for its warm read; what the page receives. */
async function warmThere(/** @type {any} */ msg) {
  const posts = /** @type {any[]} */ ([]);
  await handleWorkerMessage({ id: 3, op: 'warm', ...msg }, (m) => posts.push(structuredClone(m)));
  /** @type {any} */ let O = null;
  /** @type {any} */ let S = null;
  /** @type {any} */ let store = null;
  const X = new Map();
  const words = /** @type {string[]} */ ([]);
  const ids = new Map();
  for (const m of posts) {
    if (m.part === 'excerpts') for (const [k, v] of m.entries) X.set(k, v);
    else if (m.part === 'originals') O = m.keys;
    else if (m.part === 'shingles') S = m.keys;
    else if (m.part === 'words') { for (const k of m.keys) ids.set(k, ids.size); words.push(...m.words); }
    else if (m.part === 'store') store = { words, ids, ...m.store };
  }
  return { O, S, store, X, parts: posts.filter((m) => m.part === 'excerpts').length, done: posts[posts.length - 1] };
}
/** The packed keys `got` answer as the map `want` does, and hold no key more. */
function sameKeys(/** @type {any} */ got, /** @type {Map<number, number[]>} */ want) {
  const packed = packedKeys(got);
  expect(got.keys.length).toBe(want.size);
  for (const [k, texts] of want) expect(Array.from(packed.get(k) || []), String(k)).toEqual(texts);
}
const plain = (/** @type {any} */ st) => { const { ms: _ms, ...rest } = st; for (const k of Object.keys(rest)) if (ArrayBuffer.isView(rest[k])) rest[k] = Array.from(/** @type {any} */ (rest[k])); return rest; };

describe('warm on the worker', () => {
  it('reads what the page reads, with the KJV wording from the page\'s file', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 })));
    vi.stubGlobal('fetch', fetch);
    const page = await buildThere('b1');
    const got = await warmThere({ key: 'b1', twin: 'http://localhost/search-kjv-twin.json' });
    expect(got.done).toMatchObject({ done: true });
    expect(got.done.error).toBeUndefined();
    expect(fetch).toHaveBeenCalledWith('http://localhost/search-kjv-twin.json');
    const V = twinView(parseKjvTwin(JSON.parse(TWIN_JSON)), page);
    expect(V).not.toBeNull();
    const want = readWarm(page, V);
    sameKeys(got.O, want.O);
    sameKeys(got.S, want.S);
    expect(plain(got.store)).toEqual(plain(want.store));
    expect(want.O.size).toBeGreaterThan(5);
    expect(want.S.size).toBeGreaterThan(5);
    // the KJV wording is in: a verse's KJV sentence is a key, and its tokens follow its own in the store
    expect(want.O.has(KJV_SENTENCE)).toBe(true);
  });

  it('reads an index restored from the warm cache as it reads a built one (every launch after the first)', async () => {
    const built = await buildThere('b5');
    const stored = new Response(JSON.stringify(built), { headers: { 'x-vot-index-sig': 'sig-1' } });
    vi.stubGlobal('caches', { open: async () => ({ match: async () => stored.clone() }) });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 }))));
    const posts = /** @type {any[]} */ ([]);
    await handleWorkerMessage({ id: 4, op: 'restore', sig: 'sig-1', key: 'r1' }, (m) => posts.push(structuredClone(m)));
    const page = pageIndex(posts.filter((p) => !p.done));
    const got = await warmThere({ key: 'r1', twin: 'http://localhost/search-kjv-twin.json' });
    expect(got.done.error).toBeUndefined();
    const want = readWarm(page, twinView(parseKjvTwin(JSON.parse(TWIN_JSON)), page));
    expect(want.O.size).toBeGreaterThan(5);
    sameKeys(got.O, want.O);
    sameKeys(got.S, want.S);
    expect(plain(got.store)).toEqual(plain(want.store));
  });

  /* W7d: the Answers excerpts are read there too, after the store, a part of EXCERPT_PART topics at a time. */
  it('reads the Answers excerpts as the page reads them, each with the original it cites', async () => {
    const page = await buildThere('b6');
    const got = await warmThere({ key: 'b6', twin: null });
    expect(got.done.error).toBeUndefined();
    const want = readExcerpts(page);
    expect([...got.X]).toEqual([...want]);
    // 14 answers topics of the fixture's 40 letters and the cited one, in parts of up to 5
    expect(got.X.size).toBe(15);
    expect(got.parts).toBe(3);
    const cited = got.X.get('a-cite');
    expect(cited.map((/** @type {any} */ p) => p.src)).toEqual(['l1', null, null]);
    expect(cited[0].toks).toEqual(['the', 'porter', 'keeps', 'the', 'door', 'from', 'letter', '1', 'volume', '3']);
    expect(got.done.excerptsMs).toBeGreaterThanOrEqual(0);
  });

  it('reads without a wording when the page has none', async () => {
    const page = await buildThere('b2');
    const got = await warmThere({ key: 'b2', twin: null });
    const want = readWarm(page, null);
    sameKeys(got.O, want.O);
    expect(plain(got.store)).toEqual(plain(want.store));
  });

  it('an index it no longer holds, or a wording it cannot read, is an error', async () => {
    await buildThere('b3');
    expect((await warmThere({ key: 'other', twin: null })).done.error).toMatch(/no index/);
    await buildThere('b4');
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('nope', { status: 404 }))));
    expect((await warmThere({ key: 'b4', twin: 'http://localhost/elsewhere.json' })).done.error).toMatch(/kjv twin/);
    // it let the index go once asked
    expect((await warmThere({ key: 'b4', twin: null })).done.error).toMatch(/no index/);
  });

  /* W7c: a build-end or restore naming the wording starts the read there, while the page takes the index in. */
  const URL_TWIN = 'http://localhost/search-kjv-twin.json';
  it('a build-end naming the wording reads ahead: the warm asked with it is that read, the same as one read then', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 })));
    vi.stubGlobal('fetch', fetch);
    const page = await buildThere('a1', { warm: { twin: URL_TWIN } });
    const got = await warmThere({ key: 'a1', twin: URL_TWIN });
    expect(got.done).toMatchObject({ done: true, ahead: true });
    expect(got.done.error).toBeUndefined();
    const want = readWarm(page, twinView(parseKjvTwin(JSON.parse(TWIN_JSON)), page));
    sameKeys(got.O, want.O);
    sameKeys(got.S, want.S);
    expect(plain(got.store)).toEqual(plain(want.store));
    expect(want.O.has(KJV_SENTENCE)).toBe(true);
  });

  it('a warm asked with another wording than the one named is read anew, with that one', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 }))));
    const page = await buildThere('a2', { warm: { twin: null } });
    const got = await warmThere({ key: 'a2', twin: URL_TWIN });
    expect(got.done).toMatchObject({ done: true, ahead: false });
    const want = readWarm(page, twinView(parseKjvTwin(JSON.parse(TWIN_JSON)), page));
    sameKeys(got.O, want.O);
    expect(plain(got.store)).toEqual(plain(want.store));
    // and named the other way: asked with none, read with none
    const page2 = await buildThere('a3', { warm: { twin: URL_TWIN } });
    const got2 = await warmThere({ key: 'a3', twin: null });
    expect(got2.done).toMatchObject({ done: true, ahead: false });
    const want2 = readWarm(page2, null);
    sameKeys(got2.O, want2.O);
    expect(plain(got2.store)).toEqual(plain(want2.store));
  });

  it('a restore naming the wording reads ahead too', async () => {
    const built = await buildThere('a4');
    const stored = new Response(JSON.stringify(built), { headers: { 'x-vot-index-sig': 'sig-2' } });
    vi.stubGlobal('caches', { open: async () => ({ match: async () => stored.clone() }) });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 }))));
    const posts = /** @type {any[]} */ ([]);
    await handleWorkerMessage({ id: 4, op: 'restore', sig: 'sig-2', key: 'r2', warm: { twin: URL_TWIN } }, (m) => posts.push(structuredClone(m)));
    const page = pageIndex(posts.filter((p) => !p.done));
    const got = await warmThere({ key: 'r2', twin: URL_TWIN });
    expect(got.done).toMatchObject({ done: true, ahead: true });
    const want = readWarm(page, twinView(parseKjvTwin(JSON.parse(TWIN_JSON)), page));
    sameKeys(got.O, want.O);
    sameKeys(got.S, want.S);
    expect(plain(got.store)).toEqual(plain(want.store));
  });

  it('a wording it cannot read, named ahead, is the error of the warm, as before', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('nope', { status: 404 }))));
    await buildThere('a5', { warm: { twin: 'http://localhost/elsewhere.json' } });
    expect((await warmThere({ key: 'a5', twin: 'http://localhost/elsewhere.json' })).done.error).toMatch(/kjv twin/);
  });

  it('the warm-cache write waits until the read ahead is asked for, or SAVE_LATE_MS', async () => {
    const put = vi.fn(() => Promise.resolve());
    vi.stubGlobal('caches', { open: () => Promise.resolve({ put, match: () => Promise.resolve(undefined) }) });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 }))));
    await buildThere('a6', { save: 'sig-a6', warm: { twin: URL_TWIN } });
    expect(put).not.toHaveBeenCalled();
    await warmThere({ key: 'a6', twin: URL_TWIN });
    expect(put).toHaveBeenCalledTimes(1);
    expect(/** @type {any} */ (put.mock.calls[0])[1].headers.get('x-vot-index-sig')).toBe('sig-a6');
    // never asked: written a little later all the same
    vi.useFakeTimers();
    try {
      await buildThere('a7', { save: 'sig-a7', warm: { twin: URL_TWIN } });
      expect(put).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(3000);
      expect(put).toHaveBeenCalledTimes(2);
      expect(/** @type {any} */ (put.mock.calls[1])[1].headers.get('x-vot-index-sig')).toBe('sig-a7');
    } finally {
      vi.useRealTimers();
    }
  });
  it('let-go: an index the page will not ask for is let go at once, its waiting warm-cache write done (hub review 12-03)', async () => {
    const put = vi.fn(() => Promise.resolve());
    vi.stubGlobal('caches', { open: () => Promise.resolve({ put, match: () => Promise.resolve(undefined) }) });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(TWIN_JSON, { status: 200 }))));
    await buildThere('a8', { save: 'sig-a8', warm: { twin: URL_TWIN } });
    expect(put).not.toHaveBeenCalled();
    const posts = /** @type {any[]} */ ([]);
    await handleWorkerMessage({ id: 4, op: 'let-go', key: 'other' }, (m) => posts.push(m));
    expect(put).not.toHaveBeenCalled();   // another key: nothing let go
    await handleWorkerMessage({ id: 5, op: 'let-go', key: 'a8' }, (m) => posts.push(m));
    expect(put).toHaveBeenCalledTimes(1);
    expect(posts.map((m) => m.done)).toEqual([true, true]);
    expect((await warmThere({ key: 'a8', twin: URL_TWIN })).done.error).toMatch(/no index/);
  });
});

/* The keys travel packed (12-23): asked as the map they were made from, with no map made again on the page. */
describe('packed keys', () => {
  it('give each key its texts, in their order, and nothing under a key not there', () => {
    const M = new Map([[keyNumber('the gate is shut by night'), [70000, 0]], [keyNumber('the porter keeps the door'), [5]], [4294967295, [0, 5, 70000]], [8, [0]]]);
    const packed = packedKeys(structuredClone(packKeys(M)));
    for (const [k, texts] of M) expect(Array.from(packed.get(k) || [])).toEqual(texts);
    for (const k of [keyNumber('the gate is shut by day'), keyNumber(''), 0, 9, 4294967294]) expect(packed.get(k)).toBeUndefined();
    expect(packedKeys(packKeys(new Map())).get(8)).toBeUndefined();
  });

  it('the originals\' texts are asked of the index: a verse, a letter, never an Answers topic', async () => {
    const page = await buildThere('p1');
    const D = originalDocs(page);
    const want = readWarm(page, null).D;
    expect([...D]).toEqual([...want]);
    expect(D.get('v1')).toBe(want.get('v1'));
    expect([D.has('l1'), D.has('a-cite'), D.has('nothing')]).toEqual([true, false, false]);
    expect(D.get('a-cite')).toBeUndefined();
  });
});
