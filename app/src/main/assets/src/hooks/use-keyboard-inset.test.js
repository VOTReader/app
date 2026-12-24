/* P11 — useKeyboardInset tests. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useKeyboardInset } from './use-keyboard-inset.js';

let _origVV;

function setVV(value) {
  Object.defineProperty(window, 'visualViewport', { value, configurable: true });
}

function mockVV(height) {
  const listeners = {};
  const vv = {
    height,
    addEventListener: (ev, cb) => { (listeners[ev] = listeners[ev] || []).push(cb); },
    removeEventListener: (ev, cb) => { listeners[ev] = (listeners[ev] || []).filter((f) => f !== cb); },
    _fire: (ev) => (listeners[ev] || []).forEach((f) => f()),
    _listeners: listeners,
  };
  setVV(vv);
  return vv;
}

const kh = () => document.documentElement.style.getPropertyValue('--keyboard-height');

beforeEach(() => {
  _origVV = window.visualViewport;
  window.innerHeight = 800;
  document.documentElement.style.removeProperty('--keyboard-height');
});

afterEach(() => {
  setVV(_origVV);
  document.documentElement.style.removeProperty('--keyboard-height');
});

describe('useKeyboardInset', () => {
  it('no-ops (no throw, no var) when visualViewport is unavailable', () => {
    setVV(undefined);
    renderHook(() => useKeyboardInset());
    expect(kh()).toBe('');
  });

  it('sets --keyboard-height to 0px when the keyboard is closed', () => {
    mockVV(800); // no diff
    renderHook(() => useKeyboardInset());
    expect(kh()).toBe('0px');
  });

  it('reflects keyboard height on a resize that exceeds the 80px clamp', () => {
    const vv = mockVV(800);
    renderHook(() => useKeyboardInset());
    vv.height = 500; // keyboard opened → diff 300
    vv._fire('resize');
    expect(kh()).toBe('300px');
  });

  it('subtracts the visual viewport pan, so a panned view does not lift sheets twice (lw1)', () => {
    const vv = mockVV(800);
    renderHook(() => useKeyboardInset());
    vv.height = 355; vv.offsetTop = 152; // keyboard 445px, Chrome panned the view up 152px
    vv._fire('scroll');
    expect(kh()).toBe('293px'); // keyboard top at 152 + 355 = 507 in layout px
    vv.offsetTop = 400;                  // panned almost the whole keyboard: small but not zero
    vv._fire('scroll');
    expect(kh()).toBe('45px');
    vv.offsetTop = 500;                  // panned past it: never negative
    vv._fire('scroll');
    expect(kh()).toBe('0px');
  });

  it('clamps a sub-80px residual diff to 0', () => {
    mockVV(770); // diff 30 < 80
    renderHook(() => useKeyboardInset());
    expect(kh()).toBe('0px');
  });

  it('marks the root kb-up while the keyboard is up, even fully panned, and clears it when it closes', () => {
    const vv = mockVV(800);
    renderHook(() => useKeyboardInset());
    const up = () => document.documentElement.classList.contains('kb-up');
    expect(up()).toBe(false);
    vv.height = 355; vv.offsetTop = 500; vv._fire('scroll');   // open, and panned past: the height reads 0
    expect(kh()).toBe('0px');
    expect(up(), 'the raw diff says the keyboard is open').toBe(true);
    vv.height = 800; vv.offsetTop = 0; vv._fire('resize');
    expect(up()).toBe(false);
  });

  it('a pinch-zoom shrinks the visual viewport too, and is not a keyboard', () => {
    const vv = mockVV(800);
    renderHook(() => useKeyboardInset());
    vv.height = 400; vv.scale = 2; vv._fire('resize');
    expect(document.documentElement.classList.contains('kb-up')).toBe(false);
  });

  it("the APK's keyboard arrives as --inset-bottom, not a smaller viewport: that marks it too", async () => {
    mockVV(800);
    const { unmount } = renderHook(() => useKeyboardInset());
    const root = document.documentElement;
    root.style.setProperty('--inset-bottom', '24.00px');          // the gesture bar alone
    await new Promise((r) => setTimeout(r, 0));
    expect(root.classList.contains('kb-up')).toBe(false);
    root.style.setProperty('--inset-bottom', '312.00px');         // the keyboard joins it
    await new Promise((r) => setTimeout(r, 0));
    expect(root.classList.contains('kb-up')).toBe(true);
    root.style.setProperty('--inset-bottom', '24.00px');
    await new Promise((r) => setTimeout(r, 0));
    expect(root.classList.contains('kb-up')).toBe(false);
    root.style.setProperty('--inset-bottom', '312.00px');
    await new Promise((r) => setTimeout(r, 0));
    unmount();
    expect(root.classList.contains('kb-up'), 'unmount takes the mark away').toBe(false);
    root.style.removeProperty('--inset-bottom');
  });

  describe('the page ends at the keyboard while it is written in', () => {
    const page = () => document.documentElement.style.getPropertyValue('--kb-page');
    const field = (html, sel) => { document.body.innerHTML = html; document.querySelector(sel).focus(); };
    const ENTRY = '<div class="screen-layout"><div class="top-nav"></div><div class="screen-scroll"><textarea></textarea></div></div>';
    afterEach(() => { document.body.innerHTML = ''; });

    it('for a field of the page, until the keyboard goes', () => {
      const vv = mockVV(649); window.innerHeight = 649;
      renderHook(() => useKeyboardInset());
      field(ENTRY, 'textarea');
      vv.height = 355; vv._fire('resize');
      expect(page()).toBe('294px');
      vv.height = 649; vv._fire('resize');
      expect(page(), 'taken off, not 0: a value left on the root costs the next page a restyle').toBe('');
    });
    it('not for a sheet’s field, which lifts its own sheet', () => {
      const vv = mockVV(649); window.innerHeight = 649;
      renderHook(() => useKeyboardInset());
      field(ENTRY + '<div class="sheet"><input></div>', 'input');
      vv.height = 355; vv._fire('resize');
      expect(page()).toBe('');
    });
    it('not on its side, where a bar and a line are all that is left', () => {
      const vv = mockVV(274); window.innerHeight = 274;
      renderHook(() => useKeyboardInset());
      field(ENTRY, 'textarea');
      vv.height = 76; vv._fire('resize');
      expect(page()).toBe('');
    });
    describe('where the browser slides the page up for the line (Safari)', () => {
      const COLUMN = () => /** @type {any} */ (document.querySelector('.screen-scroll'));
      let to;
      beforeEach(() => { vi.useFakeTimers(); });
      afterEach(() => { vi.useRealTimers(); to.mockRestore(); });
      const slide = (takesBack) => {
        const vv = mockVV(649); window.innerHeight = 649;
        to = vi.spyOn(window, 'scrollTo').mockImplementation(() => { if (takesBack()) vv.offsetTop = 0; });
        renderHook(() => useKeyboardInset());
        field(ENTRY, 'textarea');
        COLUMN().scrollTop = 40;
        vv.height = 355; vv.offsetTop = 120; vv._fire('resize');
        return vv;
      };
      it('its slide goes to the column, and the bar is there again', () => {
        const vv = slide(() => true);
        expect(page()).toBe('294px');
        expect(COLUMN().scrollTop, 'the line stands where it stood').toBe(160);
        vi.advanceTimersByTime(200);
        expect(page()).toBe('294px');
        expect(kh()).toBe('294px');
        vv.offsetTop = 60; vv._fire('scroll'); vi.advanceTimersByTime(200);
        expect(COLUMN().scrollTop, 'and again for a line further down').toBe(220);
      });
      it('one that is still sliding is asked again', () => {
        let n = 0;
        slide(() => ++n > 1);
        vi.advanceTimersByTime(400);
        expect(page()).toBe('294px');
        expect(COLUMN().scrollTop).toBe(160);
      });
      it('one that keeps its slide keeps the page’s height too, and is not asked at every keyboard', () => {
        const vv = slide(() => false);
        vi.advanceTimersByTime(1000);
        expect(page()).toBe('');
        expect(COLUMN().scrollTop).toBe(40);
        vv.offsetTop = 0; vv._fire('scroll');
        expect(page(), 'never back and forth while writing').toBe('');
        vv.height = 649; vv._fire('resize');
        const asked = to.mock.calls.length;
        vv.height = 355; vv.offsetTop = 120; vv._fire('resize'); vi.advanceTimersByTime(1000);
        expect(to.mock.calls.length).toBe(asked);
        vv.height = 649; vv.offsetTop = 0; vv._fire('resize');
        vv.height = 355; vv._fire('resize');
        expect(page(), 'a line in the upper half').toBe('294px');
      });
      it('the Scripture Web on its side takes it back too, and leaves the page under it alone', () => {
        const vv = mockVV(649); window.innerHeight = 649;
        to = vi.spyOn(window, 'scrollTo').mockImplementation(() => { vv.offsetTop = 0; vv._fire('scroll'); });
        renderHook(() => useKeyboardInset());
        field('<div class="sw-root sw-rotated"><input></div>', 'input');
        vv.height = 355; vv.offsetTop = 120; vv._fire('resize');
        vi.advanceTimersByTime(200);
        expect(vv.offsetTop).toBe(0);
        expect(kh(), 'the go-to ends at the keyboard').toBe('294px');
        expect(page()).toBe('');
      });
      it('not under a finger, which is moving the page itself', () => {
        const vv = slide(() => true); vi.advanceTimersByTime(200);
        const touch = (type, touches) => document.dispatchEvent(Object.assign(new Event(type), { touches }));
        touch('touchstart', [{}]);
        vv.offsetTop = 50; vv._fire('scroll'); vi.advanceTimersByTime(200);
        expect(vv.offsetTop).toBe(50);
        touch('touchend', []); vi.advanceTimersByTime(200);
        expect(vv.offsetTop).toBe(0);
      });
    });
  });

  it('puts the document back at its top when the keyboard closes, the field still in focus', () => {
    const vv = mockVV(800);
    const to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    renderHook(() => useKeyboardInset());
    document.body.innerHTML = '<textarea></textarea>'; document.querySelector('textarea').focus();
    vv.height = 500; vv.offsetTop = 230; vv._fire('resize');
    expect(to, 'the browser is showing the field').not.toHaveBeenCalled();
    vv.height = 800; vv._fire('resize');                          // Safari: the keyboard went, the page stayed up
    expect(to).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
    to.mockRestore(); document.body.innerHTML = '';
  });

  it('puts the document back when the browser scrolls it, or the page is come back to', () => {
    mockVV(800);
    const to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const { unmount } = renderHook(() => useKeyboardInset());
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    document.dispatchEvent(new Event('scroll'));
    expect(to).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('resize'));
    expect(to).toHaveBeenCalledTimes(3);
    unmount();
    window.dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('scroll'));
    expect(to).toHaveBeenCalledTimes(3);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    to.mockRestore();
  });

  it('removes listeners and resets the var on unmount', () => {
    const vv = mockVV(500); // diff 300
    const { unmount } = renderHook(() => useKeyboardInset());
    expect(kh()).toBe('300px');
    unmount();
    expect(kh()).toBe('0px');
    expect(vv._listeners.resize.length).toBe(0);
    expect(vv._listeners.scroll.length).toBe(0);
  });
});
