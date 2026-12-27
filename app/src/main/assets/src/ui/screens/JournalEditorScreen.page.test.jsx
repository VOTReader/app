// @ts-nocheck — bare-name globals, same reality as the sibling suites
/* The card of the page an entry was begun on ("John 3") did nothing while he wrote, and looking at the chapter again meant
   Done, reading, and finding the way back. A tap brings the page up over the entry, at his place in it; closing it returns to
   the caret, and the entry is what it was (sheets/JournalPageSheet.jsx). */

import 'fake-indexeddb/auto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as ReactDOM from 'react-dom';
import { render, fireEvent, act, cleanup, screen } from '@testing-library/react';
import { JournalEditorScreen } from './JournalEditorScreen.jsx';
import { JournalBlockView } from './JournalViewerScreen.jsx';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { passageCopy } from '../../utils/passage-copy.js';

vi.mock('../../data/journal-helpers.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalHelpers() { return 'JournalHelpers' in globalThis ? /** @type {any} */ (globalThis).JournalHelpers : real.JournalHelpers; } }; });

const JOHN = { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 15, text: 'that whoever believes in Him' }] }, { verses: [{ n: 16, text: 'For God so loved the world' }, { n: 17, text: 'For God did not send His Son' }] }] }] };
const LETTER = { id: 'wisdom', title: 'Wisdom', from: 'From The Lord', blocks: [
  { type: 'para', segments: [{ t: 'text', v: 'True wisdom is not of man.' }, { t: 'fn', n: 1 }] },
  { type: 'poetry', lines: [[{ t: 'text', v: 'Hear Me;' }], [{ t: 'text', v: 'and live.' }]] }] };
const own = ['_allBooks', '_matthew', '_bookTitle', 'StateStore', 'COL_BY_KEY', 'colLetterArr', 'JournalHelpers', '__loadBibleCorpus', 'BIBLE_KJV'];
let books, places, before;

beforeEach(() => {
  before = own.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });
  books = { john: JOHN }; places = {};
  Object.assign(globalThis, {
    JournalStore, createPressDrag,
    JournalHelpers: { ...JournalHelpers, resolveLetterCard: (_vol, id) => (id === 'wisdom' ? { title: 'Wisdom', eyebrow: 'Volume Four' } : null) },
    showToast: vi.fn(), hideToast: vi.fn(),
    ReactDOM, JournalBlockView, ScreenLayout: ({ children }) => <div className="screen-scroll">{children}</div>, LibraryNav: () => null, ConfirmStrip: () => null, JournalInsertSheet: () => null, JournalRecordingSheet: () => null,
    JournalMediaStore: { compressImage: vi.fn(), put: vi.fn(), delete: vi.fn() },
    StorageHealth: { onWriteFailure: () => {}, onWriteSuccess: () => {} },
    _allBooks: () => books, _matthew: () => null, _bookTitle: () => 'John',
    StateStore: { get: () => ({ settings: {}, tabs: [{ scrollPositions: places }] }) },
    COL_BY_KEY: new Map([['four', { volKey: 'four', kind: 'letter', label: 'Volume Four', letterScreen: 'four-letter' }]]),
    colLetterArr: () => [LETTER],
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  own.forEach((n, i) => { if (before[i]) Object.defineProperty(globalThis, n, before[i]); else delete globalThis[n]; });
});

const CHAPTER = { id: 'c1', type: 'chapter-card', bookId: 'john', chapter: 3 };
function open(card) {
  const entry = JournalStore.add({ title: '', blocks: [card, { id: 'b1', type: 'p', text: 'He gave. It is said first.' }] });
  render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
  const field = document.querySelector('[data-block-id="b1"] textarea');
  act(() => { field.focus(); field.setSelectionRange(8, 8); });
  return { field, entry };
}
const card = () => document.querySelector('.jrn-embed');
/** A finger's tap: what the press does to the focus, then the click. */
const tap = (el) => { const kept = !fireEvent.mouseDown(el); act(() => { if (!kept) el.focus(); fireEvent.click(el); }); };
const sheet = () => screen.queryByRole('dialog');
const words = () => [...sheet().querySelectorAll('.jrn-viewer-blocks > *')].map((p) => p.textContent);
const close = () => act(() => { fireEvent.click(screen.getByRole('button', { name: 'Close' })); });

