/* Long work, a share of each frame (12-23): what the page reads after an open is taken in steps, and it draws between
   them. (A worker's messages, taken the same way: worker-client.test.js.) */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { inShares, atOnce } from './shares.js';

/** Long enough for one frame and the timer behind it. */
const FRAME = 20;
/** The page's clock: each step turns it on by 9 ms. */
let clock = 0;
/** @type {number[]} */ let steps = [];
function* seven() {
  for (let i = 1; i <= 7; i++) { steps.push(i); clock += 9; yield; }
  return 'read';
}
/** @param {Promise<any>} p */
function watch(p) {
  const s = { state: /** @type {any} */ ('pending') };
  p.then((v) => { s.state = { value: v }; }, (e) => { s.state = { error: String(e && e.message) }; });
  return s;
}

beforeEach(() => {
  vi.useFakeTimers();
  clock = 0;
  steps = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('a read in steps', () => {
  it('takes a share, lets the page draw, and goes on to what it returns', async () => {
    const r = watch(inShares(seven()));
    await vi.advanceTimersByTimeAsync(0);
    expect(steps, '20 ms are past with the third').toEqual([1, 2, 3]);
    await vi.advanceTimersByTimeAsync(FRAME);
    expect(steps).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(FRAME);
    expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(r.state).toEqual({ value: 'read' });
  });

  it('a short one is over in its first share, with no frame waited for', async () => {
    const r = watch(inShares((function* () { yield; return 'short'; })()));
    await vi.advanceTimersByTimeAsync(0);
    expect(r.state).toEqual({ value: 'short' });
  });

  it('a page nobody sees takes it at once (its timers run once a second)', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const r = watch(inShares(seven()));
    await vi.advanceTimersByTimeAsync(0);
    expect(r.state).toEqual({ value: 'read' });
  });

  it('is dropped once nobody wants it', async () => {
    let wanted = true;
    const r = watch(inShares(seven(), () => wanted));
    await vi.advanceTimersByTimeAsync(0);
    wanted = false;
    await vi.advanceTimersByTimeAsync(FRAME * 5);
    expect(steps).toEqual([1, 2, 3]);
    expect(r.state).toEqual({ value: undefined });
  });

  it("a step that fails is its caller's to know, in a later share too", async () => {
    const r = watch(inShares((function* () { yield* seven(); throw new Error('a bad file'); })()));
    await vi.advanceTimersByTimeAsync(FRAME * 5);
    expect(r.state).toEqual({ error: 'a bad file' });
  });

  it('is taken whole by whoever cannot wait', () => {
    expect(atOnce(seven())).toBe('read');
    expect(steps).toHaveLength(7);
  });
});
