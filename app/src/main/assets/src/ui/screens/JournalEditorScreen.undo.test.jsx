// @ts-nocheck — bare-name globals, same reality as the sibling suites
/* JournalEditorScreen — [16] session undo for destructive block actions.
   ═══════════════════════════════════════════════════════════════════════
   A confirmed block delete gets a 6s Undo toast (the tab-close idiom):
   snapshot {block, idx}, splice back on Undo. Pins:
     - delete → toast; Undo restores the block at its index;
     - the pristine-default-paragraph left by deleting the LAST block is
       replaced (not kept alongside) on restore;
     - media cleanup is DEFERRED past the undo window and SKIPPED when
       the user undid;
     - media cleanup still fires (same only-when-unreferenced rules)
       when the user did NOT undo;
     - the toast is body-level and outlives the screen by design, so Undo
       must still restore the block after Done/Home/Search unmounted the
       editor. The silent failure was setBlocks on an unmounted fiber: a
       no-op, while hideToast made the tap look like it had worked and the
       durable entry (written by the unmount flush) stayed block-less. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act, cleanup } from '@testing-library/react';
import { JournalEditorScreen } from './JournalEditorScreen.jsx';
import { JournalStore } from '../../stores/journal-store.js';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { createPressDrag } from '../../utils/press-drag.js';

/** What a press is given: a finger's own time, or a key's and TalkBack's 20 s while the press is still going on. */
const press = vi.hoisted(() => ({ byKey: false }));
vi.mock('../../utils/toast.js', async (importOriginal) => ({ .../** @type {any} */ (await importOriginal()), offerMs: (ms) => (press.byKey ? 20000 : ms) }));

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../../data/journal-helpers.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get JournalHelpers() { return 'JournalHelpers' in globalThis ? /** @type {any} */ (globalThis).JournalHelpers : real.JournalHelpers; } }; });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  JournalStore._resetForTests({ forceLoaded: true });
  globalThis.JournalStore = JournalStore;
  globalThis.JournalHelpers = JournalHelpers;
  globalThis.createPressDrag = createPressDrag;
  globalThis.JournalMediaStore = { compressImage: vi.fn(), put: vi.fn(), delete: vi.fn() };
  // showToast must materialize a real node — the undo wiring queries
  // #vot-toast-undo-journal for its button (production toast does the same).
  globalThis.showToast = vi.fn((opts) => {
    let el = document.getElementById(opts.id);
    if (!el) { el = document.createElement('div'); el.id = opts.id; document.body.appendChild(el); }
    if (opts.html) el.innerHTML = opts.html;
    if (opts.text) el.textContent = opts.text;
  });
  globalThis.hideToast = vi.fn((id) => { const el = document.getElementById(id); if (el) el.remove(); });
  globalThis.StorageHealth = { onWriteFailure: () => {}, onWriteSuccess: () => {} };   // a landed save reports success (fake-indexeddb)
  globalThis.ScreenLayout = ({ utility, children }) => React.createElement('div', null, utility && utility.lead, utility && utility.actions, utility && utility.menu, children);
  globalThis.LibraryNav = () => null;
  globalThis.ConfirmStrip = ({ onConfirm }) =>
    React.createElement('button', { 'data-testid': 'confirm-del', onClick: onConfirm }, 'confirm');
  globalThis.JournalImageBlock = () => null;
  globalThis.JournalAudioBlock = () => null;
  globalThis.JournalBlockView = () => null;
  globalThis.JournalInsertSheet = () => null;
  globalThis.JournalRecordingSheet = () => null;
});

afterEach(async () => {
  cleanup();
  await vi.advanceTimersByTimeAsync(300);   // a save under way holds the journal's lock, which the next test's would wait for
  vi.useRealTimers();
  vi.restoreAllMocks();
  const t = document.getElementById('vot-toast-undo-journal');
  if (t) t.remove();
});

