/* References and passage names as readers type them, read against the app's own
   tables (search-data.js), from the search audit's query sets (2026-09-27). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { parseReference } from './ref-parser.js';
import { readReference } from './ref-edge.js';

let prev;
beforeAll(async () => {
  prev = window.VotSearchData;
  await import('./search-tables.fixture.js');   // sets window.VotSearchData
});
afterAll(() => { window.VotSearchData = prev; });

/** @param {string} q @param {string} [corpus] */
const at = (q, corpus) => {
  const p = /** @type {any} */ (parseReference(q, { corpus: corpus || 'all' })) || {};
  return (p.kind === 'named-passage' || p.kind === 'ref-bible') ? p.bookId + ' ' + p.chapter + (p.verseStart ? ':' + p.verseStart : '') : p.kind;
};

describe('passage names as readers type them', () => {
  it('with "the", with or without an apostrophe (either kind), a number in digits', () => {
    expect(at('the lord\u2019s prayer')).toBe('matthew 6:9');
    expect(at('lord\u2019s prayer')).toBe('matthew 6:9');
    expect(at('the beatitudes')).toBe('matthew 5:3');
    expect(at('the ten commandments')).toBe('exodus 20:1');
    expect(at('10 commandments')).toBe('exodus 20:1');
    expect(at('noah\u2019s ark')).toBe('genesis 6');
    expect(at('the good samaritan')).toBe(at('good samaritan'));
    expect(at('parable of the prodigal son')).toBe('luke 15:11');
    expect(at('the sermon on the mount')).toBe('matthew 5');
    expect(at('fruits of the spirit')).toBe('galatians 5:22');
    // the app's own headings until 12-25: a reader who remembers one still finds the place
    expect(at('the gerasene demoniac')).toBe('mark 5:1');
    expect(at('mordecai\u2019s decree')).toBe('esther 8');
    expect(at('daniel in the lion\u2019s den')).toBe('daniel 6');
    expect(at('four horsemen of the apocalypse')).toBe('revelation 6:1');
    expect(at('whole armour of god')).toBe('ephesians 6:10');
  });

  it('a contraction, a round number and an old "ye" are read alike in the name and in what is typed', () => {
    // the engine spells a typed one out before it looks: the names were not, and these five opened nothing
    for (const q of ["don't go to bed angry", 'dont go to bed angry', 'do not go to bed angry']) expect(at(q)).toBe('ephesians 4:26');
    for (const q of ["gideon's 300 men", 'gideon’s three hundred men']) expect(at(q)).toBe('judges 7');
    expect(at('judge not that you be not judged')).toBe('matthew 7:1');
  });

  it('a chapter typed is that chapter, not the passage a key of the same words names', () => {
    expect(at('Isaiah 7')).toBe('isaiah 7');   // the key "isaiah 7" named verse 14
    expect(at('Isaiah 9')).toBe('isaiah 9');
    expect(at('Psalm 23')).toBe('psalms 23');
    expect(/** @type {any} */ (parseReference('Psalm 23')).kind).toBe('ref-bible');
  });

  it('a passage name that begins with a book\u2019s name is still the passage', () => {
    expect(/** @type {any} */ (parseReference('mark of the beast')).kind).toBe('named-passage');
  });

  it('a name of three words or more is known in any order and any of their forms', () => {
    expect(at('solomon cut baby in half')).toBe('1kings 3:16');
    expect(at('the walls of jericho falling')).toBe('joshua 6');
    expect(at('donkey talking')).toBe('text');
  });
  it('a story told in a sentence, in any tense (12-25)', () => {
    expect(at('jesus feeds the four thousand')).toBe('matthew 15:32');
    expect(at('david kills goliath')).toBe('1samuel 17');
    expect(at('david killed goliath')).toBe('1samuel 17');
    expect(at('when jesus was born')).toBe('luke 2:1');
    expect(at('the good samaritan story')).toBe('luke 10:25');
    expect(at('moses parted the red sea')).toBe('exodus 14');
  });
  it('His name as the letters write it opens what the Bible\u2019s printed name does (12-25)', () => {
    for (const name of ['yahushua', 'YahuShua', 'yeshua', 'yahshua']) expect(at(name + ' walks on water')).toBe('matthew 14:22');
    expect(at('yahushua\u2019s baptism')).toBe('matthew 3:13');
    expect(at('yahushua\u2019s mercy')).toBe('text');
    expect(at('baptism of yahushua')).toBe('matthew 3:13');
    expect(at('birth of the messiah')).toBe('luke 2:1');
    expect(at('yahuwah is my shepherd')).toBe('psalms 23');
    expect(at('yahushua')).toBe('text');
  });
  it('a story by its two words, the shortest first try (12-25)', () => {
    expect(at('moses red sea')).toBe('exodus 14');
    expect(at('peter denial')).toBe('matthew 26:69');
    expect(at('lot wife')).toBe('genesis 19:15');
    expect(at('water wine')).toBe('john 2:1');
    expect(at('gideon three hundred')).toBe('judges 7');
  });
  it('words that only resemble a name stay words', () => {
    expect(at('the')).toBe('text');
    expect(at('our fathers')).toBe('text');
    expect(at('the lord\u2019s prayer', 'volumes')).toBe('text');
  });
});

