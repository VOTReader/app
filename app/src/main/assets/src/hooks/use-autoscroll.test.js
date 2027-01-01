/* Auto-scroll transport — controller contract.
 *
 * The controller is pure and driven by injected I/O, so every case here runs
 * on a MANUAL clock and a fake scroll element: no rAF, no DOM, no timers. That
 * is deliberate — rAF does not fire in a hidden preview tab, and a transport
 * whose tests depend on real frames cannot pin its own dt/ramp arithmetic.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { createAutoScroll, computeEndTarget, measureLineHeight, touchLiftEnds, useAutoScroll } from './use-autoscroll.js';
import { modalRegistry } from './use-modal-registry.js';
import { AudioPlayer } from '../utils/audio-player.js';
import { startListenFrom } from '../utils/listen-from.js';

// The hook hands the page turn to the page-turn engine; the nav itself is
// another module's contract, so the hook tests drive it through a passthrough.
const turner = vi.hoisted(() => ({ go: /** @type {null | (() => void)} */ (null) }));
vi.mock('../utils/page-turn.js', () => ({ turnPage: () => { if (!turner.go) return false; turner.go(); return true; } }));

// ── Harness ────────────────────────────────────────────────────────────
/** A block of the page's text: what a getComputedStyle stub reads its line height off. */
const block = (lh, textContent = 'words', top = 100) => ({ textContent, __lh: lh, getBoundingClientRect: () => ({ top, height: lh }) });
function makeEl({ scrollHeight = 5000, clientHeight = 800, endTop = null, lineHeight = 24, blocks = [block(lineHeight)] } = {}) {
  const el = {
    scrollTop: 0,
    scrollHeight,
    clientHeight,
    getBoundingClientRect: () => ({ top: 0 }),
    /** The two probes the controller uses: the end-of-text sentinel and
     *  the body text it measures the line height from. */
    querySelector: (sel) => (sel === '.reading-end' && endTop != null
      ? { getBoundingClientRect: () => ({ top: endTop - el.scrollTop }), __lh: 0 } : null),
    querySelectorAll: () => blocks,
  };
  return el;
}

function makeIo(overrides = {}) {
  const state = {
    t: 0,
    frames: [],
    timers: [],
    el: makeEl(),
    restoring: false,
    modal: false,
    beside: false,   // what is open stands beside the page (the card on a wide window)
    selection: false,
    voice: /** @type {any} */ (null),
    lifted: 0,
    advanced: 0,
    canAdv: true,
    keepScreenOn: [],
    runningClass: [],
    snaps: [],
    traces: [],
    lpm: 40, // 40 lpm × 24px line / 60 = 16 px/s — round numbers for arithmetic
    //         (40 is clampLpm's ceiling, so this is also the fastest real speed)
    autoNext: false,
    endDwell: 1000,
  };
  const io = {
    getScrollEl: () => state.el,
    requestFrame: (cb) => { state.frames.push(cb); return state.frames.length; },
    cancelFrame: (tok) => { if (tok) state.frames[tok - 1] = null; },
    schedule: (fn, ms) => { state.timers.push({ fn, at: state.t + ms }); return state.timers.length; },
    cancelScheduled: (tok) => { if (tok) state.timers[tok - 1] = null; },
    now: () => state.t,
    getSpeedLpm: () => state.lpm,
    autoNext: () => state.autoNext,
    endDwellMs: () => state.endDwell,
    canAdvance: () => state.canAdv,
    advance: () => { state.advanced += 1; },
    isRestoring: () => state.restoring,
    isModalOpen: () => state.modal,
    isCovered: () => state.modal && !state.beside,
    hasSelection: () => state.selection,
    voice: () => state.voice,
    lifted: () => state.lifted,
    reducedMotion: () => false,
    setKeepScreenOn: (v) => state.keepScreenOn.push(v),
    setRunningClass: (v) => state.runningClass.push(v),
    onState: (s) => state.snaps.push(s),
    trace: (m) => state.traces.push(m),
    ...overrides,
  };
  return { io, state };
}

// getComputedStyle is what measureLineHeight actually calls; stub it so the
// harness controls the line height without a jsdom layout.
beforeEach(() => {
  globalThis.getComputedStyle = /** @type {any} */ ((node) => ({
    lineHeight: node && node.__lh ? node.__lh + 'px' : '24px',
    fontSize: '16px',
  }));
});

/** Run N frames of dtMs each. */
function runFrames(state, n, dtMs = 16) {
  for (let i = 0; i < n; i += 1) {
    const pending = state.frames.filter(Boolean);
    if (!pending.length) return;
    const cb = pending[pending.length - 1];
    state.frames = [];
    state.t += dtMs;
    cb(state.t);
  }
}
/** Fire any timer whose deadline has passed. */
function runTimers(state, advanceMs = 0) {
  state.t += advanceMs;
  const due = state.timers.filter((x) => x && x.at <= state.t);
  state.timers = state.timers.map((x) => (x && x.at <= state.t ? null : x));
  due.forEach((x) => x.fn());
}

