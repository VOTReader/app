/* THE LETTERS' SUBJECTS (worth.js subjectOf; engine.js lettersFirst), on the table the app ships and, through the engine, on fixture texts. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import SHIPPED from '../../search-worth.json';
import './search-tables.fixture.js';
import { VotSearchMini } from './engine.js';
import { setWorth, saidOf, subjectOf, subjectKey, topicKey, topicVerses, versesOf } from './worth.js';

const nameOf = (/** @type {string} */ q) => { const s = subjectOf(q); return s ? s.name : null; };

describe('subjectOf: a subject by any of its names', () => {
  beforeAll(() => setWorth(SHIPPED));
  afterAll(() => setWorth(null));
  it('has its letters, each with the words it opens on', () => {
    expect(nameOf('loneliness')).toBe('loneliness');
    expect(nameOf('Lonely')).toBe('loneliness');
    expect(nameOf('sabbath')).toBe('the Sabbath');
    expect(nameOf('suicide')).toBe('suicide');
    for (const q of ['state of the dead', 'resurrection of the dead']) expect(nameOf(q), q).toBeNull();   // teachings, with a study of their own
    expect(nameOf('zorbplex')).toBeNull();
    expect(nameOf('alcohol')).toBe('drinking');
    for (const q of ['wrath', 'widow', 'wine', 'wilderness', 'judas', 'forsaken', 'blasphemy']) expect(nameOf(q), q).toBeNull();   // the letters' own words
    for (const [name, , names, , , ...texts] of /** @type {string[][]} */ (/** @type {any} */ (SHIPPED.subjects))) {
      expect(texts.length, name).toBeGreaterThan(0);
      expect(names, name).not.toMatch(/^,|,,|,$/);
      for (const t of texts) { const [unit, words] = t.split('|'); expect(unit).toMatch(/^(?:v[1-7]|timothy|flock|rebuke|wtlb[12]|blessed|holydays|answers|bible-studies)\/./); expect(words.length, t).toBeGreaterThan(8); }
    }
  });
  it('a line that holds its word is not the subject, nor is what one says of himself', () => {
    for (const q of ['my hope is you', 'they said to him', 'we are with you', 'god is love', 'i will do it if', 'is the law sin', 'do not be afraid', 'my little ones', 'the lord is my shepherd', '']) expect(nameOf(q), q).toBeNull();
  });
  it('what one says of himself is its subject, however it is opened, or with a few words more', () => {
    for (const [name, ...said] of [['fear', 'im scared', 'I am so scared', 'i feel scared'], ['weariness', 'im so tired'], ['your worth to God', 'i hate myself'], ['the illness of a loved one', 'my father has cancer', 'my dad has cancer'],
      ['wanting to be married', 'i want a husband'], ['marriage trouble', 'my marriage is falling apart', 'should i leave my husband'], ['falling away', 'i lost my faith'], ['seeing loved ones again', 'will i see my loved ones again'], ['feeling unloved', 'god hates me'],
      ['God’s silence', 'god doesnt hear me'], ['grief', 'my friend died'], ['guidance', "I don't know what to do", 'i dont know what to do about my son'], ['fear of death', 'i am afraid of dying'], ['being saved', 'how do i get saved'], ['hope', 'i want to die'], ['losing someone to suicide', 'my brother killed himself', 'I lost my son to suicide'],
      ['divorce', 'my wife left me'], ['leaving a church', 'should i leave my church'], ['why God allows suffering', 'im mad at god'], ['being overwhelmed', 'i need help']])
      for (const q of said) expect(nameOf(q), q).toBe(name);
  });
  it('a remembered line is none', () => {
    for (const q of ['my enemies surround me', 'i do not do what i want to do', 'i was enough', 'our was near', 'i the tree', 'i was the lord', 'i died for you', 'i am the i am', 'god is with us', 'i will never leave you', 'i surrender all', 'we have all sinned',
      'my heart is broken', 'what must i do to be saved', 'how long will i suffer you', 'i am clean', 'i save']) expect(nameOf(q), q).toBeNull();
  });
  it('"i want to die" has only texts of hope; the letters on one dead by his own hand are under "suicide"', () => {
    const units = (/** @type {string} */ q) => /** @type {any} */ (subjectOf(q)).texts.map((/** @type {string[]} */ t) => t[0]);
    expect(units('suicide')).toContain('v2/twice-murdered');
    for (const q of ['i want to die', 'my son is suicidal', 'my daughter tried to kill herself']) expect(units(q), q).not.toContain('v2/twice-murdered');
    for (const q of ['i want to commit suicide', 'i hate my life', 'life is not worth living', 'suicidal thoughts']) expect(/** @type {any} */ (saidOf(q)).name, q).toBe('hope');
    for (const q of ['jonah wanted to die', 'my hope is you', 'hope', 'life', 'do not trust a friend', 'god forgives']) expect(saidOf(q), q).toBeUndefined();
    expect(/** @type {any} */ (subjectOf('my son killed himself')).texts[1]).toEqual(['v2/twice-murdered', 'Are they lost? No. For']);
    expect(versesOf(/** @type {any} */ (subjectOf('i want to die')).verses)[0]).toBe('psalms:34:18');
  });
  it('a name nobody voted on has the subject\'s verses', () => {
    expect(topicVerses('money troubles')[0]).toBe('philippians:4:19');
    expect(topicVerses('numbness').length).toBeGreaterThan(4);
    expect(topicVerses('god seems silent')[0]).toBe('psalms:40:1');
    expect(topicVerses('died')).toEqual([]);
  });
  it('subjectKey: words that say nothing off, "not" one word however it is written', () => {
    expect(subjectKey('I am so tired')).toBe(subjectKey('im really tired'));
    expect(subjectKey('i cant sleep')).toBe(subjectKey('I can not sleep'));
    expect(subjectKey('i am ashamed')).not.toBe(subjectKey('i am not ashamed'));
  });
});

