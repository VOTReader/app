// @vitest-environment jsdom
/* ORDER-merge: the result a merge leaves for the next boot, in words, with Done and Undo. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { MergeResultSheet, mergeResultWords } from './MergeResultSheet.jsx';
import { saveMergeUndo, readMergeUndo, MERGE_RESULT_KEY } from '../../utils/merge-undo.js';

/** @type {any} */ const G = globalThis;
G.React = React; G.ReactDOM = ReactDOM;
afterEach(() => { cleanup(); localStorage.clear(); });

describe('mergeResultWords', () => {
  it('counts what was added per kind and what was already here', () => {
    const w = mergeResultWords({ counts: { added: { notes: 212, highlights: 1040, bookmarks: 14, journal: 31, readMarks: 1 }, already: 90, twins: 6, newer: 2 }, newMedia: 3, missingMedia: 1, problems: [] });
    expect(w.title).toBe('Backup merged');
    expect(w.lines[0]).toBe('Added 212 notes, 1,040 highlights, 14 bookmarks, 31 journal entries, 1 chapter marked read and 3 photos and voice notes.');
    expect(w.lines[1]).toBe('96 were already here.');
    expect(w.lines[2]).toBe('2 were changed later in the backup, so the backup’s version is kept.');
    expect(w.lines[3]).toBe('1 photo or voice note that the backup’s journal entries show was not in the file.');
  });
  it('nothing new says so; a cut-off merge offers Undo', () => {
    expect(mergeResultWords({ counts: { added: {}, already: 5, twins: 0, newer: 0 } }).lines).toEqual(['Nothing new: everything in the backup was already on this phone.']);
    expect(mergeResultWords({ failed: true }).title).toBe('The merge did not finish');
  });
});

describe('MergeResultSheet', () => {
  const copy = { token: 't1', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null };
  it('shows the result with Done (gold) and Undo while its copy is there; Done drops both', async () => {
    await saveMergeUndo(copy);
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: 't1', at: Date.now(), counts: { added: { notes: 2 }, already: 1, twins: 0, newer: 0 } }));
    render(<MergeResultSheet />);
    expect(screen.getByText('Backup merged')).toBeTruthy();
    expect(screen.getByText('Added 2 notes.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' }).className).toMatch(/\bis-primary\b/);
    await screen.findByRole('button', { name: 'Undo' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done' })); });
    expect(localStorage.getItem(MERGE_RESULT_KEY)).toBeNull();
    await vi.waitFor(async () => expect(await readMergeUndo()).toBeNull());
    expect(screen.queryByText('Backup merged')).toBeNull();
  });
  it('offers no Undo when the copy is another merge\'s or too old', async () => {
    await saveMergeUndo({ ...copy, token: 'other' });
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: 't1', at: Date.now(), counts: { added: { notes: 1 }, already: 0, twins: 0, newer: 0 } }));
    render(<MergeResultSheet />);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
  it('nothing to show without a result', () => {
    const { container } = render(<MergeResultSheet />);
    expect(container.innerHTML).toBe('');
  });
});
