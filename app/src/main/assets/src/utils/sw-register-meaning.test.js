/* warmMeaningFiles (path to 500, 2026-10-05): on the web the meaning search's files come once,
   in the background, through the service worker's store; offline or refused, nothing throws.
   Sweep W35 (2026-10-13): only through the worker (a page it does not control downloaded ~55 MB
   the worker never stored, and fetched again later), and a file already stored is not read again. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { warmMeaningFiles, warmMeaningSearch } from './sw-register.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete /** @type {any} */ (navigator).serviceWorker;
});

/** navigator.serviceWorker with a controller (or none) that can announce a takeover. */
function stubWorker(/** @type {boolean} */ controlled) {
  const sw = Object.assign(new EventTarget(), { controller: controlled ? {} : null });
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
  return sw;
}

/** fetch that names what it was asked for, and a manifest naming three files. */
function stubFetch(/** @type {string[]} */ got) {
  vi.stubGlobal('fetch', async (/** @type {URL} */ u) => {
    got.push(String(u).replace(/^.*\/semantic\//, ''));
    return String(u).endsWith('manifest.json')
      ? { ok: true, json: async () => ({ files: ['vocab.txt', 'model.onnx', 'units-1.bin'] }) }
      : { ok: true, blob: async () => new Blob(['x']) };
  });
}

describe('warmMeaningFiles', () => {
  it('fetches the manifest, then every file it names, reading each through', async () => {
    stubWorker(true);
    const got = [];
    stubFetch(got);
    await warmMeaningFiles();
    expect(got).toEqual(['manifest.json', 'vocab.txt', 'model.onnx', 'units-1.bin']);
  });
  it('...and the other translations’ words after them, which are no part of the model', async () => {
    stubWorker(true);
    const got = [];
    vi.stubGlobal('fetch', async (/** @type {URL} */ u) => {
      got.push(String(u).replace(/^.*\/semantic\//, ''));
      return { ok: true, json: async () => ({ files: ['vocab.txt'], wordings: 'wordings-1.bin' }), blob: async () => new Blob(['x']) };
    });
    await warmMeaningFiles();
    expect(got).toEqual(['manifest.json', 'vocab.txt', 'wordings-1.bin']);
  });
  it('begins no further file while a recording he asked for is on its way (12-24)', async () => {
    stubWorker(true);
    const got = [];
    stubFetch(got);
    let coming = true;
    vi.stubGlobal('AudioPlayer', { needsLine: () => coming });
    vi.useFakeTimers();
    const done = warmMeaningFiles();
    await vi.advanceTimersByTimeAsync(30000);
    expect(got).toEqual(['manifest.json']);
    coming = false;
    await vi.advanceTimersByTimeAsync(500);
    await done;
    expect(got).toHaveLength(4);
  });
  it('offline: asks for nothing', async () => {
    stubWorker(true);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValueOnce(false);
    await warmMeaningFiles();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('a refused fetch never throws', async () => {
    stubWorker(true);
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    await expect(warmMeaningFiles()).resolves.toBeUndefined();
  });
  it('a page the worker does not control asks for nothing: no worker would keep what it read', async () => {
    stubWorker(false);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await warmMeaningFiles();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it('a file already in the worker’s store is not read again', async () => {
    stubWorker(true);
    const got = [];
    stubFetch(got);
    vi.stubGlobal('caches', {
      open: async (/** @type {string} */ name) => ({
        match: async (/** @type {string} */ u) => (name === 'vot-semantic-v1' && /\/(vocab\.txt|model\.onnx)$/.test(String(u)) ? { ok: true } : undefined),
      }),
    });
    await warmMeaningFiles();
    expect(got).toEqual(['manifest.json', 'units-1.bin']);
  });
});

/* web-platform-n1 (audit 2026-11-23): the warm-up opened a second download of the model while Search was still
   loading it. The engine lives in another bundle (bundle-d), so its state is read off window.VotSearchMini. */
describe('warmMeaningFiles while Search loads the model', () => {
  it('asks for nothing; once the model is not loading, it warms', async () => {
    stubWorker(true);
    const got = [];
    stubFetch(got);
    let status = 'loading';
    /** @type {any} */ (window).VotSearchMini = { meaningStatus: () => ({ status }) };
    try {
      await warmMeaningFiles();
      expect(got).toEqual([]);
      status = 'failed';
      await warmMeaningFiles();
      expect(got[0]).toBe('manifest.json');
    } finally {
      delete /** @type {any} */ (window).VotSearchMini;
    }
  });
});

describe('warmMeaningSearch', () => {
  it('a page the worker takes over later warms once it does', async () => {
    vi.useFakeTimers();
    const sw = stubWorker(false);
    const got = [];
    stubFetch(got);
    warmMeaningSearch();
    await vi.advanceTimersByTimeAsync(120 * 1000);
    expect(got).toEqual([]);
    sw.controller = {};
    sw.dispatchEvent(new Event('controllerchange'));
    await vi.advanceTimersByTimeAsync(60 * 1000);
    expect(got).toEqual(['manifest.json', 'vocab.txt', 'model.onnx', 'units-1.bin']);
  });
  /* platform-2 (audit 2026-11-23): "Data Saver on: they wait" held only for this warm-up; the same gate as the
     launch build's (download-gate bulkDownloadsOk) now holds it on mobile data and on a phone that cannot tell. */
  it('Data Saver, mobile data or an iPhone: no warm-up at all', async () => {
    vi.useFakeTimers();
    stubWorker(true);
    for (const [conn, ua] of /** @type {Array<[any, string]>} */ ([[{ type: 'wifi', saveData: true }, 'Windows NT'], [{ type: 'cellular' }, 'Android Mobile'], [undefined, 'iPhone']])) {
      Object.defineProperty(navigator, 'connection', { value: conn, configurable: true });
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
      const got = [];
      stubFetch(got);
      warmMeaningSearch();
      await vi.advanceTimersByTimeAsync(120 * 1000);
      expect(got).toEqual([]);
    }
    delete /** @type {any} */ (navigator).connection;
  });
});
