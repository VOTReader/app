/* What an entry holds from elsewhere, read back: a passage stands whole with its verses numbered and its place under it,
   in every shape a verse block was ever stored in; what it links to is one card. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup, act } from '@testing-library/react';
import { JournalBlockView } from './JournalViewerScreen.jsx';
import { verseBegins } from '../../utils/passage-verses.js';
import { passageCopy } from '../../utils/passage-copy.js';
import '../../components/ExpandableText.jsx';   // installs window.JrnExpandable, as bundle-b does

const g = /** @type {any} */ (globalThis);
const V4 = 'Abide in Me, and I in you.', V5 = 'I am the vine, you are the branches.';
const BOOKS = { john: { chapters: [{ num: 15, sections: [{ verses: [{ n: 4, text: V4 }, { n: 5, text: V5 }] }] }] } };
let books = /** @type {any} */ ({});

beforeEach(() => {
  books = BOOKS;
  g._allBooks = () => books;
  g._matthew = () => null;
  g.JournalHelpers = {
    resolveVerseBlock: (ref, text) => (text && text.trim() ? { cite: ref, text, isExcerpt: true } : { cite: ref, text: books.john ? '4. ' + V4 + ' 5. ' + V5 : '' }),
    resolveLetterCard: (_v, _id, excerpt) => ({ title: 'Chosen by God', eyebrow: 'Volume One', date: '8/31/04', body: excerpt || '', isExcerpt: !!excerpt }),
    resolveNoteCard: (id) => (id === 'n1' ? { title: 'John 15:5', eyebrow: 'Note', body: 'Stay.\nOnly stay.' } : null),
    resolveNotebookCard: () => ({ title: 'Prayers', eyebrow: 'Notebook', deleted: false }),
    entryDisplayTitle: (e) => e.title, previewText: () => 'The lake lay still', shortDate: () => 'Jul 12',
  };
  g.JournalStore = { get: (id) => (id === 'e2' ? { id: 'e2', title: 'By the lake', created: 1 } : null), isReady: () => true };
});
afterEach(() => {
  cleanup();
  for (const k of ['_allBooks', '_matthew', 'JournalHelpers', 'JournalStore', '__loadBibleCorpus', '__bibleCorpus']) delete g[k];
});

const at = { bookId: 'john', chapter: 15, verse: 4, verseEnd: 5 };
const show = (block, callbacks = {}) => render(<JournalBlockView block={{ id: 'b', ...block }} callbacks={callbacks} entryId="e1" blockIndex={0} />).container;
const numbers = (c) => [...c.querySelectorAll('.verse-sup')].map((s) => s.textContent);

