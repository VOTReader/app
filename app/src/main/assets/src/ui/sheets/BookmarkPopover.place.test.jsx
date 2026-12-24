// @ts-nocheck
/* feat-audit 2 (hub ruling 11-28): the menu the top bar opens on a bookmarked page shows the bookmark's name and
   its "Opens at '...'" line, with Edit, Delete and Move here. Move here shows only when the paragraph in view is not
   that bookmark's own; it moves the bookmark (key and words) and offers Undo. Opened from a margin icon (no place
   in view handed over) there is no Move here. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';

vi.mock('../../utils/toast.js', () => ({ showUndoToast: vi.fn(), showToast: vi.fn(), hideToast: vi.fn() }));
import { showUndoToast } from '../../utils/toast.js';
import { BookmarkPopover } from './BookmarkPopover.jsx';

let recs;
beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;   // the sheet portals to <body>
  recs = {
    a: { id: 'a', hlKey: 'letter:x:2', label: 'The Wide Path', text: 'Words of paragraph 2 and what follows them', created: 1 },
    b: { id: 'b', hlKey: 'letter:x:5:3-40', label: 'A line I kept', text: 'a line I kept', created: 1 },
    c: { id: 'c', hlKey: 'letter:x', label: 'The Wide Path', created: 1 },
  };
  globalThis.BookmarkStore = { get: (id) => recs[id], remove: () => {}, update: vi.fn((id, p) => { recs[id] = { ...recs[id], ...p }; }) };
  showUndoToast.mockClear();
});
afterEach(() => { cleanup(); });

const HERE = { key: 'letter:x:5', words: 'Words of paragraph 5' };
const sub = () => { const e = document.querySelector('.ui-sheet-sub'); return e ? e.textContent.replace(/\u00a0/g, ' ') : ''; };
const rows = () => [...document.querySelectorAll('.ui-sheet-action .ui-row-title')].map((r) => r.textContent);
const menu = (id, more = {}) => render(<BookmarkPopover bkmIds={[id]} here={HERE} onClose={() => {}} {...more} />);

describe('bookmark menu: Opens at, and Move here', () => {
  it('a bookmark below the top shows where it opens; one at the top does not', () => {
    menu('a');
    expect(sub()).toContain('Opens at “Words of paragraph 2 and what follows them…”');
    cleanup();
    menu('c');
    expect(sub()).not.toContain('Opens at');
  });

  it('Move here shows where the paragraph in view is not the bookmark\'s own, after Edit and before Delete', () => {
    menu('a');
    expect(rows()).toEqual(['Edit', 'Move here', 'Delete bookmark']);
    cleanup();
    menu('b');
    expect(rows()).toEqual(['Edit', 'Delete bookmark']);   // b's own paragraph is letter:x:5, the one in view
  });

  it('Move here moves the key and the words, closes, and Undo puts both back', () => {
    const onClose = vi.fn();
    menu('a', { onClose });
    fireEvent.click(screen.getByText('Move here'));
    expect(BookmarkStore.update).toHaveBeenCalledWith('a', { hlKey: 'letter:x:5', text: 'Words of paragraph 5' });
    expect(onClose).toHaveBeenCalled();
    const [, text, undo] = showUndoToast.mock.calls[0];
    expect(text).toBe('Bookmark moved here.');
    undo();
    expect(BookmarkStore.update).toHaveBeenLastCalledWith('a', { hlKey: 'letter:x:2', text: 'Words of paragraph 2 and what follows them' });
  });

  it('moving to the top of the page leaves no words behind', () => {
    menu('a', { here: { key: 'letter:x', words: '' } });
    fireEvent.click(screen.getByText('Move here'));
    expect(BookmarkStore.update).toHaveBeenCalledWith('a', { hlKey: 'letter:x', text: undefined });
  });

  it('opened from a margin icon (no place handed over) there is no Move here', () => {
    menu('a', { here: undefined });
    expect(screen.queryByText('Move here')).toBeNull();
  });
});
