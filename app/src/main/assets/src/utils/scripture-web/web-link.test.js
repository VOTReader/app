// @ts-nocheck
/* A place on the Scripture Web sent to somebody (share, 12-23). */
import { describe, it, expect } from 'vitest';
import { webPlace, webLink } from './web-link.js';
import { sharedPassageKey } from '../passage-link.js';

const john = { bookId: 'john', bookTitle: 'John', chapter: 3, verse: 14, label: 'John 3:14' };
const num = { bookId: 'numbers', bookTitle: 'Numbers', chapter: 21, verse: 9, label: 'Numbers 21:9' };
/** Two books of one chapter each: Psalms 23 (6 verses), John 3 (36). */
const g = { books: [{ id: 'psalms', title: 'Psalms', abbr: 'PS' }, { id: 'john', title: 'John', abbr: 'JOHN' }], chapters: [[0, 23, 0], [1, 3, 6]],
  chapterOfVerse: Array.from({ length: 42 }, (_, v) => (v < 6 ? 0 : 1)) };

describe('a place on the web', () => {
  it('a verse, a chapter and a thread have a name and a link; an app that does not know web= opens the verse', () => {
    const verse = webPlace(g, { kind: 'verse', verse: 6 + 15 }), chapter = webPlace(g, { kind: 'chapter', chapterIndex: 0 });
    expect([verse.name, chapter.name]).toEqual(['John 3:16', 'Psalm 23']);
    expect(webLink(verse)).toBe('https://votreader.github.io/app/scripture-web?p=bible:john:3:16&web=verse');
    expect(webLink(chapter)).toBe('https://votreader.github.io/app/scripture-web?p=bible:psalms:23:1&web=chapter');
    expect(sharedPassageKey(new URL(webLink(verse)).search)).toBe('bible:john:3:16');
    const thread = webPlace(g, { kind: 'arc', from: 9, to: 2, a: john, b: num });   // in the Bible's order, as its card says it
    expect(thread.name).toBe('Numbers 21:9 ↔ John 3:14');
    expect(webLink(thread)).toContain('?p=bible:numbers:21:9&web=verse');
  });
  /* The card of John 3:16-18 went out as "John 3:16", name and link, and the other opened that verse alone. */
  it('a passage goes out whole, by its card or as a thread\'s end; an app that does not know verses: opens its first verse', () => {
    const passage = webPlace(g, { kind: 'verse', verse: 21, verseEnd: 23, label: 'John 3:16-18' });
    expect(passage.name).toBe('John 3:16-18');
    expect(webLink(passage)).toBe('https://votreader.github.io/app/scripture-web?p=bible:john:3:16&web=verses:3');
    expect(sharedPassageKey(new URL(webLink(passage)).search)).toBe('bible:john:3:16');
    const thread = webPlace(g, { kind: 'arc', from: 19, to: 2, a: { ...john, label: 'John 3:14-15', end: 20 }, b: { ...num, label: 'Numbers 21:9-10', end: 3 } });
    expect(thread.name).toBe('Numbers 21:9-10 ↔ John 3:14-15');
    expect(webLink(thread)).toContain('?p=bible:numbers:21:9&web=verses:2');
  });
  it('a card with no verse of its own has none', () => {
    for (const d of [null, { kind: 'letter', letterKey: 'one/x' }, { kind: 'path' }, { kind: 'bundle', lo: 0, hi: 3 }]) expect(webPlace(g, d)).toBeNull();
  });
});
