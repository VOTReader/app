// @ts-nocheck
/* feat-audit 5 (hub ruling 11-28): Search finds the reader's own words. Bookmarks by name, notes by their own
   words (the matched line, then where), journal entries by what was typed (not the letter text in an excerpt).
   Highlights and links never join. Newest first. */
import { describe, it, expect } from 'vitest';
import { findYours, matchedLine } from './search-yours.js';
import { _bookmarkWords } from '../../utils/bookmark-source.js';

const kept = {
  bookmarks: [
    { id: 'b1', hlKey: 'bible:john:3:16', label: 'Christmas morning verse', created: 30 },
    { id: 'b2', hlKey: 'letter:x:4', label: 'Where I stopped', text: 'christmas is in the letter words', created: 40 },
  ],
  notes: [
    { groupId: 'n1', body: 'First line about nothing.\nWhat this says about Christmas surprised me', keys: ['bible:john:3:16'], updated: 50 },
    { groupId: 'n2', body: 'A note on something else', keys: ['bible:john:3:17'], updated: 60 },
  ],
  journal: [
    { id: 'j1', title: 'December', blocks: [{ type: 'paragraph', text: 'We talked about **Christmas** at dinner' }], updated: 20 },
    { id: 'j2', title: 'Reading', blocks: [{ type: 'journal-excerpt', text: 'Christmas is from the letter' }], updated: 70 },
    { id: 'j3', title: 'Christmas thoughts', blocks: [], updated: 10 },
  ],
};