// ── Pure helpers ───────────────────────────────────────────────────────
describe('speed unit', () => {
  it('is SCALE-INVARIANT: the same lines/min is a different px/s at each text size', () => {
    // The whole reason speed is stored in lines rather than pixels. Doubling
    // the line height must double the pixel velocity for the same setting, so
    // the reader's pace in LINES is unchanged by the text-size slider.
    expect(measureLineHeight(makeEl({ lineHeight: 20 }))).toBe(20);
    expect(measureLineHeight(makeEl({ lineHeight: 40 }))).toBe(40);
  });

  it('the text sets the pace, not the small lines that stand over it', () => {
    // A Letter from Timothy opens with its header, an answer with the question it answers.
    const page = [block(21, 'From The Lord, Our God and Savior'), block(32.4, 'Thus says The Lord. '.repeat(9)), block(30.4, 'a short poem'), block(21, 'more of it')];
    expect(measureLineHeight({ querySelectorAll: () => page })).toBe(32.4);
    const long = [block(21, 'a title'), block(21, 'a line under it'), ...page, ...page, ...page, ...page, ...page, block(50, 'the last word '.repeat(99))];
    expect(measureLineHeight({ querySelectorAll: () => long }), 'the first twenty tell').toBe(32.4);
  });
});

describe('end target', () => {
  it('stops at the .reading-end sentinel, NOT at scrollHeight', () => {
    // The sentinel sits before the footnote list / ornament / chain-nav cards.
    // Targeting scrollHeight would grind the reader through all of it.
    const el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 3000 });
    // Rest with the sentinel 2/3 down the viewport: 3000 - (800 * 2/3).
    expect(computeEndTarget(/** @type {any} */ (el))).toBe(2467);
    expect(computeEndTarget(/** @type {any} */ (el))).not.toBe(4200); // scrollHeight - clientHeight
  });

  it('rests the last line in the READING ZONE, not against the bottom edge', () => {
    // People read around the middle of the screen. Stopping with the end of
    // the text at the viewport bottom (the old contentTop - clientHeight)
    // leaves the final lines in the reader's periphery, never travelling
    // through the place they actually read.
    const clientHeight = 900;
    const endTop = 4000;
    const el = makeEl({ scrollHeight: 20000, clientHeight, endTop });
    const target = computeEndTarget(/** @type {any} */ (el));
    const restY = endTop - target;              // where the last line lands
    expect(restY).toBeCloseTo(clientHeight * (2 / 3), 0);
    expect(restY).toBeLessThan(clientHeight);   // strictly above the bottom edge
    expect(restY).toBeGreaterThan(clientHeight / 2); // still in the lower half
    // It asks for a third of a viewport MORE travel than the old behaviour.
    expect(target).toBeGreaterThan(endTop - clientHeight);
  });

  it('bottoms out instead when the page cannot scroll that far', () => {
    // "…or the scroll function is bottomed out": the extra third of a
    // viewport is best-effort, never a demand the page cannot meet.
    const el = makeEl({ scrollHeight: 1000, clientHeight: 800, endTop: 950 });
    const max = 1000 - 800;
    expect(computeEndTarget(/** @type {any} */ (el))).toBe(max);
  });
});

// ── Transport ──────────────────────────────────────────────────────────
describe('transport', () => {
  it('accumulates FRACTIONALLY — sub-pixel steps are not lost to rounding', () => {
    // At slow reading speeds a frame advances well under 1px. An integer
    // transport silently never moves; this is the case that proves it does.
    const { io, state } = makeIo();
    state.lpm = 5; // 5 × 24 / 60 = 2 px/s → 0.032px per 16ms frame
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 60); // ~1s
    expect(state.el.scrollTop).toBeGreaterThan(0);
    expect(state.el.scrollTop).toBeLessThan(3);
    ctrl.destroy();
  });

  it('CLAMPS dt — a multi-second stall loses motion instead of banking it', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30, 16); // ramp in
    const before = state.el.scrollTop;
    runFrames(state, 1, 4000); // a 4-second GC pause / backgrounded tab
    const jumped = state.el.scrollTop - before;
    // 16px/s × the 50ms clamp = 0.8px, NOT 16px/s × 4s = 64px.
    expect(jumped).toBeLessThan(2);
    ctrl.destroy();
  });

  it('the phone turned upright past the middle of a page: it reads on at its line, and turns no page', () => {
    // The scroll memory puts the page at its line in the resize itself; the end of the text was the old layout's
    // for up to 250 ms, and the run took the page for finished.
    const { io, state } = makeIo();
    state.autoNext = true;
    const side = makeEl({ scrollHeight: 4000, clientHeight: 390, endTop: 2524 });      // its text ends at 2264
    side.scrollTop = 1600;
    const upright = makeEl({ scrollHeight: 6700, clientHeight: 844, endTop: 3901 });   // and here at 3338
    const page = { ...side, now: side };
    for (const k of ['scrollHeight', 'clientHeight']) Object.defineProperty(page, k, { get: () => page.now[k] });
    for (const k of ['querySelector', 'getBoundingClientRect']) page[k] = (sel) => page.now[k](sel);
    Object.defineProperty(page, 'scrollTop', { get: () => page.now.scrollTop, set: (y) => { page.now.scrollTop = y; } });
    state.el = /** @type {any} */ (page);
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 40);
    page.now = upright;
    upright.scrollTop = 2400;
    runFrames(state, 60);
    expect(ctrl.getState().state).toBe('running');
    expect(state.el.scrollTop).toBeGreaterThan(2400);
    ctrl.destroy();
  });

  it('YIELDS THE LEASE while use-scroll-memory is restoring', () => {
    // startRestore writes scrollTop every frame for up to 90 frames. Two
    // writers = the documented fight-the-finger failure class.
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 20);
    const at = state.el.scrollTop;
    state.restoring = true;
    state.el.scrollTop = 999; // the restore owns the property now
    runFrames(state, 10);
    expect(state.el.scrollTop).toBe(999); // we wrote NOTHING
    state.restoring = false;
    runFrames(state, 5);
    expect(state.el.scrollTop).toBeGreaterThan(999); // resumed from where it landed
    expect(at).toBeGreaterThan(0);
    ctrl.destroy();
  });
});

