/* The navigation stream (w3): the double-tap's way back, the eased flyTo, the journey, the
   go-to and the doors in. The camera, the journey and the selection are wired as the screen wires
   them (contracts.test.jsx's harness), with a frame loop that runs on demand. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useWebCamera } from './use-web-camera.js';
import { useWebSelection } from './use-web-selection.js';
import {
  useJourney, arrive, moveTo, stopOf, chainTo, pathOf, pathTree, pathPicture, pathFrame, visitedOf, trailForStorage, restoreTrail,
  EMPTY_TRAIL, NO_PATH, TRAIL_CAP,
} from './use-journey.js';
import { useFrameScheduler } from './use-frame-scheduler.js';
import { fitPPV, verseToX } from '../../utils/scripture-web/geometry.js';

/* A frame loop that runs when the test says: requestAnimationFrame queues, tick() runs the queue
   ms later on the clock the scheduler reads. */
let rafQueue = [], clock = 0;
const tick = (ms = 16) => {
  clock += ms;
  const q = rafQueue; rafQueue = [];
  for (const cb of q) cb(clock);
};
/** Run frames until nothing more is asked for (or a cap). */
const settle = (ms = 16, cap = 400) => { let n = 0; while (rafQueue.length && n++ < cap) tick(ms); return n; };
beforeEach(() => {
  rafQueue = []; clock = 1000;
  vi.stubGlobal('requestAnimationFrame', (cb) => { rafQueue.push(cb); return rafQueue.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const TOTAL = 31102;
const graph = () => ({
  total: TOTAL, count: 2, buckets: [{ off: 0, len: 2, off20: 2, off10: 2, segments: 8, chunks: [[100, 20100]] }],
  books: [{ id: 'genesis-plain', title: 'Genesis', abbr: 'Gen' }],
  chapters: [[0, 1, 0, TOTAL]], chapterOfVerse: new Uint16Array(TOTAL),
  from: new Uint16Array([100, 200]), to: new Uint16Array([20100, 300]), votes: new Int16Array([7, 30]),
  votEdges: [], prophecy: [{ a: 5, b: 9000 }], votLinks: [], chunkSize: 256,
});

function mount({ loop = false } = {}) {
  const g = graph();
  const setAnnounce = vi.fn();
  const draws = vi.fn();
  const fallback = vi.fn();
  const hook = renderHook(() => {
    const frames = useFrameScheduler();
    frames.drawRef.current = draws;
    const schedule = loop ? frames.schedule : fallback;
    const modeRef = React.useRef('canonical');
    const cam = useWebCamera({ graph: g, density: 'famous', modeRef, schedule, animate: loop ? frames.animate : undefined });
    const journey = useJourney({ flyTo: cam.flyTo, seekTo: cam.seekTo });
    const resumeRef = React.useRef(null);
    const personalRef = React.useRef(null);
    const elevatorRef = React.useRef(null);
    const overlayFrameRef = React.useRef(null);
    const railOpts = React.useCallback(() => ({}), []);
    const sel = useWebSelection({
      graph: g, mode: 'canonical', density: 'famous', showUnderlay: false, resumeRef,
      camRef: cam.camRef, viewRef: cam.viewRef, focusRef: cam.focusRef, viewFor: cam.viewFor, yFrameFor: cam.yFrameFor,
      personalRef, railOpts, elevatorRef, overlayFrameRef, flyTo: cam.flyTo, seekTo: cam.seekTo, isFramed: cam.isFramed, journey, schedule, setAnnounce,
      holdView: cam.hold,
    });
    return { cam, sel, journey, frames };
  });
  const { cam } = hook.result.current;
  cam.setCanvas({ W: 800, H: 360, DPR: 1 });
  cam.camRef.current = { x: 15551, ppv: 8, total: TOTAL, y: 0 };
  return { hook, g, draws, setAnnounce, get: () => hook.result.current };
}

describe('the double-tap takes back its first tap (A1): the selection keeps a way back', () => {
  it('snapshot before a tap, then restore: the card the tap opened goes, and what was open returns', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 1 }); });
    const before = get().cam.focusRef.current;
    const undo = get().sel.handlersRef.current.snapshot();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse' });
    act(() => { undo(); });
    expect(get().sel.detail).toMatchObject({ kind: 'arc', index: 1 });
    expect(get().cam.focusRef.current, 'the focus is the one before the tap, whole').toBe(before);
  });

  /* w4 a11y hunt: a double-tap that only zoomed left the first tap's "8 connections here. Choose
     one." in the live region, so a screen reader heard a chooser that never stayed */
  it("the way back takes the first tap's words with it: the live region does not keep the card's", () => {
    const { get, setAnnounce } = mount();
    const undo = get().sel.handlersRef.current.snapshot();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    expect(setAnnounce, 'PRECONDITION: the card spoke').toHaveBeenLastCalledWith(expect.stringMatching(/connected/));
    act(() => { undo(); });
    expect(get().sel.detail).toBeNull();
    expect(setAnnounce).toHaveBeenLastCalledWith('');
  });

  /* The first tap on a verse of the ruler opened it and put it on the path; the double took back the card, not the
     stop: "Your path" had gone on to a verse the reader only zoomed in on, and where they had left off was gone. */
  it('the path is as it was before the tap: the verse it opened is no stop, and where they left off is still there', () => {
    const { get } = mount();
    act(() => { get().journey.push({ verse: 300, label: 'b' }, { verse: 5, label: 'a' }); get().journey.leave(); });
    const undo = get().sel.handlersRef.current.snapshot();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 100 }); });
    expect(get().journey.here.verse, 'PRECONDITION: the tap made it a stop').toBe(100);
    act(() => { undo(); });
    expect(get().journey.here).toBeNull();
    expect(get().journey.left.verse).toBe(300);
    expect(get().journey.trail.stops.map((s) => s.verse)).toEqual([5, 300]);
  });

  /* The first tap framed its line and made room for its card, and the double zoomed from there: three to thirty times,
     about a verse the finger was nowhere near. */
  it('the double zooms where the finger is: the web stands as it stood before its first tap, the panel\'s room given back', () => {
    const { get } = mount({ loop: true });
    const { cam, sel } = get();
    const c = cam.camRef.current, at = 600;
    const under = () => c.x + (at - cam.viewRef.current.W / 2) / c.ppv;
    Object.assign(c, { x: 12000, ppv: 0.05 });
    const was = { ...c }, verse = under();
    const undo = sel.handlersRef.current.snapshot();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); cam.coverTo({ right: 320, bottom: 0 }); });
    for (let i = 0; i < 9; i++) act(() => { tick(); });
    expect(c.ppv, 'PRECONDITION: the first tap moved the web').not.toBeCloseTo(was.ppv, 4);
    act(() => { undo(); });
    expect(cam.viewRef.current.W).toBe(800);
    expect(c).toEqual(was);
    act(() => { get().sel.handlersRef.current.doubleTap(at, 100); settle(); });
    expect(c.ppv / was.ppv).toBeCloseTo(2.5, 6);
    expect(under(), 'the verse under the finger').toBeCloseTo(verse, 3);
  });

  it('a first tap on empty sky with nothing open: the way back is nothing open', () => {
    const { get } = mount();
    const undo = get().sel.handlersRef.current.snapshot();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    act(() => { undo(); });
    expect(get().sel.detail).toBeNull();
    expect(get().cam.focusRef.current.arc).toBe(-1);
  });
});

