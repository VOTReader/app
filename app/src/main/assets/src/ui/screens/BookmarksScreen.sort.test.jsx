// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* BookmarksScreen — the sort modes stop being dead code (C2-C [C10]).
   ═══════════════════════════════════════════════════════════════════════
   The line over the list says its order ("Newest first") and opens a sheet of
   all four (Newest first, Oldest first, By place, Name A-Z). By place is the
   reading order (utils/made-place.js), so these are books of the Bible.
   These are also this screen's first tests (BACKLOG [D6] names the gap).
*/

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act, waitFor } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { BookmarksScreen } from './BookmarksScreen.jsx';
/* The screen reads the source label as a free global now that it is lazy and
   the derivation stayed in bundle-d — so the stub here is the REAL law, which
   is what makes a source-az pass mean what it says. */
import { _bookmarkSourceLabel } from '../../utils/bookmark-source.js';

const GLOBALS = ['ScreenLayout', 'LibraryNav', 'BookmarkStore', 'relativeDate',
  'ConfirmStrip', '_bookTitle', '_bookmarkSourceLabel', '_bookmarkSourceEndpoint'];

/* hlKey 'bible:<book>:<ch>' renders as "<Book title> <ch>" — the SOURCE label.
   `label` is the reader's own name for the bookmark. The orders differ on purpose:
   as they are read Genesis, Isaiah, Acts; by the alphabet Acts, Genesis, Isaiah. */
const BOOKMARKS = [
  { id: 'b1', hlKey: 'bible:zeta:1', label: 'Alpha note', created: 100, updated: 100 },
  { id: 'b2', hlKey: 'bible:mu:1', label: 'Zeta note', created: 200, updated: 200 },
  { id: 'b3', hlKey: 'bible:alpha:1', label: 'Mu note', created: 300, updated: 300 },
];

beforeEach(() => {
  localStorage.removeItem('vot-list-orders');   // the order is kept from one opening to the next
  globalThis.ReactDOM = ReactDOM;
  globalThis.ScreenLayout = ({ children, navChildren }) => (
    <div data-testid="screen-layout">{navChildren}{children}</div>
  );
  globalThis.LibraryNav = () => null;
  globalThis.ConfirmStrip = () => null;
  globalThis.relativeDate = () => '';
  globalThis._bookTitle = (id) => id.charAt(0).toUpperCase() + id.slice(1);
  globalThis._bookmarkSourceLabel = _bookmarkSourceLabel;
  globalThis.BookmarkStore = {
    subscribe: () => () => {}, getVersion: () => 0,
    all: () => BOOKMARKS.slice(), remove: () => {}, update: () => {},
    get: (id) => BOOKMARKS.find((b) => b.id === id) || null,
  };
});

afterEach(() => {
  cleanup();
  GLOBALS.forEach((k) => { delete globalThis[k]; });
});

const show = () => render(
  <BookmarksScreen onBack={() => {}} onSearch={() => {}} onHistory={() => {}} theme="dark" onThemeChange={() => {}} />,
);

const sortBtn = () => document.querySelector('.lib-qline .ui-tool[aria-label^="Sort"]');
const rowsOf = () => [...document.querySelectorAll('.bkm-row')];
const labels = () => rowsOf().map((r) => r.querySelector('.ui-row-title').textContent);
const sources = () => rowsOf().map((r) => r.querySelector('.ui-row-meta').textContent.replace(/\u00a0/g, ' ').split(' · ')[0]);
const pick = (name) => {
  fireEvent.click(sortBtn());
  fireEvent.click([...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes(name)));
};
const box = () => document.querySelector('input[type="search"]');