// ── Pause model ────────────────────────────────────────────────────────
describe('pause model', () => {
  it('yields INSTANTLY on pointer down — no ramp, no residual motion', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.pointerDown();
    const at = state.el.scrollTop;
    runFrames(state, 10);
    expect(ctrl.getState().state).toBe('paused');
    expect(state.el.scrollTop).toBe(at);
    ctrl.destroy();
  });

  it('auto-resumes after stillness following a touch pause', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.pointerDown();
    ctrl.pointerUp();
    expect(ctrl.getState().state).toBe('paused');
    runTimers(state, 1300);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });

  it('waits while a selection is live, and goes on once it is let go', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.pointerDown();
    state.selection = true; // long-press produced a selection
    ctrl.pointerUp();
    runTimers(state, 1300);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    state.selection = false;
    ctrl.look();
    runTimers(state, 1199);
    expect(ctrl.getState().state).toBe('paused');
    runTimers(state, 1);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });

  it('a modal opening stops motion even with no pointer involved, and is waited for', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 10);
    state.modal = true;
    runFrames(state, 2);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('paused');
    state.modal = false;
    ctrl.look();
    runTimers(state, 1200);
    expect(ctrl.getState().state).toBe('running');
    ctrl.stop();                                      // the pause button, and something comes up while the page glides to rest
    runFrames(state, 1);
    state.modal = true;
    runFrames(state, 1);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    ctrl.destroy();
  });

  it('a navigation the reader drove is a HARD stop — never auto-resumes', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 20);
    ctrl.externalNav();
    expect(ctrl.getState().state).toBe('paused');
    runTimers(state, 5000);
    runFrames(state, 20);
    expect(ctrl.getState().state).toBe('paused');
    ctrl.destroy();
  });

  it('hiding the tab pauses and STAYS paused', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 20);
    ctrl.hidden();
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('paused');
    expect(ctrl.getState().pauseReason).toBe('hidden');
    ctrl.destroy();
  });
});

// ── End of page + advance ──────────────────────────────────────────────
describe('end of page', () => {
  it('stops at the sentinel and does not advance when auto-next is off', () => {
    const { io, state } = makeIo();
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    state.lpm = 40;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50); // the rest point is now 1/3 viewport further
    expect(ctrl.getState().state).toBe('ended');
    expect(state.el.scrollTop).toBe(367); // 900 - (800 * 2/3)
    expect(state.advanced).toBe(0);
    ctrl.destroy();
  });

  it('advances after the dwell when auto-next is on', () => {
    const { io, state } = makeIo();
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    state.lpm = 40;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50); // the rest point is now 1/3 viewport further
    expect(ctrl.getState().state).toBe('enddwell');
    runTimers(state, 6000);
    expect(state.advanced).toBe(1);
    ctrl.destroy();
  });

  it('stops at a dead end: there is no next page to turn to', () => {
    // A book or volume edge is NOT a dead end: the wrapper's canAdvance says yes
    // to a boundary card the way a swipe commits one (AutoScrollControl.test.jsx).
    const { io, state } = makeIo();
    state.autoNext = true;
    state.canAdv = false; // nothing after this page: the end of the reading order
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    state.lpm = 40;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50); // the rest point is now 1/3 viewport further
    expect(ctrl.getState().state).toBe('ended');
    expect(ctrl.getState().pauseReason).toBe('boundary');
    expect(state.advanced).toBe(0);
    ctrl.destroy();
  });

  it('an UNSCROLLABLE page cannot chain-advance at timer speed', () => {
    // A run of pages with next to nothing on them reaches "the end" instantly. Without the
    // least time a page stands this walks the collection in milliseconds.
    const { io, state } = makeIo();
    state.autoNext = true;
    state.endDwell = 0;
    state.el = makeEl({ scrollHeight: 400, clientHeight: 800, endTop: 200 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 78, 50);
    expect(ctrl.getState().state).toBe('running');
    runFrames(state, 10, 50);                 // 4 s are over
    expect(ctrl.getState().state).toBe('enddwell');
    runTimers(state);
    expect(state.advanced).toBe(1);
    ctrl.destroy();
  });

  describe('a page that fits the screen', () => {
    // On a tablet held upright a poem of fifty words was turned after four seconds.
    const poem = (words) => makeEl({ scrollHeight: 800, clientHeight: 800, endTop: 500, blocks: [block(24, 'word '.repeat(words))] });
    function begun(words, more = {}) {
      const { io, state } = makeIo();
      Object.assign(state, { lpm: 16, autoNext: true, endDwell: 0, el: poem(words) }, more);
      const ctrl = createAutoScroll(io);
      ctrl.start();
      return { state, ctrl, is: () => ctrl.getState().state };
    }

    it('stands until its words can be read, and says for how long', () => {
      const { state, ctrl, is } = begun(56);                          // 4 full lines at 16 a minute: 15 s
      expect(ctrl.getProgress().remainingMs).toBeCloseTo(15000, -2);
      runFrames(state, 290, 50);
      expect(is()).toBe('running');
      expect(state.el.scrollTop).toBe(0);
      expect(state.keepScreenOn).toEqual([true]);                     // the phone does not go dark over the poem
      runFrames(state, 20, 50);
      expect(is()).toBe('enddwell');
      ctrl.destroy();
    });
  });

  it('waits out a post-advance scroll restore before resuming motion', () => {
    const { io, state } = makeIo();
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    state.lpm = 40;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50); // the rest point is now 1/3 viewport further
    state.restoring = true;
    runTimers(state, 6000);
    expect(state.advanced).toBe(1);
    expect(ctrl.getState().state).toBe('advancing');
    runFrames(state, 3);
    expect(ctrl.getState().state).toBe('advancing'); // still restoring
    // The advance swapped in a new page; the app's scroll memory restored it
    // to the reader's saved offset rather than to the top.
    state.el = makeEl({ scrollHeight: 9000, clientHeight: 800, endTop: 6000 });
    state.el.scrollTop = 250;
    state.restoring = false;
    runFrames(state, 3);
    expect(ctrl.getState().state).toBe('running');
    // Resumed FROM the restored offset — no skipRestore plumbing needed.
    expect(state.el.scrollTop).toBeGreaterThanOrEqual(250);
    ctrl.destroy();
  });
});

