/* What search keeps between opens (cache.js, index-transfer.js, bytes.js), so an open takes the index in instead of
   making it again. What must never happen to a reader: an update, or another edition, searched in the index of the one
   before; a half-loaded library kept as if it were whole; a phone with no room left where his own words will not save;
   and a browser that keeps nothing, where search does not work. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Whole from 'minisearch';   // (the vendored copy leaves out loadJSON and toJSON)
import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { buildDocs } from './index-builder.js';
import { dataSignature, loadKept, saveKept, clearCached, dropForRoom, KEPT_INDEX, KEPT_READ, HOLD_INDEX_MS, SEARCH_CACHE_NAME, MS_INDEX_VERSION, CORPUS_CONTENT_VERSION } from './cache.js';
import { bytesOf, messagesIn } from './bytes.js';
import { atOnce } from './shares.js';
import { indexParts, indexAssembler } from './index-transfer.js';
import { memoryCaches } from './caches.fixture.js';
import './search-tables.fixture.js';

const G = /** @type {any} */ (globalThis);
/** What is kept under a name, read back; null when nothing is. */
const kept = async (/** @type {string} */ sig, what = KEPT_INDEX) => { const b = await loadKept(what, sig); return b && [...messagesIn(b)]; };

beforeEach(() => { vi.stubGlobal('caches', memoryCaches()); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('whose index it is', () => {
  const TEXT = { john: { 3: [{ n: 16, text: 'a verse' }] } };
  /** An index's name when the app holds `held`. */
  const name = (/** @type {string} */ edition, /** @type {Record<string, any>} */ held = {}) => {
    Object.assign(G, held);
    try { return dataSignature(edition); } finally { for (const k of Object.keys(held)) delete G[k]; }
  };

  it('has another name for whatever else would be in it', () => {
    const overKjv = { TRANSLATION_OPTIONS: [{ id: 'rkjv', base: 'kjv' }], BIBLE_RKJV: TEXT };
    const names = [
      name('nkjv'),
      name('nkjv', { LETTERS_V1: [{ id: 'one letter more' }] }),
      name('nkjv', { BOOKS: { genesis: { chapters: [{}] } } }),
      name('nkjv', { BOOKS: { genesis: { chapters: [{}, {}] } } }),
      name('kjv'),                                      // built before the edition's file had loaded: only part of it
      name('kjv', { BIBLE_KJV: TEXT }),
      name('rkjv', overKjv),                            // an edition laid over another, and that one not there yet
      name('rkjv', { ...overKjv, BIBLE_KJV: TEXT }),
      name('nkjv', { __votOtherCorpus: ['./src/data/answers.js'] }),   // a text served from another version of the app
    ];
    expect(new Set(names).size).toBe(names.length);
    expect(names[0].split('|')).toEqual(expect.arrayContaining(['v:' + MS_INDEX_VERSION, 'cv:' + CORPUS_CONTENT_VERSION]));
  });

  it('keeps its name when nothing in it changed', () => {
    expect(name('nkjv', { BIBLE_NKJV: TEXT, __votOtherCorpus: [] })).toBe(name('nkjv'));
  });
});

describe('kept, and taken in again', () => {
  const OPTIONS = { fields: ['title', 'text'], storeFields: ['title', 'text', 'kind'], idField: 'id' };
  const WORDS = ['grace', 'mercy', 'shepherd', 'still', 'waters', 'righteous', 'flourish', 'cedar', 'lebanon', 'love'];
  // many short texts, and a few as long as letters
  const docs = Array.from({ length: 3000 }, (_, i) => ({
    id: 'd' + i, kind: i % 50 ? 'verse' : 'letter', title: i % 50 ? '' : 'Letter “' + i + '” ✦',
    text: Array.from({ length: i % 50 ? 20 : 4000 }, (_, k) => WORDS[(i * 3 + k * 7) % WORDS.length]).join(' ') + ' w' + i,
  }));
  const index = (/** @type {any[]} */ of, nextId = 0) => { const ms = /** @type {any} */ (new MiniSearch(OPTIONS)); ms._nextId = nextId; ms.addAll(of); return ms; };
  const json = (/** @type {any} */ ms) => JSON.stringify(Whole.prototype.toJSON.call(ms));
  const assembled = (/** @type {Iterable<any>} */ parts) => { const a = indexAssembler(MiniSearch, OPTIONS); for (const m of parts) a.take(m); return /** @type {any} */ (a.ms); };

  it.each([
    ['kept as bytes', (/** @type {any} */ ms) => messagesIn(/** @type {ArrayBuffer} */ (atOnce(bytesOf(indexParts(ms))).buffer))],
    ['handed over by the worker', (/** @type {any} */ ms) => Array.from(indexParts(ms), (m) => structuredClone(m))],
  ])('an index %s is the same index', (_how, across) => {
    for (const ms of [index(docs), index([]), index(docs.slice(0, 2), 65535)]) {   // (the last: numbers past two bytes)
      const back = assembled(across(ms)), same = /** @type {any} */ (Whole.loadJSON(json(ms), OPTIONS));
      expect(json(back) === json(same)).toBe(true);
      expect([...back._index.keys()]).toEqual([...same._index.keys()]);
      for (const q of ['shepherd waters', 'letter 450', 'w1']) expect(back.search(q).map((/** @type {any} */ r) => r.id)).toEqual(ms.search(q).map((/** @type {any} */ r) => r.id));
    }
  });

  it('comes in parts small enough to take between two frames', () => {
    const [head, ...parts] = indexParts(index(docs));
    expect(head.head).toBeTruthy();
    expect(Math.max(...parts.map((m) => (m.postings ? m.postings.byteLength : JSON.stringify(m).length)))).toBeLessThan(600000);
  });

  it('is not taken under another name, nor in the form an older version kept it', async () => {
    await saveKept(KEPT_INDEX, 'before', [{ a: 1 }]);
    expect(await kept('after')).toBeNull();
    const c = await G.caches.open(SEARCH_CACHE_NAME);
    await c.put(KEPT_INDEX, new Response('{"documentCount":1}', { headers: { 'content-type': 'application/json', 'x-vot-index-sig': 'after' } }));
    expect(await kept('after')).toBeNull();
    // and the next one takes its place: one index is ever kept, and what was read of it
    await saveKept(KEPT_INDEX, 'after', [{ b: 2 }]);
    await saveKept(KEPT_READ, 'after', [{ c: Uint32Array.of(1, 4294967295) }]);
    expect([await kept('after'), await kept('after', KEPT_READ)]).toEqual([[{ b: 2 }], [{ c: Uint32Array.of(1, 4294967295) }]]);
    expect(G.caches.stores.get(SEARCH_CACHE_NAME).size).toBe(2);
    expect(await clearCached()).toBe(true);
    expect(await kept('after')).toBeNull();
  });

  it('one cut short is refused, not searched as if it were whole', () => {
    const whole = /** @type {ArrayBuffer} */ (atOnce(bytesOf([{ part: 'a' }, { part: 'b', n: Uint32Array.of(1, 2, 3) }])).buffer);
    expect(() => [...messagesIn(whole.slice(0, whole.byteLength - 4))]).toThrow('cut short');
    expect(() => assembled([{ part: 'documentIds', entries: [] }])).toThrow('before the head');
  });

  it('an index made from another version\u2019s text is never kept, and the whole one stays', async () => {
    const mine = dataSignature('nkjv');
    await saveKept(KEPT_INDEX, mine, [{ whole: true }]);
    vi.stubGlobal('__votOtherCorpus', ['./dist/bundle-a-bible.js']);
    expect(await saveKept(KEPT_INDEX, dataSignature('nkjv'), [{ other: true }])).toBe(false);
    expect(await kept(mine)).toEqual([{ whole: true }]);
  });

  it('on a full phone it gives its room to a reader\u2019s save, and does not take it back for a day', async () => {
    const save = async () => [await saveKept(KEPT_INDEX, 's', [{ a: 1 }]), await saveKept(KEPT_READ, 's', [{ r: 1 }])];
    expect(await dropForRoom()).toBe(false);   // nothing there to give (and the day begins)
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + HOLD_INDEX_MS + 1000);
    expect(await save()).toEqual([true, true]);
    expect(await dropForRoom()).toBe(true);
    expect(await save()).toEqual([false, false]);
    expect([await kept('s'), await kept('s', KEPT_READ)]).toEqual([null, null]);
    vi.setSystemTime(Date.now() + HOLD_INDEX_MS + 1000);
    expect(await save()).toEqual([true, true]);
  });

  it('a browser that keeps nothing, or fails, costs the next open its time and no more', async () => {
    const no = async () => { throw new Error('SecurityError'); };
    for (const caches of [undefined, { open: no, delete: no }, { ...memoryCaches(), open: async () => ({ match: async () => undefined, put: no, delete: no }) }]) {
      vi.stubGlobal('caches', caches);
      expect([await saveKept(KEPT_INDEX, 's', [{ y: 2 }]), await kept('s'), await dropForRoom()]).toEqual([false, null, false]);
    }
  });
});

describe('the engine and the index it finds', () => {
  const BOOKS = { psalms: { id: 'psalms', title: 'Psalms', chapters: [{ num: 23, sections: [{ heading: '', verses: [{ n: 1, text: 'The LORD is my shepherd; I shall not want.' }] }] }] } };
  /** An index as an earlier open kept it. */
  const keep = async (/** @type {string} */ translation) => {
    const ms = new MiniSearch(buildMiniSearchOptions());
    ms.addAll(buildDocs({ translation }));
    await saveKept(KEPT_INDEX, dataSignature(translation), indexParts(ms));
  };
  /** A new open of the app. */
  const open = async () => { vi.resetModules(); return (await import('./engine.js')).VotSearchMini; };
  const finds = async (/** @type {any} */ E) => (await E.search('shepherd')).results[0].doc.ref;
  beforeEach(() => {
    vi.stubGlobal('BOOKS', BOOKS);
    vi.stubGlobal('requestIdleCallback', (/** @type {Function} */ go) => setTimeout(() => go({ didTimeout: false, timeRemaining: () => 50 }), 0));
  });

  it('takes it in and searches it', async () => {
    await keep('nkjv');
    const E = await open();
    await E.init();
    expect(E.getStats()).toMatchObject({ cached: true, translation: 'nkjv' });
    expect(await finds(E)).toBe('Psalms 23:1');
  });

  it('one it builds is there at the next open', async () => {
    const E = await open();
    await E.init();
    expect(E.getStats().cached).toBe(false);
    await vi.waitFor(async () => { expect(await loadKept(KEPT_INDEX, dataSignature('nkjv'))).not.toBeNull(); }, { timeout: 8000, interval: 10 });
    const next = await open();
    await next.init();
    expect(next.getStats().cached).toBe(true);
    expect(await finds(next)).toBe('Psalms 23:1');
  });

  // It once read the old index back before its deletion was through, and built nothing at all when a build was under way.
  it.each(['at rest', 'during a build'])('"/rebuild index" builds it anew: %s', async (when) => {
    await keep('nkjv');
    const E = await open(), first = E.init();
    if (when === 'at rest') await first;
    else while (!E.getState().building) await Promise.resolve();
    const gone = G.caches.delete;
    G.caches.delete = async (/** @type {string} */ n) => { await new Promise((r) => { setTimeout(r, 20); }); return gone(n); };
    await E.rebuild();
    await first;
    expect(E.getStats().cached).toBe(false);
    expect(await finds(E)).toBe('Psalms 23:1');
    // that once only: the next index wanted is taken in again
    await keep('kjv');
    await E.init({ translation: 'kjv' });
    expect(E.getStats()).toMatchObject({ cached: true, translation: 'kjv' });
  });
});
