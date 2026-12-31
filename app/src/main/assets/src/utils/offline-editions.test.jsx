// @ts-nocheck: reads the edition files and index.html with node:fs
/* offline-editions (mw-oe1) — which Bible editions open offline on this device, and one
   "Download all" that fetches only the missing ones. The status comes from the caches,
   never from what a download believed it did. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { OfflineEditions, editionCodes, editionsSize, editionUrl, editionShownLabel } from './offline-editions.js';
import { OfflineEditionsRow } from '../ui/components/OfflineEditionsRow.jsx';
import { tellShown } from '../data/translations.js';

const OPTIONS = [
  { id: 'nkjv', label: 'NKJV' }, { id: 'web', label: 'WEB', mb: 4.59 }, { id: 'kjv', label: 'KJV', mb: 4.7 }, { id: 'rkjv', label: 'KJV-R', mb: 0.18, base: 'kjv' },
];

/** A cache that holds `held` urls; a fetch through the "worker" adds the url unless `fail` names its code. */
function stubWorld({ held = [], fail = [], controller = true } = {}) {
  const cached = new Set(held.map(editionUrl));
  const fetched = [];
  vi.stubGlobal('TRANSLATION_OPTIONS', OPTIONS);
  vi.stubGlobal('caches', { match: vi.fn(async (url) => (cached.has(url) ? {} : undefined)) });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    fetched.push(url);
    const code = /bible-([a-z]+)\.js$/.exec(url)[1];
    if (fail.includes(code)) throw new TypeError('Failed to fetch');
    cached.add(url);
    return { ok: true, body: { cancel: vi.fn(async () => {}) } };
  }));
  Object.defineProperty(navigator, 'serviceWorker', { value: { controller: controller ? {} : null }, configurable: true });
  return { cached, fetched };
}

let swDescriptor;
beforeEach(() => {
  swDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  OfflineEditions._reset();
});
afterEach(() => {
  tellShown();
  vi.unstubAllGlobals();
  if (swDescriptor) Object.defineProperty(navigator, 'serviceWorker', swDescriptor);
  else delete /** @type {any} */ (navigator).serviceWorker;
  OfflineEditions._reset();
});

describe('the edition sizes', () => {
  it('are what the lines themselves say (translation-lines.test.js holds them to the files), in whole MB, never 0 MB', () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', OPTIONS);
    expect(editionsSize(['web', 'kjv'])).toBe('9 MB');
    expect(editionsSize(['rkjv'])).toBe('1 MB');
  });

  it('editionCodes follows the picker and leaves NKJV (built in) out', () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', OPTIONS);
    expect(editionCodes()).toEqual(['web', 'kjv', 'rkjv']);
  });
});

describe('OfflineEditions.check', () => {
  it('reads the caches: some held -> partial with both lists', async () => {
    stubWorld({ held: ['kjv'] });
    expect(await OfflineEditions.check()).toBe('partial');
    expect(OfflineEditions.getState()).toMatchObject({ have: ['kjv'], missing: ['web', 'rkjv'] });
  });

  it('all held -> complete', async () => {
    stubWorld({ held: ['web', 'kjv', 'rkjv'] });
    expect(await OfflineEditions.check()).toBe('complete');
  });

  it('no worker controls the page (it could not keep a download) -> unsupported', async () => {
    stubWorld({ controller: false });
    expect(await OfflineEditions.check()).toBe('unsupported');
  });

  it('the APK (every edition packaged) -> unsupported, the caches never asked', async () => {
    stubWorld();
    vi.stubGlobal('PlatformBridge', { isAndroid: true });
    expect(await OfflineEditions.check()).toBe('unsupported');
    expect(/** @type {any} */ (globalThis).caches.match).not.toHaveBeenCalled();
  });
});

