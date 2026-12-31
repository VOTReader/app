/* LinkPicker — SHEETS-UX 2026-07-12 redesign lock-down.
   ─────────────────────────────────────────────────────────────────
   Pins: (1) the source-context strip ("Linking from …") in link mode and
   its absence in card/excerpt journal mode; (2) the removal of the old
   red-×-beside-green-✓ header pair; (3) the success strip + separated Undo
   (removes the link, keeps the picker open); (4) close now KEEPS a created
   link instead of silently removing it (the app-consistent dismiss); and since 2026-12-27 (5) the one search, which is
   the Search page's: its engine, options, order, cards and suggestions (search-run.js, search-answer.jsx), on the page's
   own stand-in engine (search-screen.fixture.jsx). Reads bare globals, so we stub them. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { LinkPicker } from './LinkPicker.jsx';
import { SearchScreen } from '../screens/SearchScreen.jsx';
import { SrchCard } from '../components/SrchCard.jsx';
import { SrchSnippet } from '../components/SrchSnippet.jsx';
import { answers, cards, engine, finds, letters, lines, props, sections, setUp, settle, tabs, tearDown, texts, verses } from '../screens/search-screen.fixture.jsx';

function stubGlobals() {
  window.StateStore = { get: () => ({ settings: {} }) };
  window.RecentNavStore = { list: () => [], add: vi.fn() };
  window.navItemToEndpoint = (item) => ({ type: 'bible', key: 'k', label: item.label });
  window.LinkStore = { remove: vi.fn(), all: () => [] };
  window.buildSourceEndpoint = () => ({ key: 's', label: 'src' });
  window.persistLink = vi.fn(() => ({ id: 'lnk1', target: { label: 'Genesis 1:1' }, created: Date.now() }));
  window.buildNavTree = () => ({ bibleBooks: [], matthewChapters: [], collections: [], studies: [] });
  window.contentDocToNavItem = () => null;
}

afterEach(() => {
  cleanup();
  ['RecentNavStore', 'navItemToEndpoint', 'LinkStore', 'buildSourceEndpoint',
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

  it('names a psalm as the rest of the app does, before the link and after it', () => {
    stubGlobals();
    const at = { ...baseProps, sourceKey: 'bible:psalms:23:1', sourceLabel: 'Psalms 23:1' };
    const { rerender } = render(<LinkPicker {...at} />);
    expect(screen.getByText('From Psalm 23:1')).toBeTruthy();
    rerender(<LinkPicker {...at} lastCreatedLink={{ id: 'lnk1', target: { label: 'John 10:11' } }} />);
    expect(document.querySelector('.navpick-success-text').textContent).toBe('From these words in Psalm 23:1.');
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
    render(<LinkPicker {...baseProps} onClose={onClose} onLinkCreated={onLinkCreated} lastCreatedLink={{ id: 'lnk1', target: { label: 'Genesis 1:1' }, created: Date.now() + 1000 }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo this link' }));
    expect(window.LinkStore.remove).toHaveBeenCalledWith('lnk1');
    expect(onLinkCreated).toHaveBeenCalledWith(null);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Undo leaves a link that was there before the sheet opened: the same pair chosen again made none', () => {
    stubGlobals();
    const onLinkCreated = vi.fn();
    render(<LinkPicker {...baseProps} onLinkCreated={onLinkCreated} lastCreatedLink={{ id: 'old', target: { label: 'Genesis 1:1' }, created: Date.now() - 86400000 }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo this link' }));
    expect(window.LinkStore.remove).not.toHaveBeenCalled();
    expect(onLinkCreated).toHaveBeenCalledWith(null);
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

  it('the phone\u2019s Back goes up one step at a time, and closes the sheet from the first list only', () => {
    stubGlobals();
    const ch = (n) => ({ kind: 'bible-chapter', bookId: 'genesis', chapter: n, label: 'Genesis ' + n, category: 'Old Testament', title: 'Genesis' });
    window.buildNavTree = () => ({ bibleBooks: [{ bookId: 'genesis', title: 'Genesis', category: 'Old Testament', chapters: [ch(1), ch(2)] }], matthewChapters: [], collections: [], studies: [] });
    const onClose = vi.fn(), props = { ...baseProps, onClose }, back = () => act(() => { modalRegistry.peek().dismiss('back'); });
    const { container, rerender } = render(<LinkPicker {...props} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Browse' }));
    fireEvent.click(screen.getByText('The Bible'));
    fireEvent.click(screen.getByText('Genesis'));
    rerender(<LinkPicker {...props} covered />);   // a chapter's verses are chosen over it
    expect(modalRegistry.isAnyOpen()).toBe(false);
    rerender(<LinkPicker {...props} />);
    back();
    expect(container.querySelector('.navpick-ch-grid')).toBeNull();
    expect(screen.getByText('Genesis')).toBeTruthy();
    back();
    expect(screen.getByText('The Bible')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    back();
    expect(onClose).toHaveBeenCalledTimes(1);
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

it('has the caret in its search as it opens, with no wait (an iPhone brings its keyboard up for no later focus)', () => {
  stubGlobals();
  const { container } = render(<LinkPicker {...baseProps} />);
  expect(document.activeElement).toBe(container.querySelector('.navpick-search-input'));
});

/* ── The search is the Search page's (2026-12-27) ── */

