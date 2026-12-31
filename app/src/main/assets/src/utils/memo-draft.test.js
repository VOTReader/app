// @ts-nocheck — a fake store and size-only blobs
/* lw-data-13b: the take so far is rewritten whole, so its timer backs off by size (measured 12-03 in
   Chrome: Opus records at 126 kbps, ~0.95 MB a minute; a re-put of a 60-min take, 57 MB, took ~1 s
   plus ~0.8 s to build the snapshot, every 4 s). Hide, pagehide, pause and the lazy-reload flush
   stay unconditional, so only a kill loses up to one step. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createMemoDraft, draftEveryMs } from './memo-draft.js';

const MB = 1000 * 1000;

describe('memo-draft: the timer backs off as the take grows (lw-data-13b)', () => {
  it('steps: 4 s under 1 MB, 15 s under 10 MB, 30 s under 30 MB, 60 s above', () => {
    expect(draftEveryMs(0)).toBe(4000);
    expect(draftEveryMs(MB - 1)).toBe(4000);
    expect(draftEveryMs(MB)).toBe(15000);
    expect(draftEveryMs(10 * MB - 1)).toBe(15000);
    expect(draftEveryMs(10 * MB)).toBe(30000);
    expect(draftEveryMs(30 * MB - 1)).toBe(30000);
    expect(draftEveryMs(30 * MB)).toBe(60000);
    expect(draftEveryMs(200 * MB)).toBe(60000);
  });

  let size; let puts; let store; let d;
  beforeEach(() => {
    vi.useFakeTimers();
    size = 0; puts = [];
    store = { put: vi.fn((rec) => { puts.push(rec.blob.size); return Promise.resolve('m1'); }), delete: vi.fn(() => Promise.resolve()) };
    d = createMemoDraft({ store, owner: 'j1', snapshot: () => ({ blob: { size, type: 'audio/webm' }, durMs: size / 100, mime: 'audio/webm' }) });
  });
  afterEach(async () => { await d.stop(); vi.useRealTimers(); });

  const grow = (bytes) => { size += bytes; };
  const wait = async (ms) => { await vi.advanceTimersByTimeAsync(ms); };

  it('the first write comes after one second: a kill three seconds in leaves what was said (break2)', async () => {
    d.start();
    grow(16000); await wait(1000);
    expect(puts).toEqual([16000]);
    grow(40000); await wait(3999);                        // then the usual beat, not every second
    expect(puts.length).toBe(1);
    await wait(1);
    expect(puts).toEqual([16000, 56000]);
  });

  it('nothing handed over in the first second: it looks again a second later, and writes nothing empty', async () => {
    d.start();
    await wait(1000);
    expect(puts).toEqual([]);
    grow(16000); await wait(1000);
    expect(puts).toEqual([16000]);
  });

  it('writes every 4 s while small, then waits by the size it last wrote', async () => {
    grow(1000); d.start(); await wait(1000); puts.length = 0;   // past the first write
    grow(0.5 * MB - 1000); await wait(4000);
    expect(puts).toEqual([0.5 * MB]);
    grow(4.5 * MB); await wait(4000);                     // still 4 s: the last write was small
    expect(puts.length).toBe(2);
    grow(MB); await wait(14000);                          // 5 MB written: next at 15 s, not 4
    expect(puts.length).toBe(2);
    await wait(1000);
    expect(puts.length).toBe(3);
    grow(35 * MB); await wait(15000);                     // 6 MB -> this one at 15 s
    expect(puts.length).toBe(4);
    grow(MB); await wait(59000);                          // 41 MB written: next at 60 s
    expect(puts.length).toBe(4);
    await wait(1000);
    expect(puts.length).toBe(5);
  });

  it('hide, pagehide and the lazy-reload flush write at once, whatever the size', async () => {
    let reloadFlush = null;
    globalThis.beforeLazyReload = (fn) => { reloadFlush = fn; return () => { reloadFlush = null; }; };
    try {
      d.start();
      grow(40 * MB); await wait(4000);
      expect(puts.length).toBe(1);
      grow(MB);
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      await wait(0);
      expect(puts.length).toBe(2);
      grow(MB); window.dispatchEvent(new Event('pagehide')); await wait(0);
      expect(puts.length).toBe(3);
      grow(MB); await reloadFlush();
      expect(puts.length).toBe(4);
    } finally {
      delete globalThis.beforeLazyReload;
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    }
  });

  it('a fixed everyMs (tests, callers that ask) keeps its own beat', async () => {
    await d.stop();
    d = createMemoDraft({ store, owner: 'j1', everyMs: 1000, snapshot: () => ({ blob: { size, type: 'audio/webm' }, durMs: 1, mime: 'audio/webm' }) });
    d.start();
    grow(50 * MB); await wait(1000);
    grow(1); await wait(1000);
    expect(puts.length).toBe(2);
  });

  it('stop ends the timer: nothing is written after it', async () => {
    d.start();
    grow(MB / 2); await wait(4000);
    await d.stop();
    grow(MB); await wait(120000);
    expect(puts.length).toBe(1);
  });
});

describe('memo-draft: the edges around a write', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const settle = async () => { await vi.advanceTimersByTimeAsync(0); };
  function make(opts = {}) {
    const recs = [];
    const store = opts.store || {
      put: vi.fn((rec) => { recs.push(rec); return Promise.resolve(opts.putId === undefined ? 'm1' : opts.putId); }),
      delete: vi.fn(() => Promise.resolve()),
    };
    let snap = opts.snap === undefined
      ? { blob: { size: 100, type: 'audio/webm' }, durMs: 2000, mime: 'audio/webm' }
      : opts.snap;
    const d = createMemoDraft({
      store,
      owner: opts.owner === undefined ? 'j1' : opts.owner,
      everyMs: 1000,
      snapshot: () => (typeof snap === 'function' ? snap() : snap),
    });
    return { d, store, recs, setSnap: (s) => { snap = s; } };
  }
  const snapOf = (size, extra = {}) => ({ blob: { size, type: 'audio/webm' }, durMs: 2000, mime: 'audio/webm', ...extra });

  it('a snapshot that throws, is empty, or has no audio yet writes nothing', async () => {
    const { d, store, setSnap } = make({ snap: () => { throw new Error('recorder gone'); } });
    d.start();
    await d.flush();
    setSnap(null);
    await d.flush();
    setSnap(snapOf(0));
    await d.flush();
    expect(store.put).not.toHaveBeenCalled();
    expect(d.id()).toBeNull();
    expect(d.idNow()).toBeNull();
    await d.stop();
  });

  it('flushing the same size twice writes once; a visible page does not flush', async () => {
    const { d, store } = make();
    d.start();
    await d.flush();
    await d.flush();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(store.put).toHaveBeenCalledTimes(1);
    await d.stop();
  });

  it('mime, duration and owner fall back when the snapshot leaves them blank', async () => {
    const { d, recs, setSnap } = make({ owner: null, snap: { blob: { size: 10, type: '' }, durMs: 0, mime: '' } });
    d.start();
    await d.flush();
    expect(recs[0].mime).toBe('audio/webm');
    expect(recs[0].duration).toBe(1);
    expect(recs[0].draftFor).toBe('');
    setSnap({ blob: { size: 20, type: '' }, durMs: 3500, mime: 'audio/mp4' });
    await d.flush();
    expect(recs[1].mime).toBe('audio/mp4');
    expect(recs[1].duration).toBe(3);   // as the clock of the recording shows it
    expect(recs[1].id).toBe('m1');
    await d.stop();
  });

  it('a put that resolves with no id leaves the draft id-less until a later write names it', async () => {
    let nextId;
    const store = { put: vi.fn(() => Promise.resolve(nextId)), delete: vi.fn(() => Promise.resolve()) };
    const { d, setSnap } = make({ store });
    d.start();
    await d.flush();
    expect(d.id()).toBeNull();
    nextId = 'm2';
    setSnap(snapOf(200));
    await d.flush();
    expect(d.id()).toBe('m2');
    expect(await d.stop()).toBe('m2');
  });

  it('idNow is undefined while a write is in flight, then the id', async () => {
    let land;
    const store = { put: vi.fn(() => new Promise((r) => { land = r; })), delete: vi.fn(() => Promise.resolve()) };
    const { d } = make({ store });
    d.start();
    const done = d.flush();
    await settle();
    expect(d.idNow()).toBeUndefined();
    land('m9');
    await done;
    expect(d.idNow()).toBe('m9');
    await d.stop();
  });

  it('a failed write is quiet and the same size is tried again on the next flush', async () => {
    const store = {
      put: vi.fn()
        .mockRejectedValueOnce(new Error('storage full'))
        .mockResolvedValue('m1'),
      delete: vi.fn(() => Promise.resolve()),
    };
    const { d } = make({ store });
    d.start();
    await d.flush();
    expect(d.id()).toBeNull();
    await d.flush();
    expect(store.put).toHaveBeenCalledTimes(2);
    expect(d.id()).toBe('m1');
    await d.stop();
  });

  it('a failed older write does not make the newer size write again', async () => {
    let failFirst;
    const store = {
      put: vi.fn()
        .mockImplementationOnce(() => new Promise((_r, rej) => { failFirst = rej; }))
        .mockResolvedValue('m1'),
      delete: vi.fn(() => Promise.resolve()),
    };
    const { d, setSnap } = make({ store });
    d.start();
    const first = d.flush();
    await settle();
    setSnap(snapOf(200));
    const second = d.flush();
    failFirst(new Error('storage full'));
    await first;
    await second;
    await d.flush();
    expect(store.put).toHaveBeenCalledTimes(2);
    await d.stop();
  });

  it('discard deletes what was written; discard of nothing deletes nothing', async () => {
    const a = make();
    a.d.start();
    await a.d.flush();
    await a.d.discard();
    expect(a.store.delete).toHaveBeenCalledWith('m1');

    const b = make();
    b.d.start();
    await b.d.discard();
    expect(b.store.delete).not.toHaveBeenCalled();
  });

  it('discard before the queued write runs means the take is never written', async () => {
    const { d, store } = make();
    d.start();
    d.flush();
    await d.discard();
    expect(store.put).not.toHaveBeenCalled();
    expect(store.delete).not.toHaveBeenCalled();
  });

  it('discard still resolves when the store cannot delete', async () => {
    const store = { put: vi.fn(() => Promise.resolve('m1')) };
    const { d } = make({ store });
    d.start();
    await d.flush();
    await expect(d.discard()).resolves.toBeUndefined();
  });

  it('starting twice, or after discard, starts nothing new', async () => {
    const { d, store } = make();
    d.start();
    d.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(store.put).toHaveBeenCalledTimes(1);
    await d.discard();
    d.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.put).toHaveBeenCalledTimes(1);
  });

  it('a timer that fires after stop writes nothing', async () => {
    const { d, store } = make();
    d.start();
    vi.stubGlobal('clearTimeout', () => {});
    await d.stop();
    vi.unstubAllGlobals();
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.put).not.toHaveBeenCalled();
  });

});
