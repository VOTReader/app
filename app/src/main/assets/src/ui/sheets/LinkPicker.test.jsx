/* LinkPicker — SHEETS-UX 2026-07-12 redesign lock-down.
   ─────────────────────────────────────────────────────────────────
   Pins: (1) the source-context strip ("Linking from …") in link mode and
   its absence in card/excerpt journal mode; (2) the removal of the old
   red-×-beside-green-✓ header pair; (3) the success strip + separated Undo
   (removes the link, keeps the picker open); (4) close now KEEPS a created
   link instead of silently removing it (the app-consistent dismiss). Reads
   bare globals, so we stub them. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { LinkPicker } from './LinkPicker.jsx';

function stubGlobals() {
  window.RecentNavStore = { list: () => [], add: vi.fn() };
  window.searchNavIndex = () => [];
  window.navItemToEndpoint = (item) => ({ type: 'bible', key: 'k', label: item.label });
  window.LinkStore = { remove: vi.fn(), all: () => [] };
  window.buildSourceEndpoint = () => ({ key: 's', label: 'src' });
  window.persistLink = vi.fn(() => ({ id: 'lnk1', target: { label: 'Genesis 1:1' } }));
  window.buildNavTree = () => ({ bibleBooks: [], matthewChapters: [], collections: [], studies: [] });
  window.contentDocToNavItem = () => null;
}

afterEach(() => {
  cleanup();
  ['RecentNavStore', 'searchNavIndex', 'navItemToEndpoint', 'LinkStore', 'buildSourceEndpoint',
    'persistLink', 'buildNavTree', 'contentDocToNavItem', 'VotSearchMini',
    '__loadBibleCorpus', '__loadVotCorpus', '__loadMatthewCorpus'].forEach(k => delete window[k]);
});

const baseProps = {
  sourceKey: 'bible:john:3:16', sourceLabel: 'John 3:16',
  sourceStart: undefined, sourceEnd: undefined, sourceText: '',
  onClose: () => {}, onRequestRefine: () => {},
  lastCreatedLink: null, onLinkCreated: () => {}, mode: null, onPickTarget: null,
};

describe('LinkPicker dialog semantics', () => {
  it('is a labelled modal with focus contained inside the picker', () => {
    stubGlobals();
    render(<LinkPicker {...baseProps} />);
    const dialog = screen.getByRole('dialog', { name: 'Link to…' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});

describe('LinkPicker source context', () => {
  it('the quote fits its one line, cut between two words ("and Go\u2026", 12-25)', () => {
    stubGlobals();
    const { container } = render(<LinkPicker {...baseProps} sourceText="And God saw the light, that it was good; and God divided the light from the darkness." sourceLabel="Genesis 1:4" />);
    expect(container.querySelector('.navpick-context-excerpt').textContent).toBe('And God saw the light, that it was good\u2026');
  });

  // A letter's lines stand in blocks of their own and the words kept with a mark have no space between them (excerpt-display.js).
  it('a space stands where a chosen line ended', () => {
    stubGlobals();
    const { container } = render(<LinkPicker {...baseProps} sourceText="have chosen!Repent, and kiss The" sourceLabel="The Wide Path" />);
    expect(container.querySelector('.navpick-context-excerpt').textContent).toBe('have chosen! Repent, and kiss The');
  });

  it('link mode shows the "Linking from" source strip', () => {
    stubGlobals();
    const { container } = render(<LinkPicker {...baseProps} />);
    expect(container.querySelector('.navpick-context')).toBeTruthy();
    expect(screen.getByText(/^From /)).toBeTruthy();
    expect(screen.getByText('From John 3:16')).toBeTruthy();
  });

  it('card/excerpt journal mode (no source) shows NO context strip', () => {
    stubGlobals();
    const { container } = render(
      <LinkPicker {...baseProps} sourceKey={null} sourceLabel={null} mode="card" onPickTarget={() => {}} />
    );
    expect(container.querySelector('.navpick-context')).toBeNull();
  });
});

describe('LinkPicker header no longer pairs a destructive × with a confirm ✓', () => {
  it('renders neither the red undo-× nor the green ✓ in the header', () => {
    stubGlobals();
    const { container } = render(<LinkPicker {...baseProps} lastCreatedLink={{ id: 'lnk1', target: { label: 'Genesis 1:1' } }} />);
    expect(container.querySelector('.navpick-close-undo')).toBeNull();
    expect(container.querySelector('.navpick-confirm-green')).toBeNull();
    // a single neutral close remains
    expect(container.querySelector('.navpick-close')).toBeTruthy();
  });
});

describe('LinkPicker success strip + Undo', () => {
  it('shows the success strip with the created target label', () => {
    stubGlobals();
    render(<LinkPicker {...baseProps} lastCreatedLink={{ id: 'lnk1', target: { label: 'Genesis 1:1' } }} />);
    expect(screen.getByText(/Linked to Genesis 1:1/)).toBeTruthy();
  });
  it('quotes the words it was made from, cut between two of them ("that it was goo\u2026", 12-25)', () => {
    stubGlobals();
    render(<LinkPicker {...baseProps} sourceText="And God saw the light, that it was good; and God divided" sourceLabel="Genesis 1:4" lastCreatedLink={{ id: 'lnk1', target: { label: 'John 1:5' } }} />);
    expect(document.querySelector('.navpick-success-text').textContent).toBe('From \u201cAnd God saw the light, that it was good\u2026\u201d in Genesis 1:4.');
  });

  it('Undo removes the link + clears state but does NOT close the picker', () => {
    stubGlobals();
    const onClose = vi.fn();
    const onLinkCreated = vi.fn();
    render(<LinkPicker {...baseProps} onClose={onClose} onLinkCreated={onLinkCreated} lastCreatedLink={{ id: 'lnk1', target: { label: 'Genesis 1:1' } }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo this link' }));
    expect(window.LinkStore.remove).toHaveBeenCalledWith('lnk1');
    expect(onLinkCreated).toHaveBeenCalledWith(null);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('LinkPicker close keeps the created link', () => {
  it('the close × calls onClose WITHOUT removing the last link (app-consistent dismiss)', () => {
    stubGlobals();
    const onClose = vi.fn();
    render(<LinkPicker {...baseProps} onClose={onClose} lastCreatedLink={{ id: 'lnk1', target: { label: 'Genesis 1:1' } }} />);
    // The close is aria-labelled "Done" once a link exists.
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
    expect(window.LinkStore.remove).not.toHaveBeenCalled();
  });
});

/* ── SESSION-2 overhaul (UX-BATCH-2026-07-12): tabs, Browse, Recent, text ── */