/** @param {string} q */
const letter = (q) => {
  const p = /** @type {any} */ (parseReference(q, { corpus: 'volumes' })) || {};
  return p.kind === 'ref-letter' ? (p.anyVolume ? 'any' : p.volumeId) + ' ' + p.letterNum : p.kind;
};

describe('letters as readers name them', () => {
  it('a volume and a letter, with punctuation, words for numbers, either way round', () => {
    expect(letter('Volume Seven, Letter 55')).toBe('v7 55');
    expect(letter('Vol. 7 Letter 55')).toBe('v7 55');
    expect(letter('v7 55')).toBe('v7 55');
    expect(letter('v7:55')).toBe('v7 55');
    expect(letter('volume 7 #55')).toBe('v7 55');
    expect(letter('Volume 2, Letter 13')).toBe('v2 13');
    expect(letter('letter 55 volume 7')).toBe('v7 55');
    expect(letter('letter 55 of volume seven')).toBe('v7 55');
    expect(letter('Volume Three Letter Twenty Two')).toBe('v3 22');
    expect(letter('Volume Three Letter Twenty-Two')).toBe('v3 22');
    expect(letter('v7 preface')).toBe('v7 0');
    expect(letter('V2L5')).toBe('v2 5');
  });
  it('a book without a preface promises none: its Introduction is an entry, found by its words', () => {
    for (const q of ['the blessed introduction', 'holy days introduction', 'volume two preface']) expect(parseReference(q).kind, q).toBe('text');
    for (const q of ['volume one introduction', 'little flock preface']) expect(parseReference(q), q).toMatchObject({ kind: 'ref-letter', isPreface: true });
  });

  it('a collection named in words, with or without "letter", a curly apostrophe or not', () => {
    expect(letter('Timothy letter 3')).toBe('timothy 3');
    expect(letter('little flock letter 2')).toBe('flock 2');
    expect(letter('Lord’s Little Flock 2')).toBe('flock 2');
    expect(letter('Rebuke letter 1')).toBe('rebuke 1');
    expect(letter('The Lord’s Rebuke 1')).toBe('rebuke 1');
    expect(letter('blessed letter 4')).toBe('blessed 4');
  });

  /* "the blessed one", "rebuke one", "flock two" read as letters only, and no text was searched (sweep 2026-10-14
     v102). A number in words with no "letter" before it is a letter and words too; "letter" or digits, a letter. */
  it('a collection and a number in words, no "letter": a letter, and its words searched too', () => {
    const kind = (/** @type {string} */ q) => { const p = /** @type {any} */ (parseReference(q, { corpus: 'all' })) || {}; return p.kind + (p.alsoText ? ' +text' : ''); };
    expect(kind('the blessed one')).toBe('ref-letter +text');
    expect(kind('rebuke one')).toBe('ref-letter +text');
    expect(kind('flock two')).toBe('ref-letter +text');
    expect(kind('blessed letter one')).toBe('ref-letter');
    expect(kind('the blessed 1')).toBe('ref-letter');
    expect(kind('Rebuke letter 1')).toBe('ref-letter');
  });

  it('Words To Live By with its part, or without it (Part One’s)', () => {
    expect(letter('WTLB 95')).toBe('wtlb1 95');
    expect(letter('WTLB Part One 95')).toBe('wtlb1 95');
    expect(letter('words to live by 95')).toBe('wtlb1 95');   // read Part Two: [12one two] took the space
    expect(letter('words to live by part two 12')).toBe('wtlb2 12');
    expect(letter('wtlb 1:45')).toBe('wtlb1 45');
    expect(letter('WTLB 2 12')).toBe('wtlb2 12');
  });

  it('a letter alone is every collection’s letter of that number', () => {
    expect(letter('letter 55')).toBe('any 55');
    expect(letter('letter five')).toBe('any 5');
  });

  it('words that begin like a reference stay words', () => {
    expect(letter('very good')).toBe('text');
    expect(letter('blessed are the meek')).toBe('text');
    expect(letter('vol 7')).toBe('text');
  });
});

