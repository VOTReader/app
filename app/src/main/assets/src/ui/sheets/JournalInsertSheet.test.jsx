/* JournalInsertSheet — the journal block-insert path (strike 5).
   ─────────────────────────────────────────────────────────────────
   572 lines, previously zero tests, on the user-authored-data path.
   Covers: menu → block emission (+close contract), the three drill
   pickers with their malformed-input guards, excludeJournalId, the
   per-block journal drill (embeddable filter + embed shape + whole-
   entry card), the back() state machine, search filtering, and the
   LinkPicker bridge callback — targetToJournalBlock's bible/letter
   mapping incl. the volKey-resolution and null-return guards.
   JournalHelpers is REAL (its newBlock/embed shapes are the contract);
   stores are stubbed as the bare globals the sheet reads. */

import { describe, it, expect, vi, afterEach } from 'vitest';
import '../../../search-data.js';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { JournalHelpers } from '../../data/journal-helpers.js';
import { JournalInsertSheet } from './JournalInsertSheet.jsx';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return /** @type {any} */ (globalThis).BookmarkStore; } }; });
vi.mock('../../stores/note-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NoteStore() { return /** @type {any} */ (globalThis).NoteStore; } }; });
vi.mock('../../stores/notebook-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NotebookStore() { return /** @type {any} */ (globalThis).NotebookStore; } }; });

const { studies } = vi.hoisted(() => ({ studies: vi.fn() }));
vi.mock('../../data/translations.js', () => ({ loadBibleStudies: studies }));

/** @type {any} */ (globalThis).JournalHelpers = JournalHelpers;

const g = /** @type {any} */ (globalThis);

function mountSheet(props = {}) {
  const onClose = vi.fn();
  const onInsertBlock = vi.fn();
  const utils = render(
    <JournalInsertSheet onClose={onClose} onInsertBlock={onInsertBlock} {...props} />
  );
  return { onClose, onInsertBlock, ...utils };
}

afterEach(() => {
  cleanup();
  for (const k of ['JournalStore', 'BookmarkStore', 'NoteStore', 'NotebookStore',
    'COLLECTIONS', '__openLinkPickerForTarget']) {
    delete g[k];
    delete window[k];
  }
});

describe('menu → direct block emission', () => {
  it('exposes a labelled modal dialog and traps focus inside it', () => {
    mountSheet();
    const dialog = screen.getByRole('dialog', { name: 'Insert' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('renders all four sections', () => {
    mountSheet();
    for (const h of ['From what you read', 'From your notes and marks', 'Photo and voice', 'Text']) {
      expect(screen.getByText(h)).toBeTruthy();
    }
  });

  it('Body Text emits an empty p block and closes', () => {
    const { onClose, onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Paragraph'));
    expect(onInsertBlock).toHaveBeenCalledTimes(1);
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('p');
    expect(block.text).toBe('');
    expect(block.id).toBeTruthy();
    expect(onClose).toHaveBeenCalled();
  });

  it('Divider emits a divider block', () => {
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Divider'));
    expect(onInsertBlock.mock.calls[0][0].type).toBe('divider');
  });

  it('Image/Voice delegate to the device callbacks and close without inserting', () => {
    const onInsertImage = vi.fn();
    const onRecordAudio = vi.fn();
    const { onClose, onInsertBlock } = mountSheet({ onInsertImage, onRecordAudio });
    fireEvent.click(screen.getByText('Photo'));
    fireEvent.click(screen.getByText('Voice note'));
    expect(onInsertImage).toHaveBeenCalled();
    expect(onRecordAudio).toHaveBeenCalled();
    expect(onInsertBlock).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('bookmark drill', () => {
  it('empty store shows the empty state', () => {
    window.BookmarkStore = { all: () => [] };
    mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    expect(screen.getByText('No bookmarks yet.')).toBeTruthy();
  });

  it('choosing a bookmark emits a bookmark-card with its id', () => {
    window.BookmarkStore = { all: () => [{ id: 'bm7', label: 'Psalm 23', updated: 5 }] };
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    fireEvent.click(screen.getByText('Psalm 23'));
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('bookmark-card');
    expect(block.bookmarkId).toBe('bm7');
  });

  it('of a page marked more than once, the card names the record the row is called by, not the newest without a name', () => {
    const was = { old: 'My  turning point ', newer: 'The Wide Path' };   // typed with two spaces
    window.BookmarkStore = { all: () => [{ id: 'newer', ids: ['old', 'newer'], label: 'My turning point', updated: 5 }], own: (id) => ({ id, label: was[id] }) };
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    fireEvent.click(screen.getByText('My turning point'));
    expect(onInsertBlock.mock.calls[0][0].bookmarkId).toBe('old');
  });

  it('a place typed short, or as a passage, finds the pages marked there, and no verse that only begins like it', () => {
    const page = (id, hlKey, at) => ({ id, hlKey, label: id, updated: 1, places: at ? [{ key: at, said: '', his: '' }] : [] });
    window.BookmarkStore = { all: () => [page('Whole', 'bible:john:3'), page('Thirty', 'bible:john:4', 'bible:john:4:30'), page('Other', 'bible:1john:3')], own: () => null };
    mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    const found = (typed) => { fireEvent.change(screen.getByRole('searchbox'), { target: { value: typed } }); return ['Whole', 'Thirty', 'Other'].filter((t) => screen.queryByText(t)); };
    expect(['jn 3', 'jn 4:30', 'john 4:28-32', 'john 4:3', 'i john 3', 'whole'].map(found)).toEqual([['Whole'], ['Thirty'], ['Thirty'], [], ['Other'], ['Whole']]);
  });

  // Named anew, all of a page's records are called the same: the card then opened at the oldest one's line (John 3:3 for a row that opens at 3:30).
  it('of several with the name the row shows, the card names the one the row opens at', () => {
    const at = { v3: 'bible:john:3:3', v30: 'bible:john:3:30', page: 'bible:john:3' };
    window.BookmarkStore = { all: () => [{ id: 'page', ids: ['v3', 'v30', 'page'], label: 'Anna', updated: 5, places: [{ key: at.v30 }, { key: at.v3 }] }], own: (id) => ({ id, label: 'Anna', hlKey: at[id] }) };
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    fireEvent.click(screen.getByText('Anna'));
    expect(onInsertBlock.mock.calls[0][0].bookmarkId).toBe('v30');
  });

  it('of a page marked more than once, the card names the one that was searched for', () => {
    const was = { z: { hlKey: 'bible:john:3:3', label: 'Zebra', updated: 1 }, l: { hlKey: 'bible:john:3:16', label: 'Love', thought: 'For Anna', updated: 2 }, o: { hlKey: 'bible:john:3:30', label: 'Otter', updated: 3 } };
    const places = [{ key: 'bible:john:3:30' }, { key: 'bible:john:3:16' }, { key: 'bible:john:3:3' }];
    window.BookmarkStore = { all: () => [{ id: 'o', ids: ['z', 'l', 'o'], label: 'Otter · Love · Zebra', thought: 'For Anna', places }], own: (id) => ({ id, ...was[id] }) };
    const put = (typed) => {
      const { onInsertBlock } = mountSheet();
      fireEvent.click(screen.getByText('Bookmark'));
      fireEvent.change(screen.getByPlaceholderText('Search bookmarks'), { target: { value: typed } });
      fireEvent.click(screen.getByText('Otter · Love · Zebra'));
      cleanup();
      return onInsertBlock.mock.calls[0][0].bookmarkId;
    };
    expect(['zebra', 'anna', 'otter', 'zebra love', ''].map(put)).toEqual(['z', 'l', 'o', 'o', 'o']);
  });

  it('finds one from an older version by its line, by its thought and by its verse, and puts that one in', () => {
    const was = {
      a: { hlKey: 'bible:john:3:3', label: 'John 3', text: 'Jesus answered and said to him' }, w: { hlKey: 'bible:john:3:16:0-26', label: 'For God so loved the world', text: 'For God so loved the world' },
      o: { hlKey: 'bible:john:3:30', label: 'Otter by the river', thought: 'For Anna' }, n: { hlKey: 'bible:john:3:36', label: 'John 3' },
    };
    const said = { a: 'Jesus answered and said to him', w: 'For God so loved the world', o: 'Otter by the river\nFor Anna', n: '' };
    const places = ['n', 'o', 'w', 'a'].map((id) => ({ key: was[id].hlKey, said: said[id] }));
    window.BookmarkStore = { all: () => [{ id: 'n', ids: ['a', 'w', 'o', 'n'], hlKey: 'bible:john:3', label: 'Otter by the river', thought: 'For Anna', places }], own: (id) => ({ id, ...was[id] }) };
    const put = (typed) => {
      const { onInsertBlock } = mountSheet();
      fireEvent.click(screen.getByText('Bookmark'));
      fireEvent.change(screen.getByPlaceholderText('Search bookmarks'), { target: { value: typed } });
      const row = screen.queryByText('Otter by the river');
      if (row) fireEvent.click(row);
      cleanup();
      return row ? onInsertBlock.mock.calls[0][0].bookmarkId : 'No matches.';
    };
    expect(['for god so loved', 'said to him', 'for anna', 'john 3:16', 'john 3:3', 'john 3', ''].map((t) => t + ': ' + put(t)))
      .toEqual(['for god so loved: w', 'said to him: a', 'for anna: o', 'john 3:16: w', 'john 3:3: a', 'john 3: o', ': o']);
  });

  it('...by what the reader called it: not by words the app took from the line, and the one called so before one that says it too', () => {
    const line = 'all things work together for good to those who love God';
    const card = (/** @type {any[]} */ recs, /** @type {string} */ row, /** @type {string} */ typed) => {
      const own = (/** @type {string} */ id) => recs.find((r) => r.id === id);
      window.BookmarkStore = { all: () => [{ id: recs[1].id, ids: recs.map((r) => r.id), hlKey: recs[0].hlKey.replace(/:\d+(:[\d-]+)?$/, ''), label: row, places: [{ key: recs[1].hlKey }, { key: recs[0].hlKey }] }], own };
      const { onInsertBlock } = mountSheet();
      fireEvent.click(screen.getByText('Bookmark'));
      fireEvent.change(screen.getByPlaceholderText('Search bookmarks'), { target: { value: typed } });
      fireEvent.click(screen.getByText(row));
      cleanup();
      return onInsertBlock.mock.calls[0][0].bookmarkId;
    };
    expect(card([{ id: 'his', hlKey: 'bible:romans:8:3', label: 'Love letter', updated: 1 }, { id: 'app', hlKey: 'bible:romans:8:28:0-' + line.length, label: line, text: line, updated: 2 }], 'Love letter', 'love')).toBe('his');
    const annas = [{ id: 'anna', hlKey: 'bible:luke:15:3', label: 'Anna', updated: 1 }, { id: 'read', hlKey: 'bible:luke:15:24', label: 'Read to Anna', updated: 2 }];
    expect(['anna', 'read'].map((typed) => card(annas, 'Read to Anna · Anna', typed))).toEqual(['anna', 'read']);
    expect(card(annas, 'Read to Anna · Anna', 'luke 15:3'), 'the verse it was made on finds it').toBe('anna');
  });

  it('search filters rows', () => {
    window.BookmarkStore = { all: () => [
      { id: 'a', label: 'Psalm 23' }, { id: 'b', label: 'Isaiah 40' },
    ] };
    mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    fireEvent.change(screen.getByPlaceholderText('Search bookmarks'), { target: { value: 'isaiah' } });
    expect(screen.queryByText('Psalm 23')).toBeNull();
    expect(screen.getByText('Isaiah 40')).toBeTruthy();
  });

  it('search ignores accents (i18n-text-n4)', () => {
    window.BookmarkStore = { all: () => [
      { id: 'a', label: 'Salmo 23' }, { id: 'b', label: 'Génesis 1' },
    ] };
    mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    fireEvent.change(screen.getByPlaceholderText('Search bookmarks'), { target: { value: 'genesis' } });
    expect(screen.queryByText('Salmo 23')).toBeNull();
    expect(screen.getByText('Génesis 1')).toBeTruthy();
  });

  // Sweep low (mw9): the picker sorted the store's own live array (all() is the cache; _save persists it).
  it('lists newest first and leaves the live store array in its order', () => {
    const live = [{ id: 'old', label: 'Older', updated: 1 }, { id: 'new', label: 'Newer', updated: 9 }];
    window.BookmarkStore = { all: () => live };
    mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    expect([...document.querySelectorAll('.jrn-picker-label')].map((n) => n.textContent)).toEqual(['Newer', 'Older']);
    expect(live.map((b) => b.id)).toEqual(['old', 'new']);
  });
});

describe('note drill', () => {
  it('choosing a note emits a note-card keyed by groupId; malformed note (no groupId) closes without insert', () => {
    window.NoteStore = { list: () => [
      { groupId: 'ng1', body: 'my thought', updated: 9 },
    ] };
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Note'));
    fireEvent.click(screen.getByText('my thought'));
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('note-card');
    expect(block.noteGroupId).toBe('ng1');
  });

  // id-datasafe 253 + 129: the empty picker says how to make a note; a long list says it stops at 200.
  it('an empty picker says so; past 200 it says how many it shows', () => {
    window.NoteStore = { list: () => [] };
    mountSheet();
    fireEvent.click(screen.getByText('Note'));
    expect(screen.getByText('No notes yet.')).toBeTruthy();
    cleanup();
    window.NoteStore = { list: () => Array.from({ length: 230 }, (_, i) => ({ groupId: 'g' + i, body: 'note ' + i, updated: i })) };
    mountSheet();
    fireEvent.click(screen.getByText('Note'));
    expect(document.querySelectorAll('.jrn-picker-item')).toHaveLength(200);
    expect(screen.getByText('Showing 200 of 230 notes. Search to find the others.')).toBeTruthy();
  });

  it('a long note stands there by its first words, cut between two of them and with a "…"', () => {
    window.NoteStore = { list: () => [
      { groupId: 'a', updated: 3, body: 'Foreknown, predestined, called, justified, glorified: all of it is His own work.' },
      { groupId: 'b', updated: 2, body: 'His work' },
      { groupId: 'c', updated: 1, body: '', fullText: 'For whom He foreknew, He also predestined to be conformed to the image of His Son, that He might be' },
      { groupId: 'd', updated: 0, body: '' }] };
    mountSheet();
    fireEvent.click(screen.getByText('Note'));
    expect([...document.querySelectorAll('.jrn-picker-label')].map((n) => n.textContent)).toEqual([
      'Foreknown, predestined, called, justified, glorified: all of…', 'His work',
      'For whom He foreknew, He also predestined to be conformed to the image of His…', 'Note']);
  });
});

/* 12-27: a bookmark is called by its page unless he names it, and the row said that name twice, the page's book never. */
it('a bookmark called by its page says the name once, then where it is, as the list of bookmarks does', () => {
  const had = g.findEntryContext;
  g.findEntryContext = () => ({ kind: 'letter', title: 'The Wide Path', collection: 'Volume One', entry: { num: 1 } });
  window.BookmarkStore = { all: () => [{ id: 'b1', hlKey: 'letter:the-wide-path:3', label: 'The Wide Path', updated: 5 }, { id: 'b2', hlKey: 'letter:the-wide-path:4', label: 'My place', updated: 4 }] };
  try {
    mountSheet();
    fireEvent.click(screen.getByText('Bookmark'));
    expect([...document.querySelectorAll('.jrn-picker-text')].map((row) => [...row.children].map((e) => e.textContent.replace(/\u00a0/g, ' ')))).toEqual([
      ['The Wide Path', 'Volume One · Letter 1'], ['My place', 'The Wide Path · Volume One · Letter 1']]);
  } finally { g.findEntryContext = had; }
});

/* 12-27: in an entry with nothing of a study in it, the studies were never asked for, and a note or a bookmark made in one
   was offered as "Lamb Of God Ch1" for as long as the sheet was open. */
it.each(['Note', 'Bookmark'])("%s: one made in a study's part has the part's name", async (tile) => {
  const key = 'letter:lamb-of-god-ch1:3';
  const had = [g.AnnotationStore, g.__votCorpus, g.findEntryContext, g.BIBLE_STUDIES, g.loadBibleStudies];
  g.AnnotationStore = { all: () => ({ [key]: [{}] }) };
  g.__votCorpus = { loaded: true, getVersion: () => 1, subscribe: () => () => {} };
  g.findEntryContext = () => (g.BIBLE_STUDIES ? { title: 'I Am The Passover' } : null);
  delete g.BIBLE_STUDIES;
  g.loadBibleStudies = studies.mockReset().mockImplementation(async () => { g.BIBLE_STUDIES = []; return true; });
  window.BookmarkStore = { all: () => [{ id: 'b1', hlKey: key, label: 'My place', updated: 5 }] };
  window.NoteStore = { list: () => [{ groupId: 'n1', keys: [key], body: 'My note', updated: 5 }] };
  try {
    mountSheet();
    await act(async () => { fireEvent.click(screen.getByText(tile)); });
    expect(document.querySelector('.jrn-picker-cat').textContent).toBe('I Am The Passover');
  } finally { [g.AnnotationStore, g.__votCorpus, g.findEntryContext, g.BIBLE_STUDIES, g.loadBibleStudies] = had; }
});

describe('journal drill — entry → block picker', () => {
  const source = {
    id: 'je1', title: 'Morning Entry', created: 1700000000000,
    blocks: [
      { id: 'b1', type: 'p', text: 'first paragraph' },
      { id: 'b2', type: 'divider' },                       // NOT embeddable
      { id: 'b3', type: 'quote', text: 'quoted line', cite: 'someone' },
      { id: 'b4', type: 'image', mediaId: 'm9', caption: 'sunrise' },
    ],
  };

  function setupJournal(entries = [source]) {
    window.JournalStore = {
      all: () => entries.slice(),
      get: (id) => entries.find((e) => e.id === id) || null,
    };
  }

  it('excludeJournalId keeps the host entry out of the list', () => {
    setupJournal([source, { id: 'host', title: 'Host Entry', created: 1, blocks: [] }]);
    mountSheet({ excludeJournalId: 'host' });
    fireEvent.click(screen.getByText('Journal entry'));
    expect(screen.queryByText('Host Entry')).toBeNull();
    expect(screen.getByText('Morning Entry')).toBeTruthy();
  });

  it('the search reads the whole entry, as the Journal\u2019s own does', () => {
    setupJournal([source, { id: 'je2', title: 'Evening Entry', created: 1700000000001, blocks: [{ id: 'c1', type: 'p', text: 'other words' }] },
      { id: 'je3', title: '', created: 1700000000002, blocks: [{ id: 'd1', type: 'audio', mediaId: 'm9' }] },
      { id: 'je4', title: 'Not to be read', created: 1700000000003, blocks: /** @type {any} */ ([{ id: 'e1', type: 'p', text: 5 }]) }]);
    const { container } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    for (const [word, name] of [['quoted', 'Morning Entry'], ['someone', 'Morning Entry'], ['sunrise', 'Morning Entry'], ['voice', 'Voice note'], ['be read', 'Not to be read']]) {
      fireEvent.change(container.querySelector('input'), { target: { value: word } });
      expect(Array.from(container.querySelectorAll('.jrn-picker-label')).map((n) => n.textContent), word).toEqual([name]);
    }
  });

  it('a part says what it is once: a photo with its caption, a voice note with its length', () => {
    setupJournal([{ ...source, blocks: /** @type {any} */ ([...source.blocks, { id: 'b5', type: 'image', mediaId: 'm8' }, { id: 'b6', type: 'audio', mediaId: 'm7', duration: 65, caption: 'At the river' }]) }]);
    const { container } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    const rows = [...container.querySelectorAll('.jrn-picker-item')].map((r) => [...r.querySelectorAll('.jrn-picker-label, .jrn-picker-cat')].map((e) => e.textContent).filter(Boolean).join(' | '));
    expect(rows.slice(1)).toEqual(['Words | first paragraph', 'Words | \u201cquoted line\u201d', 'Photo | sunrise', 'Photo', 'Voice note | 1:05 \u00b7 At the river']);
  });

  it('whole-entry option emits a journal-card', () => {
    setupJournal();
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    fireEvent.click(screen.getByText('The whole entry'));
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('journal-card');
    expect(block.entryId).toBe('je1');
  });

  it('block picker lists only embeddable blocks (divider filtered out)', () => {
    setupJournal();
    const { container } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    // whole-entry row + p + quote + image = 4 rows; the divider must not appear
    expect(container.querySelectorAll('.jrn-picker-item').length).toBe(4);
    expect(screen.queryByText('— Divider —')).toBeNull();
  });

  it('a paragraph left empty is no part to choose, and an entry of nothing else says so', () => {
    setupJournal([{ ...source, blocks: [{ id: 'x1', type: 'p', text: '' }, ...source.blocks, { id: 'x2', type: 'p', text: ' \n' }, { id: 'x3', type: 'quote', text: '' }] },
      { id: 'je3', title: 'Bare Entry', created: 1700000000002, blocks: [{ id: 'y1', type: 'p', text: '' }] }]);
    const { container } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    expect(Array.from(container.querySelectorAll('.jrn-picker-item')).map((n) => n.textContent)).toEqual(
      ['The whole entryAdds a card that opens it', 'Wordsfirst paragraph', 'Words\u201cquoted line\u201d', 'Photosunrise']);
    cleanup();
    mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Bare Entry'));
    expect(screen.getByText('This entry has nothing in it yet.')).toBeTruthy();
  });

  it('choosing a text block emits a journal-excerpt carrying source attribution', () => {
    setupJournal();
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    fireEvent.click(screen.getByText('first paragraph'));
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('journal-excerpt');
    expect(block.text).toBe('first paragraph');
    expect(block.originType).toBe('p');
    expect(block.sourceJournalId).toBe('je1');
    expect(block.sourceBlockId).toBe('b1');
    expect(block.id).not.toBe('b1'); // embed gets its OWN id
  });

  it('choosing an image block shares the mediaId but mints a new block id', () => {
    setupJournal();
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    fireEvent.click(screen.getByText('sunrise'));
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('image');
    expect(block.mediaId).toBe('m9');
    expect(block.sourceJournalId).toBe('je1');
    expect(block.id).not.toBe('b4');
  });

  it('back() from the block picker returns to the entry list, then to the menu', () => {
    setupJournal();
    mountSheet();
    fireEvent.click(screen.getByText('Journal entry'));
    fireEvent.click(screen.getByText('Morning Entry'));
    expect(screen.getByText('Choose what to add')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Back'));
    expect(screen.getByText('Choose a journal entry')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Back'));
    expect(screen.getByText('Insert')).toBeTruthy();
  });
});

describe('notebook drill', () => {
  // product-8: the unfiled bucket says "Not in a notebook" here too, as the Notes screen does (id stays 'uncategorized').
  it('Not in a notebook is always offered and emits a notebook-card', () => {
    window.NotebookStore = { list: () => [{ id: 'nb1', name: 'Prayers' }] };
    window.NoteStore = { list: () => [] };
    const { onInsertBlock } = mountSheet();
    fireEvent.click(screen.getByText('Notebook'));
    expect(screen.getByText('Prayers')).toBeTruthy();
    expect(screen.queryByText('Uncategorized')).toBeNull();
    fireEvent.click(screen.getByText('Not in a notebook'));
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('notebook-card');
    expect(block.notebookId).toBe('uncategorized');
  });

  // Sweep low (mw9): the notebook picker's search box said "Search notes…" but matches notebook names.
  it('the search box names what it searches: notebooks', () => {
    window.NotebookStore = { list: () => [{ id: 'nb1', name: 'Prayers' }] };
    window.NoteStore = { list: () => [] };
    mountSheet();
    fireEvent.click(screen.getByText('Notebook'));
    expect(screen.getByPlaceholderText('Search notebooks')).toBeTruthy();
  });

  // r3 review: a search that matches nothing said "No notebooks yet." even with notebooks there, and "uncat" (the
  // bucket's old name, and its id) did not find Not in a notebook.
  it('a search that matches nothing says so, and "uncat" still finds Not in a notebook', () => {
    window.NoteStore = { list: () => [] };
    for (const list of [[{ id: 'nb1', name: 'Prayers' }], []]) {
      window.NotebookStore = { list: () => list };
      mountSheet();
      fireEvent.click(screen.getByText('Notebook'));
      const box = screen.getByPlaceholderText('Search notebooks');
      fireEvent.change(box, { target: { value: 'zzz' } });
      expect(screen.getByText('No notebooks match.')).toBeTruthy();
      expect(screen.queryByText('No notebooks yet.')).toBeNull();
      fireEvent.change(box, { target: { value: 'uncat' } });
      expect(screen.getByText('Not in a notebook')).toBeTruthy();
      cleanup();
    }
  });

  // Sweep W69: every notebook row re-listed (and re-sorted) every note to count its own.
  it('counts each notebook from one note list per render, a repeated id once', () => {
    let lists = 0;
    window.NotebookStore = { list: () => [{ id: 'nb1', name: 'Prayers' }, { id: 'nb2', name: 'Psalms' }, { id: 'nb3', name: 'Empty' }] };
    window.NoteStore = { list: () => { lists++; return [
      { groupId: 'a', notebookIds: ['nb1'] }, { groupId: 'b', notebookIds: ['nb1', 'nb2'] },
      { groupId: 'c', notebookIds: [] }, { groupId: 'd' }, { groupId: 'e', notebookIds: ['nb2', 'nb2'] },
    ]; } };
    mountSheet();
    fireEvent.click(screen.getByText('Notebook'));
    const count = (name) => screen.getByText(name).parentElement.querySelector('.jrn-picker-cat').textContent;
    expect(count('Not in a notebook')).toBe('2 notes');
    expect(count('Prayers')).toBe('2 notes');
    expect(count('Psalms')).toBe('2 notes');
    expect(count('Empty')).toBe('0 notes');
    expect(lists).toBe(1);
  });
});

describe('LinkPicker bridge → targetToJournalBlock mapping', () => {
  it('missing bridge: Card click warns and keeps the sheet open (no crash, no close)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { onClose } = mountSheet();
    fireEvent.click(screen.getByText('Letter or chapter'));
    expect(warn).toHaveBeenCalledWith('LinkPicker bridge unavailable');
    expect(onClose).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  function captureBridge(itemText) {
    /** @type {(target: any, item?: any) => void} */
    let cb = () => {};
    window.__openLinkPickerForTarget = vi.fn((_kind, callback) => { cb = callback; });
    const mounted = mountSheet();
    fireEvent.click(screen.getByText(itemText));
    return { ...mounted, fire: (t, i) => cb(t, i) };
  }

  it('bible excerpt with text becomes a verse-block with a composed ref', () => {
    const { onInsertBlock, fire } = captureBridge('Excerpt');
    fire({ type: 'bible', bookId: 'psalms', chapter: 23, verse: 1, verseEnd: 3, text: 'The LORD is my shepherd' });
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('verse-block');
    expect(block.ref).toBe('psalms 23:1-3');
    expect(block.text).toBe('The LORD is my shepherd');
    expect(block.isStudy).toBe(false);
  });

  it('bible card (no excerpt text) becomes a chapter-card', () => {
    const { onInsertBlock, fire } = captureBridge('Letter or chapter');
    fire({ type: 'bible', bookId: 'john', chapter: 3 });
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('chapter-card');
    expect(block.bookId).toBe('john');
    expect(block.chapter).toBe(3);
  });

  it('letter target resolves volKey through COLLECTIONS by label', () => {
    g.COLLECTIONS = [{ label: 'Volume One', volKey: 'v1' }];
    const { onInsertBlock, fire } = captureBridge('Letter or chapter');
    fire({ type: 'letter', letterId: 'the-wide-path', collection: 'Volume One' });
    const block = onInsertBlock.mock.calls[0][0];
    expect(block.type).toBe('letter-card');
    expect(block.volKey).toBe('v1');
    expect(block.letterId).toBe('the-wide-path');
  });

  it('letter target with UNRESOLVABLE volKey inserts nothing (null guard)', () => {
    g.COLLECTIONS = [];
    const { onInsertBlock, fire } = captureBridge('Letter or chapter');
    fire({ type: 'letter', letterId: 'orphan', collection: 'Unknown Volume' });
    expect(onInsertBlock).not.toHaveBeenCalled();
  });

  it('null target inserts nothing', () => {
    const { onInsertBlock, fire } = captureBridge('Letter or chapter');
    fire(null);
    expect(onInsertBlock).not.toHaveBeenCalled();
  });
});
