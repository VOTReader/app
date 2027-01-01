// @ts-nocheck -- the real stores on the classic globals
/* The journal's Insert sheet: what a tap puts into the entry. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { JournalInsertSheet } from './JournalInsertSheet.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { JournalStore } from '../../stores/journal-store.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { NoteStore } from '../../stores/note-store.js';
import { NotebookStore } from '../../stores/notebook-store.js';
import { _bookmarkWords } from '../../utils/bookmark-source.js';
import { tap, memoryDisk } from '../test-utils.js';

const ENTRY = /journal entry/i, MORNING = /morning entry/i;
let picked;
const G = {
  JournalHelpers, JournalStore, BookmarkStore, NoteStore, NotebookStore, _bookmarkWords, COLLECTIONS: [{ label: 'Volume One', volKey: 'v1' }],
  __openLinkPickerForTarget: (_kind, give) => { picked = give; },
};

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk();
  Object.assign(globalThis, G);
  localStorage.clear(); modalRegistry._reset();
  for (const s of [JournalStore, BookmarkStore, NoteStore, NotebookStore]) s._resetForTests({ forceLoaded: true });
  BookmarkStore.replaceAll([{ id: 'named', hlKey: 'letter:the-wide-path', label: 'My turning point', created: 1, updated: 1 }, { id: 'newer', hlKey: 'letter:the-wide-path:4', label: 'The Wide Path', created: 2, updated: 2 }]);
  NoteStore.replaceAll({ ng1: { groupId: 'ng1', keys: ['bible:john:3:16'], fullText: 'For God', body: 'my thought', color: 'yellow', notebookIds: [], created: 1, updated: 1 } });
  JournalStore.replaceAll({ list: [{ id: 'je1', title: 'Morning Entry', created: 1, updated: 1, blocks: [
    { id: 'b1', type: 'p', text: 'first paragraph' }, { id: 'b2', type: 'divider' }, { id: 'b4', type: 'image', mediaId: 'm9', caption: 'sunrise' }] }] });
});
afterEach(() => { cleanup(); for (const k of Object.keys(G)) delete globalThis[k]; });

/** What the entry was given. */
function put(...taps) {
  const insert = vi.fn();
  render(<JournalInsertSheet onClose={() => {}} onInsertBlock={insert} />);
  taps.forEach((t) => (t instanceof RegExp ? tap(t) : t()));
  return insert.mock.calls.map(([b]) => b);
}

it.each([
  ['a paragraph', [/^paragraph/i], { type: 'p', text: '' }],
  ['a divider', [/^divider/i], { type: 'divider' }],
  ['a bookmark: of a page marked twice, the one the row is called by', [/^bookmark/i, /my turning point/i], { type: 'bookmark-card', bookmarkId: 'named' }],
  ['a note', [/^note$/i, /my thought/i], { type: 'note-card', noteGroupId: 'ng1' }],
  ['the notes in no notebook', [/^notebook/i, /not in a notebook/i], { type: 'notebook-card', notebookId: 'uncategorized' }],
  ['a whole entry', [ENTRY, MORNING, /whole entry/i], { type: 'journal-card', entryId: 'je1' }],
  ['words of another entry, and where they are from', [ENTRY, MORNING, /first paragraph/i], { type: 'journal-excerpt', text: 'first paragraph', originType: 'p', sourceJournalId: 'je1', sourceBlockId: 'b1' }],
  ['a photo of another entry: the same photo, not a copy', [ENTRY, MORNING, /sunrise/i], { type: 'image', mediaId: 'm9', sourceJournalId: 'je1' }],
])('%s', (_what, taps, block) => {
  const blocks = put(...taps);
  expect(blocks).toEqual([expect.objectContaining(block)]);
  expect(['b1', 'b2', 'b4', undefined]).not.toContain(blocks[0].id);   // an id of its own
});

describe('from the Bible and the Letters', () => {
  const CARD = /letter or chapter/i, WORDS = /^verse or passage/i, bible = { type: 'bible', bookId: 'psalms', chapter: 23 };
  it.each([
    ['words of a chapter', WORDS, { ...bible, verse: 1, verseEnd: 3, text: 'The LORD is my shepherd' }, [{ type: 'verse-block', ref: expect.stringMatching(/psalms? 23:1-3/i), text: 'The LORD is my shepherd' }]],
    ['a chapter', CARD, bible, [{ type: 'chapter-card', bookId: 'psalms', chapter: 23 }]],
    ['a letter', CARD, { type: 'letter', letterId: 'the-wide-path', collection: 'Volume One' }, [{ type: 'letter-card', volKey: 'v1', letterId: 'the-wide-path' }]],
    ['a letter that no volume has: nothing, no card that opens nothing', CARD, { type: 'letter', letterId: 'orphan', collection: 'Unknown' }, []],
    ['nothing chosen: nothing', CARD, null, []],
  ])('%s', (_what, from, target, blocks) => {
    expect(put(from, () => picked(target))).toEqual(blocks.map((b) => expect.objectContaining(b)));
  });
});