const flushTimers = (ms) => act(() => { vi.advanceTimersByTime(ms); });
/** It is deleted once the disk has said that no entry names it. @param {string} id */
const deleted = async (id) => { await act(async () => { await vi.advanceTimersByTimeAsync(500); }); expect(globalThis.JournalMediaStore.delete).toHaveBeenCalledWith(id); };

function openEntry(blocks) {
  const entry = JournalStore.add({ title: 't', blocks });
  render(React.createElement(JournalEditorScreen, { entryId: entry.id, onBack: () => {} }));
  return entry;
}

/** The bar's ⋯, Move or delete parts: a text part shows its × and its handle only then. */
function arrange() {
  fireEvent.click(document.querySelector('button[aria-label="Entry options"]'));
  fireEvent.click([...document.querySelectorAll('button')].find((b) => /Move or delete parts/.test(b.textContent || '')));
}

function deleteFirstBlock() {
  if (!document.querySelector('.jrn-block .jrn-block-del-btn')) arrange();
  fireEvent.click(document.querySelectorAll('.jrn-block-del-btn')[0]);
  fireEvent.click(document.querySelector('[data-testid="confirm-del"]'));
  flushTimers(1); // the macrotask that shows the toast + arms cleanup
}

describe('JournalEditorScreen — [16] Undo survives the screen it was raised on', () => {
  it('restores the block through the store after the editor unmounted', () => {
    const entry = openEntry([
      JournalHelpers.newBlock('p', { text: 'first' }),
      JournalHelpers.newBlock('p', { text: 'second' }),
    ]);
    deleteFirstBlock();

    // Done / Home / Search: the screen unmounts and its cleanup durably
    // writes the block-less entry. The body-level toast stays up, with a
    // live Undo button, over whatever screen came next.
    cleanup();
    expect(JournalStore.get(entry.id).blocks.map((b) => b.text)).toEqual(['second']);

    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    expect(JournalStore.get(entry.id).blocks.map((b) => b.text)).toEqual(['first', 'second']);
  });

  it('is a quiet no-op when the entry itself is gone by the time Undo is tapped', () => {
    const entry = openEntry([
      JournalHelpers.newBlock('p', { text: 'first' }),
      JournalHelpers.newBlock('p', { text: 'second' }),
    ]);
    deleteFirstBlock();
    cleanup();
    JournalStore.remove(entry.id);      // deleted from the hub while the toast was up
    globalThis.hideToast.mockClear();

    expect(() => {
      act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    }).not.toThrow();
    expect(globalThis.hideToast).toHaveBeenCalledWith('vot-toast-undo-journal');
    expect(JournalStore.get(entry.id)).toBeNull();   // not resurrected
  });
});

describe('JournalEditorScreen — [16] session undo', () => {
  it('delete shows the Undo toast; Undo restores the block at its index', () => {
    openEntry([
      JournalHelpers.newBlock('p', { text: 'first' }),
      JournalHelpers.newBlock('p', { text: 'second' }),
    ]);
    deleteFirstBlock();
    expect(globalThis.showToast).toHaveBeenCalledWith(expect.objectContaining({ id: 'vot-toast-undo-journal' }));
    expect(Array.from(document.querySelectorAll('.jrn-block-textarea')).map((t) => t.value)).toEqual(['second']);
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    expect(Array.from(document.querySelectorAll('.jrn-block-textarea')).map((t) => t.value)).toEqual(['first', 'second']);
  });

  it('restoring after deleting the LAST block replaces the pristine default paragraph', () => {
    openEntry([JournalHelpers.newBlock('p', { text: 'only' })]);
    deleteFirstBlock();
    // Deletion left the default empty paragraph.
    expect(Array.from(document.querySelectorAll('.jrn-block-textarea')).map((t) => t.value)).toEqual(['']);
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    expect(Array.from(document.querySelectorAll('.jrn-block-textarea')).map((t) => t.value)).toEqual(['only']);
  });

  it('media cleanup is deferred past the window and SKIPPED when undone', () => {
    openEntry([
      { ...JournalHelpers.newBlock('image', {}), mediaId: 'm1' },
      JournalHelpers.newBlock('p', { text: 'keep' }),
    ]);
    deleteFirstBlock();
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled(); // not yet
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    flushTimers(8000);
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled(); // undone → never
  });

  it('media cleanup waits for the page to be left when NOT undone: until then the bar\'s Undo can bring the photo back', async () => {
    openEntry([
      { ...JournalHelpers.newBlock('image', {}), mediaId: 'm2' },
      JournalHelpers.newBlock('p', { text: 'keep' }),
    ]);
    deleteFirstBlock();
    flushTimers(8000);
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    cleanup();
    await deleted('m2');
  });

  it('left inside the window, the media goes when the window closes', async () => {
    openEntry([
      { ...JournalHelpers.newBlock('image', {}), mediaId: 'm3' },
      JournalHelpers.newBlock('p', { text: 'keep' }),
    ]);
    deleteFirstBlock();
    cleanup();
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    flushTimers(7000);
    await deleted('m3');
  });
});

