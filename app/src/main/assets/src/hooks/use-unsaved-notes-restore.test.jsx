/* useUnsavedNotesRestore (lw-data-24.12): once at start, when the note and mark stores have both loaded. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';

const h = vi.hoisted(() => {
  const mk = () => {
    const subs = new Set();
    return { ready: false, subs, isReady() { return this.ready; }, subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
      tell() { for (const cb of [...subs]) cb(); } };
  };
  return { notes: mk(), marks: mk(), restore: vi.fn() };
});
vi.mock('../stores/note-store.js', () => ({ NoteStore: h.notes }));
vi.mock('../stores/annotation-store.js', () => ({ AnnotationStore: h.marks }));
vi.mock('../utils/note-draft.js', () => ({ restoreUnsavedNotes: h.restore }));
import { useUnsavedNotesRestore } from './use-unsaved-notes-restore.js';

function Probe() { useUnsavedNotesRestore(); return null; }
beforeEach(() => { h.notes.ready = false; h.marks.ready = false; h.restore.mockClear(); });
afterEach(() => cleanup());

describe('useUnsavedNotesRestore', () => {
  it('waits for both stores, then runs once', () => {
    render(<Probe />);
    expect(h.restore).not.toHaveBeenCalled();
    act(() => { h.notes.ready = true; h.notes.tell(); });
    expect(h.restore).not.toHaveBeenCalled();
    act(() => { h.marks.ready = true; h.marks.tell(); });
    expect(h.restore).toHaveBeenCalledTimes(1);
    expect(h.restore).toHaveBeenCalledWith(h.notes, h.marks);
    act(() => { h.notes.tell(); h.marks.tell(); });
    expect(h.restore).toHaveBeenCalledTimes(1);
    expect(h.notes.subs.size + h.marks.subs.size).toBe(0);
  });

  it('runs at once when both are loaded already', () => {
    h.notes.ready = true; h.marks.ready = true;
    render(<Probe />);
    expect(h.restore).toHaveBeenCalledTimes(1);
  });
});
