// @ts-nocheck - the menu reads its store as a free global (bundle-d)
/* intuit-fix #58: the bookmark's menu opens only on its own page (the ribbon of a bookmarked chapter or letter, the
   plan's bar), so it has no Open: Edit (the edit sheet) and Delete. 12-24: it is the app's sheet; Delete asks as the
   Bookmarks list does. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';

vi.mock('../../utils/annotation-undo.js', () => ({ removeBookmarkWithUndo: vi.fn() }));
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';
import { BookmarkPopover } from './BookmarkPopover.jsx';

let recs;
beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;   // the sheet portals to <body>
  recs = { b1: { id: 'b1', label: 'John 3', created: 1 }, b2: { id: 'b2', label: 'Psalms 23', created: 1, thought: 'Read it again\n\nAnd again' } };
  globalThis.BookmarkStore = { get: (id) => recs[id], remove: () => {} };
  window.__bookmarkEdit = vi.fn();
  removeBookmarkWithUndo.mockClear();
});
afterEach(() => { cleanup(); delete window.__bookmarkEdit; });

const rows = () => [...document.querySelectorAll('.ui-sheet-action .ui-row-title')].map((r) => r.textContent);

describe('Bookmark menu: Edit and Delete, no Open on the place you are on (intuit-fix #58)', () => {
  it('its name, Edit, then Delete bookmark, and no Open', () => {
    render(<BookmarkPopover id="b1" onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'John 3' })).toBeTruthy();
    expect(rows()).toEqual(['Edit', 'Delete bookmark']);
  });

  it('what he once wrote on it shows, and a psalm by its own name', () => {
    render(<BookmarkPopover id="b2" onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Psalm 23' })).toBeTruthy();
    expect(document.querySelector('.bkm-thought').textContent).toBe('Read it again\n\nAnd again');
  });

  it('Edit opens the bookmark in the edit sheet and closes the menu', () => {
    const onClose = vi.fn();
    render(<BookmarkPopover id="b1" onClose={onClose} />);
    fireEvent.click(screen.getByText('Edit'));
    expect(window.__bookmarkEdit).toHaveBeenCalledWith('b1');
    expect(onClose).toHaveBeenCalled();
  });

  it('Delete asks first; Cancel deletes nothing, Delete goes with Undo', () => {
    const onClose = vi.fn();
    const { unmount } = render(<BookmarkPopover id="b1" onClose={onClose} />);
    fireEvent.click(screen.getByText('Delete bookmark'));
    expect(screen.getByRole('dialog', { name: 'Delete this bookmark?' }).textContent).toContain('John 3 is removed from your bookmarks.');
    fireEvent.click(screen.getByText('Cancel'));
    expect(removeBookmarkWithUndo).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    render(<BookmarkPopover id="b1" onClose={onClose} />);
    fireEvent.click(screen.getByText('Delete bookmark'));
    fireEvent.click(screen.getByText('Delete'));
    expect(removeBookmarkWithUndo).toHaveBeenCalledWith('b1');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('the bookmark gone: it closes by itself', () => {
    const onClose = vi.fn();
    recs = {};
    render(<BookmarkPopover id="b1" onClose={onClose} />);
    expect(onClose).toHaveBeenCalled();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });
});