/* break2 12-24: the list's own Rename, like the page's (BookmarkCreateSheet.test.jsx). */
it('a name typed in Rename is kept when the sheet goes beside it or with the page; Cancel leaves the old one', () => {
  const written = [];
  globalThis.BookmarkStore.update = (id, patch) => written.push([id, patch.label]);
  const page = show();
  const rename = (name) => {
    fireEvent.click(rowsOf()[0].querySelector('.ui-row-menu, [aria-haspopup]'));
    fireEvent.click([...document.querySelectorAll('[role="dialog"] button')].find((b) => /^Rename/.test(b.textContent)));
    fireEvent.change(document.querySelector('input[aria-label="Bookmark name"]'), { target: { value: name } });
  };
  rename('Beside');
  fireEvent.click(document.querySelector('.select-sheet-backdrop.open'));
  expect(written).toEqual([['b3', 'Beside']]);
  rename('Cancelled');
  fireEvent.click([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Cancel'));
  expect(written).toHaveLength(1);
  rename('With the page');
  page.unmount();
  expect(written[1]).toEqual(['b3', 'With the page']);
});

/* review of batch 50: the letters he had begun with stayed as the bookmark's name when he gave the new one up. */
it('Rename begun, paused, the field cleared and the sheet left: the bookmark has its old name', async () => {
  const written = [];
  globalThis.BookmarkStore.update = (id, patch) => { written.push(patch.label); return () => written.push('what it had'); };
  show();
  fireEvent.click(rowsOf()[0].querySelector('.ui-row-menu, [aria-haspopup]'));
  fireEvent.click([...document.querySelectorAll('[role="dialog"] button')].find((b) => /^Rename/.test(b.textContent)));
  const field = document.querySelector('input[aria-label="Bookmark name"]');
  fireEvent.change(field, { target: { value: 'Pr' } });
  await waitFor(() => expect(written).toEqual(['Pr']), { timeout: 3000 });
  fireEvent.change(field, { target: { value: '' } });
  fireEvent.click(document.querySelector('.select-sheet-backdrop.open'));
  expect(written).toEqual(['Pr', 'what it had']);
});

/* A reload lands here before the letters have (12-22): the rows kept the raw id for a name, the letters loaded or not. */
it('a place is named as soon as its letters are loaded', () => {
  const on = new Set(); let version = 0;
  window.__votCorpus = { subscribe: (cb) => { on.add(cb); return () => on.delete(cb); }, getVersion: () => version };
  try {
    globalThis._bookmarkSourceLabel = (hlKey) => (version ? 'Named ' : 'raw ') + hlKey;
    show();
    expect(sources()[0]).toContain('raw bible:alpha:1');
    act(() => { version = 1; on.forEach((cb) => cb()); });
    expect(sources()[0]).toContain('Named bible:alpha:1');
  } finally { delete window.__votCorpus; }
});

describe('BookmarksScreen — the sort sheet reaches every implemented order', () => {
  it('starts newest-first and says so', () => {
    show();
    expect(sortBtn().getAttribute('aria-label')).toBe('Sort: Newest first');
    expect(sources()).toEqual(['Alpha 1', 'Mu 1', 'Zeta 1']);
  });

  it('offers the four orders', () => {
    show();
    fireEvent.click(sortBtn());
    expect([...document.querySelectorAll('[role="radio"]')].map((b) => b.textContent.replace('✓', ''))).toEqual(['Newest first', 'Oldest first', 'By placeThe Bible, then the Volumes', 'Name A-Z']);
  });

  it('oldest-first', () => {
    show();
    pick('Oldest first');
    expect(sortBtn().getAttribute('aria-label')).toBe('Sort: Oldest first');
    expect(sources()).toEqual(['Zeta 1', 'Mu 1', 'Alpha 1']);
  });

  it('by place: as the Bible is read, not by the alphabet', () => {
    globalThis.BookmarkStore.all = () => [['x1', 'acts:2'], ['x2', 'isaiah:40'], ['x3', 'genesis:1'], ['x4', 'isaiah:9']]
      .map(([id, at], i) => ({ id, hlKey: 'bible:' + at, label: id, created: i + 1, updated: i + 1 }));
    show();
    pick('By place');
    expect(sources()).toEqual(['Genesis 1', 'Isaiah 9', 'Isaiah 40', 'Acts 2']);
  });

  it('the order he chose is the order it opens in the next time', () => {
    show();
    pick('Name A-Z');
    cleanup();
    show();
    expect(sortBtn().getAttribute('aria-label')).toBe('Sort: Name A-Z');
    expect(labels()).toEqual(['Alpha note', 'Mu note', 'Zeta note']);
  });

  it('by name, a different order again', () => {
    show();
    pick('Name A-Z');
    expect(labels()).toEqual(['Alpha note', 'Mu note', 'Zeta note']);
    expect(sources()).toEqual(['Zeta 1', 'Alpha 1', 'Mu 1']);
  });

  it('sorts the FILTERED list, not the whole store', () => {
    show();
    fireEvent.change(box(), { target: { value: 'note' } });
    pick('Name A-Z');
    expect(labels()).toEqual(['Alpha note', 'Mu note', 'Zeta note']);
  });
});

describe('BookmarksScreen — where to look, once there are many', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ id: 'w' + i, hlKey: 'bible:' + (i % 2 ? 'isaiah' : 'genesis') + ':' + (i + 1), label: i === 1 ? 'The potter' : '', thought: i === 1 ? 'We are the clay' : '',
    created: Date.UTC(2024, i % 3, 15, 12), updated: Date.UTC(2024, i % 3, 15, 12) }));
  const where = () => document.querySelector('.ui-tool[aria-label^="Where"]');
  const heads = () => [...document.querySelectorAll('.lib-head')].map((h) => h.textContent);

  it('a short list has no headings and nothing to choose', () => {
    globalThis.BookmarkStore.all = () => many(6);
    show();
    expect(where()).toBeNull();
    expect(heads()).toEqual([]);
  });

  it('a long one stands under its months, and is one book on asking', () => {
    globalThis.BookmarkStore.all = () => many(18);
    show();
    expect(heads()).toEqual(['March 2024 6', 'February 2024 6', 'January 2024 6']);
    fireEvent.click(where());
    expect([...document.querySelectorAll('[role="radio"]')].map((b) => b.querySelector('.select-sheet-option-label').textContent)).toEqual(['Everywhere', 'Genesis', 'Isaiah']);
    fireEvent.click([...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Isaiah')));
    expect(rowsOf()).toHaveLength(9);
    expect(document.querySelector('.lib-qline-count').textContent).toBe('9 of 18 bookmarks');
  });

  it('nothing found on that shelf says so, and one tap looks everywhere', () => {
    globalThis.BookmarkStore.all = () => many(18);
    show();
    fireEvent.click(where());
    fireEvent.click([...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Genesis')));
    fireEvent.change(box(), { target: { value: 'potter' } });
    expect(document.querySelector('.lib-none').textContent).toContain('No bookmarks in Genesis match “potter”.');
    fireEvent.click([...document.querySelectorAll('.lib-none button')].find((b) => b.textContent === 'Look everywhere'));
    expect(labels()).toEqual(['The potter']);
    expect(document.querySelector('.lib-found').textContent).toBe('potter');
    expect(document.querySelector('.bkm-row-thought').textContent).toBe('We are the clay');
  });
});

/* The name said once (bug: the card repeated it): a label that is the place's own name shows once. */
describe('BookmarkRow — the name once, then where it is', () => {
  it('a label equal to the place shows once; a different label names the place in the meta line', () => {
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, all: () => [
      { id: 'x1', hlKey: 'bible:alpha:1', label: 'Alpha 1', created: 5, updated: 5 },
      { id: 'x2', hlKey: 'bible:mu:1', label: '', created: 4, updated: 4 },
      { id: 'x3', hlKey: 'bible:zeta:1', label: 'My place', created: 3, updated: 3 },
    ] };
    show();
    expect(labels()).toEqual(['Alpha 1', 'Mu 1', 'My place']);
    expect(rowsOf()[0].querySelector('.ui-row-meta')).toBeNull();
    expect(rowsOf()[2].querySelector('.ui-row-meta').textContent).toMatch(/^Zeta\u00a01/);
  });
});

/* Sweep W69: the list was a fresh slice per render (so the memo never held), and the search, the
   comparator by place and every row each resolved the source label again: a corpus or journal
   lookup, 2 n log n of them per sort, on every keystroke. Now: one list and one label per bookmark
   per store version. */
describe('BookmarksScreen — large libraries', () => {
  it('reads the store and resolves each source label once per version, not per keystroke', () => {
    let alls = 0, resolves = 0;
    const many = [];
    for (let i = 0; i < 60; i++) many.push({ id: 'm' + i, hlKey: 'bible:' + ['psalms', 'isaiah', 'genesis'][i % 3] + ':' + (i % 20 + 1), label: 'note ' + i, created: i, updated: i });
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, all: () => { alls++; return many.slice(); } };
    globalThis._bookmarkSourceLabel = (k) => { resolves++; return _bookmarkSourceLabel(k); };
    show();
    pick('By place');
    for (const q of ['n', 'no', 'not', 'note']) fireEvent.change(box(), { target: { value: q } });
    expect(sources().length).toBe(60);
    expect(sources().slice(0, 3)).toEqual(['Genesis 1', 'Genesis 2', 'Genesis 3']);   // numbers as numbers (fix list #17)
    expect([...document.querySelectorAll('.lib-head')].map((h) => h.textContent)).toEqual(['Genesis 20', 'Psalms 20', 'Isaiah 20']);
    expect(alls).toBe(1);
    expect(resolves).toBe(60);
  });
});

