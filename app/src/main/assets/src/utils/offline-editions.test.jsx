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
  const [WEB, KJV, RKJV] = ['web', 'kjv', 'rkjv'].map(editionUrl);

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