describe('the frame loop\'s one motion (use-frame-scheduler.js animate)', () => {
  it('runs the step inside the frame, before the draw, until it has arrived', () => {
    const order = [];
    const { result } = renderHook(() => useFrameScheduler());
    result.current.drawRef.current = () => order.push('draw');
    let n = 0;
    const onEnd = vi.fn();
    act(() => { result.current.animate((ms) => { order.push('step ' + ms); return ++n < 3; }, onEnd); });
    settle(20);
    expect(order).toEqual(['step 16', 'draw', 'step 20', 'draw', 'step 20', 'draw']);
    expect(onEnd).toHaveBeenCalledWith(true);
  });
  it('a newer motion ends the one running, and stop() ends it where it is', () => {
    const { result } = renderHook(() => useFrameScheduler());
    const first = vi.fn(), second = vi.fn();
    const a = vi.fn(() => true), b = vi.fn(() => true);
    act(() => { result.current.animate(a, first); });
    tick();
    act(() => { result.current.animate(b, second); });
    expect(first).toHaveBeenCalledWith(false);
    tick();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    const third = vi.fn();
    const stop = result.current.animate(b, third);
    expect(second).toHaveBeenCalledWith(false);
    stop();
    expect(third).toHaveBeenCalledWith(false);
    tick();
    expect(b).toHaveBeenCalledTimes(1);
  });
  it('a step that throws ends the motion where it is, not arrived (s26.1), and the frame still draws', () => {
    const { result } = renderHook(() => useFrameScheduler());
    const draw = vi.fn();
    result.current.drawRef.current = draw;
    const onEnd = vi.fn();
    act(() => { result.current.animate(() => { throw new Error('a bad frame'); }, onEnd); });
    settle();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onEnd).toHaveBeenCalledWith(false);
    expect(draw).toHaveBeenCalledTimes(1);
  });
  it('a motion running when the screen goes ends there (its promise never hangs)', () => {
    const { result, unmount } = renderHook(() => useFrameScheduler());
    const onEnd = vi.fn();
    act(() => { result.current.animate(() => true, onEnd); });
    unmount();
    expect(onEnd).toHaveBeenCalledWith(false);
  });
});