/* ds5 s19.9 moved with the UI pass: a label is renamed in its own sheet (Cancel | Save), so Cancel closes it
   without saving and only Save writes. */
describe('Bookmarks — Rename in its own sheet', () => {
  const openRename = () => {
    fireEvent.click(rowsOf()[0].querySelector('.ui-row-menu'));
    fireEvent.click([...document.querySelectorAll('.ui-sheet .ui-row-press')].find((r) => r.textContent === 'Rename'));
  };
  const field = () => document.querySelector('input[aria-label="Bookmark name"]');
  const sheetButton = (name) => [...document.querySelectorAll('.ui-sheet button')].find((b) => b.textContent === name);

  it('opens on the name, selected: typing replaces it, and Enter saves it', () => {
    const updates = [];
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, update: (id, v) => updates.push([id, v]) };
    show();
    openRename();
    expect(document.activeElement).toBe(field());
    expect(field().selectionEnd - field().selectionStart).toBe(field().value.length);
    fireEvent.change(field(), { target: { value: 'For Dad' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(updates).toEqual([['b3', { label: 'For Dad' }]]);
    expect(field()).toBeNull();
  });

  it('Cancel never saves; Save writes the new name', () => {
    const updates = [];
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, update: (id, v) => updates.push([id, v]) };
    show();
    openRename();
    fireEvent.change(field(), { target: { value: 'typed then cancelled' } });
    fireEvent.click(sheetButton('Cancel'));
    expect(updates).toEqual([]);
    expect(field()).toBeNull();
    openRename();
    fireEvent.change(field(), { target: { value: 'kept' } });
    fireEvent.click(sheetButton('Save'));
    expect(updates).toEqual([['b3', { label: 'kept' }]]);
  });

  it('the menu says Open, Rename, Delete bookmark in plain words', () => {
    show();
    fireEvent.click(rowsOf()[0].querySelector('.ui-row-menu'));
    expect([...document.querySelectorAll('.ui-sheet .ui-row-title')].map((t) => t.textContent)).toEqual(['Open', 'Rename', 'Delete bookmark']);
  });
});

/* n118: one empty-state pattern. No bookmarks: the how-to and one primary button, no search or sort. */
describe('BookmarksScreen — empty state', () => {
  it('hides search and sort, names the bar button, offers one button that goes Home', () => {
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, all: () => [] };
    let home = 0;
    const r = render(<BookmarksScreen onBack={() => {}} onHome={() => { home++; }} onSearch={() => {}} onHistory={() => {}} theme="dark" onThemeChange={() => {}} />);
    expect(r.container.querySelector('input')).toBeNull();
    expect(sortBtn()).toBeNull();
    expect(r.container.querySelector('.ui-empty-text').textContent).toMatch(/Tap the bookmark at the top of any letter or chapter/);
    fireEvent.click(r.getByRole('button', { name: 'Start reading' }));
    expect(home).toBe(1);
  });

  it('a full list names its search box', () => {
    const r = show();
    expect(r.getByRole('searchbox', { name: 'Search bookmarks' })).toBeTruthy();
  });
});

