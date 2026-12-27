/* Journal pin/menu UX (2026-07-12, owner-reported).
   ─────────────────────────────────────────────────────────────────
   (1) VIEWER NAV DECONGESTION: the viewer used to add SEPARATE pin +
   delete icons to LibraryNav (8 icons total) — they rendered off-screen
   on narrow Android. The nav now carries ONE ⋯ button that opens the
   same entry-options sheet the hub cards use (JournalCardMenu) with the
   redundant "Open Entry" hidden and the triple-confirm delete inside.

   (2) HUB PIN MARKER: the pinned indicator used to be an absolutely-
   positioned icon at right:44px that drew ON TOP of the card's
   timestamp. It is now an INLINE glyph inside the date span — it flows
   with the text and can never overlap.

   Screens read bare globals — stubbed below; JournalCardMenu is real
   (imported from the hub module, exactly how the bundle globalizes it). */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { JournalViewerScreen } from './JournalViewerScreen.jsx';
import { JournalHubScreen, JournalCardMenu } from './JournalHubScreen.jsx';
import * as ReactDOM from 'react-dom';
/** @type {any} */ (globalThis).ReactDOM = ReactDOM;   // the sheets portal

/** @type {any} */ (globalThis).JournalCardMenu = JournalCardMenu;

const ENTRY = {
  id: 'e1', title: 'Morning Reflection', pinned: true,
  created: 1720000000000, updated: 1720000000000,
  blocks: [], tags: [],
};

function setupGlobals({ entries = [ENTRY] } = {}) {
  // The utility bar's actions and menu, as the real bar draws them.
  window.ScreenLayout = ({ children, utility }) => (
    <div>
      <div className="test-nav">{utility && utility.actions}{utility && utility.menu}</div>
      {children}
    </div>
  );
  window.LibraryNav = (opts) => <>{(opts && opts.rightExtras) || null}</>;
  window.JournalStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    get: (id) => entries.find(e => e.id === id) || null,
    all: () => entries.slice(),
    togglePin: vi.fn(),
    remove: vi.fn(),
    associatedDataSummary: () => null,
  };
  window.JournalHelpers = {
    entryDisplayTitle: (e) => e.title,
    previewText: () => 'a short preview',
    attachmentSummary: () => [],
    shortDate: () => 'Jul 12',
    shortTime: () => '3:04 PM',
    longDate: () => 'July 12, 2026',
  };
}

beforeEach(() => {
  modalRegistry._reset();
});

afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete window.ScreenLayout;
  delete window.LibraryNav;
  delete window.JournalStore;
  delete window.JournalHelpers;
});

