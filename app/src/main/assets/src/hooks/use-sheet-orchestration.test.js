/* useSheetOrchestration tests.
   ────────────────────────────
   The transient-overlay orchestration hook (after the link-picker cluster
   was extracted to useLinkPickerOrchestration). Covers what previously had
   NO test at all: the 7 window bridges it owns, the openNoteSheet helper,
   the auto-dismiss-on-navigation effect, and that the extracted link-picker
   surface is still spread into the return.

   Bare-name cross-bundle globals (BookmarkStore / _bookmarkSourceLabel /
   __hideSelectionToolbar) are stubbed on window per the other hook tests.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSheetOrchestration } from './use-sheet-orchestration.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return /** @type {any} */ (globalThis).BookmarkStore; } }; });

const baseArgs = (over) => ({
  screen: 'home', letterId: null, bookId: null,
  chapterNum: null, studyId: null, studyChapterId: null,
  ...over,
});

let _prev;
beforeEach(() => {
  _prev = {
    BookmarkStore: window.BookmarkStore,
    _bookmarkSourceLabel: window._bookmarkSourceLabel,
    hideSelectionToolbar: window.__hideSelectionToolbar,
  };
  window.BookmarkStore = { get: vi.fn((id) => (id === 'bk1' ? { id: 'bk1', hlKey: 'bible:genesis:1:1', label: 'L', thought: 'T' } : id === 'bk2' ? { id: 'bk2', hlKey: 'bible:exodus:2:2' } : null)) };
  window._bookmarkSourceLabel = () => 'Genesis 1:1';
  window.__hideSelectionToolbar = vi.fn();
});
afterEach(() => {
  window.BookmarkStore = _prev.BookmarkStore;
  window._bookmarkSourceLabel = _prev._bookmarkSourceLabel;
  window.__hideSelectionToolbar = _prev.hideSelectionToolbar;
  ['__openNote', '__showAnnChip', '__showMultiNote', '__openBookmarkPopover',
   '__bookmarkEdit',
   '__openLinkPickerForTarget', '__openLinkSidebar'].forEach((n) => { delete window[n]; });
});

const setup = (over) => renderHook((p) => useSheetOrchestration(p), { initialProps: baseArgs(over) });

describe('window bridges', () => {
  it('wires its 5 bridges on mount and the 2 delegated link bridges too', () => {
    const { unmount } = setup();
    // Owned by this hook:
    ['__openNote', '__showAnnChip', '__showMultiNote', '__openBookmarkPopover',
     '__bookmarkEdit'].forEach((n) => {
      expect(typeof window[n]).toBe('function');
    });
    // Delegated to useLinkPickerOrchestration but mounted via the same hook:
    expect(typeof window.__openLinkPickerForTarget).toBe('function');
    expect(typeof window.__openLinkSidebar).toBe('function');
    unmount();
    expect(window.__openNote).toBeUndefined();
    expect(window.__showAnnChip).toBeUndefined();
    expect(window.__openLinkPickerForTarget).toBeUndefined();
  });

  it('__showAnnChip sets annChip; openNoteSheet sets the target + clears the chip', () => {
    const { result } = setup();
    act(() => window.__showAnnChip(10, 20, 'k', 'g1'));
    expect(result.current.annChip).toEqual({ x: 10, y: 20, hlKey: 'k', groupId: 'g1' });
    act(() => result.current.openNoteSheet('g1', true));
    expect(result.current.noteSheetTarget).toEqual({ groupId: 'g1', startInEditMode: true, freshGroup: false });
    expect(result.current.annChip).toBeNull(); // chip cleared on note open
  });

  it('__showMultiNote / __openBookmarkPopover set their payloads', () => {
    const { result } = setup();
    act(() => window.__showMultiNote(['g1', 'g2'], 1, 2));
    expect(result.current.multiNotePayload).toEqual({ groupIds: ['g1', 'g2'], x: 1, y: 2 });
    act(() => window.__openBookmarkPopover('b1'));
    expect(result.current.bookmarkPopoverPayload).toBe('b1');
  });

  it('__bookmarkEdit looks up the record and builds the edit-mode pending shape', () => {
    const { result } = setup();
    act(() => window.__bookmarkEdit('bk1'));
    expect(result.current.bookmarkCreatePending).toMatchObject({
      editId: 'bk1', hlKey: 'bible:genesis:1:1', currentLabel: 'L',
    });
  });
});

