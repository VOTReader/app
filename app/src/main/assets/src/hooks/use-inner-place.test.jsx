// @ts-nocheck
/* A page inside a screen (a page of Settings, an open notebook) opens at its top, and Back finds the row that opened it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { setReadingHost } from '../utils/reading-list.js';
import { _forgetViewsForTests, keepView, viewOf } from '../utils/tab-view.js';
import { useInnerPlace } from './use-inner-place.js';

let tab, col, tops;
const at = (y) => { col.scrollTop = y; };
function Screen({ page }) { useInnerPlace('settings', page); return <p>{page || 'first'}</p>; }

beforeEach(() => {
  vi.useFakeTimers(); _forgetViewsForTests();
  tab = { id: 't1', screen: 'settings' };
  setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...(typeof p === 'function' ? p(tab) : p) }; } });
  // the column, with its rows laid out by hand: row n of a page at tops[n]
  tops = { Reading: 0, 'Your data': 300 };
  col = document.createElement('div');
  for (const name of Object.keys(tops)) {
    const row = document.createElement('div');
    row.setAttribute('data-place', name);
    row.getBoundingClientRect = () => ({ top: tops[name] - col.scrollTop, bottom: tops[name] + 100 - col.scrollTop, width: 300, height: 100 });
    col.appendChild(row);
  }
  col.getBoundingClientRect = () => ({ top: 0, bottom: 600, width: 300, height: 600 });
  globalThis.__scrollEl = col;
});
afterEach(() => { cleanup(); delete globalThis.__scrollEl; setReadingHost(null); vi.useRealTimers(); });

describe('useInnerPlace', () => {
  it('a page opened starts at its top; Back finds the first page where it was', () => {
    const r = render(<Screen page="" />);
    at(320);
    r.rerender(<Screen page="data" />);
    expect(col.scrollTop).toBe(0);
    at(90);
    r.rerender(<Screen page="" />);
    expect(col.scrollTop).toBe(320);
    expect(viewOf('settings/under')).toBe(null);
  });

  it('two pages deep, each finds its own', () => {
    const r = render(<Screen page="" />);
    at(320); r.rerender(<Screen page="reading" />);
    at(150); r.rerender(<Screen page="autoscroll" />);
    expect(col.scrollTop).toBe(0);
    r.rerender(<Screen page="reading" />);
    expect(col.scrollTop).toBe(150);
    r.rerender(<Screen page="" />);
    expect(col.scrollTop).toBe(320);
  });

  it('goes by the row, when what is above it changed meanwhile', () => {
    const r = render(<Screen page="" />);
    at(320); r.rerender(<Screen page="look" />);
    tops['Your data'] = 420;   // the text is larger now
    r.rerender(<Screen page="" />);
    expect(col.scrollTop).toBe(440);
  });

  it('Back finds it after a reload too, and not once the screen was opened anew', () => {
    const r = render(<Screen page="" />);
    at(320); r.rerender(<Screen page="data" />);
    vi.advanceTimersByTime(400);
    cleanup(); _forgetViewsForTests(); tab = JSON.parse(JSON.stringify(tab)); at(0);
    const again = render(<Screen page="data" />);
    expect(col.scrollTop).toBe(0);   // the page on show has the screen's own place: not this hook's
    again.rerender(<Screen page="" />);
    expect(col.scrollTop).toBe(320);
    again.rerender(<Screen page="data" />);
    keepView('settings', null);
    expect(viewOf('settings/under')).toBe(null);
  });
});
