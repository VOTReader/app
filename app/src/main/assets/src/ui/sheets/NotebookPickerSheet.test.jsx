/* NotebookPickerSheet — transactional Save semantics (2026-07-12).
   ─────────────────────────────────────────────────────────────────
   Owner-reported: membership toggles used to write straight to NoteStore,
   so the (then-nonexistent) Save was implicit and closing the sheet kept
   half-made changes. The sheet is now transactional: toggles buffer
   locally, the footer Save commits the diff, and ×/backdrop/Escape/back
   discard — gated by a ConfirmStrip when there are unsaved changes.

   Uses the REAL ConfirmStrip + modalRegistry (vitest.setup.js supplies
   useModalRegistry); stores are stubbed as the bare globals the sheet
   reads. */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { NotebookPickerSheet } from './NotebookPickerSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';

/** @type {any} */ (globalThis).ConfirmStrip = ConfirmStrip;

/**
 * @param {{ memberIds?: string[], notebooks?: { id: string, name: string }[] }} [opts]
 */
function setupStores({ memberIds = [], notebooks } = {}) {
  const nbList = notebooks || [
    { id: 'nb1', name: 'Psalms Study' },
    { id: 'nb2', name: 'Prayers' },
  ];
  window.NoteStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    get: () => ({ groupId: 'g1', color: 'yellow', body: '', fullText: 'anchor', keys: ['k'], notebookIds: memberIds.slice() }),
    toggleNotebook: vi.fn(),
  };
  window.NotebookStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    list: () => nbList.slice(),
    add: vi.fn((name) => {
      const nb = { id: 'nb-new', name };
      nbList.push(nb);
      return nb;
    }),
    remove: vi.fn(),
    get: (id) => nbList.find(nb => nb.id === id) || null,
  };
}

beforeEach(() => {
  modalRegistry._reset();
});

afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete window.NoteStore;
  delete window.NotebookStore;
});

