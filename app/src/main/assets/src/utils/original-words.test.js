// @ts-nocheck — reads the shipped data files as text (node:fs)
/* The Hebrew and Greek under every verse as shipped (tools/gen-original-words.py, 2026-12-23). validate-schemas owns the
   verse set of the edition (bible-orig.js); this file holds the words to it, and the reading of them. */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BIBLE_BOOKS } from '../data/canon-books.js';
import { OriginalText } from './original-words.js';
import { inTheApp } from '../../../../../../tools/translation-lines.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
const w = /** @type {any} */ (window);
const text = (name) => readFileSync(DATA + '/' + name, 'utf8');
const words = (bookId, chapter, verse, verseEnd = verse) => OriginalText.verses({ bookId, chapter, verse, verseEnd });
let edition;

beforeAll(() => {
  for (const f of readdirSync(DATA)) if (/^(words|strongs)-/.test(f)) new Function('window', text(f))(w);
  edition = inTheApp('orig') && new Function(text('bible-orig.js') + ';return BIBLE_ORIG;')();
});
afterAll(() => { delete w.ORIGINAL_WORDS; delete w.STRONGS; delete w.STRONGS_WHERE; });

describe('the words as shipped, in the middle chapter of a book', () => {
  const some = BIBLE_BOOKS.map(([book, , chapters]) => [book, Math.ceil(chapters / 2)]);

  it.skipIf(!inTheApp('orig'))('its words are the edition’s text, one after another, and a tap on any letter finds its word', () => {
    const wrong = [];
    for (const [book, c] of some.filter((_b, i) => i % 3 === 0)) {   // a third of the books: every letter is asked
      const verses = edition[book][c];
      const read = words(book, c, 1, verses.length);
      verses.forEach((v, i) => {
        let at = 0;
        read[i].words.forEach((x, k) => {
          const from = v.text.indexOf(x.text, at);
          if (from < 0 || from - at > 1 || OriginalText.wordAt(read[i].words, from, v.text) !== k || OriginalText.wordAt(read[i].words, from + x.text.length - 1, v.text) !== k) wrong.push(book + ' ' + c + ':' + v.n);
          at = from + x.text.length;
        });
        if (at !== v.text.length) wrong.push(book + ' ' + c + ':' + v.n + ' end');
      });
    }
    expect(wrong).toEqual([]);
  });

  it('every word has its sound and its grammar, and every number its entry', () => {
    const bad = [];
    for (const [book, c] of some) {
      for (const v of words(book, c, 1, 200)) {
        for (const x of v.words) if (!x.sound || !x.grammar || (x.no && !(x.root && x.entry && Number(x.count) > 0))) bad.push(book + ' ' + c + ':' + v.n + ' ' + x.text);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('where else a word stands', () => {
  it('is every verse that has it, and no other: the list is of these words', () => {
    const wrong = [];
    for (const [book, c] of BIBLE_BOOKS.map(([b, , chapters]) => [b, Math.ceil(chapters / 2)])) {
      const verses = words(book, c, 1, 200), nos = new Set(verses.flatMap((v) => v.words.map((x) => x.no).filter(Boolean)));
      for (const no of nos) {
        const there = OriginalText.places(no).filter(([b, ch]) => b === (book === 'matthew' ? 'matthew-plain' : book) && ch === c).map((p) => p[2]);
        if (String(there) !== String(verses.filter((v) => v.words.some((x) => x.no === no)).map((v) => v.n))) wrong.push(book + ' ' + c + ' ' + no);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('its English there is the King James’s word for it, or one that many of its verses have', () => {
    const share = (t) => ({ love: 0.02, loved: 0.01, immorality: 0.001, sexual: 0.001 })[t] || 0.2;
    expect(OriginalText.putSo(['For God so loved the world', 'You shall love your neighbor', 'the disciple whom He knew'], '(be-)love(-ed).', share)).toEqual([['loved'], ['love'], []]);
    expect(OriginalText.putSo(['Flee sexual immorality.', 'abstain from sexual immorality', 'fornication and wrath'], 'fornication.', (t) => (t === 'fornication' ? 0.001 : share(t))).map((x) => x[0])).toEqual(['sexual', 'sexual', 'fornication']);
    expect(OriginalText.putSo(['a great throng shall return from the north', 'the crowd of the north', 'the assembly'], 'assembly, company.', (t) => ({ north: 0.02, assembly: 0.01 })[t] || 0.2)).toEqual([[], [], ['assembly']]);   // (two verses share a word by chance)
  });
});

it('the word an English one stands for is the one his Bible puts so, whichever way he spells it', () => {
  const kjv = new Function(text('bible-kjv.js') + ';return BIBLE_KJV;')(), textAt = ([b, c, v]) => kjv[b][c].find((x) => x.n === v).text;
  const want = { G: { peace: 'G1515', grace: 'G5485', sin: 'G266', church: 'G1577', word: 'G3056', savior: 'G4990', neighbor: 'G4139', repentance: 'G3341' }, H: { peace: 'H7965', law: 'H8451', spirit: 'H7307', mercy: 'H2617', covenant: 'H1285', commandment: 'H4687', savior: 'H3467', righteousness: 'H6666', priests: 'H3548' } };   // ("commanded(-ment)", "save(-iour)", "right(-eous) (cause, -ly, -ness)")
  for (const [tongue, asked] of Object.entries(want)) expect(Object.fromEntries(Object.keys(asked).map((q) => [q, OriginalText.forEnglish(tongue, q, textAt)[0]]))).toEqual(asked);
  expect([OriginalText.forEnglish('H', 'church', textAt), OriginalText.forEnglish('G', 'the', textAt)]).toEqual([[], []]);
});

describe('a verse, word by word', () => {
  it('Genesis 1:1, from the right: the word, its sound, its English and Strong’s entry', () => {
    const [{ n, words: v }] = words('genesis', 1, 1);
    expect(n).toBe(1);
    expect(v.map((x) => x.sound)).toEqual(['bereshit', 'bara', 'Elohim', 'et', 'hashamayim', 've\'et', 'ha\'aretz']);
    expect(v.map((x) => x.english)).toEqual(['in beginning', 'he created', 'God', '', 'the heavens', 'and', 'the earth']);
    expect(v[1]).toMatchObject({ no: 'H1254', root: 'בָּרָא', said: 'bara', count: '55', grammar: 'Verb, Qal (simple), perfect, third person masculine singular.' });
    expect(v[1].entry).toBe('A primitive root; (absolutely) to create; (qualified) to cut down (a wood), select, feed (as formative processes).');
  });

  it('John 3:16 in Greek, and a run of verses each with its number', () => {
    const v = words('john', 3, 16)[0].words;
    expect(v[2]).toMatchObject({ text: 'ἠγάπησεν', sound: 'ēgapēsen', english: 'loved', no: 'G25', root: 'ἀγαπάω' });
    expect(v[2].entry).toContain('to love (in a social or moral sense)');
    expect(words('john', 3, 16, 18).map((x) => x.n)).toEqual([16, 17, 18]);
  });
});

describe('the word a tap is on, in words that stand elsewhere than in their chapter', () => {
  const at = (v, run, offset = 0) => { const k = OriginalText.wordAt(v, offset, run); return k < 0 ? k : v[k].no; };

  it('words the passage does not have are no word of it: never a guess', () => {
    expect(at(words('john', 3, 16)[0].words, 'ἐν ἀρχῇ')).toBe(-1);
  });
});

describe('the English word a reader holds, in the Hebrew or Greek', () => {
  const held = (book, c, v, before, said, after = '') => { const [its] = words(book, c, v), k = OriginalText.wordFor(its.words, { said, before, after }); return k < 0 ? k : its.words[k].no; };

  it('is found by its own English, by the King James’s word for it, and the second of two alike as the second', () => {
    expect(held('psalms', 23, 1, 'The LORD is my ', 'shepherd', '; I shall not want.')).toBe('H7462');
    expect(held('psalms', 23, 1, 'The LORD is my shepherd; I shall not ', 'want', '.')).toBe('H2637');
    expect(held('john', 3, 16, 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have ', 'everlasting')).toBe('G166');
    const [first, second] = ['In the beginning was the ', 'In the beginning was the Word, and the '].map((before) => OriginalText.wordFor(words('john', 1, 1)[0].words, { said: 'Word', before, after: '' }));
    expect(second).toBeGreaterThan(first);
  });

  it('a word the verse has no other for is none of them', () => { expect(held('psalms', 23, 1, '', 'airplane')).toBe(-1); });
});

describe('putting a book on the page', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  /** The files asked for; `fails` answers the last one with an error. */
  const asked = (fails) => {
    const src = [];
    vi.spyOn(document.head, 'appendChild').mockImplementation((s) => { src.push(s.getAttribute('src')); queueMicrotask(() => (fails && fails.test(s.getAttribute('src')) ? s.onerror() : s.onload())); return s; });
    return src;
  };

  it('says so when a file does not come', async () => {
    const had = w.ORIGINAL_WORDS;
    w.ORIGINAL_WORDS = undefined;
    asked(/words-/);
    await expect(OriginalText.load('ruth').then(() => 'came', () => 'did not')).resolves.toBe('did not');
    w.ORIGINAL_WORDS = had;
  });
});
