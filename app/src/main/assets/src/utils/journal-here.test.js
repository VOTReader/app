// @ts-nocheck
/* ov3-write: what he wrote in his journal about a page is listed at its end. An entry is about a chapter or a letter when it
   holds it (a card, a passage, a note or bookmark made there) or names it in his own words. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { begunToday, entriesAt, journalRead, pageOfCard, readJournal } from './journal-here.js';
import { JournalHelpers } from '../data/journal-helpers.js';

const g = globalThis;
let list, ready;
const e = (id, blocks, more = {}) => ({ id, title: '', blocks, created: 1000 + list.length, updated: 9000 - list.length, ...more });
const at = (page) => entriesAt(page).map((x) => x.id);
beforeEach(() => {
  list = []; ready = true;
  g.JournalHelpers = JournalHelpers;
  g.JournalStore = { all: () => list.slice(), isReady: () => ready };
  g.COL_BY_LETTER_SC = new Map([['vot-one-letter', { volKey: 'one' }]]);
});
afterEach(() => { delete g.JournalStore; delete g.JournalHelpers; delete g.COL_BY_LETTER_SC; });

describe('journal-here', () => {
  it('waits for the journal to be on the page before it is read through', () => {
    ready = false; readJournal(); expect(journalRead()).toBe(false);
    ready = true; readJournal(); expect(journalRead()).toBe(true);
  });
  it('a card, a passage, a marked reference, and one written plainly, in the title or a caption too; newest first', () => {
    list.push(e('card', [{ type: 'chapter-card', bookId: 'john', chapter: 15 }]));
    list.push(e('passage', [{ type: 'verse-block', ref: 'John 15:4-7', bookId: 'john', chapter: 15, verse: 4 }]));
    list.push(e('oldPassage', [{ type: 'verse-block', ref: 'John 15:4-7' }]));
    list.push(e('marked', [{ type: 'p', text: 'Stay. {{ref:John 15:4}}' }]));
    list.push(e('plain', [{ type: 'p', text: 'I read John 15 again.' }]));
    list.push(e('title', [], { title: 'John 15' }));
    list.push(e('caption', [{ type: 'image', mediaId: 'm', caption: 'The vine, John 15:1' }]));
    list.push(e('other', [{ type: 'p', text: '1 John 5:15 and John 16' }]));
    expect(at('chapter:john:15')).toEqual(['caption', 'title', 'plain', 'marked', 'oldPassage', 'passage', 'card']);
  });
  it('Matthew in the Bible and in the study is one chapter', () => {
    list.push(e('study', [{ type: 'chapter-card', bookId: 'matthew', chapter: 11, isStudy: true }]));
    list.push(e('bible', [{ type: 'chapter-card', bookId: 'matthew-plain', chapter: 11 }]));
    for (const bookId of ['matthew', 'matthew-plain']) expect(at(pageOfCard({ type: 'chapter-card', bookId, chapter: 11 }))).toEqual(['bible', 'study']);
  });
  it('a letter by its volume and its id: a card, a link in the words, and a note or bookmark made there', () => {
    JournalHelpers.refKeyToEndpoint = ((was) => (key) => (/^(note|bookmark):/.test(key) ? { type: 'letter', letterId: 'christmas', screen: 'vot-one-letter' } : was(key)))(JournalHelpers.refKeyToEndpoint);
    list.push(e('card', [{ type: 'letter-card', volKey: 'one', letterId: 'christmas' }]));
    list.push(e('link', [{ type: 'p', text: 'see [[letter:one/christmas]]' }]));
    list.push(e('note', [{ type: 'note-card', noteGroupId: 'n1' }]));
    list.push(e('elsewhere', [{ type: 'letter-card', volKey: 'two', letterId: 'christmas' }]));
    expect(at(pageOfCard({ type: 'letter-card', volKey: 'one', letterId: 'christmas' }))).toEqual(['note', 'link', 'card']);
  });
  it('the entry begun on a page today: the newest whose first card is that page; not one from another day, nor one that only names it', () => {
    const card = { type: 'chapter-card', bookId: 'john', chapter: 15 }, now = Date.now(), midnight = new Date().setHours(0, 0, 0, 0);
    expect(begunToday(card)).toBeUndefined();
    list.push(e('yesterday', [card], { created: midnight - 1 }));
    list.push(e('named', [{ type: 'p', text: 'John 15 again.' }], { created: now }));
    list.push(e('another', [{ type: 'letter-card', volKey: 'one', letterId: 'christmas' }, card], { created: now }));
    expect(begunToday(card)).toBeUndefined();
    list.push(e('first', [card, { type: 'p', text: 'Abide.' }], { created: midnight }));
    expect(begunToday(card)).toBe('first');
    list.push(e('second', [{ type: 'p', text: 'Above the card.' }, card], { created: Math.max(now, midnight + 1) }));
    expect(begunToday(card)).toBe('second');
    expect(begunToday({ type: 'letter-card', volKey: 'one', letterId: 'christmas' })).toBe('another');
  });
  it('an entry rewritten is read again', () => {
    list.push(e('a', [{ type: 'p', text: 'Psalm 23' }]));
    expect(at('chapter:psalms:23')).toEqual(['a']);
    list[0] = { ...list[0], blocks: [{ type: 'p', text: 'Psalm 24' }] };
    expect(at('chapter:psalms:23')).toEqual([]);
    expect(at('chapter:psalms:24')).toEqual(['a']);
  });
});
