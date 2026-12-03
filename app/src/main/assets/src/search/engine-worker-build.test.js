/* A cold build runs on the search worker (search200 h8, 2026-11-04).
   ─────────────────────────────────────────────────────────────────────────────
   The page collects the docs and sends them to the worker a part at a time; the worker
   builds the index and posts it back in a restore's parts (index-transfer.js). The index
   the page assembles answers as the one it would have built itself. A worker that fails
   part way leaves the build to the page, as a page with no worker always had it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { handleWorkerMessage } from './worker-ops.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'is', 'my', 'of', 'and']),
  SYNONYM_MAP: {},
  BOOK_ABBREVS: { psalms: 'psalms', ps: 'psalms' },
  BOOK_DISPLAY: { psalms: 'Psalms' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {},
  VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [],
  OT_BOOK_IDS: ['psalms'], NT_BOOK_IDS: [], GENRE_GROUPS: { poetry: ['psalms'] },
  WORD_NUMS: {}, ROMAN_NUMS: {},
};
// 2,500 verses: three of the page's parts of 1,000
const WORDS = ['shepherd', 'still', 'waters', 'righteous', 'cedar', 'lebanon', 'mercy', 'grace'];
const verses = Array.from({ length: 2500 }, (_, i) => ({ n: i + 1, text: 'The LORD is my ' + WORDS[i % 8] + ' and ' + WORDS[(i * 3) % 8] + ' verse ' + i }));
const BOOKS = { psalms: { id: 'psalms', title: 'Psalms', chapters: [{ num: 23, sections: [{ heading: '', verses }] }] } };

/** What the worker was asked, by op; `failOn`: an op it answers with an error. */
let asked = /** @type {string[]} */ ([]);
let failOn = '';
class InProcessWorker {
  constructor() { /** @type {any} */ this.onmessage = null; this.onerror = null; this.onmessageerror = null; }
  postMessage(/** @type {any} */ msg) {
    asked.push(msg.op);
    // a clone each way, as postMessage makes one
    const post = (/** @type {any} */ m) => { const c = structuredClone(m); Promise.resolve().then(() => this.onmessage && this.onmessage({ data: c })); };
    const data = structuredClone(msg);
    if (msg.op === failOn) { post({ id: msg.id, done: true, error: 'worker refused ' + msg.op }); return; }
    void handleWorkerMessage(data, post);
  }
  terminate() {}
}

/** @param {boolean} withWorker */
async function freshEngine(withWorker) {
  return (await freshModule(withWorker)).VotSearchMini;
}
/** @param {boolean} withWorker */
async function freshModule(withWorker) {
  const g = /** @type {any} */ (globalThis);
  window.VotSearchData = VOT_DATA;
  g.BOOKS = BOOKS;
  g.caches = undefined;   // no warm index: a cold build
  if (withWorker) vi.stubGlobal('Worker', InProcessWorker);
  else vi.stubGlobal('Worker', undefined);
  vi.resetModules();
  return import('./engine.js');
}