describe('a passage of Scripture in an entry', () => {
  it('two verses stand with their numbers, whole and in no quotation dress, and the place under them opens it', () => {
    const onChapterCard = vi.fn();
    const c = show({ type: 'verse-block', ref: 'John 15:4-5', text: V4 + ' ' + V5, ...at }, { onChapterCard });
    expect(numbers(c)).toEqual(['4', '5']);
    expect(c.querySelector('.jrn-passage-text').textContent).toBe('4' + V4 + ' 5' + V5);
    expect(c.textContent).not.toContain('Excerpt');
    fireEvent.click(c.querySelector('button.jrn-source'));
    expect(onChapterCard).toHaveBeenCalledWith('john', 15, undefined, 4, 5);
  });
  it('taken in another Bible than the one read now, they keep their numbers', () => {
    const E4 = 'Permaneced en m\u00ed, y yo en vosotros.', E5 = 'Yo soy la vid, vosotros los p\u00e1mpanos.';
    const c = show({ type: 'verse-block', ref: 'John 15:4-5', text: E4 + ' ' + E5, begins: verseBegins(E4 + ' ' + E5, [{ n: 4, text: E4 }, { n: 5, text: E5 }]), ...at });
    expect(c.querySelector('.jrn-passage-text').textContent).toBe('4' + E4 + ' 5' + E5);
  });
  it('an old block that kept only its place gets its words from the Bible', () => {
    const onScriptureRef = vi.fn();
    const c = show({ type: 'verse-block', ref: 'John 15:4-5' }, { onChapterCard() {}, onScriptureRef });
    expect(numbers(c)).toEqual(['4', '5']);
    expect(c.textContent).toContain(V5);
    fireEvent.click(c.querySelector('button.jrn-source'));
    expect(onScriptureRef).toHaveBeenCalledWith('John 15:4-5');
  });
  it('the Bible not loaded yet: it is asked for, his words stand meanwhile, and a block without words says it is on its way', async () => {
    books = {};
    g.__loadBibleCorpus = vi.fn(() => Promise.reject(new Error('offline')));
    const c = show({ type: 'verse-block', ref: 'John 15:4-5', text: V4 + ' ' + V5, ...at });
    expect(c.textContent).toContain(V4 + ' ' + V5);
    expect(g.__loadBibleCorpus).toHaveBeenCalledTimes(1);
    cleanup();
    const bare = show({ type: 'verse-block', ref: 'John 15:4-5', ...at });
    expect(bare.textContent).toContain('Loading');
    await act(async () => { await Promise.resolve(); });
    expect(bare.textContent).toContain('These verses open once you are online.');
  });
  it('two closing marks stay on one line (VerseLines.jsx quotesKept)', () => {
    const c = show({ type: 'verse-block', ref: 'John 15:4', text: 'And, ‘You shall not dash your foot against a stone.’ ”', bookId: 'john', chapter: 15, verse: 4, verseEnd: null });
    expect([...c.querySelectorAll('.jrn-passage-text .ui-nowrap')].map((s) => s.textContent)).toEqual(['.’ ”']);
  });
  it('one verse needs neither numbers nor the Bible', () => {
    books = {};
    g.__loadBibleCorpus = vi.fn();
    expect(numbers(show({ type: 'verse-block', ref: 'John 15:5', text: V5, bookId: 'john', chapter: 15, verse: 5, verseEnd: null }))).toEqual([]);
    expect(g.__loadBibleCorpus).not.toHaveBeenCalled();
  });
});

describe('words chosen across what an entry holds', () => {
  const BLOCKS = [
    { type: 'p', text: 'I read this today.' },
    { type: 'verse-block', ref: 'John 15:4-5', text: V4 + ' ' + V5, ...at },
    { type: 'quote', text: 'Stay near.', cite: 'My father' },
    { type: 'note-card', noteGroupId: 'n1' },
    { type: 'p', text: 'And I went out.' },
  ];
  const callbacks = { onChapterCard() {}, onNoteCard() {} };
  const entry = () => render(<>{BLOCKS.map((b, i) => <JournalBlockView key={i} block={{ id: 'b' + i, ...b }} callbacks={callbacks} entryId="e1" blockIndex={i} />)}</>).container;
  const copied = (from, to) => { const r = document.createRange(); r.setStart(from.firstChild, 0); r.setEnd(to.firstChild, to.firstChild.length); return passageCopy(r).body; };
  it('are copied with the passage, its place, a quote\u2019s name and the card between them, in their order', () => {
    const [first, last] = entry().querySelectorAll('.jrn-p');
    expect(copied(first, last)).toBe(['I read this today.', '4 ' + V4 + ' 5 ' + V5 + '\nJohn 15:4-5', 'Stay near.\nMy father', 'John 15:5\nNote\nStay.\nOnly stay.', 'And I went out.'].join('\n\n'));
  });
  it('and nothing of a passage they do not reach', () => {
    const c = entry(), first = c.querySelector('.jrn-p');
    expect(copied(first, first)).toBe('I read this today.');
    expect(copied(c.querySelector('.jrn-block-quote-body'), c.querySelector('.jrn-block-quote-cite'))).toBe('Stay near.\nMy father');
  });
});

