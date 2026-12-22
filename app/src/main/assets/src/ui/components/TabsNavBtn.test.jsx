/* TabsNavBtn tests: the old button back (Corbin, 2026-12-21): a little square and the number in an outlined box, with
   the words kept for a screen reader. TabsNavBtn reads TabsContext as a free global (in production _entry-d.js
   Object.assigns it onto window); React is a test global (vitest.setup.js). */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { TabsNavBtn } from './TabsNavBtn.jsx';

const TabsContext = React.createContext(null);
/** @type {any} */ (globalThis).TabsContext = TabsContext;

const renderBtn = (ctxValue) => render(<TabsContext.Provider value={ctxValue}><TabsNavBtn /></TabsContext.Provider>).container;

afterEach(() => { cleanup(); });

describe('TabsNavBtn', () => {
  it('shows the little square and the number, and says the words to a screen reader', () => {
    for (const [n, name] of /** @type {[number, string][]} */ ([[1, 'Open tabs, 1 tab open'], [12, 'Open tabs, 12 tabs open'], [50, 'Open tabs, 50 tabs open']])) {
      const btn = renderBtn({ enabled: true, count: n, onOpen: vi.fn() }).querySelector('.tabs-nav-btn');
      expect(btn.textContent).toBe(String(n));
      expect(btn.querySelector('.tabs-nav-btn-sq rect')).toBeTruthy();
      expect(btn.getAttribute('aria-label')).toBe(name);
      expect(btn.querySelector('.tabs-nav-btn-box').getAttribute('aria-hidden')).toBe('true');
      cleanup();
    }
  });

  it('caps a count past 99 (the limit is 50; kept safe anyway)', () => {
    expect(renderBtn({ enabled: true, count: 120, onOpen: vi.fn() }).querySelector('.tabs-nav-btn-count').textContent).toBe('99+');
  });

  it('draws nothing when tabs are off', () => {
    expect(renderBtn({ enabled: false, count: 3, onOpen: vi.fn() }).querySelector('.tabs-nav-btn')).toBe(null);
  });

  it('opens the switcher', () => {
    const onOpen = vi.fn();
    fireEvent.click(renderBtn({ enabled: true, count: 2, onOpen }).querySelector('.tabs-nav-btn'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