/** @type {any} */ const g = globalThis;
const box = () => /** @type {HTMLInputElement} */ (document.querySelector('.navpick-search-input'));
const type = async (/** @type {string} */ q, /** @type {number} */ ms = undefined) => { fireEvent.change(box(), { target: { value: q } }); await settle(ms); };
const tap = (/** @type {string} */ sel, /** @type {string} */ text = '') => {
  const el = [...document.querySelectorAll(sel)].find((x) => String(x.textContent).replace(/\u00a0/g, ' ').includes(text));
  if (!el) throw new Error('nothing to tap: ' + sel + ' ' + text);
  fireEvent.click(el);
};
/** A nav item and an endpoint of what is tapped, by its own name. */
function searchGlobals() {
  setUp();
  stubGlobals();
  window.contentDocToNavItem = (d) => (d.kind === 'letter' ? { kind: 'letter', letterId: d.letterId, label: d.title } : { kind: 'bible-chapter', verse: d.verseNum, verseEnd: d.verseEnd, label: d.ref });
  window.navItemToEndpoint = (it) => ({ type: it.kind === 'letter' ? 'letter' : 'bible', key: 'k:' + it.label, label: it.label, verse: it.verse || null });
}

describe('LinkPicker: one search, the Search page’s', () => {
  beforeEach(searchGlobals);
  afterEach(tearDown);

  it('has one box and the page’s three sides under it, and no choice of titles or text', () => {
    render(<LinkPicker {...baseProps} />);
    expect(tabs()).toEqual(['All', 'Bible', 'Volumes']);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(box().placeholder).toBe('Search everything');
    tap('.srch-corpus-btn', 'Bible');
    expect(box().placeholder).toBe('Search the Bible');
  });

  it('asks the engine what the page asks it, and shows the page’s cards in the page’s order, under every side', async () => {
    const found = { parsedTerms: ['loved'], results: [...letters('v1', 14), ...verses(14), ...letters('answers', 3, 20)] };
    g.StateStore = { get: () => ({ settings: { translation: 'kjv', searchStopwords: true, searchSynonyms: false } }) };
    finds(found);
    /** @type {any} */ const page = {};
    for (const side of ['all', 'scriptures', 'volumes']) {
      const p = props({ settings: { ...g.StateStore.get().settings, searchCorpus: side } });
      const r = render(<SearchScreen {...p} />);
      r.rerender(<SearchScreen {...p} query="god so loved" />);
      await settle();
      page[side] = [cards().slice(0, 10), sections()];
      page.asked = engine().search.mock.calls.at(-1);
      cleanup();
    }
    finds(found);
    render(<LinkPicker {...baseProps} />);
    await type('god so loved');
    const asked = engine().search.mock.calls.at(-1);
    expect(asked[0]).toBe('god so loved');
    expect({ ...asked[1], signal: 0 }).toEqual({ ...page.asked[1], signal: 0 });
    expect(asked[1]).toMatchObject({ translation: 'kjv', allWords: true, asTyped: false });
    for (const [side, label] of [['all', 'All'], ['scriptures', 'Bible'], ['volumes', 'Volumes']]) {
      tap('.srch-corpus-btn', label);
      await settle();
      expect(page[side][0].length, side).toBeGreaterThan(3);
      expect([cards().slice(0, 10), sections()], side).toEqual(page[side]);
    }
  });

  it('a side is the sheet’s own: the page’s is not touched', async () => {
    const set = vi.fn();
    g.StateStore = { get: () => ({ settings: { searchCorpus: 'volumes' } }), set };
    render(<LinkPicker {...baseProps} />);
    expect(/** @type {any} */ (document.querySelector('.srch-corpus-btn.active')).textContent).toBe('All');
    tap('.srch-corpus-btn', 'Bible');
    expect(set).not.toHaveBeenCalled();
  });

  it('a verse tapped is linked at once; a letter opens on the words found, with the words typed', async () => {
    const text = 'In those days men were scattered. They are carried away by every wind of doctrine, says The Lord.';
    finds({ parsedTerms: ['carried', 'wind'], results: [...verses(1), { score: 9, terms: ['carried', 'wind'], doc: { ...letters('v1', 1)[0].doc, text } }] });
    engine().matchExcerpt = vi.fn(() => 'carried away by every wind of doctrine, says The');
    const onRequestRefine = vi.fn();
    render(<LinkPicker {...baseProps} onRequestRefine={onRequestRefine} />);
    await type('carried away by every wind');
    tap('.stub-card', 'john 1:1');
    expect(window.persistLink).toHaveBeenCalledTimes(1);
    expect(window.persistLink.mock.calls[0][1].label).toBe('john 1:1');
    tap('.stub-card', 'v1-0');
    expect(window.persistLink).toHaveBeenCalledTimes(1);
    const req = onRequestRefine.mock.calls[0][0];
    expect(req).toMatchObject({ kind: 'excerpt', place: { text: 'carried away by every wind of doctrine, says The', query: 'carried away by every wind' } });
    expect(req.place.terms).toEqual(expect.arrayContaining(['carried', 'wind']));
  });

  it('another passage of the same letter, tapped on its card, is the one that opens; a title alone opens at the top', async () => {
    const text = 'The wide path is broad. ' + 'x'.repeat(80) + ' Turn from the wide path, says The Lord, and walk with Me.';
    const doc = { ...letters('v1', 1)[0].doc, text };
    g.SrchCard = ({ entry, onSelect }) => <>{[0, 105].map((at) => <button key={at} className="stub-place" onClick={() => onSelect({ ...entry, placeStart: at })}>{at}</button>)}</>;
    finds({ parsedTerms: ['wide', 'path'], results: [{ score: 9, terms: ['wide', 'path'], doc }] });
    const onRequestRefine = vi.fn();
    render(<LinkPicker {...baseProps} onRequestRefine={onRequestRefine} />);
    await type('the wide path');
    tap('.stub-place', '105');
    expect(onRequestRefine.mock.calls[0][0].place.text).toBe(text.slice(105, 153));
    tap('.stub-place', '0');
    expect(onRequestRefine.mock.calls[1][0].place).toBeNull();
  });

  it('what is typed by its name leads, one button with the thing on it, and a tap links it, a range as the range', async () => {
    g.SrchCard = SrchCard; g.SrchSnippet = SrchSnippet;
    window.VotSearchData = { BOOK_DISPLAY: { john: 'John' }, SYNONYM_MAP: {} };
    g._allBooks = () => ({ john: { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [16, 17, 18].map((n) => ({ n, text: 'verse ' + n })) }] }] } });
    g.bookCategory = () => 'New Testament';
    try {
      Object.assign(engine(), { snippet: (t) => t, highlightSpans: () => [] });
      finds({ parsed: { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3, verseStart: 16, verseEnd: 18 }, results: verses(3) });
      const { container } = render(<LinkPicker {...baseProps} />);
      await type('jn 3 16-18');
      const first = /** @type {any} */ (container.querySelector('.navpick-body .srch-card'));
      expect(first.tagName).toBe('BUTTON');
      expect(first.className).toContain('card-direct');
      expect(first.textContent).toContain('John 3:16-18');
      expect(container.querySelector('.srch-direct-open'), 'no Open, no Listen').toBeNull();
      window.navItemToEndpoint = (it) => ({ ...it, type: 'bible', key: 'k' });
      fireEvent.click(first);
      expect(window.persistLink.mock.calls[0][1]).toMatchObject({ bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 });
    } finally { delete g._allBooks; delete g.bookCategory; }
  });

  it('typed before the index is ready, the words wait, said so, and are then answered', async () => {
    let ready = false, built = () => {};
    const whenBuilt = new Promise((r) => { built = () => { ready = true; r(true); }; });
    engine().getState = () => ({ ready });
    engine().init = vi.fn(() => whenBuilt);
    answers(async () => { await whenBuilt; return { parsedTerms: ['loved'], results: verses(2) }; });   // as engine.js search waits
    render(<LinkPicker {...baseProps} />);
    await type('god so loved', 3000);
    expect(cards()).toEqual([]);
    expect(texts('.srch-progress')[0]).toContain('Getting search ready');
    await act(async () => { built(); });
    await settle();
    expect(texts('.srch-progress')).toEqual([]);
    expect(cards()).toEqual(['john 1:1', 'john 1:2']);
  });

  it('a search typed past is dropped: its signal says so, and what it finds late is not shown', async () => {
    /** @type {Record<string, (r: any) => void>} */ const late = {};
    answers((q) => new Promise((r) => { late[q] = r; }));
    render(<LinkPicker {...baseProps} />);
    await type('god so loved');
    await type('the narrow way');
    expect(engine().search.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => { late['the narrow way']({ results: verses(1, 'matthew', 7) }); });
    await act(async () => { late['god so loved']({ results: verses(1) }); });
    await settle();
    expect(cards()).toEqual(['matthew 7:1']);
  });

  it('a slip put right, and words no side has, are said in the page’s words', async () => {
    finds({ parsedTerms: ['every', 'wind'], corrections: [{ from: 'evry', to: 'every' }], results: letters('v1', 2) });
    render(<LinkPicker {...baseProps} />);
    await type('evry wind');
    expect(lines()).toEqual(['Showing every wind for “evry wind”.']);
  });

  it('offers what the page offers while one types, the app’s own pages left out, and what is offered is linked', async () => {
    engine().suggest = vi.fn(() => [{ kind: 'verse', label: 'For God so loved the world', hint: 'John 3:16', doc: verses(1, 'john', 3)[0].doc }]);
    render(<LinkPicker {...baseProps} />);
    fireEvent.change(box(), { target: { value: 'for god so' } });
    await settle(100);
    expect(engine().suggest.mock.calls.at(-1)[1].places).toEqual([]);
    expect(box().getAttribute('role')).toBe('combobox');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(window.persistLink.mock.calls[0][1].label).toBe('john 3:1');
  });

  it('Enter links nothing: it puts the keyboard away, before or after the results are in; a tap does (A06.7)', async () => {
    finds({ parsedTerms: ['narrow'], results: verses(1, 'matthew', 7) });
    render(<LinkPicker {...baseProps} />);
    fireEvent.change(box(), { target: { value: 'narrow is the way' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    await settle();
    box().focus();
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(window.persistLink).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(box());
    tap('.stub-card', 'matthew 7:1');
    expect(window.persistLink).toHaveBeenCalledTimes(1);
  });

  it('while the words of a letter are chosen the sheet stands under them, its list as it was', async () => {
    finds({ parsedTerms: ['wide'], results: letters('v1', 3) });
    const { container, rerender } = render(<LinkPicker {...baseProps} />);
    await type('wide path');
    tap('.stub-card', 'v1-1');
    rerender(<LinkPicker {...baseProps} covered />);
    expect(/** @type {any} */ (container.firstChild).style.visibility).toBe('hidden');
    rerender(<LinkPicker {...baseProps} />);
    expect(box().value).toBe('wide path');
    expect(cards()).toEqual(['v1-0', 'v1-1', 'v1-2']);
    expect(document.activeElement?.textContent).toBe('v1-1');
  });

  it('under a journal’s "card" a letter is handed back whole; under "excerpt" a verse goes on to its words', async () => {
    finds({ parsedTerms: ['wide'], results: [...letters('v1', 1), ...verses(1)] });
    const onPickTarget = vi.fn(), onRequestRefine = vi.fn();
    render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={onPickTarget} onRequestRefine={onRequestRefine} />);
    await type('wide path');
    tap('.stub-card', 'v1-0');
    expect(onPickTarget).toHaveBeenCalledWith(expect.objectContaining({ key: 'k:v1-0' }), expect.objectContaining({ label: 'v1-0' }));
    cleanup();
    render(<LinkPicker {...baseProps} sourceKey={null} mode="excerpt" onPickTarget={onPickTarget} onRequestRefine={onRequestRefine} />);
    await type('wide path');
    tap('.stub-card', 'john 1:1');
    expect(onRequestRefine).toHaveBeenCalledWith(expect.objectContaining({ kind: 'verse' }));
    expect(onPickTarget).toHaveBeenCalledTimes(1);
    expect(window.persistLink).not.toHaveBeenCalled();
  });

  it('another side, or another search, begins at its top; the same list ranked again keeps its place', async () => {
    finds({ parsedTerms: ['wide'], results: [...letters('v1', 9), ...verses(9)] });
    const { container, rerender } = render(<LinkPicker {...baseProps} />);
    await type('wide path');
    const body = /** @type {HTMLElement} */ (container.querySelector('.navpick-body'));
    for (const act of [() => tap('.srch-corpus-btn', 'Bible'), () => type('narrow path')]) {
      body.scrollTop = 600;
      rerender(<LinkPicker {...baseProps} />);
      expect(body.scrollTop).toBe(600);
      await act();
      expect(body.scrollTop).toBe(0);
    }
  });

  it('the keyboard is never lost: "All 9" goes to that side, a suggestion undone to the box', async () => {
    finds({ parsedTerms: ['wide'], results: [...letters('v1', 9), ...verses(9)] });
    const { rerender } = render(<LinkPicker {...baseProps} />);
    await type('wide path');
    const all = /** @type {HTMLElement} */ ([...document.querySelectorAll('.navpick-body button')].find((b) => /^All 9 in/.test(b.getAttribute('aria-label') || '')));
    all.focus();
    fireEvent.click(all);
    expect(document.activeElement).toBe(document.querySelector('.srch-corpus-btn.active'));
    expect(document.activeElement?.textContent).not.toBe('All');
    engine().suggest = vi.fn(() => [{ kind: 'verse', label: 'For God so loved', hint: 'John 3:16', doc: verses(1, 'john', 3)[0].doc }]);
    fireEvent.change(box(), { target: { value: 'for god so' } });
    await settle(100);
    fireEvent.click(/** @type {any} */ (document.querySelector('[role="option"]')));
    const made = { id: 'lnk1', target: { label: 'John 3:16' }, created: Date.now() };
    rerender(<LinkPicker {...baseProps} lastCreatedLink={made} />);
    expect(document.activeElement?.id).toBe('link-picker-done');
    fireEvent.click(screen.getByRole('button', { name: 'Undo this link' }));
    rerender(<LinkPicker {...baseProps} />);
    expect(document.activeElement).toBe(box());
  });

  it('a text that cites the verse typed opens at the sentence that cites it, a study’s chapter too', async () => {
    const said = 'For as it is written, God so loved the world.';
    g._allBooks = () => ({ john: { id: 'john', title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 16, text: 'v' }] }] }] } });
    g.bookCategory = () => 'New Testament';
    g._matthew = () => null;
    g.COLLECTIONS = [];
    g.SrchCard = ({ onOpenCite }) => <button className="stub-cite" onClick={() => onOpenCite({ type: 'study-letter', studyId: 's', studyChapterId: 's-ch2' }, '…' + said + '…')}>cites</button>;
    const onRequestRefine = vi.fn();
    g.BIBLE_STUDIES = [{ id: 's', title: 'S', chapters: [{ id: 's-ch2', title: 'Part 2', blocks: [] }] }];
    window.navItemToEndpoint = (it) => ({ type: 'study-letter', key: 'letter:' + (it.studyChapterId || it.letterId) + ':0', label: it.label });
    try {
      finds({ parsed: { kind: 'ref-bible', bookId: 'john', bookTitle: 'John', chapter: 3, verseStart: 16 }, results: [] });
      render(<LinkPicker {...baseProps} onRequestRefine={onRequestRefine} />);
      await type('john 3:16');
      tap('.stub-cite');
      expect(onRequestRefine.mock.calls[0][0]).toMatchObject({ kind: 'excerpt', target: { key: 'letter:s-ch2:0' }, place: { text: said, terms: [], query: '' } });
    } finally { delete g.BIBLE_STUDIES; delete g._allBooks; delete g._matthew; delete g.COLLECTIONS; delete g.bookCategory; }
  });
});

