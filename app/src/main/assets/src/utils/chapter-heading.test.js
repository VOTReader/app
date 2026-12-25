// @ts-nocheck: real data files as globals
/* A chapter of the Bible goes by one heading wherever it is named outside its page (12-25): Listen, Up next, Saved, a link's
   card and Search each read the plain one, "Jesus Greater Than Moses" over a page headed "YahuShua Greater Than Moses". */
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { chapterHeading } from './chapter-heading.js';
import { chapterTitleOf } from '../ui/components/AudioShelf.jsx';

const data = (file, name) => new Function(readFileSync(new URL('../data/' + file, import.meta.url), 'utf8') + ';return ' + name + ';')();
const chapter = (vol, book, n) => chapterTitleOf({ key: vol + ':' + book, partLabel: 'Chapter ' + n });

beforeAll(() => {
  globalThis.BOOKS = data('books.js', 'BOOKS');
  globalThis.BOOKS['matthew-plain'] = data('matthew-plain.js', 'MATTHEW_PLAIN');
  globalThis.BOOKS_RESTORED = data('books-restored.js', 'BOOKS_RESTORED');
  globalThis.MATTHEW = data('matthew.js', 'MATTHEW');
});
afterEach(() => { delete globalThis.StateStore; });
afterAll(() => { for (const k of ['BOOKS', 'BOOKS_RESTORED', 'MATTHEW']) delete globalThis[k]; });

describe('chapterHeading', () => {
  it('has the Names restored, unless that is off in Settings, and the verses\u2019 apostrophe', () => {
    expect(chapterHeading('hebrews', 3)).toMatch(/^YahuShua Greater Than Moses/);
    expect(chapterHeading('john', 3)).toContain('John the Baptist\u2019s');
    globalThis.StateStore = { get: () => ({ settings: { restoredNames: false } }) };
    expect(chapterHeading('hebrews', 3)).toMatch(/^Jesus Greater Than Moses/);
  });

  it('a heading inside the chapter is matched to its restored one; one it does not have stays as given', () => {
    const plain = globalThis.BOOKS.john.chapters[4].sections, at = plain.findIndex((s) => /Jesus/.test(s.heading));
    expect(chapterHeading('john', 5, plain[at].heading)).toBe(globalThis.BOOKS_RESTORED.john.chapters[4].sections[at].heading);
    expect(chapterHeading('john', 5, 'No such heading')).toBe('No such heading');
  });

  it('is empty while the Bible is not in memory', () => {
    expect(chapterHeading('hebrews', 3, '', {})).toBe('');
    expect(chapterHeading('hebrews', 99)).toBe('');
  });
});

describe('a recording of a chapter, in Listen and Up next', () => {
  it('Hebrews 3 is headed as its page is', () => {
    expect(chapter('bible-wop-nkjv', 'hebrews', 3)).toMatch(/^YahuShua Greater Than Moses/);
  });
  it('Matthew is the Bible\u2019s own but in Timothy\u2019s recording, whose chapters are the Study Bible\u2019s', () => {
    expect(chapter('bible-brm-kjv', 'matthew', 1)).toBe(chapterHeading('matthew-plain', 1));
    expect(chapter('bible-tsot-matthew', 'matthew', 1)).toBe(chapterHeading('matthew', 1));
    expect(chapterHeading('matthew', 1)).toBeTruthy();
  });
});

/* screens-11: 41 headings of the app's own wrote His names small, "The Day of the Lord". The website writes The Lord, The Son of
   Man, The Father, The Lamb of God. The lamb the wolf dwells with (Isaiah 11) is a lamb. */
describe('His names in the headings', () => {
  it('no New Testament heading, and none of Daniel, writes one of them small', () => {
    const SMALL = /\bthe (Lord|Son of Man|Father|Son|Lamb|Holy Spirit|Way, the Truth)\b/;
    const nt = ['mark', 'luke', 'john', 'acts', 'romans', '1corinthians', '2corinthians', 'philippians', '1thessalonians', '2thessalonians', 'hebrews', '1peter', '2peter', 'revelation', 'matthew-plain', 'daniel'];
    const found = [];
    for (const books of [globalThis.BOOKS, globalThis.BOOKS_RESTORED]) for (const id of nt) for (const c of books[id].chapters) {
      for (const t of [c.title, ...(c.sections || []).map((s) => s.heading)]) if (SMALL.test(t || '')) found.push(id + ' ' + c.num + ': ' + t);
    }
    expect(found).toEqual([]);
  });
});
