// @ts-nocheck
/* A finger on the glass: one press is one press, a drag is a drag, and the page moves only as he moves it. */
import 'fake-indexeddb/auto';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { guardDoubleTaps } from './tap-guard.js';
import { createPressDrag } from './press-drag.js';
import { watchReaderScroll } from './reader-hand.js';
import { phoneTextScale } from './phone-text-scale.js';
import { showToast, hideToast, showUndoToast, offerMs, _resetToasts } from './toast.js';
import { TourController as T } from './tour-controller.js';
import { TourDoneFlagStore } from '../stores/app-flag-stores.js';

describe('a second press', () => {
  const origGetSelection = window.getSelection;
  afterEach(() => {
    window.getSelection = origGetSelection;
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  describe('guardDoubleTaps', () => {
    /** @type {() => void} */ let off;
    /** @type {any} */ let there;   // what lies under the first press by now
    const acts = vi.fn();
    beforeEach(() => {
      vi.useFakeTimers();
      acts.mockClear();
      off = guardDoubleTaps();
      document.elementFromPoint = () => there;
    });
    afterEach(() => { off(); delete /** @type {any} */ (document).elementFromPoint; });

    const HEARD = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click'];
    /** @param {string} html @returns {any} a control on the page, now under the finger */
    const put = (html) => {
      document.body.insertAdjacentHTML('beforeend', html);
      there = document.body.lastElementChild;
      HEARD.forEach((type) => there.addEventListener(type, (/** @type {any} */ e) => acts(type, e.currentTarget)));
      return there;
    };
    /** The browser says when the finger did it, however late the page is told. */
    const press = (/** @type {any} */ el, x = 100, y = 700, detail = 1, when = performance.now()) => HEARD.forEach((type) => {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, detail: type === 'click' ? detail : 0 });
      Object.defineProperty(e, 'timeStamp', { value: when });
      el.dispatchEvent(e);
    });
    const clicks = () => acts.mock.calls.filter(([type]) => type === 'click').length;

    it.each([
      ['another page\u2019s row', '<button class="book">Genesis</button>', '<button class="chapter">Genesis 2</button>'],
      ['the next of a list of the same kind', '<button class="row">Psalm 117</button>', '<button class="row">Psalm 118</button>'],
      ['the next of a list that has the same name', '<button class="row" data-place="r1">Pause John</button>', '<button class="row" data-place="r2">Pause John</button>'],
      ['the answer to its own question', '<button class="is-small" aria-label="Delete link">Delete</button>', '<button class="is-danger">Yes, delete</button>'],
      ['the words under a sheet that closed', '<button aria-label="yellow"></button>', '<p>For God so <mark>loved</mark> the world</p>'],
      ['the verse that slid up where a heading was', '<div role="heading">The New Birth</div>', '<p>There was a man of the Pharisees</p>'],
    ])('a second press on %s does nothing, from its first event on', (_what, was, now) => {
      const first = put(was);
      press(first);
      first.remove();
      const next = put(now);
      acts.mockClear();
      vi.advanceTimersByTime(180);
      press(next, 104, 690);
      expect(acts).not.toHaveBeenCalled();
    });

    it.each([
      ['the same button', '<button>+</button>', null],
      ['the bar\u2019s arrow, drawn anew', '<button class="arrow" aria-label="Next chapter"></button>', '<button class="arrow" aria-label="Next chapter"></button>'],
      ['Back, on the page behind', '<button class="pill" aria-label="Back to Psalm 3"></button>', '<button class="bar" aria-label="Back"></button>'],
    ])('%s may be pressed as fast as one likes', (_what, was, now) => {
      const first = put(was);
      press(first);
      const next = now ? put(now) : first;
      for (let i = 0; i < 3; i++) { vi.advanceTimersByTime(90); press(next); }
      expect(clicks()).toBe(4);
    });

    it('a press made while a slow phone still draws the page is no press on that page, however late it is told', () => {
      const first = put('<button>Read John 1</button>');
      press(first);
      first.remove();
      const listen = put('<button>Listen</button>'), made = performance.now() + 600;
      acts.mockClear();
      vi.setSystemTime(Date.now() + 900);   // no timer has run: the page is only now drawn
      press(listen, 100, 700, 1, made);
      expect(acts).not.toHaveBeenCalled();
      vi.advanceTimersByTime(421);
      press(listen);
      expect(clicks()).toBe(1);
    });

    it('a press elsewhere, later, by a key, or beside a button that still stands is its own', () => {
      const first = put('<button>Genesis</button>');
      press(first);
      vi.advanceTimersByTime(1);
      const next = put('<button>Genesis 2</button>');
      press(next, 100, 300);
      expect(clicks(), 'elsewhere').toBe(2);
      there = first; press(first);
      there = first; press(next, 110, 700);
      expect(clicks(), 'its neighbor').toBe(4);
      there = next; press(next, 100, 700, 0);
      expect(clicks(), 'a key').toBe(5);
      vi.advanceTimersByTime(422);
      there = null; press(next);
      expect(clicks(), 'later').toBe(6);
    });
  });
});