describe('flyTo eases (A3): through the one frame loop, to exactly where the instant one lands', () => {
  /** Where the instant flyTo puts the camera for this target (no frame loop: it jumps). */
  async function instantly(target, opts) {
    const twin = mount();
    await twin.get().cam.flyTo(target, opts);
    return { ...twin.get().cam.camRef.current };
  }

  it('moves over several frames, resolves true on arrival, and lands where the jump would', async () => {
    const { get, draws } = mount({ loop: true });
    const want = await instantly({ x0: 20000, x1: 20100 });
    let done = null;
    act(() => { get().cam.flyTo({ x0: 20000, x1: 20100 }).then((ok) => { done = ok; }); });
    tick();
    const cam = get().cam.camRef.current;
    expect(Math.abs(cam.x - want.x), 'one frame in, it has left but not arrived').toBeGreaterThan(100);
    const frames = settle();
    expect(frames, 'a 600-900 ms fly at 16 ms a frame').toBeGreaterThan(30);
    await Promise.resolve();
    expect(done).toBe(true);
    expect(cam.x).toBeCloseTo(want.x, 9);
    expect(cam.ppv).toBeCloseTo(want.ppv, 9);
    expect(draws).toHaveBeenCalled();
  });

  it('a long hop zooms out on the way and back in', () => {
    const { get } = mount({ loop: true });
    const cam = get().cam.camRef.current;
    act(() => { get().cam.flyTo({ x: 100 }); });
    let lowest = cam.ppv;
    while (rafQueue.length) { tick(); lowest = Math.min(lowest, cam.ppv); }
    expect(lowest, 'Revelation-ward to Genesis: the camera rose to see both').toBeLessThan(8 / 4);
    expect(cam.ppv).toBeCloseTo(8, 9);
  });

  it('a panel that opens mid-flight narrows the view under the fly: it lands where the narrowed view frames the place, and never jumps', async () => {
    const { get } = mount({ loop: true });
    act(() => { get().cam.flyTo({ x0: 20000, x1: 20100 }); });
    for (let i = 0; i < 10; i++) tick();
    get().cam.coverTo({ right: 200, bottom: 0 }, true);
    const cam = get().cam.camRef.current, W = get().cam.viewRef.current.W;
    expect(W).toBe(600);
    let last = null, wide = 0;
    while (rafQueue.length) {
      tick();
      const now = [cam.x - W / 2 / cam.ppv, cam.x + W / 2 / cam.ppv];
      if (last) wide = Math.max(wide, Math.abs(now[0] - last[0]) / (last[1] - last[0]));
      last = now;
    }
    expect(verseToX(cam, W, 20000)).toBeCloseTo(0, 6);
    expect(verseToX(cam, W, 20100)).toBeCloseTo(W, 6);
    expect(wide, 'no frame moves the picture by its own width').toBeLessThan(1);
  });

  it('under reduced motion it jumps: arrived before any frame runs', async () => {
    const { get } = mount({ loop: true });
    const want = await instantly({ x: 9000, zoom: 4 });
    await expect(get().cam.flyTo({ x: 9000, zoom: 4 }, { reduceMotion: true })).resolves.toBe(true);
    expect(get().cam.camRef.current).toMatchObject({ x: want.x, ppv: want.ppv });
  });

  it('the reader\'s own reduced-motion setting makes it jump too', async () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    const { get } = mount({ loop: true });
    await expect(get().cam.flyTo({ x: 9000 })).resolves.toBe(true);
    expect(get().cam.camRef.current.x).toBe(9000);
  });

  it('a newer fly takes over (the old resolves false), and cancelFly stops one where it is', async () => {
    const { get } = mount({ loop: true });
    let first = null, second = null;
    act(() => { get().cam.flyTo({ x: 100 }).then((ok) => { first = ok; }); });
    tick(); tick();
    act(() => { get().cam.flyTo({ x: 20000 }).then((ok) => { second = ok; }); });
    await Promise.resolve();
    expect(first).toBe(false);
    tick(); tick(); tick();
    get().cam.cancelFly();
    await Promise.resolve();
    expect(second).toBe(false);
    const held = { ...get().cam.camRef.current };
    settle();
    expect(get().cam.camRef.current).toEqual(held);
  });

  it('an anchored zoom keeps the verse under the anchor where it is, all the way', () => {
    const { get } = mount({ loop: true });
    const cam = get().cam.camRef.current;
    const W = 800, ax = 300;
    const verseAt = () => cam.x + (ax - W / 2) / cam.ppv;
    const v0 = verseAt();
    const to = { x: v0 - (ax - W / 2) / 20, zoom: 20 / fitPPV(cam, W) };
    act(() => { get().cam.flyTo(to, { ms: 280, anchor: ax }); });
    while (rafQueue.length) { tick(); expect(verseAt()).toBeCloseTo(v0, 6); }
    expect(cam.ppv).toBeCloseTo(20, 9);
  });

  it('the double-tap zooms 2.5x about the tap, eased', () => {
    const { get } = mount({ loop: true });
    const cam = get().cam.camRef.current;
    const verseAt = (ax) => cam.x + (ax - 400) / cam.ppv;
    const v0 = verseAt(250);
    act(() => { get().sel.handlersRef.current.doubleTap(250, 100); });
    tick();
    expect(cam.ppv, 'one frame in it is on its way').toBeLessThan(20);
    settle();
    expect(cam.ppv).toBeCloseTo(20, 9);
    expect(verseAt(250)).toBeCloseTo(v0, 6);
  });
});

/* THE TRAIL (2026-11-03, Corbin: "going from link to link to link, to back a couple to a different
   link, and follow any number of paths through the bible"): a tree of stops. The pure rules first,
   then the trail as the screen wires it. */
