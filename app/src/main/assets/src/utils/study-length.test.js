// @ts-nocheck
/* study-length — a study's rows say how long they are, the prophecy cards included. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { studyTime as time, cardChapterLength as cardLength } from './study-length.js';
import { countItemWords, countCards } from './word-count.js';

const ctx = {};
runInNewContext(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'bible-studies.js'), 'utf8').replace(/^const /m, 'var '), ctx);
const STUDIES = ctx.BIBLE_STUDIES;
/** as read: a number and its unit are held together by a no-break space */
const spaced = (s) => s.split('\u00a0').join(' ');
const studyTime = (...a) => spaced(time(...a));
const cardChapterLength = (...a) => spaced(cardLength(...a));
const words = (n) => Array(n).fill('word').join(' ');
const para = (n) => ({ type: 'para', segments: [{ t: 'text', v: words(n) }] });
const cards = (n) => ({ id: 'c', blocks: [para(230), { type: 'prophecy-group', label: 'One', intro: [para(n)], ot: { blocks: [para(n)] }, nt: { blocks: [para(n)] } }] });

describe('study-length', () => {
  it('a chapter with cards says how many prophecies, and its time with the cards in it', () => {
    expect(cardChapterLength(cards(460))).toBe('1 prophecy · 7 min to read');
    expect(cardChapterLength({ id: 'p', blocks: [para(460)] })).toBe('');
    expect(cardChapterLength(cards(460), 460)).toBe('1 prophecy · 4 min to read');   // at the reader's own pace
  });
  it('minutes, then hours and minutes, then whole hours; nothing for a chapter with no words', () => {
    expect(studyTime([{ blocks: [para(230 * 36)] }])).toBe('36 min to read');
    expect(studyTime([{ blocks: [para(230 * 159)] }])).toBe('2 h 39 min to read');
    expect(studyTime([{ blocks: [para(230 * 650)] }])).toBe('11 h to read');
    expect(studyTime([])).toBe('');
    expect(studyTime([{ id: 'x' }])).toBe('');
    // one piece: "9 h / to read" stood on two lines of a study's row (wave two, 12-26)
    expect(time([{ blocks: [para(230 * 159)] }])).not.toContain(' ');
  });
  it('the real studies: More Than a Man is hours, and the progress count still leaves its cards out', () => {
    const man = STUDIES.find((s) => s.id === 'more-than-a-man');
    expect(man.chapters.reduce((n, c) => n + countCards(c).groups, 0)).toBe(137);   // 132 until 2026-12-25: five of the book's prophecies had no card of their own
    expect(studyTime(man.chapters)).toMatch(/^\d+ h to read$/);
    expect(countItemWords(man.chapters[5])).toBeLessThan(300);
    expect(cardChapterLength(man.chapters[5])).toMatch(/^25 prophecies · 1 h \d+ min to read$/);
    for (const s of STUDIES) for (const c of s.chapters) expect(studyTime([c]), c.id).not.toBe('');
  });
});
