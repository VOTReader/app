/* offline-library (B5) — the page's side of "is the offline library
   complete?": phases come only from a worker's answer, a repair shows
   "fixed" only on a fresh complete read, and no answer is never "complete". */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OfflineLibrary, askWorker, START_DELAY_MS, FIXED_SHOW_MS } from './offline-library.js';

/** A worker stand-in that answers each message type from a script. */
function fakeWorker(answers) {
  const asked = [];
  return {
    asked,
    postMessage(msg, ports) {
      asked.push(msg.type);
      const a = answers[msg.type];
      const reply = typeof a === 'function' ? a() : a;
      if (reply !== undefined && ports && ports[0]) ports[0].postMessage(reply);
    },
  };
}
const status = (missing) => ({ type: 'OFFLINE_STATUS', total: 60, missing, complete: missing.length === 0 });

const online = (on) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => on });

beforeEach(() => { OfflineLibrary._reset(); localStorage.removeItem('vot-offline-told'); });
afterEach(() => { OfflineLibrary._reset(); vi.useRealTimers(); delete /** @type {any} */ (navigator).onLine; });

describe('askWorker', () => {
  it('resolves the worker\'s OFFLINE_STATUS reply', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status(['./dist/bundle-a-bible.js']) });
    const r = await askWorker(w, 'CHECK_OFFLINE', 1000);
    expect(r && r.missing).toEqual(['./dist/bundle-a-bible.js']);
  });
  it('resolves null when there is no worker, or it never answers (an older build)', async () => {
    expect(await askWorker(null, 'CHECK_OFFLINE', 50)).toBeNull();
    expect(await askWorker(fakeWorker({}), 'CHECK_OFFLINE', 50)).toBeNull();
  });
  it('resolves null for a malformed reply rather than trusting it', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: { type: 'OFFLINE_STATUS', complete: true } });
    expect(await askWorker(w, 'CHECK_OFFLINE', 200)).toBeNull();
  });
  it('resolves null when the worker could not read its caches (an error reply is not a status)', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: { type: 'OFFLINE_STATUS', total: 0, missing: [], complete: false, error: 'boom' } });
    expect(await askWorker(w, 'CHECK_OFFLINE', 200)).toBeNull();
  });
  it('resolves null for a reply claiming complete with a nonsense total (refuter probe, 2026-09-22)', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: { type: 'OFFLINE_STATUS', total: -1, missing: [], complete: true } });
    expect(await askWorker(w, 'CHECK_OFFLINE', 200)).toBeNull();
    const w2 = fakeWorker({ CHECK_OFFLINE: { type: 'OFFLINE_STATUS', total: 1, missing: ['a', 'b'], complete: false } });
    expect(await askWorker(w2, 'CHECK_OFFLINE', 200)).toBeNull();
  });
  it('resolves null for a self-contradicting reply (incomplete with nothing missing)', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: { type: 'OFFLINE_STATUS', total: 60, missing: [], complete: false } });
    expect(await askWorker(w, 'CHECK_OFFLINE', 200)).toBeNull();
  });
});

describe('OfflineLibrary.check', () => {
  it('incomplete library -> "incomplete" with the missing count', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b', 'c']) });
    await OfflineLibrary.check(() => w, 1000);
    expect(OfflineLibrary.getState()).toEqual({ phase: 'incomplete', missing: 3 });
  });
  it('complete library -> "complete" (nothing to show)', async () => {
    await OfflineLibrary.check(() => fakeWorker({ CHECK_OFFLINE: status([]) }), 1000);
    expect(OfflineLibrary.getState().phase).toBe('complete');
  });
  it('no answer -> "unknown" (nothing to show, never a false alarm)', async () => {
    await OfflineLibrary.check(() => fakeWorker({}), 50);
    expect(OfflineLibrary.getState().phase).toBe('unknown');
  });
});

