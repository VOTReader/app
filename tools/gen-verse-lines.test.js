// @ts-nocheck
/* The lines files fit the texts the app ships: every line begins at a word of its own verse (tools/gen-verse-lines.mjs). */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { EDITIONS, appText, decode, encode, fileOf, parseChapter, place, problems, readUsfm, rowsOf, titleProblems } from './gen-verse-lines.mjs';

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
    expect(linesOf('nkjv', 'luke', 19, 38)[1], 'an opening mark that stands apart begins the line it opens').toMatch(/^“ ‘Blessed/);
  }, 60000);

  it('hold what stands on a row of its own where the publisher marks no lines: titles, the letters of Psalm 119, the notes of the letters', () => {
    const count = (code) => {
      const { books } = JSON.parse(fs.readFileSync(fileOf(code), 'utf8')), of = (chapters) => chapters.flatMap((c) => c.split(';').filter(Boolean));
      const { psalms = [], ...letters } = books;
      return [of(psalms.filter((_, i) => i !== 118)).length, of(psalms.slice(118, 119)).length, of(Object.values(letters).flat()).length];
    };
    expect(Object.fromEntries(['ylt', 'gnv', 'ebr', 'rvr', 'kjv'].map((c) => [c, count(c)]))).toEqual({
      ylt: [116, 22, 0], gnv: [116, 22, 14], ebr: [115, 22, 0], rvr: [0, 22, 0], kjv: [0, 0, 14],
    });
    expect(linesOf('ylt', 'psalms', 23, 1)).toEqual(['A Psalm of David.', 'Jehovah [is] my shepherd, I do not lack,']);
    expect(linesOf('gnv', 'psalms', 119, 9)[0]).toBe('BETH.');
    expect(linesOf('kjv', 'romans', 16, 27)[1]).toBe('Written to the Romans from Corinthus, and sent by Phebe servant of the church at Cenchrea.');
    const { restored } = JSON.parse(fs.readFileSync(fileOf('rkjv'), 'utf8')), own = appText('rkjv').romans[16][27];
    expect(own.slice(parseChapter(restored.romans[15])[27][1].at)).toMatch(/^Written to the Romans from Corinthus/);
  }, 60000);

  it('are the LSV\'s where it sets its mark for them, "||", and its titles in capitals stand on their own row', () => {
    expect(linesOf('lsv', 'psalms', 23, 1)).toEqual(['A PSALM OF DAVID.', 'YHWH [is] my shepherd, I do not lack,']);
    expect(linesOf('lsv', 'psalms', 23, 2)).toEqual(['He causes me to lie down in pastures of tender grass, ||', 'He leads me by quiet waters.']);
    expect(linesOf('lsv', 'psalms', 119, 9)[0]).toBe('[BETH]');
    const titled = (code) => JSON.parse(fs.readFileSync(fileOf(code), 'utf8')).books.psalms.flatMap((c, i) => (/^1T/.test(c) ? [i + 1] : []));
    expect(titled('lsv')).toEqual([...titled('ylt')]);
    const { books } = JSON.parse(fs.readFileSync(fileOf('lsv'), 'utf8')), text = appText('lsv');
    const starts = Object.entries(books).flatMap(([b, chs]) => chs.flatMap((s, i) => Object.entries(parseChapter(s)).map(([n, lines]) => lines.filter((l) => /\|\| $/.test(text[b][i + 1][n].slice(0, l.at))).length)));
    expect(starts.reduce((a, b) => a + b), 'a line at every mark').toBe(Object.values(text).flatMap((c) => Object.values(c)).flatMap((v) => Object.values(v)).join('\n').split('||').length - 1);
  }, 60000);

  it('and a row that is not its verse\'s first or last words stops the generator', () => {
    const text = { psalms: { 23: { 1: 'A Psalm of David. The LORD is my shepherd.' } } }, rows = (words) => () => rowsOf('x', text, 'x\tpsalms 23:1\t' + words);
    expect(rows('A Psalm of David.')()).toEqual({ psalms: { 23: { 1: [{ kind: 'T', at: 0 }, { kind: 'P', at: 18 }] } } });
    expect(rows('The LORD is my shepherd.')()).toEqual({ psalms: { 23: { 1: [{ kind: 'P', at: 0 }, { kind: 'T', at: 18 }] } } });
    expect(rows('is my')).toThrow(/neither/);
  });

  it('take no story for a title: in the NET, only the Psalms have titles (Job 1:1-3 stood small, grey and italic), and Lamentations its letters', () => {
    const { books } = JSON.parse(fs.readFileSync(fileOf('net'), 'utf8'));
    const titled = Object.entries(books).filter(([, chapters]) => chapters.some((c) => /T/.test(c || ''))).map(([b]) => b);
    expect(titled).toEqual(['psalms', 'lamentations']);
    expect(linesOf('net', 'lamentations', 1, 1)[0]).toBe('א (Alef)');
    expect(linesOf('net', 'psalms', 119, 9)[0]).toBe('ב (Bet)');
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

  it('leaves nothing of a mark that closes just before a word', () => {
    expect(readUsfm('\\id GEN\n\\c 4\n\\p\n\\v 7 sin \\bd [[\\bd*or a sin-offering\\bd ]]\\bd* is\n')[4][7][0].text.trim()).toBe('sin [[or a sin-offering]] is');
  });

  it('reads the levels and stanzas of a USFM file', () => {
    const chapter = readUsfm('\\id PSA\n\\c 23\n\\d A Psalm by David.\n\\q1\n\\v 1 Yahweh is my shepherd;\n\\q2 I shall lack nothing.\n\\b\n\\q1\n\\v 2 He makes me lie down.\n');
    expect(place(chapter[23][1], 'A Psalm by David. Yahweh is my shepherd; I shall lack nothing.').lines).toEqual([{ kind: 'T', gap: false, at: 0 }, { kind: 'A', gap: false, at: 18 }, { kind: 'B', gap: false, at: 41 }]);
    expect(chapter[23][2][0].gap).toBe(true);
  });
});
