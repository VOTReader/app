// @ts-nocheck -- the real stores on the classic globals
/* lane marks 12-27: the style and the colors of the note sheet change the text at once, and Cancel left them changed: a
   yellow highlight, "Add note", green, Wavy, Cancel, and the highlight stayed a green wavy line. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { mergeAnnotationsStore, mergeNotesStore } from '../../stores/store-merge.js';
import { NoteStore } from '../../stores/note-store.js';
import { NoteDefaultStore } from '../../stores/note-default-store.js';
import { NoteSheet } from './NoteSheet.jsx';
import { AnnotationActionChip } from './AnnotationActionChip.jsx';

const G = { ConfirmStrip, AnnotationStore, NoteStore, NoteDefaultStore, HL_COLORS: ['yellow', 'green'], NotebookStore: { get: () => null }, relativeDate: () => 'today' };
beforeEach(() => {
  Object.assign(globalThis, G);
  localStorage.clear();
  modalRegistry._reset();
  for (const s of [AnnotationStore, NoteStore, NoteDefaultStore]) s._resetForTests({ forceLoaded: true });
  AnnotationStore.replaceAll({ 'bible:john:3:16': [{ id: 'a', groupId: 'g', kind: 'highlight', color: 'yellow', start: 0, end: 3, text: 'For', created: 1, updated: 1 }] });
  NoteDefaultStore.set('highlight', 'blank');
});
afterEach(() => { cleanup(); localStorage.clear(); modalRegistry._reset(); for (const k of Object.keys(G)) delete globalThis[k]; });

const note = (body) => NoteStore.replaceAll({ g: { groupId: 'g', keys: ['bible:john:3:16'], fullText: 'For', body, color: 'yellow', notebookIds: [], created: 1, updated: 1 } });
const greenWavy = () => { fireEvent.click(screen.getByRole('radio', { name: /green/i })); fireEvent.click(screen.getByText('Wavy')); };
const look = () => { const a = AnnotationStore.get('bible:john:3:16')[0]; return a.kind + ' ' + a.color; };

describe('NoteSheet: Cancel puts back the look he found', () => {
  it('a new note on a highlight he had: the highlight is as it was, and so is the next note', () => {
    note('');
    render(<NoteSheet groupId="g" startInEditMode={true} freshGroup={false} onClose={() => {}} />);
    greenWavy();
    expect(look()).toBe('squiggle green');
    fireEvent.click(screen.getByText('Cancel'));
    expect(look()).toBe('highlight yellow');
    expect(NoteStore.get('g')).toBeFalsy();
    expect(NoteDefaultStore.get()).toEqual({ style: 'highlight', color: 'blank' });
  });

  it.each([['Cancel', { style: 'highlight', color: 'blank' }], ['Save', { style: 'highlight', color: 'yellow' }]])('"Add note" on a yellow mark, then %s: what the next note looks like', (button, next) => {
    const chip = render(<AnnotationActionChip chip={{ x: 1, y: 1, hlKey: 'bible:john:3:16', groupId: 'g' }} onClose={() => {}} onNoteRequest={() => {}} />);
    fireEvent.click(screen.getByText('Add note'));
    chip.unmount();
    render(<NoteSheet groupId="g" startInEditMode={true} freshGroup={false} onClose={() => {}} />);
    if (button === 'Save') fireEvent.change(document.querySelector('.note-sheet-textarea'), { target: { value: 'My words' } });
    fireEvent.click(screen.getByText(button));
    expect(NoteDefaultStore.get()).toEqual(next);
    expect(look()).toBe('highlight yellow');
  });

  it('a note he had, edited: words and look both go back', () => {
    note('My words');
    render(<NoteSheet groupId="g" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Edit'));
    greenWavy();
    fireEvent.change(document.querySelector('.note-sheet-textarea'), { target: { value: 'Other words' } });
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(look()).toBe('highlight yellow');
    expect(NoteStore.get('g')).toMatchObject({ body: 'My words', color: 'yellow' });
  });

  it('a color tried and taken back by hand, then Cancel: the next note is as it was too', () => {
    note('My words');
    render(<NoteSheet groupId="g" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByRole('radio', { name: /green/i }));
    fireEvent.click(screen.getByRole('radio', { name: /yellow/i }));
    fireEvent.click(screen.getByText('Cancel'));
    expect(look()).toBe('highlight yellow');
    expect(NoteDefaultStore.get()).toEqual({ style: 'highlight', color: 'blank' });
  });

  it('Save keeps what he chose, and so does a tap beside the sheet with nothing typed', () => {
    note('My words');
    const { container } = render(<NoteSheet groupId="g" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Edit'));
    greenWavy();
    fireEvent.click(screen.getByText('Save'));
    expect(look()).toBe('squiggle green');
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.click(screen.getByText('Underline'));
    fireEvent.click(container.querySelector('.note-sheet-overlay'));
    expect(look()).toBe('underline green');
  });
});

/* A highlight taken away in one window while its note is written in another leaves the note without a mark. It stands in
   Notes, and a tap on it did nothing: the sheet drew nothing, and the next Back closed that nothing. */
describe('NoteSheet: a note whose mark is gone', () => {
  it('opens, reads, and keeps an edit; there is no look to choose', () => {
    note('My words');
    AnnotationStore.replaceAll({});
    render(<NoteSheet groupId="g" startInEditMode={false} onClose={() => {}} />);
    expect(screen.getByText('My words')).toBeTruthy();
    fireEvent.click(screen.getByText('Edit'));
    expect(screen.queryByText('How it looks in the text')).toBeNull();
    fireEvent.change(document.querySelector('.note-sheet-textarea'), { target: { value: 'Other words' } });
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByText('Yes, discard'));
    expect(NoteStore.get('g').body).toBe('My words');
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(document.querySelector('.note-sheet-textarea'), { target: { value: 'Other words' } });
    fireEvent.click(screen.getByText('Save'));
    expect(NoteStore.get('g').body).toBe('Other words');
    expect(AnnotationStore.all()).toEqual({});
  });

  it('Cancel leaves the marks as they are when they come back meanwhile (Undo in the other window)', () => {
    note('My words');
    const marks = JSON.parse(JSON.stringify(AnnotationStore.all()));
    AnnotationStore.replaceAll({});
    render(<NoteSheet groupId="g" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Edit'));
    act(() => { AnnotationStore.replaceAll(marks); });
    fireEvent.click(screen.getByText('Cancel'));
    expect(look()).toBe('highlight yellow');
  });

  it('a note deleted in the other window and saved here comes back with its mark, as it looked', () => {
    note('My words');
    const before = JSON.parse(JSON.stringify({ marks: AnnotationStore.all(), notes: NoteStore.all() }));
    render(<NoteSheet groupId="g" startInEditMode={false} onClose={() => {}} />);
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.change(document.querySelector('.note-sheet-textarea'), { target: { value: 'Other words' } });
    fireEvent.click(screen.getByText('Save'));
    // What this window writes once it finds the other's delete on the disk (cached-store.js).
    expect(mergeNotesStore(before.notes, NoteStore.all(), {}).g.body).toBe('Other words');
    expect(mergeAnnotationsStore(before.marks, AnnotationStore.all(), {})['bible:john:3:16']).toHaveLength(1);
    expect(look()).toBe('highlight yellow');
  });
});