describe('OfflineLibrary.retry', () => {
  it('asks REPAIR_OFFLINE and shows "fixed" only when the fresh read is complete, then settles', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let repaired = false;
    const w = fakeWorker({
      CHECK_OFFLINE: status(['a', 'b']),
      REPAIR_OFFLINE: () => { repaired = true; return status([]); },
    });
    await OfflineLibrary.check(() => w, 1000);
    const p = OfflineLibrary.retry(1000);
    expect(OfflineLibrary.getState()).toEqual({ phase: 'retrying', missing: 2 });
    await p;
    expect(repaired).toBe(true);
    expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE']);
    expect(OfflineLibrary.getState().phase).toBe('fixed');
    vi.advanceTimersByTime(FIXED_SHOW_MS + 1);
    expect(OfflineLibrary.getState().phase).toBe('complete');
  });
  it('a repair that leaves files out is "still" incomplete, with the new count', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b']), REPAIR_OFFLINE: status(['b']) });
    await OfflineLibrary.check(() => w, 1000);
    await OfflineLibrary.retry(1000);
    expect(OfflineLibrary.getState()).toEqual({ phase: 'still', missing: 1 });
  });
  it('a repair with no answer is "still" incomplete - never "fixed"', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status(['a']) });
    await OfflineLibrary.check(() => w, 1000);
    await OfflineLibrary.retry(50);
    expect(OfflineLibrary.getState()).toEqual({ phase: 'still', missing: 1 });
  });
});

describe('OfflineLibrary.dismiss / start', () => {
  it('dismiss hides the notice without pretending the library is complete', async () => {
    await OfflineLibrary.check(() => fakeWorker({ CHECK_OFFLINE: status(['a']) }), 1000);
    OfflineLibrary.dismiss();
    expect(OfflineLibrary.getState()).toEqual({ phase: 'dismissed', missing: 1 });
  });
  it('start asks the ACTIVE worker once, after the boot delay', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const w = fakeWorker({ CHECK_OFFLINE: status(['a']) });
    const origSW = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ active: w }) } });
    try {
      OfflineLibrary.start();
      OfflineLibrary.start();                 // idempotent
      await Promise.resolve(); await Promise.resolve();
      expect(w.asked).toEqual([]);            // not before the delay
      vi.advanceTimersByTime(START_DELAY_MS + 1);
      expect(w.asked).toEqual(['CHECK_OFFLINE']);
      vi.useRealTimers();
      // 12-23: what is missing is fetched without a tap and without a word
      await vi.waitFor(() => expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE']), { timeout: 3000, interval: 5 });
    } finally {
      if (origSW) Object.defineProperty(navigator, 'serviceWorker', origSW);
      else delete /** @type {any} */ (navigator).serviceWorker;
    }
  });
});