/* n163 (idea sweep s19.2): the search also reads each bookmark's thought, the note the reader wrote on it. */
describe('BookmarksScreen — search matches thoughts', () => {
  it('finds a bookmark by a word only in its thought', () => {
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore,
      all: () => BOOKMARKS.map((b) => (b.id === 'b2' ? { ...b, thought: 'Remember the Shepherd here' } : b)) };
    show();
    fireEvent.change(box(), { target: { value: 'shepherd' } });
    expect(labels()).toEqual(['Zeta note']);
  });

  it('finds one from an older version by the words of its line and by its verse, and opens it there', () => {
    const places = [{ key: 'bible:john:3:30', text: '', name: 'verse 30', said: '' }, { key: 'bible:john:3:16:0-26', text: 'For God so loved the world', name: 'verse 16', said: 'For God so loved the world' }];
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, all: () => [...BOOKMARKS, { id: 'b4', hlKey: 'bible:john:3', label: 'John 3', thought: '', created: 1, updated: 1, places }] };
    const opened = [];
    render(<BookmarksScreen onBack={() => {}} onSearch={() => {}} onHistory={() => {}} onNavigateToSource={(to) => opened.push(to.key)} theme="dark" onThemeChange={() => {}} />);
    for (const typed of ['so loved', 'john 3:16', 'john 3:30', '']) {
      fireEvent.change(box(), { target: { value: typed } });
      if (typed) expect(rowsOf().length, typed).toBe(1);
      const row = rowsOf().find((r) => /John 3/.test(r.textContent));
      fireEvent.click(row.closest('.ui-row-press') || row.querySelector('.ui-row-press, button'));
    }
    expect(opened).toEqual(['bible:john:3:16:0-26', 'bible:john:3:16:0-26', 'bible:john:3:30', 'bible:john:3:30']);
  });

  it('opens verse 3 for "john 3:3", not the newer verse 36 or 30 that begins with it', () => {
    const places = [36, 30, 3].map((v) => ({ key: 'bible:john:3:' + v, text: '', name: 'verse ' + v, said: '' }));
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, all: () => [{ id: 'b4', hlKey: 'bible:john:3', label: 'John 3', thought: '', created: 1, updated: 1, places }] };
    const opened = [];
    render(<BookmarksScreen onBack={() => {}} onSearch={() => {}} onHistory={() => {}} onNavigateToSource={(to) => opened.push(to.key)} theme="dark" onThemeChange={() => {}} />);
    for (const typed of ['john 3:3', '3:3', 'john 3:30', 'john 3']) {
      fireEvent.change(box(), { target: { value: typed } });
      const row = rowsOf()[0];
      fireEvent.click(row.closest('.ui-row-press') || row.querySelector('.ui-row-press, button'));
    }
    expect(opened).toEqual(['bible:john:3:3', 'bible:john:3:3', 'bible:john:3:30', 'bible:john:3:36']);
  });

  it('a bookmark with no thought still matches on label and source', () => {
    show();
    fireEvent.change(box(), { target: { value: 'alpha' } });
    expect(labels().sort()).toEqual(['Alpha note', 'Mu note']);
  });
});