describe('a cold build on the search worker', () => {
  let prevData, prevCaches;
  beforeEach(() => {
    const g = /** @type {any} */ (globalThis);
    prevData = window.VotSearchData; prevCaches = g.caches;
    asked = [];
    failOn = '';
  });
  afterEach(() => {
    const g = /** @type {any} */ (globalThis);
    window.VotSearchData = prevData; g.caches = prevCaches;
    delete g.BOOKS;
    delete g.WTLB_ONE; delete g.THE_BLESSED; delete g.ANSWERS;
    vi.unstubAllGlobals();
  });
  const ids = (/** @type {any} */ r) => r.results.map((/** @type {any} */ e) => e.doc.verseNum);

  it('builds the index on the worker, and it answers as the page-built one does', async () => {
    const E = await freshEngine(true);
    const progress = /** @type {number[]} */ ([]);
    await E.init({ onProgress: (/** @type {number} */ d) => progress.push(d) });
    expect(E.getStats().builtIn).toBe('worker');
    expect(asked.filter((o) => o === 'build-add').length).toBe(3);
    expect(asked).toContain('build-end');
    expect(E.getState()).toMatchObject({ ready: true, docCount: 2500 });
    expect(progress[progress.length - 1]).toBe(2500);
    const viaWorker = [ids(await E.search('shepherd waters')), ids(await E.search('cedar')), ids(await E.search('verse 2499'))];

    const P = await freshEngine(false);
    await P.init();
    expect(P.getStats().builtIn).toBeUndefined();
    expect([ids(await P.search('shepherd waters')), ids(await P.search('cedar')), ids(await P.search('verse 2499'))]).toEqual(viaWorker);
    expect(viaWorker[0].length).toBeGreaterThan(0);
  });

  /* round 2: the originals' keys and the token store the first search waits for are read on that worker too */
  it('reads the originals on the worker that built the index, and a search answers as with the page read', async () => {
    const E = await freshEngine(true);
    await E.init();
    const viaWorker = [ids(await E.search('shepherd waters')), ids(await E.search('the lord is my cedar and mercy verse'))];
    expect(asked).toContain('warm');
    expect(E.getStats().warmIn).toBe('worker');
    expect(E.getState().originals).toBe('ready');

    const P = await freshEngine(false);
    await P.init();
    expect([ids(await P.search('shepherd waters')), ids(await P.search('the lord is my cedar and mercy verse'))]).toEqual(viaWorker);
    expect(P.getStats().warmIn).toBeUndefined();
  });

  /* W7d: the Answers excerpts come with that read, as the page reads them itself (their lemmas when first asked for) */
  it('takes the Answers excerpts from the worker’s warm read, the same as the page reads them', async () => {
    const g = /** @type {any} */ (globalThis);
    const entry = (/** @type {string} */ id, /** @type {string} */ title, /** @type {string} */ text) => ({ id, num: 1, title, paragraphs: [{ text }] });
    const setCorpora = () => {
      g.WTLB_ONE = [entry('w1', 'The Gate Kept', 'Keep the gate of the house by night and by day, for the porter watches.'), entry('w2', 'Still Waters', 'Beside the still waters the lamb lies down.')];
      g.THE_BLESSED = [entry('b1', 'The Gate Kept', 'Blessed is the porter who keeps the gate when the master comes.')];
      g.ANSWERS = [
        entry('a1', 'Of Gates', 'Keep the gate of the house by night. ~ [From “The Gate Kept” ~ Words To Live By: Part One] ✦ Blessed is the porter. ~ [From “The Gate Kept” ~ The Blessed] ✦ The lamb lies down. ~ [From “Still Waters” ~ Words To Live By: Part One] ✦ No source here at all.'),
        entry('a2', 'Of Waters', 'Beside the still waters. ~ [From “Still Waters” ~ Volume 9] ✦ A cedar of Lebanon. ~ [From “No Such Letter” ~ Volume 2]'),
      ];
    };
    setCorpora();
    const M = await freshModule(true);
    await M.VotSearchMini.init();
    const viaWorker = [ids(await M.VotSearchMini.search('keep the gate of the house')), ids(await M.VotSearchMini.search('still waters lamb'))];
    expect(M.VotSearchMini.getStats().excerptsIn).toBe('worker');
    const fromWorker = new Map(M.excerptsHeld());

    setCorpora();
    const P = await freshModule(false);
    await P.VotSearchMini.init();
    expect([ids(await P.VotSearchMini.search('keep the gate of the house')), ids(await P.VotSearchMini.search('still waters lamb'))]).toEqual(viaWorker);
    expect(P.VotSearchMini.getStats().excerptsIn).toBeUndefined();
    await new Promise((r) => setTimeout(r, 400));   // the page's idle read of the rest
    const onPage = P.excerptsHeld();
    const keys = [...onPage.keys()].sort();
    expect(keys.length).toBe(2);
    expect([...fromWorker.keys()].sort()).toEqual(keys);
    const plainPiece = (/** @type {any} */ p) => ({ toks: [...p.toks], lem: p.lem, src: p.src });
    for (const k of keys) expect(fromWorker.get(k).map(plainPiece)).toEqual(onPage.get(k).map(plainPiece));
    // the citations were read: each names its original, or none
    const srcs = [...fromWorker.values()].flat().map((p) => p.src);
    expect(srcs.filter(Boolean).length).toBe(4);
    expect(srcs.filter((x) => x === null).length).toBe(2);
  });

  it('a worker that cannot do the warm read leaves it to the page', async () => {
    failOn = 'warm';
    const E = await freshEngine(true);
    await E.init();
    expect((await E.search('shepherd')).results.length).toBeGreaterThan(0);
    expect(asked).toContain('warm');
    expect(E.getStats().warmIn).toBeUndefined();
    expect(E.getState().originals).toBe('ready');
  });

  it('a worker that fails part way leaves the build to the page', async () => {
    failOn = 'build-end';
    const E = await freshEngine(true);
    await E.init();
    expect(asked).toContain('build-end');
    expect(E.getStats().builtIn).toBeUndefined();
    expect(E.getState().ready).toBe(true);
    expect((await E.search('shepherd')).results.length).toBeGreaterThan(0);
  });
});
