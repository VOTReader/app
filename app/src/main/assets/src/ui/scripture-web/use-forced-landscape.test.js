// @ts-nocheck — document.fullscreenElement / visibilityState and the React global are stubbed per test
// The browser's fullscreen exit is the way out of the web (the hub's seam walk F4, 2026-10-22):
// Chrome on a phone spends the first Back on leaving fullscreen, and the web stayed up in a
// cramped strip under the browser's bars.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import * as React from 'react';
import { useForcedLandscape, wantsRotation } from './use-forced-landscape.js';
import { EXIT_SETTLE_MS } from '../../hooks/use-fullscreen-exit.js';

let full = null;
let shown = 'visible';
const set = (el) => { full = el; document.dispatchEvent(new Event('fullscreenchange')); };

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.React = React;
  full = null; shown = 'visible';
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => full });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => shown });
  set(null);   // the case before may have gone in full screen
});
afterEach(() => {
  vi.useRealTimers();
  delete document.fullscreenElement;
  delete document.visibilityState;
});

const mount = () => {
  const onLeave = vi.fn();
  const hook = renderHook(() => useForcedLandscape(() => {}, onLeave));
  return { onLeave, ...hook };
};

describe('useForcedLandscape: the browser leaving fullscreen leaves the web', () => {
  it('an exit after the web went fullscreen leaves, once the page is seen still shown', () => {
    const { onLeave } = mount();
    set(document.documentElement);
    set(null);
    expect(onLeave).not.toHaveBeenCalled();
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('leaving the app (the page hidden) is not leaving the web', () => {
    const { onLeave } = mount();
    set(document.documentElement);
    set(null);
    shown = 'hidden';
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('a change that is not an exit (fullscreen refused, or only entered) does nothing', () => {
    const { onLeave } = mount();
    set(null);
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    set(document.documentElement);
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('the web going away first (its own Back ends fullscreen on unmount) fires nothing', () => {
    const { onLeave, unmount } = mount();
    set(document.documentElement);
    unmount();
    set(null);
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('the web in the tab looked at next is not left by the end of the first one\'s fullscreen, only by that of its own', () => {
    const first = mount();
    set(document.documentElement);
    first.unmount();
    const { onLeave } = mount();   // Safari has the first one's end still to do, and refuses this one's asking
    set(null);
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).not.toHaveBeenCalled();
    set(document.documentElement);
    set(null);
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('a web opened out of a letter read in fullscreen is left by its end', () => {
    full = document.documentElement;
    const { onLeave } = mount();
    set(null);
    vi.advanceTimersByTime(EXIT_SETTLE_MS);
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('a web that is still up after it asks for fullscreen again at the next tap on the picture, once', () => {
    const ask = vi.fn();
    globalThis.PlatformBridge = { setImmersiveMode: ask };
    document.body.innerHTML = '<div class="sw-root"><canvas class="sw-canvas"></canvas><button>Back</button></div>';
    const tap = (sel) => document.querySelector(sel).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    try {
      mount();
      expect(ask.mock.calls).toEqual([[true]]);
      set(document.documentElement);
      tap('canvas');
      expect(ask).toHaveBeenCalledTimes(1);   // in fullscreen a tap asks for nothing
      set(null);
      vi.advanceTimersByTime(EXIT_SETTLE_MS);
      tap('button');                          // it may leave the web: fullscreen would come up over the page after it
      expect(ask).toHaveBeenCalledTimes(1);
      tap('canvas');
      expect(ask.mock.calls).toEqual([[true], [true]]);
      tap('canvas');                          // refused, or on its way: not asked at every tap
      expect(ask).toHaveBeenCalledTimes(2);
    } finally { delete globalThis.PlatformBridge; document.body.innerHTML = ''; }
  });
});

describe('wantsRotation: only a phone lays the web on its side', () => {
  const put = (o, k, v) => Object.defineProperty(o, k, { configurable: true, writable: true, value: v });
  const at = (w, h, sw, sh) => {
    put(window, 'innerWidth', w); put(window, 'innerHeight', h);
    put(window.screen, 'width', sw); put(window.screen, 'height', sh);
    return wantsRotation();
  };
  const was = { w: window.innerWidth, h: window.innerHeight, mm: window.matchMedia };
  beforeEach(() => { put(window, 'matchMedia', () => ({ matches: true })); });
  afterEach(() => { at(was.w, was.h, 0, 0); put(window, 'matchMedia', was.mm); });

  it('a phone held upright does, one on its side does not', () => {
    expect(at(390, 664, 390, 844)).toBe(true);
    expect(at(844, 390, 390, 844)).toBe(false);
  });

  it('an iPad does not, nor the narrow window it gives the app beside another', () => {
    expect(at(820, 1106, 820, 1180)).toBe(false);
    for (const w of [320, 375, 507]) expect(at(w, 1106, 820, 1180)).toBe(false);
  });
});
