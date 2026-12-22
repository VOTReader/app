// @ts-nocheck - the popover reads its store and hooks as free globals (bundle-d)
/* intuit-fix #58: the bookmark popover opens only from where its bookmarks are (the top bar's bookmark on a
   bookmarked chapter, or a verse's icon carrying more than one), yet it offered Open, which went to the page the
   reader was on, and had no way to change a bookmark. Each bookmark now offers Edit (the same edit sheet a single
   bookmark's icon opens, told the reader is at the place) and Delete. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { BookmarkPopover } from './BookmarkPopover.jsx';

beforeEach(() => {
  globalThis.BookmarkStore = { get: (id) => ({ id, label: id === 'b1' ? 'John 3' : 'John 3:16', created: 1 }), remove: () => {} };
  globalThis.useFocusTrap = () => ({ current: null });
  globalThis.ConfirmStrip = () => null;
  window.__bookmarkEdit = vi.fn();
});
afterEach(() => { cleanup(); delete window.__bookmarkEdit; });

describe('Bookmark popover: Edit and Delete, no Open on the place you are on (intuit-fix #58)', () => {
  it('each bookmark offers Edit then Delete, and no Open', () => {
    const { container } = render(<BookmarkPopover bkmIds={['b1', 'b2']} x={100} y={120} onClose={() => {}} />);
    const rows = [...container.querySelectorAll('.bkm-popover-actions')];
    expect(rows).toHaveLength(2);
    rows.forEach((r) => expect([...r.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Edit', 'Delete']));
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
  });

  it('Edit opens that bookmark in the edit sheet, at its place, and closes the popover', () => {
    const onClose = vi.fn();
    const onNavigate = vi.fn();
    render(<BookmarkPopover bkmIds={['b1', 'b2']} x={100} y={120} onClose={onClose} onNavigate={onNavigate} />);
    fireEvent.click(screen.getAllByRole('button', { name: /^Edit bookmark: ./ })[1]);
    expect(window.__bookmarkEdit).toHaveBeenCalledWith('b2', { atSource: true });
    expect(onClose).toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });
});
