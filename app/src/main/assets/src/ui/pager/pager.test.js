// @vitest-environment jsdom
/* Turning a page with a finger, with no React and no layout: when a swipe turns it, what quick taps and a second swipe make of it, and what leaves it alone. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { releaseTo } from './page-motion.js';
import { openWindow, follow, mounted, turned, newId } from './page-window.js';
import { createPageEngine } from './page-engine.js';

const W = 400;

describe('page-motion', () => {
  it('Corbin\'s rule: a flick from a tenth of the width, never while moving back, else past the half', () => {
    const go = (/** @type {number} */ drag, /** @type {number} */ v) => releaseTo({ drag, off: drag, v, width: W });
    expect(go(-50, -0.8)).toBe(1); expect(go(50, 0.8)).toBe(-1); expect(go(-30, -2)).toBe(0); expect(go(-150, -0.3)).toBe(0); expect(go(-210, 0)).toBe(1); expect(go(-260, 0.3)).toBe(0); expect(go(210, 0)).toBe(-1);
  });
});

describe('page-window', () => {
  const pg = (/** @type {string} */ k) => ({ id: newId(), key: k, slot: 0, page: /** @type {any} */ ({ k }) });
  it('the app catching up with an earlier turn of a quick run starts nothing anew; going elsewhere does', () => {
    let w = openWindow(/** @type {any} */ ({}), 'a', 'e'); w = turned(mounted(w, { ...pg('b'), slot: 1 }), 1, 'b'); w = turned(mounted(w, { ...pg('c'), slot: 2 }), 2, 'c');
    w = follow(w, /** @type {any} */ ({}), 'b', 'e'); expect(w.at).toBe(2); expect(w.sent).toEqual(['c']);
    const x = follow(w, /** @type {any} */ ({}), 'x', 'e'); expect(x.pages).toHaveLength(1); expect(x.at).toBe(0);
    expect(follow(w, /** @type {any} */ ({}), 'c', 'another tab').pages).toHaveLength(1);
  });
});

