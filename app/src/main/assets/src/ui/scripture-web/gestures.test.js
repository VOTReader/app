// @ts-nocheck -- real pointer and wheel events on a web with a real camera
/* A finger on the Scripture Web: it pans, zooms and opens what it means to, and a control over the web is the control's. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { attachWebGestures, spendPress, LONG_PRESS_MS } from './gestures.js';
import { createCamera, clampCamera, zoomAbout, xToVerse } from '../../utils/scripture-web/geometry.js';

const ZOOM = 10;   // pixels a verse: 100 px of a finger are 10 verses
let web, list, button, cam, does, clock, motion, detach;

/** One event of a pointer, `after` ms later than the last. */
function point(type, x, y = 300, { id = 1, on = web, after = 10, ...more } = {}) {
  clock += after;
  const e = new PointerEvent('pointer' + type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y, ...more });
  Object.defineProperty(e, 'timeStamp', { value: clock });
  on.dispatchEvent(e);
}
const press = (x, y, more) => { point('down', x, y, more); point('up', x, y, more); };
const drag = (from, to, more) => { point('down', from, 300, more); for (let i = 1; i <= 6; i++) point('move', from + (to - from) * (i / 6), 300, more); };
const wheel = (on, more) => { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 500, clientY: 300, ...more }); on.dispatchEvent(e); return e.defaultPrevented; };
const moved = () => +(cam.x - start.x).toFixed(3), zoomed = () => +(cam.ppv / start.ppv).toFixed(3), opened = () => does.tap.mock.calls.length;
let start;

beforeEach(() => {
  clock = 5000; motion = null; vi.useFakeTimers(); vi.spyOn(performance, 'now').mockImplementation(() => clock);
  document.body.innerHTML = '<div class="sw-root"><div class="sw-list"><button></button></div><input></div>';
  web = document.body.firstChild; list = web.firstChild; button = list.firstChild; web.setPointerCapture = () => {};
  cam = createCamera(1000); clampCamera(cam, 1000, 4000); cam.ppv = ZOOM; clampCamera(cam, 1000, 4000); start = { ...cam };
  does = { hover: vi.fn(), tap: vi.fn(), doubleTap: vi.fn(), hold: vi.fn(() => false) };
  detach = attachWebGestures(web, {
    loc: (e) => ({ x: e.clientX, y: e.clientY }), dpr: () => 1, cam: () => cam, view: () => ({ W: 1000, H: 600, DPR: 1 }), handlers: () => does, schedule() {}, maxZoom: () => 4000,
    clampCamera, zoomAbout, xToVerse, reduceMotion: () => false, animate: (step) => { motion = step; return () => { motion = null; }; },
  });
});
afterEach(() => { detach(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('one finger', () => {
  it('pans as far as it goes, and lets go without opening anything', () => {
    drag(600, 500); point('up', 500, 300, { after: 400 });
    expect([moved(), zoomed(), opened()]).toEqual([10, 1, 0]);
  });

  it('that flicks the web sets it gliding on the same way, slower and slower, until it stands', () => {
    drag(600, 420); point('up', 420);
    const steps = []; let at = cam.x;
    for (let i = 0; motion && i < 500; i++) { const more = motion(16) !== false; steps.push(cam.x - at); at = cam.x; if (!more) motion = null; }
    expect([motion, steps.every((d) => d >= 0), steps.at(-1) < steps[0], cam.x > start.x + 20]).toEqual([null, true, true, true]);
  });

  it('opens what it taps, also when it trembled; a swipe across the web opens nothing', () => {
    press(300, 200);
    expect(opened()).toBe(1);
    point('down', 600, 200, { after: 900 }); point('move', 601, 202); point('up', 601, 202);
    expect(opened()).toBe(2);
    point('down', 300, 200, { after: 900 }); for (let y = 210; y <= 300; y += 10) point('move', 300, y); point('up', 300, 300);
    expect([opened(), moved()]).toEqual([2, 0]);
  });

  it('twice in one place zooms there, and what the first tap opened is closed again; twice apart is two taps', () => {
    const close = vi.fn(); does.snapshot = () => close;
    press(300, 200); press(312, 210);
    expect([opened(), does.doubleTap.mock.calls, close.mock.calls.length]).toEqual([1, [[312, 210]], 1]);
    point('down', 300, 200, { after: 900 }); point('up', 300, 200); press(360, 200);
    expect([opened(), does.doubleTap.mock.calls.length, close.mock.calls.length]).toEqual([3, 1, 1]);
  });

  it('held still on a book’s name does what holding does, and then opens nothing', () => {
    does.hold.mockReturnValue(true);
    point('down', 300, 500); vi.advanceTimersByTime(LONG_PRESS_MS + 10); point('move', 200, 500, { after: LONG_PRESS_MS }); point('up', 200, 500);
    expect([does.hold.mock.calls.length, opened(), moved()]).toEqual([1, 0, 0]);
  });
});

describe('two fingers', () => {
  const pinch = () => { point('down', 400); point('down', 600, 300, { id: 2 }); point('move', 300); point('move', 700, 300, { id: 2 }); };

  it('zoom about the middle between them, whatever a third one does', () => {
    point('down', 400); point('down', 600, 300, { id: 2 }); point('down', 100, 500, { id: 3 }); point('move', 300, 500, { id: 3 });
    expect([moved(), zoomed()]).toEqual([0, 1]);
    point('move', 300); point('move', 700, 300, { id: 2 });
    expect([moved(), zoomed()]).toEqual([0, 2]);
  });

  it.each(['up', 'cancel'])('when one of them goes (%s) the other pans on from where it is, and opens nothing', (ends) => {
    pinch(); point(ends, 700, 300, { id: 2 });
    const x = cam.x;
    point('move', 200); point('up', 200, 300, { after: 400 });
    expect([+(cam.x - x).toFixed(3), zoomed(), opened()]).toEqual([5, 2, 0]);
  });
});

describe('a control over the web', () => {
  it('has the finger that went down on it: the web neither pans nor opens anything, and another finger’s drag goes on', () => {
    drag(100, 300, { on: button }); point('up', 300, 300, { on: button });
    expect([moved(), opened()]).toEqual([0, 0]);
    point('down', 500); point('down', 100, 50, { id: 2, on: button }); point('move', 300, 50, { id: 2, on: button }); point('up', 300, 50, { id: 2, on: button });
    point('move', 400); point('up', 400, 300, { after: 400 });
    expect([moved(), opened()]).toEqual([10, 0]);
  });

  it('closed by a tap beside it: that tap opens nothing on the web, the next one does', () => {
    web.addEventListener('pointerdown', (e) => spendPress(e, web), { capture: true, once: true });
    press(300, 200);
    expect(opened()).toBe(0);
    press(300, 200, { after: 600 });
    expect(opened()).toBe(1);
  });

  it('scrolls with the wheel by itself; over the web it zooms, and sideways it pans', () => {
    expect([wheel(list, { deltaY: 100 }), moved(), zoomed()]).toEqual([false, 0, 1]);
    expect([wheel(web, { deltaX: 50, deltaY: 4 }), moved(), zoomed()]).toEqual([true, 5, 1]);
    expect([wheel(web, { deltaY: 100 }), zoomed() < 1]).toEqual([true, true]);
  });
});
