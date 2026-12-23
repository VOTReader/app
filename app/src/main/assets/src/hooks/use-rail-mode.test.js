// @ts-nocheck
/* useRailMode — the one switch for the desktop companion rail. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderHook, act } from '@testing-library/react';
import { useRailMode, RAIL_MIN_WIDTH_PX } from './use-rail-mode.js';

const CSS = readFileSync(resolve(import.meta.dirname, '../../app.css'), 'utf8');

afterEach(() => { vi.unstubAllGlobals(); });

function stubMatchMedia(matches) {
  const listeners = new Set();
  const mql = {
    matches,
    addEventListener: (_t, fn) => listeners.add(fn),
    removeEventListener: (_t, fn) => listeners.delete(fn),
  };
  vi.stubGlobal('matchMedia', vi.fn(() => mql));
  return { mql, fire: () => listeners.forEach((fn) => fn()) };
}

describe('useRailMode', () => {
  it('pins the threshold, and app.css asks for the same one for the note card and What\u2019s new', () => {
    expect(RAIL_MIN_WIDTH_PX).toBe(1420);
    expect(CSS.split('@media (min-width: ' + RAIL_MIN_WIDTH_PX + 'px) {').length - 1).toBe(2);
  });

  it('leaves the panel 280 px of margin at each width where the column is at its widest', () => {
    const col = (/** @type {number} */ min) => Number((CSS.match(new RegExp('@media \\(min-width: ' + min + 'px\\)[^@]*?--col-max: (\\d+)px')) || [])[1]);
    expect((RAIL_MIN_WIDTH_PX - col(1100)) / 2).toBeGreaterThanOrEqual(280);
    expect((1600 - col(1600)) / 2).toBeGreaterThanOrEqual(280);
  });

  it('false without matchMedia (jsdom default) — phones/tests keep bottom sheets', () => {
    const { result } = renderHook(() => useRailMode());
    expect(result.current).toBe(false);
  });

  it('true on a wide viewport; reacts to resize', () => {
    const { mql, fire } = stubMatchMedia(true);
    const { result } = renderHook(() => useRailMode());
    expect(result.current).toBe(true);
    mql.matches = false;
    act(() => fire());
    expect(result.current).toBe(false);
  });

  it('at large text it waits for a wider gutter: two words a line is no note', () => {
    vi.stubGlobal('matchMedia', vi.fn((q) => ({ matches: Number(q.match(/(\d+)px/)[1]) <= 1440, addEventListener() {}, removeEventListener() {} })));
    const { result, rerender } = renderHook(() => useRailMode());
    expect(result.current).toBe(true);
    document.documentElement.classList.add('vot-large-text');
    rerender();
    expect(result.current).toBe(false);
    document.documentElement.classList.remove('vot-large-text');
  });
});