describe('page-engine', () => {
  /** @type {any} */ let strip; /** @type {any} */ let io; /** @type {any} */ let eng; let clock = 0; const last = 5;
  /** The strip's place in widths, as a reader sees it. */
  const seen = () => { const a = strip.anims[strip.anims.length - 1]; if (a && !a.gone) return a.x() / W; const m = /translate3d\((-?[\d.]+)(px|%)/.exec(strip.style.transform) || ['', '0', '%']; return m[2] === 'px' ? +m[1] / W : +m[1] / 100; };
  const pass = (/** @type {number} */ ms) => { for (let t = 0; t < ms; t += 4) { clock += 4; vi.advanceTimersByTime(4); for (const a of [...strip.anims]) if (!a.gone && clock - a.at >= a.ms && a.onfinish) { const f = a.onfinish; f(); } } };
  const ev = (/** @type {number} */ x, /** @type {number} */ y, o = {}) => ({ touches: [{ identifier: 7, clientX: x, clientY: y }], changedTouches: [{ identifier: 7, clientX: x, clientY: y }], timeStamp: clock, cancelable: true, preventDefault: vi.fn(), target: strip, ...o });
  const swipe = (/** @type {number} */ x0, /** @type {number} */ x1, /** @type {number} */ ms) => { eng.start(ev(x0, 300)); const n = Math.round(ms / 8); for (let i = 1; i <= n; i++) { pass(8); eng.move(ev(x0 + (x1 - x0) * i / n, 300)); } eng.end(ev(x1, 300)); };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] }); clock = 0;
    strip = document.createElement('div'); strip.anims = [];
    strip.animate = (/** @type {any[]} */ k, /** @type {any} */ o) => { const px = k.map((f) => +/\((-?[\d.e-]+)px/.exec(f.transform)[1]); const a = { at: clock, ms: o.duration, gone: false, onfinish: null, startTime: null, get currentTime() { return clock - a.at; }, x: () => { const p = Math.min(1, (clock - a.at) / a.ms) * (px.length - 1); const i = Math.floor(p); return px[i] + ((px[i + 1] ?? px[i]) - px[i]) * (p - i); }, cancel() { a.gone = true; } }; strip.anims.push(a); return a; };
    io = { strip: () => strip, width: () => W, mount: vi.fn((s) => s >= 0 && s <= last), turned: vi.fn(), rested: vi.fn(), instant: () => false, selecting: () => false };
    eng = createPageEngine(io);
  });
  afterEach(() => { eng.dispose(); vi.useRealTimers(); });
  it('quick taps are one movement, and the app hears where it ends', () => {
    let at = 0; for (let i = 0; i < 5; i++) { eng.turn('next'); for (let t = 0; t < 60; t += 8) { pass(8); const x = seen(); expect(x).toBeLessThanOrEqual(at + 1e-6); expect(at - x).toBeLessThan(0.35); at = x; } }
    pass(400); expect(seen()).toBe(-5); expect(io.turned).toHaveBeenLastCalledWith(5, false); expect(eng.turn('next')).toBe(false);
  });
  it('a swipe follows the finger with no hop and turns the page', () => {
    eng.start(ev(320, 300)); pass(8); eng.move(ev(308, 300)); expect(seen()).toBe(0); pass(8); eng.move(ev(290, 300)); expect(seen() * W).toBeCloseTo(-18);
    eng.end(ev(290, 300)); pass(400); expect(seen()).toBe(0);   // let go early: back
    swipe(320, 150, 120); pass(400); expect(seen()).toBe(-1); expect(io.turned).toHaveBeenCalledTimes(1);
  });
  it('a second swipe during the slide goes on from there and turns the next page too; the other way takes it back', () => {
    swipe(320, 150, 90); pass(60); const mid = seen(); expect(mid).toBeGreaterThan(-1);
    eng.start(ev(320, 300)); pass(8); eng.move(ev(300, 300)); expect(Math.abs(seen() - mid)).toBeLessThan(0.12);
    for (const x of [270, 230, 190]) { pass(8); eng.move(ev(x, 300)); } eng.end(ev(190, 300)); pass(400); expect(seen()).toBe(-2);
    eng.turn('next'); pass(60); swipe(100, 260, 60); pass(400); expect(seen()).toBe(-2); expect(io.turned).toHaveBeenLastCalledWith(2, false);
  });
  it('reading comes first: a slanted move is never taken, whatever the finger does after', () => {
    eng.start(ev(300, 300)); eng.move(ev(290, 292)); eng.move(ev(150, 280)); expect(strip.style.transform).toBe('');
  });
  it('a swipe while the page still glides turns it, though Chrome lets none of its moves be cancelled', () => {
    const fixed = { cancelable: false }; eng.start(ev(320, 300, fixed)); let e;
    for (const x of [300, 260, 210, 160]) { pass(8); e = ev(x, 300, fixed); eng.move(e); expect(e.preventDefault).not.toHaveBeenCalled(); }
    eng.end(ev(160, 300, fixed)); pass(400); expect(seen()).toBe(-1); expect(io.turned).toHaveBeenCalledTimes(1);
  });
  it('at the screen\'s edge the page waits, and the system\'s Back finds it still', () => {
    eng.start(ev(6, 300)); const e = ev(18, 300); eng.move(e); expect(e.preventDefault).toHaveBeenCalled(); expect(strip.style.transform).toBe(''); eng.cancel(ev(18, 300)); expect(strip.anims).toHaveLength(0);
  });
  it('with words selected, or nothing beyond, the page gives and stays', () => {
    io.selecting = () => true; swipe(320, 60, 80); expect(io.turned).not.toHaveBeenCalled(); pass(400); expect(seen()).toBe(0);
    io.selecting = () => false; swipe(80, 380, 80); expect(io.turned).not.toHaveBeenCalled(); pass(400); expect(seen()).toBe(0);
  });
  it('a finger whose end never came does not hold the strip', () => {
    eng.start(ev(320, 300)); pass(8); eng.move(ev(300, 300)); eng.move(ev(200, 300)); pass(16000); expect(eng.still()).toBe(true); expect([0, -1]).toContain(seen());
  });
  it('no frames (a hidden tab): the turn still happens', () => { vi.stubGlobal('requestAnimationFrame', () => 0); eng.turn('next'); pass(120); expect(io.turned).toHaveBeenCalledWith(1, false); vi.unstubAllGlobals(); });
});