describe('Bible references as readers type them', () => {
  it('a book misspelled, or begun and not finished, before a chapter', () => {
    expect(at('philipians 4:13')).toBe('philippians 4:13');
    expect(at('Philippines 4:13')).toBe('philippians 4:13');
    expect(at('Galations 5:22')).toBe('galatians 5:22');
    expect(at('ecclesiastics 3:1')).toBe('ecclesiastes 3:1');
    expect(at('eccles 3:1')).toBe('ecclesiastes 3:1');
    expect(at('Duet 6:4')).toBe('deuteronomy 6:4');
    expect(at('Matthews 6:33')).toBe('matthew 6:33');
    expect(at('Proverb 3:5')).toBe('proverbs 3:5');
    expect(at('Isaih 53')).toBe('isaiah 53');
    expect(at('Jerimiah 29:11')).toBe('jeremiah 29:11');
    expect(at('Habbakuk 2:4')).toBe('habakkuk 2:4');
    expect(at('Zach 4:6')).toBe('zechariah 4:6');
    expect(at('Jam 4:7')).toBe('james 4:7');
    expect(at('1 thes 4:16')).toBe('1thessalonians 4:16');
    expect(at('jhon 3:16')).toBe('john 3:16');
  });
  it('a book spelled as it is heard, and the key beside the colon (2026-12-25)', () => {
    expect(at('filipians 4 13')).toBe('philippians 4:13');
    expect(at('collosions 3:2')).toBe('colossians 3:2');
    expect(at('efesians 6:12')).toBe('ephesians 6:12');
    expect(at('1 thesselonians 4:16')).toBe('1thessalonians 4:16');
    expect(at('gen 1;1')).toBe('genesis 1:1');
    for (const words of ['silence 4', 'servant 53', 'galilee 3', 'covenant 12']) expect([words, parseReference(words).kind]).toEqual([words, 'text']);
  });

  it('ordinals, "chapter" and "verse", a translation’s name, a verse list, a pasted dash', () => {
    expect(at('1st cor 13')).toBe('1corinthians 13');
    expect(at('2nd tim 3:16')).toBe('2timothy 3:16');
    expect(at('John chapter 3')).toBe('john 3');
    expect(at('John 3 verse 16')).toBe('john 3:16');
    expect(at('John 3:16 KJV')).toBe('john 3:16');
    expect(at('John 3:16 (NKJV)')).toBe('john 3:16');
    expect(/** @type {any} */ (parseReference('John 3:16,17'))).toMatchObject({ chapter: 3, verseStart: 16, verseEnd: 17 });
    // a comma for the colon, as much of the world writes it; with the next number it is two chapters
    for (const [q, verseStart, verseEnd] of /** @type {[string, number, number?][]} */ ([['John 3, 16', 16], ['Juan 3,16', 16], ['1 John 4, 8', 8], ['Romans 8, 28-30', 28, 30]])) {
      const r = /** @type {any} */ (parseReference(q));
      expect([q, r.chapterEnd, r.verseStart, r.verseEnd]).toEqual([q, undefined, verseStart, verseEnd]);
    }
    expect(/** @type {any} */ (parseReference('Romans 8, 9'))).toMatchObject({ chapter: 8, chapterEnd: 9 });
    expect(/** @type {any} */ (parseReference('Psalm 23:1–6'))).toMatchObject({ bookId: 'psalms', chapter: 23, verseStart: 1, verseEnd: 6 });
  });

  it('a word that is only near a book name stays a word', () => {
    expect(at('day 7')).toBe('text');
    expect(at('son 3')).toBe('text');
    expect(at('rome')).toBe('text');
    expect(at('vol 7', 'scriptures')).toBe('text');
  });
});