/* n4-06 (sweep 2): a deleted block's marks went nowhere - listed in the Library,
   painted nowhere. The confirm now names them, and once the Undo window has
   passed they go with the block; an Undo keeps them. */
describe('JournalEditorScreen - a deleted block takes its marks (n4-06)', () => {
  it('the confirm names the block\'s marks', () => {
    globalThis.ConfirmStrip = ({ onConfirm, question }) =>
      React.createElement('button', { 'data-testid': 'confirm-del', 'data-q': question, onClick: onConfirm }, 'confirm');
    const sum = vi.spyOn(JournalStore, 'associatedDataSummary').mockReturnValue('2 highlights and 1 note');
    const first = JournalHelpers.newBlock('p', { text: 'first' });
    const entry = openEntry([first, JournalHelpers.newBlock('p', { text: 'second' })]);
    arrange();
    fireEvent.click(document.querySelectorAll('.jrn-block-del-btn')[0]);
    expect(sum).toHaveBeenCalledWith(entry.id, first.id);
    expect(document.querySelector('[data-testid="confirm-del"]').getAttribute('data-q')).toBe('Delete this and its 2 highlights and 1 note?');
  });

  it('purges them once the page is left, against the editor\'s live blocks', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(3);
    const first = JournalHelpers.newBlock('p', { text: 'first' });
    const entry = openEntry([first, JournalHelpers.newBlock('p', { text: 'second' })]);
    deleteFirstBlock();
    flushTimers(7000);
    expect(purge).not.toHaveBeenCalled();
    cleanup();
    expect(purge).toHaveBeenCalledTimes(1);
    expect(purge.mock.calls[0][0]).toBe(entry.id);
    expect(purge.mock.calls[0][1]).toBe(first.id);
    expect(purge.mock.calls[0][2].map((b) => b.text)).toEqual(['second']);
  });

  it('refuter F1: past the window the faded Undo is dead - a late tap never restores a block whose marks went', () => {
    // The real hideToast only drops .show: the node, and its button, stay in the page.
    globalThis.hideToast = vi.fn((id) => { const el = document.getElementById(id); if (el) el.classList.remove('show'); });
    vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(2);
    const entry = openEntry([JournalHelpers.newBlock('p', { text: 'first' }), JournalHelpers.newBlock('p', { text: 'second' })]);
    deleteFirstBlock();
    flushTimers(7000);
    expect(document.querySelectorAll('.jrn-block-del-btn')).toHaveLength(1);
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    flushTimers(1000);
    expect(document.querySelectorAll('.jrn-block-del-btn'), 'the editor still holds one block').toHaveLength(1);
    expect(JournalStore.get(entry.id).blocks.map((b) => b.text)).toEqual(['second']);
  });
  it('deleted with a key or TalkBack, Undo stays 20 s and still brings the block back at its end', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(0);
    openEntry([JournalHelpers.newBlock('p', { text: 'first' }), JournalHelpers.newBlock('p', { text: 'second' })]);
    arrange();
    fireEvent.click(document.querySelectorAll('.jrn-block-del-btn')[0]);
    press.byKey = true;
    try { fireEvent.click(document.querySelector('[data-testid="confirm-del"]')); } finally { press.byKey = false; }
    flushTimers(1);
    expect(globalThis.showToast).toHaveBeenCalledWith(expect.objectContaining({ id: 'vot-toast-undo-journal', durationMs: 20000 }));
    flushTimers(19000);
    expect(document.querySelectorAll('.jrn-block-del-btn')).toHaveLength(1);
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    flushTimers(2000);
    expect(document.querySelectorAll('.jrn-block-del-btn')).toHaveLength(2);
    expect(purge).not.toHaveBeenCalled();
  });
  it('an Undo keeps them', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(0);
    openEntry([JournalHelpers.newBlock('p', { text: 'first' }), JournalHelpers.newBlock('p', { text: 'second' })]);
    deleteFirstBlock();
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    flushTimers(7000);
    expect(purge).not.toHaveBeenCalled();
  });
});