/* U03.2 (UX wave 3): a reference row read "John 3:29 · New Testament", no verse words to tell it was the verse meant. */
describe('LinkPicker verse rows show the verse', () => {
  it('a row naming a verse shows its words, clipped; a chapter row keeps its category', () => {
    stubGlobals();
    const long = 'He who has the bride is the bridegroom; but the friend of the bridegroom, who stands and hears him, rejoices greatly';
    window.RecentNavStore.list = () => [
      { kind: 'bible-chapter', bookId: 'john', chapter: 3, verse: 29, label: 'John 3:29', category: 'New Testament' },
      { kind: 'bible-chapter', bookId: 'john', chapter: 4, label: 'John 4', category: 'New Testament' },
    ];
    /** @type {any} */ (globalThis)._allBooks = () => ({ john: { chapters: [{ num: 3, sections: [{ verses: [{ n: 29, text: long }] }] }] } });
    try {
      render(<LinkPicker {...baseProps} />);
      const rows = [...document.querySelectorAll('.navpick-row')];
      const words = rows[0].querySelector('.ui-row-meta').textContent;
      expect(words.startsWith('He who has the bride')).toBe(true);
      expect(words.endsWith('…')).toBe(true);
      expect(words.length).toBeLessThanOrEqual(71);
      expect(rows[1].querySelector('.ui-row-meta').textContent).toBe('New Testament');
    } finally { delete /** @type {any} */ (globalThis)._allBooks; }
  });
});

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

  it('history turned off: nothing that was read is shown', () => {
    stubGlobals();
    Object.assign(window, reads, { StateStore: { get: () => ({ settings: { historyEnabled: false } }) } });
    render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={vi.fn()} />);
    expect(screen.queryByText('John 3')).toBeNull();
  });
});

