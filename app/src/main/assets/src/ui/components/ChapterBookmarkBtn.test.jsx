// @ts-nocheck - the ribbon reads its store as a free global (bundle-d)
/* Corbin 2026-12-26: "Bookmarks should be just a letter or a chapter, not a portion of either". One tap on the ribbon keeps the
   page; the page is lit however an earlier version marked it; the lit ribbon opens the bookmark's menu. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen, act } from '@testing-library/react';
import { ChapterBookmarkBtn } from './ChapterBookmarkBtn.jsx';
import { BookmarkStore, bkmId } from '../../stores/bookmark-store.js';
import { _resetToasts } from '../../utils/toast.js';

const PAGE = { hlKey: 'letter:the-wide-path', label: 'The Wide Path' };
beforeEach(() => {
  localStorage.clear();
  BookmarkStore._resetForTests({ forceLoaded: true });
  Object.assign(globalThis, { BookmarkStore, bkmId });
  window.__openBookmarkPopover = vi.fn();
});
afterEach(() => { cleanup(); _resetToasts(); delete globalThis.BookmarkStore; delete globalThis.bkmId; delete window.__openBookmarkPopover; });
const seed = (...recs) => BookmarkStore.replaceAll(recs.map((r, i) => ({ id: 'b' + i, label: '', created: i + 1, updated: i + 1, ...r })));

describe('the ribbon', () => {
  it('one tap keeps the page itself, under its title, and says where it went; Undo takes it back', () => {
    render(<ChapterBookmarkBtn chapterBookmark={PAGE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bookmark' }));
    expect(BookmarkStore.records()).toEqual([expect.objectContaining({ hlKey: 'letter:the-wide-path', label: 'The Wide Path' })]);
    expect(Object.keys(BookmarkStore.records()[0]).sort()).toEqual(['created', 'hlKey', 'id', 'label', 'thought', 'updated']);
    expect(screen.getByRole('button', { name: 'Open bookmark options' })).toBeTruthy();
    const toast = document.getElementById('vot-toast-bookmark-added');
    expect(toast.textContent).toBe('Bookmarked. In Yours, under Bookmarks.Undo');
    act(() => toast.querySelector('.vot-undo-btn').click());
    expect(BookmarkStore.count()).toBe(0);
    expect(screen.getByRole('button', { name: 'Bookmark' })).toBeTruthy();
  });

  // The page open in two windows, named in one and marked in the other: the save brings the named one in.
  it('Undo takes back the one just made, not one that came in from another window meanwhile', () => {
    render(<ChapterBookmarkBtn chapterBookmark={PAGE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Bookmark' }));
    act(() => BookmarkStore.add({ id: 'theirs', hlKey: PAGE.hlKey, label: 'For Anna', created: 1, updated: 1 }));
    act(() => document.querySelector('.vot-undo-btn').click());
    expect(BookmarkStore.records().map((b) => b.label)).toEqual(['For Anna']);
  });

  it.each([
    ['a line of a letter', 'letter:the-wide-path:4:10-40', PAGE],
    ['a paragraph of a letter', 'letter:the-wide-path:4', PAGE],
    ['a verse', 'bible:john:3:16', { hlKey: 'bible:john:3', label: 'John 3' }],
    ['a verse of the study', 'study:matthew-5:8', { hlKey: 'study:matthew-5', label: 'Matthew 5' }],
    ['a paragraph of an entry', 'wtlb:devotion:2', { hlKey: 'wtlb:devotion', label: 'Devotion' }],
  ])('a page marked on %s by an earlier version is lit, and a tap opens its menu: nothing more is made', (_what, hlKey, page) => {
    seed({ hlKey });
    render(<ChapterBookmarkBtn chapterBookmark={page} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open bookmark options' }));
    expect(window.__openBookmarkPopover).toHaveBeenCalledWith('b0');
    expect(BookmarkStore.records()).toHaveLength(1);
  });

  it('a neighbor is not lit: chapter 1 beside a bookmark in 10, a letter whose id only begins the same', () => {
    seed({ hlKey: 'bible:john:10:1' }, { hlKey: 'letter:the-wide-path-two:1' });
    for (const p of [{ hlKey: 'bible:john:1', label: 'John 1' }, PAGE]) {
      render(<ChapterBookmarkBtn chapterBookmark={p} />);
      expect(screen.getByRole('button', { name: 'Bookmark' })).toBeTruthy();
      cleanup();
    }
  });
});
