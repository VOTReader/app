// @vitest-environment jsdom
/* ORDER-merge: the result a merge leaves for the next boot, in words, with Done and Undo. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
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
    expect(w.lines[0]).toBe('Added 212 notes, 1,040 highlights, 14 bookmarks, 31 journal entries, 1 place marked read and 3 photos and voice notes.');
    expect(w.lines[1]).toBe('96 were already here.');
    expect(w.lines[2]).toBe('2 were changed later in the backup, so the backup’s version is kept.');
    expect(w.lines[3]).toBe('1 photo or voice note that the backup’s journal entries show was not in the file.');
  });
  it('merge-2: read marks are letters, chapters and entries: the line says places, as Verify and the restore summary do', () => {
    expect(mergeResultWords({ counts: { added: { readMarks: 964 }, already: 0, twins: 0, newer: 0 } }).lines[0]).toBe('Added 964 places marked read.');
  });
  it('nothing new says so; a cut-off merge offers Undo', () => {
    expect(mergeResultWords({ counts: { added: {}, already: 5, twins: 0, newer: 0 } }).lines).toEqual(['Nothing new: everything in the backup was already on this phone.']);
    expect(mergeResultWords({ failed: true }).title).toBe('The merge did not finish');
  });
});


/** Web Locks as the browser has them for one name: a queue, and ifAvailable refuses while held or queued
 *  (vitest.setup.js's shim always queues, which would let a refuse-when-busy lock pass these tests). */
function faithfulLocks() {
  /** @type {Map<string, Promise<any>>} */ const tails = new Map();
  return {
    request(/** @type {string} */ name, /** @type {any} */ o, /** @type {any} */ c) {
      const cb = typeof o === 'function' ? o : c;
      const opts = typeof o === 'function' ? {} : (o || {});
      if (opts.ifAvailable && tails.has(name)) return Promise.resolve().then(() => cb(null));
      const run = (tails.get(name) || Promise.resolve()).then(() => cb({ name }));
      const tail = run.then(() => {}, () => {});
      tails.set(name, tail);
      tail.then(() => { if (tails.get(name) === tail) tails.delete(name); });
      return run;
    },
  };
}
let _realLocks = /** @type {any} */ (null);
const useFaithfulLocks = () => {
  beforeEach(() => { _realLocks = Object.getOwnPropertyDescriptor(navigator, 'locks'); Object.defineProperty(navigator, 'locks', { configurable: true, value: faithfulLocks() }); });
  afterEach(() => { if (_realLocks) Object.defineProperty(navigator, 'locks', _realLocks); });
};

describe('MergeResultSheet', () => {
  useFaithfulLocks();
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
  it('merge-2: Undo tapped while this page holds the backup lock for 300 ms still lands, the button saying it is working', async () => {
    await saveMergeUndo(copy);
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: 't1', at: Date.now(), counts: { added: { notes: 2 }, already: 0, twins: 0, newer: 0 } }));
    const toast = vi.fn(); /** @type {any} */ (globalThis).showToast = toast;
    const g = /** @type {any} */ (globalThis);
    g.IDBAdapter = { put: vi.fn(async () => {}), delete: vi.fn(async () => {}) };
    g.JournalMediaStore = { allIds: async () => [], delete: async () => {} };
    render(<MergeResultSheet />);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    let held; const isHeld = new Promise((r) => { held = r; });
    const hold = navigator.locks.request('votreader-backup-import', async () => { held(); await new Promise((r) => setTimeout(r, 300)); });
    await isHeld;
    await act(async () => { fireEvent.click(undo); });
    expect(screen.getByRole('button', { name: 'Undoing…' })).toBeTruthy();
    await act(async () => { await hold; });
    await vi.waitFor(() => expect(localStorage.getItem('vot-merge-undone')).toBe('1'), { timeout: 3000 });
    expect(await readMergeUndo()).toBeNull();
    expect(g.IDBAdapter.delete).toHaveBeenCalledWith('meta', expect.any(String));   // the write-back ran
    expect(toast).not.toHaveBeenCalled();
    delete g.showToast; delete g.IDBAdapter; delete g.JournalMediaStore;
  });
  it('merge-2: a long hold says so plainly, names no other tab, and keeps Undo', async () => {
    const { runMergeUndo } = await import('./MergeResultSheet.jsx');
    await saveMergeUndo(copy);
    const toast = vi.fn(); /** @type {any} */ (globalThis).showToast = toast;
    let held; const isHeld = new Promise((r) => { held = r; });
    const hold = navigator.locks.request('votreader-backup-import', async () => { held(); await new Promise((r) => setTimeout(r, 400)); });
    await isHeld;
    expect(await runMergeUndo(copy, { waitMs: 100 })).toBe(false);
    expect(toast.mock.calls[0][0].text).toBe('Something else on this phone is still saving. Try Undo again in a moment.');
    await hold;
    expect(await readMergeUndo()).not.toBeNull();
    delete (/** @type {any} */ (globalThis)).showToast;
  });
  it('nothing to show without a result', () => {
    const { container } = render(<MergeResultSheet />);
    expect(container.innerHTML).toBe('');
  });
});