describe('a subject\'s letters lead the Volumes', () => {
  const filler = (/** @type {number} */ n) => 'The people went up to the house and sat by the gate until the evening came. '.repeat(n);
  const letter = (/** @type {string} */ id, /** @type {number} */ num, /** @type {string} */ title, /** @type {string} */ v) => ({ id, num, title, blocks: [{ segments: [{ v }] }] });
  const GLOBALS = {
    BOOKS: { nehemiah: { id: 'nehemiah', title: 'Nehemiah', chapters: [{ num: 1, sections: [{ heading: '', verses: ['Lanterns were carried to the wall.', 'The lanterns hung by the gate.', 'A lantern for the tower, a lantern for the wall.', 'He lit the lanterns.', 'I have lost my lantern in the court.', 'The archery of the young men was praised.'].map((text, i) => ({ n: i + 1, text })) }] }] } },
    LETTERS_V1: [
      letter('word', 1, 'Lanterns Lanterns', 'Lanterns, lanterns and lanterns. Lanterns are lit. ' + filler(1)),
      letter('light', 2, 'A Light in the Dark', filler(3) + 'You shall see by what I have given you. ' + filler(1)),
      letter('oil', 3, 'Oil', filler(1) + 'Keep the oil full. ' + filler(1)),
      letter('fear', 4, 'The Hidden Lanterns of Men', 'The lanterns hung low. ' + filler(4)),
      ...Array.from({ length: 5 }, (_, k) => letter('plain-' + k, 10 + k, 'Words ' + k, filler(2))),
    ],
  };
  const DATA = { STOP_WORDS_TRIMMED: new Set(['the', 'of', 'and', 'is', 'a', 'to', 'in', 'was', 'by', 'it', 'he', 'for']), SYNONYM_MAP: {}, BOOK_ABBREVS: {}, BOOK_DISPLAY: { nehemiah: 'Nehemiah' }, NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {},
    COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [{ id: 'v1', screen: 'vot-one-letter', dataVar: 'LETTERS_V1', prefaceVar: null, label: 'Volume One' }], OT_BOOK_IDS: ['nehemiah'], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {} };
  let prev;
  const table = (/** @type {number} */ topic) => setWorth({ worth: { nehemiah: ['111951'] }, topics: {}, words: '',
    subjects: [['lanterns', topic, 'lantern', 'am in dark,lost lantern', '0.1.4 0.1.2', 'v1/light|You shall see by', 'v1/oil|Keep the oil'], ['archery', 1, 'archery', '', '', 'v1/oil|Keep the oil', 'v1/light|You shall see by']] });
  beforeAll(async () => {
    prev = window.VotSearchData;
    window.VotSearchData = DATA;
    for (const k of Object.keys(GLOBALS)) globalThis[k] = GLOBALS[k];
    table(0);
    await VotSearchMini.init();
  });
  afterAll(() => { window.VotSearchData = prev; setWorth(null); for (const k of Object.keys(GLOBALS)) delete globalThis[k]; });
  const texts = async (/** @type {string} */ q, /** @type {any} */ o = {}) => (await VotSearchMini.search(q, o)).results.filter((e) => e.doc.kind !== 'verse').map((e) => e.doc.letterId);

  it('best first, opened on their words; the texts holding the word follow', async () => {
    const t = await texts('lanterns');
    expect(t.slice(0, 2)).toEqual(['light', 'oil']);
    expect(t).toContain('word');
    const r = await VotSearchMini.search('lanterns');
    const light = r.results.find((e) => e.doc.letterId === 'light');
    expect(light.doc.text.slice(light.placeStart)).toMatch(/^You shall see/);
  });
  it('a text with the word in its title is among the first three', async () => {
    setWorth({ worth: {}, topics: {}, words: '', subjects: [['lanterns', 0, 'lantern', '', '', 'v1/light|You shall see by', 'v1/oil|Keep the oil', 'v1/plain-0|The people went up']] });
    expect((await texts('lanterns')).slice(0, 4)).toEqual(['light', 'oil', 'word', 'plain-0']);
    table(0);
  });
  it('for a topic, a text titled with it keeps the lead', async () => {
    table(1);
    expect((await texts('lanterns')).slice(0, 3)).toEqual(['word', 'fear', 'light']);
    table(0);
  });
  it('a word no letter says: its letters stand after the verses, and the page shows one text more', async () => {
    const r = await VotSearchMini.search('archery');
    expect(r.added).toBe(true);
    expect(r.results[0].doc.kind).toBe('verse');
    expect(await texts('archery')).toEqual(['oil', 'light']);
  });
  it('asked for letters, they come before the verses', async () => {
    const r = await VotSearchMini.search('letters about archery');
    expect(r.results.map((e) => e.doc.letterId || e.doc.kind).slice(0, 3)).toEqual(['oil', 'light', 'verse']);
  });
  it('a sentence about oneself is answered with its subject, and says so; typed as it is, its words are searched', async () => {
    const r = await VotSearchMini.search("I'm in the dark");
    expect(r.asked).toEqual({ topic: 'lanterns', side: null, from: "I'm in the dark" });
    expect(r.results.map((e) => e.doc.letterId || e.doc.verseNum)).toEqual(['light', 'oil', 4, 2]);
    expect((await VotSearchMini.search("I'm in the dark", { corpus: 'scriptures' })).results.map((e) => e.doc.verseNum)).toEqual([4, 2]);
    expect((await VotSearchMini.search("I'm in the dark", { asTyped: true })).asked).toBeUndefined();
  });
  it('a verse that says the very words comes before them', async () => {
    const r = await VotSearchMini.search('i have lost my lantern');
    expect(r.asked.topic).toBe('lanterns');
    expect(r.results[0].doc.verseNum).toBe(5);
  });
  it('a longer name of a subject, which no text says, has the subject\'s verses first', async () => {
    const q = 'lanterns carried court';
    setWorth({ worth: { nehemiah: ['111111'] }, topics: { [topicKey(q)]: '0.1.4 0.1.6 0.1.2' }, words: '', subjects: [['lanterns', 0, subjectKey(q), '', '', 'v1/light|You shall see by']] });
    expect((await VotSearchMini.search(q)).results.filter((e) => e.doc.kind === 'verse').slice(0, 2).map((e) => e.doc.verseNum).sort()).toEqual([4, 6]);
    table(0);
  });
  it('a search of the Bible alone, of one book, or as typed brings none', async () => {
    expect(await texts('archery', { corpus: 'scriptures' })).toEqual([]);
    expect(await texts('archery', { scope: { bookId: 'nehemiah' } })).toEqual([]);
  });
});