describe('JournalViewerScreen — decongested nav + ⋯ entry menu', () => {
  it('mock v2 l-jview: the bar carries Edit as a word and ONE ⋯; no pencil, no pin or delete icons', () => {
    setupGlobals();
    const onEdit = vi.fn();
    const { container } = render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={onEdit} />);
    expect(screen.getByLabelText('Entry options').getAttribute('aria-haspopup')).toBe('dialog');
    expect(screen.queryByLabelText('Edit entry')).toBeNull();
    expect(container.querySelector('.jrn-pin-btn')).toBeNull();
    expect(container.querySelector('.jrn-del-btn')).toBeNull();
    fireEvent.click(container.querySelector('.test-nav .bar-text-action'));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.test-nav .bar-text-action').textContent).toBe('Edit');
  });

  it('an entry without a title is headed by its date, not by the words that stand right below', () => {
    setupGlobals({ entries: [{ ...ENTRY, title: '', pinned: false }] });
    window.JournalHelpers.entryDisplayTitle = () => 'The water was still.';
    const { container } = render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />);
    expect(container.querySelector('h1').textContent).toBe('July 12, 2026');
    expect(container.querySelector('.jrn-viewer-date').textContent).toBe('3:04 PM');
    cleanup();
    setupGlobals();
    const titled = render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />).container;
    expect(titled.querySelector('h1').textContent).toBe('Morning Reflection');
    expect(titled.querySelector('.jrn-viewer-date').textContent).toBe('July 12, 2026\u00a0· 3:04 PM\u00a0· Pinned');
  });

  it('⋯ opens Edit/Pin/Delete — the pen FAB is gone (Edit now lives in the menu); Open stays hidden', () => {
    setupGlobals();
    const { container } = render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />);
    // No floating pen — the edit affordance moved INTO the ⋯ menu.
    expect(container.querySelector('.jrn-fab-action.is-edit')).toBeNull();
    fireEvent.click(screen.getByLabelText('Entry options'));
    expect(screen.queryByText('Open')).toBeNull();       // already inside the entry
    expect(within(screen.getByRole('dialog')).getByText('Edit')).toBeTruthy();
    expect(screen.getByText('Unpin')).toBeTruthy();      // ENTRY.pinned = true
    expect(screen.getByText('Delete entry')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Morning Reflection' })).toBeTruthy();   // mock v2 l-jmenu: the sheet is titled by the entry
    expect(modalRegistry.peek().id).toBe('journal-card-menu');
  });

  it('the menu Edit item calls onEdit', () => {
    const onEdit = vi.fn();
    setupGlobals();
    render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={onEdit} />);
    fireEvent.click(screen.getByLabelText('Entry options'));
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Edit'));
    expect(onEdit).toHaveBeenCalled();
  });

  it('the menu pin item toggles the pin in the store', () => {
    setupGlobals();
    render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />);
    fireEvent.click(screen.getByLabelText('Entry options'));
    fireEvent.click(screen.getByText('Unpin'));
    expect(window.JournalStore.togglePin).toHaveBeenCalledWith('e1');
  });

  // review of batch 54: a draft left by a save that had failed on a full phone put the entry back at the next start
  it('an entry deleted, from its page or from the list, takes its draft with it, and no other', () => {
    for (const page of [() => <JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} />, () => <JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} onCreateEntry={() => {}} />]) {
      setupGlobals();
      const drafts = { e1: { title: 'Morning Reflection', blocks: [], ts: 1, n: 'a' }, e2: { title: 'Another', blocks: [], ts: 2, n: 'b' } };
      localStorage.setItem('vot-journal-draft', JSON.stringify({ v: 2, drafts }));
      render(page());
      fireEvent.click(screen.getByLabelText(/^Entry options/));
      fireEvent.click(screen.getByText('Delete entry'));
      fireEvent.click(screen.getByText('Continue'));
      fireEvent.click(screen.getByText('Continue'));
      expect(Object.keys(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts), 'asked, not yet answered').toEqual(['e1', 'e2']);
      fireEvent.click(screen.getByText('Delete entry'));
      expect(window.JournalStore.remove).toHaveBeenCalledWith('e1');
      expect(Object.keys(JSON.parse(localStorage.getItem('vot-journal-draft')).drafts)).toEqual(['e2']);
      cleanup(); localStorage.removeItem('vot-journal-draft');
    }
  });

  it('delete runs the triple confirm (NO type-DELETE — owner call 2026-07-28: typing is reserved for the Settings erase-all wipe)', () => {
    setupGlobals();
    const onBack = vi.fn();
    const { container } = render(<JournalViewerScreen entryId="e1" onBack={onBack} onEdit={() => {}} />);
    fireEvent.click(screen.getByLabelText('Entry options'));
    fireEvent.click(screen.getByText('Delete entry'));
    expect(screen.getByText('Delete this entry?')).toBeTruthy();
    fireEvent.click(screen.getByText('Continue'));
    fireEvent.click(screen.getByText('Continue'));
    expect(container.querySelector('.jrn-tripledel-input')).toBeNull();
    const finalBtn = /** @type {HTMLButtonElement} */ (screen.getByText('Delete entry'));
    expect(finalBtn.disabled).toBe(false);
    fireEvent.click(finalBtn);
    expect(window.JournalStore.remove).toHaveBeenCalledWith('e1');
    expect(onBack).toHaveBeenCalled();
  });
});