/* Address stage (Corbin's ruling 2026-12-15): a stored key is never written from a position
   fallback. A whole-entry target is keyed at its first block's id (nav-index navItemToEndpoint),
   which needs the entry; a Recent item can name one whose corpus has not landed yet. */
describe('LinkPicker keys a whole entry only once its corpus is in', () => {
  it('a letter not on the page yet is handed back after its corpus lands, at its top block id', async () => {
    stubGlobals();
    let landed = false;
    let land = () => {};
    window.__loadVotCorpus = () => new Promise((resolve) => { land = () => { landed = true; resolve(undefined); }; });
    window.navItemToEndpoint = (item) => (landed ? { type: 'letter', key: 'letter:l1:7', letterId: 'l1', label: item.label } : null);
    const letter = { kind: 'letter', letterId: 'l1', label: 'First Letter', title: 'First Letter', collection: 'Volume One' };
    window.RecentNavStore.list = () => [letter];
    const onPickTarget = vi.fn();
    render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={onPickTarget} />);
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
    window.RecentNavStore.list = () => [gone];
    const onPickTarget = vi.fn();
    render(<LinkPicker {...baseProps} sourceKey={null} mode="card" onPickTarget={onPickTarget} />);
    fireEvent.click(screen.getByText('Gone Entry').closest('button'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(resolveEp).toHaveBeenCalledTimes(2);            // the tap, and once after the corpora
    expect(onPickTarget).not.toHaveBeenCalled();
    expect(window.persistLink).not.toHaveBeenCalled();
  });
});