// ── Side effects ───────────────────────────────────────────────────────
describe('side effects', () => {
  it('holds the wake lock only while actually moving, and releases on destroy', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    expect(state.keepScreenOn[state.keepScreenOn.length - 1]).toBe(true);
    ctrl.pointerDown();
    expect(state.keepScreenOn[state.keepScreenOn.length - 1]).toBe(false);
    ctrl.start();
    expect(state.keepScreenOn[state.keepScreenOn.length - 1]).toBe(true);
    ctrl.destroy();
    expect(state.keepScreenOn[state.keepScreenOn.length - 1]).toBe(false);
  });
});

describe('runaway guard', () => {
  /** Short pages, one after another, for `minutes`. */
  function reads(state, minutes) {
    const until = state.t + minutes * 60000;
    while (state.t < until) { runFrames(state, 90, 50); runTimers(state, 5000); }
  }
  function begun() {
    const { io, state } = makeIo();
    Object.assign(state, { autoNext: true, endDwell: 0, el: makeEl({ scrollHeight: 400, clientHeight: 800, endTop: 200 }) });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    return { state, ctrl };
  }

  it('turns no more pages after half an hour without a touch, however many it was before', () => {
    const { state, ctrl } = begun();
    reads(state, 29);
    expect(state.advanced).toBeGreaterThan(50);
    expect(ctrl.getState().state).not.toBe('paused');
    reads(state, 2);
    expect(ctrl.getState().state).toBe('paused');       // not 'ended': the pill would say "End of text", and there is more
    const pages = state.advanced;
    reads(state, 5);
    expect(state.advanced).toBe(pages);
    ctrl.start();                                       // awake again
    reads(state, 1);
    expect(state.advanced).toBeGreaterThan(pages);
    ctrl.destroy();
  });

  it('a touch, also one beside the page, gives it another half hour', () => {
    const { state, ctrl } = begun();
    reads(state, 20);
    ctrl.awake();
    reads(state, 20);
    expect(ctrl.getState().state).not.toBe('paused');
    reads(state, 11);
    expect(ctrl.getState().state).toBe('paused');
    ctrl.destroy();
  });

  it('reads the page he is on to its end first', () => {
    const { state, ctrl } = begun();
    state.el = makeEl({ scrollHeight: 60000, clientHeight: 800 });
    runFrames(state, 40 * 60 * 20, 50);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });
});

describe('reduced motion', () => {
  it('drops the ramp but keeps the scroll', () => {
    const { io, state } = makeIo({ reducedMotion: () => true });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2, 100);
    // Full velocity on the first real frame — no ramp-in eating the start.
    // 16px/s × the 50ms dt clamp = 0.8px; a ramped start would be ~0.
    expect(state.el.scrollTop).toBeCloseTo(0.8, 2);
    ctrl.destroy();
  });
});

