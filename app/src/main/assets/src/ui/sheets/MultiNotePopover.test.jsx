/* MultiNotePopover: which of the notes on one place. It is the app's sheet (12-24), so the sheet's own tests hold its
   focus, Back and scrolling; these pin what it lists. Reads bare globals, so we stub them. */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { MultiNotePopover } from './MultiNotePopover.jsx';

const notesById = {};
function seed(n) {
  for (let i = 1; i <= n; i++) notesById['g' + i] = { groupId: 'g' + i, color: 'yellow', body: 'Reflection ' + i, fullText: 'anchor ' + i, notebookIds: [], created: 1, updated: 2 };
}

beforeEach(() => {
  window.ReactDOM = ReactDOM;   // the sheet portals to <body>
  window.NoteStore = { get: (gid) => notesById[gid] || null };
  window.NotebookStore = { get: (id) => (id === 'nb' ? { id, name: 'Sabbath' } : null) };
});
afterEach(() => {
  cleanup();
  for (const k of Object.keys(notesById)) delete notesById[k];
  delete window.NoteStore; delete window.NotebookStore;
});

const open = (/** @type {string[]} */ groupIds, onPick = () => {}) => render(<MultiNotePopover payload={{ groupIds }} onClose={() => {}} onPick={onPick} />);

describe('MultiNotePopover rendering', () => {
  // Sweep low (mw9): a 'No color, only a small note sign' note showed a yellow swatch, like a yellow note.
  it('a blank-colour note shows an empty ring, not the yellow swatch', () => {
    seed(2);
    notesById.g2.color = 'blank';
    open(['g1', 'g2']);
    const [yellow, blank] = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('.note-row-swatch')]);
    expect(yellow.classList.contains('is-blank')).toBe(false);
    expect(yellow.style.background).not.toBe('');
    expect(blank.classList.contains('is-blank')).toBe(true);
    expect(blank.style.background).toBe('');
  });

  /* Fix list 40: when one of the passed notes was deleted, one row sat under '1 notes here'. */
  it("one note left says '1 note here'; none left draws nothing", () => {
    seed(1);
    open(['g1', 'gone']);
    expect(screen.getByText('1 note here')).toBeTruthy();
    cleanup();
    open(['gone']);
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });

  it('renders every note row + the count as the title, and holds the focus', () => {
    seed(5);
    notesById.g3.body = '';
    notesById.g4.notebookIds = ['nb'];
    open(['g1', 'g2', 'g3', 'g4', 'g5']);
    expect(screen.getByText('Reflection 1')).toBeTruthy();
    expect(screen.getByText('“anchor 3”')).toBeTruthy();   // no words of his: the words it is on
    expect(screen.getByText(/· Sabbath$/)).toBeTruthy();
    const dialog = screen.getByRole('dialog', { name: '5 notes here' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('onPick fires with the tapped note groupId', () => {
    seed(2);
    const onPick = vi.fn();
    open(['g1', 'g2'], onPick);
    fireEvent.click(screen.getByText('Reflection 2'));
    expect(onPick).toHaveBeenCalledWith('g2');
  });
});