describe('NotebookPickerSheet — buffered toggles', () => {
  it('is a labelled modal and notebook rows work from the keyboard', () => {
    setupStores();
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Move to a notebook' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    // Sweep low (mw10): the row was role=button around its Delete button (axe nested-interactive). The
    // toggle is now its own native checkbox button (Enter / Space are the browser's), Delete its sibling.
    const box = screen.getByRole('checkbox', { name: 'Psalms Study' });
    const row = box.closest('.nb-picker-row');
    expect(row.getAttribute('role')).toBeNull();
    expect(box.contains(row.querySelector('.nb-picker-row-delete'))).toBe(false);
    // id-datasafe 279: each Delete names its notebook.
    expect(row.querySelector('.nb-picker-row-delete').getAttribute('aria-label')).toBe('Delete notebook Psalms Study');
    expect(box.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box);
    expect(row.className).toContain('checked');
    expect(box.getAttribute('aria-checked')).toBe('true');
  });

  it('tapping a notebook row does NOT write to the store (buffered until Save)', () => {
    setupStores();
    const { container } = render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    fireEvent.click(screen.getByText('Psalms Study'));
    // Visually selected…
    expect(container.querySelector('.nb-picker-row.checked')).toBeTruthy();
    // …but nothing persisted yet — Save is the only commit path.
    expect(window.NoteStore.toggleNotebook).not.toHaveBeenCalled();
  });

  it('Save commits exactly the buffered diff and closes', () => {
    setupStores({ memberIds: ['nb2'] });
    const onClose = vi.fn();
    render(<NotebookPickerSheet groupId="g1" onClose={onClose} />);
    fireEvent.click(screen.getByText('Psalms Study'));  // add nb1
    fireEvent.click(screen.getByText('Prayers'));       // remove nb2
    fireEvent.click(screen.getByText('Save'));
    const calls = window.NoteStore.toggleNotebook.mock.calls.map(c => c[1]).sort();
    expect(calls).toEqual(['nb1', 'nb2']);
    expect(onClose).toHaveBeenCalled();
    expect(document.getElementById('vot-toast-note-moved').textContent).toBe('Moved to “Psalms Study”');
  });

  it('Save says so too when the note is in several notebooks, or in none', () => {
    setupStores({ memberIds: ['nb2'] });
    const first = render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    fireEvent.click(screen.getByText('Psalms Study'));
    fireEvent.click(screen.getByText('Save'));
    expect(document.getElementById('vot-toast-note-moved').textContent).toBe('Now in 2 notebooks');
    first.unmount();
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    fireEvent.click(screen.getByText('Not in a notebook'));
    fireEvent.click(screen.getByText('Save'));
    expect(document.getElementById('vot-toast-note-moved').textContent).toBe('Now in no notebook');
  });

  it('Save is disabled when nothing changed', () => {
    setupStores({ memberIds: ['nb1'] });
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    expect(/** @type {HTMLButtonElement} */ (screen.getByText('Save')).disabled).toBe(true);
  });

  it('the × with unsaved changes gates behind a discard ConfirmStrip; confirming closes WITHOUT committing', () => {
    setupStores();
    const onClose = vi.fn();
    const { container } = render(<NotebookPickerSheet groupId="g1" onClose={onClose} />);
    fireEvent.click(screen.getByText('Psalms Study'));
    fireEvent.click(container.querySelector('.nb-picker-cancel'));
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('.nb-picker-discard-confirm')).toBeTruthy();
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(onClose).toHaveBeenCalled();
    expect(window.NoteStore.toggleNotebook).not.toHaveBeenCalled();
  });

  it('the × with NO changes closes immediately (no needless confirm)', () => {
    setupStores({ memberIds: ['nb1'] });
    const onClose = vi.fn();
    const { container } = render(<NotebookPickerSheet groupId="g1" onClose={onClose} />);
    fireEvent.click(container.querySelector('.nb-picker-cancel'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('creating a notebook is immediate (real container) but the auto-selection is still buffered', () => {
    setupStores();
    const { container } = render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    fireEvent.change(container.querySelector('.nb-picker-new-input'), { target: { value: 'Fresh Notebook' } });
    fireEvent.click(screen.getByText('Create'));
    expect(window.NotebookStore.add).toHaveBeenCalledWith('Fresh Notebook');
    // The new notebook shows checked in the buffer…
    expect(screen.getByText('Fresh Notebook')).toBeTruthy();
    expect(container.querySelector('.nb-picker-row.checked')).toBeTruthy();
    // …but membership is not persisted until Save.
    expect(window.NoteStore.toggleNotebook).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Save'));
    expect(window.NoteStore.toggleNotebook).toHaveBeenCalledWith('g1', 'nb-new');
  });

  it('Save makes the notebook whose name still stands in the field; a tap beside asks before it goes', () => {
    setupStores();
    const onClose = vi.fn();
    const { container } = render(<NotebookPickerSheet groupId="g1" onClose={onClose} />);
    fireEvent.change(/** @type {Element} */ (container.querySelector('.nb-picker-new-input')), { target: { value: 'Fresh Notebook' } });
    fireEvent.click(/** @type {Element} */ (container.querySelector('.nb-picker-cancel')));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(/** @type {Element} */ (container.querySelector('.nb-picker-discard-confirm button')));
    if (!screen.queryByText('Save')) throw new Error('the question closed the sheet');
    fireEvent.click(screen.getByText('Save'));
    expect(window.NotebookStore.add).toHaveBeenCalledExactlyOnceWith('Fresh Notebook');
    expect(window.NoteStore.toggleNotebook).toHaveBeenCalledExactlyOnceWith('g1', 'nb-new');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('the Escape/Android-back dispatcher routes through the same discard gate (registry-owned dismissal)', () => {
    setupStores();
    const onClose = vi.fn();
    const { container } = render(<NotebookPickerSheet groupId="g1" onClose={onClose} />);
    fireEvent.click(screen.getByText('Psalms Study'));
    expect(modalRegistry.openIds()).toContain('notebook-picker-sheet');
    act(() => { modalRegistry.peek().dismiss(); });
    // Dirty → the gate comes up instead of a silent close.
    expect(onClose).not.toHaveBeenCalled();
    expect(container.querySelector('.nb-picker-discard-confirm')).toBeTruthy();
  });
});

// product-8 (audit 11-23): the unfiled bucket has one name, "Not in a notebook", here as on the Notes screen.
describe('NotebookPickerSheet — the unfiled bucket says Not in a notebook', () => {
  it('the delete question names where the notes stay, and never says Uncategorized', () => {
    setupStores();
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    expect(screen.getByText('Not in a notebook')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Delete notebook Prayers'));
    // r3 review: a note can be in several notebooks (notebookIds), so only those in no other one go to Not in a notebook.
    expect(screen.getByText('Delete “Prayers”? Its notes stay. Those in no other notebook go to Not in a notebook.')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Uncategorized/);
  });
});
