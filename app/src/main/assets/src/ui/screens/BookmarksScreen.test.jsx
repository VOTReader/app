// @ts-nocheck -- the real store on the classic globals
/* His bookmarks: one tap keeps the page, a name he types is kept, and a place marked long ago still opens there. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { BookmarksScreen } from './BookmarksScreen.jsx';
import { BookmarkCreateSheet } from '../sheets/BookmarkCreateSheet.jsx';
import { BookmarkPopover } from '../sheets/BookmarkPopover.jsx';
import { ChapterBookmarkBtn } from '../components/ChapterBookmarkBtn.jsx';
import { BookmarkStore, bkmId } from '../../stores/bookmark-store.js';
import { _bookmarkWords, _bookmarkSourceLabel, _bookmarkSourceEndpoint } from '../../utils/bookmark-source.js';
import { _resetToasts } from '../../utils/toast.js';
import { tap, write, back, hidePage, memoryDisk } from '../test-utils.js';

const LETTER = 'letter:the-wide-path', PAGE = { hlKey: LETTER, label: 'The Wide Path' };
const SAVE = /^save/i, CANCEL = /^cancel$/i, UNDO = /undo/i, DELETE = /^delete( bookmark)?$/i, OPTIONS = /^bookmark (options|menu)/i, RENAME = /^rename/i, RIBBON = /bookmark/i;
const G = { ReactDOM, BookmarkStore, bkmId, _bookmarkWords, _bookmarkSourceLabel, _bookmarkSourceEndpoint, relativeDate: () => 'today', LibraryNav: () => null, ScreenLayout: ({ children }) => children };
let opened;

beforeEach(() => {
  vi.restoreAllMocks(); memoryDisk(); vi.useFakeTimers();
  Object.assign(globalThis, G);
  localStorage.clear(); modalRegistry._reset(); _resetToasts();
  BookmarkStore._resetForTests({ forceLoaded: true });
  opened = vi.fn(); window.__openBookmarkPopover = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); modalRegistry._reset(); delete window.__openBookmarkPopover; for (const k of [...Object.keys(G), 'StorageHealth']) delete globalThis[k]; });

const seed = (...recs) => act(() => BookmarkStore.replaceAll(recs.map((r, i) => ({ id: 'b' + i, label: '', created: i + 1, updated: i + 1, ...r }))));
const names = () => BookmarkStore.records().map((b) => b.label);
const ribbon = (page = PAGE) => render(<ChapterBookmarkBtn chapterBookmark={page} />);
const list = () => render(<BookmarksScreen onBack={() => {}} onNavigateToSource={opened} />);

describe('the ribbon of a page', () => {
  it('one tap keeps the page under its title; Undo takes back that one, not one that came from another window', () => {
    ribbon();
    tap(RIBBON);
    expect(BookmarkStore.records()).toEqual([expect.objectContaining(PAGE)]);
    act(() => { BookmarkStore.add({ id: 'theirs', hlKey: LETTER, label: 'For Anna', created: 1, updated: 1 }); });
    tap(UNDO);
    expect(names()).toEqual(['For Anna']);
  });

  it.each([[LETTER + ':4:10-40', PAGE], [LETTER + ':4', PAGE], ['bible:john:3:16', { hlKey: 'bible:john:3' }], ['study:matthew-5:8', { hlKey: 'study:matthew-5' }], ['wtlb:devotion:2', { hlKey: 'wtlb:devotion' }]])('a page an old version marked at %s has its bookmark: a tap opens that one and makes no other', (hlKey, page) => {
    seed({ hlKey });
    ribbon(page);
    tap(RIBBON);
    expect(window.__openBookmarkPopover).toHaveBeenCalledWith('b0');
    expect(BookmarkStore.count()).toBe(1);
  });

  it('the first one in a Safari tab is kept while Safari’s question stands, and its words come with the answer', () => {
    let answer;
    globalThis.StorageHealth = { checkFirstDataCreation: (then) => { answer = then; return { shouldBlock: true }; } };
    ribbon();
    tap(RIBBON);
    expect(names()).toEqual([PAGE.label]);
    expect(document.querySelector('.vot-toast')).toBe(null);
    act(() => answer());
    tap(UNDO);
    expect(names()).toEqual([]);
  });

  it('a bookmark in chapter 10 is not chapter 1’s', () => {
    seed({ hlKey: 'bible:john:10:1' });
    ribbon({ hlKey: 'bible:john:1', label: 'John 1' });
    tap(RIBBON);
    expect(BookmarkStore.count()).toBe(2);
  });

  it.each([
    ['its menu', () => render(<BookmarkPopover id="b0" onClose={() => {}} />)], ['the list of them all', () => { list(); tap(OPTIONS); }],
  ])('Delete in %s takes it away at once; Undo brings it back', (_where, show) => {
    seed(PAGE);
    show();
    tap(DELETE);
    expect(names()).toEqual([]);
    tap(UNDO);
    expect(names()).toEqual([PAGE.label]);
  });
});

describe.each([
  ['on its page', () => { const sheet = render(<BookmarkCreateSheet pending={{ editId: 'b0', hlKey: LETTER, currentLabel: 'Later' }} onConfirm={(b) => { BookmarkStore.update(b.editId, { label: b.label }); sheet.unmount(); }} onCancel={() => sheet.unmount()} />); return sheet; }],
  ['in the list', () => { const page = list(); tap(OPTIONS); tap(RENAME); return page; }],
])('a bookmark’s name, typed %s', (_where, open) => {
  beforeEach(() => seed({ hlKey: LETTER, label: 'Later' }));
  const type = (text) => { write(text); act(() => { vi.advanceTimersByTime(1000); }); };   // and a pause

  it.each([
    ['Save', () => tap(SAVE)], ['Back, a tap beside, or a link over it', (page) => { back(); page.unmount(); }], ['the app put away', hidePage],
  ])('is kept by %s', (_how, leave) => {
    const page = open();
    write('Of the wind');
    leave(page);
    expect(names()).toEqual(['Of the wind']);
  });

  it('given up by Cancel, or by an emptied box, it is the old one, whatever was kept on the way', () => {
    for (const end of [() => tap(CANCEL), () => { type(''); back(); }]) {
      open();
      type('Pr'); type('Prayer');
      expect(names()).toEqual(['Prayer']);
      end();
      cleanup();
      expect(names()).toEqual(['Later']);
    }
  });
});

describe('places marked before bookmarks were whole pages', () => {
  it('several on one page are one row, which opens at the newest, and its menu at each', () => {
    seed({ hlKey: 'bible:john:3:16', label: 'Love' }, { hlKey: 'bible:john:3:3', label: 'Born again' });
    list();
    tap(/^born again/i);
    expect(opened.mock.lastCall[0]).toMatchObject({ key: 'bible:john:3:3', verse: 3 });
    tap(OPTIONS); tap(/open.*\b16$/i);
    expect(opened.mock.lastCall[0]).toMatchObject({ key: 'bible:john:3:16', verse: 16 });
  });

  it('a new name begun for the row and given up leaves every one of them its own', () => {
    seed({ hlKey: LETTER + ':4', label: 'My turning point' }, { hlKey: LETTER, label: 'Later' }, { hlKey: LETTER + ':4:10-25', label: 'Walk in My ways', text: 'Walk in My ways' });
    const was = BookmarkStore.records().map((b) => [b.id, b.label, b.named]);
    for (const end of [CANCEL, SAVE]) {
      const page = list();
      tap(OPTIONS); tap(RENAME);
      const shown = document.activeElement.value;
      write('Prayer'); act(() => { vi.advanceTimersByTime(1000); });
      if (end === SAVE) write(shown);
      tap(end);
      page.unmount();
      expect(BookmarkStore.records().map((b) => [b.id, b.label, b.named])).toEqual(was);
    }
  });
});
