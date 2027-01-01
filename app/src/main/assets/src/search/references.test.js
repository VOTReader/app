/* A place typed in the box opens that place, whichever of the ways people write one is used, and words that only look like a
   place stay a search. Each line is a place and the ways to type it: a way found broken goes in its line. */
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import { library, refs } from './small-library.fixture.js';
import { VotSearchMini as E } from './engine.js';
import { translationLines } from '../../../../../../tools/translation-lines.js';

/** What a query opens: "john 3:16", "matthew 5-7", "ruth", "v7 55" (a letter), a command, or "words". @param {any} p the reading */
const place = (p) => {
  if (p.chapter) return p.bookId + ' ' + p.chapter + (p.verseStart ? ':' + p.verseStart : '') + (p.chapterEnd ? '-' + p.chapterEnd + (p.verseEnd ? ':' + p.verseEnd : '') : p.verseEnd ? '-' + p.verseEnd : '');
  if (p.kind === 'ref-letter') return (p.anyVolume ? 'any' : p.volumeId) + ' ' + p.letterNum + (p.alsoText ? ' and words' : '');
  return p.bookId || (p.kind === 'text' ? 'words' : p.action);
};
const opens = (/** @type {string} */ q, corpus = 'all') => place(E.parse(q, { corpus }));
/** @param {Record<string, string[]>} table @param {(q: string) => string} read */
const each = (table, read) => it.each(Object.entries(table))('%s', (at, typed) => { expect(typed.map((q) => [q, read(q)])).toEqual(typed.map((q) => [q, at])); });
/** A passage by its first verse: where it ends is the list's own affair. */
const begins = (/** @type {string} */ q) => opens(q).replace(/-.*/, '');

beforeAll(() => E.readerWords());

