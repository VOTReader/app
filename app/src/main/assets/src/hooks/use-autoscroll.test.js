/* Auto-scroll transport — controller contract.
 *
 * The controller is pure and driven by injected I/O, so every case here runs
 * on a MANUAL clock and a fake scroll element: no rAF, no DOM, no timers. That
 * is deliberate — rAF does not fire in a hidden preview tab, and a transport
 * whose tests depend on real frames cannot pin its own dt/ramp arithmetic.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  createAutoScroll, clampEndDwell, clampLpm, computeEndTarget, measureLineHeight, touchLiftEnds,
  useAutoScroll,
} from './use-autoscroll.js';
import { modalRegistry } from './use-modal-registry.js';
import { useDesktopKeyboard } from './use-desktop-keyboard.js';
import { AudioPlayer } from '../utils/audio-player.js';
import { shareText } from '../utils/copy-share.js';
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
  it('clamps lines/min into range and survives junk', () => {
    expect(clampLpm(16)).toBe(16);
    expect(clampLpm('20')).toBe(20);
    expect(clampLpm(0)).toBe(4);
    expect(clampLpm(999)).toBe(40);
    expect(clampLpm('abc')).toBe(16);
    expect(clampLpm(undefined)).toBe(16);
  });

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

  it('nor the one long sentence over a table, or before a poem', () => {
    const row = block(23.2, '20 prophecies = 1 chance in');
    expect(measureLineHeight({ querySelectorAll: () => [block(32.4, 'The chart below calculates the odds. '.repeat(2)), row, row, row, row] })).toBe(23.2);
  });

  it('nor a verse\'s notes, opened under it in small print', () => {
    const page = document.createElement('div');
    page.innerHTML = '<p data-hl-key="v18">And I also say to you</p><div class="inline-notes"><div data-hl-key="v18-v0">' + 'a long note '.repeat(9) + '</div></div>';
    /** @type {any} */ (page.firstChild).__lh = 33.3;
    /** @type {any} */ (page.lastChild.firstChild).__lh = 21;
    expect(measureLineHeight(page)).toBe(33.3);
  });

  it('falls back to font-size when line-height computes to "normal"', () => {
    globalThis.getComputedStyle = /** @type {any} */ (() => ({ lineHeight: 'normal', fontSize: '18px' }));
    expect(measureLineHeight(makeEl())).toBe(27);
  });

  it('a poem\'s block has no line height of its own: its lines have', () => {
    globalThis.getComputedStyle = /** @type {any} */ ((n) => ({ lineHeight: n.__lh ? n.__lh + 'px' : 'normal', fontSize: '16px' }));
    const poem = { ...block(0), firstElementChild: { __lh: 30.4 } };
    expect(measureLineHeight({ querySelectorAll: () => [poem] })).toBe(30.4);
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

  it('falls back to the true maximum when no sentinel exists', () => {
    const el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: null });
    expect(computeEndTarget(/** @type {any} */ (el))).toBe(4200);
  });

  it('clamps to zero when the body text is shorter than the viewport', () => {
    const el = makeEl({ scrollHeight: 600, clientHeight: 800, endTop: 400 });
    expect(computeEndTarget(/** @type {any} */ (el))).toBe(0);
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

  it('ABSORBS an external scroll write without pausing (scroll anchoring)', () => {
    // Chrome rewrites scrollTop when content above the viewport reflows. That
    // is not user intent; treating it as a pause would fire spuriously on the
    // screens carrying the most annotations.
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 20);
    state.el.scrollTop = 1234; // reflow / anchoring moved us
    runFrames(state, 5);
    expect(ctrl.getState().state).toBe('running');
    expect(state.el.scrollTop).toBeGreaterThan(1234); // resumed FROM the new spot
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

  // as1 (Corbin 2026-09-24): auto-scroll carries on into the next book or volume. The reader stays up, so one controller does.
  it('at the end of a page it asks for one turn', () => {
    const { io, state } = makeIo();
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50);
    runTimers(state, 6000);
    expect(state.advanced).toBe(1);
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

  describe('a title that fills the screen', () => {
    /** A page 400 px high whose text begins at `top`, under a title of `words` words. */
    function page(top, words = 28, scrollHeight = 5000) {
      const el = document.createElement('div');
      el.innerHTML = '<div class="mini-title">' + 'copy '.repeat(200) + '</div><h1>' + 'title '.repeat(words) + '</h1><button>' + 'Listen '.repeat(50) + '</button><p data-hl-key="1">' + 'word '.repeat(300) + '</p>';
      Object.defineProperties(el, { clientHeight: { value: 400 }, scrollHeight: { value: scrollHeight } });
      const at = (y, height) => () => /** @type {any} */ ({ top: y - el.scrollTop, bottom: y - el.scrollTop + height, height });
      el.getBoundingClientRect = () => /** @type {any} */ ({ top: 0, bottom: 400, height: 400 });
      /** @type {any} */ (el.querySelector('p')).getBoundingClientRect = at(top, 3000);
      /** @type {any} */ (el.querySelector('p')).__lh = 30;
      return el;
    }
    /** The place it has come to after each of `seconds` from play, at 16 lines a minute: 8 px a second. */
    function placesOf(el, seconds, more = {}) {
      const { io, state } = makeIo();
      Object.assign(state, { lpm: 16, el }, more);
      const ctrl = createAutoScroll(io);
      ctrl.start();
      let now = 0;
      const places = seconds.map((sec) => { runFrames(state, (sec - now) * 20, 50); now = sec; return el.scrollTop; });
      ctrl.destroy();
      return places;
    }

    it('passes in the time it takes to read, and the text goes at the pace set', () => {
      const [half, passed, later] = placesOf(page(700), [4, 9, 19]);   // 500 px to go, 28 words at 14 a line: 7.5 s
      expect(half).toBeGreaterThan(200);
      expect(half).toBeLessThan(290);
      expect(passed).toBeGreaterThan(480);
      expect(passed).toBeLessThan(520);
      expect(later - passed).toBeCloseTo(80, -1);
    });

    it('a short title takes four seconds all the same', () => {
      const [early] = placesOf(page(700, 2), [2]);
      expect(early).toBeLessThan(260);
    });

    it('a text that opens above mid-screen goes at the pace set from the start', () => {
      const [ten] = placesOf(page(190), [10]);
      expect(ten).toBeGreaterThan(75);
      expect(ten).toBeLessThanOrEqual(80);
    });

    it('takes no time from a short text under it: that stands until it can be read', () => {
      const el = page(700, 28, 850);
      /** @type {any} */ (el.querySelector('p')).textContent = 'word '.repeat(56);   // 15 s, after the title's 7.5
      const { io, state } = makeIo();
      Object.assign(state, { lpm: 16, autoNext: true, endDwell: 0, el });
      const ctrl = createAutoScroll(io);
      ctrl.start();
      runFrames(state, 430, 50);
      expect(ctrl.getState().state).toBe('running');
      runFrames(state, 40, 50);
      expect(ctrl.getState().state).toBe('enddwell');
      ctrl.destroy();
    });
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

    it('goes by the speed he sets meanwhile', () => {
      const { state, ctrl, is } = begun(56);
      runFrames(state, 151, 50);                                      // half of it is read
      state.lpm = 32;
      runFrames(state, 60, 50);
      expect(is()).toBe('running');
      runFrames(state, 30, 50);                                       // 3.75 s, not 7.5
      expect(is()).toBe('enddwell');
      ctrl.destroy();
    });

    it('a note read in between takes none of that time, and gives none back', () => {
      const { state, ctrl, is } = begun(56);
      runFrames(state, 201, 50);                                      // 10 of the 15 s
      ctrl.pointerDown(); ctrl.pointerUp();
      state.modal = true;
      runTimers(state, 60000);
      state.modal = false;
      ctrl.look();
      runTimers(state, 1300);
      expect(is()).toBe('running');
      runFrames(state, 80, 50);
      expect(is()).toBe('running');
      runFrames(state, 30, 50);
      expect(is()).toBe('enddwell');
      ctrl.destroy();
    });

    it('another page begins anew; where none follows by itself it ends at once', () => {
      const { state, ctrl, is } = begun(56);
      runFrames(state, 310, 50);
      expect(is()).toBe('enddwell');
      ctrl.externalNav();
      state.el = poem(56);
      ctrl.start();
      runFrames(state, 200, 50);
      expect(is()).toBe('running');
      ctrl.destroy();
      const alone = begun(56, { autoNext: false });
      runFrames(alone.state, 10, 50);
      expect(alone.is()).toBe('ended');
      alone.ctrl.destroy();
    });

    it('words under the foot of the screen, and a page begun further down, ask for no more', () => {
      const long = begun(1, { el: makeEl({ scrollHeight: 800, clientHeight: 800, endTop: 500, blocks: [block(24), block(24, 'word '.repeat(900), 801)] }) });
      runFrames(long.state, 90, 50);
      expect(long.is()).toBe('enddwell');
      long.ctrl.destroy();
      const el = poem(56);
      Object.assign(el, { scrollHeight: 900, scrollTop: 100 });
      const down = begun(56, { el });
      runFrames(down.state, 90, 50);
      expect(down.is()).toBe('enddwell');
      down.ctrl.destroy();
    });
  });

  it('re-arms a RUNNING countdown when the reader changes the dwell', () => {
    // The pill's dwell stepper is only worth having if it moves the countdown
    // the reader is looking at. reachedEnd bakes the value into a timer, so a
    // re-arm has to recompute against the moment the dwell STARTED — not now,
    // or the seconds already sat would be charged twice.
    const { io, state } = makeIo();
    state.autoNext = true;
    state.endDwell = 10000;
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    state.lpm = 40;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50);
    expect(ctrl.getState().state).toBe('enddwell');
    const startedAt = state.t;
    expect(ctrl.getState().advanceAt).toBe(startedAt + 10000);

    // Three seconds in, the reader shortens it to 5s.
    runTimers(state, 3000);
    state.endDwell = 5000;
    ctrl.rearmDwell();
    expect(ctrl.getState().advanceAt).toBe(startedAt + 5000); // NOT now + 5000
    expect(state.advanced).toBe(0);
    runTimers(state, 2100);
    expect(state.advanced).toBe(1);
    ctrl.destroy();
  });

  it('ignores a dwell change when no countdown is armed', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 3);
    expect(ctrl.getState().state).toBe('running');
    const before = state.snaps.length;
    ctrl.rearmDwell();
    expect(ctrl.getState().state).toBe('running');
    expect(state.snaps.length).toBe(before); // no snapshot, no timer churn
    ctrl.destroy();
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

  // Sweep v011: a finger landing while the new page's restore settles must win the lease. pointerDown ignored
  // 'advancing', so the settle loop went on to beginRunning and wrote scrollTop every frame under the finger.
  it('a finger down during the post-advance settle yields, and the soft resume takes over', () => {
    const { io, state } = makeIo();
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50);
    state.restoring = true;
    runTimers(state, 6000);
    expect(ctrl.getState().state).toBe('advancing');
    runFrames(state, 3);
    ctrl.pointerDown();
    expect(ctrl.getState().state).toBe('paused');
    expect(ctrl.getState().pauseReason).toBe('touch');
    expect(state.keepScreenOn[state.keepScreenOn.length - 1]).toBe(false);
    // The restore finishes with the finger still down: nothing may start moving.
    state.el = makeEl({ scrollHeight: 9000, clientHeight: 800, endTop: 6000 });
    state.el.scrollTop = 250;
    state.restoring = false;
    runFrames(state, 30);
    expect(ctrl.getState().state).toBe('paused');
    expect(state.el.scrollTop).toBe(250);
    // Lift: the ordinary touch resume picks the run back up from where the page sits.
    ctrl.pointerUp();
    runTimers(state, 1300);
    expect(ctrl.getState().state).toBe('running');
    runFrames(state, 30);
    expect(state.el.scrollTop).toBeGreaterThan(250);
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

  it('marks the running class so thumbnail capture can stand down', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    expect(state.runningClass[state.runningClass.length - 1]).toBe(true);
    ctrl.stop();
    ctrl.destroy();
    expect(state.runningClass[state.runningClass.length - 1]).toBe(false);
  });

  it('a missing container ends cleanly instead of throwing', () => {
    const { io, state } = makeIo({ getScrollEl: () => null });
    const ctrl = createAutoScroll(io);
    expect(() => ctrl.start()).not.toThrow();
    expect(ctrl.getState().state).toBe('ended');
    expect(state.traces.length).toBe(0);
    ctrl.destroy();
  });

  it('an advance that throws is reported and does not wedge the controller', () => {
    const { io, state } = makeIo({ advance: () => { throw new Error('nav blew up'); } });
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 400, clientHeight: 800, endTop: 200 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 90, 50);
    runTimers(state, 6000);
    expect(ctrl.getState().state).toBe('ended');
    expect(state.traces.join(' ')).toMatch(/advance threw/);
    ctrl.destroy();
  });

  it('destroy() is idempotent and kills every pending frame + timer', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 10);
    ctrl.destroy();
    ctrl.destroy();
    const before = state.el.scrollTop;
    runFrames(state, 20);
    expect(state.el.scrollTop).toBe(before);
  });
});