// W45 (sweep 2026-10-13): auto-scroll pulled the reader back up from the footnotes
// (a start or resume below the end-of-text point clamped to it, then ended or turned
// the page), turned the page behind a sheet or menu opened during the end dwell, and
// resumed when one of two fingers lifted.
describe('W45: footnotes, an open menu, a second finger', () => {
  it('a start below the end of the text runs on to the real bottom, never back up', () => {
    const { io, state } = makeIo();
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 }); // text end rests at 367; bottom 4200
    state.el.scrollTop = 2000;                                                // reading the footnotes
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 20, 50);
    expect(state.el.scrollTop).toBeGreaterThanOrEqual(2000);
    runFrames(state, 6000, 50);
    expect(state.el.scrollTop).toBe(4200);
    expect(ctrl.getState().state).toBe('ended');
    ctrl.destroy();
  });

  describe('play pressed where the text ends', () => {
    /** Read to the end of the text, 367; the page's bottom is 4200. */
    function readOut({ autoNext = false, notes = true, endTop = 900, canAdv = true } = {}) {
      const { io, state } = makeIo();
      Object.assign(state, { autoNext, canAdv, el: makeEl({ scrollHeight: 5000, clientHeight: 800, endTop }) });
      const find = state.el.querySelector;
      state.el.querySelector = /** @type {any} */ ((sel) => (sel === '.footnote-list' && notes ? {} : find(sel)));
      const ctrl = createAutoScroll(io);
      ctrl.start();
      runFrames(state, 800, 50);
      return { state, ctrl, is: () => ctrl.getState().state, y: () => state.el.scrollTop };
    }

    it('goes on through the footnotes, to the bottom', () => {
      const { state, ctrl, is, y } = readOut();
      expect([is(), y()]).toEqual(['ended', 367]);
      ctrl.start();
      runFrames(state, 100, 50);
      expect(is()).toBe('running');
      expect(y()).toBeGreaterThan(400);
      runFrames(state, 6000, 50);
      expect([is(), y()]).toEqual(['ended', 4200]);
      ctrl.destroy();
    });

    it('a text that fits the screen: the first press leaves it standing, the second goes down', () => {
      const { state, ctrl, is, y } = readOut({ endTop: 400 });
      expect([is(), y()]).toEqual(['ended', 0]);
      ctrl.start();
      runFrames(state, 100, 50);
      expect(is()).toBe('running');
      expect(y()).toBeGreaterThan(40);
      ctrl.destroy();
    });
  });

  it.each([['an open sheet or menu', 'modal'], ['a live selection', 'selection']])('the end dwell does not turn the page behind %s', (_label, key) => {
    const { io, state } = makeIo();
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50);
    expect(ctrl.getState().state).toBe('enddwell');
    state[key] = true;                                                        // opened during the countdown
    runTimers(state, 6000);
    expect(state.advanced).toBe(0);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    state[key] = false;                                                       // gone: it dwells again, then turns
    ctrl.look();
    runTimers(state, 1200);
    runFrames(state, 5, 50);
    expect(ctrl.getState().state).toBe('enddwell');
    runTimers(state, 6000);
    expect(state.advanced).toBe(1);
    ctrl.destroy();
  });

  it('a finger lifting while another is still down is not the end of the touch', () => {
    expect(touchLiftEnds({ touches: [{}] })).toBe(false);
    expect(touchLiftEnds({ touches: [] })).toBe(true);
    expect(touchLiftEnds({})).toBe(true);                                     // mouseup
  });
});

// ── What a touch on the page opened (a note, a verse's sheet, the words chosen): the run is owed, and goes on after it ──
describe('the run a touch left owed', () => {
  /** A run under way, paused by a tap that opened something. */
  function opened() {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 60);
    ctrl.pointerDown(); ctrl.pointerUp();
    state.modal = true; ctrl.look();
    return { state, ctrl, at: state.el.scrollTop };
  }
  const close = (s) => { s.state.modal = false; s.ctrl.look(); };

  it('goes on 1.2 s after a note is closed, from where the page stood, at the speed it had', () => {
    const s = opened();
    runTimers(s.state, 3000);
    runFrames(s.state, 5);
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    expect(s.state.el.scrollTop).toBe(s.at);
    close(s);
    runTimers(s.state, 1199);
    expect(s.ctrl.getState().state).toBe('paused');
    runTimers(s.state, 1);
    expect(s.ctrl.getState().state).toBe('running');
    runFrames(s.state, 1);
    expect(s.state.el.scrollTop - s.at).toBeLessThan(1);      // no jump
    runFrames(s.state, 40);                                   // ramped in
    const from = s.state.el.scrollTop;
    runFrames(s.state, 125);
    expect(s.state.el.scrollTop - from).toBeCloseTo(32, 0);   // 2 s at 16 px/s
    s.ctrl.destroy();
  });

  it('a second note opened before the page goes on holds it again', () => {
    const s = opened();
    close(s);
    runTimers(s.state, 1000);
    s.ctrl.pointerDown(); s.ctrl.pointerUp();
    s.state.modal = true; s.ctrl.look();
    runTimers(s.state, 5000);
    expect(s.ctrl.getState().state).toBe('paused');
    close(s);
    runTimers(s.state, 1200);
    expect(s.ctrl.getState().state).toBe('running');
    s.ctrl.destroy();
  });

  it('never goes on under a finger: what closes while it is down waits for the lift', () => {
    const s = opened();
    s.ctrl.pointerDown();                                     // the tap beside the note
    close(s);
    runTimers(s.state, 5000);
    expect(s.ctrl.getState().state).toBe('paused');
    s.ctrl.pointerUp();
    runTimers(s.state, 1200);
    expect(s.ctrl.getState().state).toBe('running');
    s.ctrl.destroy();
  });

  it.each([
    ['the pause button', (c) => { c.stop(); }],
    ['another page', (c) => { c.externalNav(); }],
    ['leaving the app', (c) => { c.hidden(); }],
  ])('%s ends it: nothing that closes later starts it', (_label, end) => {
    const s = opened();
    end(s.ctrl);
    close(s);
    s.ctrl.pointerDown(); s.ctrl.pointerUp();
    runTimers(s.state, 5000);
    expect(s.ctrl.getState().state).toBe('paused');
    s.ctrl.destroy();
  });

  it('a voice he starts meanwhile takes its place; one that was reading already does not', () => {
    const s = opened();
    s.state.voice = { key: 'john 3' };                        // "Listen from here"
    close(s);
    runTimers(s.state, 1200);
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'voice' });
    s.ctrl.start();                                           // his own word for both
    expect(s.ctrl.getState().state).toBe('running');
    s.ctrl.pointerDown(); s.ctrl.pointerUp();
    runTimers(s.state, 1200);
    expect(s.ctrl.getState().state).toBe('running');
    s.ctrl.pointerDown(); s.ctrl.pointerUp();
    s.state.voice = { key: 'a song' };                        // another in its place: chosen meanwhile
    runTimers(s.state, 1200);
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'voice' });
    s.ctrl.destroy();
  });

  describe('at the end of the text', () => {
    /** At the end of the text, counting down, with a footnote list under it. */
    function atEnd() {
      const { io, state } = makeIo();
      state.autoNext = true;
      state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
      const ctrl = createAutoScroll(io);
      ctrl.start();
      runFrames(state, 900, 50);
      expect(ctrl.getState().state).toBe('enddwell');
      return { state, ctrl, at: state.el.scrollTop };
    }
    /** A note there: its card lifts the page `by`, and is closed. */
    const read = (s, by) => {
      s.ctrl.pointerDown(); s.ctrl.pointerUp();
      s.state.modal = true; s.ctrl.look();
      s.state.el.scrollTop += by; s.state.lifted += by;
      runTimers(s.state, 3000);
      close(s);
      runTimers(s.state, 1200);
      runFrames(s.state, 3);
    };

    it('a note whose card lifted the page counts down again, not on through the footnotes; a second one too', () => {
      const s = atEnd();
      read(s, 90);
      expect(s.ctrl.getState().state).toBe('enddwell');
      read(s, 60);
      expect(s.ctrl.getState().state).toBe('enddwell');
      expect(s.state.el.scrollTop).toBe(s.at + 150);          // and never back up
      runTimers(s.state, 6000);
      expect(s.state.advanced).toBe(1);
      s.ctrl.destroy();
    });
  });

  it('the mouse holds it while its button is down, words chosen and drawn back or not', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.pointerDown('mouse');
    state.selection = true; ctrl.look();
    state.selection = false; ctrl.look();
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('paused');
    ctrl.pointerUp();
    runTimers(state, 1200);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });
});

