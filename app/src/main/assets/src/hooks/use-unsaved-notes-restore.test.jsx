/* useUnsavedNotesRestore (lw-data-24.12): once at start, when the note and mark stores have both loaded and the words
   that only the copy in IndexedDB still had are back (2026-12-27). */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => {
  const mk = () => {
    const subs = new Set();
    return { ready: false, subs, isReady() { return this.ready; }, subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
      tell() { for (const cb of [...subs]) cb(); } };
  };
  return { notes: mk(), marks: mk(), restore: vi.fn(), back: vi.fn(() => Promise.resolve()) };
});
vi.mock('../stores/note-store.js', () => ({ NoteStore: h.notes }));
vi.mock('../stores/annotation-store.js', () => ({ AnnotationStore: h.marks }));
vi.mock('../utils/note-draft.js', () => ({ restoreUnsavedNotes: h.restore, bringBackNoteDrafts: h.back }));
import { useUnsavedNotesRestore } from './use-unsaved-notes-restore.js';

function Probe() { useUnsavedNotesRestore(); return null; }
beforeEach(() => { h.notes.ready = false; h.marks.ready = false; h.restore.mockClear(); h.back.mockClear(); });
afterEach(() => cleanup());

describe('useUnsavedNotesRestore', () => {
  it('waits for both stores, then runs once', async () => {
    render(<Probe />);
    await act(async () => { h.notes.ready = true; h.notes.tell(); });
    expect(h.back).not.toHaveBeenCalled();   // a database that does not answer yet is not asked
    expect(h.restore).not.toHaveBeenCalled();
    await act(async () => { h.marks.ready = true; h.marks.tell(); });
    expect(h.back).toHaveBeenCalledTimes(1);
    expect(h.restore).toHaveBeenCalledTimes(1);
    expect(h.restore).toHaveBeenCalledWith(h.notes, h.marks);
    await act(async () => { h.notes.tell(); h.marks.tell(); });
    expect(h.restore).toHaveBeenCalledTimes(1);
    expect(h.notes.subs.size + h.marks.subs.size).toBe(0);
  });

  it('runs at once when both are loaded already', async () => {
    h.notes.ready = true; h.marks.ready = true;
    await act(async () => { render(<Probe />); });
    expect(h.restore).toHaveBeenCalledTimes(1);
  });

  it('the words the browser\'s death took from localStorage come back first, with what a failed save left among them', async () => {
    let land = () => {};
    h.back.mockReturnValueOnce(new Promise((r) => { land = () => r(undefined); }));
    h.notes.ready = true; h.marks.ready = true;
    await act(async () => { render(<Probe />); });
    expect(h.back).toHaveBeenCalledTimes(1);
    expect(h.restore).not.toHaveBeenCalled();
    await act(async () => { land(); });
    expect(h.restore).toHaveBeenCalledTimes(1);
  });
});