describe('JournalViewerScreen — inline {{ref:}} links actually navigate (dead-UI sweep 2026-07-12)', () => {
  // Pre-fix these tappable gold links called window.__openScriptureSheet — a
  // bridge NO screen installs — so the tap was a silent no-op.
  const REF_ENTRY = {
    ...ENTRY,
    blocks: [{ id: 'b1', type: 'p', text: 'See {{ref:Psalms 23:1}} this morning.' }],
  };

  afterEach(() => {
    delete window.parseRefStr;
    delete window.findBook;
    delete window.__loadBibleCorpus;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('tapping the ref navigates to the verse endpoint when the corpus is resolvable', () => {
    setupGlobals({ entries: [REF_ENTRY] });
    window.parseRefStr = (s) => (s === 'Psalms 23:1' ? { rawBook: 'Psalms', chapter: 23, verse: 1, verseEnd: null, tag: null } : null);
    window.findBook = () => 'psalms';
    const onNavigateToLink = vi.fn();
    const { container } = render(
      <JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} onNavigateToLink={onNavigateToLink} />
    );
    fireEvent.click(container.querySelector('.jrn-inline-ref'));
    expect(onNavigateToLink).toHaveBeenCalledWith(
      { type: 'bible', bookId: 'psalms', chapter: 23, verse: 1 },
      expect.anything()
    );
  });

  it('a part of a letter opens at its words and shows them, of words said twice the ones he quoted', () => {
    const part = { id: 'b1', type: 'letter-card', volKey: 'two', letterId: 'the-wide-path', excerpt: 'Woe to you', blockKey: '3', start: 40, end: 50 };
    setupGlobals({ entries: [{ ...ENTRY, blocks: [part] }] });
    Object.assign(window.JournalHelpers, {
      resolveLetterCard: () => ({ title: 'The Wide Path', eyebrow: 'Volume Two', body: part.excerpt, isExcerpt: true }),
      refKeyToEndpoint: () => ({ type: 'letter', letterId: 'the-wide-path', screen: 'vot-two-letter' }),
    });
    vi.stubGlobal('JrnExpandable', ({ text }) => <p>{text}</p>);
    const onNavigateToLink = vi.fn();
    render(<JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} onNavigateToLink={onNavigateToLink} />);
    fireEvent.click(screen.getByRole('button', { name: /The Wide Path/ }));
    expect(onNavigateToLink).toHaveBeenCalledWith(
      expect.objectContaining({ letterId: 'the-wide-path', key: expect.stringMatching(/:3$/), text: 'Woe to you', start: 40 }),
      expect.objectContaining({ lit: true, sourceLetterTitle: expect.stringContaining('Morning Reflection') })
    );
  });

  it('when the Bible corpus is not loaded, the tap fires the loader and navigates once it resolves', () => {
    vi.useFakeTimers();
    setupGlobals({ entries: [REF_ENTRY] });
    window.parseRefStr = () => ({ rawBook: 'Psalms', chapter: 23, verse: 1, verseEnd: null, tag: null });
    let loaded = false;
    window.findBook = () => (loaded ? 'psalms' : null);
    window.__loadBibleCorpus = vi.fn(() => { loaded = true; });
    const onNavigateToLink = vi.fn();
    const { container } = render(
      <JournalViewerScreen entryId="e1" onBack={() => {}} onEdit={() => {}} onNavigateToLink={onNavigateToLink} />
    );
    fireEvent.click(container.querySelector('.jrn-inline-ref'));
    expect(window.__loadBibleCorpus).toHaveBeenCalled();
    expect(onNavigateToLink).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300); // one retry tick after the "load" lands
    expect(onNavigateToLink).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'bible', bookId: 'psalms', chapter: 23 }),
      expect.anything()
    );
  });
});

describe('JournalHubScreen — inline pin indicator (no timestamp overlap)', () => {
  it('a pinned card renders the pin INSIDE the date span; the old absolute marker is gone', () => {
    setupGlobals();
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect(container.querySelector('.jrn-card-pin-marker')).toBeNull();
    const inline = container.querySelector('.jrn-card-date .jrn-card-pin-inline');
    expect(inline).toBeTruthy();
  });

  it('an unpinned card renders no pin glyph at all', () => {
    setupGlobals({ entries: [{ ...ENTRY, id: 'e2', pinned: false }] });
    const { container } = render(<JournalHubScreen onBack={() => {}} onOpenEntry={() => {}} />);
    expect(container.querySelector('.jrn-card-pin-inline')).toBeNull();
    expect(container.querySelector('.jrn-card-pin-marker')).toBeNull();
  });
});