describe('Spanish book names (Reina-Valera 1960, es1)', () => {
  it('a reference typed in Spanish opens the verse, accents or not', () => {
    expect(at('Juan 3:16')).toBe('john 3:16');
    expect(at('Salmos 23')).toBe('psalms 23');
    expect(at('Salmo 23:1')).toBe('psalms 23:1');
    expect(at('Génesis 1:1')).toBe('genesis 1:1');
    expect(at('Isaías 53:5')).toBe('isaiah 53:5');
    expect(at('isaias 53:5')).toBe('isaiah 53:5');
    expect(at('Éxodo 20')).toBe('exodus 20');
    expect(at('Mateo 5:3')).toBe('matthew 5:3');
    expect(at('Hechos 2:38')).toBe('acts 2:38');
    expect(at('1 Corintios 13:4')).toBe('1corinthians 13:4');
    expect(at('1 Juan 4:8')).toBe('1john 4:8');
    expect(at('Apocalipsis 21:4')).toBe('revelation 21:4');
    expect(at('Cantar de los Cantares 2:1')).toBe('songofsolomon 2:1');
    expect(at('Santiago 1:5')).toBe('james 1:5');
  });

  it('Judas, Jonas and Lucas are books only before a chapter: alone they are the names in the English text', () => {
    expect(at('Lucas 2:10')).toBe('luke 2:10');
    expect(at('Jonas 1')).toBe('jonah 1');
    expect(at('Judas 3')).toBe('jude 1:3');
    expect(at('judas')).toBe('text');
    expect(at('jonas')).toBe('text');   // "the sign of the prophet Jonas" (Matthew 12:39)
    expect(at('lucas')).toBe('text');   // Philemon 24
  });

  it('the Reina-Valera abbreviations open their books before a chapter (i18n-text-n3)', () => {
    const want = { 'Sant 1:5': 'james 1:5', 'Stg 1:5': 'james 1:5', 'Hch 2:38': 'acts 2:38', 'Hech 2:38': 'acts 2:38',
      'Jue 6': 'judges 6', 'Rt 1:16': 'ruth 1:16', '1 R 18': '1kings 18', '2 Re 2': '2kings 2', '1 Cr 16': '1chronicles 16',
      'Esd 7:10': 'ezra 7:10', 'Sal 23:1': 'psalms 23:1', 'Ecl 3:1': 'ecclesiastes 3:1', 'Cnt 2:1': 'songofsolomon 2:1',
      'Lm 3:22': 'lamentations 3:22', 'Os 6:6': 'hosea 6:6', 'Abd 15': 'obadiah 1:15', 'Miq 6:8': 'micah 6:8',
      'Sof 3:17': 'zephaniah 3:17', 'Zac 4:6': 'zechariah 4:6', 'Lc 2:10': 'luke 2:10', 'Luc 2:10': 'luke 2:10',
      'Ef 2:8': 'ephesians 2:8', 'Efe 2:8': 'ephesians 2:8', 'Fil 4:13': 'philippians 4:13', 'Flp 4:13': 'philippians 4:13',
      '1 Tes 4:16': '1thessalonians 4:16', 'Flm 6': 'philemon 1:6', 'Ap 21:4': 'revelation 21:4' };
    for (const [q, w] of Object.entries(want)) expect([q, at(q)]).toEqual([q, w]);
  });

  it('an abbreviation alone stays a word search, and one English already owns keeps its English book in an English edition', () => {
    for (const q of ['sal', 'os', 'ap', 'fil', 'sant', 'luc']) expect([q, at(q)]).toEqual([q, 'text']);
    // in an English edition; the Spanish one reads them as Ezequiel and Marcos (spanish-edition.test.js)
    expect(at('Ez 36:26')).toBe('ezra 36:26');   // English "Ez" is Ezra
    expect(at('Mc 6:8')).toBe('micah 6:8');      // English "Mc" is Micah
  });

  it('never a near miss: an English slip keeps its English book', () => {
    expect(at('judgs 3')).toBe('judges 3');       // one edit from "judas" too
    expect(at('deuter 3')).toBe('deuteronomy 3'); // two from "ester"
  });

  // Every other month listed the letters of its date: "March 7, 2010" opened Mark 7, and "June 6, 2011" said "There is no Jude 6".
  it('a month is no slip of a book', () => {
    for (const q of ['march 7 2010', 'March 7, 2010', 'march 2010', 'march 28', 'june 6 2011', 'June 2011', 'june 6', 'may 5 2011', 'july 5 2010']) expect([q, at(q)]).toEqual([q, 'text']);
    expect(at('Mar 7:20')).toBe('mark 7:20');
    expect(at('Marh 7:20')).toBe('mark 7:20');
    expect(at('Jud 6')).toBe('jude 1:6');
  });
});