describe('BookmarksScreen — the orders are what they say (fix list #17)', () => {
  const withStore = (list) => { globalThis.BookmarkStore.all = () => list.slice(); };

  it('Oldest first is Newest first reversed, on the same time', () => {
    withStore([
      { id: 'x1', hlKey: 'bible:alpha:1', label: 'One', created: 100, updated: 900 },
      { id: 'x2', hlKey: 'bible:mu:1', label: 'Two', created: 200, updated: 200 },
      { id: 'x3', hlKey: 'bible:zeta:1', label: 'Three', created: 300, updated: 300 },
    ]);
    show();
    const newest = labels();
    expect(newest).toEqual(['One', 'Three', 'Two']);
    pick('Oldest first');
    expect(labels()).toEqual(newest.slice().reverse());
  });

  it('Name A-Z sorts a bookmark with no label by the name it shows, not first', () => {
    withStore([
      { id: 'y1', hlKey: 'bible:zeta:1', label: '', created: 1, updated: 1 },
      { id: 'y2', hlKey: 'bible:mu:1', label: 'Beta note', created: 2, updated: 2 },
      { id: 'y3', hlKey: 'bible:alpha:1', label: 'Alpha note', created: 3, updated: 3 },
    ]);
    show();
    pick('Name A-Z');
    expect(labels()).toEqual(['Alpha note', 'Beta note', 'Zeta 1']);
  });

  it('By place puts chapter 2 before chapter 10', () => {
    withStore([
      { id: 'z1', hlKey: 'bible:isaiah:10', label: 'Ten', created: 1, updated: 1 },
      { id: 'z2', hlKey: 'bible:isaiah:2', label: 'Two', created: 2, updated: 2 },
    ]);
    show();
    pick('By place');
    expect(labels()).toEqual(['Two', 'Ten']);
  });
});

/* lw-check-7 #10 (TalkBack): the list's Back said only "Back"; it now says where it goes, as Settings does. */
describe('BookmarksScreen — Back says where it goes (lw-check-7)', () => {
  it('names the place it returns to', () => {
    globalThis.BookmarkStore = { ...globalThis.BookmarkStore, all: () => [] };
    let utility = null;   // ScreenLayout is a stub here: read what the screen hands its bar (utilityNav says "Back to X")
    const stub = globalThis.ScreenLayout;
    globalThis.ScreenLayout = (p) => { utility = p.utility; return stub(p); };
    try {
      render(<BookmarksScreen onBack={() => {}} backLabel="Library" onHome={() => {}} onSearch={() => {}} onHistory={() => {}} theme="dark" onThemeChange={() => {}} />);
    } finally { globalThis.ScreenLayout = stub; }
    expect(utility && utility.backLabel).toBe('Library');
  });
});
