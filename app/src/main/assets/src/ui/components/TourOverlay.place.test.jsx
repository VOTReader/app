/* Where the tour's card goes: whole on the screen and clear of the ring, wherever there is room for that. */
import { describe, it, expect } from 'vitest';
import { placeTourCard, ringAround } from './TourOverlay.jsx';

const box = (/** @type {number} */ left, /** @type {number} */ top, /** @type {number} */ width, /** @type {number} */ height) => ({ left, top, width, height });
const phone = { vw: 360, vh: 640, w: 336, h: 200 };
/** @param {any} g */
const whole = (g) => {
  const at = placeTourCard(g);
  expect(at.left).toBeGreaterThanOrEqual(12); expect(at.top).toBeGreaterThanOrEqual(12);
  expect(at.left + g.w).toBeLessThanOrEqual(g.vw - 12); expect(at.top + g.h).toBeLessThanOrEqual(g.vh - 12);
  return at;
};

describe('placeTourCard', () => {
  it('under the ring where there is room, over it where there is not', () => {
    expect(whole({ ...phone, ring: box(300, 4, 56, 56) })).toEqual({ left: 12, top: 72, clear: true });
    expect(whole({ ...phone, ring: box(2, 570, 356, 68) })).toEqual({ left: 12, top: 358, clear: true });
  });
  it('beside it on a phone on its side, and beside a rail', () => {
    const side = { vw: 800, vh: 360, w: 400, h: 200 };
    expect(whole({ ...side, ring: box(20, 90, 300, 180) })).toEqual({ left: 332, top: 80, clear: true });
    expect(whole({ ...side, ring: box(480, 90, 300, 180) })).toEqual({ left: 68, top: 80, clear: true });
    expect(whole({ vw: 1280, vh: 800, w: 440, h: 200, ring: box(2, 2, 90, 796) })).toEqual({ left: 104, top: 300, clear: true });
  });
  it('with room nowhere it says so, and stands at the edge farther from the ring', () => {
    expect(whole({ ...phone, h: 300, ring: box(12, 100, 336, 300) })).toEqual({ left: 12, top: 328, clear: false });
    expect(whole({ ...phone, h: 300, ring: box(12, 300, 336, 300) })).toEqual({ left: 12, top: 12, clear: false });
  });
  it('with nothing to ring it stands in the middle', () => {
    expect(whole({ ...phone, ring: null })).toEqual({ left: 12, top: 220, clear: true });
  });
});

describe('ringAround', () => {
  const el = (/** @type {number} */ l, /** @type {number} */ t, /** @type {number} */ r, /** @type {number} */ b) => /** @type {any} */ ({ getBoundingClientRect: () => ({ left: l, top: t, right: r, bottom: b }) });
  it('stands 6 px outside the thing, and inside the screen at its edges', () => {
    expect(ringAround(el(100, 100, 200, 140), 360, 640)).toEqual(box(94, 94, 112, 52));
    expect(ringAround(el(0, 572, 360, 640), 360, 640)).toEqual(box(2, 566, 356, 72));
    expect(ringAround(el(0, 0, 80, 640), 1280, 640)).toEqual(box(2, 2, 84, 636));
  });
  it('a thing scrolled half away is not pretended to be whole', () => {
    expect(ringAround(el(20, -40, 340, 60), 360, 640).top).toBe(-46);
  });
});
