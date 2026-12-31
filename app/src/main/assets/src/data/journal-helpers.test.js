/* Journal card resolvers — the "Card vs Excerpt" contract (2026-07-14).
   ────────────────────────────────────────────────────────────────────
   A plain Card embeds a TITLE only. It used to derive a truncated preview
   of the letter's opening paragraph and render it with a "Show more" button
   that revealed nothing (the text was already clipped at the source) — the
   owner-reported "lying show more". Embedding body text is the Excerpt flow.
   Note cards now title themselves by their annotation source. */

import 'fake-indexeddb/auto'; // the stores' real IDB write path, so no 'IndexedDB is not available' write failures (console-clean)
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { JournalHelpers } from './journal-helpers.js';
import { inQuotes } from '../utils/share-ending.js';
import { NotebookStore } from '../stores/notebook-store.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('./scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; }, get findEntryContext() { return /** @type {any} */ (globalThis).findEntryContext; } }; });
vi.mock('../stores/note-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get NoteStore() { return /** @type {any} */ (globalThis).NoteStore; } }; });
vi.mock('../stores/bookmark-store.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get BookmarkStore() { return /** @type {any} */ (globalThis).BookmarkStore; } }; });

const g = /** @type {any} */ (globalThis);

describe('resolveLetterCard — Card embeds a title, Excerpt embeds text', () => {
  beforeEach(() => {
    g.COL_BY_KEY = new Map([
      ['wtlb-two', { label: 'Words to Live By: Part Two', kind: 'wtlb' }],
    ]);
    g.findEntryContext = () => ({
      title: 'Impasse',
      entry: {
        title: 'Impasse',
        paragraphs: [{ text: 'When My servants come to an impasse in My Word, according to their own understanding, what is their reaction? They continue on, without hindrance or doubt, for their relationship...' }],
      },
    });
  });
  afterEach(() => { delete g.COL_BY_KEY; delete g.findEntryContext; });

  it('a plain Card carries NO body — the title is the whole card', () => {
    const lc = JournalHelpers.resolveLetterCard('wtlb-two', 'impasse');
    expect(lc).toBeTruthy();
    expect(lc.title).toBe('Impasse');
    expect(lc.eyebrow).toBe('Words to Live By: Part Two');
    expect(lc.body).toBe('');          // no derived opening-paragraph text
    expect(lc.isExcerpt).toBeFalsy();
  });

  it('an Excerpt card keeps the user-chosen text as its body', () => {
    const lc = JournalHelpers.resolveLetterCard('wtlb-two', 'impasse', 'the chosen words');
    expect(lc.isExcerpt).toBe(true);
    expect(lc.body).toContain('the chosen words');
  });
});

describe("a Bible study's chapter on a card (volKey 'study')", () => {
  beforeEach(() => {
    g.COL_BY_KEY = new Map();
    g.findEntryContext = (/** @type {string} */ id) => (id === 'purity-ch1' ? { kind: 'study-letter', title: 'Part One', collection: 'Purity', studyId: 'purity', studyChapterId: 'purity-ch1', entry: { id, title: 'Part One' } } : null);
  });
  afterEach(() => { delete g.COL_BY_KEY; delete g.findEntryContext; });
  it('is named with its study, opens as a study does, and names an entry that is only that card', () => {
    expect(JournalHelpers.resolveLetterCard('study', 'purity-ch1')).toMatchObject({ title: 'Part One', eyebrow: 'Purity' });
    expect(JournalHelpers.refKeyToEndpoint('letter:study/purity-ch1')).toMatchObject({ type: 'study-letter', studyId: 'purity', studyChapterId: 'purity-ch1' });
    expect(JournalHelpers.entryDisplayTitle({ title: '', blocks: [{ type: 'letter-card', volKey: 'study', letterId: 'purity-ch1' }] })).toBe('Part One');
    expect(JournalHelpers.refKeyToEndpoint('letter:study/gone')).toBeNull();
  });

  it('a page named before its text is loaded (an answer, right after the app opened) keeps its name and the words kept of it', () => {
    globalThis.COL_BY_KEY = new Map([['answers', { key: 'answers', kind: 'wtlb', label: 'Answers Only God Can Give' }]]);
    globalThis.findEntryContext = () => ({ title: 'Regarding Pride', entry: null });
    expect(JournalHelpers.resolveLetterCard('answers', 'regarding-pride', 'the chosen words'))
      .toEqual({ title: 'Regarding Pride', eyebrow: 'Answers Only God Can Give', body: 'the chosen words', date: '', isExcerpt: true });
    expect(JournalHelpers.previewText({ blocks: [{ type: 'letter-card', volKey: 'answers', letterId: 'regarding-pride' }] })).toBe('Regarding Pride');
  });
});

describe('resolveNoteCard — titles by annotation source', () => {
  beforeEach(() => {
    g.NoteStore = { get: () => ({ groupId: 'n1', body: 'my reflection', fullText: 'anchor', keys: ['bible:genesis:1:1'] }) };
    g.noteSourceLabel = () => 'Genesis 1:1';
  });
  afterEach(() => { delete g.NoteStore; delete g.noteSourceLabel; });

  it('the card title names the annotation source, not a generic "Note"', () => {
    const nc = JournalHelpers.resolveNoteCard('n1');
    expect(nc.title).toBe('Genesis 1:1');
    expect(nc.eyebrow).toBe('Note');   // no "My" (docs/WORDS.md)
    expect(nc.body).toBe('my reflection');
  });

  it('falls back to "Note" when no source label helper is present', () => {
    delete g.noteSourceLabel;
    const nc = JournalHelpers.resolveNoteCard('n1');
    expect(nc.title).toBe('Note');
  });
});

/* shortTime — spelled-out meridiem (Wave 0 timestamp fix).
   Every render site (.jrn-card-date / .jrn-editor-date / .jrn-viewer-date)
   is text-transform:uppercase, so the old terse 'p'/'a' rendered as a lone
   "4:53P" that read as a typo. The util now emits "4:53 PM" directly. */
describe('shortTime — spelled-out AM/PM meridiem', () => {
  it('renders "h:MM AM/PM" — no terse p/a suffix', () => {
    expect(JournalHelpers.shortTime(new Date(2026, 4, 14, 16, 53).getTime())).toBe('4:53 PM');
    expect(JournalHelpers.shortTime(new Date(2026, 4, 14, 9, 8).getTime())).toBe('9:08 AM');
  });

  it('12-hour edge cases: midnight is 12 AM, noon is 12 PM', () => {
    expect(JournalHelpers.shortTime(new Date(2026, 4, 14, 0, 5).getTime())).toBe('12:05 AM');
    expect(JournalHelpers.shortTime(new Date(2026, 4, 14, 12, 0).getTime())).toBe('12:00 PM');
  });

  it('falsy timestamp stays empty', () => {
    expect(JournalHelpers.shortTime(0)).toBe('');
    expect(JournalHelpers.shortTime(undefined)).toBe('');
  });
});

/* id-datasafe2 161: the editor's B / I / Scripture row marks a selection in the viewer's markup. */
describe('formatSelection — B / I / Scripture marks', () => {
  const f = JournalHelpers.formatSelection;

  it('wraps the words and keeps the selection on them', () => {
    expect(f('a word here', 2, 6, 'bold')).toEqual({ text: 'a **word** here', start: 4, end: 8 });
    expect(f('a word here', 2, 6, 'italic')).toEqual({ text: 'a _word_ here', start: 3, end: 7 });
    expect(f('see John 3:16 now', 4, 13, 'ref')).toEqual({ text: 'see {{ref:John 3:16}} now', start: 10, end: 19 });
  });

  it('leaves the spaces a selection caught outside the marks', () => {
    expect(f('a word here', 1, 7, 'bold').text).toBe('a **word** here');
  });

  it('takes the marks off marked words, selected inside or with the marks', () => {
    expect(f('a **word** here', 4, 8, 'bold')).toEqual({ text: 'a word here', start: 2, end: 6 });
    expect(f('a **word** here', 2, 10, 'bold')).toEqual({ text: 'a word here', start: 2, end: 6 });
    expect(f('a _word_ here', 3, 7, 'italic').text).toBe('a word here');
    expect(f('{{ref:John 3:16}}', 6, 15, 'ref').text).toBe('John 3:16');
  });

  it('italic marks each line; Scripture never crosses a line; bold spans lines', () => {
    expect(f('one\ntwo', 0, 7, 'italic').text).toBe('_one_\n_two_');
    expect(f('one\n\ntwo', 0, 8, 'italic').text).toBe('_one_\n\n_two_');
    expect(f('John 3:16\nJohn 3:17', 0, 19, 'ref')).toBeNull();
    expect(f('one\ntwo', 0, 7, 'bold').text).toBe('**one\ntwo**');
  });

  it('nothing to mark: an empty or all-space selection, an unknown kind', () => {
    expect(f('a word', 3, 3, 'bold')).toBeNull();
    expect(f('a   b', 1, 4, 'bold')).toBeNull();
    expect(f('a word', 0, 6, 'underline')).toBeNull();
  });

  it('what it writes is what the viewer renders', () => {
    const out = f('one\ntwo', 0, 7, 'italic').text;
    expect(out.match(/_([^_\n]+?)_/g)).toEqual(['_one_', '_two_']);
  });
  it('a button pressed again takes its own marks off words that carry the other one too', () => {
    const words = 'one two three';
    for (const [first, second] of [['bold', 'italic'], ['italic', 'bold']]) {
      const one = f(words, 4, 7, first), both = f(one.text, one.start, one.end, second);
      const off = f(both.text, both.start, both.end, first);
      expect(off).toEqual(f(words, 4, 7, second));
      expect(f(off.text, off.start, off.end, second)).toEqual({ text: words, start: 4, end: 7 });
    }
  });
  it('Italic pressed again on several lines takes the marks off every one of them', () => {
    const words = 'first line\n\n  second line\nthird';
    const on = f(words, 6, words.length, 'italic');
    expect(on.text).toBe('first _line_\n\n  _second line_\n_third_');
    expect(f(on.text, on.start, on.end, 'italic')).toEqual({ text: words, start: 6, end: words.length });
    // one line in italics already, the others not: all of them, once
    expect(f('_one_\ntwo', 0, 9, 'italic').text).toBe('_one_\n_two_');
    expect(f('**one**\n_**two**_', 0, 17, 'italic').text).toBe('_**one**_\n_**two**_');
  });
  it('a copied passage put in italics keeps the address under it, and the same button takes them off', () => {
    const words = '\u201cCome unto Me.\u201d\nThe Wide Path\nhttps://www.thevolumesoftruth.com/The_Wide_Path';
    const on = f(words, 0, words.length, 'italic'), entry = { title: 'T', blocks: [{ type: 'p', text: on.text }] };
    expect(on.text).toBe(words.split('\n').map((l) => '_' + l + '_').join('\n'));
    expect(JournalHelpers.entryAsText(entry)).toBe('T\n\n' + words);
    expect(f(on.text, on.start, on.end, 'italic')).toEqual({ text: words, start: 0, end: words.length });
  });
  it('a selection that takes in the marks, as "Select all" does, is one over the words within them', () => {
    expect(f('**_two_**', 0, 9, 'italic')).toEqual({ text: '**two**', start: 2, end: 5 });
    expect(f('**_two_**', 0, 9, 'bold')).toEqual({ text: '_two_', start: 1, end: 4 });
    expect(f('_**two**_', 0, 9, 'bold')).toEqual({ text: '_two_', start: 1, end: 4 });
    expect(f('**one\ntwo**', 0, 11, 'italic').text).toBe('**_one_\n_two_**');
    // two marked words: no mark stands around them both
    expect(f('**one** and **two**', 0, 19, 'italic').text).toBe('_**one** and **two**_');
    expect(f('**one** **two**', 5, 10, 'italic').text).toBe('**one_** **_two**');   // no words between the two: as it was
  });
});

describe('search ignores accents (i18n-text-n4)', () => {
  const entry = { id: 'e1', title: 'Notas', blocks: [{ type: 'p', text: 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito.' }] };
  it('searchText folds accents, so a typed query without them is found', () => {
    expect(JournalHelpers.searchText(entry).indexOf('unigenito')).toBeGreaterThan(-1);
  });
  it('searchSnippet finds the accented word and shows it as written', () => {
    const s = JournalHelpers.searchSnippet(entry, 'unigenito', 120);
    expect(s && s.hit).toBe('unigénito');
    expect(JournalHelpers.searchSnippet(entry, 'unigénito', 120).hit).toBe('unigénito');
  });
});

describe('the search looks through all an entry shows', () => {
  beforeEach(() => {
    g.COL_BY_KEY = new Map([['two', { label: 'Volume Two', kind: 'letter' }]]);
    g.findEntryContext = (/** @type {string} */ id) => (id === 'the-wide-path' ? { title: 'The Wide Path', entry: { title: 'The Wide Path' } } : null);
  });
  afterEach(() => { delete g.COL_BY_KEY; delete g.findEntryContext; });
  const card = { type: 'letter-card', volKey: 'two', letterId: 'the-wide-path' };
  const words = 'behold, you have reached the point of no return';
  it('the words of a passage taken from a letter, which say that they are an excerpt', () => {
    const entry = { title: 'Tonight', blocks: [{ type: 'p', text: 'I read.' }, { ...card, excerpt: words, blockKey: '1', start: 0, end: words.length }] };
    expect(JournalHelpers.searchText(entry)).toContain('point of no return');
    expect(JournalHelpers.searchSnippet(entry, 'no return')).toMatchObject({ hit: 'no return', where: 'excerpt' });
  });
  it('a letter and a chapter by the name on their card', () => {
    const entry = { title: 'Tonight', blocks: [card] };
    expect(JournalHelpers.searchText(entry)).toContain('the wide path');
    expect(JournalHelpers.searchSnippet(entry, 'wide path')).toMatchObject({ hit: 'Wide Path', where: '' });
  });
  it('an entry without a title by the name the lists give it', () => {
    for (const [type, name] of [['image', 'Photo'], ['audio', 'Voice note'], ['bookmark-card', 'Bookmark']]) {
      const entry = { title: '', blocks: [{ type }] };
      expect(JournalHelpers.entryDisplayTitle(entry)).toBe(name);
      expect(JournalHelpers.searchText(entry)).toContain(name.toLowerCase());
      expect(JournalHelpers.searchText({ ...entry, title: 'Tonight' })).not.toContain(name.toLowerCase());
    }
  });
  it('a title, a caption, a cite and a tag as they were typed', () => {
    const entry = { title: 'Songs_for_May_1', blocks: [{ type: 'image', caption: 'lake_2_dawn' }, { type: 'quote', text: 'Be still', cite: 'old_2_friend' }], tags: ['prayer_list', 'new_year'] };
    for (const typed of ['songs_for_may_1', 'lake_2_dawn', 'old_2_friend', 'prayer_list']) expect(JournalHelpers.searchText(entry)).toContain(typed);
  });

  /* A letter's and a chapter's card were known by name, his own things not: an entry with his note on John 3:17 in it, or
     his bookmark, his notebook, another entry, was not found by any word that card shows. */
  describe('his own things by what their card says', () => {
    let notebook = '';
    beforeEach(async () => {
      const { BookmarkStore } = /** @type {any} */ (await vi.importActual('../stores/bookmark-store.js'));   // the real one, also where the page's is a stand-in
      g.BookmarkStore = BookmarkStore;
      BookmarkStore._resetForTests({ forceLoaded: true });
      NotebookStore._resetForTests({ forceLoaded: true });
      BookmarkStore.add({ id: 'b1', hlKey: 'bible:psalms:23', label: 'Psalms 23', thought: 'for the hard days' });
      BookmarkStore.add({ id: 'b2', hlKey: 'bible:john:3', label: 'plan_2_read' });
      notebook = /** @type {any} */ (NotebookStore.add('Wednesday group')).id;
      const notes = /** @type {any} */ ({
        n1: { groupId: 'n1', body: 'Mercy before\njudgment, always.', fullText: 'For God did not send His Son', keys: ['bible:john:3:17'] },
        n2: { groupId: 'n2', body: '', fullText: 'He must increase, but I must decrease.', keys: ['bible:john:3:30'] },
      });
      const entries = /** @type {any} */ ({
        j1: { id: 'j1', title: 'Letter_to_my_grandson', blocks: [{ type: 'p', text: 'Dear boy, keep the lamp lit.' }] },
        j2: { id: 'j2', title: '', blocks: [{ type: 'p', text: 'Rain on the **roof** all night.' }] },
        j3: { id: 'j3', title: '', blocks: [{ type: 'p', text: 'I answer [[journal:j4]]' }] },
        j4: { id: 'j4', title: '', blocks: [{ type: 'p', text: 'I asked [[journal:j3]] about it' }] },
      });
      g.NoteStore = { get: (/** @type {string} */ id) => notes[id] || null };
      g.noteSourceLabel = (/** @type {any} */ n) => 'John ' + n.keys[0].split(':').slice(2).join(':');
      g.JournalStore = { get: (/** @type {string} */ id) => entries[id] || null };
      g.JournalHelpers = JournalHelpers;
    });
    afterEach(() => { for (const k of ['BookmarkStore', 'NoteStore', 'noteSourceLabel', 'JournalStore', 'JournalHelpers']) delete g[k]; });

    it.each(/** @type {[string, any, string][]} */ ([
      ['a note by its place', { type: 'note-card', noteGroupId: 'n1' }, 'John 3:17'],
      ['a note by his words, over two lines', { type: 'note-card', noteGroupId: 'n1' }, 'before judgment'],
      ['a note without words by the passage it stands on', { type: 'note-card', noteGroupId: 'n2' }, 'must increase'],
      ['a bookmark by its name', { type: 'bookmark-card', bookmarkId: 'b1' }, 'Psalm 23'],
      ['a bookmark by a name as it was typed', { type: 'bookmark-card', bookmarkId: 'b2' }, 'plan_2_read'],
      ['a bookmark by his words on it', { type: 'bookmark-card', bookmarkId: 'b1' }, 'hard days'],
      ['a notebook', { type: 'notebook-card', notebookId: '' }, 'Wednesday'],
      ['another entry by its title, as it was typed', { type: 'journal-card', entryId: 'j1' }, 'to_my_grandson'],
      ['another entry without a title by its first words', { type: 'journal-card', entryId: 'j2' }, 'the roof all'],
      ['a part of another entry by where it is from', { type: 'journal-excerpt', text: 'Dear boy', sourceJournalId: 'j1', sourceJournalTitle: 'Before' }, 'grandson'],
      ['a photo of an entry deleted since by where it was from', { type: 'image', mediaId: 'm1', sourceJournalId: 'gone', sourceJournalTitle: 'The trip' }, 'The trip'],
      ['a link in his words by its name', { type: 'p', text: 'See [[letter:two/the-wide-path]] and [[journal:j1]].' }, 'Wide Path and Letter_to_my'],
    ]))('%s', (_, block, words) => {
      const entry = { title: 'Tonight', blocks: [block.type === 'notebook-card' ? { ...block, notebookId: notebook } : block] };
      expect(JournalHelpers.searchText(entry)).toContain(words.toLowerCase());
      expect(JournalHelpers.searchSnippet(entry, words.toLowerCase())).toMatchObject({ hit: words, where: '' });
    });

    it('what is deleted has no name to be found by', () => {
      const blocks = [{ type: 'note-card', noteGroupId: 'gone' }, { type: 'bookmark-card', bookmarkId: 'gone' }, { type: 'notebook-card', notebookId: 'gone' }, { type: 'journal-card', entryId: 'gone' }];
      expect(JournalHelpers.searchText({ title: 'Tonight', blocks })).toBe('tonight\ntonight');
    });

    it('two entries that name each other come to an end', () => {
      expect(JournalHelpers.searchText(g.JournalStore.get('j3'))).toContain('i answer i asked about it');
      expect(JournalHelpers.searchText(g.JournalStore.get('j4'))).toContain('i asked i answer about it');
    });
  });
});

// product-8 (audit 11-23): a saved notebook card for the unfiled bucket said "Uncategorized" while the
// Notes screen calls it "Not in a notebook". One name now; the stored id stays 'uncategorized'.
describe('resolveNotebookCard — the unfiled bucket', () => {
  it('titles the uncategorized card "Not in a notebook"', () => {
    expect(JournalHelpers.resolveNotebookCard('uncategorized')).toEqual({ title: 'Not in a notebook', eyebrow: 'Notebook', deleted: false });
  });
});

/* A verse block that kept only its place always said "These verses open once you are online.": the lookup it asked takes
   an endpoint, not a reference. */
describe('resolveVerseBlock', () => {
  afterEach(() => { delete g.__ALL_BOOKS; });
  it('gets the words of an old block from the Bible, and leaves picked words as they are', () => {
    expect(JournalHelpers.resolveVerseBlock('John 3:16').text).toBe('');
    g.__ALL_BOOKS = { john: { title: 'John', chapters: [{ num: 3, sections: [{ verses: [{ n: 16, text: 'For God so loved' }, { n: 17, text: 'For God did not send' }] }] }] } };
    expect(JournalHelpers.resolveVerseBlock('John 3:16').text).toBe('For God so loved');
    expect(JournalHelpers.resolveVerseBlock('John 3:16-17').text).toBe('16. For God so loved 17. For God did not send');
    expect(JournalHelpers.resolveVerseBlock('John 3:16', 'so loved')).toEqual({ cite: 'John 3:16', text: 'so loved', isExcerpt: true });
  });
});

/* lw-data-3 (feature list #6): Copy as text and Share on an entry's menu send this text. Seeded entry only. */
describe('entryAsText', () => {
  afterEach(() => { delete g.resolveVerseText; });
  it('title, date, every block in order in plain words', () => {
    const entry = {
      id: 'e1', title: 'A **quiet** morning', created: new Date(2026, 6, 12, 9, 30).getTime(), updated: new Date(2026, 6, 14).getTime(),
      tags: [], notebookIds: [], pinned: false, mood: null,
      blocks: [
        { id: 'b1', type: 'p', text: 'Read {{ref:John 3:16}} and _thought_ about it.' },
        { id: 'b2', type: 'h2', text: 'What stayed with me' },
        { id: 'b3', type: 'quote', text: 'Be still', cite: 'a friend' },
        // as the link picker makes one (journal-link-picker.js targetToJournalBlock): the words travel with the block
        { id: 'b4', type: 'verse-block', ref: 'Psalm 23:1', text: 'The LORD is my shepherd;\n I shall not want.', bookId: 'psalms', chapter: 23, verse: 1 },
        { id: 'b5', type: 'divider' },
        { id: 'b6', type: 'image', mediaId: 'm1', caption: 'the lake' },
        { id: 'b7', type: 'audio', mediaId: 'm2', duration: 65 },
        { id: 'b8', type: 'p', text: '   ' },
      ],
    };
    expect(JournalHelpers.entryAsText(entry, null, inQuotes)).toBe([
      'A **quiet** morning\nJuly 12, 2026',   // as the entry shows a title
      'Read John 3:16 and thought about it.',
      'What stayed with me',
      '\u201cBe still\u201d \u2014 a friend',
      'Psalm 23:1\n\u201cThe LORD is my shepherd; I shall not want.\u201d',
      '* * *',
      '[Photo] \u2014 the lake',
      '[Voice note \u00b7 1:05]',
    ].join('\n\n'));
  });
  it('words that are a quotation already get no second pair of marks', () => {
    const blocks = [{ type: 'verse-block', ref: 'Ephesians 5:31', text: '"For this reason a man shall leave his father and mother."' },
      { type: 'quote', text: '\u201cBe still\u201d', cite: 'a friend' }, { type: 'journal-excerpt', text: '"I DO NOT KNOW YOU!"', sourceJournalTitle: 'May' }, { type: 'verse-block', ref: 'John 3:16', text: '' }];
    expect(JournalHelpers.entryAsText({ title: 'T', blocks }, null, inQuotes)).toBe(['T', 'Ephesians 5:31\n"For this reason a man shall leave his father and mother."',
      '\u201cBe still\u201d \u2014 a friend', '"I DO NOT KNOW YOU!" \u2014 May', 'John 3:16'].join('\n\n'));
  });
  it('no title: the date leads; nothing for no entry', () => {
    const entry = { id: 'e2', title: '', created: new Date(2026, 0, 3).getTime(), blocks: [{ id: 'b', type: 'p', text: 'Just a line.' }] };
    expect(JournalHelpers.entryAsText(entry)).toBe('January 3, 2026\n\nJust a line.');
    expect(JournalHelpers.entryAsText(null)).toBe('');
    const list = { title: '', created: entry.created, blocks: [{ type: 'p', text: 'Praying for\n**Mom**\n the new  house' }] };
    const cards = { title: '', created: entry.created, blocks: [{ type: 'letter-card', volKey: 'two', letterId: 'x' }, { type: 'bookmark-card', bookmarkId: 'gone' }] };
    expect(JournalHelpers.entryAsText(cards, (b) => (b.type === 'letter-card' ? 'The Letter\nhttps://a.b/c' : ''))).toBe('January 3, 2026\n\nThe Letter\nhttps://a.b/c\n\n[Bookmark]');   // a card in its caller's words, else its label
    expect(JournalHelpers.entryAsText(list)).toBe('January 3, 2026\n\nPraying for\nMom\nthe new house');   // written as lines, copied as lines
  });
  it('a card for another entry says its name, as it does in the entry; a deleted one says what it was', () => {
    const had = g.JournalStore;
    g.JournalStore = { get: (/** @type {string} */ id) => (id === 'j1' ? { title: 'The trip', blocks: [] } : id === 'j2' ? { title: '', blocks: [] } : null) };
    try {
      const blocks = ['j1', 'j2', 'gone'].map((entryId) => ({ type: 'journal-card', entryId }));
      expect(JournalHelpers.entryAsText({ title: 'T', blocks }, null, inQuotes)).toBe(['T', '[Journal entry: The trip]', '[Journal entry: Untitled]', '[Journal entry]'].join('\n\n'));
    } finally { g.JournalStore = had; }
  });
  it('a title, a cite and the entry a part was taken from keep their _, as the entry shows them', () => {
    const had = g.JournalStore;
    g.JournalStore = { get: (/** @type {string} */ id) => (id === 'j1' ? { title: 'Songs_for_June_2', blocks: [] } : null) };
    try {
      const part = { type: 'journal-excerpt', text: 'Sing', sourceJournalId: 'j1', sourceJournalTitle: 'Songs' };
      const blocks = [{ type: 'quote', text: 'Be still', cite: 'old_2_friend' }, part, { ...part, sourceJournalId: 'gone', sourceJournalTitle: 'Songs_for_May_1' }];
      expect(JournalHelpers.entryAsText({ title: 'Songs_for_May_1', blocks }, null, inQuotes)).toBe(['Songs_for_May_1', '\u201cBe still\u201d \u2014 old_2_friend',
        '\u201cSing\u201d \u2014 Songs_for_June_2', '\u201cSing\u201d \u2014 Songs_for_May_1'].join('\n\n'));
    } finally { g.JournalStore = had; }
  });
  it('the words are the ones the entry shows: an address keeps its _, a mark over two lines and a part of another entry lose their signs, a link says its title', () => {
    g.findEntryContext = (/** @type {string} */ id) => (id === 'the-wide-path' ? { title: 'The Wide Path' } : null);
    try {
      const address = 'https://www.thevolumesoftruth.com/The_Wide_Path';
      const part = { type: 'journal-excerpt', text: 'Lord, **hear** me;\nI read {{ref:John 3:16}} and _wept_.', cite: 'a prayer', sourceJournalTitle: 'May' };
      const blocks = [{ type: 'p', text: 'From ' + address + ' _again_' }, { type: 'p', text: '**one\ntwo** three' }, { type: 'p', text: 'See [[letter:two/the-wide-path]] here.' }, part];
      expect(JournalHelpers.entryAsText({ title: 'T', blocks }, null, inQuotes)).toBe(['T', 'From ' + address + ' again', 'one\ntwo three', 'See The Wide Path here.',
        '\u201cLord, hear me;\nI read John 3:16 and wept.\u201d \u2014 a prayer \u00b7 May'].join('\n\n'));
      expect(JournalHelpers.previewText({ blocks: [blocks[0]] })).toBe('From ' + address + ' again');
      expect(JournalHelpers.previewText({ blocks: [part] })).toBe('Lord, hear me; I read John 3:16 and wept.');
      expect(JournalHelpers.describeBlock(part)).toBe('Lord, hear me; I read John 3:16 and wept.');
      expect(JournalHelpers.describeBlock({ type: 'quote', text: '**Be** still' })).toBe('\u201cBe still\u201d');
    } finally { delete g.findEntryContext; }
  });
});

/* Corbin 12-26: one bookmark is shown for a page, and a card names a record by its id: made on a line before then, it opens there. */
describe('refKeyToEndpoint: a bookmark\'s card', () => {
  afterEach(() => { delete g.BookmarkStore; delete g._bookmarkSourceEndpoint; });
  it('opens at the record the card names, not at another of the page', () => {
    g._bookmarkSourceEndpoint = (/** @type {string} */ key) => ({ type: 'letter', key });
    g.BookmarkStore = { records: () => [null, { id: 'b1', hlKey: 'letter:x:4', text: 'Walk in My ways' }, { id: 'b2', hlKey: 'letter:x' }] };
    expect(JournalHelpers.refKeyToEndpoint('bookmark:b1')).toEqual({ type: 'letter', key: 'letter:x:4', text: 'Walk in My ways' });
    expect(JournalHelpers.refKeyToEndpoint('bookmark:b2')).toEqual({ type: 'letter', key: 'letter:x' });
    expect(JournalHelpers.refKeyToEndpoint('bookmark:gone')).toBeNull();
  });
  it('says what stands on that record, not the names and thoughts of the page\'s others too', async () => {
    const { BookmarkStore } = /** @type {any} */ (await vi.importActual('../stores/bookmark-store.js'));
    Object.assign(g, await vi.importActual('../utils/bookmark-source.js'), { BookmarkStore });
    BookmarkStore._resetForTests({ forceLoaded: true });
    BookmarkStore.replaceAll([
      { id: 'b1', hlKey: 'letter:the-wide-path:4', label: 'My turning point', thought: 'Read with mother', created: 1, updated: 1 },
      { id: 'b2', hlKey: 'letter:the-wide-path:9', label: 'Later', created: 2, updated: 2 },
      { id: 'b3', hlKey: 'letter:the-wide-path:11', label: 'The Wide Path', created: 3, updated: 3 },
      { id: 'b4', hlKey: 'bible:john:3:16:0-24', label: 'For God so loved the world', text: 'For God so loved the world', created: 4, updated: 4 },
      { id: 'b5', hlKey: 'bible:john:3:30:0-16', label: 'He must increase', text: 'He must increase', created: 5, updated: 5 },
    ]);
    const card = (/** @type {string} */ id) => { const c = JournalHelpers.resolveBookmarkCard(id); return c && [c.title, c.body]; };
    expect(['b1', 'b2', 'b3', 'b4', 'b5'].map(card)).toEqual([['My turning point', 'Read with mother'], ['Later', ''], ['The Wide Path', ''],
      ['For God so loved the world', ''], ['He must increase', '']]);   // and made on words without a name, they are told apart
    BookmarkStore.update('b2', { label: 'For Sunday' });   // a new name is the whole page's
    expect(card('b1')).toEqual(['For Sunday', 'Read with mother']);
    BookmarkStore.remove('b1');
    expect(card('b2')).toBeNull();
    delete g._bookmarkWords; delete g._bookmarkSourceLabel;
  });
});