describe('LinkPicker mode tabs', () => {
  it('renders Search / Browse / Recent with Search active by default', () => {
    stubGlobals();
    const { container } = render(<LinkPicker {...baseProps} />);
    const tabs = [...container.querySelectorAll('.navpick-tab')];
    expect(tabs.map(t => t.textContent)).toEqual(['Search', 'Browse', 'Recent']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('.navpick-search-input')).toBeTruthy();
  });
});

describe('LinkPicker Browse mode', () => {
  it('walks Bible → book → chapter grid and requests VERSE refinement on a chapter', () => {
    stubGlobals();
    const ch = (n) => ({ kind: 'bible-chapter', bookId: 'genesis', chapter: n, label: 'Genesis ' + n, category: 'Old Testament', title: 'Genesis' });
    window.buildNavTree = () => ({
      bibleBooks: [{ bookId: 'genesis', title: 'Genesis', category: 'Old Testament', chapters: [ch(1), ch(2)] }],
      matthewChapters: [],
      collections: [{ label: 'Volume One', entries: [{ kind: 'letter', letterId: 'l1', label: 'First Letter', category: 'Volume One', collection: 'Volume One' }] }],
      studies: [],
    });
    const onRequestRefine = vi.fn();
    const { container } = render(<LinkPicker {...baseProps} onRequestRefine={onRequestRefine} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Browse' }));
    // Roots: the app's own sections
    expect(screen.getByText('The Bible')).toBeTruthy();
    expect(screen.getByText('Volume One')).toBeTruthy();
    fireEvent.click(screen.getByText('The Bible'));
    expect(screen.getByText('Genesis')).toBeTruthy();
    fireEvent.click(screen.getByText('Genesis'));
    const grid = container.querySelector('.navpick-ch-grid');
    expect(grid).toBeTruthy();
    expect([...grid.querySelectorAll('.navpick-ch-btn')].map(b => b.textContent)).toEqual(['1', '2']);
    fireEvent.click(grid.querySelectorAll('.navpick-ch-btn')[0]);
    expect(onRequestRefine).toHaveBeenCalledWith(expect.objectContaining({ kind: 'verse' }));
    // Breadcrumb back pops one level (grid → book list)
    fireEvent.click(container.querySelector('.navpick-crumb-back'));
    expect(screen.getByText('Genesis')).toBeTruthy();
  });

  it('lists the collections and studies by name alone, and a letter without the name over the list', () => {
    stubGlobals();
    const hd = { kind: 'holy-days-entry', entryId: 'passover', label: 'Passover', category: 'Holy Days', collection: 'Regarding The Holy Days' };
    const studyCh = (id, label, study) => ({ kind: 'study-letter-chapter', studyChapterId: id, label, category: 'Bible Studies', collection: study });
    window.buildNavTree = () => ({
      bibleBooks: [],
      matthewChapters: [],
      collections: [
        { label: 'Volume One', entries: [{ kind: 'letter', letterId: 'l1', label: 'First Letter', category: 'Volume One', collection: 'Volume One' }] },
        { label: 'Holy Days', entries: [hd, { ...hd, entryId: 'tabernacles', label: 'Tabernacles' }] },
      ],
      studies: [
        { label: 'Odds Chart', chapters: [studyCh('odds-1', 'The Odds', 'Odds Chart')] },
        { label: 'Purity', chapters: [studyCh('p1', 'Part One', 'Purity'), studyCh('p2', 'Part Two', 'Purity')] },
      ],
    });
    const { container } = render(<LinkPicker {...baseProps} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Browse' }));
    const rows = () => [...container.querySelectorAll('.navpick-row')].map((r) => r.textContent);
    expect(rows()).toEqual(['Volume One', 'Holy Days', 'Odds Chart', 'Purity']);
    fireEvent.click(screen.getByText('Holy Days'));
    expect(rows()).toEqual(['Passover', 'Tabernacles']);
  });
});

describe('LinkPicker Recent mode — the link network', () => {
  it('lists recent links as From ⇄ To chips; tapping an endpoint reuses it as the target', () => {
    stubGlobals();
    window.LinkStore.all = () => [{
      id: 'L1', created: 5,
      source: { key: 'bible:john:3:16', label: 'John 3:16', type: 'bible' },
      target: { key: 'letter:l1:0', label: 'First Letter', type: 'letter' },
    }];
    const onLinkCreated = vi.fn();
    const { container } = render(<LinkPicker {...baseProps} onLinkCreated={onLinkCreated} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Recent' }));
    const chipLabels = [...container.querySelectorAll('.navpick-link-ep-label')].map(e => e.textContent);
    expect(chipLabels).toEqual(['John 3:16', 'First Letter']);
    const chips = [...container.querySelectorAll('.navpick-link-endpoint')];
    fireEvent.click(chips[1]); // the To chip
    expect(window.persistLink).toHaveBeenCalledWith(
      expect.objectContaining({ key: 's' }),
      expect.objectContaining({ key: 'letter:l1:0', label: 'First Letter' }),
    );
    expect(onLinkCreated).toHaveBeenCalled();
  });

  it('shows an honest empty state before any links exist', () => {
    stubGlobals();
    render(<LinkPicker {...baseProps} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Recent' }));
    expect(screen.getByText('Nothing here yet')).toBeTruthy();
  });
});

describe('LinkPicker search scope toggle (Titles & refs / Full text)', () => {
  function stubEngine() {
    window.navItemToEndpoint = (item) => ({ type: 'bible', key: 'k', label: item.label, verse: item.verse || null });
    window.contentDocToNavItem = (doc) => ({
      kind: 'bible-chapter', bookId: doc.bookId, chapter: doc.chapterNum, verse: doc.verseNum,
      label: doc.ref, category: 'New Testament', title: doc.ref,
    });
    window.VotSearchMini = {
      init: vi.fn(async () => true),
      getState: () => ({ ready: true }),
      snippet: (text) => text.slice(0, 40),
      search: vi.fn(async () => ({
        parsedTerms: ['loved'],
        results: [{ score: 9, doc: { kind: 'verse', volumeId: 'bible', bookId: 'john', chapterNum: 3, verseNum: 16, ref: 'John 3:16', text: 'For God so loved the world…' } }],
      })),
    };
  }

  it('has the caret in its search as it opens, with no wait (an iPhone brings its keyboard up for no later focus)', () => {
    stubGlobals();
    const { container } = render(<LinkPicker {...baseProps} />);
    expect(document.activeElement).toBe(container.querySelector('.navpick-search-input'));
  });

  it('defaults to Titles & refs — the engine is NOT queried and no text group renders', async () => {
    vi.useFakeTimers();
    stubGlobals();
    stubEngine();
    const { container } = render(<LinkPicker {...baseProps} />);
    try {
      const scopes = [...container.querySelectorAll('.navpick-scope-btn')];
      expect(scopes.map(b => b.textContent)).toEqual(['Titles and references', 'Inside the text']);
      expect(scopes[0].getAttribute('aria-checked')).toBe('true');
      fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'god so loved' } });
      await act(async () => { vi.advanceTimersByTime(600); });
      await act(async () => { await Promise.resolve(); });
      expect(window.VotSearchMini.search).not.toHaveBeenCalled();
      expect(screen.queryByText('In the text')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('the no-titles-match empty state offers a one-tap jump to Full text', async () => {
    vi.useFakeTimers();
    stubGlobals(); // searchNavIndex → [] : no title matches
    stubEngine();
    const { container } = render(<LinkPicker {...baseProps} />);
    try {
      fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'god so loved' } });
      expect(/** @type {Element} */ (screen.getByText('No titles match').closest('[role="status"]'))).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Search inside the text' }));
      expect([...container.querySelectorAll('.navpick-scope-btn')][1].getAttribute('aria-checked')).toBe('true');
      await act(async () => { vi.advanceTimersByTime(300); });
      await act(async () => { await Promise.resolve(); });
      expect(screen.getByText('In the text')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Full text scope renders engine hits with snippets and creates directly from a verse hit', async () => {
    vi.useFakeTimers();
    stubGlobals();
    stubEngine();
    const { container } = render(<LinkPicker {...baseProps} />);
    try {
      fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
      fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'god so loved' } });
      await act(async () => { vi.advanceTimersByTime(300); });
      await act(async () => { await Promise.resolve(); });
      expect(screen.getByText('In the text')).toBeTruthy();
      expect(/** @type {Element} */ (container.querySelector('.sr-only[role="status"]')).textContent, 'the first row is said').toBe('In the text: John 3:16');
      const hitRow = [...container.querySelectorAll('.navpick-row')]
        .find(r => r.querySelector('.ui-row-title')?.textContent === 'John 3:16');
      expect(hitRow).toBeTruthy();
      expect(hitRow.querySelector('.ui-row-meta').textContent).toContain('For God so loved');
      fireEvent.click(hitRow);
      // Verse-precise hit → direct create, no refinement step.
      expect(window.persistLink).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

/* W51 / A06.7: Enter in Full text linked the top hit of the PREVIOUS query (the
   text search is debounced and async). Enter now links nothing at all: it puts
   the keyboard away so the results show, and a link takes a tap on its row. */
describe('LinkPicker search: Enter shows the results and makes no link (A06.7)', () => {
  it('Enter never links, before or after the hits for the words in the box arrive; a tap does', async () => {
    vi.useFakeTimers();
    stubGlobals();
    window.navItemToEndpoint = (item) => ({ type: 'bible', key: 'k', label: item.label, verse: item.verse || null });
    window.contentDocToNavItem = (doc) => ({ kind: 'bible-chapter', bookId: doc.bookId, chapter: doc.chapterNum, verse: doc.verseNum, label: doc.ref, title: doc.ref });
    const DOCS = {
      'god so loved': { bookId: 'john', chapterNum: 3, verseNum: 16, ref: 'John 3:16', text: 'For God so loved the world' },
      'narrow is the way': { bookId: 'matthew', chapterNum: 7, verseNum: 14, ref: 'Matthew 7:14', text: 'narrow is the way' },
    };
    window.VotSearchMini = {
      getState: () => ({ ready: true }),
      snippet: (text) => text,
      search: vi.fn(async (q) => ({ parsedTerms: q.split(' '), results: [{ score: 1, doc: { kind: 'verse', ...DOCS[q] } }] })),
    };
    const { container } = render(<LinkPicker {...baseProps} />);
    try {
      fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
      const box = container.querySelector('.navpick-search-input');
      fireEvent.change(box, { target: { value: 'god so loved' } });
      await act(async () => { vi.advanceTimersByTime(300); });
      await act(async () => { await Promise.resolve(); });
      fireEvent.change(box, { target: { value: 'narrow is the way' } });
      fireEvent.keyDown(box, { key: 'Enter' });            // before the new search has run
      expect(window.persistLink).not.toHaveBeenCalled();
      await act(async () => { vi.advanceTimersByTime(300); });
      await act(async () => { await Promise.resolve(); });
      /** @type {HTMLInputElement} */ (box).focus();
      fireEvent.keyDown(box, { key: 'Enter' });
      expect(window.persistLink).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(box);
      fireEvent.click(screen.getByText('Matthew 7:14').closest('button'));
      expect(window.persistLink).toHaveBeenCalledTimes(1);
      expect(window.persistLink.mock.calls[0][1].label).toBe('Matthew 7:14');
    } finally {
      vi.useRealTimers();
    }
  });
});

/* ── Corpus scope (All / Scriptures / Volumes) ──────────────────────────────
   The picker's Full-text scope searched every corpus at once with no way to
   narrow, so a remembered scripture phrase competed with 350+ letters for the
   20 rendered rows. SearchScreen has owned this control for a year
   (.srch-corpus-row → engine `corpus` option); these pin the same three-way
   choice, same vocabulary, inside the picker. */

const VERSE_DOC = {
  kind: 'verse', corpus: 'scriptures', volumeId: 'bible', bookId: 'john',
  chapterNum: 3, verseNum: 16, ref: 'John 3:16', text: 'For God so loved the world…',
};
const LETTER_DOC = {
  kind: 'letter', corpus: 'volumes', letterId: 'the-wide-path', heading: 'Volume One',
  ref: 'Volume One · Letter 1', title: 'The Wide Path', text: 'God so loved that He warns…',
};

/** Engine stub that HONOURS options.corpus, so the scope has to be plumbed. */
function stubCorpusEngine() {
  window.navItemToEndpoint = (item) => ({
    type: item.kind === 'letter' ? 'letter' : 'bible',
    key: 'k', label: item.label, verse: item.verse || null,
  });
  window.contentDocToNavItem = (doc) => (doc.kind === 'verse'
    ? {
      kind: 'bible-chapter', bookId: doc.bookId, chapter: doc.chapterNum, verse: doc.verseNum,
      label: doc.ref, category: 'New Testament', title: doc.ref,
    }
    : {
      kind: 'letter', letterId: doc.letterId, label: doc.title,
      category: doc.heading, collection: doc.heading,
    });
  window.VotSearchMini = {
    init: vi.fn(async () => true),
    getState: () => ({ ready: true }),
    snippet: (text) => text.slice(0, 40),
    search: vi.fn(async (_q, opts) => {
      const corpus = (opts && opts.corpus) || 'all';
      const docs = [VERSE_DOC, LETTER_DOC].filter((d) => corpus === 'all' || d.corpus === corpus);
      return { parsedTerms: ['loved'], results: docs.map((doc, i) => ({ score: 9 - i, doc })) };
    }),
  };
}

async function settle() {
  await act(async () => { vi.advanceTimersByTime(400); });
  await act(async () => { await Promise.resolve(); });
}

describe('LinkPicker corpus scope (All / Scriptures / Volumes)', () => {
  it('renders the corpus chips only in the Full text scope, defaulting to All', () => {
    stubGlobals();
    stubCorpusEngine();
    const { container } = render(<LinkPicker {...baseProps} />);
    // Titles & refs is the picker's default scope — no corpus chips there.
    expect(container.querySelector('.navpick-corpus')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
    const chips = [...container.querySelectorAll('.navpick-corpus-btn')];
    expect(chips.map((c) => c.textContent)).toEqual(['All', 'Bible', 'Volumes']);
    expect(chips[0].getAttribute('aria-checked')).toBe('true');
    expect(chips[0].getAttribute('aria-checked')).toBe('true');
  });

  it('passes the active corpus to the engine and re-queries when it changes', async () => {
    vi.useFakeTimers();
    stubGlobals();
    stubCorpusEngine();
    const { container } = render(<LinkPicker {...baseProps} />);
    try {
      fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
      fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'god so loved' } });
      await settle();
      expect(window.VotSearchMini.search).toHaveBeenLastCalledWith('god so loved', expect.objectContaining({ corpus: 'all' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Bible' }));
      await settle();
      expect(window.VotSearchMini.search).toHaveBeenLastCalledWith('god so loved', expect.objectContaining({ corpus: 'scriptures' }));
    } finally {
      vi.useRealTimers();
    }
  });

  it('Scriptures keeps the verse hit and drops the letter hit; Volumes is the mirror', async () => {
    vi.useFakeTimers();
    stubGlobals();
    stubCorpusEngine();
    const { container } = render(<LinkPicker {...baseProps} />);
    const labels = () => [...container.querySelectorAll('.ui-row-title')].map((e) => e.textContent);
    try {
      fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
      fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'god so loved' } });
      await settle();
      expect(labels()).toEqual(['John 3:16', 'The Wide Path']);
      fireEvent.click(screen.getByRole('radio', { name: 'Bible' }));
      await settle();
      expect(labels()).toEqual(['John 3:16']);
      fireEvent.click(screen.getByRole('radio', { name: 'Volumes' }));
      await settle();
      expect(labels()).toEqual(['The Wide Path']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('an empty scoped result names the scope and offers a one-tap widen to All', async () => {
    vi.useFakeTimers();
    stubGlobals();
    stubCorpusEngine();
    // Nothing in the Bible matches; the letter still does.
    window.VotSearchMini.search = vi.fn(async (_q, opts) => ({
      parsedTerms: ['loved'],
      results: ((opts && opts.corpus) === 'scriptures') ? [] : [{ score: 9, doc: LETTER_DOC }],
    }));
    const { container } = render(<LinkPicker {...baseProps} />);
    try {
      fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
      fireEvent.click(screen.getByRole('radio', { name: 'Bible' }));
      fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'god so loved' } });
      await settle();
      expect(screen.getByText('Nothing in the Bible matches')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Search everywhere' }));
      await settle();
      expect([...container.querySelectorAll('.navpick-corpus-btn')][0].getAttribute('aria-checked')).toBe('true');
      expect([...container.querySelectorAll('.ui-row-title')].map((e) => e.textContent)).toEqual(['The Wide Path']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('LinkPicker search warm-up', () => {
  it('waits for the lazy corpora before building the search index', async () => {
    vi.useFakeTimers();
    stubGlobals();
    /** @type {() => void} */ let releaseBible = () => {};
    window.__loadBibleCorpus = vi.fn(() => new Promise((r) => { releaseBible = () => r(undefined); }));
    window.VotSearchMini = {
      init: vi.fn(async () => true),
      getState: () => ({ ready: false }),
      snippet: (t) => t,
      search: vi.fn(async () => ({ results: [] })),
    };
    try {
      render(<LinkPicker {...baseProps} />);
      // The engine indexes whatever corpora are LOADED when init() runs, so a
      // build kicked before the 5 MB Bible lands caches a scripture-less index
      // — and the Scriptures scope would be honestly, permanently empty.
      await act(async () => { vi.advanceTimersByTime(2000); });
      expect(window.VotSearchMini.init).not.toHaveBeenCalled();
      await act(async () => {
        releaseBible();
        for (let i = 0; i < 6; i++) await Promise.resolve();
      });
      expect(window.VotSearchMini.init).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

/* U03.2 (UX wave 3): a reference row read "John 3:29 · New Testament", no verse words to tell it was the verse meant. */
describe('LinkPicker verse rows show the verse', () => {
  it('a row naming a verse shows its words, clipped; a chapter row keeps its category', () => {
    stubGlobals();
    const long = 'He who has the bride is the bridegroom; but the friend of the bridegroom, who stands and hears him, rejoices greatly';
    window.searchNavIndex = () => [
      { item: { kind: 'bible-chapter', bookId: 'john', chapter: 3, verse: 29, label: 'John 3:29', category: 'New Testament' } },
      { item: { kind: 'bible-chapter', bookId: 'john', chapter: 4, label: 'John 4', category: 'New Testament' } },
    ];
    /** @type {any} */ (globalThis)._allBooks = () => ({ john: { chapters: [{ num: 3, sections: [{ verses: [{ n: 29, text: long }] }] }] } });
    try {
      render(<LinkPicker {...baseProps} />);
      fireEvent.change(document.querySelector('input'), { target: { value: 'john 3' } });
      const rows = [...document.querySelectorAll('.navpick-row')];
      const v = rows.find((r) => r.textContent.includes('John 3:29'));
      const words = v.querySelector('.ui-row-meta').textContent;
      expect(words.startsWith('He who has the bride')).toBe(true);
      expect(words.endsWith('…')).toBe(true);
      expect(words.length).toBeLessThanOrEqual(71);
      const c = rows.find((r) => r.textContent.includes('John 4'));
      expect(c.querySelector('.ui-row-meta').textContent).toBe('New Testament');
    } finally { delete /** @type {any} */ (globalThis)._allBooks; }
  });
});

/* Address stage (Corbin's ruling 2026-12-15): a stored key is never written from a position
   fallback. A whole-entry target is keyed at its first block's id (nav-index navItemToEndpoint),
   which needs the entry; a Recent item can name one whose corpus has not landed yet. */
describe('LinkPicker for a journal entry opens on what was just read', () => {
  const reads = { HistoryStore: { list: () => [{ type: 'chapter', bookId: 'john', chapterNum: 3 }] },
    StateStore: { get: () => ({ settings: {} }) }, COLLECTIONS: [], bookCategory: () => 'New Testament',
    _allBooks: () => ({ john: { id: 'john', title: 'John', chapters: [{ num: 3 }] } }), _matthew: () => null };
  afterEach(() => { [...Object.keys(reads), '__NAV_INDEX', '__NAV_INDEX_SIG'].forEach((k) => delete window[k]); });

  it('the chapter read is a row to tap, and there is one Recent, not two; a link has its own', () => {
    stubGlobals();
    delete window.__NAV_INDEX;
    Object.assign(window, reads);
    const onPickTarget = vi.fn();
    render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={onPickTarget} />);
    expect(screen.getAllByText('Recent')).toHaveLength(1);
    fireEvent.click(screen.getByText('John 3').closest('button'));
    expect(onPickTarget).toHaveBeenCalledTimes(1);
    cleanup();
    render(<LinkPicker {...baseProps} />);
    expect(screen.queryByText('John 3'), 'a link opens on the places linked before').toBeNull();
    expect(screen.getByRole('tab', { name: 'Recent' })).toBeTruthy();
  });

  it('two hits of one name say where each stands', async () => {
    stubGlobals();
    window.contentDocToNavItem = (d) => ({ kind: d.v === 'Holy Days' ? 'holy-days-entry' : 'letter', letterId: 'keep-the-passover', label: 'Keep The Passover', category: d.v });
    window.VotSearchMini = { getState: () => ({ ready: true }), init: vi.fn(async () => {}), snippet: (t) => t,
      search: vi.fn(async () => ({ parsedTerms: ['keep'], results: ['Volume Three', 'Holy Days'].map((v) => ({ score: 1, doc: { v, text: 'keep the Passover' } })) })) };
    const { container } = render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Inside the text' }));
    fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'keep' } });
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect([...container.querySelectorAll('.navpick-row')].map((r) => r.textContent)).toEqual(
      ['Keep The PassoverVolume Three“keep the Passover”', 'Keep The PassoverHoly Days“keep the Passover”']);
  });

  it('history turned off: nothing that was read is shown', () => {
    stubGlobals();
    Object.assign(window, reads, { StateStore: { get: () => ({ settings: { historyEnabled: false } }) } });
    render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={vi.fn()} />);
    expect(screen.queryByText('John 3')).toBeNull();
  });
});

describe('LinkPicker keys a whole entry only once its corpus is in', () => {
  it('a letter not on the page yet is handed back after its corpus lands, at its top block id', async () => {
    stubGlobals();
    let landed = false;
    let land = () => {};
    window.__loadVotCorpus = () => new Promise((resolve) => { land = () => { landed = true; resolve(undefined); }; });
    window.navItemToEndpoint = (item) => (landed ? { type: 'letter', key: 'letter:l1:7', letterId: 'l1', label: item.label } : null);
    const letter = { kind: 'letter', letterId: 'l1', label: 'First Letter', title: 'First Letter', collection: 'Volume One' };
    window.searchNavIndex = () => [{ item: letter }];
    const onPickTarget = vi.fn();
    const { container } = render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={onPickTarget} />);
    fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'first' } });
    fireEvent.click(screen.getByText('First Letter').closest('button'));
    expect(onPickTarget).not.toHaveBeenCalled();           // nothing guessed while the letter is not at hand
    await act(async () => { land(); await new Promise((r) => setTimeout(r, 0)); });
    expect(onPickTarget).toHaveBeenCalledTimes(1);
    expect(onPickTarget).toHaveBeenCalledWith(expect.objectContaining({ key: 'letter:l1:7' }), letter);
  });

  it('a pick whose entry is still missing after the corpora land makes nothing, once', async () => {
    stubGlobals();
    const resolveEp = vi.fn(() => null);
    window.navItemToEndpoint = resolveEp;
    const gone = { kind: 'wtlb-entry', entryId: 'gone', label: 'Gone Entry', title: 'Gone Entry', collection: 'WTLB' };
    window.searchNavIndex = () => [{ item: gone }];
    const onPickTarget = vi.fn();
    const { container } = render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={onPickTarget} />);
    fireEvent.change(container.querySelector('.navpick-search-input'), { target: { value: 'gone' } });
    fireEvent.click(screen.getByText('Gone Entry').closest('button'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(resolveEp).toHaveBeenCalledTimes(2);            // the tap, and once after the corpora
    expect(onPickTarget).not.toHaveBeenCalled();
    expect(window.persistLink).not.toHaveBeenCalled();
  });
});