describe('the page an entry is about, while it is written', () => {
  it('a tap on its card brings the chapter over the entry; closed, the caret is where it was and nothing is changed', () => {
    const { field, entry } = open(CHAPTER);
    const was = JSON.stringify(JournalStore.get(entry.id).blocks);
    expect(card().getAttribute('role')).toBe('button');
    tap(card());
    expect(screen.getByRole('dialog', { name: 'John 3' })).toBeTruthy();
    expect(words()).toEqual(['15that whoever believes in Him', '16For God so loved the world', '17For God did not send His Son']);
    expect(document.body.contains(field), 'the editor stays as it is underneath').toBe(true);
    close();
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([8, 8]);
    expect(field.value).toBe('He gave. It is said first.');
    expect(JSON.stringify(JournalStore.get(entry.id).blocks)).toBe(was);
  });

  it('in the Septuagint: the verses it has not say so, and the New Testament is in the Bible he read before', () => {
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'nkjv', label: 'NKJV' }, { id: 'kjv', label: 'KJV' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }]);
    vi.stubGlobal('BIBLE_LXX', { jeremiah: { 33: [{ n: 13, text: 'lxx 13' }] } });
    globalThis.BIBLE_KJV = { john: { 3: [15, 16, 17].map((n) => ({ n, text: 'kjv ' + n })) } };
    globalThis.StateStore = { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' }, tabs: [] }) };
    books.jeremiah = { id: 'jeremiah', title: 'Jeremiah', chapters: [{ num: 33, sections: [{ verses: [13, 14, 15].map((n) => ({ n, text: 'nkjv ' + n })) }] }] };
    open(CHAPTER);
    tap(card());
    expect(words()).toEqual(['KJV text: the Septuagint has no New Testament', '15kjv 15', '16kjv 16', '17kjv 17']);
    cleanup();
    open({ ...CHAPTER, bookId: 'jeremiah', chapter: 33 });
    tap(card());
    expect(words()).toEqual(['13lxx 13', '14-15Not in the Septuagint']);
    vi.unstubAllGlobals();
  });

  it('words copied from it name their verse, as on the page itself, to be put into the entry', () => {
    open(CHAPTER);
    tap(card());
    const range = document.createRange();
    range.selectNodeContents(sheet().querySelector('[data-place="bible:john:3:16"]'));
    expect(passageCopy(range)).toMatchObject({ body: 'For God so loved the world', reference: 'John 3:16 (NKJV)' });
    range.setEndAfter(sheet().querySelector('[data-place="bible:john:3:17"]'));
    expect(passageCopy(range)).toMatchObject({ body: '16 For God so loved the world\n17 For God did not send His Son', reference: 'John 3 (NKJV)' });
  });

  it('Back and Escape close the page, not the entry; Ctrl+Z over it undoes nothing', () => {
    const { field } = open(CHAPTER);
    fireEvent.change(field, { target: { value: 'He gave. It is said first. Amen' } });
    tap(card());
    expect(fireEvent.keyDown(sheet().querySelector('h2'), { key: 'z', ctrlKey: true }), 'nor the browser\u2019s own').toBe(false);
    act(() => { modalRegistry.peek().dismiss('back'); });
    expect(sheet()).toBeNull();
    expect(field.value).toBe('He gave. It is said first. Amen');
    expect(document.activeElement).toBe(field);
  });

  it('it opens at the verse he had at the top when he left the page, and again where he closed it', () => {
    places['john-3'] = { y: 900, at: 2, anchorKey: 'bible:john:3:16', anchorOff: 0 };
    places['plan/john-3'] = { y: 0, at: 1, anchorKey: 'bible:john:3:17', anchorOff: 0 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function() {
      const top = { 'bible:john:3:15': 0, 'bible:john:3:16': 120, 'bible:john:3:17': 240 }[this.getAttribute('data-place')] ?? 0;
      return { top, bottom: top + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: top };
    });
    open(CHAPTER);
    tap(card());
    const box = () => sheet().querySelector('.ui-sheet-body');
    expect(box().scrollTop).toBe(120);
    box().scrollTop = 200;
    close();
    tap(card());
    expect(box().scrollTop).toBe(200);
  });

  it('left near its top, over the first verse, the page opens at its beginning and not that far down', () => {
    places['john-3'] = { y: 200, at: 2, anchorKey: 'bible:john:3:15', anchorOff: -124 };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function() { return { top: 0, bottom: 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: 0 }; });
    open(CHAPTER);
    tap(card());
    expect(sheet().querySelector('.ui-sheet-body').scrollTop).toBe(0);
  });

  it('a letter: its words with their lines, without the footnote numbers', () => {
    open({ id: 'c1', type: 'letter-card', volKey: 'four', letterId: 'wisdom' });
    tap(card());
    expect(screen.getByRole('dialog', { name: 'Wisdom' })).toBeTruthy();
    expect(words()).toEqual(['From The Lord', 'True wisdom is not of man.', 'Hear Me;\nand live.']);
    expect([...sheet().querySelectorAll('[data-place]')].map((p) => p.dataset.place)).toEqual(['letter:wisdom:0', 'letter:wisdom:1']);
  });

  it('a letter whose paragraph is the last one\u2019s next line: right under it, and a header line keeps its break', () => {
    const para = (v, more) => ({ type: 'para', segments: [{ t: 'text', v }], ...more });
    globalThis.colLetterArr = () => [{ ...LETTER, forLine: 'For One Who Asked\nEven Though They Fell', blocks: [para('Hear Me.'), para('And live.', { tight: true })] }];
    open({ id: 'c1', type: 'letter-card', volKey: 'four', letterId: 'wisdom' });
    tap(card());
    expect(words()).toEqual(['From The Lord\nFor One Who Asked\nEven Though They Fell', 'Hear Me.', 'And live.']);
    expect([...sheet().querySelectorAll('.jrn-p')].map((p) => p.classList.contains('is-tight'))).toEqual([false, false, true]);
  });

  it('a study\u2019s prophecies stand under their names, each part under its own', () => {
    const study = { id: 'god-with-us', title: 'God With Us', blocks: [{ type: 'para', segments: [{ t: 'text', v: 'Behold.' }] }, { type: 'prophecy-group', label: 'One with God',
      ot: { blocks: [{ type: 'para', segments: [{ t: 'text', v: 'Hear, O Israel.' }] }] }, nt: { blocks: [{ type: 'para', segments: [{ t: 'text', v: 'I and My Father are one.' }] }] } }] };
    globalThis.BIBLE_STUDIES = [{ id: 'm', chapters: [study] }];
    globalThis.JournalHelpers.refKeyToEndpoint = () => ({ type: 'study-letter' });
    globalThis.JournalHelpers.resolveLetterCard = () => ({ title: 'God With Us', eyebrow: 'More Than a Man' });
    try {
      open({ id: 'c1', type: 'letter-card', volKey: 'study', letterId: 'god-with-us' });
      tap(card());
      expect(words()).toEqual(['Behold.', 'One with God', 'Old Testament Prophecy', 'Hear, O Israel.', 'Fulfilled in the New Testament', 'I and My Father are one.']);
      expect([...sheet().querySelectorAll('[data-place]')].map((p) => p.dataset.place), 'as its page keys them').toEqual(['letter:god-with-us:0', 'letter:god-with-us:1:ot:0', 'letter:god-with-us:1:nt:0']);
    } finally { delete globalThis.BIBLE_STUDIES; }
  });

  it('the Bible not here yet: it is asked for, and the page says so', async () => {
    books = {};
    globalThis.__loadBibleCorpus = vi.fn(() => Promise.reject(new Error('offline')));
    open(CHAPTER);
    tap(card());
    expect(words()).toEqual(['Loading\u2026']);
    await act(async () => { await Promise.resolve(); });
    expect(words()).toEqual(['These verses open once you are online.']);
  });

  it('from the line under a quote or a photo too: closed, the caret is in it again', () => {
    open(CHAPTER);
    const entry = JournalStore.all()[0];
    cleanup();
    JournalStore.update(entry.id, { blocks: [...entry.blocks, { id: 'q1', type: 'quote', text: 'A saying.', cite: 'Someone' }] });
    render(<JournalEditorScreen entryId={entry.id} onBack={() => {}} />);
    const cite = screen.getByLabelText('Quote citation');
    act(() => { cite.focus(); cite.setSelectionRange(3, 3); });
    tap(card());
    expect(sheet()).toBeTruthy();
    close();
    expect(document.activeElement).toBe(cite);
    expect(cite.selectionStart).toBe(3);
  });

  it('who was not writing gets no keyboard: the card has the focus again', () => {
    const { field } = open(CHAPTER);
    act(() => { field.blur(); });
    tap(card());
    close();
    expect(document.activeElement).toBe(card());
  });

  it('a letter that is gone, and a card of anything else, is no door here', () => {
    open({ id: 'c1', type: 'letter-card', volKey: 'four', letterId: 'gone' });
    expect(card().getAttribute('role')).toBeNull();
    cleanup();
    open({ id: 'c1', type: 'notebook-card', notebookId: 'n' });
    expect(card().getAttribute('role')).toBeNull();
  });
});
