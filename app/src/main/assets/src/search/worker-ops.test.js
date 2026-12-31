/* The search worker's side (sr9 refuter r1, 2026-10-14): while the meaning model loads, the worker tells the
   page it is alive every few seconds, so the page waits out a slow download and gives up only a silent worker. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { handleWorkerMessage } from './worker-ops.js';
import Whole from 'minisearch';   // (the vendored copy leaves out loadJSON and toJSON)
import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { indexAssembler } from './index-transfer.js';
import { messagesIn } from './bytes.js';
import { configureSemantic, resetSemantic } from './semantic.js';

/** An index's JSON, as MiniSearch itself writes it. */
const jsonOf = (/** @type {any} */ ms) => JSON.stringify(Whole.prototype.toJSON.call(ms));

afterEach(() => {
  resetSemantic();
  vi.useRealTimers();
});

describe('meaning-start', () => {
  it('says it is alive every 5 s while the model loads, and stops once it answers', async () => {
    vi.useFakeTimers();
    // a download that takes 12 s and then drops
    configureSemantic({ load: () => new Promise((_r, reject) => setTimeout(() => reject(new Error('dropped')), 12000)) });
    const posts = /** @type {any[]} */ ([]);
    const done = handleWorkerMessage({ id: 7, op: 'meaning-start', base: 'http://localhost/' }, (m) => posts.push(m));
    await vi.advanceTimersByTimeAsync(12500);
    await done;
    expect(posts.filter((m) => m.alive)).toEqual([{ id: 7, alive: true }, { id: 7, alive: true }]);
    const last = posts[posts.length - 1];
    expect(last).toMatchObject({ id: 7, done: true, ok: false });
    await vi.advanceTimersByTimeAsync(20000);
    expect(posts[posts.length - 1]).toBe(last); // nothing after the answer
  });
});

/* A cold build on the worker (search200 h8, 2026-11-04): the docs come a part at a time, the index goes back in a
   restore's parts, and the warm cache is written here under the signature the page names (none: kept out). */
describe('build', () => {
  const OPTIONS = buildMiniSearchOptions();
  const docs = Array.from({ length: 2300 }, (_, i) => ({ id: 'd' + i, kind: 'verse', title: '', text: 'grace and mercy verse ' + i + (i % 7 ? ' still waters' : ' cedar') }));

  /** @param {any} save */
  async function buildIn(save) {
    const posts = /** @type {any[]} */ ([]);
    const post = (/** @type {any} */ m) => posts.push(structuredClone(m));
    for (let i = 0, n = 0; i < docs.length; i += 1000, n++) await handleWorkerMessage({ id: 1 + n, op: 'build-add', key: 'k', first: i === 0, docs: docs.slice(i, i + 1000) }, post);
    await handleWorkerMessage({ id: 9, op: 'build-end', key: 'k', save }, post);
    const asm = indexAssembler(MiniSearch, OPTIONS);
    for (const m of posts.filter((p) => p.id === 9 && !p.done)) asm.take(m);
    return { posts, ms: asm.ms };
  }

  it('posts back the index the page would have built, and writes the warm cache under the signature named', async () => {
    const put = vi.fn(() => Promise.resolve());
    vi.stubGlobal('caches', { open: () => Promise.resolve({ put, match: () => Promise.resolve(undefined) }) });
    try {
      const { posts, ms } = await buildIn('sig-1');
      const page = new MiniSearch(OPTIONS);
      page.addAll(docs);
      // as a restore of its JSON has it (a term tree assembled in its own order: loadJSON's)
      expect(jsonOf(ms)).toBe(jsonOf(Whole.loadJSON(jsonOf(page), OPTIONS)));
      expect(posts.filter((p) => p.done && p.id < 9).map((p) => p.count)).toEqual([1000, 2000, 2300]);
      expect(posts.find((p) => p.id === 9 && p.done)).toMatchObject({ docCount: 2300 });
      expect(put).toHaveBeenCalledTimes(1);
      const [, res] = /** @type {any} */ (put.mock.calls[0]);
      expect(res.headers.get('x-vot-index-sig')).toBe('sig-1');
      const kept = indexAssembler(MiniSearch, OPTIONS);
      for (const m of messagesIn(await res.arrayBuffer())) kept.take(m);
      expect(jsonOf(kept.ms)).toBe(jsonOf(ms));
      // the build is gone once ended
      const again = /** @type {any[]} */ ([]);
      await handleWorkerMessage({ id: 10, op: 'build-end', key: 'k' }, (m) => again.push(m));
      expect(again[0].error).toMatch(/no build/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps an index out of the warm cache when the page names no signature', async () => {
    const put = vi.fn(() => Promise.resolve());
    vi.stubGlobal('caches', { open: () => Promise.resolve({ put, match: () => Promise.resolve(undefined) }) });
    try {
      await buildIn(null);
      expect(put).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/* Every translation's words (2026-12-31): read from the app's gzipped file when Search opens, asked from memory after that,
   and let go when nobody has searched for a while. */
describe('wordings', () => {
  const FILE = 'http://localhost/semantic/wordings-0a1b2c3d.bin';
  const BIBLES = { nkjv: 'The LORD shall preserve you from all evil.', ebr: 'Yahweh, will keep thee from all harm, He will keep thy life.' };
  const ASK = { typed: 'he will keep thy life', own: 'nkjv', ownNew: 'nkjv', small: [], forms: [] };
  const said = (/** @type {any} */ ask, url = FILE) => new Promise((res) => { void handleWorkerMessage({ id: 1, op: 'wordings', url, ask }, res); });

  it('reads the file once, answers from it, and lets it go; a file that will not open is asked for again', async () => {
    const [{ gzipSync }, { packOf }] = await Promise.all(['node:zlib', '../../../../../../tools/build-wordings.mjs'].map((m) => import(/* @vite-ignore */ m)));
    const T = Object.fromEntries(Object.entries(BIBLES).map(([id, text]) => [id, { psalms: { 1: new Map([[1, text]]) }, matthew: { 1: new Map([[1, 'And the porter opened the door.']]) } }]));
    const file = gzipSync(packOf(T, ['psalms', 'matthew'], Object.keys(BIBLES)).whole);
    const fetched = vi.fn(async () => new Response(file));
    fetched.mockImplementationOnce(async () => new Response('no such file'));
    vi.stubGlobal('fetch', fetched);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      expect((await said({})).error).toBeTruthy();
      expect(await said({})).toEqual({ id: 1, done: true, answer: null });
      const { answer } = await said(ASK);
      expect(answer.line[0].says.map((/** @type {any} */ s) => s[0])).toContain('ebr');
      expect(fetched).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
      await said(ASK);
      expect(fetched).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
