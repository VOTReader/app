/* W36 (sweep 2026-10-13): the journal hub's search and its card keyboard.
   ─────────────────────────────────────────────────────────────────
   (1) Search read only the title, the FIRST prose block's first 400
   characters and the tags, so a word in an entry's second paragraph (or
   deep in a long first one, or in a photo caption) never matched.
   (2) The options button sat INSIDE the card's role=button: Enter on it
   bubbled to the card's onKeyDown and opened the entry instead of the
   menu, and a role=button's children are presentational, so a screen
   reader lost the button. It is now a sibling of the open control. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { JournalHubScreen, JournalCardMenu } from './JournalHubScreen.jsx';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { loadBibleStudies } from '../../data/translations.js';
import { BookmarkStore } from '../../stores/bookmark-store.js';
import { NotebookStore } from '../../stores/notebook-store.js';
import { NoteStore } from '../../stores/note-store.js';
import * as ReactDOM from 'react-dom';
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;   // the sheets portal
/** What the letters' file answers about a letter; null: the real module does. */
const letters = vi.hoisted(() => ({ find: /** @type {any} */ (null) }));
vi.mock('../../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get findEntryContext() { return letters.find || real.findEntryContext; } }; });

/** @type {any} */ (globalThis).JournalCardMenu = JournalCardMenu;

const LONG = 'In the beginning was the quiet hour. '.repeat(14); // ~520 chars

const ENTRIES = [
  {
    id: 'e1', title: 'Morning prayer', created: 1720000000000, updated: 1720000000000, tags: ['dawn'],
    blocks: [
      { id: 'b1', type: 'p', text: 'A short first paragraph.' },
      { id: 'b2', type: 'p', text: 'The **mustard** seed and {{ref:Matthew 13:31}} came back to me.' },
    ],
  },
  {
    id: 'e2', title: 'Evening', created: 1720000100000, updated: 1720000100000, tags: [],
    blocks: [
      { id: 'b3', type: 'p', text: LONG + 'Then the lighthouse keeper spoke.' },
      { id: 'b4', type: 'image', mediaId: 'm1', caption: 'Harbor at dusk' },
    ],
  },
];

function setupGlobals() {
  window.ScreenLayout = ({ children, navChildren }) => (
    <div>
      <div className="test-nav">{navChildren}</div>
      {children}
    </div>
  );
  window.LibraryNav = () => null;
  window.JournalStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    get: (id) => ENTRIES.find(e => e.id === id) || null,
    all: () => ENTRIES.slice(),
    togglePin: vi.fn(),
    remove: vi.fn(),
    associatedDataSummary: () => null,
    collectAllMediaIds: () => [],
  };
  window.JournalHelpers = JournalHelpers;
}

function type(container, q) {
  fireEvent.change(container.querySelector('.jrn-search input'), { target: { value: q } });
}
function titles(container) {
  return Array.from(container.querySelectorAll('.jrn-card-title')).map(n => n.textContent);
}

beforeEach(() => { modalRegistry._reset(); setupGlobals(); });
afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete window.ScreenLayout;
  delete window.LibraryNav;
  delete window.JournalStore;
  delete window.JournalHelpers;
});

describe('JournalHubScreen search reads the whole entry (W36)', () => {
  it('finds a word in the second paragraph', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'mustard');
    expect(titles(container)).toEqual(['Morning prayer']);
  });

  it('finds a word past the first 400 characters, and a photo caption', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'lighthouse keeper');
    expect(titles(container)).toEqual(['Evening']);
    type(container, 'harbor');
    expect(titles(container)).toEqual(['Evening']);
  });

  it('matches the words a reader sees, not the markup: bold and scripture chips', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'the mustard seed and matthew 13:31');
    expect(titles(container)).toEqual(['Morning prayer']);
  });

  it('still matches title and tags, and shows No Matches for nothing', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'dawn');
    expect(titles(container)).toEqual(['Morning prayer']);
    type(container, 'evening');
    expect(titles(container)).toEqual(['Evening']);
    type(container, 'zzzz');
    expect(titles(container)).toEqual([]);
    expect(container.querySelector('.lib-none').textContent).toBe('No entries match “zzzz”.');
  });
});

/* The app may open straight on this list, and the letters come after it: an entry searched before them was known by its
   words without its letter's name, and stayed so until an entry was changed or the app started again. */
