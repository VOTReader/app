// @vitest-environment jsdom
/* ORDER-merge: the result a merge leaves for the next boot, in words, with Done and Undo. */
import 'fake-indexeddb/auto';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import { MergeResultSheet, mergeResultWords, runMergeUndo } from './MergeResultSheet.jsx';
import { saveMergeUndo, readMergeUndo, dropMergeUndo, MERGE_RESULT_KEY } from '../../utils/merge-undo.js';

/** @type {any} */ const G = globalThis;
G.React = React; G.ReactDOM = ReactDOM;
afterEach(async () => { cleanup(); localStorage.clear(); await dropMergeUndo(); });   // lw-data-16: records outlive a test

describe('mergeResultWords', () => {
  it('counts what was added per kind and what was already here', () => {
    const w = mergeResultWords({ counts: { added: { notes: 212, highlights: 1040, bookmarks: 14, journal: 31, readMarks: 1 }, already: 90, twins: 6, newer: 2 }, newMedia: 3, missingMedia: 1, problems: [] });
    expect(w.title).toBe('Backup added');
    expect(w.lines[0]).toBe('Added 212 notes, 1,040 highlights, 14 bookmarks, 31 journal entries, 1 place marked read and 3 photos and voice notes.');
    expect(w.lines[1]).toBe('96 were already here.');
    expect(w.lines[2]).toBe('2 were changed later in the backup, so the backup’s version is kept.');
    expect(w.lines[3]).toBe('1 photo or voice note from the backup’s journal was not in the file.');
  });
  it('merge-2: read marks are letters, chapters and entries: the line says places, as Verify and the restore summary do', () => {
    expect(mergeResultWords({ counts: { added: { readMarks: 964 }, already: 0, twins: 0, newer: 0 } }).lines[0]).toBe('Added 964 places marked read.');
  });
  it('nothing new says so; a cut-off merge offers Undo', () => {
    expect(mergeResultWords({ counts: { added: {}, already: 5, twins: 0, newer: 0 } }).lines).toEqual(['Nothing new: everything in the backup was already on this phone.']);
    expect(mergeResultWords({ failed: true }).title).toBe('Not all of the backup was added');
    for (const kind of [undefined, 'replace']) expect(mergeResultWords({ kind, failed: true, undo: true }).title).toBe('Undo didn’t finish');
  });

  it('only what is truly nothing new is called so', () => {
    const first = (/** @type {any} */ added, newer = 0) => mergeResultWords({ counts: { added, already: 5, twins: 0, newer } }).lines;
    expect(first({}, 1)).toEqual(['Nothing was missing on this phone.', '1 was changed later in the backup, so the backup’s version is kept.']);
    expect(first({ planReadings: 2 })[0]).toBe('Added 2 plan readings.');
    expect(first({ recordings: 1, songs: 3, playlists: 1 })[0]).toBe('Added 1 saved recording, 3 saved songs and 1 playlist.');
  });

  it('lw-data-21: a full shelf says, in one line, what from the backup did not fit; nothing else moves', () => {
    const base = { added: { notes: 2 }, already: 1, twins: 0, newer: 0 };
    const plain = mergeResultWords({ counts: base }).lines;
    const w = mergeResultWords({ counts: { ...base, full: { recordings: 12, songs: 0, playlists: 1, places: 0 } } }).lines;
    expect(w).toEqual(plain.concat(['12 saved recordings and 1 playlist from the backup didn’t fit: those lists were full, so this phone’s own were kept.']));
    expect(mergeResultWords({ counts: { ...base, full: { recordings: 1, songs: 0, playlists: 0, places: 0 } } }).lines.slice(-1)[0])
      .toBe('1 saved recording from the backup didn’t fit: that list was full, so this phone’s own were kept.');
    expect(mergeResultWords({ counts: { ...base, full: { recordings: 0, songs: 0, playlists: 0, places: 0 } } }).lines).toEqual(plain);
  });
  it('lw-data-21: with nothing else new, the sheet does not claim everything was already here when some did not fit', () => {
    const w = mergeResultWords({ counts: { added: {}, already: 5, twins: 0, newer: 0, full: { recordings: 0, songs: 0, playlists: 0, places: 40 } } }).lines;
    expect(w[0]).not.toMatch(/everything in the backup was already/);
    expect(w).toContain('40 places in recordings from the backup didn’t fit: that list was full, so this phone’s own were kept.');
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

/* lw-data-1 (audit data-2): Replace leaves its result here too. */
describe('a Replace\'s result', () => {
  useFaithfulLocks();
  const R = { kind: 'replace', token: 'r1', at: Date.now(), failed: false, date: '2026-07-01T12:00:00.000Z',
    now: ['180 notes', '30 highlights', '2 photos and voice notes'], was: ['212 notes', '1 bookmark'], problems: [] };
  it('says what the phone has now and what it had before', () => {
    const w = mergeResultWords(R);
    expect(w.title).toBe('Backup restored');
    expect(w.lines).toEqual(['This phone now has the backup from July 1, 2026: 180 notes, 30 highlights and 2 photos and voice notes.',
      'Before the restore it had 212 notes and 1 bookmark.']);
    expect(mergeResultWords({ ...R, was: [], now: [], date: null }).lines).toEqual(['This phone now has the backup.']);
    expect(mergeResultWords({ ...R, problems: ['1 error'] }).lines[2]).toBe('Also: 1 error.');
    expect(mergeResultWords({ kind: 'replace', failed: true }).title).toBe('The restore didn’t finish');
  });
  it('Done (gold) and Undo; Undo writes the copy back, its localStorage keys too, and the next boot says "Restore undone"', async () => {
    await saveMergeUndo({ token: 'r1', at: Date.now(), names: ['vot-notes'], pre: { 'vot-notes': { n1: {} } }, mediaBefore: ['m1'], votes: null, kind: 'replace', ls: { 'vot-note-draft': 'half', 'vot.journalRekey': null } });
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify(R));
    localStorage.setItem('vot.journalRekey', '2');
    const g = /** @type {any} */ (globalThis);
    g.IDBAdapter = { put: vi.fn(async () => {}), delete: vi.fn(async () => {}) };
    g.JournalMediaStore = { allIds: async () => ['m1', 'm-backup'], list: async () => [{ id: 'm1' }, { id: 'm-backup' }], delete: vi.fn(async () => {}) };
    render(<MergeResultSheet />);
    expect(await screen.findByText('Backup restored')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' }).className).toMatch(/\bis-primary\b/);
    const undo = await screen.findByRole('button', { name: 'Undo' });
    await act(async () => { fireEvent.click(undo); });
    await vi.waitFor(() => expect(localStorage.getItem('vot-merge-undone')).toBe('replace'), { timeout: 3000 });
    expect(g.IDBAdapter.put).toHaveBeenCalledWith('vot-notes', 'v', { n1: {} });
    expect(g.JournalMediaStore.delete).toHaveBeenCalledWith('m-backup');
    expect(g.JournalMediaStore.delete).not.toHaveBeenCalledWith('m1');
    expect(localStorage.getItem('vot-note-draft')).toBe('half');
    expect(localStorage.getItem('vot.journalRekey')).toBeNull();
    cleanup();
    const toast = vi.fn(); g.showToast = toast;
    render(<MergeResultSheet />);
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0].text).toBe('Undone. This phone is back as it was.');
    delete g.showToast; delete g.IDBAdapter; delete g.JournalMediaStore;
  });
  it('says where what he had still is, when a copy of it was kept', async () => {
    await saveMergeUndo({ token: 'r1', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null, kind: 'replace' });
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ ...R, kept: true }));
    render(<MergeResultSheet />);
    expect(await screen.findByText('Undo puts everything back as it was. What you had is also kept for a week, under Automatic copies.')).toBeTruthy();
  });
  // lw-data-26 (main CI red 5334dc773): the sheet showed at mount and its Undo only after the boot's lock and copy
  // reads, so for a moment it read 'Done' alone (a cut-off try: "The copy to undo it with is gone"). It shows once checked.
  it('lw-data-26: the sheet first shows with its Undo already in it, never without it while the copy is read', async () => {
    await saveMergeUndo({ token: 'r1', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null, kind: 'replace' });
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify(R));
    render(<MergeResultSheet />);
    expect(screen.queryByText('Backup restored')).toBeNull();
    await screen.findByText('Backup restored');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    cleanup();
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ kind: 'replace', token: 'r1', at: Date.now(), failed: true }));
    render(<MergeResultSheet />);
    expect(screen.queryByText('This can no longer be undone.')).toBeNull();
    await screen.findByText('The restore didn’t finish');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(screen.queryByText('This can no longer be undone.')).toBeNull();
  });
  it('a cut-off Replace offers "Undo"', async () => {
    await saveMergeUndo({ token: 'r1', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null, kind: 'replace' });
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ kind: 'replace', token: 'r1', at: Date.now(), failed: true }));
    render(<MergeResultSheet />);
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep it as it is' })).toBeTruthy();
  });
  it('one whose copy is gone says so, and says nothing of what Undo would do', async () => {
    for (const [kind, undo] of [['replace'], [undefined], ['replace', true]]) {
      localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ kind, undo, token: 'r1', at: Date.now(), failed: true }));
      render(<MergeResultSheet />);
      expect(await screen.findByText('This can no longer be undone.')).toBeTruthy();
      expect(screen.getByRole('dialog').textContent).not.toMatch(/Undo puts/);
      cleanup();
    }
  });
  it('Undo pressed when the copy was closed in another tab says nothing was undone', async () => {
    const toast = vi.fn(); /** @type {any} */ (globalThis).showToast = toast;
    expect(await runMergeUndo({ token: 'gone', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null, kind: 'replace' })).toBe(false);
    expect(toast.mock.calls[0][0].text).toBe('Nothing was undone. Close the app and open it again to see how things stand.');
    delete /** @type {any} */ (globalThis).showToast;
  });
  it('one that died before its marker reached the disk is known by its copy; one that runs in another tab is not shown', async () => {
    await saveMergeUndo({ token: 'r9', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null, kind: 'replace', status: 'running' });
    /** @type {any} */ let release; const isHeld = new Promise((r) => { void navigator.locks.request('votreader-backup-import', () => new Promise((go) => { release = go; r(undefined); })); });
    await isHeld;
    const { container, unmount } = render(<MergeResultSheet />);
    await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
    expect(container.innerHTML).toBe('');
    unmount(); release();
    render(<MergeResultSheet />);
    expect(await screen.findByText('The restore didn’t finish')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });
  it('a failed Undo names the restore', async () => {
    const toast = vi.fn(); /** @type {any} */ (globalThis).showToast = toast;
    const g = /** @type {any} */ (globalThis);
    g.IDBAdapter = { put: vi.fn(async () => { throw new Error('quota'); }), delete: vi.fn(async () => {}) };
    g.JournalMediaStore = { allIds: async () => [], list: async () => [], delete: async () => {} };
    const x = { token: 'x', at: Date.now(), names: ['vot-notes'], pre: { 'vot-notes': {} }, mediaBefore: [], votes: null, kind: /** @type {'replace'} */ ('replace') };
    await saveMergeUndo(x);   // lw-data-16: Undo acts only on a record that is there
    expect(await runMergeUndo(x)).toBe(false);
    expect(toast.mock.calls[0][0].text).toBe('Couldn’t undo it just now. Try again.');
    delete g.showToast; delete g.IDBAdapter; delete g.JournalMediaStore;
  });
});

