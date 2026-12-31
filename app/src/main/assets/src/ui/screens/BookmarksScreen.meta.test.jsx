// @ts-nocheck
// Fix list #20: a bookmark's place line was cut with an ellipsis, so its date read "2 …". Since 12-22 the line wraps: place and date whole.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../../search-data.js';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { BookmarkRow, BookmarksScreen } from './BookmarksScreen.jsx';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { _bookmarkWords, _bookmarkSourceLabel, _bookmarkSourceEndpoint } from '../../utils/bookmark-source.js';
import { relativeDate } from '../../utils/dates.js';

afterEach(() => { cleanup(); delete globalThis.relativeDate; delete globalThis._bookmarkSourceLabel; });

describe('BookmarkRow meta keeps the date whole', () => {
  it('the date is one piece, and nothing of the place is cut', () => {
    globalThis.relativeDate = () => '2 days ago';
    globalThis._bookmarkSourceLabel = () => 'Psalm 23';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'bible:psalms:23:1', label: 'Still waters', created: 1, updated: 1 }} />);
    const line = container.querySelector('.ui-row-meta');
    expect(line.textContent).toBe('Psalm\u00a023\u00a0· 2\u00a0days\u00a0ago');
    expect(line.querySelector('.ui-meta-cut')).toBeNull();
  });
});

/* 12-22: "Psalms 23:1 · Old Testa…": the testament said nothing after the verse's own name, and took the room. */
describe('BookmarkRow: a Bible place', () => {
  afterEach(() => { delete globalThis.bookCategory; });
  const meta = (label) => {
    globalThis.relativeDate = () => '2 days ago'; globalThis._bookmarkSourceLabel = () => 'Psalms 23:1'; globalThis.bookCategory = () => 'Old Testament';
    const { container } = render(<BookmarkRow bkm={{ id: 'b', hlKey: 'bible:psalms:23:1', label, created: 1, updated: 1 }} />);
    return container.querySelector('.ui-row-meta').textContent.replace(/\u00a0/g, ' ');
  };
  it('under the reader\'s own name for it: the verse and the date', () => { expect(meta('Still waters')).toBe('Psalms 23:1 · 2 days ago'); });
  it('with no name of its own: the verse is the title, the testament under it', () => { expect(meta('')).toBe('Old Testament · 2 days ago'); });
});

/* Corbin 12-26: a bookmark is a whole letter or chapter. One made on a line before then still opens at the line, and a page that
   holds several has each in its row's menu. */
