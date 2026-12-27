// @ts-nocheck
/* ResumeReadingNavBtn tests: the Continue button of the top bar (Settings > Reading). The gate of its context, the pages it
   stands on, where it stands in the bar, that no rule hides it, and the tap. React is a test global (vitest.setup.js). */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ReadingDotContext, ResumeReadingNavBtn } from './ResumeReadingNavBtn.jsx';
import { TopBar } from './TopBar.jsx';

afterEach(cleanup);

function renderDot(ctxValue) {
  return render(
    <ReadingDotContext.Provider value={ctxValue}>
      <ResumeReadingNavBtn />
    </ReadingDotContext.Provider>
  );
}

describe('ResumeReadingNavBtn — nav-bar resume dot', () => {
  it('renders nothing without a provider (bare hosts need no stubs)', () => {
    const { container } = render(<ResumeReadingNavBtn />);
    expect(container.querySelector('.reading-dot-nav')).toBe(null);
  });

  it('renders nothing when disabled (setting off or no reading position)', () => {
    const { container } = renderDot({ screen: 'home', enabled: false, onGo: vi.fn() });
    expect(container.querySelector('.reading-dot-nav')).toBe(null);
  });

  it('is a plain bar button with a picture of its own', () => {
    const btn = renderDot({ screen: 'volumes-home', enabled: true, onGo: vi.fn() }).container.querySelector('.reading-dot-nav');
    expect(btn.classList.contains('bar-action')).toBe(true);
    expect(btn.getAttribute('aria-label')).toBe('Continue reading');
    expect(btn.getAttribute('title')).toBe('Continue reading');
    expect(btn.querySelector('svg[aria-hidden="true"] path')).not.toBe(null);
  });

  // The contents pages' bar (utility) left it out, and app.css hid it in the other: the switch did nothing (12-26).
  it('stands before Tabs in the bar of a contents page, and no rule hides it there', () => {
    /** @type {any} */ (globalThis).TabsNavBtn = () => <button className="tabs-nav-btn" />;
    try {
      const { container } = render(
        <ReadingDotContext.Provider value={{ screen: 'bible-idx', enabled: true, onGo: vi.fn() }}>
          <TopBar utility={{ title: 'Genesis', onBack() {} }} />
        </ReadingDotContext.Provider>
      );
      expect(container.querySelector('.reading-dot-nav').nextElementSibling.className).toBe('tabs-nav-btn');
    } finally { delete (/** @type {any} */ (globalThis).TabsNavBtn); }
    expect(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../app.css'), 'utf8')).not.toContain('.reading-dot-nav');
  });

  it('hides on reading screens (you are already reading there)', () => {
    for (const screen of ['bible-ch', 'matthew-ch', 'vot-letter', 'wtlb-one-entry']) {
      const { container, unmount } = renderDot({ screen, enabled: true, onGo: vi.fn() });
      expect(container.querySelector('.reading-dot-nav'), screen).toBe(null);
      unmount();
    }
  });

  it('hides on the pages of the other tabs, and on Settings and About', () => {
    for (const screen of ['settings', 'journal-home', 'notes-index', 'about']) {
      const { container, unmount } = renderDot({ screen, enabled: true, onGo: vi.fn() });
      expect(container.querySelector('.reading-dot-nav'), screen).toBe(null);
      unmount();
    }
  });

  it('tapping the marker calls onGo (continue reading)', () => {
    const onGo = vi.fn();
    const { container } = renderDot({ screen: 'volumes-home', enabled: true, onGo });
    fireEvent.click(container.querySelector('.reading-dot-nav'));
    expect(onGo).toHaveBeenCalledTimes(1);
  });
});

describe('ResumeReadingNavBtn — named by where it goes (mw17 s15.1)', () => {
  beforeEach(() => {
    /** @type {any} */ (globalThis).BOOKS = { genesis: { id: 'genesis', title: 'Genesis' } };
    /** @type {any} */ (globalThis).OT_BOOK_IDS = new Set(['genesis']);
  });
  afterEach(() => {
    delete (/** @type {any} */ (globalThis).BOOKS);
    delete (/** @type {any} */ (globalThis).OT_BOOK_IDS);
  });

  it('says the action and the place, e.g. "Continue reading: Genesis 1"', () => {
    const place = { screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 };
    const { container } = renderDot({ screen: 'home', enabled: true, onGo: vi.fn(), place });
    const btn = container.querySelector('.reading-dot-nav');
    expect(btn.getAttribute('aria-label')).toBe('Continue reading: Genesis 1');
    expect(btn.getAttribute('title')).toBe('Continue reading Genesis 1');
  });

  it('falls back to "Continue reading" when the place cannot be named yet (corpus not loaded)', () => {
    const place = { screen: 'bible-ch', bookId: 'exodus', chapterNum: 3 };
    const { container } = renderDot({ screen: 'home', enabled: true, onGo: vi.fn(), place });
    expect(container.querySelector('.reading-dot-nav').getAttribute('aria-label')).toBe('Continue reading');
  });
});
