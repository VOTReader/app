// @ts-nocheck — bare-name globals, same reality as the sibling suites
/* JournalEditorScreen — id-datasafe2 161: Bold / Italic / Scripture buttons.
   A text block holding a selection shows a slim B / I / Scripture row; it
   marks the selection in the markup the viewer renders (**, _, {{ref:}}),
   takes the marks off a second press, and asks for a reference when the
   selected words are not one. No selection, no row. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { JournalEditorScreen } from './JournalEditorScreen.jsx';
import { jrnRawCaret } from './JournalViewerScreen.jsx';
import { blockPlainText } from '../../stores/journal-mark-rekey.js';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { createPressDrag } from '../../utils/press-drag.js';
import { parseRefStr } from '../../data/scripture-resolution.js';

vi.mock('../../data/journal-helpers.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalHelpers() { return 'JournalHelpers' in globalThis ? /** @type {any} */ (globalThis).JournalHelpers : real.JournalHelpers; } }; });

const OWN = ['parseRefStr'];
let saved;
beforeEach(() => {
  saved = OWN.map((n) => Object.getOwnPropertyDescriptor(globalThis, n));
  vi.useFakeTimers();
  localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });
  globalThis.JournalStore = JournalStore;
  globalThis.JournalHelpers = JournalHelpers;
  globalThis.createPressDrag = createPressDrag;
  globalThis.parseRefStr = parseRefStr;
  globalThis.JournalMediaStore = { compressImage: vi.fn(), put: vi.fn(), delete: vi.fn() };
  globalThis.showToast = vi.fn();
  globalThis.hideToast = vi.fn();
  globalThis.StorageHealth = { onWriteFailure: () => {}, onWriteSuccess: () => {} };   // a landed save reports success (fake-indexeddb)
  globalThis.ScreenLayout = ({ navChildren, children }) => React.createElement('div', null, navChildren, children);
  globalThis.LibraryNav = () => null;
  globalThis.ConfirmStrip = () => null;
  globalThis.JournalImageBlock = () => null;
  globalThis.JournalAudioBlock = () => null;
  globalThis.JournalBlockView = () => null;
  globalThis.JournalInsertSheet = () => null;
  globalThis.JournalRecordingSheet = () => null;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  OWN.forEach((n, i) => { if (saved[i]) Object.defineProperty(globalThis, n, saved[i]); else delete globalThis[n]; });
});

function openEntry(text) {
  const entry = JournalStore.add({ title: 't', blocks: [{ id: 'b1', type: 'p', text }] });
  render(React.createElement(JournalEditorScreen, { entryId: entry.id, onBack: () => {} }));
  return document.querySelector('[data-block-id="b1"] textarea');
}

function select(ta, start, end) {
  act(() => { ta.focus(); ta.setSelectionRange(start, end); fireEvent.select(ta); });
}

const row = () => document.querySelector('.jrn-fmt-row');
const press = (cls) => act(() => { fireEvent.click(document.querySelector('.jrn-fmt-row .' + cls)); });