describe('a chapter or a verse', () => {
  each({
    'john 3:16': ['John 3:16', 'jn 3 16', 'John 3.16', 'john 3v16', 'John 3;16', 'John 3, 16', 'john3:16', 'John 3:16f', 'John 3:16ff', 'John 3:16a',
      'john chapter 3 verse 16', 'John ch. 3 v 16', 'john three sixteen', 'chapter 3 of john verse 16', 'third chapter of john 16th verse', 'the gospel of john chapter three verse sixteen',
      'St. John 3:16', 'Saint John 3:16', 'jhon 3:16', 'what does John 3:16 say?', 'go to john 3:16', 'Juan 3:16', 'Juan 3,16', 'john 3:16 king james version', 'John 3:16 RVR1960',
      'John 3:16; 4:1', 'john 3:16;4:1', 'John 3:16, 4:1', 'John 3:16; 18'],   // of a list, the first
    'john 3': ['John 3', 'john chapter 3', 'John ch 3', 'ch 3 john', 'john three', 'the third chapter of john', '3rd chapter of john', 'john the 3rd chapter', 'what does the bible say about john 3'],
    'psalms 23': ['Psalm 23', 'ps 23', 'ps23', 'Pslm 23', 'Psalm number 23', 'psalm twenty-three', '23rd psalm', 'the 23rd psalm, KJV', 'The Twenty-Third Psalm', 'the 23rd psalm of david', 'what is the 23rd psalm?', 'Salmo 23'],
    'genesis 1:1': ['Gen. 1:1', 'Génesis 1:1'], 'psalms 119': ['Psalm 119', 'psalm one hundred and nineteen', 'one hundred nineteenth psalm', 'psalm one nineteen', 'Psalm 1 19'],
    'psalms 121': ['psalm one twenty one'], 'psalms 1:6': ['psalm one six'],   // (the first psalm has six verses)
    'psalms 100': ['the hundredth psalm'],
    'isaiah 53': ['Isaiah 53', 'Is 53', 'Isaih 53', '53rd chapter of isaiah', 'chapter fifty three of isaiah'],
    '1corinthians 13': ['1 Corinthians 13', '1Cor13', '1st cor 13', 'I Corinthians 13', 'First Corinthians chapter 13', 'one corinthians 13', 'chapter 13 1 corinthians', 'thirteenth chapter of first corinthians', 'paul’s first letter to the corinthians chapter 13'],
    '2timothy 3:16': ['2 Timothy 3:16', '2nd tim 3:16', 'II Timothy 3:16', 'two timothy 3 16'],
    '3john 1:4': ['3 John 4', 'III John 4', 'three john 1:4'],
    // a book of one chapter: the lone number is the verse
    'jude 1:3': ['Jude 3', 'Jude 1:3', 'Jude 1 3', 'Judas 3'], 'obadiah 1:4': ['Obadiah 4'], 'philemon 1:6': ['Philemon 6', 'Philem 1:6'], '2john 1:12': ['2 John 12'],
  }, opens);
  each({
    'john 3:16-18': ['John 3:16-18', 'John 3:16–18', 'John 3 16-18', 'John 3:16, 17, 18', 'john 3 16 to 18', 'John 3 verses 16-18'],
    'john 3:16-17': ['John 3:16,17', 'john 3 16 17', 'john 3:16 and 17'],
    'matthew 5:3-12': ['Matthew 5:3-12, 17; 6:9'],
    'john 14:1-16:33': ['John 14:1-16:33'], 'john 14:5-20': ['John 14:5-14:20'],
    'romans 8:28-30': ['Romans 8, 28-30', 'Romans 8:28a-30b'], 'romans 8-9': ['Romans 8, 9', 'romans 8 and 9'],
    'matthew 5-7': ['Matthew 5-7', 'Matthew 5, 6, 7', 'matthew 5 through 7'], 'jude 1:3-5': ['Jude 3-5'],
  }, opens);

  it('every book opens by its own name, in English and in Spanish, and alone it is the book', () => {
    const { BOOK_DISPLAY, BOOK_NAMES_ES } = window.VotSearchData;
    expect(Object.keys(BOOK_DISPLAY).filter((id) => opens(BOOK_DISPLAY[id]) !== id || opens(BOOK_DISPLAY[id] + ' 1:1') !== id + ' 1:1')).toEqual([]);
    expect(Object.keys(BOOK_NAMES_ES).filter((name) => opens(name + ' 1:1') !== BOOK_NAMES_ES[name] + ' 1:1')).toEqual([]);
    for (const [q, book] of [['the book of isaiah', 'isaiah'], ['the song of solomon', 'songofsolomon'], ['The Acts of the Apostles', 'acts'], ['the second book of samuel', '2samuel'], ['Eccles', 'ecclesiastes']]) expect([q, opens(q)]).toEqual([q, book]);
  });
  each({
    'philippians 4:13': ['philipians 4:13', 'Philippines 4:13', 'phillipians 4:13', 'philip 4:13', 'filipians 4 13'], 'galatians 5:22': ['Galations 5:22'], 'ecclesiastes 3:1': ['ecclesiastics 3:1', 'eclesiastes 3:1', 'eccles 3:1'],
    'deuteronomy 6:4': ['Duet 6:4', 'deuter 6:4'], 'matthew 6:33': ['Matthews 6:33', 'mathew 6:33'], 'proverbs 3:5': ['Proverb 3:5'], 'jeremiah 29:11': ['Jerimiah 29:11'], 'habakkuk 2:4': ['Habbakuk 2:4'],
    'zechariah 4:6': ['Zach 4:6'], 'james 4:7': ['Jam 4:7'], '1thessalonians 4:16': ['1 thes 4:16', '1 thesselonians 4:16'], 'colossians 3:2': ['collosions 3:2'], 'ephesians 6:12': ['efesians 6:12'],
    'ezekiel 37': ['ezekial 37'], '1chronicles 16:11': ['1 cron 16:11', '1 Ch 16:11'], 'judges 4:4': ['judgs 4:4', 'Jgs 4:4'], 'songofsolomon 2:4': ['S of S 2:4', 'Cantar de los Cantares 2:4'], 'revelation 21:4': ['Revelations 21:4', 'The Revelation 21:4'],
  }, opens);

  it('any edition the app has, by its letters or its whole name after the place', () => {
    const g = /** @type {any} */ (globalThis), was = g.TRANSLATION_OPTIONS;
    g.TRANSLATION_OPTIONS = translationLines();
    try {
      const names = g.TRANSLATION_OPTIONS.filter((/** @type {any} */ o) => o.id !== 'orig').flatMap((/** @type {any} */ o) => [o.id, '(' + o.label + ')', 'in the ' + o.desc.split(' — ')[0]]);
      expect(names.filter((/** @type {string} */ name) => opens('john 3:16 ' + name) !== 'john 3:16')).toEqual([]);
      expect(['john 3:16 greek', 'john 3 16 in greek', 'acts 16 greek'].map((q) => opens(q))).toEqual(['john 3:16', 'john 3:16', 'words']);   // (Acts 16 has a Greek in it)
    } finally { g.TRANSLATION_OPTIONS = was; }
  });

  it('a slip of a book typed alone is offered, two letters swapped first ("jhon" is no slip of Jonah’s "jon")', () => { expect(['genisis', 'jhon', 'jonh', 'micha', 'jonha', 'zzzzzz'].map(E.fuzzyBookSuggest)).toEqual(['genesis', 'john', 'john', 'micah', 'jonah', null]); });
  it('words that only look like one are searched', () => {
    for (const q of ['day 7', 'son 3', 'rome', 'silence 4', 'servant 53', 'galilee 3', 'covenant 12', 'volume 3', 'is 3 a crowd', 'one thing', 'two or three', 'three days', 'the third day john sang',
      'the second coming', 'first fruits', 'first letter', 'second chapter', 'seventh day sabbath', 'thesalonians', 'St. John',
      // names in the English text that are books in Spanish, and short forms that are words
      'judas', 'jonas', 'lucas', 'sal', 'os', 'ap', 'luc',
      // a month is no slip of a book
      'march 7 2010', 'March 7, 2010', 'march 28', 'june 6 2011', 'June 2011', 'may 5 2011', 'july 5 2010']) expect([q, opens(q, 'scriptures')]).toEqual([q, 'words']);
    for (const [q, at] of [['Mar 7:20', 'mark 7:20'], ['Marh 7:20', 'mark 7:20'], ['Jud 6', 'jude 1:6']]) expect([q, opens(q)]).toEqual([q, at]);
  });
});

