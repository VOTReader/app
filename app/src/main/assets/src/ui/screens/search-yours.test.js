// @ts-nocheck
/* Search finds his own words: a bookmark by what he named it, a note and a journal entry by what he wrote, and opens where they are. */
import { describe, it, expect } from 'vitest';
import { findYours } from './search-yours.js';
import { _bookmarkWords } from '../../utils/bookmark-source.js';

const kept = {
  bookmarks: [
    { id: 'b1', hlKey: 'bible:john:3:16', label: 'Christmas morning verse', created: 30 },
    { id: 'b2', hlKey: 'letter:x:4', label: 'Where I stopped', text: 'christmas is in the letter’s words', created: 40 },
  ],
  notes: [
    { groupId: 'n1', body: 'First line about nothing.\nWhat this says about Christmas surprised me', keys: ['bible:john:3:16'], updated: 50 },
    { groupId: 'n2', body: 'The Café talk', keys: ['bible:john:3:17'], updated: 60 },
  ],
  journal: [
    { id: 'j1', title: 'December', blocks: [{ type: 'paragraph', text: 'We talked about **Christmas** at dinner' }], updated: 20 },
    { id: 'j2', title: 'Reading', blocks: [{ type: 'journal-excerpt', text: 'Christmas is from the letter' }], updated: 70 },
    { id: 'j3', title: 'Christmas thoughts', blocks: [{ type: 'p', text: 'Write to mary_ann@example.com, **not\nlater** {{ref:John 3:16}}' }, { type: 'image', caption: 'lake_2_dawn' }], updated: 10 },
  ],
};
const ids = (typed, all = kept, more = {}) => findYours(typed, { ...all, ...more }).map((x) => x.id || x.groupId);
const verse = (typed, bookmark) => findYours(typed, { bookmarks: [{ id: 'b', hlKey: 'bible:john:3', ...bookmark }] })[0]?.endpoint.verse;

describe('what Search finds of his own', () => {
  it('his names and his words, the newest first, and not the words of the page they stand on', () => {
    expect(ids('christmas')).toEqual(['n1', 'b1', 'j1', 'j3']);
  });

  it('all he typed must be there, in one piece; capitals and accents do not matter', () => {
    expect([ids('about CHRISTMAS'), ids('christmas dinner'), ids('cafe'), ids('c')]).toEqual([['n1', 'j1'], [], ['n2'], []]);
  });

  it('a journal entry by its words as it shows them, over a line’s end, with the _ of an address', () => {
    expect(['mary_ann', 'later john 3:16', 'lake_2_dawn'].map((typed) => ids(typed))).toEqual([['j3'], ['j3'], ['j3']]);
  });

  it('a psalm’s bookmark by either name; under a typed place one that only names it again is left out, a thought of his is not', () => {
    const bookmarks = [{ id: 'a', hlKey: 'bible:psalms:23:1', label: 'Psalms 23:1', created: 3 }, { id: 'b', hlKey: 'bible:psalms:23:1', label: 'Psalms 23:1', thought: 'psalm 23 at the funeral', created: 2 }];
    expect(['psalm 23', 'psalms 23', 'psalm 23:1'].map((typed) => ids(typed, { bookmarks })[0])).toEqual(['a', 'a', 'a']);
    expect(ids('psalm 23', { bookmarks }, { place: true })).toEqual(['b']);
  });
});

describe('where it opens', () => {
  it('at the verse a note or a bookmark is on', () => {
    expect(findYours('christmas', kept).slice(0, 2).map((x) => x.endpoint)).toEqual([expect.objectContaining({ bookId: 'john', chapter: 3, verse: 16 }), expect.objectContaining({ bookId: 'john', chapter: 3, verse: 16 })]);
  });

  it('a page’s bookmark where he made it: at the line an older version named it by, at the one of several whose words he typed, else the page', () => {
    const line = 'For God so loved the world';
    expect(verse('so loved', { label: 'John 3', thought: '', places: [{ key: 'bible:john:3:30', text: '', name: 'verse 30', said: '' }, { key: 'bible:john:3:16:0-26', text: line, name: 'verse 16', said: line }] })).toBe(16);
    const several = _bookmarkWords([{ hlKey: 'bible:john:3', label: 'Falcon chapter' }, { hlKey: 'bible:john:3:30', label: 'Otter by the river' }, { hlKey: 'bible:john:3:16', label: 'Love', thought: 'Morning\nAnna read it' }], 'bible:john:3');
    expect(['otter', 'anna read', 'falcon'].map((typed) => verse(typed, several) ?? null)).toEqual([30, 16, null]);
  });
});
