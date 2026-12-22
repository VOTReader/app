// @ts-nocheck
/* feat-audit 2 (hub ruling 11-28): the top bar's bookmark is a place and saves on the tap.
   - No bookmark on this page: one tap saves the paragraph in view (its paragraph-depth key, the page's name, its
     opening words in `text`), the ribbon fills, and a toast says where it went with Undo. No sheet, no keyboard.
   - At the top of the page the tap saves the page's own key, the record a top-bar bookmark always made.
   - A page that holds any bookmark (its own key or a paragraph's, old line bookmarks too) lights the ribbon, and the
     tap opens the popover with those bookmarks and the paragraph in view (for Move here); it never adds a second. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';

vi.mock('../../utils/toast.js', () => ({ showUndoToast: vi.fn() }));
import { showUndoToast } from '../../utils/toast.js';
import { ChapterBookmarkBtn } from './ChapterBookmarkBtn.jsx';

let records;
function store() {
  return {
    subscribe: () => () => {}, getVersion: () => 1,
    getForKey: (k) => records.filter((b) => b.hlKey === k),
    getForKeyPrefix: (p) => records.filter((b) => b.hlKey === p || b.hlKey.indexOf(p + ':') === 0),
    add: vi.fn((b) => records.push(b)),
    remove: vi.fn((id) => { records = records.filter((b) => b.id !== id); }),
  };
}
/** The letter on screen: a top bar, then paragraphs at the given tops. */
function letter(tops) {
  const bar = document.createElement('div'); bar.className = 'top-nav';
  bar.getBoundingClientRect = () => ({ top: 0, bottom: 56 });
  document.body.appendChild(bar);
  tops.forEach((t, i) => {
    const p = document.createElement('p'); p.setAttribute('data-hl-key', 'letter:wide-path:' + i);
    p.textContent = 'Words of paragraph ' + i + ' and what follows them on the line';
    p.getBoundingClientRect = () => ({ top: t }); p.getClientRects = () => [{}];
    document.body.appendChild(p);
  });
}
const BTN = { hlKey: 'letter:wide-path', label: 'The Wide Path' };

beforeEach(() => {
  records = [];
  globalThis.BookmarkStore = store();
  globalThis.bkmId = () => 'bkm_new';
  window.innerHeight = 915;
  window.__bookmarkCreate = vi.fn();
  window.__openBookmarkPopover = vi.fn();
  showUndoToast.mockClear();
});
afterEach(() => {
  cleanup(); document.body.innerHTML = '';
  delete globalThis.BookmarkStore; delete globalThis.bkmId; delete window.__bookmarkCreate; delete window.__openBookmarkPopover;
});

describe('top-bar bookmark: saves the place on the tap', () => {
  it('mid-letter: saves the paragraph in view with the page name and its opening words; no sheet', () => {
    letter([-600, -200, 150, 400]);
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    fireEvent.click(container.querySelector('.nav-bookmark-btn'));
    expect(window.__bookmarkCreate).not.toHaveBeenCalled();
    expect(BookmarkStore.add).toHaveBeenCalledTimes(1);
    const rec = BookmarkStore.add.mock.calls[0][0];
    expect(rec).toMatchObject({ id: 'bkm_new', hlKey: 'letter:wide-path:2', label: 'The Wide Path', text: 'Words of paragraph 2 and what follows them' });
  });

  it('says where it went and offers Undo, which takes the bookmark back out', () => {
    letter([-600, 150]);
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    fireEvent.click(container.querySelector('.nav-bookmark-btn'));
    expect(showUndoToast).toHaveBeenCalledTimes(1);
    const [id, text, undo] = showUndoToast.mock.calls[0];
    expect(id).toBe('vot-toast-bookmark-added');
    expect(text).toBe('Bookmarked this place. In Library, under Bookmarks.');
    undo();
    expect(BookmarkStore.remove).toHaveBeenCalledWith('bkm_new');
  });

  it('at the top of the letter: saves the page key, no words, as a top-bar bookmark always did', () => {
    letter([80, 300, 520]);
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    fireEvent.click(container.querySelector('.nav-bookmark-btn'));
    const rec = BookmarkStore.add.mock.calls[0][0];
    expect(rec.hlKey).toBe('letter:wide-path');
    expect(rec.text).toBeUndefined();
  });

  it('a page holding only an old line bookmark lights the ribbon and opens the popover with it and the place in view', () => {
    records = [{ id: 'old', hlKey: 'letter:wide-path:1:4-30', label: 'A line' }];
    letter([-600, -200, 150]);
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    const btn = container.querySelector('.nav-bookmark-btn');
    expect(btn.className).toContain('nav-bookmark-btn-active');
    expect(btn.getAttribute('aria-label')).toBe('Open bookmark options');
    fireEvent.click(btn);
    expect(BookmarkStore.add).not.toHaveBeenCalled();
    const call = window.__openBookmarkPopover.mock.calls[0];
    expect(call[0]).toEqual(['old']);
    expect(call[3]).toBe('letter:wide-path');
    expect(call[4]).toEqual({ key: 'letter:wide-path:2', words: 'Words of paragraph 2 and what follows them' });
  });

  it('at the top, the popover is told the place in view is the page itself', () => {
    records = [{ id: 'p', hlKey: 'letter:wide-path:2', label: 'The Wide Path' }];
    letter([80, 300]);
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    fireEvent.click(container.querySelector('.nav-bookmark-btn'));
    expect(window.__openBookmarkPopover.mock.calls[0][4]).toEqual({ key: 'letter:wide-path', words: '' });
  });

  it('another page with a longer name that starts the same does not light this one', () => {
    records = [{ id: 'x', hlKey: 'letter:wide-path-two:1', label: 'Other' }];
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    expect(container.querySelector('.nav-bookmark-btn').className).not.toContain('active');
  });

  it('the button says what it does', () => {
    const { container } = render(<ChapterBookmarkBtn chapterBookmark={BTN} />);
    expect(container.querySelector('.nav-bookmark-btn').getAttribute('aria-label')).toBe('Bookmark this place');
  });

  it('a reading page with nothing to bookmark keeps the button\'s place, and offers nothing there', () => {
    const { container, rerender } = render(<ChapterBookmarkBtn chapterBookmark={null} room />);
    const el = container.querySelector('.nav-bookmark-btn');
    expect(el.classList.contains('is-away')).toBe(true); expect(el.disabled).toBe(true); expect(el.getAttribute('aria-hidden')).toBe('true');
    rerender(<ChapterBookmarkBtn chapterBookmark={null} />);
    expect(container.querySelector('.nav-bookmark-btn')).toBeNull();
  });
});