describe('Bookmarks made on a line or a paragraph, before 12-26', () => {
  const G = globalThis;
  let list, opened;
  beforeEach(() => {
    G.ReactDOM = ReactDOM; G.relativeDate = () => '2 days ago';
    G._bookmarkWords = _bookmarkWords; G._bookmarkSourceLabel = _bookmarkSourceLabel; G._bookmarkSourceEndpoint = _bookmarkSourceEndpoint;
    G.ScreenLayout = ({ children }) => children; G.relativeDate = relativeDate;
    opened = vi.fn();
    localStorage.clear();
    BookmarkStore._resetForTests({ forceLoaded: true });
    list = (recs) => { BookmarkStore.replaceAll(recs); G.BookmarkStore = BookmarkStore; return render(<BookmarksScreen onBack={() => {}} onNavigateToSource={opened} />).container; };
  });
  afterEach(() => { ['ReactDOM', '_bookmarkWords', '_bookmarkSourceLabel', '_bookmarkSourceEndpoint', 'ScreenLayout', 'BookmarkStore'].forEach((k) => { delete G[k]; }); });
  const names = (root) => [...root.querySelectorAll('.bkm-row .ui-row-title')].map((r) => r.textContent);
  const menu = (root) => { fireEvent.click(root.querySelector('.bkm-row button[aria-label^="Bookmark options"]')); return [...document.querySelectorAll('.ui-sheet-action .ui-row-title')].map((r) => r.textContent); };

  it('several on one page are one row; it opens at the newest, and its menu at each', () => {
    const root = list([
      { id: 'a', hlKey: 'bible:john:3:16', label: 'Love', created: 1, updated: 1 },
      { id: 'b', hlKey: 'bible:john:3:3', label: 'Born again', thought: 'For Anna', created: 2, updated: 2 },
      { id: 'c', hlKey: 'bible:ruth:1', label: 'Ruth 1', created: 3, updated: 3 },
    ]);
    expect(names(root)).toEqual(['Ruth 1', 'Born again\u00a0· Love']);
    expect(root.querySelector('.bkm-row-thought').textContent).toBe('For Anna');
    fireEvent.click([...root.querySelectorAll('.bkm-row .ui-row-title')][1]);
    expect(opened.mock.calls[0][0]).toMatchObject({ type: 'bible', key: 'bible:john:3:3', bookId: 'john', chapter: 3, verse: 3 });
    fireEvent.click(root.querySelectorAll('button[aria-label^="Bookmark options"]')[1]);
    expect([...document.querySelectorAll('.ui-sheet-action .ui-row-title')].map((r) => r.textContent)).toEqual(['Open at verse 3', 'Open at verse 16', 'Rename', 'Delete bookmark']);
    fireEvent.click(screen.getByText('Open at verse 16'));
    expect(opened.mock.calls[1][0]).toMatchObject({ key: 'bible:john:3:16', verse: 16 });
  });

  it('found by what one of them says, it opens at that one', () => {
    const root = list([
      { id: 'a', hlKey: 'bible:john:3:3', label: 'Zebra in the garden', created: 1, updated: 1 },
      { id: 'b', hlKey: 'bible:john:3:30', label: 'Otter by the river', created: 2, updated: 2 },
    ]);
    const opens = (typed) => {
      fireEvent.change(root.querySelector('input[type="search"]'), { target: { value: typed } });
      fireEvent.click(root.querySelector('.bkm-row .ui-row-title'));
      return opened.mock.lastCall[0].verse;
    };
    expect(['zebra', 'garden zebra', 'river', 'john 3', ''].map(opens)).toEqual([3, 3, 30, 30, 30]);
  });

  it('...at the page\'s beginning where the whole page was named so, and one called what was typed goes before one that only says it', () => {
    const at = (recs, typed) => {
      const root = list(recs);
      fireEvent.change(root.querySelector('input[type="search"]'), { target: { value: typed } });
      fireEvent.click(root.querySelector('.bkm-row .ui-row-title'));
      cleanup();
      return opened.mock.lastCall[0].key;
    };
    const john = [
      { id: 'a', hlKey: 'bible:john:3', label: 'Falcon chapter', created: 1, updated: 1 },
      { id: 'b', hlKey: 'bible:john:3:30', label: 'Otter by the river', created: 2, updated: 2 },
    ];
    expect(['falcon', 'otter', ''].map((typed) => at(john, typed))).toEqual(['bible:john:3', 'bible:john:3:30', 'bible:john:3:30']);
    const luke = [
      { id: 'a', hlKey: 'bible:luke:15:3', label: 'Anna', created: 1, updated: 1 },
      { id: 'b', hlKey: 'bible:luke:15:24', label: 'Anna and her wedding', created: 2, updated: 2 },
    ];
    expect(['Anna ', 'ann', 'wedding'].map((typed) => at(luke, typed))).toEqual(['bible:luke:15:3', 'bible:luke:15:24', 'bible:luke:15:24']);
    // a name goes before a thought that says the same
    luke[1] = { ...luke[1], label: 'Wedding day', thought: 'Anna' };
    john[1] = { ...john[1], thought: 'Falcon chapter' };
    expect([at(luke, 'anna'), at(john, 'falcon chapter')]).toEqual(['bible:luke:15:3', 'bible:john:3']);
  });

  // A paragraph of an Answer can be three screens long: "Falcon", made on its beginning, opened at the newer one's line near its end.
  it('two on lines of one paragraph each open at their own', () => {
    const p = 'letter:the-wide-path:0', root = list([
      { id: 'a', hlKey: p + ':40-58', label: 'Falcon', text: 'a line near the top', created: 1, updated: 1 },
      { id: 'b', hlKey: p + ':3000-3020', label: 'Anna', text: 'and one near the end', created: 2, updated: 2 },
    ]);
    const opens = (/** @type {string} */ typed) => {
      fireEvent.change(root.querySelector('input[type="search"]'), { target: { value: typed } });
      fireEvent.click(root.querySelector('.bkm-row .ui-row-title'));
      return opened.mock.lastCall[0].key;
    };
    expect(['falcon', 'anna', ''].map(opens)).toEqual([p + ':40-58', p + ':3000-3020', p + ':3000-3020']);
  });

  it('the verse one was made on still finds it, and opens there', () => {
    const root = list([
      { id: 'a', hlKey: 'bible:john:3:3', label: 'Born again', created: 1, updated: 1 },
      { id: 'b', hlKey: 'bible:john:3:30', label: 'Otter by the river', created: 2, updated: 2 },
      { id: 'c', hlKey: 'bible:ruth:1', label: 'Ruth 1', created: 3, updated: 3 },
    ]);
    const opens = (typed) => {
      fireEvent.change(root.querySelector('input[type="search"]'), { target: { value: typed } });
      const row = root.querySelector('.bkm-row .ui-row-title');
      if (!row) return 'none';
      fireEvent.click(row);
      return opened.mock.lastCall[0].verse;
    };
    expect(['john 3:3', 'John 3:30', 'john 3:1-5', 'john 3:16', 'john 3'].map(opens)).toEqual([3, 30, 3, 'none', 30]);
  });

  it('one on a paragraph opens there, with its words; its menu says Open', () => {
    const root = list([{ id: 'a', hlKey: 'letter:the-wide-path:4', label: 'The Wide Path', text: 'Walk in My ways', created: 1, updated: 1 }]);
    expect(menu(root)).toEqual(['Open', 'Rename', 'Delete bookmark']);
    fireEvent.click(screen.getByText('Open'));
    expect(opened.mock.calls[0][0]).toMatchObject({ key: 'letter:the-wide-path:4', text: 'Walk in My ways' });
  });

  it('one on the whole page opens the page: no place in it is named', () => {
    const root = list([{ id: 'a', hlKey: 'letter:the-wide-path', label: 'The Wide Path', created: 1, updated: 1 }]);
    fireEvent.click(root.querySelector('.bkm-row .ui-row-title'));
    expect(opened.mock.calls[0][0]).toMatchObject({ key: 'letter:the-wide-path' });
    expect(opened.mock.calls[0][0].text).toBeUndefined();
  });

  it('a name given to an old one is its name, however long, and also where it holds the word the bookmark was made on', () => {
    const long = 'The letter Anna read to us on the evening before we moved out of the old house by the river';
    for (const [rec, name] of [
      [{ hlKey: 'letter:the-wide-path:4', label: 'The Wide Path' }, long],
      [{ hlKey: 'letter:the-wide-path:4:10-19', label: 'Walk in My ways', text: 'My ways' }, 'About My ways, for Anna'],
    ]) {
      const root = list([{ id: 'a', created: 1, updated: 1, ...rec }]);
      menu(root);
      fireEvent.click(screen.getByText('Rename'));
      fireEvent.change(screen.getByRole('textbox', { name: 'Bookmark name' }), { target: { value: name } });
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(names(root)).toEqual([name]);
      expect(root.querySelector('.bkm-row-thought')).toBeNull();
      cleanup();
    }
  });

  /* The name is written while it is typed (hooks/use-kept-name.js), over every record of the page: Cancel put the one the row
     shows in their place, so "Later" and "My turning point" were both "Later · My turning point", and a line's words were gone. */
  it('Rename given up, or saved with the name it had, leaves every record its own', () => {
    const two = [{ id: 'a', hlKey: 'letter:the-wide-path:4', label: 'My turning point', created: 1, updated: 1 }, { id: 'b', hlKey: 'letter:the-wide-path', label: 'Later', created: 2, updated: 2 }];
    const line = [{ id: 'a', hlKey: 'letter:the-wide-path:4:10-25', label: 'Walk in My ways', text: 'Walk in My ways', created: 1, updated: 1 }];
    vi.useFakeTimers();
    try {
      for (const recs of [two, line]) for (const typed of ['Prayer', 'Bookmark', 'the wide path', '']) for (const answer of ['Cancel', 'Save']) {
        const root = list(recs), shown = names(root)[0];
        menu(root);
        fireEvent.click(screen.getByText('Rename'));
        const type = (value) => { fireEvent.change(screen.getByRole('textbox', { name: 'Bookmark name' }), { target: { value } }); vi.advanceTimersByTime(1000); };
        if (typed) { type(typed); type(typed + ' for Anna'); }
        if (typed && answer === 'Save') type(shown);
        fireEvent.click(screen.getByRole('button', { name: answer }));
        cleanup();
        expect(BookmarkStore.records().map((b) => [b.id, b.label, b.named]), typed + ', ' + answer).toEqual(recs.map((b) => [b.id, b.label, undefined]));
      }
    } finally { vi.useRealTimers(); }
  });
});