describe('findYours', () => {
  it('finds a bookmark by its name, a note by its words and a journal entry by what was typed, newest first', () => {
    const r = findYours('christmas', kept);
    expect(r.map((x) => x.kind + ':' + x.id)).toEqual(['note:n1', 'bookmark:b1', 'journal:j1', 'journal:j3']);
  });
  it('a bookmark\'s page words, letter text in an excerpt, and a short query do not count', () => {
    const ids = findYours('christmas', kept).map((x) => x.id);
    expect(ids).not.toContain('b2');
    expect(ids).not.toContain('j2');
    expect(findYours('c', kept)).toEqual([]);
  });
  it('a note row is its matched line, then where it is; a bookmark row is its name', () => {
    const r = findYours('christmas', kept);
    const n = r.find((x) => x.id === 'n1');
    expect(n.title).toBe('What this says about Christmas surprised me');
    expect(n.where).toBe('Note · John 3:16');
    expect(n.endpoint).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16 });
    const b = r.find((x) => x.id === 'b1');
    expect(b.title).toBe('Christmas morning verse');
    expect(b.where).toBe('Bookmark · John 3:16');
    expect(findYours('john', { bookmarks: [{ id: 'b', hlKey: 'bible:john:3:16', label: 'John 3:16' }] })[0].where, 'its name says where').toBe('Bookmark');
  });
  it('a bookmark made on a verse or a line, before 12-26, opens there, as from the list; a whole page\'s opens the page', () => {
    const places = [{ key: 'bible:john:3:16', text: 'For God so loved the world', name: 'verse 16' }, { key: 'bible:john:3:2', text: '', name: 'verse 2' }];
    const [old] = findYours('nicodemus', { bookmarks: [{ id: 'b', hlKey: 'bible:john:3', label: 'Nicodemus at night', places }] });
    expect(old.endpoint).toMatchObject({ key: 'bible:john:3:16', verse: 16, text: 'For God so loved the world' });
    const [page] = findYours('nicodemus', { bookmarks: [{ id: 'b', hlKey: 'bible:john:3', label: 'Nicodemus at night', places: [] }] });
    expect(page.endpoint).toMatchObject({ key: 'bible:john:3', chapter: 3 });
    expect(page.endpoint.text).toBeUndefined();
  });

  it('one an older version named with the words of its line is found by them, and opens there', () => {
    const line = 'For God so loved the world';
    const b = { id: 'b', hlKey: 'bible:john:3', label: 'John 3', thought: '', places: [{ key: 'bible:john:3:30', text: '', name: 'verse 30', said: '' }, { key: 'bible:john:3:16:0-26', text: line, name: 'verse 16', said: line }] };
    expect(findYours('so loved', { bookmarks: [b] }).map((x) => [x.title, x.where, x.endpoint.verse])).toEqual([[line, 'Bookmark · John 3', 16]]);
  });

  /* stores/bookmark-store.js: a name given in an older version stands beneath the page's title where it cannot be told from the app's own words. */
  it('a bookmark is found by the words beneath its name too, and shows them', () => {
    const bookmarks = [{ id: 'b', hlKey: 'bible:john:3', label: 'John 3', thought: 'He must increase, as Anna said\nRead with mother' }];
    expect(findYours('anna said', { bookmarks }).map((x) => [x.title, x.where])).toEqual([['He must increase, as Anna said', 'Bookmark · John 3']]);
    expect(findYours('mother', { bookmarks })[0].title).toBe('Read with mother');
    expect(findYours('john 3', { bookmarks })[0].title).toBe('John 3');
    expect(findYours('father', { bookmarks })).toEqual([]);
  });
  it('found by what one of the page\'s older bookmarks says, it opens where that one was made', () => {
    const recs = [
      { hlKey: 'bible:john:3:30', label: 'Otter by the river' },
      { hlKey: 'bible:john:3:16', label: 'Love', thought: 'Morning\nAnna read it in the kitchen' },
      { hlKey: 'bible:john:3:3', label: 'Zebra in the garden' },
    ];
    const bookmarks = [{ id: 'b', hlKey: 'bible:john:3', ..._bookmarkWords(recs, 'bible:john:3') }];
    expect(['zebra in the garden', 'anna read', 'otter'].map((typed) => findYours(typed, { bookmarks })[0].endpoint.verse)).toEqual([3, 16, 30]);
    const whole = [{ id: 'b', hlKey: 'bible:john:3', ..._bookmarkWords([{ hlKey: 'bible:john:3', label: 'Falcon chapter' }, ...recs], 'bible:john:3') }];
    expect(['falcon', 'otter'].map((typed) => findYours(typed, { bookmarks: whole })[0].endpoint.verse), 'the whole chapter was named so').toEqual([null, 30]);
  });
  it('a psalm\'s bookmark is found by either name, and named as the app names it', () => {
    const bookmarks = [{ id: 'b', hlKey: 'bible:psalms:23:1', label: 'Psalms 23:1' }];   // kept before the app said "Psalm 23"
    for (const typed of ['psalm 23', 'psalms 23', 'psalm 23:1']) expect(findYours(typed, { bookmarks }).map((x) => [x.title, x.where]), typed).toEqual([['Psalm 23:1', 'Bookmark']]);
  });
  it('under a typed place, a bookmark that only names it again is left out; its thought is his own', () => {
    const bookmarks = [{ id: 'a', hlKey: 'bible:psalms:23:1', label: 'Psalms 23', created: 3 }, { id: 'b', hlKey: 'bible:psalms:23:1', label: 'Psalms 23', thought: 'psalm 23 at the funeral', created: 2 }, { id: 'c', hlKey: 'bible:john:10:11', label: 'as in psalm 23', created: 1 }];
    expect(findYours('psalm 23', { bookmarks, place: true }).map((x) => [x.id, x.title])).toEqual([['b', 'psalm 23 at the funeral'], ['c', 'as in psalm 23']]);
    expect(findYours('psalm 23', { bookmarks }).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('a mark in the study Bible says so: its Matthew is not the Bible page\'s', () => {
    const marks = (key) => ({ notes: [{ groupId: 'n', body: 'pure in heart', keys: [key] }], bookmarks: [{ id: 'b', hlKey: key, label: 'Pure in heart' }] });
    const where = (key) => findYours('pure in heart', marks(key)).map((x) => x.where).sort();
    expect(where('study:matthew-5:8')).toEqual(['Bookmark · Matthew 5:8 (Study Bible)', 'Note · Matthew 5:8 (Study Bible)']);
    expect(where('bible:matthew-plain:5:8')).toEqual(['Bookmark · Matthew 5:8', 'Note · Matthew 5:8']);
  });
  it('a journal row is the typed line without its marks, then the entry; a title-only hit is the title', () => {
    const r = findYours('christmas', kept);
    expect(r.find((x) => x.id === 'j1')).toMatchObject({ title: 'We talked about Christmas at dinner', where: 'Journal · December', entryId: 'j1' });
    expect(r.find((x) => x.id === 'j3')).toMatchObject({ title: 'Christmas thoughts', where: 'Journal' });
  });
  it('a journal entry\'s words are found as the entry shows them, an address and a caption with their _', () => {
    const journal = [{ id: 'j4', title: 'People', blocks: [{ type: 'p', text: 'Write to mary_ann_smith@example.com, **not\nlater** {{ref:John 3:16}}' }, { type: 'image', caption: 'lake_2_dawn' }], updated: 5 }];
    for (const [typed, line] of [['mary_ann_smith', 'Write to mary_ann_smith@example.com, not'], ['later john 3:16', 'later John 3:16'], ['lake_2_dawn', 'lake_2_dawn']]) {
      expect(findYours(typed, { journal }).map((x) => x.title)).toEqual([line]);
    }
  });
  it('accents and case fold, and the whole phrase must be there', () => {
    expect(findYours('CHRISTMAS DINNER', kept)).toEqual([]);
    expect(findYours('about christmas', kept).map((x) => x.id)).toEqual(['n1', 'j1']);
    expect(findYours('café', { notes: [{ groupId: 'c', body: 'the Cafe talk', keys: [] }] }).map((x) => x.id)).toEqual(['c']);
  });
});

describe('matchedLine', () => {
  it('starts a few words before a hit far into a long line, and cuts at a word', () => {
    const long = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen target words follow here and then many more words to run past the end of the line for sure';
    const l = matchedLine(long, 'target');
    expect(l.startsWith('…')).toBe(true);
    expect(l).toContain('target words');
    expect(l.endsWith('…')).toBe(true);
    expect(l.length).toBeLessThanOrEqual(92);
  });
});
