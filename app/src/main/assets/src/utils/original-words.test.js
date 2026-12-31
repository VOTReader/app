// @ts-nocheck — reads the shipped data files as text (node:fs)
/* The Hebrew and Greek under every verse as shipped (tools/gen-original-words.py, 2026-12-23). validate-schemas owns the
   verse set of the edition (bible-orig.js); this file holds the words to it, and the reading of them. */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BIBLE_BOOKS } from '../data/canon-books.js';
import { tongueAt, tongueOf } from './book-category.js';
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
afterAll(() => { delete w.ORIGINAL_WORDS; delete w.STRONGS; });

describe('the words as shipped', () => {
  it('a file for each of the 66 books, in Hebrew to Malachi and in Greek from Matthew', () => {
    expect(Object.keys(w.ORIGINAL_WORDS).sort()).toEqual(BIBLE_BOOKS.map((b) => b[0]).sort());
    expect(BIBLE_BOOKS.filter((b) => tongueOf(b[0]) === 'Hebrew')).toHaveLength(39);
    expect(tongueOf('malachi') + tongueOf('matthew-plain') + tongueOf('matthew')).toBe('HebrewGreekGreek');
  });

  it.skipIf(!inTheApp('orig'))('267 verses are named Aramaic: in Ezra, Daniel and Jeremiah 10:11, and not the two that are partly Hebrew', () => {
    const found = {};
    for (const [bookId] of BIBLE_BOOKS) for (const chapter in edition[bookId]) for (const { n: verse } of edition[bookId][chapter]) if (tongueAt({ bookId, chapter, verse }) === 'Aramaic') (found[bookId] ||= []).push(chapter + ':' + verse);
    expect(Object.fromEntries(Object.entries(found).map(([b, v]) => [b, [v.length, v[0], v.at(-1)]]))).toEqual({ ezra: [67, '4:8', '7:26'], jeremiah: [1, '10:11', '10:11'], daniel: [199, '2:5', '7:28'] });
    expect(found.ezra).not.toContain('6:19');
    expect(tongueAt({ bookId: 'genesis', chapter: 31, verse: 47 }) + tongueAt({ bookId: 'daniel', chapter: '2', verse: '4' })).toBe('HebrewHebrew');
    expect(tongueAt({ bookId: 'daniel', chapter: 3 }) + tongueAt({ bookId: 'daniel', chapter: 1 }) + tongueAt({ bookId: 'john', chapter: 5, verse: 6 })).toBe('AramaicHebrewGreek');
    // The dictionary says the same of the words: every verse named so has them, and the word for the king is one.
    const aramaic = (b, c, n) => words(b, c, n)[0].words.filter((x) => /^\(Aramaic\)/.test(x.entry || '')).length;
    expect(aramaic('daniel', 2, 31)).toBeGreaterThan(5);
    expect(aramaic('daniel', 1, 5)).toBe(0);
  });

  it.skipIf(!inTheApp('orig'))('every verse: its words are the edition’s text, one after another, and a tap on any letter finds its word', () => {
    const wrong = [];
    for (const [book, , chapters] of BIBLE_BOOKS) {
      for (let c = 1; c <= chapters; c++) {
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
    for (const t of ['H', 'G']) for (const e of w.STRONGS[t].e.split('\n')) if (/[<>{}\ufffd]|--|&[a-z]+;|\[\]|xlit|lemma|corrected to|LEXEME|;\s*;| [,;.)]/.test(e)) left.push(t + ' ' + e.slice(0, 80));
    expect(left).toEqual([]);
  });

  it('Strong’s words alone: no copyist’s note, no word run into the next', () => {
    const entry = (t, n) => w.STRONGS[t].e.split('\n')[n].split('|');
    expect(entry('G', 3179)[2]).toBe('Or (1 Cor. 13:2) μεθιστάνω; from G3326 (μετά) and G2476 (ἵστημι); to transfer, i.e. carry away, depose or (figuratively) exchange, seduce.');
    expect(entry('H', 1347)[2]).toBe('From H1342 (גָּאָה); the same as H1346 (גַּאֲוָה); arrogance or majesty; by implication, (concretely) ornament.');
    expect(entry('H', 348)[2]).toBe('From H336 (אִי) and H2083 (זְבֻל); Izebel, the wife of king Ahab.');
    expect(entry('H', 7974)[3]).toBe('Salah, Shelah. Compare H7975 (שִׁלֹחַ).');
    expect(entry('H', 7578)[3] + entry('G', 107)[3] + entry('H', 3338)[3]).toBe('trembling.Azor.member.');
    expect(entry('H', 226)[2]).toContain('as a flag, beacon');
    expect(entry('H', 1817)[2]).toContain('the valve of a door');
    expect(entry('H', 1309)[2]).toContain('reward for good news');
    expect(entry('H', 5001)[2]).toContain('to utter as an oracle');
    // "a" or "for" on a word that stands alone in other entries
    const all = w.STRONGS.H.e.split('\n').map((e) => e.split('|').slice(2, 4).join(' ')), count = {};
    for (const x of all.join(' ').match(/[A-Za-z]+/g)) count[x] = (count[x] || 0) + 1;
    const joined = ['flag', 'king', 'door', 'wall', 'tent', 'year', 'spear', 'ship', 'horse', 'river', 'city', 'house', 'garment', 'weapon', 'man', 'woman'].filter((x) => count['a' + x] || count['for' + x]);
    expect(joined).toEqual([]);
  });

  it('a Hebrew word is said with every letter it has', () => {
    const wrong = [];
    for (const [book] of BIBLE_BOOKS.slice(0, 39)) {
      for (const x of w.ORIGINAL_WORDS[book].w.split('\n')) {
        const [text, sound] = x.split('|'), end = text.normalize('NFD').replace(/[\u05be\u05c3]/g, '');
        if (/\u05d1[\u05b0-\u05bb]*$/.test(end) && !/v$/.test(sound)) wrong.push(text + ' ' + sound);      // a soft bet ends it: "Ya'akov"
        if (/\u05d5\u05b9$/.test(end) && !/o$/.test(sound)) wrong.push(text + ' ' + sound);                 // an o ends it: "kemo", not "kemov"
        if (/oo|osha$/.test(sound) && !/\u05e9/.test(end)) wrong.push(text + ' ' + sound);
        if (/^\u05d9[\u05b0-\u05bb]*\u05d4[\u05b0-\u05bb]*\u05d5[\u05b0-\u05bb]*\u05d4$/.test(end) && !/^Yahweh$/.test(sound)) wrong.push(text + ' ' + sound);
      }
    }
    expect(wrong).toEqual([]);
    const said = (b, c, n, english) => words(b, c, n)[0].words.find((x) => x.english === english).sound;
    expect(said('genesis', 25, 26, 'Jacob')).toBe('Ya\'akov');
    expect(said('1kings', 18, 3, 'Obadiah')).toBe('Ovadyahu');
    expect(said('zechariah', 6, 10, 'Tobiah')).toBe('Toviyah');
    expect(said('exodus', 28, 6, 'gold')).toBe('zahav');
    expect(said('numbers', 10, 29, 'to Hobab')).toBe('leChovav');
    expect(said('1kings', 17, 21, 'let it return')).toBe('tashov');                  // a short qamets
    expect(said('2samuel', 18, 16, 'and it turned back')).toBe('vaiyashov');
    expect(said('genesis', 6, 17, 'here I')).toBe('hineni');
  });

  it('“O” stands before the king, as in English', () => {
    expect(words('daniel', 2, 31)[0].words.map((x) => x.english)).toContain('O king');
    const behind = Object.values(w.ORIGINAL_WORDS).flatMap((b) => b.w.split('\n')).filter((x) => / O$/.test(x.split('|')[2]));
    expect(behind).toEqual([]);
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
    // the whole blessing, and no "written from Philippi" after it
    expect(said('2corinthians', 13, 14)).toBe('Ἡ χάρις τοῦ κυρίου Ἰησοῦ Χριστοῦ καὶ ἡ ἀγάπη τοῦ θεοῦ καὶ ἡ κοινωνία τοῦ ἁγίου πνεύματος μετὰ πάντων ὑμῶν. ἀμήν.');
  });

  it.skipIf(!inTheApp('orig'))('has the Received Text’s words, all of them and no others, and its marks where they belong', () => {
    const said = (b, c, n) => edition[b][c][n - 1].text;
    // an article of the other texts, and a stop that went with its word when the order changed
    expect(said('acts', 20, 28)).toMatch(/ἣν περιεποιήσατο διὰ τοῦ ἰδίου αἵματος\.$/);
    expect(said('revelation', 22, 13)).toMatch(/ἀρχὴ καὶ τέλος, ὁ πρῶτος καὶ ὁ ἔσχατος\.$/);
    expect(said('revelation', 21, 8)).toMatch(/ὅ ἐστιν δεύτερος θάνατος\.$/);
    expect(said('matthew-plain', 5, 36)).toMatch(/λευκὴν ἢ μέλαιναν ποιῆσαι\.$/);
    expect(said('matthew-plain', 28, 20)).toMatch(/τοῦ αἰῶνος\. ἀμήν\.$/);
    expect(said('luke', 3, 10)).toMatch(/τί οὖν ποιήσομεν;$/);
    // words the table lacks
    expect(said('luke', 7, 28)).toContain('προφήτης Ἰωάννου τοῦ βαπτιστοῦ οὐδείς ἐστιν');
    expect(said('revelation', 5, 11)).toMatch(/καὶ ἦν ὁ ἀριθμὸς αὐτῶν μυριάδες μυριάδων καὶ χιλιάδες χιλιάδων$/);
    expect(said('mark', 15, 3)).toMatch(/πολλά\. αὐτὸς δὲ οὐδὲν ἀπεκρίνατο\.$/);
    expect(said('revelation', 11, 1)).toContain('ὅμοιος ῥάβδῳ, καὶ ὁ ἄγγελος εἱστήκει, λέγων·');
    expect(said('matthew-plain', 11, 15)).toBe('ὁ ἔχων ὦτα ἀκούειν ἀκουέτω.');
    // words it gives in the older manuscripts' or the other edition's form, or twice
    expect(said('revelation', 13, 18)).toMatch(/καὶ ὁ ἀριθμὸς αὐτοῦ χ̅ξ̅ς᾽\.$/);
    expect(said('james', 2, 18)).toContain('χωρὶς τῶν ἔργων σου');
    expect(said('luke', 2, 22)).toContain('τοῦ καθαρισμοῦ αὐτῆς');
    expect(said('2peter', 2, 2)).toContain('ταῖς ἀπωλείαις');
    expect(said('1john', 2, 23)).toContain('ὁ ὁμολογῶν τὸν υἱὸν καὶ τὸν πατέρα ἔχει');
    // a word or a form that is only like the Received Text's, where the NKJV beside it has the other
    expect(said('1john', 1, 4)).toContain('ἡ χαρὰ ὑμῶν ᾖ πεπληρωμένη');
    expect(said('1peter', 2, 21)).toContain('ἡμῖν ὑπολιμπάνων ὑπογραμμὸν');
    expect(said('mark', 13, 9)).toContain('βασιλέων ἀχθήσεσθε ἕνεκεν ἐμοῦ');
    expect(said('luke', 13, 15)).toContain('ὑποκριτά, ἕκαστος');
    expect(said('john', 16, 33)).toContain('θλῖψιν ἕξετε·');
    expect(said('hebrews', 12, 7)).toMatch(/^εἰ παιδείαν/);
    expect(said('acts', 27, 14)).toMatch(/Εὐροκλύδων\.$/);
    expect(said('matthew-plain', 1, 7)).toMatch(/Ἀσά·$/);
    expect(said('acts', 19, 40)).toContain('περὶ οὗ δυνησόμεθα');
    expect(said('revelation', 10, 6)).toMatch(/ὅτι χρόνος οὐκ ἔσται ἔτι,$/);
    expect(said('revelation', 15, 2)).toContain('ἐκ τοῦ χαράγματος αὐτοῦ ἐκ τοῦ ἀριθμοῦ');
    const card = (b, c, n, text) => words(b, c, n)[0].words.find((x) => x.text.replace(/[.,;·]$/, '') === text);
    expect(card('1john', 1, 4, 'ὑμῶν')).toMatchObject({ sound: 'humōn', english: 'of you' });
    expect(card('john', 16, 33, 'ἕξετε')).toMatchObject({ sound: 'hexete', english: 'you will have;' });
    // no question where the Received Text asks none
    for (const v of [said('matthew-plain', 11, 23), said('luke', 10, 15)]) expect(v).toContain('ὑψωθεῖσα, ἕως ᾅδου');
    expect(card('luke', 10, 15, 'ὑψωθεῖσα').english).toBe('having been exalted');
    // no article is left hanging, and no verse has its last stop inside
    const hanging = [], inside = [];
    for (const [book] of BIBLE_BOOKS.slice(39)) {
      for (const c in edition[book]) {
        for (const v of edition[book][c]) {
          if (/ (ὁ|ἡ|τὸ|τοῦ|τῆς|τῷ|τῇ|τὸν|τὴν|οἱ|αἱ|τὰ|τῶν|τοῖς|ταῖς|τοὺς|τὰς)([.,;·]|$)/.test(v.text)) hanging.push(`${book} ${c}:${v.n}`);
          if (/[.;] \S+( \S+)?$/.test(v.text) && !/[.,;·]$/.test(v.text)) inside.push(`${book} ${c}:${v.n} ${v.text.slice(-40)}`);
        }
      }
    }
    expect(hanging).toEqual([]);
    expect(inside).toEqual([]);
  });

  it('the study’s Matthew reads the plain Gospel’s words; a word Strong gives no number has only its grammar', () => {
    expect(words('matthew', 5, 3)[0].words[0].text).toBe('Μακάριοι');
    const him = words('genesis', 4, 15)[0].words.find((x) => !x.no);
    expect(him).toMatchObject({ english: 'to him', no: '' });
    expect(him.entry).toBeUndefined();
    expect(him.grammar).toContain('with “him, his”');
  });
});

describe('the word a tap is on, in words that stand elsewhere than in their chapter', () => {
  const at = (v, run, offset = 0) => { const k = OriginalText.wordAt(v, offset, run); return k < 0 ? k : v[k].no; };

  it('a few words of a verse, from the place they have in it', () => {
    const v = words('john', 3, 16)[0].words;
    expect(at(v, 'ἠγάπησεν ὁ θεὸς τὸν κόσμον')).toBe('G25');
    expect(at(v, 'ἠγάπησεν ὁ θεὸς τὸν κόσμον', 'ἠγάπησεν ὁ θεὸς τὸν κόσμον'.length)).toBe('G2889');   // the end of a word is that word
    expect(at(v, 'γάπησεν ὁ')).toBe('G25');                                                            // a mark that begins inside a word
  });

  it('a passage of several verses, and Hebrew without its points', () => {
    const v = words('john', 3, 16, 18).flatMap((x) => x.words);
    expect(v[OriginalText.wordAt(v, 0, 'κέκριται')].text).toContain('κέκριται');
    expect(at(words('zechariah', 6, 11)[0].words, 'יהושע', 2)).toBe('H3091');
  });

  it('words the passage does not have are no word of it: never a guess', () => {
    expect(at(words('john', 3, 16)[0].words, 'ἐν ἀρχῇ')).toBe(-1);
  });

  it('Strong’s entry by its number: null for one he skips, undefined until its dictionary is here', () => {
    expect(OriginalText.entry('G5368')).toMatchObject({ no: 'G5368', root: 'φιλέω' });
    expect(OriginalText.entry('G3203')).toBeNull();
    const had = w.STRONGS; w.STRONGS = undefined;
    expect(OriginalText.entry('G25')).toBeUndefined();
    w.STRONGS = had;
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
    await expect(OriginalText.load('ruth').then(() => 'came', () => 'did not')).resolves.toBe('did not');
    w.ORIGINAL_WORDS = had;
  });
});