describe('a book named with its saint (reading2-3)', () => {
  it('St. John is John, not 1 John', () => {
    expect(at('St. John 3:16')).toBe('john 3:16');
    expect(at('st john 3:16')).toBe('john 3:16');
    expect(at('Saint John 3:16')).toBe('john 3:16');
    expect(at('St. Matthew 5:3')).toBe('matthew 5:3');
    expect(at('St Mark 1:1')).toBe('mark 1:1');
  });
  it('a saint that names no book keeps its old reading, and the numbered books are untouched', () => {
    expect(at('St Peter 1:3')).toBe('1peter 1:3');
    expect(at('1 John 3:16')).toBe('1john 3:16');
    expect(at('1st John 3:16')).toBe('1john 3:16');
    expect(at('St. John')).toBe('text');
  });
});

// "The 23rd psalm" searched its words, and 1 Chronicles 24:18 ("the twenty-third to Delaiah") led.
describe('a psalm, a chapter or a numbered book said by its place', () => {
  const said = (/** @type {string} */ q) => { const r = /** @type {any} */ (readReference(q, { corpus: 'all' })); return r.chapter ? r.bookId + ' ' + r.chapter + (r.verseStart ? ':' + r.verseStart : '') : r.bookId || r.kind; };
  it('is that psalm, chapter or book', () => {
    for (const q of ['23rd psalm', 'the 23rd psalm', 'twenty third psalm', 'The Twenty-Third Psalm', 'the 23rd psalm of david', 'what does the 23rd psalm say']) expect([q, said(q)]).toEqual([q, 'psalms 23']);
    expect(said('one hundred nineteenth psalm')).toBe('psalms 119');
    expect(said('the hundred and third psalm')).toBe('psalms 103');
    expect(said('the hundredth psalm')).toBe('psalms 100');
    expect(said('fiftieth psalm')).toBe('psalms 50');
    expect(said('53rd chapter of isaiah')).toBe('isaiah 53');
    expect(said('chapter fifty three of isaiah')).toBe('isaiah 53');
    expect(said('thirteenth chapter of first corinthians')).toBe('1corinthians 13');
    expect(said('third chapter of john 16th verse')).toBe('john 3:16');
    expect(said('the second book of samuel')).toBe('2samuel');
    expect(said('first letter of john chapter 4')).toBe('1john 4');
  });
  it('and other words with an order word in them stay words', () => {
    for (const q of ['the second coming', 'the third day', 'first fruits', 'second chapter', 'the first and the last', 'seventh day sabbath', 'first letter', 'the second death']) expect([q, said(q)]).toEqual([q, 'text']);
  });
});

