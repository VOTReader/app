// @ts-nocheck -- the real stores on the classic globals
/* A mark that is tapped: another style or color, Remove, and a note on it. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { AnnotationActionChip } from './AnnotationActionChip.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { NoteDefaultStore } from '../../stores/note-default-store.js';
import { changeMarks } from '../../utils/annotation-undo.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap, memoryDisk } from '../test-utils.js';

const KEY = 'bible:john:3:16', REMOVE = /^remove/i, YES = /^yes/i, UNDO = /undo/i, ADD_NOTE = /add note/i;
const G = { ConfirmStrip, AnnotationStore, NoteStore, NoteDefaultStore, HL_COLORS: ['yellow', 'green', 'blue'] };

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk();
  Object.assign(globalThis, G);
  localStorage.clear(); modalRegistry._reset(); _resetToasts();
  for (const s of [AnnotationStore, NoteStore, NoteDefaultStore]) s._resetForTests({ forceLoaded: true });
  AnnotationStore.replaceAll({ [KEY]: [{ id: 'a', groupId: 'g', kind: 'highlight', color: 'green', start: 0, end: 7, text: 'For God', created: 1, updated: 1 }] });
});
afterEach(() => { cleanup(); for (const k of Object.keys(G)) delete globalThis[k]; });

const noted = () => NoteStore.replaceAll({ g: { groupId: 'g', keys: [KEY], fullText: 'For God', body: 'mine', color: 'green', notebookIds: [], created: 1, updated: 1 } });
const open = () => { const closed = vi.fn(); render(<AnnotationActionChip chip={{ x: 1, y: 1, hlKey: KEY, groupId: 'g' }} onClose={closed} onNoteRequest={() => {}} />); return closed; };
const mark = () => AnnotationStore.get(KEY).map((a) => a.kind + ' ' + a.color).join(), note = () => NoteStore.get('g') && [NoteStore.get('g').body, NoteStore.get('g').color].join(' ');

describe('a mark that is tapped', () => {
  it.each([['another color', /^blue/i, 'highlight blue', 'mine blue'], ['a line under it', /^underline/i, 'underline green', 'mine green'], ['a wavy one', /^wavy|squiggle/i, 'squiggle green', 'mine green']])('%s is kept at once, on its note too, and Undo gives back what it was', (_what, to, want, wantNote) => {
    noted();
    const closed = open();
    tap(to);
    expect([mark(), note()]).toEqual([want, wantNote]);
    expect(closed).toHaveBeenCalled();
    tap(UNDO);
    expect([mark(), note()]).toEqual(['highlight green', 'mine green']);
  });

  it('Remove asks first; then the mark goes with its note, and Undo brings both back', () => {
    noted();
    open();
    tap(REMOVE);
    expect(mark()).toBe('highlight green');
    tap(YES);
    expect([mark(), note()]).toEqual(['', null]);
    tap(UNDO);
    expect([mark(), note()]).toEqual(['highlight green', 'mine green']);
  });

  it('a note added to a mark just made: the Undo of the mark is offered no more, it would take the words from under the note', () => {
    changeMarks([KEY], 'Highlighted', () => 'g');
    expect(document.getElementById('vot-toast-mark-added').classList.contains('show')).toBe(true);
    open();
    tap(ADD_NOTE);
    expect(note()).not.toBeNull();
    expect(document.getElementById('vot-toast-mark-added').classList.contains('show')).toBe(false);
  });
});
