/* TabsNavBtn tests — UX5 first-use coachmark.
   ──────────────────────────────────────────
   TabsNavBtn reads TabsContext as a free global (in production _entry-d.js
   Object.assigns it onto window). We provide a context object + its Provider
   and drive the localStorage-backed one-time hint. React is a test global
   (vitest.setup.js).
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { TabsNavBtn } from './TabsNavBtn.jsx';

const TabsContext = React.createContext(null);
/** @type {any} */ (globalThis).TabsContext = TabsContext;

function renderBtn(ctxValue) {
  return render(
    <TabsContext.Provider value={ctxValue}>
      <TabsNavBtn />
    </TabsContext.Provider>
  );
}

beforeEach(() => {
  try { localStorage.clear(); } catch (_e) { /* jsdom always has it */ }
});
afterEach(() => { cleanup(); });

/* Walk #4 (batch C, 2026-11-28): a bare "1" in a box read as a badge, a page or a count. The button says what it
   is in words ("1 tab", "12 tabs"), always shown (it is the only door to New tab), and its accessible name keeps
   the "Open tabs" lead the walks find it by while containing the words a reader sees (label in name). */
describe('TabsNavBtn — worded count (walk #4)', () => {
  const words = (n) => {
    const { container } = renderBtn({ enabled: true, count: n, onOpen: vi.fn() });
    const btn = container.querySelector('.tabs-nav-btn');
    const out = { text: btn.querySelector('.tabs-nav-btn-count').textContent, name: btn.getAttribute('aria-label') };
    cleanup();
    return out;
  };

  it('says "1 tab" with one tab open, and still draws the button', () => {
    expect(words(1)).toEqual({ text: '1 tab', name: 'Open tabs, 1 tab open' });
  });

  it('says "N tabs" up to the 50-tab limit', () => {
    expect(words(12)).toEqual({ text: '12 tabs', name: 'Open tabs, 12 tabs open' });
    expect(words(50)).toEqual({ text: '50 tabs', name: 'Open tabs, 50 tabs open' });
  });

  it('caps a count past 99 at "99+ tabs" (the limit is 50; kept safe anyway)', () => {
    expect(words(120)).toEqual({ text: '99+ tabs', name: 'Open tabs, 99+ tabs open' });
  });
});

describe('TabsNavBtn — UX5 first-use hint', () => {
  it('renders nothing when tabs are disabled', () => {
    const { container } = renderBtn({ enabled: false, count: 3, onOpen: vi.fn() });
    expect(container.querySelector('.tabs-nav-btn')).toBe(null);
    expect(container.querySelector('.tabs-hint')).toBe(null);
  });

  it('shows the hint when unseen and more than one tab is open', () => {
    const { container } = renderBtn({ enabled: true, count: 2, onOpen: vi.fn() });
    expect(container.querySelector('.tabs-nav-btn')).not.toBe(null);
    expect(container.querySelector('.tabs-hint')).not.toBe(null);
  });

  it('does not show the hint with a single tab (nothing to switch between)', () => {
    const { container } = renderBtn({ enabled: true, count: 1, onOpen: vi.fn() });
    expect(container.querySelector('.tabs-hint')).toBe(null);
  });

  it('does not show the hint once the seen-flag is set', () => {
    localStorage.setItem('vot-tabs-hint-seen', '1');
    const { container } = renderBtn({ enabled: true, count: 2, onOpen: vi.fn() });
    expect(container.querySelector('.tabs-hint')).toBe(null);
  });

  it('clicking the button opens the switcher and marks the hint seen', () => {
    const onOpen = vi.fn();
    const { container } = renderBtn({ enabled: true, count: 2, onOpen });
    fireEvent.click(container.querySelector('.tabs-nav-btn'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('vot-tabs-hint-seen')).toBe('1');
    expect(container.querySelector('.tabs-hint')).toBe(null);
  });

  it('clicking the dismiss × hides the hint without opening the switcher', () => {
    const onOpen = vi.fn();
    const { container } = renderBtn({ enabled: true, count: 2, onOpen });
    fireEvent.click(container.querySelector('.tabs-hint-dismiss'));
    expect(onOpen).not.toHaveBeenCalled();
    expect(localStorage.getItem('vot-tabs-hint-seen')).toBe('1');
    expect(container.querySelector('.tabs-hint')).toBe(null);
  });
});