/* 12-23: the app fetches what is missing by itself. It speaks only when files stay away with the connection there. */
describe('OfflineLibrary.fill', () => {
  const short = () => fakeWorker({ CHECK_OFFLINE: status(['a', 'b']), REPAIR_OFFLINE: status(['b']) });
  it('all of it came: complete, and never "fixed" (nobody asked)', async () => {
    await OfflineLibrary.check(() => fakeWorker({ CHECK_OFFLINE: status(['a']), REPAIR_OFFLINE: status([]) }), 1000);
    const seen = [];
    OfflineLibrary.subscribe(() => seen.push(OfflineLibrary.getState().phase));
    expect(await OfflineLibrary.fill(1000)).toBe('complete');
    expect(seen).toEqual(['filling', 'complete']);
  });
  it('files refused with the connection there: said, once a week', async () => {
    online(true);
    await OfflineLibrary.check(short, 1000);
    expect(await OfflineLibrary.fill(1000)).toBe('still');
    expect(OfflineLibrary.getState()).toEqual({ phase: 'still', missing: 1 });
    expect(await OfflineLibrary.fill(1000)).toBe('incomplete');
    localStorage.setItem('vot-offline-told', String(Date.now() - 8 * 86400000));
    expect(await OfflineLibrary.fill(1000)).toBe('still');
  });
  it('the connection gone: nothing is said', async () => {
    online(false);
    await OfflineLibrary.check(short, 1000);
    expect(await OfflineLibrary.fill(1000)).toBe('incomplete');
  });
  it('a worker the browser ended before it was done is asked again, a few times', async () => {
    online(true);
    const w = fakeWorker({ CHECK_OFFLINE: status(['a']) });
    await OfflineLibrary.check(() => w, 1000);
    expect(await OfflineLibrary.fill(5)).toBe('incomplete');
    expect(w.asked.filter((t) => t === 'REPAIR_OFFLINE')).toHaveLength(4);
  });
  it('while a recording he asked for is on its way the worker is told to hold, once a second, and no longer (12-24)', async () => {
    let coming = true;
    vi.stubGlobal('AudioPlayer', { needsLine: () => coming });
    let answer;
    const w = { asked: [], postMessage(msg, ports) { this.asked.push(msg.type); if (msg.type === 'CHECK_OFFLINE') ports[0].postMessage(status(['a'])); else if (ports) answer = () => ports[0].postMessage(status([])); } };
    await OfflineLibrary.check(() => w, 1000);
    vi.useFakeTimers();
    try {
      const filled = OfflineLibrary.fill();
      expect(w.asked).toEqual(['CHECK_OFFLINE', 'HOLD_OFFLINE', 'REPAIR_OFFLINE']);   // before the worker begins
      const holds = () => w.asked.filter((t) => t === 'HOLD_OFFLINE').length;
      vi.advanceTimersByTime(5000);
      expect(holds()).toBe(6);
      coming = false;
      vi.advanceTimersByTime(5000);
      expect(holds()).toBe(6);
      vi.useRealTimers();
      answer();
      expect(await filled).toBe('complete');
    } finally { vi.unstubAllGlobals(); }
  });
  it('a tap on Try again while it runs is answered by the tap', async () => {
    const waiting = [];
    const w = { postMessage(msg, ports) { if (msg.type === 'CHECK_OFFLINE') ports[0].postMessage(status(['a'])); else waiting.push(ports[0]); } };
    await OfflineLibrary.check(() => w, 1000);
    const quiet = OfflineLibrary.fill(1000);
    const tap = OfflineLibrary.retry(1000);
    waiting.forEach((p) => p.postMessage(status([])));
    await quiet;
    expect(await tap).toBe('fixed');
  });
});

/* h1104-19: a library left incomplete by a dropped signal stayed incomplete when the signal came back: the banner
   (and the "still" banner's "Connect to the internet, then retry") waited for a tap. Now the page repairs it on its
   own when the browser says it is back online, quietly for a reader who dismissed the banner. */
describe('OfflineLibrary repairs itself when the network returns', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  it('incomplete, then online: the missing files are fetched without a tap', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status(['a', 'b']), REPAIR_OFFLINE: status([]) });
    await OfflineLibrary.check(() => w, 1000);
    expect(OfflineLibrary.getState().phase).toBe('incomplete');
    window.dispatchEvent(new Event('online'));
    // The repair's answer comes back over a MessageChannel: wait on the state, not on one tick (rel1: under a loaded
    // machine the port's message landed after a single setTimeout(0) and the test saw 'retrying').
    await vi.waitFor(() => expect(OfflineLibrary.getState().phase).toBe('complete'), { timeout: 3000, interval: 5 });
    expect(w.asked).toEqual(['CHECK_OFFLINE', 'REPAIR_OFFLINE']);
  });
  it('a reader who closed the banner is not shown it again while the repair runs', async () => {
    let answer;
    const w = { asked: [], postMessage(msg, ports) { this.asked.push(msg.type); if (msg.type === 'CHECK_OFFLINE') ports[0].postMessage(status(['a'])); else answer = () => ports[0].postMessage(status([])); } };
    await OfflineLibrary.check(() => w, 1000);
    OfflineLibrary.dismiss();
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(w.asked).toContain('REPAIR_OFFLINE'), { timeout: 3000, interval: 5 });
    expect(OfflineLibrary.getState().phase).toBe('filling');   // nothing on the page
    answer();
    await vi.waitFor(() => expect(OfflineLibrary.getState().phase).toBe('complete'), { timeout: 3000, interval: 5 });
  });
  it('a whole library, or a repair already running, asks nothing more', async () => {
    const w = fakeWorker({ CHECK_OFFLINE: status([]) });
    await OfflineLibrary.check(() => w, 1000);
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(w.asked).toEqual(['CHECK_OFFLINE']);
  });
});