describe('JournalHubScreen while the letters are still on their way', () => {
  const g = /** @type {any} */ (globalThis);
  afterEach(() => { letters.find = null; delete g.__votCorpus; delete g.BIBLE_STUDIES; delete g.loadBibleStudies; });
  it('an entry is found by the name on its letter’s card as soon as they have come', () => {
    let come = 0;
    const told = new Set();
    g.__votCorpus = { subscribe: (/** @type {() => void} */ cb) => { told.add(cb); return () => told.delete(cb); }, getVersion: () => come };
    letters.find = (/** @type {string} */ id) => (come && id === 'the-wide-path' ? { title: 'The Wide Path', entry: { id, title: 'The Wide Path' } } : null);
    const entry = { id: 'e3', title: '', created: 1720000200000, updated: 1720000200000, tags: [], blocks: [{ id: 'c1', type: 'letter-card', volKey: 'one', letterId: 'the-wide-path' }] };
    window.JournalStore.all = () => [entry];
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'wide path');
    expect(titles(container)).toEqual([]);
    act(() => { come = 1; told.forEach((cb) => cb()); });
    expect(titles(container)).toEqual(['The Wide Path']);
  });

  it('and by the name of a Bible study’s chapter as soon as the studies have', async () => {
    g.loadBibleStudies = loadBibleStudies;
    letters.find = (/** @type {string} */ id) => (g.BIBLE_STUDIES && id === 'purity-ch1' ? { title: 'Purity', entry: { id, title: 'Purity, Part One' } } : null);
    window.JournalStore.all = () => [{ id: 'e4', title: 'Tonight', created: 1720000200000, updated: 1720000200000, tags: [], blocks: [{ id: 'c1', type: 'letter-card', volKey: 'study', letterId: 'purity-ch1' }] }];
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'part one');
    expect(titles(container)).toEqual([]);
    const file = /** @type {HTMLScriptElement} */ (document.querySelector('script[src*="bible-studies"]'));   // the list has asked for them
    g.BIBLE_STUDIES = [];
    await act(async () => { file.dispatchEvent(new Event('load')); });
    expect(titles(container)).toEqual(['Tonight']);
  });
});

/* The words on a note's, a bookmark's or a notebook's card are not the entry's own: they can change while this list is open
   (a bookmark deleted in Bookmarks, its name searched for here, then Undo pressed on the message that is still there). */
describe('JournalHubScreen and the names of his own things on cards', () => {
  const g = /** @type {any} */ (globalThis);
  const stores = { BookmarkStore, NotebookStore, NoteStore };
  beforeEach(() => { for (const [name, store] of Object.entries(stores)) { store._resetForTests({ forceLoaded: true }); g[name] = store; } });
  afterEach(() => { for (const name of Object.keys(stores)) delete g[name]; });

  it('an entry is found by them, the words marked, and at once by one that is given or comes back', () => {
    const notebook = /** @type {any} */ (NotebookStore.add('Wednesday group')).id;
    const mark = () => BookmarkStore.add(/** @type {any} */ ({ id: 'bk', hlKey: 'bible:john:3', label: 'My anchor chapter' }));
    mark();
    NoteStore.set('n1', /** @type {any} */ ({ body: 'Mercy before judgment', keys: ['bible:john:3:17'], fullText: 'For God did not send His Son' }));
    const entry = (/** @type {string} */ title, /** @type {any} */ block) => ({ id: title, title, created: 1720000200000, updated: 1720000200000, tags: [], blocks: [{ id: title + '1', ...block }] });
    window.JournalStore.all = () => [entry('A', { type: 'notebook-card', notebookId: notebook }), entry('B', { type: 'bookmark-card', bookmarkId: 'bk' }), entry('C', { type: 'note-card', noteGroupId: 'n1' })];
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const found = (/** @type {string} */ q) => { type(container, q); return titles(container); };
    expect(found('wednesday')).toEqual(['A']);
    expect(container.querySelector('.jrn-card-snippet').textContent).toBe('Wednesday group');
    expect(container.querySelector('.jrn-card-snippet mark').textContent).toBe('Wednesday');
    expect(found('anchor chapter')).toEqual(['B']);
    expect(found('before judgment')).toEqual(['C']);
    act(() => BookmarkStore.remove('bk'));
    for (const [q, change, title] of /** @type {[string, () => void, string][]} */ ([
      ['thursday', () => NotebookStore.rename(notebook, 'Thursday group'), 'A'],
      ['anchor chapter', mark, 'B'],
      ['lamp lit', () => NoteStore.set('n1', { body: 'Keep the lamp lit' }), 'C'],
    ])) {
      expect(found(q)).toEqual([]);
      act(change);
      expect(titles(container)).toEqual([title]);
    }
    expect(found('wednesday')).toEqual([]);
  });
});

