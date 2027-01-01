// @ts-nocheck -- the real stores on the classic globals
/* His list of notes, and his notebooks: naming one, filling one, and deleting. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { NotesIndexScreen } from './NotesIndexScreen.jsx';
import { AnswersSaved } from './AnswersSaved.jsx';
import { NotebookPickerSheet } from '../sheets/NotebookPickerSheet.jsx';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { NoteRow } from '../components/NoteRow.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { NotebookStore } from '../../stores/notebook-store.js';
import { noteSourceSegments } from '../../utils/note-source.js';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap, box, write, back, memoryDisk } from '../test-utils.js';

const KEY = 'bible:genesis:1:1', SAVE = /^save$|^create$/i, CANCEL = /^cancel$/i, YES = /^yes/i, UNDO = /undo/i, NEW = /^new notebook$/i, RENAME = /^rename/i;
const OPTIONS = /notebook (options|menu)/i, NOTE_OPTIONS = /note (options|menu)/i, DELETE = /^delete( note| notebook)?$/i, WITH_HIGHLIGHT = /^delete.*highlight/i, REMOVE = /^remove/i;
const G = {
  ReactDOM, ConfirmStrip, NoteRow, AnnotationStore, NoteStore, NotebookStore, noteSourceSegments, normalizeExcerptDisplay, HL_COLORS: ['yellow', 'green'],
  noteSourceLabel: () => 'Genesis 1:1', relativeDate: () => 'today', LibraryNav: () => null, ScreenLayout: ({ children, utility }) => <div>{utility?.menu}{children}</div>,
};
let psalms, prayers;

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk();
  Object.assign(globalThis, G);
  localStorage.clear(); modalRegistry._reset(); _resetToasts();
  for (const s of [AnnotationStore, NoteStore, NotebookStore]) s._resetForTests({ forceLoaded: true });
  [psalms, prayers] = ['Psalms', 'Prayers'].map((n) => NotebookStore.add(n).id);
  NoteStore.replaceAll({ g: { groupId: 'g', keys: [KEY], fullText: 'In the beginning', body: 'mine', color: 'yellow', notebookIds: [prayers], created: 1, updated: 1 } });
  AnnotationStore.replaceAll({ [KEY]: [{ id: 'a', groupId: 'g', kind: 'highlight', color: 'yellow', start: 0, end: 16, text: 'In the beginning', created: 1, updated: 1 }] });
});
afterEach(() => { cleanup(); modalRegistry._reset(); for (const k of Object.keys(G)) delete globalThis[k]; });

const names = () => NotebookStore.list().map((n) => n.name).sort(), on = () => NoteStore.get('g').notebookIds;

describe('the notebooks of a note', () => {
  const open = () => { const closed = vi.fn(); render(<NotebookPickerSheet groupId="g" onClose={closed} />); return closed; };

  it('are changed by Save, all at once, and by nothing else', () => {
    const closed = open();
    tap(/psalms/i); tap(/prayers/i);
    expect(on()).toEqual([prayers]);
    tap(SAVE);
    expect(on()).toEqual([psalms]);
    expect(closed).toHaveBeenCalled();
  });

  it('left with something changed, it asks; yes leaves them as they were', () => {
    const closed = open();
    tap(/psalms/i);
    back();
    expect(closed).not.toHaveBeenCalled();
    tap(YES);
    expect(closed).toHaveBeenCalled();
    expect(on()).toEqual([prayers]);
  });

  it('Save makes the notebook whose name still stands in the box, and the note is in it', () => {
    open();
    write('Hope');
    tap(SAVE);
    expect(names()).toEqual(['Hope', 'Prayers', 'Psalms']);
    expect(on()).toContain(NotebookStore.named('Hope').id);
  });
});

describe('his notebooks', () => {
  const open = () => { localStorage.setItem('vot-notes-tab', 'notebooks'); render(<NotesIndexScreen onBack={() => {}} onHome={() => {}} onOpenNote={() => {}} onNavigateToSource={() => {}} />); };
  const rename = (to) => { tap(OPTIONS); tap(RENAME); write(to); };

  it('a new one cannot take the name of another, nor change that one', () => {
    open();
    tap(NEW); write(' psalms '); tap(/^green/i); tap(SAVE);
    expect(names()).toEqual(['Prayers', 'Psalms']);
    expect(NotebookStore.get(psalms).color).toBeFalsy();
    write('Hope'); tap(SAVE);
    expect(NotebookStore.named('Hope').color).toBe('green');
  });

  it('the name of a new one, left half way, is there again', () => {
    open();
    tap(NEW); write('Hope'); back();
    expect(names()).toEqual(['Prayers', 'Psalms']);
    tap(NEW);
    expect(box().value).toBe('Hope');
  });

  it('a new name is kept by Save and by leaving, not by Cancel, and never one that another has', () => {
    open();
    tap(/^psalms/i);
    rename('Trust'); tap(CANCEL);
    expect(names()).toEqual(['Prayers', 'Psalms']);
    rename('Prayers'); tap(SAVE);
    expect(names()).toEqual(['Prayers', 'Psalms']);
    write('Trust'); tap(SAVE);
    expect(names()).toEqual(['Prayers', 'Trust']);
    rename('Faith'); back();
    expect(names()).toEqual(['Faith', 'Prayers']);
  });

  it('one that is deleted leaves its notes', () => {
    open();
    tap(/^prayers/i); tap(OPTIONS); tap(DELETE);
    expect(names()).toEqual(['Prayers', 'Psalms']);
    tap(DELETE);
    expect(names()).toEqual(['Psalms']);
    expect([NoteStore.get('g').body, on()]).toEqual(['mine', []]);
  });
});

describe('a note deleted from the list', () => {
  const open = () => { localStorage.setItem('vot-notes-tab', 'all-notes'); render(<NotesIndexScreen onBack={() => {}} onHome={() => {}} onOpenNote={() => {}} onNavigateToSource={() => {}} />); };
  const marks = () => AnnotationStore.get(KEY).length, words = () => NoteStore.get('g')?.body;

  it.each([['alone: its words stay highlighted', DELETE, 1], ['with its highlight', WITH_HIGHLIGHT, 0]])('%s, and Undo gives back what was there', (_what, which, left) => {
    open();
    tap(NOTE_OPTIONS); tap(DELETE);
    expect([words(), marks()]).toEqual(['mine', 1]);
    tap(which);
    expect([words(), marks()]).toEqual([undefined, left]);
    tap(UNDO);
    expect([words(), marks(), on()]).toEqual(['mine', 1, [prayers]]);
  });

  it('in Saved answers, also one whose paragraph the app has no more: its highlight goes with it, and Undo gives back both', () => {
    AnnotationStore.replaceAll({ 'wtlb:purity:9': [{ ...AnnotationStore.get(KEY)[0], text: 'Flee from it' }] });
    const kept = () => [words(), AnnotationStore.get('wtlb:purity:9').length];
    render(<AnswersSaved entries={[{ id: 'purity', title: 'Purity', paragraphs: [{ bid: 0, text: 'Another paragraph.' }] }]} onBack={() => {}} onOpenTopic={() => {}} />);
    tap(/options.*flee from it/i); tap(REMOVE);
    expect(kept()).toEqual(['mine', 1]);
    tap(REMOVE);
    expect(kept()).toEqual([undefined, 0]);
    tap(UNDO);
    expect(kept()).toEqual(['mine', 1]);
  });
});
