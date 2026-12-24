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