describe('a translation the reader put away', () => {
  /** The worker's buckets: { name: [file, …] }. */
  function stubBuckets(buckets) {
    const held = Object.fromEntries(Object.entries(buckets).map(([name, files]) => [name, new Set(files)]));
    vi.stubGlobal('caches', {
      keys: async () => Object.keys(held),
      match: vi.fn(async (url) => (Object.values(held).some((b) => b.has(url)) ? {} : undefined)),
      open: async (name) => ({ match: async (url) => (held[name].has(url) ? {} : undefined), delete: async (url) => held[name].delete(url) }),
    });
    return () => Object.fromEntries(Object.entries(held).map(([name, files]) => [name, [...files]]));
  }
  const [WEB, KJV, RKJV, ORIG] = ['web', 'kjv', 'rkjv', 'orig'].map(editionUrl), OTHER = './dist/bundle-a-bible.js', STUDIES = './src/data/bible-studies.js';

  it('is not looked for, counted or downloaded; the row in Settings speaks of those in his list', async () => {
    const w = stubWorld({ held: ['web'] });
    tellShown(['nkjv', 'web', 'kjv'], 'nkjv');
    expect(editionCodes()).toEqual(['web', 'kjv']);
    await act(async () => { render(<OfflineEditionsRow translation="nkjv" />); });
    expect(screen.getByRole('status').textContent).toBe('1 of 2. The others download when you pick them.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Download all translations, 5 MB' })); });
    expect(screen.getByRole('status').textContent).toBe('All 2 open offline.');
    expect(w.fetched).toEqual([KJV]);
  });

  it('with the NKJV alone in his list the row has nothing to say', async () => {
    stubWorld();
    tellShown(['nkjv'], 'nkjv');
    await act(async () => { render(<OfflineEditionsRow translation="nkjv" />); });
    expect(document.body.textContent).toBe('');
  });

  it('is still needed by one written over it: the KJV-R brings the KJV, and the size says so', async () => {
    const w = stubWorld();
    tellShown(['nkjv', 'rkjv'], 'nkjv');
    await OfflineEditions.check();
    expect(editionsSize(OfflineEditions.getState().missing)).toBe('5 MB');
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect(w.fetched).toEqual([KJV, RKJV]);
  });

  it('is left out by a download that was on its way to it', async () => {
    const w = stubWorld();
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => { w.fetched.push(url); tellShown(['nkjv', 'web', 'rkjv'], 'nkjv'); w.cached.add(url); return /** @type {any} */ ({ ok: true }); });
    vi.stubGlobal('TRANSLATION_OPTIONS', [...OPTIONS, { id: 'ylt', label: 'YLT' }]);
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect(w.fetched).toEqual([WEB, KJV, RKJV]);
  });

  it('leaves the phone, from the worker’s old buckets too; what is in his list, what that is written over, and every other file stay', async () => {
    stubWorld();
    const held = stubBuckets({ 'vot-core-v1': [OTHER, WEB], 'vot-corpus-c1': [WEB, KJV], 'vot-corpus-c2': [OTHER, STUDIES, WEB, KJV, RKJV] });
    tellShown(['nkjv', 'rkjv'], 'nkjv');
    await OfflineEditions.tidy();
    expect(held()).toEqual({ 'vot-core-v1': [OTHER, WEB], 'vot-corpus-c1': [KJV], 'vot-corpus-c2': [OTHER, STUDIES, KJV, RKJV] });
    expect(OfflineEditions.getState()).toMatchObject({ phase: 'complete', have: ['rkjv'] });
    tellShown(['nkjv'], 'kjv');
    await OfflineEditions.tidy();
    expect(held()['vot-corpus-c2'], 'the one he reads stays, whatever he chose').toEqual([OTHER, STUDIES, KJV]);
    tellShown(['nkjv'], 'nkjv');
    await OfflineEditions.tidy(['kjv']);
    expect(held()['vot-corpus-c2'], 'one more he still needs').toEqual([OTHER, STUDIES, KJV]);
    await OfflineEditions.tidy();
    expect(held()['vot-corpus-c2']).toEqual([OTHER, STUDIES]);
  });

  it('the Hebrew and Greek take the meaning of their words along; without their text those words are the verse sheet’s and stay', async () => {
    stubWorld();
    vi.stubGlobal('TRANSLATION_OPTIONS', [...OPTIONS, { id: 'orig', label: 'HEB/GK' }]);
    const words = ['./src/data/strongs-greek.js', './src/data/words-john.js'];
    tellShown(['nkjv'], 'nkjv');
    const held = stubBuckets({ 'vot-corpus-c1': [...words], 'vot-corpus-c2': [ORIG, ...words] });
    await OfflineEditions.tidy();
    expect(held()).toEqual({ 'vot-corpus-c1': words, 'vot-corpus-c2': [] });
  });

  /** The one bucket of stubWorld, to sweep in. */
  const bucketOf = (w) => Object.assign(globalThis.caches, {
    keys: async () => ['vot-corpus-c1'],
    open: async () => ({ match: async (url) => (w.cached.has(url) ? {} : undefined), delete: async (url) => w.cached.delete(url) }),
  });

  it('waits for the download that is running: what that was bringing goes too', async () => {
    const w = stubWorld();
    bucketOf(w);
    let land = () => {};
    vi.mocked(globalThis.fetch).mockImplementation((url) => new Promise((resolve) => { land = () => { w.cached.add(url); resolve(/** @type {any} */ ({ ok: true })); }; }));
    const run = OfflineEditions.downloadAll();
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    tellShown(['nkjv'], 'nkjv');
    const swept = OfflineEditions.tidy();
    await new Promise((r) => setTimeout(r));
    land();
    expect(await run).toBe('complete');
    expect([...w.cached]).toEqual([WEB]);
    await swept;
    expect([...w.cached]).toEqual([]);
  });

  it('put away while the meaning of its words is still coming, the Hebrew and Greek leave with all of it, and come whole again when he takes them back', async () => {
    const w = stubWorld({ held: ['orig'] });
    bucketOf(w);
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', label: 'NKJV' }, { id: 'orig', label: 'HEB/GK' }]);
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      if (/words-exodus/.test(url)) { tellShown(['nkjv']); void OfflineEditions.tidy(); await new Promise((r) => setTimeout(r)); }
      w.cached.add(url); return /** @type {any} */ ({ ok: true });
    });
    await OfflineEditions.bringWords();
    await OfflineEditions.tidy();
    expect([...w.cached]).toEqual([]);
    expect(globalThis.fetch, 'and no more of it is fetched').toHaveBeenCalledTimes(4);
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => { w.cached.add(url); return /** @type {any} */ ({ ok: true }); });
    tellShown(['nkjv', 'orig']);
    w.cached.add(ORIG);
    await OfflineEditions.bringWords();
    expect(w.cached.size).toBe(69);
    tellShown(['nkjv']);
    await OfflineEditions.tidy();
    tellShown(['nkjv', 'orig']);
    w.cached.add(ORIG);
    await OfflineEditions.bringWords();
    expect(w.cached.size, 'nor do they stay away when all of it had come before').toBe(69);
  });

  it('touches nothing where no worker keeps anything', async () => {
    const w = stubWorld({ held: ['web'], controller: false });
    bucketOf(w);
    tellShown(['nkjv'], 'nkjv');
    await OfflineEditions.tidy();
    expect([...w.cached]).toEqual([WEB]);
  });

  it('stays while the voice he picked reads it aloud; the KJV of the voice everyone begins with goes like any other', async () => {
    const swept = async (/** @type {any} */ settings) => {
      const w = stubWorld({ held: ['web', 'kjv'] });
      bucketOf(w);
      vi.stubGlobal('StateStore', { getState: () => 'loaded', get: () => ({ settings }) });
      tellShown(['nkjv']);
      await OfflineEditions.tidy();
      return [...w.cached];
    };
    expect(await swept({ bibleAudio: 'web-ebible' })).toEqual([WEB]);
    expect(await swept({ bibleAudio: 'brm-kjv' })).toEqual([]);
    expect(await swept({ bibleAudio: 'brm-kjv', touched: { bibleAudio: true } })).toEqual([KJV]);
    expect(await swept({ bibleAudio: 'off' })).toEqual([]);
  });

  describe('at each start', () => {
    const start = async (settings, state = 'loaded', was = settings?.shownTranslations) => {
      const w = stubWorld({ held: ['web', 'kjv'] });
      bucketOf(w);
      vi.stubGlobal('StateStore', { getState: () => state, get: () => ({ settings }) });
      tellShown(settings?.shownTranslations, settings?.translation);
      OfflineEditions.tidyAtStart(was);
      await new Promise((r) => setTimeout(r));
      return [...w.cached];
    };

    it('one that came back goes again, but not the one his voice reads', async () => {
      expect(await start({ shownTranslations: ['nkjv'], translation: 'nkjv', bibleAudio: 'off' })).toEqual([]);
      expect(await start({ shownTranslations: ['nkjv'], translation: 'nkjv', bibleAudio: 'brm-kjv' })).toEqual([KJV]);
      expect(await start({ shownTranslations: ['nkjv'], translation: 'web', bibleAudio: 'off' })).toEqual([WEB]);
    });

    it('nor the Bible the Septuagint’s New Testament is read in, though it is in no list of his', async () => {
      const lxx = [...OPTIONS, { id: 'lxx', label: 'LXX', ot: true }], s = { shownTranslations: ['nkjv', 'lxx'], translation: 'lxx', bibleAudio: 'off' };
      const w = async (settings) => { const kept = start(settings); vi.stubGlobal('TRANSLATION_OPTIONS', lxx); return kept; };
      expect(await w({ ...s, bibleBefore: 'web' })).toEqual([WEB]);
      expect(await w({ ...s, bibleBefore: 'rkjv' }), 'and what that one is written over').toEqual([KJV]);
      expect(await w({ ...s, translation: 'nkjv', bibleBefore: 'web' }), 'only while he reads it so').toEqual([]);
    });

    it('nothing goes on the word of a library that has all of them, or could not be read', async () => {
      expect(await start({ translation: 'nkjv' })).toEqual([WEB, KJV]);
      expect(await start({ shownTranslations: 'all', translation: 'nkjv' })).toEqual([WEB, KJV]);
      expect(await start({ shownTranslations: ['nkjv'], translation: 'nkjv' }, 'pending')).toEqual([WEB, KJV]);
      expect(await start(undefined)).toEqual([WEB, KJV]);
    });

    it('nor what he put away since the start: its Undo may still be on the screen', async () => {
      expect(await start({ shownTranslations: ['nkjv'], translation: 'nkjv', bibleAudio: 'off' }, 'loaded', ['nkjv', 'web'])).toEqual([WEB]);
      expect(await start({ shownTranslations: ['nkjv'], translation: 'nkjv', bibleAudio: 'off' }, 'loaded', null)).toEqual([WEB, KJV]);
    });

    it('nor what the page names and the library does not yet', async () => {
      const w = stubWorld({ held: ['web', 'kjv'] });
      bucketOf(w);
      vi.stubGlobal('StateStore', { getState: () => 'loaded', get: () => ({ settings: { shownTranslations: ['nkjv', 'web'], bibleAudio: 'off' } }) });
      tellShown(['nkjv', 'kjv'], 'nkjv');
      OfflineEditions.tidyAtStart(['nkjv']);
      await new Promise((r) => setTimeout(r));
      expect([...w.cached]).toEqual([WEB, KJV]);
    });
  });
});

