// @ts-nocheck — free-var globals stubbed per test; only render-affecting props passed
/* BibleChapterView — a chapter's section titles are headings (lw-check-6, TalkBack pass 2026-12-03).
   They were role="button" titled "Tap to hide headings": TalkBack spoke "IN THE BEGINNING, Button, Tap to hide
   headings", heading navigation skipped the chapter's structure, and a double-tap while exploring hid them all.
   Now each is a level-2 heading under the chapter's h1. A tap still hides them (the touch reader's way); the
   Settings switch (Reading > Section headings) stays the way that does not need a tap. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { BibleChapterView } from './BibleChapterView.jsx';

const STUBBED = [
  'ReactDOM', 'ScreenLayout', 'StickyChapterNav', 'HomeBtn', 'NavButtons', 'LibraryNav',
  'useMarkAsRead', 'useModalRegistry', 'OT_BOOK_IDS', 'HighlightableText', 'bibleHlKey',
  'LinkIcon', 'BookmarkIcon', 'TRANSLATION_OPTIONS',
];
let priorIO;
class FakeIO { observe() {} unobserve() {} disconnect() {} }

beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => <div className="screen-scroll">{navChildren}{children}</div>;
  globalThis.StickyChapterNav = () => null;
  globalThis.HomeBtn = () => null;
  globalThis.NavButtons = () => null;
  globalThis.LibraryNav = () => null;
  globalThis.useMarkAsRead = () => {};
  globalThis.useModalRegistry = () => {};
  globalThis.OT_BOOK_IDS = new Set(['genesis', 'psalms']);
  globalThis.HighlightableText = ({ text }) => <span>{text}</span>;
  globalThis.bibleHlKey = (bid, ch, n) => `bible:${bid}:${ch}:${n}`;
  globalThis.LinkIcon = () => null;
  globalThis.BookmarkIcon = () => null;
  globalThis.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV', desc: 'x' }];
  priorIO = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
  globalThis.IntersectionObserver = FakeIO;
});
afterEach(() => {
  cleanup();
  STUBBED.forEach((k) => { delete globalThis[k]; });
  if (priorIO) Object.defineProperty(globalThis, 'IntersectionObserver', priorIO);
  else delete globalThis.IntersectionObserver;
});

const GEN1 = { num: 1, title: 'The Creation Week', sections: [
  { heading: 'In the Beginning', verses: [{ n: 1, text: 'In the beginning God created the heavens and the earth.' }] },
  { heading: 'The First Day: Light', verses: [{ n: 3, text: 'Then God said, “Let there be light”; and there was light.' }] },
] };
const GENESIS = { id: 'genesis', title: 'Genesis', subtitle: 'The First Book of Moses', chapters: [GEN1] };
const PS119 = { num: 119, title: 'Meditations', sections: [{ heading: 'Aleph', verses: [{ n: 1, text: 'Blessed are the undefiled in the way.' }] }, { heading: 'Beth', verses: [{ n: 9, text: 'How can a young man cleanse his way?' }] }] };
const PSALMS = { id: 'psalms', title: 'Psalms', subtitle: 'x', chapters: [PS119] };

const view = (book, chapter, extra = {}) => (
  <BibleChapterView book={book} chapter={chapter} translation="nkjv" theme="dark" markAsReadEnabled={false}
    onNavigate={() => {}} showChapterTitle={true} showSectionHeadings={true} headingsFocusHidden={false} {...extra} />
);

describe('BibleChapterView — section titles are headings (lw-check-6)', () => {
  it('each section title is a level-2 heading, not a button, with no tooltip', () => {
    render(view(GENESIS, GEN1));
    const hs = [...document.querySelectorAll('.section-heading')];
    expect(hs.map((h) => h.textContent)).toEqual(['In the Beginning', 'The First Day: Light']);
    for (const h of hs) {
      expect(h.getAttribute('role')).toBe('heading');
      expect(h.getAttribute('aria-level')).toBe('2');
      expect(h.hasAttribute('title')).toBe(false);
      expect(h.hasAttribute('tabindex')).toBe(false);
    }
    expect(document.querySelector('h1').textContent).toBe('Genesis 1');
    expect(document.querySelector('.chapter-body [role="button"]')).toBe(null);
  });

  /* bibles-8: eight Bibles have the letter in the verse, on a row of its own, and it stood twice there. */
  it('Psalm 119 has each letter once: ours, or the Bible\'s own where its verse opens with it', async () => {
    globalThis.TRANSLATION_OPTIONS = [{ id: 'nkjv', label: 'NKJV', desc: 'x' }, { id: 'gnv', label: 'GNV', desc: 'x' }];
    globalThis.BIBLE_GNV = { psalms: { 119: [{ n: 1, text: 'ALEPH. Blessed are those that are vpright.' }, { n: 9, text: 'Wherewith shall a yong man redresse his waye?' }] } };
    globalThis.fetch = vi.fn(async (/** @type {string} */ file) => ({ ok: true, json: async () => ({ books: file === 'lines-gnv.json' ? { psalms: [...Array(118).fill(''), '1TP7'] } : {} }) }));
    try {
      const { rerender } = render(view(PSALMS, PS119));
      const ours = () => [...document.querySelectorAll('.section-heading')].map((h) => h.textContent);
      expect(ours()).toEqual(['Aleph', 'Beth']);
      rerender(view(PSALMS, PS119, { translation: 'gnv' }));
      await vi.waitFor(() => expect(ours()).toEqual(['Beth']));   // 9 has none of its own here: ours stays
      expect(document.querySelector('#v-1').textContent).toContain('ALEPH.');
      rerender(view(PSALMS, { ...PS119, sections: PS119.sections.slice(0, 1) }, { translation: 'gnv', headingsFocusHidden: true }));
      expect(document.querySelector('.headings-restore'), 'nothing to bring back').toBe(null);
      rerender(view(PSALMS, PS119, { translation: 'gnv', headingsFocusHidden: true }));
      expect(document.querySelector('.headings-restore').textContent).toBe('+ Show the section headings');
    } finally { delete globalThis.BIBLE_GNV; delete globalThis.fetch; }
  });

  it('with the chapter titles off, Revelation\'s own line has the restored Name when the headings have it (bibles-21)', () => {
    const REV = { id: 'revelation', title: 'Revelation', subtitle: 'The Revelation of Jesus Christ', chapters: [GEN1] };
    globalThis.BOOKS_RESTORED = { revelation: { subtitle: 'The Revelation of YahuShua HaMashiach', chapters: [] } };
    try {
      const { rerender } = render(view(REV, GEN1, { showChapterTitle: false, restoredNames: true }));
      expect(document.querySelector('.rd-hero-sub').textContent).toBe('The Revelation of YahuShua HaMashiach');
      rerender(view(REV, GEN1, { showChapterTitle: false, restoredNames: false }));
      expect(document.querySelector('.rd-hero-sub').textContent).toBe('The Revelation of Jesus Christ');
    } finally { delete globalThis.BOOKS_RESTORED; }
  });

  it('a tap on a title still hides the headings', () => {
    const hide = vi.fn();
    render(view(GENESIS, GEN1, { setHeadingsFocusHidden: hide }));
    fireEvent.click(document.querySelector('.section-heading'));
    expect(hide).toHaveBeenCalledWith(true);
  });

  it('says so, with an Undo that brings them back from the middle of the chapter', () => {
    const hide = vi.fn();
    render(view(GENESIS, GEN1, { setHeadingsFocusHidden: hide }));
    fireEvent.click(document.querySelector('.section-heading'));
    const toast = document.getElementById('vot-toast-headings');
    expect(toast.textContent).toContain('Section headings hidden');
    fireEvent.click(toast.querySelector('.vot-undo-btn'));
    expect(hide).toHaveBeenLastCalledWith(false);
  });
});
