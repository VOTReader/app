/* The index search reads: made from every text, in the Bible the reader sees, while he reads on. What must never happen: the
   letters or the answers missing because a search came before their files, a verse in the words of a Bible he did not choose,
   a page that stands still while the index is made. */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { library, refs } from './small-library.fixture.js';
import { memoryCaches } from './caches.fixture.js';
import { translateVerse } from '../data/translations.js';
import { warmSearchAtLaunch, WARM_DELAY_MS } from './warm-at-launch.js';

const G = /** @type {any} */ (globalThis);
/** The app opened anew: an engine that has made nothing yet. @returns {Promise<any>} */
const open = async () => { vi.resetModules(); return (await import('./engine.js')).VotSearchMini; };
const rest = (ms = 20) => new Promise((r) => { setTimeout(r, ms); });
/** A promise and the hand that settles it. */
const held = () => { /** @type {any} */ const h = {}; h.promise = new Promise((resolve, reject) => { Object.assign(h, { resolve, reject }); }); return h; };
const PSALM = { psalms: { 23: ['The LORD is my shepherd; I shall not want.'] } };
const LILIES = [{ id: 'lilies', num: 1, title: 'Of the Lilies', paragraphs: [{ text: 'Consider the lilies of the field, how they grow.' }] }];

/** The page's idle turns, run by hand. */
let idle = /** @type {Array<{ go: any, timeout: number }>} */ ([]);
const turn = (/** @type {any} */ deadline = { didTimeout: false, timeRemaining: () => 50 }) => { for (const t of idle.splice(0)) if (t.go) t.go(deadline); };
beforeEach(() => {
  idle = [];
  vi.stubGlobal('caches', undefined);   // (nothing kept: index-kept.test.js has that)
  vi.stubGlobal('requestIdleCallback', (/** @type {any} */ go, /** @type {any} */ o) => idle.push({ go, timeout: o && o.timeout }));
  vi.stubGlobal('cancelIdleCallback', (/** @type {number} */ n) => { if (idle[n - 1]) idle[n - 1].go = null; });
  library({ bible: PSALM });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('every text is in it', () => {
  it('a search that comes before a text waits for it', async () => {
    const E = await open(), file = held();
    vi.stubGlobal('__loadAnswersCorpus', () => file.promise);
    const found = E.search('lilies');
    await rest(50);
    expect(E.getState().ready).toBe(false);
    vi.stubGlobal('ANSWERS', LILIES);
    file.resolve();
    expect(refs(await found)).toEqual(['Answers Only God Can Give']);
  });

  it('a text that comes later is searched from then on', async () => {
    const E = await open();
    expect(refs(await E.search('lilies'))).toEqual([]);
    vi.stubGlobal('ANSWERS', LILIES);
    expect(E.isCurrent()).toBe(false);
    expect(refs(await E.search('lilies'))).toEqual(['Answers Only God Can Give']);
  });

  it('one that did not load is named, and kept out of what is kept, until it is here', async () => {
    const E = await open(), caches = memoryCaches(), kept = () => [...caches.stores.values()].flatMap((s) => [...s.keys()]).length;
    vi.stubGlobal('caches', caches);
    vi.stubGlobal('ANSWERS', LILIES);
    const books = G.BOOKS;
    vi.stubGlobal('BOOKS', undefined);
    vi.stubGlobal('__loadBibleCorpus', async () => { throw new Error('no signal'); });
    expect(await E.search('lilies')).toMatchObject({ without: ['scriptures'], results: [{ doc: { title: 'Of the Lilies' } }] });
    for (let i = 0; i < 5; i++) { turn(); await rest(10); }
    expect(kept()).toBe(0);
    vi.stubGlobal('__loadBibleCorpus', async () => { vi.stubGlobal('BOOKS', books); });
    await E.init();
    expect(await E.search('shepherd')).toMatchObject({ results: [{ doc: { ref: 'Psalms 23:1' } }] });
    expect((await E.search('shepherd')).without).toBeUndefined();
    await vi.waitFor(() => { turn(); expect(kept()).toBeGreaterThan(0); }, { timeout: 8000, interval: 10 });
  });
});

describe('it holds the Bible the reader sees', () => {
  const KJV = { psalms: { 23: [{ n: 1, text: 'The LORD is my shepherd, saith the psalmist.' }] } };
  const at316 = (/** @type {string} */ text) => ({ john: { 3: [{ n: 16, text: 'For God so loved the world ' + text }] } });
  const NKJV = ['nkjv', 'The LORD is my shepherd; I shall not want.'];
  /** @type {any} */ let E;
  beforeAll(async () => { E = await open(); });
  beforeEach(() => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv' }, { id: 'kjv' }, { id: 'bsb' }, { id: 'rkjv', base: 'kjv' }, { id: 'lxx', ot: true }]);
    vi.stubGlobal('translateVerse', translateVerse);
    vi.stubGlobal('loadTranslation', vi.fn(async () => {}));
  });
  /** The Bible and the words of the first verse a search finds. */
  const reads = async (/** @type {string} */ q, /** @type {any} */ options) => { const { doc } = (await E.search(q, options)).results[0]; return [doc.translation, doc.text]; };

  it.each(/** @type {[string, string, any, any[]][]} */ ([
    ['the King James', 'kjv', { BIBLE_KJV: KJV }, ['kjv', KJV.psalms[23][0].text]],
    ['one whose file is not here: he sees the New King James', 'kjv', {}, NKJV],
    ['one laid over the King James', 'rkjv', { BIBLE_RKJV: {}, BIBLE_KJV: KJV }, ['rkjv', KJV.psalms[23][0].text]],
    ['the same, without the King James', 'rkjv', { BIBLE_RKJV: {} }, NKJV],
    ['the same, without its own file', 'rkjv', { BIBLE_KJV: KJV }, NKJV],
    ['the Hebrew and Greek: he types English', 'orig', { BIBLE_ORIG: KJV }, NKJV],
  ]))('%s', async (_, translation, here, is) => {
    for (const k of Object.keys(here)) vi.stubGlobal(k, here[k]);
    await E.init({ translation });
    expect(await reads('shepherd', { translation })).toEqual(is);
    expect(E.isCurrent({ translation })).toBe(true);
  });

  it('its file is asked for first, and when it comes the index is made again', async () => {
    expect(await reads('shepherd', { translation: 'kjv' })).toEqual(NKJV);
    expect(G.loadTranslation).toHaveBeenCalledWith('kjv');
    vi.stubGlobal('BIBLE_KJV', KJV);
    expect((await reads('shepherd', { translation: 'kjv' }))[0]).toBe('kjv');
    expect((await reads('shepherd', undefined))[0]).toBe('kjv');   // (a search that names none: the one he has)
  });

  it('a search for one while another is made waits for its own', async () => {
    vi.stubGlobal('BIBLE_KJV', KJV);
    const other = E.rebuild({ translation: 'nkjv' });
    expect((await reads('shepherd', { translation: 'kjv' }))[0]).toBe('kjv');
    await other;
    expect(E.getState().translation).toBe('kjv');
  });

  it('beside the Septuagint, the New Testament of the Bible he read before it', async () => {
    library({ bible: { ...PSALM, john: { 3: { 16: 'For God so loved the world that He gave' } } } });
    const settings = { translation: 'lxx', bibleBefore: 'kjv' }, lxx = { translation: 'lxx' };
    vi.stubGlobal('StateStore', { get: () => ({ settings }) });
    vi.stubGlobal('BIBLE_LXX', { psalms: { 23: [{ n: 1, text: 'The Lord tends me as a shepherd.' }] } });
    vi.stubGlobal('BIBLE_KJV', at316('that whosoever believeth'));
    vi.stubGlobal('BIBLE_BSB', at316('that everyone who believes'));
    expect(await reads('shepherd', lxx)).toEqual(['lxx', 'The Lord tends me as a shepherd.']);
    expect((await reads('loved world', lxx))[1]).toContain('whosoever');
    settings.bibleBefore = 'bsb';
    expect((await reads('loved world', lxx))[1]).toContain('everyone');
    vi.stubGlobal('BIBLE_BSB', undefined);
    expect(await reads('shepherd', lxx)).toEqual(NKJV);
  });
});

describe('it is made while he reads on', () => {
  beforeEach(() => library({ bible: { psalms: { 119: Array.from({ length: 1500 }, (_, i) => 'Your word is a lamp to my feet ' + i) } } }));

  it('at launch, a little in each idle turn of the page, and at once when he opens Search', async () => {
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => ++t);   // (each look at the clock is a millisecond)
    const E = await open(), steps = /** @type {number[]} */ ([]);
    let done = false, last = 0;
    try {
      void E.init({ background: true, onProgress: (/** @type {number} */ n) => { steps.push(n - last); last = n; } }).then(() => { done = true; });
      for (let i = 0; i < 4; i++) {
        await rest();
        const waits = idle.filter((w) => w.go);
        expect([waits.length, done]).toEqual([1, false]);
        expect(waits[0].timeout).toBeGreaterThan(0);   // (a page that is never idle still gets its index)
        turn({ didTimeout: true, timeRemaining: () => 0 });
      }
      expect(steps.length).toBeGreaterThan(3);
      expect(Math.max(...steps)).toBeLessThan(10);
      await rest();
      await E.init();   // (no idle turn comes from here on)
      expect([done, last, Math.max(...steps)]).toEqual([true, 1500, 500]);
    } finally { vi.mocked(performance.now).mockRestore(); }
  });

  it('its files one at a time and behind what he asked for; for a search, all at once', async () => {
    const names = ['__loadBibleCorpus', '__loadMatthewCorpus', '__loadVotCorpus'], asked = /** @type {string[]} */ ([]), free = /** @type {any[]} */ ([]);
    for (const n of names) vi.stubGlobal(n, async () => { asked.push(n); });
    vi.doMock('../utils/opening.js', () => ({ whenLineFree: (/** @type {any} */ go) => { free.push(go); }, whenSeen: (/** @type {any} */ go) => go() }));
    try {
      const E = await open();
      void E.init({ background: true });
      await rest();
      expect(asked).toEqual([]);
      free.shift()();
      await rest();
      expect([asked, free.length]).toEqual([names.slice(0, 1), 1]);
      await E.init();
      expect(asked.slice(1).sort()).toEqual([...names].sort());
    } finally { vi.doUnmock('../utils/opening.js'); }
  });

  describe('launch asks for it', () => {
    /** @type {any} */ let engine;
    const launch = (/** @type {any} */ more = {}) => warmSearchAtLaunch({ engine: () => engine, translation: () => 'kjv', ...more });
    const wait = (/** @type {number} */ ms) => vi.advanceTimersByTimeAsync(ms);
    const pause = async () => { await wait(WARM_DELAY_MS + 100); turn(); };
    beforeEach(() => {
      vi.useFakeTimers();
      engine = { init: vi.fn(async () => true), getState: () => ({ ready: false, building: false }), isCurrent: () => false };
    });

    it('once, after his first page has had the phone to itself, for the Bible he has by then', async () => {
      let translation = 'nkjv';
      launch({ translation: () => translation });
      await wait(WARM_DELAY_MS - 50);
      expect(idle).toEqual([]);
      translation = 'kjv';
      await wait(150);
      expect(idle.map((w) => w.timeout > 0)).toEqual([true]);
      expect(engine.init).not.toHaveBeenCalled();
      turn();
      expect(engine.init.mock.calls).toEqual([[{ translation: 'kjv', background: true }]]);
    });

    it.each(['before the pause', 'in it'])('not while words he opened by a link are on their way: %s', async (when) => {
      const page = /** @type {any} */ ({ el: document.createElement('div'), after: [] });
      if (when === 'in it') launch();
      await wait(when === 'in it' ? WARM_DELAY_MS + 100 : 0);
      vi.stubGlobal('__votOpening', page);
      if (when !== 'in it') launch();
      await pause();
      await pause();
      expect(engine.init).not.toHaveBeenCalled();
      page.el = null;
      for (const go of page.after.splice(0)) go();
      await pause();
      expect(engine.init).toHaveBeenCalledTimes(1);
    });

    it('not in a tab he has put in the back, but once he looks at it again', async () => {
      const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      const turned = (/** @type {DocumentVisibilityState} */ to) => { seen.mockReturnValue(to); document.dispatchEvent(new Event('visibilitychange')); };
      try {
        launch();
        await wait(500);
        turned('hidden');
        await pause();
        expect(engine.init).not.toHaveBeenCalled();
        turned('visible');
        expect(engine.init).toHaveBeenCalledTimes(1);
      } finally { seen.mockRestore(); }
    });

    it.each(['loaded', 'error'])('on a first visit, not before the letters are settled: %s', async (how) => {
      const letters = held(), state = /** @type {any} */ ({ loaded: false, error: false });
      vi.stubGlobal('__votCorpus', state);
      vi.stubGlobal('__loadVotCorpus', () => letters.promise);
      launch();
      await pause();
      await pause();
      expect(engine.init).not.toHaveBeenCalled();
      state[how] = true;
      if (how === 'loaded') letters.resolve(); else letters.reject(new Error('gone'));
      await pause();
      expect(engine.init).toHaveBeenCalledTimes(1);
    });

    it.each([[1, 0], [2, 0], [4, 1], [undefined, 1]])('not on a phone with little memory, where the page he left is the first to go: %s GB', async (deviceMemory, times) => {
      vi.stubGlobal('navigator', { deviceMemory });
      launch();
      await pause();
      expect(engine.init).toHaveBeenCalledTimes(times);
    });

    it('and not when it is there, under way, called off, or there is no engine; a build that fails says nothing', async () => {
      engine.getState = () => ({ ready: true });
      engine.isCurrent = () => true;
      launch();
      await pause();
      engine.getState = () => ({ building: true });
      launch();
      await pause();
      engine.getState = () => ({});
      launch()();
      await pause();
      launch({ engine: () => undefined });
      await pause();
      expect(engine.init).not.toHaveBeenCalled();
      engine.isCurrent = () => false;
      engine.init = vi.fn(async () => { throw new Error('no text'); });
      launch();
      await pause();
      expect(engine.init).toHaveBeenCalledTimes(1);
    });
  });
});