describe('New entry from a searched list', () => {
  it('lets the search go, so the way back shows the list the new entry stands in', () => {
    const onCreateEntry = vi.fn();
    const hub = <JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onCreateEntry={onCreateEntry} />;
    const { container, unmount } = render(hub);
    type(container, 'dawn');
    fireEvent.click(screen.getByLabelText('New entry'));
    expect(onCreateEntry).toHaveBeenCalledTimes(1);
    unmount();
    const back = render(hub).container;
    expect(/** @type {HTMLInputElement} */ (back.querySelector('.jrn-search input')).value).toBe('');
    expect(titles(back).length).toBe(2);
  });
});

describe('JournalHubScreen card keyboard (W36)', () => {
  it('Enter on the options button does not open the entry', () => {
    const onOpenEntry = vi.fn();
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={onOpenEntry} />);
    const btn = container.querySelector('.jrn-card-menu-btn');
    fireEvent.keyDown(btn, { key: 'Enter' });
    fireEvent.keyDown(btn, { key: ' ' });
    expect(onOpenEntry).not.toHaveBeenCalled();
    fireEvent.click(btn);
    expect(onOpenEntry).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();   // titled by the entry (mock v2 l-jmenu)
  });

  it('the options button is not nested inside the role=button open control', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const btn = container.querySelector('.jrn-card-menu-btn');
    expect(btn.closest('[role="button"]')).toBeNull();
    expect(btn.closest('.jrn-card')).toBeTruthy();
  });

  it('Enter or Space on the card opens the entry; a click anywhere on the card does too', () => {
    const onOpenEntry = vi.fn();
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={onOpenEntry} />);
    const open = container.querySelector('.jrn-card [role="button"]');
    expect(open.getAttribute('tabindex')).toBe('0');
    fireEvent.keyDown(open, { key: 'Enter' });
    expect(onOpenEntry).toHaveBeenLastCalledWith('e2');
    fireEvent.keyDown(open, { key: ' ' });
    expect(onOpenEntry).toHaveBeenCalledTimes(2);
    fireEvent.click(container.querySelector('.jrn-card'));
    expect(onOpenEntry).toHaveBeenCalledTimes(3);
  });
});

/* n118 / n189: an empty tab shows its how-to and no search or sort; a full tab names its search box. */
describe('JournalHubScreen empty state and search name', () => {
  it('no entries: no search box or sort, the how-to stays', () => {
    window.JournalStore.all = () => [];
    const { container } = render(<JournalHubScreen onBack={() => {}} onCreateEntry={() => {}} />);
    expect(container.querySelector('.jrn-search input')).toBeNull();
    expect(container.querySelector('.notes-index-sort-btn')).toBeNull();
    expect(container.querySelector('.ui-empty-title').textContent).toBe('No entries yet');
  });

  it('a full list names its search box', () => {
    render(<JournalHubScreen onBack={() => {}} onCreateEntry={() => {}} />);
    expect(screen.getByRole('searchbox', { name: 'Search journal entries' })).toBeTruthy();
  });
});

/* id-datasafe 121 + 124: a search card showed the entry's opening lines, not the words that
   matched, and the header kept counting every entry. */
describe('JournalHubScreen search shows what matched (id-datasafe 121, 124)', () => {
  it('a card shows the words around the hit, marked, and says when it was in a caption', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'lighthouse');
    const snip = /** @type {HTMLElement} */ (container.querySelector('.jrn-card-snippet'));
    expect(snip.querySelector('mark').textContent).toBe('lighthouse');
    expect(snip.textContent).toContain('Then the lighthouse keeper spoke.');
    expect(snip.textContent.startsWith('…')).toBe(true);           // cut from a long paragraph
    expect(snip.textContent.length).toBeLessThan(140);
    type(container, 'harbor');
    expect(container.querySelector('.jrn-card-snippet').textContent).toBe('In a caption: Harbor at dusk');
    expect(container.querySelector('.jrn-card-snippet mark').textContent).toBe('Harbor');
  });

  it('a hit in the title alone keeps the usual preview', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'morning');
    expect(container.querySelector('.jrn-card-snippet')).toBeNull();
    expect(container.querySelector('.jrn-card-preview').textContent).toBe('A short first paragraph.');
  });

  it('the header count follows the search', () => {
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    const count = () => container.querySelector('.lib-qline-count').textContent;
    expect(count()).toBe('2 entries');
    type(container, 'mustard');
    expect(count()).toBe('1 of 2 entries');
    type(container, '');
    expect(count()).toBe('2 entries');
  });
});

