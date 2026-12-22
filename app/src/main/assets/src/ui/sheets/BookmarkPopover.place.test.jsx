// @ts-nocheck
/* feat-audit 2 (hub ruling 11-28): the popover the top bar opens on a bookmarked page shows each bookmark's name and
   its "Opens at '...'" line, with Edit, Delete and Move here. Move here shows only when the paragraph in view is not
   that bookmark's own; it moves the bookmark (key and words) and offers Undo. Opened from a margin icon (no place
   in view handed over) there is no Move here. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('../../utils/toast.js', () => ({ showUndoToast: vi.fn(), showToast: vi.fn(), hideToast: vi.fn() }));
import { showUndoToast } from '../../utils/toast.js';
import { BookmarkPopover } from './BookmarkPopover.jsx';

let recs;
beforeEach(() => {
  recs = {
    a: { id: 'a', hlKey: 'letter:x:2', label: 'The Wide Path', text: 'Words of paragraph 2 and what follows them', created: 1 },
    b: { id: 'b', hlKey: 'letter:x:5:3-40', label: 'A line I kept', text: 'a line I kept', created: 1 },
    c: { id: 'c', hlKey: 'letter:x', label: 'The Wide Path', created: 1 },
  };
  globalThis.BookmarkStore = { get: (id) => recs[id], remove: () => {}, update: vi.fn((id, p) => { recs[id] = { ...recs[id], ...p }; }) };
  globalThis.useFocusTrap = () => ({ current: null });
  globalThis.ConfirmStrip = () => null;
  showUndoToast.mockClear();
});
afterEach(() => { cleanup(); });

const HERE = { key: 'letter:x:5', words: 'Words of paragraph 5' };

describe('bookmark popover: Opens at, and Move here', () => {
  it('a bookmark below the top shows where it opens; one at the top does not', () => {
    const { container } = render(<BookmarkPopover bkmIds={['a', 'c']} x={100} y={120} here={HERE} onClose={() => {}} />);
    const items = [...container.querySelectorAll('.bkm-popover-item')];
    expect(items[0].querySelector('.bkm-popover-opens').textContent).toBe('Opens at “Words of paragraph 2 and what follows them…”');
    expect(items[1].querySelector('.bkm-popover-opens')).toBeNull();
  });

  it('Move here shows where the paragraph in view is not the bookmark\'s own, after Edit and before Delete', () => {
    const { container } = render(<BookmarkPopover bkmIds={['a', 'b']} x={100} y={120} here={HERE} onClose={() => {}} />);
    const rows = [...container.querySelectorAll('.bkm-popover-actions')].map((r) => [...r.querySelectorAll('button')].map((x) => x.textContent));
    expect(rows[0]).toEqual(['Edit', 'Move here', 'Delete']);
    expect(rows[1]).toEqual(['Edit', 'Delete']);   // b's own paragraph is letter:x:5, the one in view
  });

  it('Move here moves the key and the words, closes, and Undo puts both back', () => {
    const onClose = vi.fn();
    render(<BookmarkPopover bkmIds={['a']} x={100} y={120} here={HERE} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: /^Move here: ./ }));
    expect(BookmarkStore.update).toHaveBeenCalledWith('a', { hlKey: 'letter:x:5', text: 'Words of paragraph 5' });
    expect(onClose).toHaveBeenCalled();
    const [, text, undo] = showUndoToast.mock.calls[0];
    expect(text).toBe('Bookmark moved here.');
    undo();
    expect(BookmarkStore.update).toHaveBeenLastCalledWith('a', { hlKey: 'letter:x:2', text: 'Words of paragraph 2 and what follows them' });
  });

  it('moving to the top of the page leaves no words behind', () => {
    render(<BookmarkPopover bkmIds={['a']} x={100} y={120} here={{ key: 'letter:x', words: '' }} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Move here: ./ }));
    expect(BookmarkStore.update).toHaveBeenCalledWith('a', { hlKey: 'letter:x', text: undefined });
  });

  it('opened from a margin icon (no place handed over) there is no Move here', () => {
    render(<BookmarkPopover bkmIds={['a', 'b']} x={100} y={120} onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: /^Move here: ./ })).toBeNull();
  });
});