describe('ramp watchdog', () => {
  it('a deliberate stop still commits when frames stop arriving mid-ramp', () => {
    // stop() decelerates, which needs frames. If they stop (tab hidden, rAF
    // throttled) the pending stop would never commit and we would hold the
    // wake lock + the capture-suppressing body class forever. Timers fire
    // when frames do not, so they are the backstop.
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.stop();
    expect(ctrl.getState().state).toBe('running'); // still ramping out
    state.frames = []; // frames stop arriving
    runTimers(state, 2000);
    expect(ctrl.getState().state).toBe('paused');
    expect(state.keepScreenOn[state.keepScreenOn.length - 1]).toBe(false);
    expect(state.runningClass[state.runningClass.length - 1]).toBe(false);
    expect(state.traces.join(' ')).toMatch(/ramp-out did not complete/);
    ctrl.destroy();
  });

  it('the watchdog does not fire when the ramp completes normally', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.stop();
    runFrames(state, 40); // let the ramp finish on frames
    expect(ctrl.getState().state).toBe('paused');
    runTimers(state, 3000);
    expect(state.traces.join(' ')).not.toMatch(/ramp-out did not complete/);
    ctrl.destroy();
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

  it('a long letter read past the half hour is followed by the next: twenty pages have to have passed as well', () => {
    const { state, ctrl } = begun();
    /** `n` letters of a quarter of an hour, each read from its top. */
    const letters = (n) => {
      for (let i = state.advanced + n; state.advanced < i && ctrl.getState().state !== 'paused';) {
        if (state.el.read !== state.advanced) state.el = Object.assign(makeEl({ scrollHeight: 15200, clientHeight: 800 }), { read: state.advanced });
        runFrames(state, 90, 50);
        runTimers(state, 5000);
      }
    };
    letters(12);
    expect(state.t).toBeGreaterThan(2.5 * 3600000);
    expect(state.advanced).toBe(12);
    letters(12);
    expect(ctrl.getState().state).toBe('paused');
    expect(state.advanced).toBe(20);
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

describe('vi sanity', () => {
  it('has no leaked fake timers', () => { expect(vi.isFakeTimers()).toBe(false); });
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

    it('also where he cancelled the turn of the page to read them; without footnotes it turns', () => {
      const s = readOut({ autoNext: true });
      expect([s.is(), s.y()]).toEqual(['enddwell', 367]);
      s.ctrl.stop();
      s.ctrl.start();
      runFrames(s.state, 100, 50);
      expect(s.y()).toBeGreaterThan(400);
      s.ctrl.destroy();
      const bare = readOut({ autoNext: true, notes: false });
      bare.ctrl.stop();
      bare.ctrl.start();
      runFrames(bare.state, 100, 50);
      expect([bare.is(), bare.y()]).toEqual(['enddwell', 367]);
      bare.ctrl.destroy();
      const last = readOut({ autoNext: true, notes: false, canAdv: false });      // no page after it to turn to
      expect([last.is(), last.y()]).toEqual(['ended', 367]);
      last.ctrl.start();
      runFrames(last.state, 100, 50);
      expect(last.y()).toBeGreaterThan(400);
      last.ctrl.destroy();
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

  it('a touch resume below the end of the text keeps going down too', () => {
    const { io, state } = makeIo();
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 5, 50);
    ctrl.pointerDown();
    state.el.scrollTop = 1500;                                                // the reader drags into the footnotes
    ctrl.pointerUp();
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('running');
    runFrames(state, 20, 50);
    expect(state.el.scrollTop).toBeGreaterThanOrEqual(1500);
    ctrl.destroy();
  });

  it('a run that starts above the end still stops at the end of the text', () => {
    const { io, state } = makeIo();
    state.el = makeEl({ scrollHeight: 5000, clientHeight: 800, endTop: 900 });
    state.el.scrollTop = 100;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 900, 50);
    expect(state.el.scrollTop).toBe(367);
    ctrl.destroy();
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

  it('is still owed after five minutes, and the screen is held awake only while it runs', () => {
    const s = opened();
    expect(s.state.keepScreenOn).toEqual([true, false]);
    runTimers(s.state, 300000);
    expect(s.state.keepScreenOn).toEqual([true, false]);
    close(s);
    runTimers(s.state, 1200);
    expect(s.ctrl.getState().state).toBe('running');
    expect(s.state.keepScreenOn).toEqual([true, false, true]);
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

  it('a long press whose lift Android never told goes on when the words are let go', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    ctrl.pointerDown();
    state.selection = true; ctrl.look();
    state.selection = false; ctrl.look();
    runTimers(state, 1200);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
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

  it('a touch while the pause button brings the page to rest does not undo that button', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 60);
    ctrl.stop();
    runFrames(state, 2);
    ctrl.pointerDown(); ctrl.pointerUp();
    runTimers(state, 5000);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    ctrl.destroy();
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

  it('with the card beside the text: play runs at once, and the next touch on the page waits for the card', () => {
    const s = opened();
    s.state.beside = true;
    s.ctrl.start();
    runFrames(s.state, 60);
    expect(s.ctrl.getState().state).toBe('running');
    expect(s.state.el.scrollTop).toBeGreaterThan(s.at);
    s.ctrl.pointerDown(); s.ctrl.pointerUp();
    runTimers(s.state, 5000);
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    close(s);
    runTimers(s.state, 1200);
    expect(s.ctrl.getState().state).toBe('running');
    s.ctrl.destroy();
  });

  it('the wheel only moves the page: a run with the card beside the text goes on after it, unless a tap came between', () => {
    const s = opened();
    const wheel = () => { s.ctrl.pointerDown('', false); s.ctrl.look(); };
    s.state.beside = true;
    s.ctrl.start();
    runFrames(s.state, 60);
    wheel(); runTimers(s.state, 500); wheel();
    runTimers(s.state, 1200);
    expect(s.ctrl.getState().state).toBe('running');
    wheel(); s.ctrl.pointerDown(); s.ctrl.pointerUp();       // another number: he reads that note
    wheel();
    runTimers(s.state, 5000);
    expect(s.ctrl.getState().state).toBe('paused');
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

    it('he scrolled into the footnotes himself: it goes on through them', () => {
      const s = atEnd();
      s.ctrl.pointerDown();
      s.state.el.scrollTop += 400;
      s.ctrl.pointerUp();
      runTimers(s.state, 1200);
      expect(s.ctrl.getState().state).toBe('running');
      runFrames(s.state, 60);
      expect(s.state.el.scrollTop).toBeGreaterThan(s.at + 400);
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

  it('words chosen without a touch on the page stop it at once, until they are let go', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 30);
    state.selection = true; ctrl.look();
    expect(ctrl.getState().state).toBe('paused');
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('paused');
    state.selection = false; ctrl.look();
    runTimers(state, 1200);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });

  it('a look with nothing owed starts nothing', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.look();
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('idle');
    ctrl.destroy();
  });
});

// ── tests-6 item 13a: controller + helper branches ────────────────────────
// The draft's 75.43% was the tests-5 FULL-SUITE figure: other suites exercise
// this file incidentally. This file alone measures 58.29% (204/350), so 13a
// raises the controller + pure helpers through this file's own harness; 13b
// (next tick) takes the React hook useAutoScroll (762-921), which
// needs renderHook. The item target stays >=82% on this file's Check.
describe('tests-6 item 13a: helper branches', () => {
  it('clampEndDwell clamps into range and survives junk', () => {
    expect(clampEndDwell('junk')).toBe(2500);
    expect(clampEndDwell(-5)).toBe(0);
    expect(clampEndDwell(99999)).toBe(15000);
    expect(clampEndDwell(4000)).toBe(4000);
  });

  it('measureLineHeight returns null without a container or a probe', () => {
    expect(measureLineHeight(null)).toBeNull();
    expect(measureLineHeight({})).toBeNull();
    expect(measureLineHeight({ querySelectorAll: () => [] })).toBeNull();
  });

  it('lineHeightOf survives a hostile getComputedStyle', () => {
    const keep = globalThis.getComputedStyle;
    try {
      globalThis.getComputedStyle = () => { throw new Error('boom'); };
      expect(measureLineHeight(makeEl())).toBeNull();
      globalThis.getComputedStyle = /** @type {any} */ (() => null);
      expect(measureLineHeight(makeEl())).toBeNull();
      globalThis.getComputedStyle = /** @type {any} */ (() => ({ lineHeight: 'normal', fontSize: '16px' }));
      expect(measureLineHeight(makeEl())).toBe(24);
      globalThis.getComputedStyle = /** @type {any} */ (() => ({ lineHeight: 'normal', fontSize: 'bogus' }));
      expect(measureLineHeight(makeEl())).toBeNull();
      delete globalThis.getComputedStyle;
      expect(measureLineHeight(makeEl())).toBeNull();
    } finally {
      globalThis.getComputedStyle = keep;
    }
  });

  it('computeEndTarget falls back on null, missing probes and falsy dims', () => {
    expect(computeEndTarget(null)).toBe(0);
    expect(computeEndTarget({ scrollHeight: 5000, clientHeight: 800 })).toBe(4200);
    expect(computeEndTarget({ scrollHeight: 0, clientHeight: 800, querySelector: () => null })).toBe(0);
    expect(computeEndTarget({ scrollHeight: 5000, clientHeight: 0, querySelector: () => null })).toBe(5000);
  });
});

describe('tests-6 item 13a: controller branches', () => {
  /** A page whose end is 100px away, so the run reaches the end in ~150 frames. */
  function shortPage(overrides = {}) {
    const { io, state } = makeIo(overrides);
    state.el = makeEl({ scrollHeight: 900, clientHeight: 800 });
    state.autoNext = true;
    return { io, state, ctrl: createAutoScroll(io) };
  }
  /** Drive a short page to the end dwell. */
  function toEndDwell() {
    const s = shortPage();
    s.ctrl.start();
    runFrames(s.state, 300, 50);
    expect(s.ctrl.getState().state).toBe('enddwell');
    return s;
  }

  it('start() is a no-op when already running or destroyed, and waits for a modal', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    const snaps = state.snaps.length;
    ctrl.start();                                        // already running
    expect(state.snaps.length).toBe(snaps);
    state.modal = true;
    ctrl.stop();                                         // ramp-out, then paused
    runFrames(state, 30, 50);
    expect(ctrl.getState().state).toBe('paused');
    const snaps2 = state.snaps.length;
    ctrl.start();                                        // the restart waits for the modal
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    ctrl.start();                                        // same state + reason: setState early-returns
    expect(state.snaps.length).toBe(snaps2 + 1);
    ctrl.destroy();
    ctrl.start();                                        // destroyed: nothing happens
    expect(state.snaps.length).toBe(snaps2 + 1);
  });

  it('stop() when idle pauses, and start() runs from there', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.stop();
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    ctrl.start();
    expect(ctrl.getState().state).toBe('running');
    ctrl.stop();                                         // decelerates
    runFrames(state, 30, 50);
    expect(ctrl.getState().state).toBe('paused');
    ctrl.destroy();
  });

  it('stop() during the end dwell stops', () => {
    const s = toEndDwell();
    s.ctrl.stop();
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    s.ctrl.destroy();
  });

  it('stop() during an advance stops too', () => {
    const s = toEndDwell();
    runTimers(s.state, 6000);                            // dwell fires -> advancing
    expect(s.ctrl.getState().state).toBe('advancing');
    s.ctrl.stop();
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    s.ctrl.destroy();
  });

  it('pointerDown/Up, hidden, stop and setSpeed are no-ops when destroyed', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.pointerUp();                                    // idle: nothing to resume
    expect(ctrl.getState().state).toBe('idle');
    ctrl.hidden();                                       // idle: stays idle
    expect(ctrl.getState().state).toBe('idle');
    ctrl.destroy();
    ctrl.pointerDown();
    ctrl.pointerUp();
    ctrl.hidden();
    ctrl.stop();
    ctrl.setSpeed();
    expect(ctrl.getState().state).toBe('idle');
    expect(state.snaps.length).toBe(0);
  });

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

  it('a second pointerUp cancels the first soft-resume timer', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    ctrl.pointerDown();                                  // touch pause
    ctrl.pointerUp();                                    // resume armed
    ctrl.pointerUp();                                    // re-arms: first token cancelled
    expect(state.timers.filter(Boolean).length).toBe(1);
    runTimers(state, 5000);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });

  it('a finger down during the soft-resume wait cancels the resume', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    ctrl.pointerDown();
    ctrl.pointerUp();                                    // resume armed
    expect(state.timers.filter(Boolean).length).toBe(1);
    ctrl.pointerDown();                                  // cancels the resume, stays paused
    expect(state.timers.filter(Boolean).length).toBe(0);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    ctrl.destroy();
  });

  it('a resume timer fired after a navigation returns without resuming', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    ctrl.pointerDown();
    ctrl.pointerUp();                                    // resume armed
    const resumeFn = state.timers.find(Boolean).fn;      // pin the defensive guard:
    ctrl.externalNav();                                  // cancels the timer, reason 'nav'
    resumeFn();                                          // fired late: must not resume
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'nav' });
    ctrl.destroy();
  });

  it('a navigation during the soft-resume wait clears the pending timer', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    ctrl.pointerDown();
    ctrl.pointerUp();                                    // resume armed
    expect(state.timers.filter(Boolean).length).toBe(1);
    ctrl.externalNav();                                  // clearTimers cancels it
    expect(state.timers.filter(Boolean).length).toBe(0);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'nav' });
    ctrl.destroy();
  });

  it('externalNav on an idle controller changes nothing', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.externalNav();
    expect(state.snaps.length).toBe(0);
    expect(ctrl.getState().state).toBe('idle');
    ctrl.destroy();
    ctrl.externalNav();                                  // destroyed: no-op
    expect(state.snaps.length).toBe(0);
  });

  it('setSpeed refreshes metrics live and getProgress reports the remainder', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    const snaps = state.snaps.length;
    ctrl.setSpeed();                                     // live edit: re-measures + emits
    expect(state.snaps.length).toBe(snaps + 1);
    const p = ctrl.getProgress();
    expect(p.remainingMs).toBeGreaterThan(0);
    ctrl.destroy();
    ctrl.setSpeed();                                     // destroyed: no-op
    expect(state.snaps.length).toBe(snaps + 1);
  });

  it('getProgress without a container reports zero', () => {
    let gone = false;
    const { io, state } = makeIo({ getScrollEl: () => (gone ? null : state.el) });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    expect(ctrl.getProgress().remainingMs).toBeGreaterThan(0);
    gone = true;
    ctrl.setSpeed();                                     // no container: skips the refresh
    expect(ctrl.getProgress()).toEqual({ remainingMs: 0 });
    ctrl.destroy();
  });

  it('a run starting below the end with falsy dims still resolves the target', () => {
    const { io, state } = makeIo();
    state.el = makeEl({ scrollHeight: 0, clientHeight: 0, endTop: 100 });
    state.el.scrollTop = 50;                             // below the (zero) end
    const ctrl = createAutoScroll(io);
    ctrl.start();
    expect(ctrl._internals().endTarget).toBe(0);
    ctrl.destroy();
  });

  it('a missing line-height probe falls back to 24px and still scrolls', () => {
    const { io, state } = makeIo();
    state.el.querySelectorAll = () => [];
    const ctrl = createAutoScroll(io);
    ctrl.start();
    expect(ctrl._internals().lineHeight).toBe(0);
    runFrames(state, 10);
    expect(state.el.scrollTop).toBeGreaterThan(0);
    ctrl.destroy();
  });

  it('a second stop during the ramp-out re-arms the watchdog instead of wedging', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 5);
    ctrl.stop();                                         // ramp-out + watchdog armed
    ctrl.stop();                                         // still running: re-arms (cancels the first)
    expect(state.timers.filter(Boolean).length).toBe(1);
    runTimers(state, 1000);
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    ctrl.destroy();
  });

  it('a watchdog fired after the ramp already committed is a silent no-op', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 5);
    ctrl.stop();                                         // ramp-out + watchdog armed
    const watchdog = state.timers.find(Boolean).fn;      // pin the defensive guard
    runFrames(state, 30, 50);                           // ramp completes normally
    expect(ctrl.getState().state).toBe('paused');
    watchdog();                                          // fired late: pendingState is gone
    expect(ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'user' });
    ctrl.destroy();
  });

  it('a dwell timer fired after destroy or after a pause never advances', () => {
    const s = toEndDwell();
    const dwellFn = s.state.timers.find(Boolean).fn;     // pin the defensive guard
    s.ctrl.destroy();
    dwellFn();
    expect(s.state.advanced).toBe(0);
    expect(s.ctrl.getState().state).toBe('enddwell');

    const s2 = toEndDwell();
    const dwellFn2 = s2.state.timers.find(Boolean).fn;
    s2.ctrl.pointerDown();                               // enddwell -> touch pause, timer cancelled
    dwellFn2();
    expect(s2.state.advanced).toBe(0);
    expect(s2.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    s2.ctrl.destroy();
  });

  it('a settle step fired after the run was paused returns without resuming', () => {
    const s = toEndDwell();
    runTimers(s.state, 6000);                            // dwell fires -> advancing
    expect(s.ctrl.getState().state).toBe('advancing');
    const step = s.state.frames.find(Boolean);           // pin the defensive guard
    s.ctrl.pointerDown();                                // advancing -> touch pause
    step();
    expect(s.ctrl.getState()).toMatchObject({ state: 'paused', pauseReason: 'touch' });
    s.ctrl.destroy();
  });

  it('a restoring page that never settles resumes once the deadline passes', () => {
    const s = toEndDwell();
    runTimers(s.state, 6000);                            // advancing, settle loop running
    s.state.restoring = true;
    runFrames(s.state, 130, 50);                         // 6.5s > 2s settle deadline
    expect(s.ctrl.getState().state).toBe('running');
    s.ctrl.destroy();
  });

  it('a vanished container during the settle ends the run at the deadline', () => {
    let gone = false;
    const { io, state } = makeIo({ getScrollEl: () => (gone ? null : state.el) });
    state.el = makeEl({ scrollHeight: 900, clientHeight: 800 });
    state.autoNext = true;
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 300, 50);
    expect(ctrl.getState().state).toBe('enddwell');
    runTimers(state, 6000);                              // advancing
    gone = true;
    runFrames(state, 130, 50);                           // past the 2s settle deadline
    expect(ctrl.getState()).toMatchObject({ state: 'ended', pauseReason: 'no-container' });
    ctrl.destroy();
  });

  it('a frame fired after destroy is a silent no-op', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    const frame = state.frames.find(Boolean);            // pin the defensive guard
    ctrl.destroy();
    frame(state.t);
    expect(ctrl.getState().state).toBe('running');       // destroy keeps the last state; the frame changed nothing
    expect(state.snaps.length).toBe(1);                  // only the start snapshot
  });

  it('a vanished container mid-run ends the run instead of throwing', () => {
    let gone = false;
    const { io, state } = makeIo({ getScrollEl: () => (gone ? null : state.el) });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    gone = true;
    runFrames(state, 1);
    expect(ctrl.getState()).toMatchObject({ state: 'ended', pauseReason: 'no-container' });
    ctrl.destroy();
  });

  it('a frame without a timestamp falls back to the clock', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    const frame = state.frames.find(Boolean);
    frame(undefined);                                    // no ts: uses io.now()
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });

  it('a restore in progress holds the position instead of writing', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    state.restoring = true;
    state.el.scrollTop = 0;                              // the restore owns scrollTop now
    runFrames(state, 2);
    expect(ctrl._internals().pos).toBe(0);
    expect(ctrl.getState().state).toBe('running');
    ctrl.destroy();
  });

  it('an external scroll write is absorbed, not fought', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    state.el.scrollTop = 300;                            // the reader dragged ahead
    runFrames(state, 1);
    expect(ctrl._internals().pos).toBeGreaterThanOrEqual(300);
    ctrl.destroy();
  });

  it('a negative scrollTop is clamped, never carried', () => {
    const { io, state } = makeIo();
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 2);
    state.el.scrollTop = -10;
    runFrames(state, 1);
    expect(ctrl._internals().pos).toBeGreaterThanOrEqual(0);
    expect(state.el.scrollTop).toBe(0);
    ctrl.destroy();
  });

  it('a throwing advance is reported even with no trace or state sink', () => {
    const { io, state } = makeIo({
      advance: () => { throw new Error('boom'); },
      trace: undefined,
      onState: undefined,
    });
    state.autoNext = true;
    state.el = makeEl({ scrollHeight: 900, clientHeight: 800 });
    const ctrl = createAutoScroll(io);
    ctrl.start();
    runFrames(state, 300, 50);
    expect(ctrl.getState().state).toBe('enddwell');
    runTimers(state, 6000);                              // dwell fires, advance throws
    expect(ctrl.getState()).toMatchObject({ state: 'ended', pauseReason: 'advance-failed' });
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

  it('mounts idle and exposes the control surface', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.running).toBe(false);
    expect(hook.result.current.advanceAt).toBe(0);
    expect(hook.result.current.pauseReason).toBeNull();
    expect(typeof hook.result.current.start).toBe('function');
    expect(typeof hook.result.current.stop).toBe('function');
    expect(hook.result.current.getProgress()).toEqual({ remainingMs: 0 });
    hook.unmount();
  });

  it('does nothing without an element, and nothing while disabled', () => {
    const { hook } = mountHook(null, baseOpts());
    act(() => { hook.result.current.start(); });
    act(() => { hook.result.current.stop(); });
    expect(hook.result.current.state).toBe('idle');
    expect(hook.result.current.getProgress()).toEqual({ remainingMs: 0 });
    hook.unmount();

    const el = makeScrollEl();
    const second = mountHook(el, baseOpts({ enabled: false }));
    act(() => { second.hook.result.current.start(); });
    expect(second.hook.result.current.state).toBe('idle');
    // A placeKey / speed / dwell rerender with no controller is a no-op.
    act(() => {
      second.hook.rerender({
        r: second.ref,
        o: baseOpts({ enabled: false, placeKey: 'p2', speedLpm: 20, endDwellMs: 500 }),
      });
    });
    expect(second.hook.result.current.state).toBe('idle');
    // Enabling later mounts the controller.
    act(() => {
      second.hook.rerender({ r: second.ref, o: baseOpts({ placeKey: 'p2' }) });
    });
    act(() => { second.hook.result.current.start(); });
    expect(second.hook.result.current.state).toBe('running');
    second.hook.unmount();
  });

  it('starts motion, shows the running class, and stops on demand', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    expect(hook.result.current.state).toBe('running');
    expect(hook.result.current.running).toBe(true);
    expect(document.body.classList.contains('autoscroll-running')).toBe(true);
    act(() => { hook.result.current.stop(); });
    timers(1000);
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.pauseReason).toBe('user');
    expect(document.body.classList.contains('autoscroll-running')).toBe(false);
    hook.unmount();
    expect(document.body.classList.contains('autoscroll-running')).toBe(false);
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

  it('a finger down pauses instantly; a lift with a finger still down does not resume', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    act(() => { el.dispatchEvent(new Event('touchstart')); });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.pauseReason).toBe('touch');
    const stillDown = new Event('touchend');
    Object.defineProperty(stillDown, 'touches', { value: [{}] });
    act(() => { document.dispatchEvent(stillDown); });
    expect(hook.result.current.state).toBe('paused');
    act(() => { document.dispatchEvent(new Event('touchend')); });
    timers(1200);
    expect(hook.result.current.state).toBe('running');
    // A mouse down is the same yield, and mouseup lifts it.
    act(() => { el.dispatchEvent(new Event('mousedown')); });
    expect(hook.result.current.state).toBe('paused');
    act(() => { document.dispatchEvent(new Event('mouseup')); });
    timers(1200);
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

  it('hiding the tab pauses and never resumes unwatched', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.pauseReason).toBe('hidden');
    timers(5000);
    expect(hook.result.current.state).toBe('paused');
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(hook.result.current.state).toBe('paused');
    hook.unmount();
  });

  it('a navigation the reader drove is a hard stop', () => {
    const el = makeScrollEl();
    const { hook, ref } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    expect(hook.result.current.state).toBe('running');
    act(() => {
      hook.rerender({ r: ref, o: baseOpts({ placeKey: 'p2' }) });
    });
    expect(hook.result.current.state).toBe('paused');
    expect(hook.result.current.pauseReason).toBe('nav');
    hook.unmount();
  });

  it('live speed and dwell edits reach the running controller', () => {
    const el = makeScrollEl();
    const { hook, ref } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    act(() => {
      hook.rerender({ r: ref, o: baseOpts({ speedLpm: 20 }) });
    });
    expect(hook.result.current.state).toBe('running');
    act(() => {
      hook.rerender({ r: ref, o: baseOpts({ speedLpm: 20, endDwellMs: 5000 }) });
    });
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

  it('a scroll restore in progress holds the position instead of writing', () => {
    const el = makeScrollEl();
    document.body.classList.add('scroll-restoring');
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    timers(100);
    expect(hook.result.current.state).toBe('running');
    expect(el.scrollTop).toBe(0);
    document.body.classList.remove('scroll-restoring');
    timers(100);
    expect(hook.result.current.state).toBe('ended');
    hook.unmount();
  });

  it('reduced motion still starts, and a missing matchMedia is no preference', () => {
    const el = makeScrollEl();
    vi.stubGlobal('matchMedia', () => ({
      matches: true, addEventListener: () => {}, removeEventListener: () => {},
    }));
    const reduced = mountHook(el, baseOpts());
    act(() => { reduced.hook.result.current.start(); });
    expect(reduced.hook.result.current.state).toBe('running');
    reduced.hook.unmount();

    vi.stubGlobal('matchMedia', undefined);
    const missing = mountHook(el, baseOpts());
    act(() => { missing.hook.result.current.start(); });
    expect(missing.hook.result.current.state).toBe('running');
    missing.hook.unmount();
  });

  it('audio2-1: with the bridge holder, the run takes and drops its own hold and never writes the setting', () => {
    const setKeepScreenOn = vi.fn();
    const holdScreenOn = vi.fn();
    vi.stubGlobal('PlatformBridge', { setKeepScreenOn, holdScreenOn });
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    expect(holdScreenOn).toHaveBeenLastCalledWith(true);
    act(() => { hook.result.current.stop(); });
    timers(1000);
    expect(holdScreenOn).toHaveBeenLastCalledWith(false);
    expect(setKeepScreenOn).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('a throwing bridge never wedges the run', () => {
    vi.stubGlobal('PlatformBridge', { holdScreenOn: () => { throw new Error('bridge down'); } });
    const { hook } = mountHook(makeScrollEl(), baseOpts());
    act(() => { hook.result.current.start(); });
    expect(hook.result.current.state).toBe('running');
    hook.unmount();
  });

  it('standing still ends its own frame, not the timer that happens to have the same number', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    const rang = vi.fn();
    const timer = setTimeout(rang, 5000);
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', () => timer);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    act(() => { hook.result.current.start(); });
    act(() => { el.dispatchEvent(new Event('touchstart')); });
    expect(cancel).toHaveBeenCalledWith(timer);
    timers(5000);
    expect(rang).toHaveBeenCalled();
    hook.unmount();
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

    it('a sheet opened out of a sheet, and two notes one after the other, do not start it in between', () => {
      run();
      tap(page.querySelector('p'));
      open('verse-sheet'); timers(3000);
      open('word-card'); timers(3000);
      shut('word-card'); timers(3000);
      expect(st()).toBe('paused');
      shut('verse-sheet'); timers(800);
      open('letter-note'); timers(3000);
      expect(st()).toBe('paused');
      shut('letter-note'); timers(1200);
      expect(st()).toBe('running');
    });

    it.each([['the bar', 'nav-more', true], ['the player', 'audio-bar', false]])('a menu opened from %s is waited for as a note is', (_label, cls, inside) => {
      const reader = run();
      const button = part(cls, inside ? reader : document.body);
      const at = () => page.scrollTop;
      tap(button);
      open('more-menu'); timers(100);
      const held = at();
      timers(3000);
      expect(at()).toBe(held);
      shut('more-menu'); timers(1200);
      expect(st()).toBe('running');
      tap(page.querySelector('p'));                          // owed, and the menu opened before it goes on
      tap(button);
      open('more-menu'); timers(3000);
      expect(st()).toBe('paused');
      shut('more-menu'); timers(1200);
      expect(st()).toBe('running');
      act(() => { hook.result.current.stop(); });            // paused by his own hand, it stays so
      timers(1000);
      tap(button);
      open('more-menu'); shut('more-menu'); timers(5000);
      expect(st()).toBe('paused');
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

    it.each([['a key', () => new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })], ['a click with no touch (TalkBack)', () => new MouseEvent('click', { bubbles: true })]])('a note opened with %s is waited for the same way', (_label, make) => {
      run();
      act(() => { page.querySelector('p').dispatchEvent(make()); });
      expect(st()).toBe('paused');
      open('letter-note'); timers(5000);
      expect(st()).toBe('paused');
      shut('letter-note'); timers(1200);
      expect(st()).toBe('running');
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

    const key = (k) => (el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    const press = (el) => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); document.dispatchEvent(new MouseEvent('mouseup')); };
    /** Play pressed with the card beside the text, then `hand` on the page. */
    const beside = (hand) => {
      run();
      act(() => { hook.result.current.stop(); });
      timers(1000);
      part('note-card rail open'); open('letter-note');
      act(() => { hook.result.current.start(); });
      timers(1000);
      expect(st()).toBe('running');
      act(() => { hand(page); });
      expect(st()).toBe('paused');
      timers(1200);
    };
    it.each([
      ['the wheel', (el) => el.firstChild.dispatchEvent(new Event('wheel', { bubbles: true }))],
      ['a key that scrolls', (el) => key('PageDown')(el.firstChild)],
      ['Space on the page itself', key(' ')],
      ['a press on its scrollbar', press],
      ['a finger that scrolls', (el) => ['touchstart', 'touchmove', 'touchend'].forEach((t) => el.firstChild.dispatchEvent(new Event(t, { bubbles: true })))],
    ])('beside a card, %s opens nothing: the run goes on with the card there', (_label, hand) => {
      beside(hand);
      expect(st()).toBe('running');
    });
    it.each([
      ['a click', (el) => { press(el.firstChild); el.firstChild.dispatchEvent(new MouseEvent('click', { bubbles: true })); }],
      ['a tap', (el) => tap(el.firstChild)],
      ['Space', (el) => key(' ')(el.firstChild)],
    ])('beside a card, %s on another number: he reads that note first', (_label, hand) => {
      beside(hand);
      timers(5000);
      expect(st()).toBe('paused');
      shut('letter-note'); timers(1200);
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

    it('a mouse button held is held whatever the wheel does; a Mac tells its lift to its own menu, not to the page', () => {
      run();
      act(() => { page.firstChild.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); page.dispatchEvent(new Event('wheel')); });
      timers(5000);
      expect(st()).toBe('paused');
      act(() => { page.firstChild.dispatchEvent(new Event('contextmenu', { bubbles: true })); });
      timers(1200);
      expect(st()).toBe('running');
      act(() => { for (const type of ['touchstart', 'contextmenu']) page.firstChild.dispatchEvent(new Event(type, { bubbles: true })); });   // a long press
      timers(5000);
      expect(st()).toBe('paused');
      act(() => { page.firstChild.dispatchEvent(new Event('touchend', { bubbles: true })); });
      timers(1200);
      expect(st()).toBe('running');
    });

    it('a lift the guard against double taps stops on its way is heard: the mouse is up', () => {
      run();
      const stopped = new AbortController();
      window.addEventListener('mouseup', (e) => e.stopPropagation(), { capture: true, signal: stopped.signal });
      act(() => { for (const type of ['mousedown', 'mouseup']) page.querySelector('p').dispatchEvent(new MouseEvent(type, { bubbles: true })); });
      stopped.abort();
      timers(1200);
      expect(st()).toBe('running');
    });

    it('a copy made as the words are chosen is no shortcut that opens something: the run is still owed', () => {
      run();
      act(() => { page.querySelector('p').dispatchEvent(new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true })); });
      open('selection-toolbar'); timers(2000);
      shut('selection-toolbar'); timers(1200);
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

    it('a key that scrolls, pressed with the focus still on the pill, is heard on the page it is handed to', () => {
      run();
      page.setAttribute('role', 'main');
      page.getClientRects = () => /** @type {any} */ ([{}]);
      const keys = renderHook(() => useDesktopKeyboard());
      act(() => { part('ascroll-toggle').dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true })); });
      expect(document.activeElement).toBe(page);
      expect(st()).toBe('paused');
      timers(1200);
      expect(st()).toBe('running');
      const words = page.querySelector('p');
      words.tabIndex = 0;
      act(() => { words.focus(); });                          // a number reached with Tab is no hand
      expect(st()).toBe('running');
      keys.unmount();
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

      it('a run that waits after a touch is ended too', () => {
        run();
        tap(page.querySelector('p'));
        expect(leaves()).toBe(false);
        timers(5000);
        expect(st()).toBe('paused');
        expect(leaves()).toBe(true);
      });

      it('an open sheet closes first, and the run goes on after it', () => {
        run();
        open('letter-note');
        expect(leaves()).toBe(true);
        shut('letter-note'); timers(1200);
        expect(st()).toBe('running');
      });

      it('with no run it is Back at once', () => {
        expect(leaves()).toBe(true);
      });
    });

    it('the mouse that gives the page the focus as it is pressed holds it still', () => {
      run();
      page.tabIndex = -1;
      act(() => { page.dispatchEvent(new Event('mousedown')); page.focus(); });
      timers(5000);
      expect(st()).toBe('paused');
      act(() => { document.dispatchEvent(new Event('mouseup')); });
      timers(1200);
      expect(st()).toBe('running');
    });

    it('chosen words dragged with the mouse: their drop is the lift', () => {
      run();
      act(() => { page.querySelector('p').dispatchEvent(new Event('mousedown', { bubbles: true })); });
      timers(3000);
      expect(st()).toBe('paused');
      act(() => { page.querySelector('p').dispatchEvent(new Event('dragend', { bubbles: true })); });
      timers(1200);
      expect(st()).toBe('running');
    });

    it('while the phone\'s share sheet is up the page stands, and goes on once it is gone', async () => {
      run();
      tap(page.querySelector('p'));
      /** @type {any} */ let done;
      Object.defineProperty(navigator, 'share', { value: () => new Promise((yes) => { done = yes; }), configurable: true });
      const shared = shareText('Peace');
      timers(10000);
      expect(st()).toBe('paused');
      await act(async () => { done(); await shared; });
      timers(1200);
      expect(st()).toBe('running');
      const again = shareText('Peace');                      // from the toast, with the page moving
      timers(3000);
      expect(st()).toBe('paused');
      await act(async () => { done(); await again; });
      timers(1200);
      expect(st()).toBe('running');
      delete /** @type {any} */ (navigator).share;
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
      it('and so it does in the recording that reads already, at another place', () => {
        reads('john-3.mp3');
        words(() => startListenFrom({ hlKey: 'x', offset: 0 }));
        expect(st()).toBe('paused');
        act(() => { hook.result.current.start(); });          // his own word for both
        tap(page.querySelector('p')); timers(1200);
        expect(st()).toBe('running');
      });
      it('a voice that reads on as before does not', () => {
        reads('john-3.mp3');
        words(() => {});
        expect(st()).toBe('running');
      });
      it('nor does a song started meanwhile, from its list or put in by "Play next": it moves no page', () => {
        words(() => reads('song.mp3', { queue: [{ url: 'song.mp3', key: 'song:0123456789ab' }], sourceMode: 'custom' }));
        expect(st()).toBe('running');
      });
      it('another recording started meanwhile does', () => {
        reads('john-3.mp3');
        words(() => reads('john-4.mp3'));
        expect(st()).toBe('paused');
      });
    });
  });

  it('unmount removes listeners and destroys the controller', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts());
    act(() => { hook.result.current.start(); });
    expect(document.body.classList.contains('autoscroll-running')).toBe(true);
    hook.unmount();
    expect(document.body.classList.contains('autoscroll-running')).toBe(false);
    // Listeners are gone: touches after unmount throw nothing and move nothing.
    act(() => { el.dispatchEvent(new Event('touchstart')); });
    act(() => { document.dispatchEvent(new Event('touchend')); });
    timers(2000);
  });

  it('ends the page when auto-advance is off', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts({ autoNext: false }));
    act(() => { hook.result.current.start(); });
    timers(100);
    expect(hook.result.current.state).toBe('ended');
    expect(hook.result.current.pauseReason).toBe('end-of-page');
    hook.unmount();
  });

  it('ends at a boundary when there is no page after this one', () => {
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts({ autoNext: true }));
    act(() => { hook.result.current.start(); });
    timers(4400);
    expect(hook.result.current.state).toBe('ended');
    expect(hook.result.current.pauseReason).toBe('boundary');
    hook.unmount();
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

  it('an advance with no page left at fire time turns nothing', () => {
    const onNext = vi.fn();
    const el = makeScrollEl();
    const { hook, ref } = mountHook(el, baseOpts({ autoNext: true, endDwellMs: 1000, turn: onNext }));
    driveToDwell(hook);
    act(() => {
      hook.rerender({ r: ref, o: baseOpts({ autoNext: true }) });
    });
    timers(6000);
    expect(onNext).not.toHaveBeenCalled();
    // The no-op advance still settles and runs again — and with no page
    // after it the second end is a boundary, not another dwell.
    expect(hook.result.current.state).toBe('ended');
    expect(hook.result.current.pauseReason).toBe('boundary');
    hook.unmount();
  });

  it('a throwing advance is traced, and a missing log sink never wedges it', () => {
    const error = vi.fn();
    vi.stubGlobal('DiagnosticLog', { error });
    const onNext = vi.fn(() => { throw new Error('boom'); });
    const el = makeScrollEl();
    const { hook } = mountHook(el, baseOpts({ autoNext: true, endDwellMs: 1000, turn: onNext }));
    driveToDwell(hook);
    timers(4100);
    expect(hook.result.current.state).toBe('ended');
    expect(hook.result.current.pauseReason).toBe('advance-failed');
    expect(error).toHaveBeenCalledWith('autoscroll', expect.stringContaining('advance threw'));
    hook.unmount();

    // No error sink at all: the same failure still lands cleanly.
    vi.stubGlobal('DiagnosticLog', {});
    const second = mountHook(el, baseOpts({ autoNext: true, endDwellMs: 1000, turn: onNext }));
    driveToDwell(second.hook);
    timers(4100);
    expect(second.hook.result.current.state).toBe('ended');
    expect(second.hook.result.current.pauseReason).toBe('advance-failed');
    second.hook.unmount();

    // A throwing sink is swallowed too.
    vi.stubGlobal('DiagnosticLog', { error: () => { throw new Error('log boom'); } });
    const third = mountHook(el, baseOpts({ autoNext: true, endDwellMs: 1000, turn: onNext }));
    driveToDwell(third.hook);
    timers(4100);
    expect(third.hook.result.current.state).toBe('ended');
    expect(third.hook.result.current.pauseReason).toBe('advance-failed');
    third.hook.unmount();
  });
});
