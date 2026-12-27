/* useLinkPickerOrchestration tests.
   ─────────────────────────────────
   The link-picker / link-sidebar sub-domain extracted from
   useSheetOrchestration. The label-resolution logic in openLinkPicker
   (bible / study / letter / journal hlKey → human label) was never
   unit-tested while it lived in the parent hook; this is its first cover.

   The hook reads bare-name cross-bundle globals (_allBooks /
   findEntryContext / JournalStore / JournalHelpers) — stubbed on globalThis
   in beforeEach, mirroring the other hook tests.
*/

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useLinkPickerOrchestration } from './use-link-picker-orchestration.js';

let _prev;

beforeEach(() => {
  _prev = {
    allBooks: window._allBooks,
    findEntryContext: window.findEntryContext,
    JournalStore: window.JournalStore,
    JournalHelpers: window.JournalHelpers,
  };
  window._allBooks = () => ({ genesis: { title: 'Genesis' } });
  window.findEntryContext = () => ({ title: 'The Wide Path' });
  window.JournalStore = { get: (id) => (id ? { id } : null) };
  window.JournalHelpers = { entryDisplayTitle: () => 'My Memo' };
});

afterEach(() => {
  window._allBooks = _prev.allBooks;
  window.findEntryContext = _prev.findEntryContext;
  window.JournalStore = _prev.JournalStore;
  window.JournalHelpers = _prev.JournalHelpers;
  // Clean any bridges a test left on window.
  delete window.__openLinkPickerForTarget;
  delete window.__openLinkSidebar;
});

const setup = () => renderHook(() => useLinkPickerOrchestration());

describe('openLinkPicker — label resolution', () => {
  it('bible key → "Title chap:verse"', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('bible:genesis:1:1'));
    expect(result.current.linkPickerSource).toMatchObject({ key: 'bible:genesis:1:1', label: 'Genesis 1:1' });
  });

  it('study key → "Book chap:verse" (verse omitted when 0)', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('study:matthew-4:7'));
    expect(result.current.linkPickerSource.label).toBe('Matthew 4:7');
    act(() => result.current.closeLinkPicker());
    act(() => result.current.openLinkPicker('study:matthew-4:0'));
    expect(result.current.linkPickerSource.label).toBe('Matthew 4');
  });

  it('a study note is named by its verse or its chapter, as the other lists name it, never by its key', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker({ hlKey: 'study:matthew-16:18-s0', start: 5, end: 13, text: 'The word' }));
    expect(result.current.linkPickerSource).toMatchObject({ key: 'study:matthew-16:18-s0', label: 'Matthew 16:18 (study note)' });
    act(() => result.current.closeLinkPicker());
    act(() => result.current.openLinkPicker('study:matthew-16:panel-s0'));
    expect(result.current.linkPickerSource.label).toBe('Matthew 16 (study notes)');
  });

  it('letter key → findEntryContext title', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('letter:the-wide-path:0'));
    expect(result.current.linkPickerSource.label).toBe('The Wide Path');
  });

  it('journal key → "Journal · <display title>"', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('journal:j_1:0'));
    expect(result.current.linkPickerSource.label).toBe('Journal · My Memo');
  });

  it('object selInfo carries start/end/text onto the source', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker({ hlKey: 'bible:genesis:1:1', start: 2, end: 5, text: 'foo' }));
    expect(result.current.linkPickerSource).toMatchObject({ key: 'bible:genesis:1:1', start: 2, end: 5, text: 'foo' });
  });

  it('empty hlKey is a no-op (no source set)', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker(''));
    expect(result.current.linkPickerSource).toBeNull();
    act(() => result.current.openLinkPicker({ hlKey: '' }));
    expect(result.current.linkPickerSource).toBeNull();
  });
});