describe('tests-6 item 13a: controller branches', () => {
  it('play pressed with something open runs once that is gone, not before', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    state.modal = true;
    ctrl.start();
    ctrl.pointerUp();
    runTimers(state, 5000);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    state.modal = false;
    ctrl.look();
    runTimers(state, 1200);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });
});

// ── React hook useAutoScroll (13b) ───────────────────────────
// The controller tests above drive createAutoScroll directly; these drive
// the React wrapper — its effects, its DOM listeners, and the I/O closures
// it builds from opts — through renderHook with fake timers and a real
// jsdom element. The page is short (scrollHeight == clientHeight), so the
// end is reached on the first frames and the dwell/advance path is quick.

describe('useAutoScroll hook', () => {
  let els = [];

  function makeScrollEl({ scrollHeight = 800, clientHeight = 800, endTop = 800 } = {}) {
    const el = document.createElement('div');
    el.className = 'screen-scroll';
    Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
    Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
    const end = document.createElement('div');
    end.className = 'reading-end';
    end.getBoundingClientRect = () => ({
      top: endTop - el.scrollTop, left: 0, right: 0, bottom: 0, width: 0, height: 0,
      x: 0, y: endTop - el.scrollTop, toJSON: () => ({}),
    });
    el.appendChild(end);
    const hl = document.createElement('p');
    hl.setAttribute('data-hl-key', 'x');
    hl.textContent = 'The quick brown fox jumps over the lazy dog.';
    el.appendChild(hl);
    el.getBoundingClientRect = () => ({
      top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0,
      x: 0, y: 0, toJSON: () => ({}),
    });
    document.body.appendChild(el);
    els.push(el);
    return el;
  }

  function baseOpts(overrides = {}) {
    return {
      enabled: true, speedLpm: 40, autoNext: false, endDwellMs: 0,
      placeKey: 'p1', turn: null, ...overrides,   // turn: what turnPage does; null = no page after this one
    };
  }

  function mountHook(el, opts) {
    const ref = { current: el };
    const hook = renderHook(({ r, o }) => {
      const { turn, ...rest } = /** @type {any} */ (o);
      turner.go = turn;
      return useAutoScroll(r, r, { ...rest, canTurn: !!turn });
    }, {
      initialProps: { r: ref, o: opts },
    });
    return { hook, ref };
  }

  function timers(ms) {
    act(() => { vi.advanceTimersByTime(ms); });
  }

  function driveToDwell(hook) {
    act(() => { hook.result.current.start(); });
    expect(hook.result.current.state).toBe('running');
    timers(4400);                        // the least a page stands
    expect(hook.result.current.state).toBe('enddwell');
    expect(hook.result.current.advanceAt).toBeGreaterThan(0);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    // Deterministic frame source: a timer, never jsdom's rAF.
    vi.stubGlobal('requestAnimationFrame', (/** @type {any} */ cb) => setTimeout(() => cb(Date.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', (/** @type {any} */ tok) => clearTimeout(tok));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    const sel = window.getSelection && window.getSelection();
    if (sel) sel.removeAllRanges();
    document.body.classList.remove('scroll-restoring', 'autoscroll-running');
    delete /** @type {any} */ (document).visibilityState;
    els.forEach((el) => el.remove());
    els = [];
    vi.useRealTimers();
  });

  it('pressed again after a pause it runs again', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    expect(hook.result.current.state).toBe('running');
    act(() => { hook.result.current.stop(); });
    timers(1000);
    expect(hook.result.current.state).toBe('paused');
    act(() => { hook.result.current.start(); });
    expect(hook.result.current.state).toBe('running');
    hook.unmount();
  });

  it('a wheel event yields and then resumes', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    act(() => { el.dispatchEvent(new Event('wheel')); });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.pauseReason).toBe('touch');
    timers(1200);
    expect(hook.result.current.state).toBe('running');
    hook.unmount();
  });

  it('an open modal holds start back; a missing or throwing registry does not', () => {
    const el = makeScrollEl();
    modalRegistry.register({ id: 'note', dismiss: () => {} });
    const held = mountHook(el, baseOpts());
    act(() => { held.hook.result.current.start(); });
    timers(5000);
    expect(held.hook.result.current.state).toBe('paused');
    act(() => { modalRegistry.unregister('note'); });
    timers(1200);
    expect(held.hook.result.current.state).toBe('running');
    held.hook.unmount();

    vi.stubGlobal('modalRegistry', undefined);
    const missing = mountHook(el, baseOpts());
    act(() => { missing.hook.result.current.start(); });
    expect(missing.hook.result.current.state).toBe('running');
    missing.hook.unmount();

    vi.stubGlobal('modalRegistry', { isAnyOpen: () => { throw new Error('registry down'); }, openIds: () => [], subscribe: () => () => {} });
    const throwing = mountHook(el, baseOpts());
    act(() => { throwing.hook.result.current.start(); });
    expect(throwing.hook.result.current.state).toBe('running');
    throwing.hook.unmount();
  });

  it('a live selection holds start back; a missing or throwing getSelection does not', () => {
    const el = makeScrollEl();
    const sel = window.getSelection();
    sel.selectAllChildren(el);
    expect(String(window.getSelection())).not.toBe('');
    const held = mountHook(el, baseOpts());
    act(() => { held.hook.result.current.start(); });
    timers(5000);
    expect(held.hook.result.current.state).toBe('paused');
    act(() => { sel.removeAllRanges(); document.dispatchEvent(new Event('selectionchange')); });
    timers(1200);
    expect(held.hook.result.current.state).toBe('running');
    held.hook.unmount();

    vi.stubGlobal('getSelection', undefined);
    const missing = mountHook(el, baseOpts());
    act(() => { missing.hook.result.current.start(); });
    expect(missing.hook.result.current.state).toBe('running');
    missing.hook.unmount();

    vi.stubGlobal('getSelection', () => { throw new Error('selection down'); });
    const throwing = mountHook(el, baseOpts());
    act(() => { throwing.hook.result.current.start(); });
    expect(throwing.hook.result.current.state).toBe('running');
    throwing.hook.unmount();
  });

  // The page inside its reader, the bar over it, the player and a sheet: with the app's own registry of what is open.
  describe('what a touch opened', () => {
    /** @type {HTMLElement} */ let page;
    /** @type {any} */ let hook;
    const st = () => hook.result.current.state;
    const open = (id) => act(() => { modalRegistry.register({ id, dismiss: () => {} }); });
    const shut = (id) => act(() => { modalRegistry.unregister(id); });
    const tap = (el) => act(() => {
      el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      el.dispatchEvent(new Event('touchstart', { bubbles: true }));
      el.dispatchEvent(new Event('touchend', { bubbles: true }));
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const part = (cls, into = document.body) => {
      const el = document.createElement('button');
      el.className = cls;
      into.appendChild(el);
      els.push(el);
      return el;
    };
    /** A long page, running, in the reader's frame. */
    function run(opts = {}) {
      const reader = part('reader');
      page = makeScrollEl({ scrollHeight: 90000, endTop: 80000 });
      reader.appendChild(page);
      hook = mountHook(page, baseOpts(opts)).hook;
      act(() => { hook.result.current.start(); });
      timers(1000);
      expect(st()).toBe('running');
      return reader;
    }
    beforeEach(() => { modalRegistry._reset(); });
    afterEach(() => { if (hook) hook.unmount(); hook = null; modalRegistry._reset(); });

    it('a note tapped, read and closed: the page goes on 1.2 s later from where it stood', () => {
      run();
      tap(page.querySelector('p'));
      open('letter-note');
      const at = page.scrollTop;
      timers(10000);
      expect(st()).toBe('paused');
      expect(page.scrollTop).toBe(at);
      tap(part('note-card-close'));
      shut('letter-note');
      timers(1199);
      expect(st()).toBe('paused');
      timers(1);
      expect(st()).toBe('running');
      expect(page.scrollTop - at).toBeLessThan(1);
      timers(2000);
      expect(page.scrollTop).toBeGreaterThan(at + 20);
    });

    it('Find moves the page itself, so it ends the run, moving or owed', () => {
      run();
      open('find-in-unit'); shut('find-in-unit'); timers(5000);
      expect(st()).toBe('paused');
      act(() => { hook.result.current.start(); });
      tap(page.querySelector('p'));
      open('find-in-unit'); shut('find-in-unit'); timers(5000);
      expect(st()).toBe('paused');
      expect(hook.result.current.pauseReason).toBe('modal');
    });

    it('left the app and came back, the note closed after: it stands', () => {
      run();
      tap(page.querySelector('p'));
      open('letter-note');
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      shut('letter-note'); timers(5000);
      expect(st()).toBe('paused');
    });

    it('a card beside the page: play runs with it there; a sheet over the page still stops it', () => {
      run();
      tap(page.querySelector('p'));
      const card = part('note-card rail open');
      open('letter-note'); timers(5000);
      expect(st()).toBe('paused');
      act(() => { hook.result.current.start(); });
      timers(1000);
      expect(st()).toBe('running');
      const back = part('note-card-back', card);             // a reference opened in it: an entry of its own
      open('note-card-inner'); timers(1000);
      expect(st()).toBe('running');
      card.className = 'note-card rail';                     // closed by its x: what it shows leaves a moment later
      shut('letter-note'); timers(100);
      expect(st()).toBe('running');
      back.remove(); shut('note-card-inner');
      open('some-sheet'); timers(100);
      expect(st()).toBe('paused');
      shut('some-sheet'); timers(1200);                      // it came up by itself: waited for
      expect(st()).toBe('running');
    });

    it('two fingers down and one lifted is no lift; a touch the browser takes over is one', () => {
      run();
      const touch = (type, left) => act(() => { page.firstChild.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: Array(left) })); });
      touch('touchstart', 1); touch('touchstart', 2); touch('touchend', 1);
      timers(5000);
      expect(st()).toBe('paused');
      touch('touchcancel', 0);
      timers(1200);
      expect(st()).toBe('running');
    });

    it('a flick still gliding is not stillness yet: it goes on 1.2 s after the page has come to rest', () => {
      run();
      tap(page.querySelector('p'));
      const glides = () => act(() => { page.dispatchEvent(new Event('scroll')); });
      timers(700); glides(); timers(700); glides(); timers(1199);
      expect(st()).toBe('paused');
      timers(1);
      expect(st()).toBe('running');
      glides(); timers(100);                                  // its own motion is heard too, and is no hand
      expect(st()).toBe('running');
    });

    describe('Escape', () => {
      /** Whether that Escape was left for Back, which hears it on the document as it comes up (use-android-back.js). */
      const leaves = (on = document.body) => {
        let left = false;
        const back = (/** @type {Event} */ e) => { left = !e.defaultPrevented; };
        document.addEventListener('keydown', back);
        act(() => { on.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
        document.removeEventListener('keydown', back);
        return left;
      };

      it('the first one ends the run and nothing takes it up again, the second is Back', () => {
        run();
        expect(leaves(page.querySelector('p'))).toBe(false);
        expect(leaves()).toBe(true);                          // also while the page still glides to its stop
        timers(5000);
        expect(st()).toBe('paused');
      });

      it('an open sheet closes first, and the run goes on after it', () => {
        run();
        open('letter-note');
        expect(leaves()).toBe(true);
        shut('letter-note'); timers(1200);
        expect(st()).toBe('running');
      });
    });

    describe('with a voice', () => {
      const reads = (url, more) => vi.spyOn(AudioPlayer, 'getState').mockReturnValue(/** @type {any} */ ({ status: 'playing', queue: [{ url }], qi: 0, ...more }));
      /** Words chosen while the page runs, `then` what he does with them. */
      const words = (then) => {
        run();
        tap(page.querySelector('p'));
        open('selection-toolbar');
        then();
        shut('selection-toolbar'); timers(5000);
      };
      beforeEach(() => { vi.stubGlobal('__votListenFrom', { has: () => true, start: () => true }); });
      afterEach(() => { vi.restoreAllMocks(); });

      it('"Listen from here" chosen from the words takes the page over', () => {
        words(() => { startListenFrom({ hlKey: 'x', offset: 0 }); reads('john-3.mp3', { status: 'loading' }); });
        expect(st()).toBe('paused');
      });
      it('another recording started meanwhile does', () => {
        reads('john-3.mp3');
        words(() => reads('john-4.mp3'));
        expect(st()).toBe('paused');
      });
    });
  });

  it('advances at the end of the page, and a dwell edit mid-countdown re-arms', () => {
    const onNext = vi.fn();
    const el = makeScrollEl();
    const { hook, ref } = mountHook(el, baseOpts({ autoNext: true, endDwellMs: 1000, turn: onNext }));
    driveToDwell(hook);
    const firstAdvanceAt = hook.result.current.advanceAt;
    act(() => {
      hook.rerender({ r: ref, o: baseOpts({ autoNext: true, turn: onNext, endDwellMs: 9000 }) });
    });
    expect(hook.result.current.advanceAt).toBeGreaterThan(firstAdvanceAt);
    timers(5000);
    expect(onNext).not.toHaveBeenCalled();
    expect(hook.result.current.state).toBe('enddwell');
    timers(4100);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(hook.result.current.state).not.toBe('ended');
    hook.unmount();
  });
});