describe('auto-dismiss on navigation', () => {
  it('clears note/chip/multi/bookmark + calls __hideSelectionToolbar when nav position changes', () => {
    const { result, rerender } = setup();
    // Open several overlays. openNoteSheet FIRST — it clears annChip, so set
    // the chip after it (otherwise the chip we open would be cleared again).
    act(() => { result.current.openNoteSheet('g'); window.__showAnnChip(1, 1, 'k', 'g'); window.__showMultiNote(['g'], 1, 1); window.__openBookmarkPopover('b'); });
    expect(result.current.annChip).not.toBeNull();
    expect(result.current.noteSheetTarget).not.toBeNull();
    window.__hideSelectionToolbar.mockClear();
    // Navigate (screen change) → auto-dismiss fires.
    act(() => rerender(baseArgs({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 })));
    expect(result.current.annChip).toBeNull();
    expect(result.current.noteSheetTarget).toBeNull();
    expect(result.current.multiNotePayload).toBeNull();
    expect(result.current.bookmarkPopoverPayload).toBeNull();
    expect(window.__hideSelectionToolbar).toHaveBeenCalled();
  });

  // A Greek or Hebrew word in a note's quote led to a verse of the chapter he was in: no page changed, and his note lay over the verse.
  it('a link to a place on the same page puts the same away', () => {
    const { result } = setup({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 });
    act(() => { result.current.openNoteSheet('g'); window.__showAnnChip(1, 1, 'k', 'g'); window.__showMultiNote(['g'], 1, 1); window.__openBookmarkPopover('b'); window.__openLinkSidebar('k'); });
    act(() => { result.current.closeForLink(); });
    expect([result.current.noteSheetTarget, result.current.annChip, result.current.multiNotePayload, result.current.bookmarkPopoverPayload, result.current.linkSidebarKey]).toEqual([null, null, null, null, null]);
  });

  it('leaves the caret in the box a new page opened with (Safari: without it Backspace did nothing)', () => {
    const { rerender } = setup();
    const box = document.createElement('textarea');
    box.value = 'First line.';
    document.body.appendChild(box);
    box.focus();
    box.setSelectionRange(5, 7);
    window.__hideSelectionToolbar = vi.fn(() => box.setSelectionRange(0, 0));   // what clearing the selection does to it there
    act(() => rerender(baseArgs({ screen: 'journal-edit' })));
    expect(window.__hideSelectionToolbar).toHaveBeenCalled();
    expect([box.selectionStart, box.selectionEnd]).toEqual([5, 7]);
    box.remove();
  });
});

describe('extracted link-picker surface is spread into the return', () => {
  it('exposes the link-picker slots/openers from useLinkPickerOrchestration', () => {
    const { result } = setup();
    expect(result.current).toHaveProperty('linkSidebarKey');
    expect(typeof result.current.openLinkPicker).toBe('function');
    expect(typeof result.current.openLinkSidebar).toBe('function');
    expect(typeof result.current.closeLinkPicker).toBe('function');
    expect(result.current).toHaveProperty('linkPickerOnPickRef');
  });
});

describe('falsy / missing-value branches', () => {

  it('__bookmarkEdit with no id or an unknown id leaves pending untouched', () => {
    const { result } = setup();
    act(() => window.__bookmarkEdit());
    expect(result.current.bookmarkCreatePending).toBeNull();
    act(() => window.__bookmarkEdit('no-such-id'));
    expect(result.current.bookmarkCreatePending).toBeNull();
  });

  it('__bookmarkEdit without _bookmarkSourceLabel falls back to an empty source label', () => {
    const { result } = setup();
    delete window._bookmarkSourceLabel;
    act(() => window.__bookmarkEdit('bk1'));
    expect(result.current.bookmarkCreatePending).toMatchObject({
      editId: 'bk1', hlKey: 'bible:genesis:1:1', sourceLabel: '',
    });
  });

  it('__bookmarkEdit with a label-less record gives an empty name', () => {
    const { result } = setup();
    act(() => window.__bookmarkEdit('bk2'));
    expect(result.current.bookmarkCreatePending).toMatchObject({
      editId: 'bk2', hlKey: 'bible:exodus:2:2',
      currentLabel: '',
    });
  });
});

describe('auto-dismiss without __hideSelectionToolbar', () => {
  it('still clears overlays when __hideSelectionToolbar is not a function', () => {
    const { result, rerender } = setup();
    act(() => { result.current.openNoteSheet('g'); window.__showAnnChip(1, 1, 'k', 'g'); });
    expect(result.current.noteSheetTarget).not.toBeNull();
    expect(result.current.annChip).not.toBeNull();
    delete window.__hideSelectionToolbar;
    act(() => rerender(baseArgs({ screen: 'bible-ch', bookId: 'genesis', chapterNum: 1 })));
    expect(result.current.noteSheetTarget).toBeNull();
    expect(result.current.annChip).toBeNull();
  });
});
