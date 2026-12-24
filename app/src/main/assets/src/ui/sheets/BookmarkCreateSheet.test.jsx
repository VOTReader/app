/* BookmarkCreateSheet — "A Thought" field removal (2026-07-12, owner call).
   ─────────────────────────────────────────────────────────────────
   The optional free-text thought ("A few words for your future self…")
   is gone. These pin: no textarea, a commit passes the legacy thought through
   UNTOUCHED (editing a label must never destroy old data) and says nothing of
   the record's own words (W48), and the label-only canSave gating.

   The row action sheet (BookmarksScreen) similarly must no longer offer
   Add/Edit Thought. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { BookmarkCreateSheet } from './BookmarkCreateSheet.jsx';
import { BookmarkPopover } from './BookmarkPopover.jsx';
import { BookmarkRowActionSheet } from '../screens/BookmarksScreen.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';

/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

beforeEach(() => { window.BookmarkStore = { update() {} }; });
afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete window.BookmarkStore;
});

describe('BookmarkCreateSheet — thought field removed', () => {
  it('is exposed as a labelled modal dialog', () => {
    render(
      <BookmarkCreateSheet
        pending={{ editId: 'b1', hlKey: 'bible:psalms:23:1', currentLabel: 'Psalms 23:1' }}
        onConfirm={() => {}} onCancel={() => {}}
      />
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit bookmark' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
  });

  it('renders no thought textarea', () => {
    const { container } = render(
      <BookmarkCreateSheet
        pending={{ editId: 'b1', hlKey: 'bible:psalms:23:1', currentLabel: 'My verse', currentThought: 'legacy words' }}
        onConfirm={() => {}} onCancel={() => {}}
      />
    );
    expect(container.querySelector('.bkm-create-thought-input')).toBeNull();
  });

  it('EDIT commit passes the LEGACY thought through untouched (label edits never destroy old data)', () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <BookmarkCreateSheet
        pending={{ editId: 'b1', hlKey: 'bible:psalms:23:1', currentLabel: 'My verse', currentThought: 'legacy words' }}
        onConfirm={onConfirm} onCancel={() => {}}
      />
    );
    const input = container.querySelector('.bkm-create-label-input');
    fireEvent.change(input, { target: { value: 'Renamed verse' } });
    fireEvent.click(container.querySelector('.ui-btn.is-primary'));
    expect(onConfirm).toHaveBeenCalledWith({
      editId: 'b1',
      label: 'Renamed verse',
      thought: 'legacy words',
    });
  });

  /* Half-baked 16: one control saves, named for what it does. It saves exactly as the Enter key in the label field
     does, and nothing else in the sheet saves. */
  it('Save is one control and saves the same as Enter', () => {
    const onConfirm = vi.fn();
    const pending = { editId: 'b1', hlKey: 'bible:psalms:23:1', currentLabel: 'Psalms 23:1' };
    const { container } = render(<BookmarkCreateSheet pending={pending} onConfirm={onConfirm} onCancel={() => {}} />);
    const input = container.querySelector('.bkm-create-label-input');
    fireEvent.change(input, { target: { value: 'Mine' } });
    const save = container.querySelector('.ui-btn.is-primary');
    expect(screen.getAllByRole('button', { name: 'Save changes' })).toEqual([save]);
    fireEvent.click(save);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onConfirm).toHaveBeenCalledTimes(2);
    expect(onConfirm.mock.calls[0][0]).toEqual(onConfirm.mock.calls[1][0]);
    expect(onConfirm.mock.calls[0][0]).toMatchObject({ editId: 'b1', label: 'Mine' });
  });

  it('EDIT-mode Save stays disabled until the label actually changes', () => {
    const { container } = render(
      <BookmarkCreateSheet
        pending={{ editId: 'b1', hlKey: 'k', currentLabel: 'Same', currentThought: '' }}
        onConfirm={() => {}} onCancel={() => {}}
      />
    );
    const save = /** @type {HTMLButtonElement} */ (container.querySelector('.ui-btn.is-primary'));
    expect(save.disabled).toBe(true);
    fireEvent.change(container.querySelector('.bkm-create-label-input'), { target: { value: 'Different' } });
    expect(save.disabled).toBe(false);
  });

  // Sweep low (mw9): clearing the label enabled Save, and the commit fell back to the same label (a no-op
  // write that only bumped 'updated').
  it('EDIT-mode Save stays disabled while the label is empty or blank', () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <BookmarkCreateSheet
        pending={{ editId: 'b1', hlKey: 'k', currentLabel: 'Same', currentThought: '' }}
        onConfirm={onConfirm} onCancel={() => {}}
      />
    );
    const save = /** @type {HTMLButtonElement} */ (container.querySelector('.ui-btn.is-primary'));
    const input = container.querySelector('.bkm-create-label-input');
    fireEvent.change(input, { target: { value: '' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '   ' } });
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('BookmarkRowActionSheet — thought actions removed', () => {
  it('offers Open / Rename / Delete bookmark only — no Add/Edit Thought', () => {
    window.BookmarkStore = { remove: vi.fn(), update: vi.fn() };
    window.ReactDOM = ReactDOM;   // the sheet portals to <body>
    render(
      <BookmarkRowActionSheet
        bkm={{ id: 'b1', hlKey: 'k', label: 'A bookmark', thought: 'legacy' }}
        onClose={() => {}} onNavigate={() => {}} onRename={() => {}} onDelete={() => {}}
      />
    );
    expect(screen.getByText('Open')).toBeTruthy();
    expect(screen.getByText('Rename')).toBeTruthy();
    expect(screen.getByText('Delete bookmark')).toBeTruthy();
    expect(screen.queryByText(/Thought/)).toBeNull();
    expect(screen.getByRole('dialog', { name: 'A bookmark' }).getAttribute('aria-modal')).toBe('true');
  });
});