describe('a part of a letter or of another entry', () => {
  it('a letter: the words, the letter under them, and it opens at those words', () => {
    const onLetterCard = vi.fn();
    const block = { id: 'b', type: 'letter-card', volKey: 'one', letterId: 'chosen', excerpt: 'I have chosen you', blockKey: '3', start: 0, end: 17 };
    const c = show(block, { onLetterCard });
    expect(c.querySelector('.jrn-passage-text').textContent).toBe('I have chosen you');
    fireEvent.click(c.querySelector('button.jrn-source'));
    expect(onLetterCard).toHaveBeenCalledWith('one', 'chosen', block);
  });
  it('before the letter\u2019s file is here (a start on a slow line): its name and the chosen words all the same', () => {
    g.JournalHelpers.resolveLetterCard = () => null;
    const c = show({ type: 'letter-card', volKey: 'two', letterId: 'the-wide-path', excerpt: 'Woe to you' }, { onLetterCard() {} });
    expect(c.querySelector('.jrn-passage-text').textContent).toBe('Woe to you');
    expect(c.querySelector('button.jrn-source').textContent).toBe('The Wide Path \xB7 Volume Two');
    cleanup();
    expect(show({ type: 'letter-card', volKey: 'two', letterId: 'the-wide-path' }).textContent).toBe('The Wide PathVolume Two');
    cleanup();
    expect(show({ type: 'letter-card', volKey: 'study', letterId: 'purity-ch1' }).textContent).toContain('Purity');
    cleanup();
    expect(show({ type: 'letter-card', volKey: 'two', letterId: 'gone' }).textContent).toBe('goneVolume Two');
  });
  it('an entry: its marks are drawn, not printed; its name is the one it has now', () => {
    const c = show({ type: 'journal-excerpt', originType: 'p', text: 'The lake was **still**.', sourceJournalId: 'e2', sourceJournalTitle: 'Lake' }, { onJournalCard: () => {} });
    expect(c.querySelector('strong').textContent).toBe('still');
    expect(c.querySelector('button.jrn-source').textContent).toBe('From By the lake');
  });
  it('from an entry since deleted: the name it had, and nothing to open', () => {
    const c = show({ type: 'journal-excerpt', text: 'Still.', sourceJournalId: 'gone', sourceJournalTitle: 'Lake' }, { onJournalCard: () => {} });
    expect(c.querySelector('.jrn-source').textContent).toBe('From Lake');
    expect(c.querySelector('button')).toBeNull();
  });
});

describe('what an entry links to', () => {
  it('a letter, a note, an entry and a notebook are the same card', () => {
    for (const [block, words] of /** @type {[any, string][]} */ ([
      [{ type: 'letter-card', volKey: 'one', letterId: 'chosen' }, 'Chosen by GodVolume One \xB7 8/31/04'],
      [{ type: 'note-card', noteGroupId: 'n1' }, 'John 15:5NoteStay.\nOnly stay.'],
      [{ type: 'journal-card', entryId: 'e2' }, 'By the lakeJournal entry \xB7 Jul\xA012The lake lay still'],
      [{ type: 'notebook-card', notebookId: 'nb' }, 'PrayersNotebook'],
    ])) {
      const c = show(block, { onLetterCard() {}, onNoteCard() {}, onJournalCard() {}, onNotebookCard() {} });
      expect(c.querySelector('.jrn-embed[role="button"]').textContent).toBe(words);
      cleanup();
    }
  });
  // 2026-12-27: the app has two Matthews, and the cards of both said "Matthew 5"
  it('a chapter of the Study Bible says so under its name, as a letter says its volume; the Bible\'s own has nothing there', () => {
    g.JournalHelpers.resolveChapterCard = () => ({ title: 'Matthew 5', eyebrow: 'Bible Chapter' });
    expect(show({ type: 'chapter-card', bookId: 'matthew', chapter: 5, isStudy: true }).textContent).toBe('Matthew 5Study Bible');
    expect(show({ type: 'chapter-card', bookId: 'matthew-plain', chapter: 5 }).textContent).toBe('Matthew 5');
  });
  it('a note that is gone says so and opens nothing', () => {
    const c = show({ type: 'note-card', noteGroupId: 'gone' }, { onNoteCard() {} });
    expect(c.textContent).toBe('This note was deleted');
    expect(c.querySelector('[role="button"]')).toBeNull();
  });
});