describe('MergeResultSheet', () => {
  useFaithfulLocks();
  const copy = { token: 't1', at: Date.now(), names: [], pre: {}, mediaBefore: [], votes: null };
  it('shows the result with Done (gold) and Undo while its copy is there; Done drops both', async () => {
    await saveMergeUndo(copy);
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: 't1', at: Date.now(), counts: { added: { notes: 2 }, already: 1, twins: 0, newer: 0 } }));
    render(<MergeResultSheet />);
    expect(await screen.findByText('Backup added')).toBeTruthy();
    expect(screen.getByText('Added 2 notes.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' }).className).toMatch(/\bis-primary\b/);
    await screen.findByRole('button', { name: 'Undo' });
    expect(screen.getByText('Undo puts everything back as it was, until you close this.')).toBeTruthy();   // any way of closing it drops the copy, not only Done
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done' })); });
    expect(localStorage.getItem(MERGE_RESULT_KEY)).toBeNull();
    await vi.waitFor(async () => expect(await readMergeUndo()).toBeNull());
    expect(screen.queryByText('Backup added')).toBeNull();
  });
  it('offers no Undo when the copy is another merge\'s or too old', async () => {
    await saveMergeUndo({ ...copy, token: 'other' });
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: 't1', at: Date.now(), counts: { added: { notes: 1 }, already: 0, twins: 0, newer: 0 } }));
    render(<MergeResultSheet />);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByText(/Undo puts everything back/)).toBeNull();
  });
  it('merge-2: Undo tapped while this page holds the backup lock for 300 ms still lands, the button saying it is working', async () => {
    await saveMergeUndo(copy);
    localStorage.setItem(MERGE_RESULT_KEY, JSON.stringify({ token: 't1', at: Date.now(), counts: { added: { notes: 2 }, already: 0, twins: 0, newer: 0 } }));
    const toast = vi.fn(); /** @type {any} */ (globalThis).showToast = toast;
    const g = /** @type {any} */ (globalThis);
    g.IDBAdapter = { put: vi.fn(async () => {}), delete: vi.fn(async () => {}) };
    g.JournalMediaStore = { allIds: async () => [], list: async () => [], delete: async () => {} };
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
    expect(toast.mock.calls[0][0].text).toBe('Something else on this phone is still saving. Try again in a moment.');
    await hold;
    expect(await readMergeUndo()).not.toBeNull();
    delete (/** @type {any} */ (globalThis)).showToast;
  });
  it('nothing to show without a result', () => {
    const { container } = render(<MergeResultSheet />);
    expect(container.innerHTML).toBe('');
  });
});
