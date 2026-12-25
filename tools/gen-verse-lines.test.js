// @ts-nocheck
/* The lines files fit the texts the app ships: every line begins at a word of its own verse (tools/gen-verse-lines.mjs). */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { EDITIONS, appText, decode, encode, fileOf, parseChapter, place, problems, readUsfm, titleProblems } from './gen-verse-lines.mjs';

const linesOf = (code, book, chapter, n) => {
  const file = JSON.parse(fs.readFileSync(fileOf(code), 'utf8')), text = appText(code)[book][chapter][n];
  const at = parseChapter(file.books[book][chapter - 1])[n].map((l) => l.at);
  return at.map((i, k) => text.slice(i, at[k + 1]).trim());
};

describe('the lines files', () => {
  it.each(EDITIONS)('%s: every line stands at a word of its verse, and the text is the one they were taken for', (code) => {
    expect(problems(code)).toEqual([]);
  }, 60000);

  it('a verse whose words change is told of', () => {
    const file = JSON.parse(fs.readFileSync(fileOf('nkjv'), 'utf8')), text = structuredClone(appText('nkjv'));
    text.psalms[23][1] = text.psalms[23][1].replace('The LORD', 'LORD');
    expect(problems('nkjv', file, text).length).toBeGreaterThan(0);
  }, 60000);

  it('hold the titles of the KJV\'s 116 Psalms, which its verses here lack', () => {
    expect(titleProblems()).toEqual([]);
    const { psalms } = JSON.parse(fs.readFileSync(fileOf('kjv'), 'utf8')).titles;
    expect(psalms[22]).toBe('A Psalm of David.');
    expect(psalms[89]).toBe('A Prayer of Moses the man of God.');
    expect([psalms[0], psalms[118]]).toEqual(['', '']);
  }, 60000);

  it('hold the titles of the Reina-Valera\'s 124 Psalms, which its verses here lack', () => {
    expect(titleProblems('rvr')).toEqual([]);
    const { psalms } = JSON.parse(fs.readFileSync(fileOf('rvr'), 'utf8')).titles;
    expect(psalms[22]).toBe('Salmo de David.');
    expect([psalms[0], psalms[118]]).toEqual(['', '']);
  }, 60000);

  it('are the published ones', () => {
    expect(linesOf('nkjv', 'psalms', 23, 1)).toEqual(['A Psalm of David.', 'The LORD is my shepherd;', 'I shall not want.']);
    expect(linesOf('nkjv', 'isaiah', 53, 5)).toEqual(['But He was wounded for our transgressions,', 'He was bruised for our iniquities;', 'The chastisement for our peace was upon Him,', 'And by His stripes we are healed.']);
    expect(linesOf('nkjv', 'luke', 1, 46)).toEqual(['And Mary said:', '“My soul magnifies the Lord,']);
  }, 60000);

  it('take no story for a title: in the NET, only the Psalms have titles (Job 1:1-3 stood small, grey and italic)', () => {
    const { books } = JSON.parse(fs.readFileSync(fileOf('net'), 'utf8'));
    const titled = Object.entries(books).filter(([, chapters]) => chapters.some((c) => /T/.test(c || ''))).map(([b]) => b);
    expect(titled).toEqual(['psalms']);
  });
});

describe('placing a published line in the app\'s string', () => {
  it('stands at the word the line begins with, and codes back to itself', () => {
    const text = 'He makes me to lie down; He leads me.';
    const { lines, lost } = place([{ kind: 'A', gap: false, text: 'He makes me to lie down;' }, { kind: 'B', gap: true, text: 'He leads me.' }], text);
    expect(lost).toEqual([]);
    expect(decode(encode(lines)).map((l) => text.slice(l.at))).toEqual([text, 'He leads me.']);
  });

  it('is not guessed where the words around it are not the source\'s', () => {
    const { lost } = place([{ kind: 'A', gap: false, text: 'One two three' }, { kind: 'A', gap: false, text: 'four five six' }], 'One two nine ten five six');
    expect(lost.length).toBe(1);
  });

  it('reads the levels and stanzas of a USFM file', () => {
    const chapter = readUsfm('\\id PSA\n\\c 23\n\\d A Psalm by David.\n\\q1\n\\v 1 Yahweh is my shepherd;\n\\q2 I shall lack nothing.\n\\b\n\\q1\n\\v 2 He makes me lie down.\n');
    expect(place(chapter[23][1], 'A Psalm by David. Yahweh is my shepherd; I shall lack nothing.').lines).toEqual([{ kind: 'T', gap: false, at: 0 }, { kind: 'A', gap: false, at: 18 }, { kind: 'B', gap: false, at: 41 }]);
    expect(chapter[23][2][0].gap).toBe(true);
  });
});