describe('the trail: a tree of stops, where the reader is on it, and every way they have gone', () => {
  const at = (verse, extra) => Object.assign({ verse, label: 'v' + verse }, extra);
  const verses = (s) => s.map((e) => e.verse);
  const hereOf = (t) => stopOf(t, t.at);
  const stopAt = (t, verse) => t.stops.find((s) => s.verse === verse);
  /** A walk: each verse an arrival along a thread from the one before (arc ids from 1). */
  const walk = (...vs) => {
    let t = arrive(EMPTY_TRAIL, at(vs[1], { via: { arc: 1 } }), at(vs[0]));
    for (let k = 2; k < vs.length; k++) t = arrive(t, at(vs[k], { via: { arc: k } }), at(vs[k - 1]));
    return t;
  };

  it('the first arrival seeds where the reader set out from; the same place twice is one stop', () => {
    expect(verses(chainTo(arrive(EMPTY_TRAIL, at(100), at(5)), 1))).toEqual([5, 100]);
    const one = arrive(EMPTY_TRAIL, at(100));
    expect(verses(one.stops)).toEqual([100]);
    expect(verses(arrive(EMPTY_TRAIL, at(100), at(100)).stops), 'set out from where it arrives: no second stop').toEqual([100]);
    const t = walk(5, 100);
    const again = arrive(t, at(100, { open: { mode: 'verse', verse: 100 } }));
    expect(verses(again.stops)).toEqual([5, 100]);
    expect(hereOf(again).open, 'the stop keeps the panel the arrival names').toEqual({ mode: 'verse', verse: 100 });
  });

  it('walking back the way it came steps back, and the way ahead stays', () => {
    let t = walk(5, 100, 300);
    t = arrive(t, at(100));
    expect(hereOf(t).verse).toBe(100);
    expect(verses(pathOf(t).stops), 'the bar still holds the way ahead').toEqual([5, 100, 300]);
    expect(pathOf(t).here).toBe(1);
    t = arrive(t, at(5));
    expect(hereOf(t).verse, 'home: where the trail set out').toBe(5);
    expect(t.stops, 'nothing is lost by going home').toHaveLength(3);
  });

  /** What the panel lists: each stop of the path, and under it the side paths that left it there. */
  const said = (t) => pathTree(t).rows.map((r) => [r.n, r.kind, r.stop.verse,
    ...(r.sides.length ? [r.sides.map((s) => s.steps.map((p) => p.stop.verse))] : [])]);

  it('back a couple, then another way: a side path at the stop it left, and every path stays', () => {
    let t = walk(5, 100, 300, 400);
    t = moveTo(t, stopAt(t, 100).id);
    expect(verses(pathOf(t).stops), 'after going back, the way ahead is the way gone').toEqual([5, 100, 300, 400]);
    t = arrive(t, at(700, { via: { arc: 9 } }), at(100));
    expect(verses(chainTo(t, t.at))).toEqual([5, 100, 700]);
    expect(verses(pathOf(t).stops), 'the bar follows the new way').toEqual([5, 100, 700]);
    expect(said(t)).toEqual([[1, 'way', 5], [2, 'way', 100, [[300, 400]]], [3, 'here', 700]]);
    // the old path's end, gone to again: the way on from 100 points at it once more
    t = moveTo(t, stopAt(t, 400).id);
    expect(verses(pathOf(t).stops)).toEqual([5, 100, 300, 400]);
    expect(stopAt(t, 100).last).toBe(stopAt(t, 300).id);
    expect(said(t)).toEqual([[1, 'way', 5], [2, 'way', 100, [[700]]], [3, 'way', 300], [4, 'here', 400]]);
    // a third way from where the trail set out
    t = moveTo(t, stopAt(t, 5).id);
    t = arrive(t, at(900, { via: { arc: 11 } }), at(5));
    expect(said(t)).toEqual([[1, 'way', 5, [[100, 300, 400]]], [2, 'here', 900]]);
    // a side path's own side path hangs where it left
    const side = pathTree(t).rows[0].sides[0];
    expect(side.steps.map((p) => p.sides.map((x) => x.steps.map((s) => s.stop.verse)))).toEqual([[[700]], [], []]);
    expect([...visitedOf(t)].sort((x, y) => x - y)).toEqual([5, 100, 300, 400, 700, 900]);
  });

  it('moving to where the reader already is, on the way they already face, is the same trail', () => {
    const t = walk(5, 100, 300);
    expect(moveTo(t, t.at)).toBe(t);
    expect(moveTo(t, 999), 'no such stop').toBe(t);
  });

  it('arriving where the reader went on to before is that stop again, not a second one', () => {
    let t = walk(5, 100, 300);
    t = moveTo(t, stopAt(t, 100).id);
    t = arrive(t, at(300, { via: { arc: 2 } }), at(100));
    expect(t.stops).toHaveLength(3);
    expect(hereOf(t).verse).toBe(300);
  });

  it('a thread from somewhere else sets out from its own near end, a stop of its own first', () => {
    const t = walk(5, 100);
    const far = arrive(t, at(900, { via: { arc: 7 } }), at(800));
    expect(verses(chainTo(far, far.at))).toEqual([5, 100, 800, 900]);
    expect(stopAt(far, 800).via, 'the near end is a jump').toBeUndefined();
    expect(hereOf(far).via).toEqual({ arc: 7 });
    // a jump (no thread: the go-to, a book's name) never puts its origin in a trail it joins
    expect(verses(chainTo(arrive(t, at(900), at(800)), 2))).toEqual([5, 100, 900]);
  });

  // On John 3:16-18, a line of verse 17: "John 3:17" stood in the path as a stop of its own, and Back opened that card,
  // which the reader had never seen, before the passage they set out from.
  it('a thread of any verse of the passage the reader is on sets out from the passage', () => {
    const on = at(100, { label: 'the passage', open: { mode: 'verse', verse: 100, verseEnd: 102 } });
    const t = arrive(arrive(EMPTY_TRAIL, on), at(900, { via: { arc: 7 } }), at(102));
    expect(verses(chainTo(t, t.at))).toEqual([100, 900]);
    expect(t.stops[0]).toMatchObject({ label: 'the passage', open: { verse: 100, verseEnd: 102 } });
    const past = arrive(arrive(EMPTY_TRAIL, on), at(900, { via: { arc: 7 } }), at(103));
    expect(verses(chainTo(past, past.at)), 'the verse after it is another place').toEqual([100, 103, 900]);
  });

  // And the way back in: the row "John 3:16, you came from here" made the passage's stop John 3:16 alone, and that of verse 17 a third stop.
  it('a thread back to any verse of the passage he left is a step back, and the passage stays whole', () => {
    const on = at(100, { label: 'the passage', open: { mode: 'verse', verse: 100, verseEnd: 102 } });
    const off = arrive(arrive(EMPTY_TRAIL, on), at(900, { via: { arc: 7 } }), at(102));
    for (const v of [100, 101, 102]) {
      const t = arrive(off, at(v, { open: { mode: 'verse', verse: v }, via: { arc: 7 } }), at(900));
      expect(verses(t.stops), 'to ' + v).toEqual([100, 900]);
      expect(hereOf(t)).toMatchObject({ verse: 100, label: 'the passage', open: { verse: 100, verseEnd: 102 } });
    }
    const past = arrive(off, at(103, { via: { arc: 8 } }), at(900));
    expect(verses(past.stops), 'the verse after it is another place').toEqual([100, 900, 103]);
    const typed = arrive(off, at(100, { label: 'the verse', open: { mode: 'verse', verse: 100 } }));
    expect(hereOf(typed), 'Go to names the verse alone, and gets it').toMatchObject({ label: 'the verse', open: { mode: 'verse', verse: 100 } });
  });

  it(`keeps at most ${TRAIL_CAP} stops: the oldest branch ends go first, never the way to where the reader is`, () => {
    let t = arrive(EMPTY_TRAIL, at(2, { via: { arc: 1 } }), at(1));
    for (let v = 3; v <= 100; v++) t = arrive(t, at(v, { via: { arc: v } }), at(v - 1));
    t = moveTo(t, stopAt(t, 50).id);
    for (let v = 1001; v <= 1080; v++) t = arrive(t, at(v, { via: { arc: v } }), at(v === 1001 ? 50 : v - 1));
    expect(t.stops).toHaveLength(TRAIL_CAP);
    const path = verses(pathOf(t).stops);
    expect(path.slice(0, 50)).toEqual(Array.from({ length: 50 }, (_, k) => k + 1));
    expect(path.slice(50)).toEqual(Array.from({ length: 80 }, (_, k) => k + 1001));
    expect(Math.max(...verses(t.stops).filter((v) => v < 1000)), 'the old branch lost its far end first').toBe(80);
  });

  it('one long path with no way off it comes back whole, the reader at its end', () => {
    let t = arrive(EMPTY_TRAIL, at(1));
    for (let v = 2; v <= TRAIL_CAP + 40; v++) t = arrive(t, at(v, { via: { arc: v } }), at(v - 1));
    expect(t.stops, 'none of it is a branch end').toHaveLength(TRAIL_CAP + 40);
    const back = restoreTrail(JSON.parse(JSON.stringify(trailForStorage(t))), TOTAL);
    expect(hereOf(back)?.verse).toBe(TRAIL_CAP + 40);
    expect(verses(pathOf(back).stops)).toEqual(verses(t.stops));
  });

  it('the verses on the path are its own and its side paths\', never an earlier path\'s', () => {
    let t = walk(5, 100, 300);
    t = moveTo(t, stopAt(t, 100).id);
    t = arrive(t, at(700, { via: { arc: 9 } }), at(100));
    t = arrive(Object.assign({}, t, { at: -1 }), at(2000, { via: { arc: 6 } }), at(1990));
    expect([...visitedOf(t)].sort((x, y) => x - y)).toEqual([1990, 2000]);
    t = moveTo(t, stopAt(t, 5).id);
    expect([...visitedOf(t)].sort((x, y) => x - y)).toEqual([5, 100, 300, 700]);
    expect([...visitedOf(Object.assign({}, t, { at: -1 }))], 'on no path').toEqual([]);
  });

  it('ignores what is not a place', () => {
    const t = walk(5, 100);
    expect(arrive(t, /** @type {any} */ (null))).toBe(t);
    expect(arrive(t, /** @type {any} */ ({ verse: NaN, label: '' }))).toBe(t);
  });

  it('stepped back, the stops past the reader stand ahead, still numbered', () => {
    let t = walk(5, 100, 300, 400);
    t = moveTo(t, stopAt(t, 100).id);
    expect(said(t)).toEqual([[1, 'way', 5], [2, 'here', 100], [3, 'ahead', 300], [4, 'ahead', 400]]);
    expect(pathTree(t).here).toBe(1);
  });

  it('a step that followed no thread (Go to) is a jump, and an earlier path is listed by its two ends', () => {
    let t = walk(5, 100);
    t = arrive(t, at(900));
    expect(pathTree(t).rows.map((r) => r.jump)).toEqual([false, false, true]);
    t = arrive(Object.assign({}, t, { at: -1 }), at(2000, { via: { arc: 6 } }), at(1990));
    const { rows, earlier } = pathTree(t);
    expect(verses(rows.map((r) => r.stop))).toEqual([1990, 2000]);
    expect(earlier.map((p) => [p.first.verse, p.end.verse, p.count])).toEqual([[5, 900, 3]]);
  });

  const seen = (extra) => ({ open: { mode: 'verse', verse: 0 }, ...extra });
  it("the web's picture of it: the way here, the ways off it, and each verse with its number", () => {
    let t = walk(5, 100, 300);
    expect(pathPicture(EMPTY_TRAIL)).toBe(NO_PATH);
    expect([...pathPicture(t).ids]).toEqual([1, 2]);
    t = moveTo(t, stopAt(t, 100).id);
    expect([...pathPicture(t).ids], 'what lies past the reader is not the way here').toEqual([1]);
    expect([...pathPicture(t).side]).toEqual([2]);
    // a prophecy pair is its place in the pairs, below zero
    t = arrive(t, at(700, { via: { arc: 5, prophecy: true } }), at(100));
    const p = pathPicture(t);
    expect([...p.ids]).toEqual([1, -6]);
    expect([...p.side]).toEqual([2]);
    // the path's own marks after the side paths' at a stop, so they are drawn over them
    expect(p.stops.map((s) => [s.verse, s.n, s.kind])).toEqual([[300, 0, 'side'], [100, 2, 'way'], [700, 3, 'here']]);
    // the start came along no thread: numbered once it is a verse the reader stood on
    const own = arrive(EMPTY_TRAIL, at(100, { via: { arc: 1 } }), at(5, seen()));
    expect(pathPicture(own).stops.map((s) => [s.verse, s.n])).toEqual([[5, 1], [100, 2]]);
  });

  /* a kept path names a prophecy by its number in the data, their order in the studies: an update that adds or drops
     one moves those behind it (56 of 135, between two pieces of corpus 90), and the path then lit a line that went elsewhere */
  it('a kept path keeps to its own prophecies when an update has numbered them anew, and to none that is gone', () => {
    const pair = (/** @type {number} */ a, /** @type {number} */ b) => ({ a, b });
    let t = arrive(EMPTY_TRAIL, at(700, { via: { arc: 0, prophecy: true } }), at(100, { open: { mode: 'verse', verse: 100, verseEnd: 104 } }));
    t = arrive(t, at(900, { via: { arc: 1, prophecy: true } }), at(700));
    t = arrive(t, at(300, { via: { arc: 7 } }), at(900));
    const kept = JSON.parse(JSON.stringify(trailForStorage(t)));
    const lines = (/** @type {any[]} */ prophecy, late = false) => {
      const { result, rerender } = renderHook(({ graph }) => useJourney({ initial: kept, graph }), { initialProps: { graph: late ? /** @type {any} */ (null) : { prophecy } } });
      if (late) rerender({ graph: { prophecy } });
      return result.current.trail.stops.map((s) => s.via && [s.via.arc, !!s.via.prophecy]);
    };
    const as = [undefined, [0, true], [1, true], [7, false]];
    expect(lines([pair(102, 700), pair(700, 900)]), 'as they were').toEqual(as);
    expect(lines([pair(5, 6), pair(900, 700), pair(102, 700)])).toEqual([undefined, [2, true], [1, true], [7, false]]);
    expect(lines([pair(5, 6), pair(102, 700)])).toEqual([undefined, [1, true], undefined, [7, false]]);
    expect(lines([pair(5, 6), pair(102, 700), pair(700, 900)], true), 'the web\'s data come later').toEqual([undefined, [1, true], [2, true], [7, false]]);
    // the stop before was a passage when the line set out from its later verse, and one verse alone since
    kept.stops[0].open.verseEnd = 100;
    expect(lines([pair(102, 700), pair(700, 900)])).toEqual(as);
    expect(lines([pair(5, 6), pair(700, 900)]), 'another line, gone').toEqual([undefined, undefined, [1, true], [7, false]]);
  });

  it('the camera goes near only a path whose numbers would pile up on the whole web', () => {
    const p = (...vs) => /** @type {any} */ ({ stops: vs.map((verse, k) => ({ id: k, verse, n: k + 1, kind: 'way' })) });
    expect(pathFrame(NO_PATH, TOTAL)).toBeNull();
    expect(pathFrame(p(100, 29000), TOTAL), 'across the Bible: the whole web').toBeNull();
    expect(pathFrame(p(500), TOTAL), 'one verse: nothing to tell apart').toBeNull();
    const f = pathFrame(p(26000, 26400, 27000), TOTAL);
    expect(f.x0).toBeLessThan(26000);
    expect(f.x1).toBeGreaterThan(27001);
    expect(f.x1 - f.x0, 'never nearer than a book or two').toBeGreaterThan(1000);
    // John to 1 John, a sixth of the Bible: five numbers in one strip on the whole web, apart here
    expect(pathFrame(p(26137, 30580, 28000, 30425, 30214), TOTAL).x1 - 26137).toBeLessThan(TOTAL / 4);
    // at the canon's ends it stays inside the canon; a side path does not hold it out
    expect(pathFrame(p(0, 40), TOTAL).x0).toBe(0);
    const withSide = p(0, 40);
    withSide.stops.push({ id: 9, verse: 30000, n: 0, kind: 'side' });
    expect(pathFrame(withSide, TOTAL)).toEqual(pathFrame(p(0, 40), TOTAL));
  });

  it('kept and back (the resume point): every stop, its thread, its panel and Forward\'s way; a broken one is nothing', () => {
    let t = walk(5, 100, 300);
    t = moveTo(t, stopAt(t, 100).id);
    t = arrive(t, at(700, { via: { arc: 9 }, open: { mode: 'verse', verse: 700, lit: Int32Array.from([1, 2]) } }), at(100));
    const kept = JSON.parse(JSON.stringify(trailForStorage(t)));
    expect(kept.stops.find((s) => s.verse === 700).open, 'the lit list is not kept').toEqual({ mode: 'verse', verse: 700 });
    const back = /** @type {any} */ (restoreTrail(kept, TOTAL));
    expect(verses(back.stops)).toEqual(verses(t.stops));
    expect(back.at).toBe(t.at);
    expect(said(back)).toEqual(said(t));
    expect(stopAt(back, 100).last, "Forward's way from 100 is the newest").toBe(stopAt(back, 700).id);
    expect(hereOf(back).via).toEqual({ arc: 9 });
    // a new stop after a restore takes a new id
    const on = arrive(back, at(800, { via: { arc: 4 } }), at(700));
    expect(new Set(on.stops.map((s) => s.id)).size).toBe(on.stops.length);
    expect(restoreTrail(null)).toBeNull();
    expect(restoreTrail({ v: 2, stops: kept.stops })).toBeNull();
    expect(restoreTrail({ v: 1, at: 0, stops: [{ id: 0, verse: 5, label: 'a', parent: 3 }] }), 'a parent it never held').toBeNull();
    expect(restoreTrail(kept, 200), 'a verse past the canon').toBeNull();
    expect(trailForStorage(EMPTY_TRAIL)).toBeNull();
  });

  it('a door in sets out a new path beside the kept ones (fresh): the reader stands on none of them', () => {
    const kept = trailForStorage(walk(5, 100, 300));
    const { result } = renderHook(() => useJourney({ initial: kept, fresh: true }));
    expect(result.current.here).toBeNull();
    expect(result.current.trail.stops).toHaveLength(3);
    act(() => { result.current.push(at(2000, { via: { arc: 6 } }), at(1990)); });
    expect(verses(result.current.stack)).toEqual([1990, 2000]);
    expect(result.current.tree.earlier.map((p) => [p.first.verse, p.end.verse])).toEqual([[5, 300]]);
  });

  it('going to the far end is a stop: its verse opens, both ends in view; Back opens the verse it came from', async () => {
    const { get } = mount({ loop: true });
    get().journey.connect({ openPanel: get().sel.openPanel, closePanel: get().sel.closePanel }); // as useGoTo does
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    expect(get().sel.detail.far).toBe('from');
    act(() => { get().sel.followThread(get().sel.detail); });
    tick();
    const inView = (v) => { const x = verseToX(get().cam.camRef.current, 800, v + 0.5); return x > 0 && x < 800; };
    expect(inView(100) && inView(20100), 'on its way, not jumped').toBe(false);
    settle();
    expect(inView(100) && inView(20100), 'where it came from and where it is').toBe(true);
    expect(verses(get().journey.stack), 'the near foot, then the far').toEqual([20100, 100]);
    expect(get().sel.detail, 'the arrival is the verse, in verse mode').toMatchObject({ kind: 'verse', verse: 100 });
    expect(get().journey.here.via).toEqual({ arc: 0 });
    const still = { ...get().cam.camRef.current };
    let to = null;
    act(() => { to = get().journey.back(); });
    expect(to).toMatchObject({ verse: 20100 });
    expect(verses(get().journey.stack)).toEqual([20100]);
    expect(verses(get().journey.tree.rows.map((r) => r.stop)), 'the way ahead stays on the path').toEqual([20100, 100]);
    await act(async () => { settle(); await Promise.resolve(); await Promise.resolve(); });
    expect(get().cam.camRef.current, 'both were in view already: nothing moves').toMatchObject(still);
    expect(get().sel.detail, 'the verse it set out from is open again').toMatchObject({ kind: 'verse', verse: 20100 });
    expect(get().journey.back(), 'home: nothing further back').toBeNull();
    // Forward walks on the way it went
    let on = null;
    act(() => { on = get().journey.forward(); });
    expect(on).toMatchObject({ verse: 100 });
    await act(async () => { settle(); await Promise.resolve(); await Promise.resolve(); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 100 });
  });

  it('Follow back along the same line is a step back, not a longer trail', () => {
    const { get } = mount();
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    get().cam.camRef.current = { x: 15551, ppv: 8, total: TOTAL, y: 0 };
    act(() => { get().sel.followThread(get().sel.detail); });
    expect(verses(get().journey.stack)).toEqual([20100, 100]);
    // the same line again, from the end the reader now stands on, followed back
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    act(() => { get().sel.followThread(Object.assign({}, get().sel.detail, { far: 'to' })); });
    expect(verses(get().journey.stack)).toEqual([20100]);
    expect(get().journey.trail.stops).toHaveLength(2);
  });

  it('back along a line into the passage he left: the passage is on show again, not the one verse', () => {
    const { get, setAnnounce } = mount();
    act(() => { get().sel.openPanel({ mode: 'verse', verse: 199, verseEnd: 201 }); });
    act(() => { get().sel.followRow({ index: 1, hereVerse: 200, otherVerse: 300 }); });
    expect(verses(get().journey.stack)).toEqual([199, 300]);
    act(() => { get().sel.followRow({ index: 1, hereVerse: 300, otherVerse: 200 }); });
    expect(get().sel.detail).toMatchObject({ kind: 'verse', verse: 199, verseEnd: 201 });
    expect(verses(get().journey.stack)).toEqual([199]);
    expect(get().journey.trail.stops).toHaveLength(2);
    expect(setAnnounce.mock.calls.at(-1)[0], 'and is said').toContain(get().journey.here.label);
  });

  it('three hops: Back walks them one by one, each a fly; a stop with open null closes the panel', async () => {
    const { get } = mount();
    const closed = vi.fn();
    get().journey.connect({ openPanel: get().sel.openPanel, closePanel: closed });
    act(() => {
      get().journey.push({ verse: 9000, label: 'a', open: null }, { verse: 15551, label: 'home', open: null });
      get().journey.push({ verse: 300, label: 'b' });
    });
    expect(verses(get().journey.stack)).toEqual([15551, 9000, 300]);
    act(() => { get().journey.back(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const inView = (v) => { const x = verseToX(get().cam.camRef.current, 800, v + 0.5); return x > 0 && x < 800; };
    expect(inView(9000)).toBe(true);
    expect(closed).toHaveBeenCalledTimes(1);
    act(() => { get().journey.back(); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(inView(15551)).toBe(true);
    expect(verses(get().journey.stack)).toEqual([15551]);
  });

  it('a Back whose fly is cut short puts the reader back; one the trail moved on from does not', async () => {
    let land = null;
    const flyTo = vi.fn(() => new Promise((r) => { land = r; }));
    const { result } = renderHook(() => useJourney({ flyTo }));
    act(() => { result.current.push({ verse: 300, label: 'b' }, { verse: 5, label: 'home' }); });
    act(() => { result.current.push({ verse: 900, label: 'c' }); });
    act(() => { result.current.back(); });
    expect(verses(result.current.stack)).toEqual([5, 300]);
    await act(async () => { land(false); await Promise.resolve(); await Promise.resolve(); });
    expect(verses(result.current.stack), 'a finger took the camera: Back still goes to 300').toEqual([5, 300, 900]);
    act(() => { result.current.back(); });
    const first = land;
    act(() => { result.current.back(); });
    await act(async () => { first(false); await Promise.resolve(); await Promise.resolve(); });
    expect(verses(result.current.stack), 'a second Back went on: the first fly gives nothing back').toEqual([5]);
  });

  it("a stop chosen on the path is one flight to it, and the stop's own panel is what opens", async () => {
    const trail = (j) => {
      j.push({ verse: 200, label: 'b', open: { mode: 'verse', verse: 200 } }, { verse: 100, label: 'a', open: { mode: 'verse', verse: 100 } });
      j.push({ verse: 300, label: 'c', open: { mode: 'verse', verse: 300 } });
      j.push({ verse: 400, label: 'd', open: { mode: 'verse', verse: 400 } });
    };
    const flying = vi.fn(() => Promise.resolve(true));
    const one = renderHook(() => useJourney({ flyTo: flying }));
    const open = vi.fn(() => true);
    one.result.current.connect({ openPanel: open });
    act(() => { trail(one.result.current); });
    expect(verses(one.result.current.stack)).toEqual([100, 200, 300, 400]);
    const two = one.result.current.trail.stops.find((s) => s.verse === 200);
    act(() => { one.result.current.go(two.id); });
    expect(flying, 'one flight, straight there').toHaveBeenCalledTimes(1);
    expect(flying).toHaveBeenLastCalledWith({ x: 200.5 });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(verses(one.result.current.stack)).toEqual([100, 200]);
    expect(verses(one.result.current.tree.rows.map((r) => r.stop)), 'the way on stays ahead on the path').toEqual([100, 200, 300, 400]);
    expect(open).toHaveBeenLastCalledWith({ mode: 'verse', verse: 200 }, { frame: false });
  });

  it('away from the stop (a line tapped on the way, the panel closed), Back goes back to it first', async () => {
    const flying = vi.fn(() => Promise.resolve(true));
    const { result } = renderHook(() => useJourney({ flyTo: flying }));
    const open = vi.fn(() => true);
    let showing = true;
    result.current.connect({ openPanel: open, isAt: () => showing });
    act(() => { result.current.push({ verse: 300, label: 'b', open: { mode: 'verse', verse: 300 }, via: { arc: 4 } }, { verse: 5, label: 'a', open: { mode: 'verse', verse: 5 } }); });
    showing = false;
    let to = null;
    act(() => { to = result.current.back(); });
    expect(to, 'the stop the reader is at').toMatchObject({ verse: 300 });
    expect(verses(result.current.stack), 'the trail does not move').toEqual([5, 300]);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(open, 'its panel opens again').toHaveBeenLastCalledWith({ mode: 'verse', verse: 300 }, { frame: false });
    showing = true;
    act(() => { to = result.current.back(); });
    expect(to).toMatchObject({ verse: 5 });
  });

  /** A trail of three verses, a camera that lands when the test says, and a panel that shows `card`. */
  const threeOnTheWay = () => {
    const lands = [], seen = { card: 900 };
    const { result } = renderHook(() => useJourney({ flyTo: () => new Promise((r) => { lands.push(r); }) }));
    const open = vi.fn((spec) => { seen.card = spec.verse; return true; });
    result.current.connect({ openPanel: open, isAt: (stop) => stop.verse === seen.card, shown: () => seen.card });
    const stop = (verse) => ({ verse, label: 'v' + verse, open: { mode: 'verse', verse } });
    act(() => { result.current.push(stop(300), stop(5)); });
    act(() => { result.current.push(stop(900)); });
    const land = async (i, there) => { await act(async () => { lands[i](there); await Promise.resolve(); await Promise.resolve(); }); };
    return { result, open, seen, land };
  };

  /* Zoomed in, the way back is a flight of half a second or more, and the card of the verse left stays up on the way:
     the second Back took that for "moved on from the stop" and only went to the first one's verse again. */
  it('Back pressed twice goes back two verses, the first way back not yet over', async () => {
    const { result, open, seen, land } = threeOnTheWay();
    let to = null;
    act(() => { to = result.current.back(); });
    expect(to).toMatchObject({ verse: 300 });
    act(() => { to = result.current.back(); });
    expect(to).toMatchObject({ verse: 5 });
    await land(0, false);
    await land(1, true);
    expect(open.mock.calls.map((c) => c[0].verse), 'one card opens, where the reader is').toEqual([5]);
    expect(verses(result.current.stack)).toEqual([5]);
    // and there: a card opened since is moved on from again
    seen.card = 77;
    act(() => { to = result.current.back(); });
    expect(to).toMatchObject({ verse: 5 });
  });

  it('a card the reader closed on the way back stays closed: Back again opens the verse they are at', async () => {
    const { result, open, seen, land } = threeOnTheWay();
    act(() => { result.current.back(); });
    seen.card = null;
    await land(0, true);
    expect(open).not.toHaveBeenCalled();
    expect(verses(result.current.stack)).toEqual([5, 300]);
    let to = null;
    act(() => { to = result.current.back(); });
    expect(to).toMatchObject({ verse: 300 });
    await land(1, true);
    expect(seen.card).toBe(300);
  });
});

/* Corbin, 2026-10-22: "tapping a line then having it fully zoom all the way out sucks, takes me away
   from the verse I was zoomed into. Would be ok if I had a button that only showed in that moment
   that allowed me to return to my zoomed in vision." */
describe('a line wider than what the reader zoomed to never takes them out of it', () => {
  it('the zoom is theirs, and the verse they were on stays in view (12-23: it once zoomed out and offered a way back)', () => {
    const { get } = mount();
    get().cam.camRef.current = { x: 20100, ppv: 8, total: TOTAL, y: 0 };
    act(() => { get().sel.openPanel({ mode: 'connection', arc: 0 }); });
    expect(get().cam.camRef.current).toMatchObject({ x: 20100, ppv: 8 });
    // and closed again, they are where they were
    act(() => { get().sel.closeCards(); });
    expect(get().cam.camRef.current).toMatchObject({ x: 20100, ppv: 8 });
  });
});