describe('a drag', () => {
  let ctl;
  let onCommit, onAbortDrag, trace;

  const firePointer = (type, init) => {
    const e = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(e, { pointerId: 1, isPrimary: true, clientX: 50, clientY: 200, ...init });
    document.dispatchEvent(e);
  };

  const fireTouchStart = (touches) => {
    const e = new Event('touchstart', { bubbles: true, cancelable: true });
    /** @type {any} */ (e).touches = touches;
    document.dispatchEvent(e);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    onCommit = vi.fn();
    onAbortDrag = vi.fn();
    trace = vi.fn();
    ctl = createPressDrag({ holdMs: 0, trace, onCommit, onAbortDrag });
  });

  afterEach(() => {
    ctl.destroy();
    vi.useRealTimers();
  });

  describe('createPressDrag — zombie watchdog', () => {
    it('a dead stream (silent >2.5s) is healed at the next unrelated touchstart — the drag COMMITS', () => {
      ctl.start(0, 50, 200, 1);
      firePointer('pointermove', { clientX: 50, clientY: 260 });
      expect(ctl.isDragging()).toBe(true);

      // The stream dies silently: no more events for 3s. The user then
      // touches elsewhere to scroll.
      vi.advanceTimersByTime(3000);
      fireTouchStart([{ clientX: 200, clientY: 600 }]);

      expect(ctl.isDragging()).toBe(false);
      expect(onCommit).toHaveBeenCalledTimes(1); // positioned work is kept
      expect(trace).toHaveBeenCalledWith(expect.stringContaining('zombie'));
    });
  });

  /* Lifecycle pins (votreader-tests-7 item 3): the branches the watchdog
     suite above never reaches — defaults, glow/engage/dragmove/up/cancel,
     pre-drag drift, click suppression, landing, pointer capture, throwing
     host callbacks, and the watchdog's remaining sides. Same harness:
     jsdom + fake timers (Date.now faked with them). */
  describe('createPressDrag — lifecycle', () => {
    const made = [];
    const make = (cfg) => {
      const c = createPressDrag(cfg);
      made.push(c);
      return c;
    };
    afterEach(() => {
      while (made.length) made.pop().destroy();
    });

    it('full drag: engage → dragmove → pointerup commits; suppressed while dragging and 300ms after', () => {
      const onGlow = vi.fn();
      const onGlowClear = vi.fn();
      const onEngage = vi.fn();
      const onDragMove = vi.fn();
      const onCommit = vi.fn();
      const onAbortDrag = vi.fn();
      const c = make({ holdMs: 300, glowMs: 100, onGlow, onGlowClear, onEngage, onDragMove, onCommit, onAbortDrag, trace });
      c.start(2, 50, 200, 1);
      vi.advanceTimersByTime(100);
      expect(onGlow).toHaveBeenCalledWith(2);
      vi.advanceTimersByTime(200);
      expect(onEngage).toHaveBeenCalledTimes(1);
      expect(onGlowClear).toHaveBeenCalled();
      expect(c.isDragging()).toBe(true);
      expect(c.suppressed()).toBe(true);
      firePointer('pointermove', { clientX: 60, clientY: 240 });
      expect(onDragMove).toHaveBeenCalledWith(expect.anything(), 60, 240);
      firePointer('pointerup');
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onAbortDrag).not.toHaveBeenCalled();
      expect(c.isDragging()).toBe(false);
      expect(c.suppressed()).toBe(true); // 300ms post-drag window
      vi.advanceTimersByTime(301);
      expect(c.suppressed()).toBe(false);
    });

    it('pre-drag drift in Y ends the press too (it was a scroll)', () => {
      const onGlowClear = vi.fn();
      const c = make({ holdMs: 1380, driftPx: 10, onGlowClear, onCommit, onAbortDrag });
      c.start(0, 50, 200, 1);
      firePointer('pointermove', { clientX: 50, clientY: 215 });
      expect(onGlowClear).toHaveBeenCalledTimes(1);
      expect(onCommit).not.toHaveBeenCalled();
      expect(onAbortDrag).not.toHaveBeenCalled();
    });

    it('pointercancel pre-drag is a plain scroll takeover: no commit, no trace', () => {
      const c = make({ holdMs: 1380, trace, onCommit, onAbortDrag });
      c.start(0, 50, 200, 1);
      firePointer('pointercancel');
      expect(onCommit).not.toHaveBeenCalled();
      expect(onAbortDrag).not.toHaveBeenCalled();
      expect(trace).not.toHaveBeenCalled();
      expect(c.isDragging()).toBe(false);
    });
  });
});