describe('OfflineEditions.downloadAll', () => {
  it('fetches only the missing editions, one at a time, and ends complete', async () => {
    const w = stubWorld({ held: ['kjv'] });
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect(w.fetched).toEqual([editionUrl('web'), editionUrl('rkjv')]);
    expect(OfflineEditions.getState()).toMatchObject({ phase: 'complete', missing: [], done: 2, total: 2 });
  });

  it('a fetch that fails stops the run; the next run fetches only what is still missing', async () => {
    const w = stubWorld({ fail: ['kjv'] });
    expect(await OfflineEditions.downloadAll()).toBe('stopped');
    expect(OfflineEditions.getState()).toMatchObject({ have: ['web'], missing: ['kjv', 'rkjv'] });
    expect(w.fetched).toEqual([editionUrl('web'), editionUrl('kjv')]);
    w.fetched.length = 0;
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => { w.fetched.push(url); w.cached.add(url); return /** @type {any} */ ({ ok: true }); });
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect(w.fetched).toEqual([editionUrl('kjv'), editionUrl('rkjv')]);
  });

  it('goes on to a translation that he adds, and past one that he puts away, while it runs', async () => {
    const { fetched } = stubWorld();
    tellShown(['nkjv', 'web', 'kjv']);
    const go = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === editionUrl('web')) tellShown(['nkjv', 'web', 'rkjv', 'kjv']);
      if (url === editionUrl('kjv')) tellShown(['nkjv', 'web', 'rkjv']);
      return go(url);
    }));
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect([fetched, OfflineEditions.getState().have, OfflineEditions.getState().missing]).toEqual([['web', 'kjv', 'rkjv'].map(editionUrl), ['web', 'rkjv'], []]);
  });

  it('fetches none twice: a phone short of room, that throws one out as the next comes in, ends the run', async () => {
    const { cached, fetched } = stubWorld();
    tellShown(['nkjv', 'web', 'kjv']);
    const go = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url) => { if (fetched.length > 9) throw new Error('without end'); cached.clear(); return go(url); }));
    expect(await OfflineEditions.downloadAll()).toBe('stopped');
    expect([fetched, OfflineEditions.getState().missing]).toEqual([['web', 'kjv'].map(editionUrl), ['web']]);
  });

  it('one that fails after he put it away stops nothing', async () => {
    stubWorld();
    tellShown(['nkjv', 'web', 'kjv']);
    const go = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url === editionUrl('web')) { tellShown(['nkjv', 'kjv']); throw new TypeError('Failed to fetch'); }
      return go(url);
    }));
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect(OfflineEditions.getState().have).toEqual(['kjv']);
  });

  it('a fetch that answers but leaves nothing in the cache (another build\'s copy) is not counted', async () => {
    stubWorld();
    vi.mocked(globalThis.fetch).mockImplementation(async () => /** @type {any} */ ({ ok: true }));
    expect(await OfflineEditions.downloadAll()).toBe('stopped');
    expect(OfflineEditions.getState().have).toEqual([]);
  });

  it('the Hebrew and Greek come with what their words mean, and are not held until all of it is', async () => {
    const w = stubWorld({ held: ['web', 'kjv', 'rkjv', 'orig'] });
    vi.stubGlobal('TRANSLATION_OPTIONS', [...OPTIONS, { id: 'orig', label: 'HEB/GK' }]);
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => { w.fetched.push(url); w.cached.add(url); return /** @type {any} */ ({ ok: true }); });
    expect(await OfflineEditions.check()).toBe('partial');
    expect(OfflineEditions.getState().missing).toEqual(['orig']);
    expect(editionShownLabel('orig'), 'its text may be here').toBe('HEB/GK');
    expect(await OfflineEditions.downloadAll()).toBe('complete');
    expect(w.fetched).toHaveLength(68);
    expect(w.fetched, 'its text was here').not.toContain(editionUrl('orig'));
    expect(w.fetched).toContain('./src/data/strongs-greek.js');
    expect(w.fetched).toContain('./src/data/words-3john.js');
  });

  it('a reader in the Hebrew and Greek gets the rest of them quietly, once; a lost connection goes on at the next chapter', async () => {
    const w = stubWorld({ held: ['web', 'kjv', 'rkjv', 'orig'] });
    vi.stubGlobal('TRANSLATION_OPTIONS', [...OPTIONS, { id: 'orig', label: 'HEB/GK' }]);
    let there = false;
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      if (!there && /words-job/.test(url)) throw new TypeError('Failed to fetch');
      w.cached.add(url); return /** @type {any} */ ({ ok: true });
    });
    await OfflineEditions.bringWords();
    expect(OfflineEditions.getState()).toMatchObject({ phase: 'partial', missing: ['orig'] });
    there = true;
    await OfflineEditions.bringWords();
    expect(OfflineEditions.getState()).toMatchObject({ phase: 'complete', missing: [] });
    vi.mocked(globalThis.fetch).mockClear();
    await OfflineEditions.bringWords();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('two taps share one run', async () => {
    const w = stubWorld();
    const a = OfflineEditions.downloadAll();
    const b = OfflineEditions.downloadAll();
    expect(a).toBe(b);
    await a;
    expect(w.fetched.length).toBe(3);
  });

  it('a check while downloading keeps the downloading phase', async () => {
    stubWorld();
    let release;
    vi.mocked(globalThis.fetch).mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const run = OfflineEditions.downloadAll();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    await OfflineEditions.check();
    expect(OfflineEditions.getState().phase).toBe('downloading');
    release({ ok: false });
    expect(await run).toBe('stopped');
  });
});