/* W16 (sweep 10-13): an untitled entry whose only block was just deleted is blank,
   so Done prunes it on exit (P1-7) while the Undo toast is still up. Undo then found
   no entry and did nothing, and because it counted as an undo the deferred media
   cleanup was skipped: the blob was orphaned. Now the prune keeps what Undo needs,
   Undo re-adds the entry with its block, and past the window it goes for good. */
describe('JournalEditorScreen - W16 Undo after Done on an entry the exit prune removed', () => {
  function openUntitled(blocks) {
    const entry = JournalStore.add({ title: '', blocks });
    render(React.createElement(JournalEditorScreen, { entryId: entry.id, onBack: () => {} }));
    return entry;
  }
  const tapUndo = () => act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });

  it('Undo brings the pruned entry back with its block, and the block\'s media stays', () => {
    const entry = openUntitled([{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm9' }]);
    deleteFirstBlock();
    cleanup();                                        // Done: the now-blank entry is pruned
    expect(JournalStore.get(entry.id)).toBeNull();
    tapUndo();
    const back = JournalStore.get(entry.id);
    expect(back && back.blocks.map((b) => b.mediaId)).toEqual(['m9']);
    expect(back.created).toBe(entry.created);
    flushTimers(8000);
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    expect(JournalStore.get(entry.id)).not.toBeNull();
  });

  it('without Undo the entry stays gone and the media goes after the window', async () => {
    const entry = openUntitled([{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm7' }]);
    deleteFirstBlock();
    cleanup();
    flushTimers(8000);
    expect(JournalStore.get(entry.id)).toBeNull();
    await deleted('m7');
  });

  it('an Undo that finds the entry deleted from the hub restores nothing, and the media still goes', async () => {
    const entry = openEntry([
      { ...JournalHelpers.newBlock('image', {}), mediaId: 'm8' },
      JournalHelpers.newBlock('p', { text: 'keep' }),
    ]);
    deleteFirstBlock();
    cleanup();
    JournalStore.remove(entry.id);                    // deleted from the hub while the toast was up
    tapUndo();
    flushTimers(8000);
    expect(JournalStore.get(entry.id)).toBeNull();
    await deleted('m8');
  });

  it('the entry\'s marks wait for the window: kept on Undo, purged after it when the entry stays gone', () => {
    const purge = vi.spyOn(JournalStore, '_purgeAssociated');
    const entry = openUntitled([{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm6' }]);
    deleteFirstBlock();
    cleanup();
    expect(purge).not.toHaveBeenCalled();             // the prune kept them
    flushTimers(8000);
    expect(purge.mock.calls.filter((c) => c[0] === entry.id && c[1] == null)).toHaveLength(1);
  });

  it('an Undo keeps the entry\'s marks past the window', () => {
    const purge = vi.spyOn(JournalStore, '_purgeAssociated');
    openUntitled([{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm5' }]);
    deleteFirstBlock();
    cleanup();
    tapUndo();
    flushTimers(8000);
    expect(purge).not.toHaveBeenCalled();
  });

  it('with no Undo window open the exit prune still purges at once (P1-7 unchanged)', () => {
    const purge = vi.spyOn(JournalStore, '_purgeAssociated');
    const entry = openUntitled([JournalHelpers.newBlock('p', { text: '' })]);
    cleanup();
    expect(JournalStore.get(entry.id)).toBeNull();
    expect(purge).toHaveBeenCalledWith(entry.id);
  });

  it('refuter: a counted entry pruned in the window gives its count back only when the window closes without Undo', () => {
    globalThis.JournalStatsStore = { recordNewEntry: vi.fn(), recordDeletion: vi.fn() };
    try {
      const entry = openUntitled([{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm3' }]);   // no marker: counted
      deleteFirstBlock();
      cleanup();
      expect(JournalStore.get(entry.id)).toBeNull();
      expect(globalThis.JournalStatsStore.recordDeletion).not.toHaveBeenCalled();   // Undo may still bring it back
      flushTimers(8000);
      expect(globalThis.JournalStatsStore.recordDeletion).toHaveBeenCalledTimes(1);
    } finally {
      delete globalThis.JournalStatsStore;
    }
  });

  it('refuter: Undo keeps a counted entry counted', () => {
    globalThis.JournalStatsStore = { recordNewEntry: vi.fn(), recordDeletion: vi.fn() };
    try {
      openUntitled([{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm2' }]);
      deleteFirstBlock();
      cleanup();
      tapUndo();
      flushTimers(8000);
      expect(globalThis.JournalStatsStore.recordDeletion).not.toHaveBeenCalled();
      expect(globalThis.JournalStatsStore.recordNewEntry).not.toHaveBeenCalled();
    } finally {
      delete globalThis.JournalStatsStore;
    }
  });

  it('a brand-new entry brought back by Undo records its New-Entry stats once', () => {
    globalThis.JournalStatsStore = { recordNewEntry: vi.fn(), recordDeletion: vi.fn() };
    try {
      const entry = JournalStore.add({ title: '', blocks: [{ ...JournalHelpers.newBlock('image', {}), mediaId: 'm4' }] });
      localStorage.setItem('vot-journal-new-entry-stats', entry.id);   // set by the New-Entry flow
      render(React.createElement(JournalEditorScreen, { entryId: entry.id, onBack: () => {} }));
      deleteFirstBlock();
      cleanup();
      expect(globalThis.JournalStatsStore.recordNewEntry).not.toHaveBeenCalled();
      tapUndo();
      flushTimers(8000);
      expect(globalThis.JournalStatsStore.recordNewEntry).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('vot-journal-new-entry-stats')).toBeNull();
    } finally {
      delete globalThis.JournalStatsStore;
    }
  });
});

/* ds5 s20.2 (idea sweep 2026-10-22): deleteBlock spliced the list but kept the caret's old block
   index, so a FAB insert after deleting a block ABOVE the caret landed one block off. */
describe('JournalEditorScreen — the caret index follows a block delete (ds5 s20.2)', () => {
  beforeEach(() => {
    globalThis.JournalInsertSheet = ({ onRecordAudio }) =>
      React.createElement('button', { 'data-testid': 'open-rec', onClick: onRecordAudio }, 'rec');
    globalThis.JournalRecordingSheet = ({ onSave }) =>
      React.createElement('button', { 'data-testid': 'rec-save', onClick: () => onSave({ mediaId: 'm_test', duration: 3, samples: null }) }, 'save');
  });

  it('an insert after deleting a block above the caret lands below the caret block', () => {
    const entry = openEntry([
      JournalHelpers.newBlock('p', { text: 'first' }),
      JournalHelpers.newBlock('p', { text: 'second' }),
      JournalHelpers.newBlock('p', { text: 'third' }),
    ]);
    const ta = document.querySelectorAll('.jrn-block-textarea')[1];   // caret in 'second'
    ta.setSelectionRange(2, 2);
    fireEvent.focus(ta);
    deleteFirstBlock();
    fireEvent.click(document.querySelector('.jrn-ebar .ui-btn'));   // Done with arranging: the page takes words again
    fireEvent.click(document.querySelector('.jrn-ebar-insert'));
    fireEvent.click(document.querySelector('[data-testid="open-rec"]'));
    fireEvent.click(document.querySelector('[data-testid="rec-save"]'));
    const saved = JournalStore.get(entry.id).blocks;
    expect(saved.map((b) => b.type === 'audio' ? 'audio' : b.text)).toEqual(['second', 'audio', 'third']);
  });
});

/* 12-23: Undo and Redo in the bar (utils/edit-history.js). A phone had neither: a page written over by a slip was saved so
   within a second, and nothing brought it back. */
describe('JournalEditorScreen: Undo and Redo', () => {
  const press = (name) => fireEvent.click(document.querySelector('button[aria-label="' + name + '"]'));
  const words = () => [...document.querySelectorAll('.jrn-block-textarea')].map((t) => t.value);

  it('are not there until something was done; then words written over come back, and go again', () => {
    const entry = openEntry([JournalHelpers.newBlock('p', { text: 'a prayer of a week' })]);
    expect(document.querySelector('button[aria-label="Undo"]')).toBeNull();
    const ta = document.querySelector('.jrn-block-textarea');
    act(() => { ta.focus(); });
    fireEvent.change(ta, { target: { value: 'x' } });
    flushTimers(2000);
    expect(JournalStore.get(entry.id).blocks[0].text).toBe('x');
    expect(document.querySelector('button[aria-label="Redo"]').getAttribute('aria-disabled')).toBe('true');
    press('Undo');
    expect(words()).toEqual(['a prayer of a week']);
    expect(document.activeElement).toBe(ta);
    expect(ta.selectionStart).toBe(18);
    expect(document.querySelector('button[aria-label="Undo"]').getAttribute('aria-disabled')).toBe('true');
    flushTimers(2000);
    expect(JournalStore.get(entry.id).blocks[0].text).toBe('a prayer of a week');
    press('Redo');
    expect(words()).toEqual(['x']);
  });

  it('a press past the last step leaves the keyboard and the caret alone', () => {
    openEntry([JournalHelpers.newBlock('p', { text: 'one' })]);
    const ta = document.querySelector('.jrn-block-textarea');
    act(() => { ta.focus(); });
    fireEvent.change(ta, { target: { value: 'one more' } });
    const redo = document.querySelector('button[aria-label="Redo"]');
    expect(fireEvent.mouseDown(redo), 'heard, and kept from taking the focus').toBe(false);
    fireEvent.click(redo);
    expect(words()).toEqual(['one more']);
    expect(document.activeElement).toBe(ta);
  });

  it('a step in a paragraph longer than the screen is brought into sight', () => {
    openEntry([JournalHelpers.newBlock('p', { text: 'one' })]);
    const ta = document.querySelector('.jrn-block-textarea'), column = ta.closest('.screen-scroll') || document.querySelector('.jrn-editor').parentNode;
    column.classList.add('screen-scroll');
    act(() => { ta.focus(); });
    fireEvent.change(ta, { target: { value: 'one more' } });
    ta.getBoundingClientRect = () => ({ top: -900, bottom: 2000 });
    column.getBoundingClientRect = () => ({ top: 56, bottom: 500 });
    column.scrollTop = 1000;
    press('Undo');
    expect(column.scrollTop, 'the line at -900 comes under the bar').toBe(1000 - 900 - 56 - 8);
    expect(document.querySelectorAll('.jrn-grow').length, 'the box it was measured in is gone').toBe(document.querySelectorAll('.jrn-grow textarea').length);
  });

  it('a keyboard that comes up shows the line tapped over the bar; later the page is left where the reader scrolls it', () => {
    const vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
    const had = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    try {
      openEntry([JournalHelpers.newBlock('p', { text: 'one' })]);
      const ta = document.querySelector('.jrn-block-textarea'), column = ta.closest('.screen-scroll') || document.querySelector('.jrn-editor').parentNode;
      column.classList.add('screen-scroll');
      ta.getBoundingClientRect = () => ({ top: 640, bottom: 700 });
      column.getBoundingClientRect = () => ({ top: 56, bottom: 500 });
      column.scrollTop = 0;
      act(() => { ta.focus(); });
      vv.height = 460; act(() => { vv.dispatchEvent(new Event('resize')); });
      expect(column.scrollTop).toBe(140);
      column.scrollTop = 0; flushTimers(2000);
      act(() => { vv.dispatchEvent(new Event('scroll')); });
      expect(column.scrollTop).toBe(0);
    } finally { if (had) Object.defineProperty(window, 'visualViewport', had); else delete window.visualViewport; }
  });

  /* break2 12-24: a photo takes a second or three to save. Undo pressed meanwhile, then the photo in: Redo had nothing, and
     the words taken back were gone. */
  it('words taken back while a photo saves can still be brought back once it is in', async () => {
    let finish;
    globalThis.JournalMediaStore.compressImage.mockImplementation(() => Promise.resolve({ blob: new Blob(['y'], { type: 'image/jpeg' }), width: 10, height: 10 }));
    globalThis.JournalMediaStore.put.mockImplementation(() => new Promise((res) => { finish = res; }));
    const entry = openEntry([JournalHelpers.newBlock('p', { text: 'First.' })]);
    const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
    fireEvent.change(document.querySelector('.jrn-block-textarea'), { target: { value: 'First. Second, dear to him.' } });
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(['x'], 'photo.jpg', { type: 'image/jpeg' })] } });
    await act(flush);
    press('Undo');
    expect(words()).toEqual(['First.']);
    await act(async () => { finish('m_held'); await flush(); });
    press('Redo');
    expect(words()[0]).toBe('First. Second, dear to him.');
    cleanup();
    expect(JournalStore.get(entry.id).blocks.some((b) => b.mediaId === 'm_held'), 'and the photo stays').toBe(true);
  });

  it('Ctrl+Z and Ctrl+Shift+Z do the same, across parts and the title', () => {
    openEntry([JournalHelpers.newBlock('p', { text: 'one' }), JournalHelpers.newBlock('p', { text: 'two' })]);
    fireEvent.change(document.querySelectorAll('.jrn-block-textarea')[1], { target: { value: 'two and' } });
    fireEvent.change(document.querySelector('.jrn-editor-title'), { target: { value: 'Morning' } });
    const page = document.querySelector('.jrn-editor-title');
    fireEvent.keyDown(page, { key: 'z', ctrlKey: true });
    expect(page.value).toBe('t');
    fireEvent.keyDown(page, { key: 'z', metaKey: true });
    expect(words()).toEqual(['one', 'two']);
    fireEvent.keyDown(page, { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(words()).toEqual(['one', 'two and']);
  });

  it('two paragraphs joined by Backspace come apart again, each the part it was', () => {
    const a = JournalHelpers.newBlock('p', { text: 'one' }), b = JournalHelpers.newBlock('p', { text: 'two' });
    const entry = openEntry([a, b]);
    const second = document.querySelectorAll('.jrn-block-textarea')[1];
    second.setSelectionRange(0, 0);
    fireEvent.keyDown(second, { key: 'Backspace' });
    expect(words()).toEqual(['onetwo']);
    press('Undo');
    expect(words()).toEqual(['one', 'two']);
    cleanup();
    expect(JournalStore.get(entry.id).blocks.map((x) => x.id)).toEqual([a.id, b.id]);
  });

  it('a photo deleted a minute ago comes back with its marks and its picture; the toast\'s Undo is the same step', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(0);
    const img = { ...JournalHelpers.newBlock('image', {}), mediaId: 'm4' };
    const entry = openEntry([img, JournalHelpers.newBlock('p', { text: 'keep' })]);
    deleteFirstBlock();
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    expect(document.querySelector('button[aria-label="Undo"]').getAttribute('aria-disabled')).toBe('true');
    deleteFirstBlock();
    flushTimers(60000);
    press('Undo');
    cleanup();
    expect(JournalStore.get(entry.id).blocks.map((b) => b.id)[0]).toBe(img.id);
    expect(purge).not.toHaveBeenCalled();
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
  });

  it('a call after a photo was deleted: Undo still brings it back whole; what the app is killed with goes at the next open', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(0);
    const img = { ...JournalHelpers.newBlock('image', {}), mediaId: 'm5' };
    const entry = openEntry([img, JournalHelpers.newBlock('p', { text: 'keep' })]);
    deleteFirstBlock();
    flushTimers(7000);
    act(() => { window.dispatchEvent(new Event('pagehide')); });
    expect(purge).not.toHaveBeenCalled();
    expect(globalThis.JournalMediaStore.delete).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('vot-journal-cut'))).toEqual({ [img.id]: [entry.id, expect.any(Number)] });
    press('Undo');
    cleanup();
    expect(JournalStore.get(entry.id).blocks.map((b) => b.type)).toEqual(['image', 'p']);
    expect(purge).not.toHaveBeenCalled();
    expect(localStorage.getItem('vot-journal-cut')).toBeNull();
  });

  it('the bar\'s Undo and then the toast\'s bring a part back once', () => {
    openEntry([JournalHelpers.newBlock('p', { text: 'one' }), JournalHelpers.newBlock('p', { text: 'two' })]);
    deleteFirstBlock();
    const late = document.querySelector('#vot-toast-undo-journal .vot-undo-btn');
    press('Undo');
    expect(document.getElementById('vot-toast-undo-journal')).toBeNull();   // it is back: nothing left to offer
    act(() => { late.click(); });
    expect(words()).toEqual(['one', 'two']);
  });

  it('a part brought back by the toast and deleted again by Redo takes its marks when the page is left', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(0);
    const a = JournalHelpers.newBlock('p', { text: 'one' });
    openEntry([a, JournalHelpers.newBlock('p', { text: 'two' })]);
    deleteFirstBlock();
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    press('Redo');
    flushTimers(7000);
    cleanup();
    expect(purge).toHaveBeenCalledWith(expect.any(String), a.id, expect.any(Array));
  });

  it('the entry opened again under the toast: its Undo reaches the page he is on, and the next save keeps the part', () => {
    const purge = vi.spyOn(JournalStore, 'purgeBlockMarks').mockReturnValue(0);
    const entry = openEntry([JournalHelpers.newBlock('p', { text: 'one' }), JournalHelpers.newBlock('p', { text: 'two' })]);
    deleteFirstBlock();
    cleanup();
    render(React.createElement(JournalEditorScreen, { entryId: entry.id, onBack: () => {} }));
    expect(words()).toEqual(['two']);
    act(() => { document.querySelector('#vot-toast-undo-journal .vot-undo-btn').click(); });
    expect(words()).toEqual(['one', 'two']);
    fireEvent.change(document.querySelectorAll('.jrn-block-textarea')[1], { target: { value: 'two more' } });
    flushTimers(9000);
    cleanup();
    expect(JournalStore.get(entry.id).blocks.map((b) => b.text)).toEqual(['one', 'two more']);
    expect(purge).not.toHaveBeenCalled();
  });
});
