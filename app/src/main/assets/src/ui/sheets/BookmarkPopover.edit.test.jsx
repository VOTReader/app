// @ts-nocheck - the menu reads its store as a free global (bundle-d)
/* intuit-fix #58: the bookmark's menu opens only from where its bookmarks are (the top bar's bookmark on a
   bookmarked chapter, or a verse's icon carrying more than one), yet it offered Open, which went to the page the
   reader was on, and had no way to change a bookmark. It offers Edit (the same edit sheet a single bookmark's icon
   opens, told the reader is at the place) and Delete. 12-24: it is the app's sheet; several bookmarks on one place are
   named first, and a tap goes on to that one's menu; Delete asks as the Bookmarks list does. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';

vi.mock('../../utils/annotation-undo.js', () => ({ removeBookmarkWithUndo: vi.fn() }));
import { removeBookmarkWithUndo } from '../../utils/annotation-undo.js';
import { BookmarkPopover } from './BookmarkPopover.jsx';

let recs;
beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;   // the sheet portals to <body>
  recs = { b1: { id: 'b1', label: 'John 3', created: 1 }, b2: { id: 'b2', label: 'John 3:16', created: 1, thought: 'Read it again' } };
  globalThis.BookmarkStore = { get: (id) => recs[id], remove: () => {} };
  window.__bookmarkEdit = vi.fn();
  removeBookmarkWithUndo.mockClear();
});
afterEach(() => { cleanup(); delete window.__bookmarkEdit; });

const rows = () => [...document.querySelectorAll('.ui-sheet-action .ui-row-title')].map((r) => r.textContent);

describe('Bookmark menu: Edit and Delete, no Open on the place you are on (intuit-fix #58)', () => {
  it('one bookmark: its name, Edit, then Delete bookmark, and no Open', () => {
    render(<BookmarkPopover bkmIds={['b1']} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'John 3' })).toBeTruthy();
    expect(rows()).toEqual(['Edit', 'Delete bookmark']);
  });

  it('several: their names first, then the menu of the one tapped, with what he once wrote on it', () => {
    render(<BookmarkPopover bkmIds={['b1', 'b2']} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: '2 bookmarks here' })).toBeTruthy();
    expect(rows()).toEqual(['John 3', 'John 3:16']);
    fireEvent.click(screen.getByText('John 3:16'));
    expect(screen.getByRole('dialog', { name: 'John 3:16' })).toBeTruthy();
    expect(screen.getByText('Read it again')).toBeTruthy();
    expect(rows()).toEqual(['Edit', 'Delete bookmark']);
  });

  it('Edit opens that bookmark in the edit sheet, at its place, and closes the menu', () => {
    const onClose = vi.fn();
    render(<BookmarkPopover bkmIds={['b1', 'b2']} onClose={onClose} />);
    fireEvent.click(screen.getByText('John 3:16'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Edit'));
    expect(window.__bookmarkEdit).toHaveBeenCalledWith('b2');
    expect(onClose).toHaveBeenCalled();
  });

  it('Delete asks first; Cancel deletes nothing, Delete goes with Undo', () => {
    const onClose = vi.fn();
    const { unmount } = render(<BookmarkPopover bkmIds={['b1']} onClose={onClose} />);
    fireEvent.click(screen.getByText('Delete bookmark'));
    expect(screen.getByRole('dialog', { name: 'Delete this bookmark?' }).textContent).toContain('John 3 is removed from your bookmarks.');
    fireEvent.click(screen.getByText('Cancel'));
    expect(removeBookmarkWithUndo).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    render(<BookmarkPopover bkmIds={['b1']} onClose={onClose} />);
    fireEvent.click(screen.getByText('Delete bookmark'));
    fireEvent.click(screen.getByText('Delete'));
    expect(removeBookmarkWithUndo).toHaveBeenCalledWith('b1');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('none of them left: it closes by itself', () => {
    const onClose = vi.fn();
    recs = {};
    render(<BookmarkPopover bkmIds={['b1']} onClose={onClose} />);
    expect(onClose).toHaveBeenCalled();
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });
});