describe('OfflineEditionsRow', () => {
  it('draws nothing where it cannot keep a download', async () => {
    stubWorld({ controller: false });
    const { container } = render(<OfflineEditionsRow translation="nkjv" />);
    await act(async () => {});
    expect(container.innerHTML).toBe('');
  });

  it('offers Download all with the size of what is missing, and runs it', async () => {
    const w = stubWorld({ held: ['kjv'] });
    render(<OfflineEditionsRow translation="nkjv" />);
    await act(async () => {});
    expect(screen.getByRole('status').textContent).toBe('1 of 3. The others download when you pick them.');
    const btn = screen.getByRole('button', { name: 'Download all translations, 5 MB' });
    await act(async () => { fireEvent.click(btn); });
    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('All 3 open offline.'));
    expect(w.fetched.length).toBe(2);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a stopped download says so and offers Try again', async () => {
    stubWorld({ fail: ['web'] });
    render(<OfflineEditionsRow translation="nkjv" />);
    await act(async () => {});
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Download all/ })); });
    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('0 of 3. The download stopped. Check your connection, then try again.'));
    expect(screen.getByRole('button', { name: /^Try the download again, \d+ MB$/ }).textContent).toMatch(/^Try again · \d+ MB$/);
  });

  it('reads the caches again when the picked edition\'s script lands', async () => {
    const w = stubWorld();
    render(<OfflineEditionsRow translation="web" />);
    await act(async () => {});
    expect(screen.getByRole('status').textContent).toMatch(/^Only NKJV\./);
    w.cached.add(editionUrl('web'));
    const s = document.createElement('script');
    s.src = 'https://example.test/src/data/bible-web.js';
    document.body.appendChild(s);
    await act(async () => { s.dispatchEvent(new Event('load')); });
    expect(screen.getByRole('status').textContent).toMatch(/^1 of 3\. /);
    s.remove();
  });
});