// "One Corinthians 13:4" said aloud opened 2 Corinthians 13:4 (a slip's nearest name), and "two ..." and "three ..." found nothing.
describe('the books as readers shorten or say them', () => {
  const opens = (/** @type {string} */ q) => { const r = /** @type {any} */ (readReference(q, { corpus: 'all' })); return r.chapter ? r.bookId + ' ' + r.chapter + (r.verseStart ? ':' + r.verseStart : '') : r.bookId || r.kind; };
  it('a numbered book with its number in words', () => {
    for (const [q, id] of [['one', '1'], ['two', '2']]) for (const b of ['Samuel', 'Kings', 'Chronicles', 'Corinthians', 'Thessalonians', 'Timothy', 'Peter', 'John']) expect([q, b, opens(q + ' ' + b + ' 1:3')]).toEqual([q, b, id + b.toLowerCase() + ' 1:3']);
    expect(opens('three john 1:3')).toBe('3john 1:3');
    expect(opens('two cor 5 17')).toBe('2corinthians 5:17');
    expect(opens('One Peter')).toBe('1peter');
    for (const q of ['one thing', 'two or three', 'three days', 'one flesh']) expect([q, opens(q)]).toEqual([q, 'text']);
  });
  it('the short forms of the study Bibles', () => {
    const forms = { 'Jgs 4:4': 'judges 4:4', '1 Sm 16:7': '1samuel 16:7', '2Sm 7:12': '2samuel 7:12', '1 Ch 29:11': '1chronicles 29:11', '2 ch 7 14': '2chronicles 7:14', 'Pslm 23:1': 'psalms 23:1', 'Philem': 'philemon', 'Philem 1:6': 'philemon 1:6', '1 Thes 5:17': '1thessalonians 5:17', '1 Jhn 4:8': '1john 4:8',
      'Acts of the Apostles 2:38': 'acts 2:38', 'The Acts of the Apostles': 'acts', 'The Revelation 1:3': 'revelation 1:3', 'Eccles': 'ecclesiastes' };
    for (const [q, at] of Object.entries(forms)) expect([q, opens(q)]).toEqual([q, at]);
  });
  it('"ch" is a chapter after a book\u2019s name only', () => {
    expect(opens('John ch 3')).toBe('john 3');
    expect(opens('1 john ch. 3')).toBe('1john 3');
    expect(opens('ch 3 john')).toBe('john 3');   // it was 3 John
    expect(opens('chapter 13 1 corinthians')).toBe('1corinthians 13');
  });
  it('any of the app\u2019s own editions named after the verse', () => {
    for (const e of ['NKJV', 'KJV', 'BSB', 'WEB', 'NET', 'HNV', 'GNV', 'ASV', 'LSV', 'YLT', 'EBR', 'RVR', 'NKJV-R', '(KJV-R)']) expect([e, opens('John 3:16 ' + e)]).toEqual([e, 'john 3:16']);
  });
  it('a place with what readers put round it: a plural, a mark at its end, a part of a verse, no space', () => {
    const forms = { '23rd psalms': 'psalms 23', 'the 23rd psalm, KJV': 'psalms 23', 'what is the 23rd psalm?': 'psalms 23', 'Psalm number 23': 'psalms 23', 'psalm 23, kjv': 'psalms 23', 'what does John 3:16 say?': 'john 3:16',
      'John 3:16f': 'john 3:16', 'John 3:16ff': 'john 3:16', 'John 3:16a': 'john 3:16', '1 john1:9': '1john 1:9', 'S of S 2:4': 'songofsolomon 2:4', 'John 3:16 RVR1960': 'john 3:16', 'juan 3:16 RVR 60': 'john 3:16', 'Hechos de los Apóstoles 2:38': 'acts 2:38' };
    for (const [q, at] of Object.entries(forms)) expect([q, opens(q)]).toEqual([q, at]);
    for (const [q, r] of /** @type {[string, any][]} */ ([['Matthew 5, 6, 7', { chapter: 5, chapterEnd: 7 }], ['John 3:16, 17, 18', { chapter: 3, verseStart: 16, verseEnd: 18 }], ['Romans 8:28a-30b', { chapter: 8, verseStart: 28, verseEnd: 30 }]])) expect(readReference(q, { corpus: 'all' }), q).toMatchObject(r);
    for (const q of ['psalms of david', 'number 23', 'is 3 a crowd', 'the numbers 5 loaves']) expect([q, opens(q).split(' ')[0]], 'as before').not.toEqual([q, 'psalms']);
  });
  it('a short form is no name to sound like: "volume 3" is no Philemon', () => {
    for (const q of ['volume 3', 'filem 3']) expect([q, parseReference(q, { corpus: 'scriptures' }).kind]).toEqual([q, 'text']);
    for (const [q, at] of [['filipians 4 13', 'philippians 4:13'], ['collosions 3:2', 'colossians 3:2'], ['ezekial 37', 'ezekiel 37'], ['hoseah 2', 'hosea 2']]) expect([q, opens(q)]).toEqual([q, at]);
  });
  it('and a slip of a name still finds its own book', () => {
    for (const [q, at] of [['philip 4:13', 'philippians 4:13'], ['philipians 4:13', 'philippians 4:13'], ['phillipians 4:13', 'philippians 4:13'], ['1 cron 16:11', '1chronicles 16:11'], ['eclesiastes 3:1', 'ecclesiastes 3:1'], ['thesalonians', 'text']]) expect([q, opens(q)]).toEqual([q, at]);
  });
});