/* A notebook's pages stay in the order they were written; one of a year's is found by its month or by any of its words. */
describe('JournalHubScreen — a page stays where it was written', () => {
  const day = (m, d) => new Date(2024, m, d, 9).getTime();
  const entry = (id, title, created, updated, text = 'Words.') => ({ id, title, created, updated: updated || created, tags: [], blocks: [{ id: id + 'b', type: 'p', text }] });
  beforeEach(() => { localStorage.removeItem('vot-list-orders'); });

  it('mending an old entry does not move it; "Last edited" is an order of its own, and it is kept', () => {
    window.JournalStore.all = () => [entry('a', 'March', day(2, 3), day(9, 9)), entry('b', 'May', day(4, 1)), entry('c', 'April', day(3, 1))];
    const first = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect(titles(first.container)).toEqual(['May', 'April', 'March']);
    expect(first.container.querySelectorAll('.jrn-card-date')[2].textContent).toMatch(/^Mar 3, 2024/);
    fireEvent.click(first.container.querySelector('.lib-qline .ui-tool'));
    fireEvent.click([...document.querySelectorAll('[role="radio"]')].find((b) => b.textContent.includes('Last edited')));
    expect(titles(first.container)).toEqual(['March', 'May', 'April']);
    expect(first.container.querySelector('.jrn-card-date').textContent).toMatch(/^Edited Oct 9, 2024/);
    first.unmount();
    expect(titles(render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />).container)).toEqual(['March', 'May', 'April']);
  });

  it('a long journal stands under its months', () => {
    window.JournalStore.all = () => Array.from({ length: 14 }, (_, i) => entry('m' + i, 'Entry ' + i, day(i % 2 ? 4 : 2, i + 1)));
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect([...container.querySelectorAll('.lib-head')].map((h) => h.textContent)).toEqual(['May 2024 7', 'March 2024 7']);
  });

  it('a reference is found however it is typed, and words that stand apart show one of them', async () => {
    // @ts-ignore -- a classic script: it sets window.VotSearchData, the names of the books
    await import('../../../search-data.js');
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, 'matt 13');
    expect(titles(container)).toEqual(['Morning prayer']);
    expect(container.querySelector('.jrn-card-snippet mark').textContent).toBe('Matthew 13');
    type(container, 'keeper hour');
    expect(titles(container)).toEqual(['Evening']);
    expect(container.querySelector('.jrn-card-snippet mark').textContent).toBe('keeper');
  });

  /* The words under a hit were looked for letter by letter: an entry found by its John 3:17 showed "1 [John 3]:1" when that
     stood higher up, and "psalm 23 for hard days", which he wrote so, the 23 of a June above it. */
  it.each([
    ['john 3', ['Read 1 John 3:1.', 'Then John 3:17.'], 'Then John 3:17.', 'John 3'],
    ['isaiah 4', ['Isaiah 40 at dawn.', 'Isaiah 4 at night.'], 'Isaiah 4 at night.', 'Isaiah 4'],
    ['ps 23', ['Psalm 123 first.', 'Then Psalm 23.'], 'Then Psalm 23.', 'Psalm 23'],
    ['psalm 23 for hard days', ['We left on June 23.', 'Psalm 23 for hard days'], 'Psalm 23 for hard days', 'Psalm 23 for hard days'],
    ['psalms', ['We sang Psalm 100.'], 'We sang Psalm 100.', 'Psalm'],
    ['her sabah', ['İsa ile İman: her sabah'], 'İsa ile İman: her sabah', 'her sabah'],
  ])('%s: the card shows and marks what was found', async (typed, lines, shown, marked) => {
    // @ts-ignore -- a classic script, as above
    await import('../../../search-data.js');
    window.JournalStore.all = () => [{ ...entry('a', 'Tonight', day(2, 3)), blocks: lines.map((text, i) => ({ id: 'b' + i, type: 'p', text })) }];
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    type(container, typed);
    expect(titles(container)).toEqual(['Tonight']);
    expect(container.querySelector('.jrn-card-snippet').textContent).toBe(shown);
    expect(container.querySelector('.jrn-card-snippet mark').textContent).toBe(marked);
  });
});