// U09.2 / s05.1: Home and Settings said "WEB" while the Bible showed NKJV (WEB picked offline, never downloaded).
describe('the picked edition as the reader sees it', () => {
  afterEach(() => { delete /** @type {any} */ (window).BIBLE_WEB; });

  it('says "· NKJV until it downloads" while the text is in neither memory nor the device', async () => {
    stubWorld({ held: ['kjv'] });
    await OfflineEditions.check();
    expect(editionShownLabel('web')).toBe('WEB · NKJV until it downloads');
    expect(editionShownLabel('nkjv')).toBe('NKJV');
  });

  it('names the edition alone once its text is in memory, or when it is on the device', async () => {
    stubWorld({ held: ['kjv'] });
    await OfflineEditions.check();
    /** @type {any} */ (window).BIBLE_WEB = {};
    expect(editionShownLabel('web')).toBe('WEB');
    delete /** @type {any} */ (window).BIBLE_WEB;
    stubWorld({ held: ['web'] });
    await OfflineEditions.check();
    expect(editionShownLabel('web')).toBe('WEB');
  });

  it('KJV-R is laid over the KJV: with its own small file here and the KJV’s not, the Bible shows NKJV and it says so', async () => {
    stubWorld({ held: ['rkjv'] });
    /** @type {any} */ (window).BIBLE_RKJV = {};
    try {
      await OfflineEditions.check();
      expect(editionShownLabel('rkjv')).toBe('KJV-R · NKJV until it downloads');
      stubWorld({ held: ['rkjv', 'kjv'] });
      await OfflineEditions.check();
      expect(editionShownLabel('rkjv')).toBe('KJV-R');
    } finally { delete /** @type {any} */ (window).BIBLE_RKJV; }
  });

  it('says nothing more where the store cannot tell (the APK, a page no worker controls)', async () => {
    stubWorld({ controller: false });
    await OfflineEditions.check();
    expect(OfflineEditions.getState().phase).toBe('unsupported');
    expect(editionShownLabel('web')).toBe('WEB');
  });
});