describe('a passage or a story by its name', () => {
  each({
    'matthew 6:9': ['the lord’s prayer', "lord's prayer", 'lords prayer', 'The Lord’s Prayer'], 'matthew 5:3': ['the beatitudes'], 'matthew 5': ['the sermon on the mount'],
    'exodus 20:1': ['the ten commandments', '10 commandments'], 'genesis 6': ['noah’s ark'], 'luke 10:25': ['the good samaritan', 'good samaritan', 'the good samaritan story'], 'luke 15:11': ['parable of the prodigal son'],
    'ephesians 4:26': ["don't go to bed angry", 'dont go to bed angry', 'do not go to bed angry'], 'judges 7': ["gideon's 300 men", 'gideon’s three hundred men'], 'matthew 7:1': ['judge not that you be not judged'],
    // told in a sentence, in any order and any tense
    '1samuel 17': ['david kills goliath', 'david killed goliath'], 'matthew 15:32': ['jesus feeds the four thousand'], 'exodus 14': ['moses parted the red sea', 'moses red sea'], 'joshua 6': ['the walls of jericho falling'], 'luke 2:1': ['when jesus was born', 'birth of the messiah'],
    // His name as the letters write it
    'matthew 14:22': ['yahushua walks on water', 'yeshua walks on water'], 'matthew 3:13': ['baptism of yahushua', 'yahushua’s baptism'], 'psalms 23': ['yahuwah is my shepherd'],
  }, begins);
  it('a name that begins with a book’s is the passage, a chapter typed is the chapter, and other words are words', () => {
    expect(E.parse('mark of the beast', {}).kind).toBe('named-passage');
    for (const q of ['Isaiah 7', 'Isaiah 9', 'Psalm 23']) expect(E.parse(q, {}).kind, q).toBe('ref-bible');
    for (const q of ['the', 'our fathers', 'donkey talking', 'yahushua', 'yahushua’s mercy']) expect([q, opens(q)]).toEqual([q, 'words']);
  });
});

describe('a letter', () => {
  each({
    'v7 55': ['Volume Seven, Letter 55', 'Vol. 7 Letter 55', 'v7 55', 'v7:55', 'V7.55', 'V7L55', 'vol 7 l 55', '7/55 vol', 'volume 7 #55', 'letter 55 volume 7', 'letter 55 of volume seven', 'volume seven letter fifty-five'],
    'v7 0': ['v7 preface', 'volume seven introduction'], 'timothy 3': ['Timothy letter 3', 'lft 3', 'timothy 3', 'letters from timothy 3'], 'flock 2': ['little flock letter 2', 'Lord’s Little Flock 2'],
    'rebuke 1': ['Rebuke letter 1', 'rebuke letter one', 'The Lord’s Rebuke 1'], 'blessed 4': ['blessed letter 4', 'the blessed 4'], 'holydays 2': ['holy days 2'],
    'wtlb1 95': ['WTLB 95', 'words to live by 95', 'WTLB Part One 95', 'wtlb 1:95'], 'wtlb2 12': ['words to live by part two 12', 'WTLB 2 12'],
    'any 55': ['letter 55', 'letter fifty five'],   // each collection that has one
    'rebuke 1 and words': ['rebuke one'], 'blessed 1 and words': ['the blessed one'],   // a text may say these
  }, opens);
  it('each tab reads its own, and what is no letter is searched', () => {
    expect([opens('john 3:16', 'volumes'), opens('the lord’s prayer', 'volumes'), opens('v7 55', 'scriptures')]).toEqual(['words', 'words', 'words']);
    for (const q of ['very good', 'blessed are the meek', 'vol 7', 'the blessed introduction', 'volume two preface']) expect([q, opens(q, 'volumes')]).toEqual([q, 'words']);
  });
  it('a command is a command', () => { expect(['/home', '/settings', '/Rebuild Index', '/help'].map((q) => opens(q))).toEqual(['home', 'settings', 'rebuild-index', 'help']); });
});