describe('his scrolling', () => {
  let now;
  let page;
  const scroller = () => {
    const el = document.createElement('div');
    el.className = 'screen-scroll';
    document.body.appendChild(el);
    return el;
  };
  beforeEach(() => {
    now = 1_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    page = scroller();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  describe('watchReaderScroll', () => {
    it('a scroll the reader\'s hand moved is reported; a scroll with no hand near it is not', () => {
      const seen = vi.fn();
      const stop = watchReaderScroll(null, seen);
      fireEvent.scroll(page);                                  // the search jump, a restore
      expect(seen).not.toHaveBeenCalled();
      fireEvent.touchMove(page); now += 200; fireEvent.scroll(page);
      expect(seen).toHaveBeenCalledTimes(1);
      stop();
    });
  });
});

describe("the phone's text size", () => {
  /** A window with only what each route reads. */
  const win = (o = {}) => ({ document, getComputedStyle: window.getComputedStyle.bind(window), ...o });

  describe('phoneTextScale: where each build reads it', () => {
    afterEach(() => { document.getElementById('vot-phone-scale-probe')?.remove(); });

    it('the Android app asks the native side (Configuration.fontScale)', () => {
      expect(phoneTextScale(win({ AndroidBridge: { getFontScale: () => 1.3 } }))).toBe(1.3);
      expect(phoneTextScale(win({ AndroidBridge: { getFontScale: () => '2.0' } }))).toBe(2);
    });
  });
});

describe('a toast', () => {
  afterEach(() => _resetToasts());

  describe('toast — an offer waits for the one who has to step to it (access, 12-23)', () => {
    const during = (/** @type {any} */ e) => vi.stubGlobal('event', { isTrusted: true, detail: 0, ...e });
    afterEach(() => vi.unstubAllGlobals());

    it('5 s after a finger, 20 s after a key or a screen reader’s press', () => {
      during({ type: 'click', detail: 1 });
      expect(offerMs(5000)).toBe(5000);
      during({ type: 'pointerup' });
      expect(offerMs(5000), 'a swipe').toBe(5000);
      during({ type: 'click' });
      expect(offerMs(5000)).toBe(20000);
      during({ type: 'keydown' });
      expect(offerMs(5000)).toBe(20000);
      expect(offerMs(0), 'one that stays, stays').toBe(0);
    });
  });

  describe('toast — SEC-2 (text via textContent is injection-safe)', () => {
    it('opts.text sets textContent — a markup/script string is NOT parsed as HTML', () => {
      showToast({ id: 'vot-toast-test', text: '<img src=x onerror="globalThis.__xss=1"> & <b>bold</b>', durationMs: 0 });
      const el = document.getElementById('vot-toast-test');
      expect(el).toBeTruthy();
      // textContent path → no child elements are created from the string
      expect(el.querySelector('img')).toBe(null);
      expect(el.querySelector('b')).toBe(null);
      // and the raw string is shown verbatim as text
      expect(el.textContent).toContain('<img src=x');
      expect(el.textContent).toContain('<b>bold</b>');
      expect(globalThis.__xss).toBeUndefined();
    });
  });

  describe('toast — lifecycle', () => {
    it('reuses the element by id (no duplicate nodes on re-show)', () => {
      showToast({ id: 'vot-toast-test', text: 'a', durationMs: 0 });
      showToast({ id: 'vot-toast-test', text: 'b', durationMs: 0 });
      expect(document.querySelectorAll('#vot-toast-test').length).toBe(1);
      expect(document.getElementById('vot-toast-test').textContent).toBe('b');
    });
  });

  /* W55 (sweep 2026-10-13): hideToast only drops .show, so a faded action toast kept its live controls. The
     CSS (.vot-toast-action:not(.show)) stops the pointer; these stop the keyboard and the caller's own
     wiring (the update toast IS its button, so its listeners must go when it fades). */
  describe('toast — a hidden toast is no target (W55)', () => {
    it('hiding disables the buttons inside; the next show brings fresh, live ones', () => {
      showToast({ id: 'vot-toast-test', className: 'vot-toast vot-toast-action', html: 'Msg <button type="button">Go</button>', durationMs: 0 });
      const el = document.getElementById('vot-toast-test');
      expect(el.querySelector('button').disabled).toBe(false);
      hideToast('vot-toast-test');
      expect(el.querySelector('button').disabled, 'a faded button is out of Tab order and takes no Enter').toBe(true);
      showToast({ id: 'vot-toast-test', className: 'vot-toast vot-toast-action', html: 'Msg <button type="button">Go</button>', durationMs: 0 });
      expect(el.querySelector('button').disabled).toBe(false);
    });
  });

  /* tests-9 item 7 — the restack, the undo toast, and the quiet paths. */
  describe('toast — stacking, the undo toast, and the quiet paths', () => {
    it('an undo toast hides the other toasts and its button puts things back', () => {
      const onUndo = vi.fn();
      showToast({ id: 'vot-toast-other', className: 'vot-toast', text: 'other', durationMs: 0 });
      showUndoToast('vot-toast-undo', 'Stopped', onUndo);
      expect(document.getElementById('vot-toast-other').classList.contains('show')).toBe(false);
      const el = document.getElementById('vot-toast-undo');
      expect(el.classList.contains('show')).toBe(true);
      const btn = el.querySelector('.vot-undo-btn');
      expect(btn.textContent).toBe('Undo');
      btn.click();
      expect(onUndo).toHaveBeenCalledTimes(1);
      expect(el.classList.contains('show')).toBe(false);
    });

    it('Undo pressed by key gives the focus back to the verse he marked, and the verse comes back on screen', () => {
      vi.useFakeTimers();
      document.body.insertAdjacentHTML('beforeend', '<span id="verse" tabindex="-1">15</span>');
      const verse = document.getElementById('verse'), undo = () => /** @type {HTMLElement} */ (document.querySelector('.vot-undo-btn'));
      verse.scrollIntoView = vi.fn(); verse.focus();
      showUndoToast('vot-toast-undo', 'Highlighted', () => {});
      vi.advanceTimersByTime(1000);
      undo().focus(); undo().click();
      expect(document.activeElement).toBe(verse);
      expect(verse.scrollIntoView).toHaveBeenCalledTimes(1);
      verse.remove(); vi.useRealTimers();
    });
  });
});

describe('the tour', () => {
  /** @type {any} */ let nav; /** @type {any} */ let log;
  beforeEach(() => {
    T._resetForTests();
    TourDoneFlagStore._resetForTests({ forceLoaded: true });
    log = [];
    nav = { home: () => log.push('home'), letter: () => log.push('letter'), listen: () => log.push('listen'), hold: () => { log.push('hold'); return (/** @type {boolean} */ stay) => log.push(stay ? 'stays' : 'back where he was'); } };
    T.attachNav(nav);
  });
  const id = () => T.getState().step.id;

  describe('TourController', () => {
    it('holds the reader\'s place before it opens a page of its own, and always begins at the first stop', () => {
      T.start();
      expect(log).toEqual(['hold', 'home']);
      expect(T.getState()).toMatchObject({ active: true, index: 0 });
      T.next(); T.skip(); T.start();
      expect(id()).toBe('read');
    });

    it('Skip at any stop puts him back once, and remembers only that the tour was seen', () => {
      for (let at = 0; at < T.count(); at++) {
        log.length = 0;
        T.start();
        for (let i = 0; i < at; i++) T.next();
        T.skip(); T.skip();
        expect(log.filter((/** @type {string} */ x) => x === 'back where he was')).toHaveLength(1);
        expect(log[log.length - 1]).toBe('back where he was');
      }
      expect(TourDoneFlagStore.is()).toBe(true);
    });

    it('is over before the pages go back, so what may not write during the tour sees the reader\'s own page', () => {
      /** @type {boolean | null} */ let during = null;
      T.attachNav({ ...nav, hold: () => () => { during = T.getState().active; } });
      T.start(); T.skip();
      expect(during).toBe(false);
    });
  });
});