describe('JournalEditorScreen — B / I / Scripture row (id-datasafe2 161)', () => {
  it('shows only while the block holds a selection', () => {
    const ta = openEntry('a word here');
    expect(row()).toBeNull();
    select(ta, 2, 6);
    expect(row()).not.toBeNull();
    expect(row().getAttribute('role')).toBe('toolbar');
    for (const el of [row(), ...row().querySelectorAll('button')]) expect(fireEvent.mouseDown(el), 'on a button or beside it: the words stay selected').toBe(false);
    select(ta, 4, 4);
    expect(row()).toBeNull();
  });

  it('Bold marks the selection, keeps it on the words, and a second press takes the marks off', () => {
    const ta = openEntry('a word here');
    select(ta, 2, 6);
    press('jrn-fmt-bold');
    expect(ta.value).toBe('a **word** here');
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([4, 8]);
    press('jrn-fmt-bold');
    expect(ta.value).toBe('a word here');
  });

  it('Italic marks the selection', () => {
    const ta = openEntry('a word here');
    select(ta, 2, 6);
    press('jrn-fmt-italic');
    expect(ta.value).toBe('a _word_ here');
  });

  it('Scripture marks a reference', () => {
    const ta = openEntry('see John 3:16 now');
    select(ta, 4, 13);
    press('jrn-fmt-ref');
    expect(ta.value).toBe('see {{ref:John 3:16}} now');
  });

  it('Scripture asks for a reference when the words are not one', () => {
    const tb = openEntry('just some words');
    select(tb, 0, 4);
    press('jrn-fmt-ref');
    expect(tb.value).toBe('just some words');
    expect(globalThis.showToast).toHaveBeenCalledWith(expect.objectContaining({ id: 'vot-toast-journal-fmt' }));
  });

  it('the row goes when focus leaves for anything but the row', () => {
    const ta = openEntry('a word here');
    select(ta, 2, 6);
    act(() => { fireEvent.blur(ta, { relatedTarget: row().querySelector('button') }); });
    expect(row()).not.toBeNull();
    act(() => { fireEvent.blur(ta, { relatedTarget: document.body }); });
    expect(row()).toBeNull();
  });
});

describe('JournalEditorScreen: marks are drawn until the part is written in', () => {
  const TEXT = 'Read: **grace upon** and {{ref:John 1:16}}, _nothing_ of mine';
  const drawn = () => document.querySelector('.jrn-drawn');

  it('at rest the words stand as they are read, for the eyes alone; with the caret in it the part shows its text', () => {
    const ta = openEntry(TEXT);
    expect(drawn().textContent).toBe('Read: grace upon and John 1:16, nothing of mine');
    expect(drawn().getAttribute('aria-hidden')).toBe('true');
    expect(drawn().querySelector('[tabindex], [role]')).toBeNull();
    act(() => ta.focus());
    expect(drawn()).toBeNull();
    expect(ta.value).toBe(TEXT);
    act(() => ta.blur());
    expect(drawn()).not.toBeNull();
  });

  it('a tap on the drawn words brings the caret, and words without marks are only the field', () => {
    const ta = openEntry(TEXT);
    act(() => { fireEvent.click(drawn()); });
    expect(document.activeElement).toBe(ta);
    cleanup();
    openEntry('two * three _ four');
    expect(drawn()).toBeNull();
  });

  it('a place in the drawn words is the same letter in the text', () => {
    const words = 'Read: grace upon and John 1:16, nothing of mine';
    for (const w of ['Read', 'upon', 'and', 'John', '1:16', 'nothing', 'mine']) {
      const at = jrnRawCaret(TEXT, words.indexOf(w) + 1);
      expect(TEXT.slice(at - 1).startsWith(w), w).toBe(true);
    }
    expect(jrnRawCaret(TEXT, 999)).toBe(TEXT.length);
  });

  it('and inside marks that stand in other marks', () => {
    const text = 'Read **grace _alone_ and {{ref:John 3:16}} here** now', words = 'Read grace alone and John 3:16 here now';
    openEntry(text);
    expect(drawn().textContent).toBe(words);
    for (const w of words.split(' ')) {
      const at = jrnRawCaret(text, words.indexOf(w) + 1);
      expect(text.slice(at - 1).startsWith(w), w).toBe(true);
    }
  });

  it('a web address keeps its _, as text and for the caret; an italic word beside it is one', () => {
    const LINK = 'https://www.thevolumesoftruth.com/Honor_Not_the_Day_of_the_Dead..._Honor_God', text = LINK + ' and _this_ too';
    openEntry(text);
    expect(drawn().textContent).toBe(LINK + ' and this too');
    expect([...drawn().querySelectorAll('em')].map((e) => e.textContent)).toEqual(['this']);
    expect(jrnRawCaret(text, LINK.length + 6)).toBe(LINK.length + 7);
    expect(blockPlainText({ type: 'p', text })).toBe(LINK + ' and this too');
  });
});