describe('found in the library', () => {
  const VERSE = 'For God so loved the world that He gave His only begotten Son, that whoever believes in Him should not perish but have everlasting life.';
  beforeAll(async () => {
    library({
      bible: {
        john: { 3: { 1: 'There was a man of the Pharisees named Nicodemus, a ruler of the Jews.', 16: VERSE, 17: 'For God did not send His Son into the world to condemn the world.', 19: 'The light has come into the world, and men loved darkness.' }, 18: ['Peter then denied again, and a rooster crowed.'] },
        isaiah: { 53: { 1: 'Who has believed our report?', 5: 'And by His stripes we are healed.' } },
        romans: { 6: { 1: 'What shall we say then?', 23: 'For the wages of sin is death, but the gift of God is eternal life.' } },
        matthew: { 6: { 1: 'Take heed that you do not do your charitable deeds before men.', 9: 'Our Father in heaven, hallowed be Your name.' } },
        luke: { 11: { 1: 'Now it came to pass, as He was praying in a certain place.', 2: 'Our Father in heaven, hallowed be Your name.', 4: 'And forgive us our sins.' } },
        '1samuel': { 12: ['Now Samuel said to all Israel.'], 17: ['Now the Philistines gathered their armies.', 'And a champion went out, named Goliath, from Gath.'] },
        '2samuel': { 12: ['Then the LORD sent Nathan to David.'], 17: ['Moreover Ahithophel said to Absalom.'] },
        '2corinthians': { 13: ['This will be the third time I am coming to you.'] },
        leviticus: { 23: { 1: 'And the LORD spoke to Moses, saying.', 5: 'On the fourteenth day at twilight is the Passover.' } },
        '1peter': { 3: ['Wives, likewise, be submissive to your own husbands.'] }, '2peter': { 3: ['Beloved, I now write to you this second epistle.'] },
        genesis: { 9: { 1: 'So God blessed Noah and his sons.', 20: 'And Noah began to be a farmer, and he planted a vineyard.', 27: 'May God enlarge Japheth.' } },
      },
      v1: [
        { title: 'The Love of God', date: '8/31/04', text: 'A verse of the Bible, John 3:16, says that whosoever believeth in Him should not perish, For God so loved the world. Yahushua is the light, and the light shines in the world of men.' },
        { title: 'The Harvest', date: '10/6/04', text: 'The fields are white.' },
      ],
      v2: [{ title: 'Come Out', date: '3/28/05', text: 'Come out of her.' }, { title: 'A Warning', date: '9/1/04', text: 'Turn from darkness.' }, { title: 'A Year of Rest', date: '2005', text: 'Rest in Me.' }],
      holydays: [{ title: 'The Love of God Again', date: '8/31/04', text: 'A reprint.' }],
      answers: [{ title: 'Noah and the Vineyard (Genesis 9:20-27)', text: 'Noah planted a vineyard.' }],
    });
    await E.rebuild();
  });
  afterEach(() => E.setWorth(null));
  /** @param {string} q @param {any} [how] */
  const read = async (q, how) => { const p = (await E.search(q, how)).parsed; return place(p) + (p.alsoText ? ' | ' + p.text : ''); };

  it('a place typed with words is that place, and the words are what is searched under it', async () => {
    expect(refs(await E.search('john 3 16 for god so loved the world')).slice(0, 2).sort()).toEqual(['John 3:16', 'Volume One · Letter 1']);
    expect((await E.search('verse john 3 16')).results).toEqual([]);   // (words that only frame it)
    for (const [q, is] of [
      ['john 3 16 for god so loved the world', 'john 3:16 | for god so loved the world'],
      ['the wages of sin is death romans 6 23', 'romans 6:23 | the wages of sin is death'],
      ['(John 3:16) For God so loved', 'john 3:16 | For God so loved'],
      ['john 3 16 whosoever believeth in him', 'john 3:16 | whosoever believeth in him'],   // the King James’s words for the verse’s
      ['is 53 5 by his stripes', 'isaiah 53:5 | by his stripes'],
      ['the lords prayer in luke', 'luke 11:2-4 | the lords prayer in'], ['lords prayer matthew 6 9', 'matthew 6:9 | lords prayer'],
      ['goliath samuel 17', '1samuel 17 | goliath'], ['samuel 12 nathan', '2samuel 12 | nathan'],   // the book of the two that says it
    ]) expect([q, await read(q)]).toEqual([q, is]);
  });
  it('but not where the words are another’s: a verse quoted beside its neighbour’s number, a letter’s own name for Him, a title, a sentence', async () => {
    for (const q of ['john 3 17 for god so loved the world', 'john 3 yahushua is the light', 'noah and the vineyard genesis 9:20-27', 'in leviticus 23 5 is the passover', 'john 99 the world', 'is 53 the world', 'john three days in the world']) {
      const found = await E.search(q);
      expect([q, place(found.parsed), found.results.length > 0]).toEqual([q, 'words', true]);
    }
    expect(await read('john 3 16 god loved the world', { corpus: 'volumes' })).toBe('words');
  });
  it('a chapter and a word of it: its verses that say it, then the other texts, none twice', async () => {
    const found = refs(await E.search('john 3 light'));
    expect(found[0]).toBe('John 3:19');
    expect(found).toContain('Volume One · Letter 1');
    expect(new Set(found).size).toBe(found.length);
  });

  it('a numbered book without its number is the one read most, the other offered beside it', async () => {
    const book = (/** @type {number} */ chapters, /** @type {number} */ most) => Array.from({ length: chapters }, (_, i) => (i + 1 === most ? '9' : '1').repeat(20));
    const which = (/** @type {string} */ q) => { const p = E.parse(q, {}); return place(p) + (p.twin ? ' or ' + p.twin.bookTitle : ''); };
    expect(which('timothy 3:16')).toBe('1timothy 3:16 or 2 Timothy');   // before that file is read, the first
    E.setWorth({ topics: {}, worth: { '1corinthians': book(16, 13), '2corinthians': book(13, 5), '1timothy': book(6, 6), '2timothy': book(4, 3), '1kings': book(22, 18), '2kings': book(25, 2), '1peter': book(5, 1), '2peter': book(3, 1) } });
    expect(['corinthians 13', 'corinthains 13', 'Corinthians 5:17', 'timothy 3:16', 'kings 25', 'corinthians 99', 'timothy 3', 'john 3'].map(which)).toEqual([
      '1corinthians 13 or 2 Corinthians', '1corinthians 13 or 2 Corinthians', '2corinthians 5:17 or 1 Corinthians', '2timothy 3:16 or 1 Timothy', '2kings 25', 'words', 'timothy 3', 'john 3']);
    expect([await read('peter 3 husbands'), await read('peter 3 times denied jesus')]).toEqual(['1peter 3 | husbands', 'words']);   // (the man)
  });

  it('a letter by its date, however it is written: the letters of that day, month or year, or the nearest', async () => {
    const of = async (/** @type {string} */ q) => { const { dated, results } = await E.search(q); return dated ? [dated.label + (dated.exact ? '' : ', nearest'), ...results.map((/** @type {any} */ r) => r.doc.title)] : null; };
    const dates = {
      'August 31, 2004': ['8/31/04', '08/31/2004', '8-31-04', '8.31.04', '2004-08-31', 'August 31, 2004', '31 aug 2004', 'august 31st 2004', "aug 31 '04", 'the letter dated august 31 2004', 'the one from 8/31/04'],
      'October 2004': ['october 2004', 'oct 2004', '10/2004', '2004-10', 'letters from october 2004', 'October of 2004'],
      2004: ['2004', '2004?', 'letters from 2004', 'letters written in 2004', '2004 letters'],
    };
    const found = { 'August 31, 2004': ['The Love of God'], 'October 2004': ['The Harvest'], 2004: ['The Love of God', 'A Warning', 'The Harvest'] };
    for (const [date, typed] of Object.entries(dates)) for (const q of typed) expect([q, await of(q)]).toEqual([q, [date, .../** @type {any} */ (found)[date]]]);
    expect(await of('2005')).toEqual(['2005', 'A Year of Rest', 'Come Out']);
    expect(await of('9/20/04')).toEqual(['September 20, 2004, nearest', 'The Love of God', 'A Warning', 'The Harvest']);
    for (const q of ['3:16', '144000', 'december 25', 'march', '13/45/04', '70 times 7', 'august 2004 war', '8/31/2104', '2031']) expect([q, await of(q)]).toEqual([q, null]);
  });
});
