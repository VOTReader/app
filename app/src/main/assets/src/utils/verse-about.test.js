// @ts-nocheck: reads the data files with node:fs
/* The verses related to one, read out of the file the generator writes (the real one, src/data/verse-related.js). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { partsOf, partLabel, relatedVerses, RELATED_SHOWN } from './verse-about.js';

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../data/verse-related.js');
const DATA = new Function(readFileSync(FILE, 'utf8') + '; return VERSE_RELATED;')();
const at = (/** @type {string} */ key) => relatedVerses(DATA, partsOf([key]));
const labels = (/** @type {any[]} */ rows) => rows.map((r) => r.label);

describe('partsOf', () => {
  it('makes one part of the verses of a chapter, and a part of each chapter', () => {
    expect(partsOf(['bible:john:3:16', 'bible:john:3:17', 'bible:john:3:18'])).toEqual([{ bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 }]);
    expect(partsOf(['bible:genesis:1:31', 'bible:genesis:2:1']).map(partLabel)).toEqual(['Genesis 1:31', 'Genesis 2:1']);
  });
  it('a mark’s key, which names the letters it covers, is its verse', () => {
    expect(partsOf(['bible:john:3:16:4-19'])).toEqual(partsOf(['bible:john:3:16']));
  });

  it('a key of several verses, as a link of them is kept, is all of them', () => {
    expect(partsOf(['bible:john:3:16-18'])).toEqual([{ bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 }]);
    expect(partsOf(['study:matthew-5:3-5:0-9'])).toEqual([{ bookId: 'matthew', chapter: 5, verse: 3, verseEnd: 5 }]);
    expect(partsOf(['bible:john:3:16-18', 'bible:john:3:17'])).toEqual(partsOf(['bible:john:3:16-18']));
    expect(partsOf(['study:matthew-5:12-s0']), 'a study note').toEqual([]);
  });

  it('knows the study Matthew’s verses, and leaves out what is no verse', () => {
    expect(partsOf(['study:matthew-5:3', 'letter:the-wide-path:4'])).toEqual([{ bookId: 'matthew', chapter: 5, verse: 3, verseEnd: 3 }]);
  });
});

describe('relatedVerses', () => {
  it('a passage that goes on into the next book names it', () => {
    const all = DATA.books.flatMap((/** @type {string} */ b, /** @type {number} */ i) => DATA.verses[i].flatMap((/** @type {number} */ n, /** @type {number} */ c) =>
      Array.from({ length: n }, (_, v) => relatedVerses(DATA, [{ bookId: b, chapter: c + 1, verse: v + 1, verseEnd: v + 1 }])).flat()));
    expect(labels(all).filter((l) => /-\D/.test(l))).toContain('2 Chronicles 36:22-Ezra 1:3');
  });

  it('John 3:16: the nearest first, each named as the app names a verse', () => {
    const rows = at('bible:john:3:16');
    expect(labels(rows).slice(0, 3)).toContain('Romans 5:8');
    expect(rows.length).toBeLessThanOrEqual(8);
    expect(rows[0]).toMatchObject({ bookId: expect.any(String), chapter: expect.any(Number), verse: expect.any(Number) });
  });

  it('the first verse and the last have theirs', () => {
    expect(labels(at('bible:genesis:1:1'))).toContain('John 1:1-3');
    expect(at('bible:revelation:22:21').length).toBeGreaterThan(0);
  });

  it('is the same for Matthew, whichever of his pages the verse is on', () => {
    expect(at('bible:matthew-plain:5:5').length).toBeGreaterThan(0);
    expect(labels(at('study:matthew-5:5'))).toEqual(labels(at('bible:matthew-plain:5:5')));
  });

  it('of a passage: some of every verse, none twice, none inside the passage', () => {
    const keys = [1, 2, 3, 4, 5, 6].map((v) => 'bible:psalms:23:' + v);
    const rows = relatedVerses(DATA, partsOf(keys));
    expect(rows).toHaveLength(RELATED_SHOWN);
    expect(new Set(labels(rows)).size).toBe(rows.length);
    expect(rows.some((r) => r.bookId === 'psalms' && r.chapter === 23)).toBe(false);
    for (const k of keys) expect(labels(rows)).toContain(labels(at(k)).find((l) => labels(rows).includes(l)));
  });

  it('every passage in the file stands in the Bible, and one that crosses a chapter says so', () => {
    let crossing = 0;
    DATA.books.forEach((/** @type {string} */ b, /** @type {number} */ i) => DATA.verses[i].forEach((/** @type {number} */ n, /** @type {number} */ c) => {
      for (const r of relatedVerses(DATA, [{ bookId: b, chapter: c + 1, verse: 1, verseEnd: 1 }])) {
        const lens = DATA.verses[DATA.books.indexOf(r.bookId)];
        expect(r.verse >= 1 && r.verseEnd >= r.verse && r.verseEnd <= lens[r.chapter - 1], b + ' ' + (c + 1) + ' of ' + n + ' -> ' + r.label).toBe(true);
        if (/:\d+-\d+:/.test(r.label)) crossing++;
      }
    }));
    expect(crossing).toBeGreaterThan(0);
  });
});