describe('target-picker mode + close', () => {
  it('openLinkPickerForTarget sets the sentinel source, mode, and onPick ref', () => {
    const { result } = setup();
    const onPick = () => {};
    act(() => result.current.openLinkPickerForTarget('card', onPick));
    expect(result.current.linkPickerSource).toMatchObject({ key: null, label: null, picker: true });
    expect(result.current.linkPickerMode).toBe('card');
    expect(result.current.linkPickerOnPickRef.current).toBe(onPick);
  });

  it('closeLinkPicker clears source, mode, refine, lastCreated, and the onPick ref', () => {
    const { result } = setup();
    act(() => result.current.openLinkPickerForTarget('excerpt', () => {}));
    act(() => { result.current.setLinkRefineRequest({ kind: 'x' }); result.current.setLastLinkCreated({ id: 'l1' }); });
    act(() => result.current.closeLinkPicker());
    expect(result.current.linkPickerSource).toBeNull();
    expect(result.current.linkPickerMode).toBeNull();
    expect(result.current.linkRefineRequest).toBeNull();
    expect(result.current.lastLinkCreated).toBeNull();
    expect(result.current.linkPickerOnPickRef.current).toBeNull();
  });
});

describe('link sidebar', () => {
  it('open sets the key, close clears it', () => {
    const { result } = setup();
    act(() => result.current.openLinkSidebar('bible:genesis:1:1'));
    expect(result.current.linkSidebarKey).toBe('bible:genesis:1:1');
    act(() => result.current.closeLinkSidebar());
    expect(result.current.linkSidebarKey).toBeNull();
  });
});

describe('window bridges', () => {
  it('wires the 2 link bridges on mount and tears them down on unmount', () => {
    const { unmount } = setup();
    expect(typeof window.__openLinkPickerForTarget).toBe('function');
    expect(typeof window.__openLinkSidebar).toBe('function');
    unmount();
    expect(window.__openLinkPickerForTarget).toBeUndefined();
    expect(window.__openLinkSidebar).toBeUndefined();
  });
});

describe('openLinkPicker — label fallbacks', () => {
  it('bible key with an unknown book falls back to the book id', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('bible:unknownbook:2:3'));
    expect(result.current.linkPickerSource.label).toBe('unknownbook 2:3');
  });

  it('study key with no chapter suffix keeps the raw key as label', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('study:matthew:7'));
    expect(result.current.linkPickerSource.label).toBe('study:matthew:7');
  });

  it('letter key with no entry context keeps the raw key as label', () => {
    window.findEntryContext = () => null;
    const { result } = setup();
    act(() => result.current.openLinkPicker('letter:nowhere:0'));
    expect(result.current.linkPickerSource.label).toBe('letter:nowhere:0');
  });

  it('an unknown prefix keeps the raw key as label', () => {
    const { result } = setup();
    act(() => result.current.openLinkPicker('bookmark:somewhere:0'));
    expect(result.current.linkPickerSource.label).toBe('bookmark:somewhere:0');
  });

  it('journal key without JournalStore keeps the raw key as label', () => {
    window.JournalStore = undefined;
    const { result } = setup();
    act(() => result.current.openLinkPicker('journal:j_1:0'));
    expect(result.current.linkPickerSource.label).toBe('journal:j_1:0');
  });

  it('journal key for a missing entry keeps the raw key as label', () => {
    window.JournalStore = { get: () => null };
    const { result } = setup();
    act(() => result.current.openLinkPicker('journal:j_gone:0'));
    expect(result.current.linkPickerSource.label).toBe('journal:j_gone:0');
  });

  it('journal key without JournalHelpers keeps the raw key as label', () => {
    window.JournalHelpers = undefined;
    const { result } = setup();
    act(() => result.current.openLinkPicker('journal:j_1:0'));
    expect(result.current.linkPickerSource.label).toBe('journal:j_1:0');
  });

  it('journal entry with no display title falls back to Untitled', () => {
    window.JournalHelpers = { entryDisplayTitle: () => '' };
    const { result } = setup();
    act(() => result.current.openLinkPicker('journal:j_1:0'));
    expect(result.current.linkPickerSource.label).toBe('Journal · Untitled');
  });
});

describe('target-picker defaults', () => {
  it('no mode defaults to card and a non-function onPick leaves the ref null', () => {
    const { result } = setup();
    act(() => result.current.openLinkPickerForTarget());
    expect(result.current.linkPickerMode).toBe('card');
    expect(result.current.linkPickerOnPickRef.current).toBeNull();
  });
});
