// @ts-nocheck -- the real stores on the classic globals
/* A note: what he writes is kept, what he gives up is gone, and what he typed before a kill is offered again. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import { ConfirmStrip } from '../components/ConfirmStrip.jsx';
import { AnnotationStore } from '../../stores/annotation-store.js';
import { mergeAnnotationsStore, mergeNotesStore } from '../../stores/store-merge.js';
import { NoteStore } from '../../stores/note-store.js';
import { NoteDefaultStore } from '../../stores/note-default-store.js';
import { updateHolds } from '../../utils/update-hold.js';
import { _resetToasts } from '../../utils/toast.js';
import {
  NOTE_DRAFT_KEY, NOTE_DRAFT_DELAY_MS, NOTE_DRAFT_COPY_MS, readNoteDraft, writeNoteDraft, clearNoteDraftWhenSaved, copyNoteDrafts, bringBackNoteDrafts,
} from '../../utils/note-draft.js';
import { NoteSheet } from './NoteSheet.jsx';
import { tap, box, write, back, settle, hidePage, memoryDisk } from '../test-utils.js';

const KEY = 'bible:john:3:16', SAVE = /^save$|sheet-save/i, EDIT = /^(edit|write).*|empty-btn/i, CANCEL = /^cancel$|sheet-secondary/i, YES = /^yes.*|is-danger/i;
const GREEN = /^green$/i, WAVY = /wavy|squiggle/i, UNDERLINE = /^underline$|btn-underline/i;
const G = { ConfirmStrip, AnnotationStore, NoteStore, NoteDefaultStore, HL_COLORS: ['yellow', 'green'], NotebookStore: { get: () => null }, relativeDate: () => 'today' };
let closed;

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk();
  Object.assign(globalThis, G);
  localStorage.clear(); modalRegistry._reset(); _resetToasts();
  for (const s of [AnnotationStore, NoteStore, NoteDefaultStore]) s._resetForTests({ forceLoaded: true });
  AnnotationStore.replaceAll({ [KEY]: [{ id: 'a', groupId: 'g', kind: 'highlight', color: 'yellow', start: 0, end: 3, text: 'For', created: 1, updated: 1 }] });
  NoteDefaultStore.set('highlight', 'blank');
  closed = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); modalRegistry._reset(); for (const k of Object.keys(G)) delete globalThis[k]; });

const note = (body, more = {}) => NoteStore.replaceAll({ g: { groupId: 'g', keys: [KEY], fullText: 'For', body, color: 'yellow', notebookIds: [], created: 1, updated: 1, ...more } });
const open = (props = {}) => render(<NoteSheet groupId="g" startInEditMode={false} onClose={closed} {...props} />);
const fresh = (freshGroup) => { note(''); return open({ startInEditMode: true, freshGroup }); };   // the tap that made the note, and its highlight or not
const marks = () => AnnotationStore.get(KEY), look = () => marks()[0].kind + ' ' + marks()[0].color, words = () => NoteStore.get('g')?.body;

describe('a new note', () => {
  it('Save keeps its words, and the app says so once they are on the disk', async () => {
    fresh(true);
    write('a finished thought');
    tap(SAVE);
    expect(words()).toBe('a finished thought');
    expect(marks()).toHaveLength(1);
    expect(closed).toHaveBeenCalled();
    await settle(20);
    expect(document.getElementById('vot-toast-note-saved')).not.toBeNull();
  });

  it('one that could not be written is not said to be saved', async () => {
    vi.spyOn(NoteStore, 'whenSaved').mockResolvedValue(false);
    fresh(true);
    write('a finished thought');
    tap(SAVE);
    await settle(20);
    expect(document.getElementById('vot-toast-note-saved')).toBeNull();
  });

  it.each([['the highlight its tap made goes with it', true, 0], ['a highlight he had before stays', false, 1]])('closed with nothing written, it is gone; %s', (_what, made, left) => {
    fresh(made);
    back();
    expect(words()).toBeUndefined();
    expect(marks()).toHaveLength(left);
    expect(closed).toHaveBeenCalled();
  });

  it.each([['Cancel', () => tap(CANCEL)], ['Back', back]])('one he kept without words, opened from his list and left by %s, stays', (_way, leave) => {
    note('');
    open({ startInEditMode: true });
    leave();
    expect(words()).toBe('');
  });

  it('with words in it, closing asks first: Cancel goes on writing, yes gives them up', () => {
    fresh(true);
    write('half a thought');
    back();
    expect(words()).toBe('');
    expect(closed).not.toHaveBeenCalled();
    tap(CANCEL);
    expect(box().value).toBe('half a thought');
    back();
    tap(YES);
    expect(words()).toBeUndefined();
    expect(marks()).toHaveLength(0);
    expect(closed).toHaveBeenCalled();
  });
});

describe('Cancel puts back what he found', () => {
  it('a new note on a highlight he had: the highlight is as it was, and so is the next note', () => {
    fresh(false);
    tap(GREEN); tap(WAVY);
    expect(look()).toBe('squiggle green');
    tap(CANCEL);
    expect(look()).toBe('highlight yellow');
    expect(words()).toBeUndefined();
    expect(NoteDefaultStore.get()).toEqual({ style: 'highlight', color: 'blank' });
  });

  it('a note he had, edited: words and look both go back', () => {
    note('My words');
    open();
    tap(EDIT); tap(GREEN); tap(WAVY);
    write('Other words');
    tap(CANCEL); tap(YES);
    expect(look()).toBe('highlight yellow');
    expect(NoteStore.get('g')).toMatchObject({ body: 'My words', color: 'yellow' });
    expect(closed).not.toHaveBeenCalled();
  });

  it('Save keeps what he chose, and so does closing with nothing typed', () => {
    note('My words');
    open();
    tap(EDIT); tap(GREEN); tap(WAVY); tap(SAVE);
    expect(look()).toBe('squiggle green');
    tap(EDIT); tap(UNDERLINE);
    back();
    expect(look()).toBe('underline green');
  });
});

// The highlight taken away in one window while its note is written in another.
describe('a note whose mark is gone', () => {
  it('opens, and keeps an edit', () => {
    note('My words');
    AnnotationStore.replaceAll({});
    open();
    tap(EDIT);
    write('Other words');
    tap(SAVE);
    expect(words()).toBe('Other words');
    expect(AnnotationStore.all()).toEqual({});
  });

  it('deleted in the other window and saved here, it comes back with its mark', () => {
    note('My words');
    const before = structuredClone({ marks: AnnotationStore.all(), notes: NoteStore.all() });
    open();
    tap(EDIT);
    write('Other words');
    tap(SAVE);
    // What this window writes once it finds the other's delete on the disk (cached-store.js).
    expect(mergeNotesStore(before.notes, NoteStore.all(), {}).g.body).toBe('Other words');
    expect(mergeAnnotationsStore(before.marks, AnnotationStore.all(), {})[KEY]).toHaveLength(1);
  });
});

describe('written in another window meanwhile', () => {
  const there = (body) => act(() => NoteStore.update('g', { body }));   // as that window's save comes in here
  it('Edit begins with what the note says now', () => {
    note('My words.');
    open();
    there('My words. Theirs.');
    tap(EDIT);
    expect(box().value).toBe('My words. Theirs.');
  });

  it('Save keeps what came in while he wrote', () => {
    note('My words.');
    open();
    tap(EDIT);
    write('My words. Mine.');
    there('My words. Theirs.');
    tap(SAVE);
    expect(words()).toBe('My words. Mine. Theirs.');
  });
});

describe('Delete', () => {
  it('the note alone: its highlight stays, and Undo puts the note back as it was', () => {
    note('My words');
    open();
    tap(/^delete$/i); tap(/^delete( the)? note$/i);
    expect(words()).toBeUndefined();
    expect(look()).toBe('highlight yellow');
    expect(closed).toHaveBeenCalled();
    tap(/undo/i);
    expect(NoteStore.get('g')).toMatchObject({ body: 'My words', color: 'yellow', keys: [KEY], created: 1 });
  });

  it('the note and its highlight: both go, and Undo puts both back', () => {
    note('My words');
    open();
    tap(/^delete$/i); tap(/highlight/i);
    expect(words()).toBeUndefined();
    expect(marks()).toHaveLength(0);
    tap(/undo/i);
    expect(words()).toBe('My words');
    expect(look()).toBe('highlight yellow');
  });
});

it('an update of the app waits while a note is being written', () => {
  note('My words');
  open();
  expect(updateHolds()).toEqual([]);
  tap(EDIT);
  expect(updateHolds()).toHaveLength(1);
  tap(SAVE);
  expect(updateHolds()).toEqual([]);
});

describe('words typed and not saved outlive a kill', () => {
  const draft = () => readNoteDraft('g')?.body;
  const writing = (text, body = '') => { note(body); const r = open({ startInEditMode: true }); write(text); return r; };

  it.each([['the app goes to the background', hidePage], ['the page is closed', () => window.dispatchEvent(new Event('pagehide'))], ['the app crashes', () => cleanup()]])('written down as %s, and in the editor again when the note opens', (_when, kill) => {
    writing('teach me to number my days');
    kill();
    cleanup();
    open();
    expect(box().value).toBe('teach me to number my days');
    expect(words()).toBe('');
    tap(SAVE);
    expect(words()).toBe('teach me to number my days');
  });

  it('typed without a pause they are never more than a beat behind', () => {
    vi.useFakeTimers();
    writing('x');
    for (let i = 2; i <= 20; i++) {
      write('x'.repeat(i));
      act(() => { vi.advanceTimersByTime(100); });
      if (i > 4) expect((draft() || '').length).toBeGreaterThanOrEqual(i - 1 - NOTE_DRAFT_DELAY_MS / 100);
    }
  });

  it('Save lets them go once its write is on the disk; where that fails they stay, the note and its mark with them', async () => {
    let land;
    vi.spyOn(NoteStore, 'whenSaved').mockImplementation(() => new Promise((r) => { land = r; }));
    writing('after', 'before');
    tap(SAVE);
    expect(draft()).toBe('after');
    land(false);
    await settle();
    expect(draft()).toBe('after');
    const lost = JSON.parse(localStorage.getItem(NOTE_DRAFT_KEY)).drafts.g.lost;
    expect(lost.note).toMatchObject({ groupId: 'g', keys: [KEY] });
    expect(lost.segs).toHaveLength(1);
    tap(EDIT);
    write('after all');
    tap(SAVE);
    land(true);
    await settle();
    expect(draft()).toBeUndefined();
  });

  it('given up, they are gone for good', () => {
    writing('a change I do not want', 'kept');
    hidePage();
    expect(draft()).toBe('a change I do not want');
    tap(CANCEL); tap(YES);
    hidePage();
    expect(draft()).toBeUndefined();
    expect(words()).toBe('kept');
  });

  it('a note saved since (here or in another tab) is shown as it was saved', () => {
    note('saved later', { updated: 5000 });
    localStorage.setItem(NOTE_DRAFT_KEY, JSON.stringify({ v: 1, drafts: { g: { body: 'older words', ts: 4000 } } }));
    open();
    expect(box()).toBeNull();
    expect(document.body.textContent).toContain('saved later');
  });

  it.each([
    ['goes, and with it the highlight its tap made', 100000, 99990, 0, 0],
    ['goes, a highlight that stood before it stays', 100000, 40000, 0, 1],
    ['stays, where it had been kept without words', 100001, 99990, 1, 1],
  ])('a new note offered again and given up %s', (_what, updated, marked, notes, left) => {
    note('', { created: 100000, updated });
    AnnotationStore.replaceAll({ [KEY]: [{ ...marks()[0], created: marked }] });
    writeNoteDraft('g', 'the first words');
    open({ freshGroup: false });
    tap(CANCEL); tap(YES);
    expect(Object.keys(NoteStore.all())).toHaveLength(notes);
    expect(marks()).toHaveLength(left);
  });

  // Chrome puts localStorage on the disk many seconds later: the death of the whole browser took the words.
  it.each([['what he typed is offered again', () => {}, 'before it died'], ['what he gave up stays gone', () => { tap(CANCEL); tap(YES); }, undefined]])('the whole browser dies: %s', async (_what, then, left) => {
    await copyNoteDrafts();
    vi.useFakeTimers();
    writing('before it died', 'before');
    act(() => { vi.advanceTimersByTime(NOTE_DRAFT_COPY_MS * 2); });
    const typed = localStorage.getItem(NOTE_DRAFT_KEY);
    then();
    cleanup();
    for (const disk of [null, typed]) {   // localStorage as the disk had it: nothing, or a state from before
      localStorage.clear();
      if (disk) localStorage.setItem(NOTE_DRAFT_KEY, disk);
      await bringBackNoteDrafts();
      expect(draft()).toBe(left);
    }
  });

  it('on a full device the other notes\' words make room, the oldest first', () => {
    writeNoteDraft('a', 'A'); writeNoteDraft('b', 'B');
    const real = Storage.prototype.setItem;
    let calls = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (k, v) {
      if (++calls === 1) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    });
    expect(writeNoteDraft('c', 'C')).toBe(true);
    expect([readNoteDraft('a'), readNoteDraft('b').body, readNoteDraft('c').body]).toEqual([null, 'B', 'C']);
  });

  it('they wait for the newest write, and for a store that has loaded', async () => {
    const land = [];
    const store = { isReady: () => true, whenSaved() { return this._lastWrite; }, _lastWrite: new Promise((r) => { land.push(r); }) };
    writeNoteDraft('g', 'words');
    clearNoteDraftWhenSaved(store, 'g', 'words');
    store._lastWrite = new Promise((r) => { land.push(r); });
    land[0](true);
    await settle();
    expect(draft()).toBe('words');
    land[1](true);
    await settle();
    expect(draft()).toBeUndefined();
    writeNoteDraft('g', 'kept');
    clearNoteDraftWhenSaved({ isReady: () => false, whenSaved: () => Promise.resolve(true) }, 'g', 'kept');
    await settle();
    expect(draft()).toBe('kept');
  });
});
