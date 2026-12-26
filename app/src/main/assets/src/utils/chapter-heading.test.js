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

/* bibles-1, -2 (12-25): 27 chapters had a heading that named something not under it, "The Fall" over Genesis 3:8, "The Gerasene
   Demoniac" over "the country of the Gadarenes". The restored headings are kept apart and matched by row, so both are read here. */
describe('a heading stands over the verses it names', () => {
  const at = (books, book, ch, v) => {
    const plain = globalThis.BOOKS[book].chapters.find((c) => c.num === ch).sections.findIndex((s) => s.verses[0].n === v);
    return plain < 0 ? 'no heading at ' + v : books[book].chapters.find((c) => c.num === ch).sections[plain].heading;
  };
  it.each([
    ['genesis', 3, 6, 'The Fall'], ['genesis', 9, 12, 'The Rainbow Sign'], ['genesis', 17, 15, 'Sarah Renamed, Isaac Promised'],
    ['genesis', 19, 23, 'Sodom and Gomorrah Destroyed'], ['genesis', 43, 16, 'The Brothers Dine with Joseph'],
    ['exodus', 6, 28, 'Moses Speaks Before the Lord', 'Moses Speaks Before YAHUWAH'], ['deuteronomy', 1, 26, 'Israel Refuses to Enter the Land'],
    ['2samuel', 14, 21, 'Absalom Returns to Jerusalem'], ['1chronicles', 7, 13, 'Naphtali and Manasseh'], ['esther', 8, 1, 'Esther Pleads for Her People'],
    ['job', 38, 4, 'Where Were You When I Laid the Foundations?'], ['ecclesiastes', 11, 7, 'Rejoice, O Young Man, in Your Youth'],
    ['isaiah', 26, 3, 'You Will Keep Him in Perfect Peace'], ['isaiah', 40, 3, 'The Voice in the Wilderness'],
    ['isaiah', 51, 17, 'Awake, Awake! Stand Up, O Jerusalem'], ['isaiah', 54, 9, 'The Eternal Covenant of Peace'],
    ['isaiah', 61, 4, 'They Shall Rebuild the Old Ruins'], ['ezekiel', 9, 5, 'The Slaughter Begins'], ['obadiah', 1, 15, 'The Day of the Lord for All Nations', 'The Day of YAHUWAH for All Nations'],
    ['matthew-plain', 8, 28, 'Two Demon-Possessed Men Healed'], ['mark', 5, 1, 'A Demon-Possessed Man Healed'], ['luke', 6, 17, 'A Great Multitude Healed'],
    ['luke', 8, 26, 'A Demon-Possessed Man Healed'], ['john', 7, 40, 'Division Among the People'], ['john', 12, 23, 'The Hour Has Come'],
    ['hebrews', 11, 23, 'The Faith of Moses'], ['revelation', 17, 15, 'The Harlot Made Desolate'],
  ])('%s %i:%i', (book, ch, v, plain, restored = plain) => {
    expect([at(globalThis.BOOKS, book, ch, v), at(globalThis.BOOKS_RESTORED, book, ch, v)]).toEqual([plain, restored]);
  });

  it('every chapter has as many restored headings as plain ones', () => {
    const off = [];
    for (const [id, b] of Object.entries(globalThis.BOOKS)) for (const c of b.chapters) {
      const r = globalThis.BOOKS_RESTORED[id].chapters.find((x) => x.num === c.num);
      if (!r || r.sections.length !== c.sections.length) off.push(id + ' ' + c.num);
    }
    expect(off).toEqual([]);
  });

  it('the line under the chapter\u2019s number says the same, and no heading names a country its verses do not', () => {
    for (const books of [globalThis.BOOKS, globalThis.BOOKS_RESTORED]) {
      const title = (book, ch) => books[book].chapters.find((c) => c.num === ch).title;
      expect(title('mark', 5)).toMatch(/^A Demon-Possessed Man Healed · /);
      expect(title('luke', 8)).toContain(' · A Demon-Possessed Man Healed · ');
      expect(title('matthew-plain', 8)).toMatch(/ · Two Demon-Possessed Men Healed$/);
      expect(title('ecclesiastes', 11)).toMatch(/ · Rejoice, O Young Man, in Your Youth$/);
      expect(title('isaiah', 51)).toMatch(/ · Awake, Awake! Stand Up, O Jerusalem$/);
    }
    expect(globalThis.MATTHEW.chapters.find((c) => c.num === 8).title).toMatch(/ · Two Demon-Possessed Men Healed$/);
    const named = [];
    for (const [id, b] of [...Object.entries(globalThis.BOOKS), ...Object.entries(globalThis.BOOKS_RESTORED), ['study', globalThis.MATTHEW]]) for (const c of b.chapters) {
      for (const t of [c.title, ...(c.sections || []).map((s) => s.heading)]) if (/Ga[dr]a?rene|Gerasene|Gergesene/.test(t || '')) named.push(id + ' ' + c.num + ': ' + t);
    }
    expect(named).toEqual([]);
  });
});
