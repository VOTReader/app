// @ts-nocheck — stores stubbed as the bare globals the sheet reads
/* intuit-fix #31: in "Move to a notebook" an unpicked notebook row showed nothing but its name and a bin, so the
   bin read as the row's action and nothing said a row could be picked. Every choice row now wears a choice mark:
   an empty ring while unpicked, the tick once picked; and one line says a note can sit in more than one notebook.
   The bin stays a separate control, after the mark. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { NotebookPickerSheet } from './NotebookPickerSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';

globalThis.ConfirmStrip = ConfirmStrip;

function setupStores(memberIds = []) {
  const nbList = [{ id: 'nb1', name: 'Psalms Study' }, { id: 'nb2', name: 'Prayers' }];
  window.NoteStore = { subscribe: () => () => {}, getVersion: () => 1, toggleNotebook: vi.fn(),
    get: () => ({ groupId: 'g1', color: 'yellow', body: '', fullText: 'anchor', keys: ['k'], notebookIds: memberIds.slice() }) };
  window.NotebookStore = { subscribe: () => () => {}, getVersion: () => 1, list: () => nbList.slice(), add: vi.fn(),
    remove: vi.fn(), get: (id) => nbList.find((nb) => nb.id === id) || null };
}
beforeEach(() => { modalRegistry._reset(); });
afterEach(() => { cleanup(); delete window.NoteStore; delete window.NotebookStore; });

const markOf = (el) => el.querySelector('.ui-row-mark');

describe('Move to a notebook: every row shows it can be picked (intuit-fix #31)', () => {
  it('an unpicked row wears an empty ring before its bin; a tap turns it to the tick', () => {
    setupStores(['nb1']);
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    const prayers = screen.getByRole('checkbox', { name: /Prayers/ });
    expect(prayers.getAttribute('aria-checked')).toBe('false');
    expect(markOf(prayers)).not.toBeNull();
    expect(markOf(prayers).classList.contains('is-off')).toBe(true);
    const psalms = screen.getByRole('checkbox', { name: /Psalms Study/ });
    expect(markOf(psalms).classList.contains('is-off')).toBe(false);
    // the bin is the row's second control, after the mark, not its only one
    const row = prayers.closest('.nb-picker-row');
    const kids = [...row.children];
    expect(kids.indexOf(prayers)).toBeLessThan(kids.indexOf(row.querySelector('.nb-picker-row-delete')));
    fireEvent.click(prayers);
    expect(markOf(screen.getByRole('checkbox', { name: /Prayers/ })).classList.contains('is-off')).toBe(false);
  });

  it('"Not in a notebook" wears the ring too while the note is in one', () => {
    setupStores(['nb1']);
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    const none = document.querySelector('.nb-picker-none');
    expect(markOf(none).classList.contains('is-off')).toBe(true);
  });

  it('says a note can be in more than one notebook', () => {
    setupStores([]);
    render(<NotebookPickerSheet groupId="g1" onClose={() => {}} />);
    expect(document.querySelector('.nb-picker-sub').textContent).toBe('A note can be in more than one.');
  });
});