describe('BookmarkPopover accessibility', () => {
  it('uses modal popover semantics and contains focus', () => {
    window.BookmarkStore = {
      get: () => ({ id: 'b1', label: 'A bookmark', created: 1 }),
      remove: vi.fn(),
    };
    render(<BookmarkPopover bkmIds={['b1']} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'A bookmark' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});

/* feat-audit 2 (hub ruling 11-28): the sheet is the rename sheet now (Edit in the popover and the list). A bookmark
   below a page's top says where it opens under its place. */
/* break2 12-24: a friend's link opened over the sheet, a tap beside it, Back or the app put away took the name he had typed. */
describe('BookmarkCreateSheet: a name typed is kept', () => {
  const open = () => {
    const update = vi.fn();
    window.BookmarkStore = { update };
    const page = render(<BookmarkCreateSheet pending={{ editId: 'b1', hlKey: 'bible:john:3:14', currentLabel: 'John 3' }} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    return { update, page, type: (v) => fireEvent.change(screen.getByLabelText('Bookmark name'), { target: { value: v } }) };
  };
  const hide = (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); };
  afterEach(() => { delete /** @type {any} */ (document).visibilityState; });

  it('when the sheet goes without Save or Cancel (beside it, Back, a link)', () => {
    const { update, page, type } = open();
    type('Of the wind ');
    page.unmount();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith('b1', { label: 'Of the wind' });
  });

  it('a beat after the last letter: a link tears the page down before a save could finish', () => {
    vi.useFakeTimers();
    try {
      const { update, type } = open();
      type('Of the wi'); vi.advanceTimersByTime(300);
      type('Of the wind'); vi.advanceTimersByTime(1000);
      expect(update.mock.calls).toEqual([['b1', { label: 'Of the wind' }]]);
      type('John 3'); vi.advanceTimersByTime(1000);
      expect(update, 'typed back to the old one').toHaveBeenLastCalledWith('b1', { label: 'John 3' });
    } finally { vi.useRealTimers(); }
  });

  it('when the app is put away; Cancel afterwards still leaves the old name', () => {
    const { update, page, type } = open();
    type('Of the wind');
    hide('hidden'); hide('visible');
    expect(update).toHaveBeenLastCalledWith('b1', { label: 'Of the wind' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    page.unmount();
    expect(update).toHaveBeenLastCalledWith('b1', { label: 'John 3' });
  });

  /* review of batch 50: "Pr" typed, a pause, the field cleared, the sheet left: the bookmark was called "Pr" from then on. */
  it('a new name begun and given up leaves the old one: the field cleared, or the bookmark deleted (its Undo)', () => {
    vi.useFakeTimers();
    try {
      for (const how of ['left', 'a beat later', 'deleted']) {
        const { update, page, type } = open();
        type('Pr'); vi.advanceTimersByTime(1000);
        expect(update).toHaveBeenLastCalledWith('b1', { label: 'Pr' });
        if (how !== 'deleted') type('');
        if (how === 'left') page.unmount();
        if (how === 'a beat later') vi.advanceTimersByTime(1000);
        if (how === 'deleted') {
          fireEvent.click(screen.getByRole('button', { name: 'Delete bookmark' }));
          fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
        }
        expect(update, how).toHaveBeenLastCalledWith('b1', { label: 'John 3' });
        page.unmount();
        expect(update, how).toHaveBeenCalledTimes(2);
      }
    } finally { vi.useRealTimers(); }
  });

  it('nothing is written for Cancel, Delete, Save, no change or an empty name', () => {
    for (const how of ['Cancel', 'Delete bookmark', 'Save changes', '', 'empty']) {
      const { update, page, type } = open();
      if (how) type(how === 'empty' ? '  ' : 'Of the wind');
      if (how && how !== 'empty') fireEvent.click(screen.getByRole('button', { name: how }));
      if (how === 'Delete bookmark') fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      page.unmount();
      expect(update, how).not.toHaveBeenCalled();
    }
  });
});

describe('BookmarkCreateSheet: where a bookmark opens', () => {
  it('EDIT shows the Opens at line under the place', () => {
    const { container } = render(
      <BookmarkCreateSheet
        pending={{ editId: 'b1', hlKey: 'letter:x:4', currentLabel: 'The Wide Path', opensAt: 'Opens at \u201cIn the beginning\u2026\u201d' }}
        onConfirm={() => {}} onCancel={() => {}}
      />
    );
    const line = container.querySelector('.bkm-create-opens');
    expect(line && line.textContent).toBe('Opens at \u201cIn the beginning\u2026\u201d');
  });
  it('a bookmark at a page\'s top has no such line', () => {
    const { container } = render(
      <BookmarkCreateSheet pending={{ editId: 'b1', hlKey: 'letter:x', currentLabel: 'The Wide Path', opensAt: '' }} onConfirm={() => {}} onCancel={() => {}} />
    );
    expect(container.querySelector('.bkm-create-opens')).toBeNull();
  });
});

/* review of batch 50 (sheets-1): with larger text on a small phone, Delete stood outside the part that scrolls, and over the
   keyboard nothing was left of the name's field. */
describe('BookmarkCreateSheet: over the keyboard with large text', () => {
  it('all but Cancel and Save scrolls, and the field being written in stays in sight as the sheet gets shorter', () => {
    /** @type {Array<() => void>} */ const shorter = [];
    const g = /** @type {any} */ (globalThis), was = g.ResizeObserver, seen = vi.fn();
    g.ResizeObserver = class { constructor(cb) { shorter.push(cb); } observe() {} disconnect() {} };
    try {
      const { container } = render(
        <BookmarkCreateSheet pending={{ editId: 'b1', hlKey: 'letter:x:4', currentLabel: 'The Wide Path', opensAt: 'Opens at \u201cIn\u2026\u201d' }} onConfirm={() => {}} onCancel={() => {}} onDelete={() => {}} />
      );
      const body = container.querySelector('.bkm-create-body'), input = /** @type {any} */ (container.querySelector('.bkm-create-label-input'));
      const scrolls = (name) => body.contains(screen.getByRole('button', { name }));
      expect([scrolls('Delete bookmark'), scrolls('Cancel'), scrolls('Save changes')]).toEqual([true, false, false]);
      expect(body.contains(container.querySelector('.bkm-create-opens'))).toBe(true);
      input.parentNode.scrollIntoView = seen;
      input.blur();
      shorter.forEach((cb) => cb());
      expect(seen, 'not written in').not.toHaveBeenCalled();
      input.focus();
      shorter.forEach((cb) => cb());
      expect(seen).toHaveBeenCalledWith({ block: 'nearest' });
      fireEvent.click(screen.getByRole('button', { name: 'Delete bookmark' }));
      expect(screen.queryByRole('button', { name: 'Delete bookmark' }), 'the question stands in its place').toBeNull();
      expect(body.contains(screen.getByText('Delete this bookmark?'))).toBe(false);
    } finally { g.ResizeObserver = was; }
  });
});
