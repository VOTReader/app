// @ts-nocheck — reads the shipped data files as text (node:fs)
/* The Hebrew and Greek under every verse as shipped (tools/gen-original-words.py, 2026-12-23). validate-schemas owns the
   verse set of the edition (bible-orig.js); this file holds the words to it, and the reading of them. */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BIBLE_BOOKS } from '../data/canon-books.js';
import { tongueOf } from './book-category.js';
import { OriginalText } from './original-words.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
const w = /** @type {any} */ (window);
const text = (name) => readFileSync(DATA + '/' + name, 'utf8');
const words = (bookId, chapter, verse, verseEnd = verse) => OriginalText.verses({ bookId, chapter, verse, verseEnd });
let edition;

beforeAll(() => {
  for (const f of readdirSync(DATA)) if (/^(words|strongs)-/.test(f)) new Function('window', text(f))(w);
  edition = new Function(text('bible-orig.js') + ';return BIBLE_ORIG;')();
});
afterAll(() => { delete w.ORIGINAL_WORDS; delete w.STRONGS; });

describe('the words as shipped', () => {
  it('a file for each of the 66 books, in Hebrew to Malachi and in Greek from Matthew', () => {
    expect(Object.keys(w.ORIGINAL_WORDS).sort()).toEqual(BIBLE_BOOKS.map((b) => b[0]).sort());
    expect(BIBLE_BOOKS.filter((b) => tongueOf(b[0]) === 'Hebrew')).toHaveLength(39);
    expect(tongueOf('malachi') + tongueOf('matthew-plain') + tongueOf('matthew')).toBe('HebrewGreekGreek');
  });

  it('every verse: its words are the edition’s text, one after another, and a tap on any letter finds its word', () => {
    const wrong = [];
    for (const [book, , chapters] of BIBLE_BOOKS) {
      for (let c = 1; c <= chapters; c++) {
        const verses = edition[book][c];
        const read = words(book, c, 1, verses.length);
        verses.forEach((v, i) => {
          let at = 0;
          read[i].words.forEach((x, k) => {
            const from = v.text.indexOf(x.text, at);
            if (from < 0 || from - at > 1 || OriginalText.wordAt(read[i].words, from) !== k || OriginalText.wordAt(read[i].words, from + x.text.length - 1) !== k) wrong.push(book + ' ' + c + ':' + v.n);
            at = from + x.text.length;
          });
          if (at !== v.text.length) wrong.push(book + ' ' + c + ':' + v.n + ' end');
        });
      }
    }
    expect(wrong).toEqual([]);
  });

  it('every word has its sound and its grammar, and every number its entry', () => {
    const bad = [];
    for (const [book, , chapters] of BIBLE_BOOKS) {
      for (let c = 1; c <= chapters; c++) {
        for (const v of words(book, c, 1, 200)) {
          for (const x of v.words) if (!x.sound || !/^[A-Z][^|]*\.$/.test(x.grammar) || (x.no && !(x.root && x.entry && Number(x.count) > 0))) bad.push(book + ' ' + c + ':' + v.n + ' ' + x.text);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('no mark of the sources is left in what a reader sees', () => {
    const left = [];
    for (const [id, book] of Object.entries(w.ORIGINAL_WORDS)) for (const x of book.w.split('\n')) if (/[<>{}¿/\\]/.test(x)) left.push(id + ' ' + x);
    for (const t of ['H', 'G']) for (const e of w.STRONGS[t].e.split('\n')) if (/[<>{}]|--|&[a-z]+;|\[\]/.test(e)) left.push(t + ' ' + e.slice(0, 80));
    expect(left).toEqual([]);
  });
});

describe('a verse, word by word', () => {
  it('Genesis 1:1, from the right: the word, its sound, its English and Strong’s entry', () => {
    const [{ n, words: v }] = words('genesis', 1, 1);
    expect(n).toBe(1);
    expect(v.map((x) => x.sound)).toEqual(['bereshit', 'bara', 'Elohim', 'et', 'hashamayim', 've\'et', 'ha\'aretz']);
    expect(v.map((x) => x.english)).toEqual(['in beginning', 'he created', 'God', '', 'the heavens', 'and', 'the earth']);
    expect(v[1]).toMatchObject({ no: 'H1254', root: 'בָּרָא', said: 'baw-raw\'', count: '55', grammar: 'Verb, Qal (simple), perfect, third person masculine singular.' });
    expect(v[1].entry).toBe('A primitive root; (absolutely) to create; (qualified) to cut down (a wood), select, feed (as formative processes).');
  });

  it('John 3:16 in Greek, and a run of verses each with its number', () => {
    const v = words('john', 3, 16)[0].words;
    expect(v[2]).toMatchObject({ text: 'ἠγάπησεν', sound: 'ēgapēsen', english: 'loved', no: 'G25', root: 'ἀγαπάω' });
    expect(v[2].entry).toContain('to love (in a social or moral sense)');
    expect(words('john', 3, 16, 18).map((x) => x.n)).toEqual([16, 17, 18]);
  });

  it('is the Received Text the NKJV and KJV translate, at their numbers', () => {
    const said = (b, c, n) => words(b, c, n)[0].words.map((x) => x.text).join(' ');
    expect(said('acts', 8, 37)).toContain('πιστεύω τὸν υἱὸν τοῦ θεοῦ');
    expect(said('1john', 5, 7)).toContain('ὁ πατήρ');
    expect(said('1timothy', 3, 16)).toContain('θεὸς ἐφανερώθη ἐν σαρκί');
    expect(said('psalms', 3, 1)).toMatch(/^מִזְמוֹר לְדָוִד/);       // a title is part of verse 1, as in the KJV
    expect(said('2corinthians', 13, 14)).toMatch(/ἀμήν$/);             // no "written from Philippi" after it
  });

  it('the study’s Matthew reads the plain Gospel’s words; a word Strong gives no number has only its grammar', () => {
    expect(words('matthew', 5, 3)[0].words[0].text).toBe('Μακάριοι');
    const him = words('genesis', 4, 15)[0].words.find((x) => !x.no);
    expect(him).toMatchObject({ english: 'to him', no: '', entry: undefined });
    expect(him.grammar).toContain('with “him, his”');
  });
});

describe('putting a book on the page', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  /** The files asked for; `fails` answers the last one with an error. */
  const asked = (fails) => {
    const src = [];
    vi.spyOn(document.head, 'appendChild').mockImplementation((s) => { src.push(s.getAttribute('src')); queueMicrotask(() => (fails && fails.test(s.getAttribute('src')) ? s.onerror() : s.onload())); return s; });
    return src;
  };

  it('asks for the book’s words and its tongue’s dictionary, and not again once they are there', async () => {
    const had = [w.ORIGINAL_WORDS, w.STRONGS];
    w.ORIGINAL_WORDS = undefined; w.STRONGS = undefined;
    const src = asked();
    expect(words('ruth', 1, 1)).toEqual([]);
    await OriginalText.load('ruth');
    await OriginalText.load('matthew');
    expect(src).toEqual(['src/data/words-ruth.js', 'src/data/strongs-hebrew.js', 'src/data/words-matthew-plain.js', 'src/data/strongs-greek.js']);
    [w.ORIGINAL_WORDS, w.STRONGS] = had;
    await OriginalText.load('ruth');
    expect(src).toHaveLength(4);
  });

  it('says so when a file does not come', async () => {
    const had = w.ORIGINAL_WORDS;
    w.ORIGINAL_WORDS = undefined;
    asked(/words-/);
    await expect(OriginalText.load('ruth')).rejects.toBeTruthy();
    w.ORIGINAL_WORDS = had;
  });
});
