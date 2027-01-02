/* What a reader asks for when he does not quote: a date, the letters about something, a subject, what he says of himself, a story by
   who is in it, a passage by its name. And the page it makes: a line he types keeps its text first from letter to letter, and under
   All the Bible and the Volumes each have a place on the first screen. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import SHIPPED from '../../search-worth.json';
import { library, refs } from './small-library.fixture.js';
import { standInModel } from './stand-in-model.fixture.js';
import { configureSemantic, resetSemantic, startSemantic } from './semantic.js';
import { searchWorker } from './worker-client.js';
import { VotSearchMini as E } from './engine.js';
import { pageOrder, pageSides } from './page-order.js';
import { toldAgain } from './stage-passage.js';
import { saidOf, setWorth, subjectOf } from './worth.js';

const filler = (/** @type {number} */ n) => 'The people went up to the house and sat by the gate until the evening came. '.repeat(n);
beforeAll(async () => {
  library({
    bible: {
      genesis: {
        19: { 'Lot Flees': { 15: 'The angels urged Lot, saying, Arise, take your wife.', 26: 'But his wife looked back behind him, and she became a pillar of salt.' } },
      },
      exodus: { 13: ['The leaders lead, and lead on, and would lead.', 'Now he leads them by the way of the sea.'], 23: ['One who is blind, and one who you are.', 'Let one who refuses a bribe be judge.'],
        28: ['You shall make tunics, and you shall make sashes, and you shall make hats.', 'You shall make two rings of gold.'] },
      ruth: { 3: { 'At the Threshing Floor': { 10: 'You did not go after young men, whether poor or rich.' } } },
      '1kings': { 3: { 'Solomon Asks for Wisdom': { 5: 'At Gibeon the LORD appeared to Solomon in a dream.', 12: 'See, I have given you a wise heart.' } },
        11: { 'The Heart of Solomon': { 1: 'But King Solomon loved many; so Solomon did, and Solomon clung to these.', 4: 'When Solomon was old, the heart of Solomon was turned.' } }, 21: {
        'Naboth Is Murdered for His Vineyard': { 1: 'Naboth had a vineyard in Jezreel, beside the palace.', 4: 'So Ahab went into his house sullen.', 13: 'And they stoned Naboth.' },
        'Ahab in the Vineyard of Naboth': { 17: 'Arise, go down to Ahab, who is in the vineyard of Naboth.', 20: 'So Ahab said to Elijah, Have you found me?' } } },
      '2kings': { 9: { 'Jehu Rides': { 21: 'They met him on the field of Naboth, where the vineyard was.', 24: 'Now Jehu drew his bow.', 30: 'And Jehu came to the city.' } } },
      nehemiah: { 1: ['Lanterns were carried to the wall, lanterns of brass.', 'The lanterns hung by the gate.', 'They wrote to confirm this second letter about the feast.', 'He lit the lanterns in the dark.', 'I have lost my lantern, he said.'] },
      psalms: { 23: ['The LORD is my shepherd; I shall not want.', 'He makes me to lie down in green pastures.'], 118: { 14: 'The LORD is my strength and song, the LORD is my shield.' } },
      proverbs: { 31: ['Marriage is held in honor, marriage and the marriage bed.'] },
      matthew: { 4: { 'Fishermen Called': { 18: 'And Jesus, walking by the Sea of Galilee, saw two brothers.', 19: 'Follow Me, and I will make you fishers of men.' } }, 19: { 'The Rich Young Ruler': { 16: 'Now behold, one came and said to Him, Good Teacher, what shall I do?', 22: 'But when the young man heard that saying, he went away sorrowful.' } } },
      mark: { 1: { 'Fishermen Called': { 16: 'And as He walked by the Sea of Galilee, He saw Simon.' } }, 10: { 'The Rich Young Ruler': { 17: 'As He was going out on the road, one came running.', 22: 'He was sad at this word, for he had great possessions.' } } },
      luke: { 17: { 'The Kingdom': { 32: 'Remember Lot’s wife.' } }, 18: { 'The Rich Young Ruler': { 18: 'Now a certain ruler asked Him, saying, Good Teacher.' } }, },
      acts: { 12: { 'Rhoda at the Door': { 13: 'As Peter knocked, a girl named Rhoda came to answer.', 15: 'But they said to her, You are beside yourself.' } } },
    },
    v1: [
      { title: 'The House of Lanterns', text: 'Keep them lit, beloved. ' + filler(2), date: '8/31/04' }, { title: 'A Light in the Dark', text: filler(3) + 'You shall see by what I have given you. ' + filler(1), date: '9/10/04' },
      { title: 'Oil', text: filler(1) + 'Keep the oil full. ' + filler(1), date: '10/11/10' }, { title: 'The Night Watch', text: 'Lanterns, lanterns and lanterns. Lanterns are lit. ' + filler(1), date: '10/12/10' },
      { title: 'Bride and Groom', text: filler(2) + 'Let marriage be kept holy among you. ' + filler(2), date: '1/5/11' }, { title: 'The Letter Sent', text: 'The letter came, and the letter was read. ' + filler(1), date: '1/6/11' },
    ],
    wtlb2: [{ title: 'It Is Time', text: 'Now is the time, O servants; now is the time, O watchmen: sound the trumpet in Zion.' }],
    answers: [{ title: 'Regarding Lanterns', text: 'Lanterns, and the lanterns of the house, and lanterns again. ' + filler(1) },
      { title: 'Regarding Shepherds', text: 'The LORD is my shepherd; I shall not want. He makes me to lie down in green pastures.' }],
  });
  E.setWorth({ worth: { nehemiah: ['11995'] }, topics: {}, words: '', subjects: [
    ['lanterns', 0, 'lantern', 'am in dark,lost lantern', '0.1.4 0.1.2', 'v1/a-light-in-the-dark|You shall see by', 'v1/oil|Keep the oil'], ['archery', 1, 'archery', '', '', 'v1/oil|Keep the oil']] });
  await E.rebuild();
});
afterAll(() => { E.setWorth(null); });
const texts = async (/** @type {string} */ q, /** @type {any} */ o = {}) => refs(await E.search(q, o));
const LIGHT = 'Volume One · Letter 2', OIL = 'Volume One · Letter 3';

it('a date is its letters, however he writes it, or the nearest when none is from that day', async () => {
  for (const q of ['8/31/04', '8-31-2004', '2004-08-31', 'August 31, 2004', '31 aug 2004', 'letter from august 31st 2004', 'the letter dated 8/31/2004']) {
    expect([q, await E.search(q)]).toMatchObject([q, { dated: { label: 'August 31, 2004', exact: true, n: 1 }, results: [{ doc: { title: 'The House of Lanterns' }, dated: '8/31/04' }] }]);
  }
  for (const [q, label, exact, titles] of /** @type {[string, string, boolean, string[]][]} */ ([
    ['letters from october 2010', 'October 2010', true, ['Oil', 'The Night Watch']], ['10/2010', 'October 2010', true, ['Oil', 'The Night Watch']], ['2011', '2011', true, ['Bride and Groom', 'The Letter Sent']],
    ['10/20/10', 'October 20, 2010', false, ['Oil', 'The Night Watch', 'Bride and Groom']],
    // (a day of no year: the letters given on it in any)
    ['august 31', 'August 31', true, ['The House of Lanterns']], ['letters from 31st of aug', 'August 31', true, ['The House of Lanterns']], ['8/31', 'August 31', true, ['The House of Lanterns']],
  ])) { const r = await E.search(q); expect([q, r.dated.label, r.dated.exact, r.results.map((/** @type {any} */ e) => e.doc.title)]).toEqual([q, label, exact, titles]); }
  // (from the newest, or from the first)
  for (const [q, label, titles] of /** @type {[string, string, string[]][]} */ ([
    ['newest letter', 'newest', ['The Letter Sent', 'Bride and Groom']], ['What is the latest letter?', 'newest', ['The Letter Sent', 'Bride and Groom']], ['the first letters', 'first', ['The House of Lanterns', 'A Light in the Dark']],
  ])) { const r = await E.search(q); expect([q, r.dated.label, r.results.slice(0, 2).map((/** @type {any} */ e) => e.doc.title)]).toEqual([q, label, titles]); }
  for (const q of ['3:16', '13/45/04', '2031', 'august 30', '24/7', 'genesis 22:2']) expect([q, (await E.search(q)).dated]).toEqual([q, undefined]);
  expect((await E.search('8/31/04', { scope: { volumeId: 'answers' } })).dated).toBeUndefined();   // (the Answers page's own box)
});

it('a Hebrew or Greek word, by Strong’s number, its name in our letters or its English, is every verse it stands in, with the English for it', async () => {
  const at = (/** @type {number} */ n, /** @type {string} */ line) => Array.from({ length: n + 1 }, (_, i) => (i === n ? line : '')).join('\n'), w = /** @type {any} */ (window);
  w.STRONGS = { G: { g: [], e: at(4074, 'Πέτρος|Petros|A piece of rock.|Peter, rock.|2') } };
  w.STRONGS_WHERE = { G: { c: { mark: [16], acts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 15] }, v: at(4074, 'f d') } };   // (Mark 1:16, Acts 12:13)
  for (const q of ['G4074', 'strong’s g4074', 'petros']) {
    const r = await E.search(q);
    expect([q, r.word, r.results.map((/** @type {any} */ e) => [e.doc.ref, e.terms]), r.corrections]).toEqual([q, { no: 'G4074', root: 'Πέτρος', said: 'Petros', times: 2 }, [['Mark 1:16', []], ['Acts 12:13', ['Peter']]], []]);
  }
  // (the verse that says it first)
  for (const q of ['the greek word for Peter', 'What’s the Greek word for “Peter”?', 'peter in greek']) expect([q, refs(await E.search(q)), (await E.search(q)).word]).toMatchObject([q, ['Acts 12:13', 'Mark 1:16'], { no: 'G4074' }]);
  for (const q of ['the greek word for lanterns', '"the greek word for peter"']) expect([q, (await E.search(q)).word]).toEqual([q, undefined]);
  expect([(await E.search('G4075')).word, (await E.search('petros', { corpus: 'volumes' })).word]).toEqual([undefined, undefined]);
  delete w.STRONGS; delete w.STRONGS_WHERE;
});

describe('the letters about something', () => {
  it('come first, and "letter" is no word to find', async () => {
    expect((await texts('marriage'))[0]).toBe('Proverbs 31:1');
    for (const q of ['letter about marriage', 'letters about marriage', 'the letter regarding marriage', 'any letters on marriage', 'a letter concerning marriage', 'where is the letter about marriage'])
      expect([q, await texts(q)]).toEqual([q, ['Volume One · Letter 5', 'Proverbs 31:1']]);
  });
  it('the list does not empty while he types it, and a title or a line with "letter" in it is that', async () => {
    for (const q of ['letter about', 'letter about m', 'letter about ma', 'letter about the']) expect([q, (await texts(q)).length > 0]).toEqual([q, true]);
    expect((await texts('the letter sent'))[0]).toBe('Volume One · Letter 6');
    expect((await texts('letter saying now is the time for servants watchmen and trumpet'))[0]).toBe('Words To Live By: Part Two 1');
  });
});

describe('a subject', () => {
  it('has its letters first, each opened on its own words, after the page titled with it, and before those that only say it', async () => {
    const { results } = await E.search('lanterns', { corpus: 'volumes' });
    expect(refs({ results }).slice(0, 3)).toEqual(['Answers Only God Can Give', LIGHT, OIL]);
    expect(results[1].doc.text.slice(results[1].placeStart)).toMatch(/^You shall see by/);
    expect(refs({ results })).toContain('Volume One · Letter 4');
  });
  it('no letter names is answered by the letters it has, and not in the Bible alone', async () => {
    const r = await E.search('archery');
    expect([r.added, refs(r).filter((/** @type {string} */ t) => /^Vol/.test(t))]).toEqual([true, [OIL]]);
    expect(await texts('archery', { corpus: 'scriptures' })).not.toContain(OIL);
  });
  it('what he says of himself is answered with its subject, and the page says so; his very words are one tap away', async () => {
    const r = await E.search("I'm in the dark");
    expect(r.asked).toMatchObject({ topic: 'lanterns', from: "I'm in the dark" });
    expect(refs(r)).toEqual([LIGHT, OIL, 'Nehemiah 1:4', 'Nehemiah 1:2']);
    expect((await E.search("I'm in the dark", { asTyped: true })).asked).toBeUndefined();
    for (const q of ['i was in the dark when i was only ten years old', 'when i was only ten years old i was in the dark']) { const s = await E.search(q); expect([s.asked, refs(s)[0]]).toEqual([expect.objectContaining({ topic: 'lanterns', from: q }), LIGHT]); }
    expect((await texts('i have lost my lantern'))[0]).toBe('Nehemiah 1:5');   // (a verse that says just that)
  });
  it('is heard in a line that no text says and no list has, and stands above what its words find; a line that one passage means is that passage', async () => {
    /** @type {Record<string, number>} */ let means = { oil: 1, watch: 1, bride: 1 };   // (none of them most of it)
    standInModel(['v1/oil', 'v1/the-night-watch', 'v1/bride-and-groom'], [[0, 'oil'], [1, 'watch'], [2, 'bride']], () => means, undefined, 'lanterns');
    try {
      await startSemantic();
      const r = await E.search('nobody here owns any brass'), found = refs(r);
      expect([r.asked && r.asked.topic, found.slice(0, 4), found.includes('Nehemiah 1:1')]).toEqual(['lanterns', [LIGHT, OIL, 'Nehemiah 1:4', 'Nehemiah 1:2'], true]);
      means = { bride: 1 };
      expect((await E.search('nobody here owns any brass')).asked).toBeUndefined();
    } finally { resetSemantic(); configureSemantic({ worker: () => searchWorker() }); }
  });
  it('...but a verse he tells in his own words comes before them, and after a letter when he speaks of himself', async () => {
    standInModel(['v1/oil', 'v1/the-night-watch', 'bible/nehemiah:1:1'], [[0, 'oil'], [1, 'watch'], [2, 'brass']], () => ({ brass: 0.68, oil: 0.52, watch: 0.52 }), undefined, 'lanterns');
    try {
      await startSemantic();
      for (const [q, first] of /** @type {[string, string[]][]} */ ([['nobody here owns any brass', ['Nehemiah 1:1', LIGHT]], ['i never owned any brass', [LIGHT, 'Nehemiah 1:1']]])) {
        const r = await E.search(q);
        expect([q, r.asked && r.asked.topic, refs(r).slice(0, 2)]).toEqual([q, 'lanterns', first]);
      }
    } finally { resetSemantic(); configureSemantic({ worker: () => searchWorker() }); }
  });
});

// One who writes this in the box is given the texts of hope, and never the letter on those who died by their own hand.
it('"I want to die" is answered with hope', () => {
  setWorth(SHIPPED);
  const units = (/** @type {string} */ q) => (/** @type {any} */ (subjectOf(q)) || { texts: [] }).texts.map((/** @type {string[]} */ t) => t[0]);
  expect(units('suicide')).toContain('v2/twice-murdered');
  for (const q of ['i want to die', 'I want to kill myself', 'i want to commit suicide', 'suicidal thoughts', 'i hate my life', 'life is not worth living', 'im thinking about ending it',
    'i am so in debt i want to die', 'my husband left me after twenty years and i want to die']) expect([q, /** @type {any} */ (saidOf(q) || {}).name]).toEqual([q, 'hope']);
  for (const [q, name] of [['i got the job', 'work'], ['i have a job', 'work'], ['i feel like job', 'why God allows suffering']]) expect([q, /** @type {any} */ (saidOf(q) || {}).name]).toEqual([q, name]);
  for (const q of ['i want to die', 'my son is suicidal', 'my daughter tried to kill herself']) expect([q, units(q).length > 0, units(q).includes('v2/twice-murdered')]).toEqual([q, true, false]);
});

describe('a story', () => {
  it.each(Object.entries({
    'naboth vineyard': ['Naboth Is Murdered for His Vineyard', '1 Kings 21:1-20'],   // (told on under the next heading; a verse of another story says both words)
    'solomon': ['Solomon Asks for Wisdom', '1 Kings 3:5-12'], 'who was king solomon': ['Solomon Asks for Wisdom', '1 Kings 3:5-12'],   // (by his name alone: the passage that tells of him, not the one that says it most)
    'rhoda': ['Rhoda at the Door', 'Acts 12:13-15'], 'rhoda peter': ['Rhoda at the Door', 'Acts 12:13-15'],
  }))('%s', async (q, [heading, ref]) => {
    expect((await E.search(q)).passage).toMatchObject({ doc: { heading, ref } });
    expect((await E.search(q, { corpus: 'volumes' })).passage).toBeFalsy();
  });
  it('is not made of words that name none', async () => { for (const q of ['god', 'young men', 'rhoda pharaoh chariots']) expect([q, (await E.search(q)).passage || null]).toEqual([q, null]); });

  it('opened by its name, has where it is told again under it, then its own verses, and no verse of another', async () => {
    const r = await E.search('rich young ruler');
    expect(r).toMatchObject({ parsed: { kind: 'named-passage', bookId: 'matthew', chapter: 19 }, passage: null });   // (its card is the story)
    expect(refs(r).slice(0, 2)).toEqual(['Mark 10:17', 'Luke 18:18']);
    expect(refs(r)).not.toContain('Ruth 3:10');
    expect(await texts('rich young ruler', { allWords: true })).toContain('Ruth 3:10');
    expect((await texts("lot's wife")).slice(0, 2)).toEqual(['Genesis 19:26', 'Luke 17:32']);
    expect((await texts('fishers of men')).slice(0, 2)).toEqual(['Matthew 4:19', 'Mark 1:16']);   // (its own verse that says the name, before all)
  });
});

it('a line he types keeps its verse first from letter to letter, and into the next verse, before a page that quotes them both', async () => {
  const line = 'the lord is my shepherd i shall not want he makes me';
  for (let n = 'the lord is my she'.length; n <= line.length; n++) expect([line.slice(0, n), (await texts(line.slice(0, n)))[0]]).toEqual([line.slice(0, n), 'Psalms 23:1']);
});

it('...and a word half typed is what it may become: a number ("tw"), a word that begins like another ("re"), the second of two', async () => {
  for (const [typed, ref] of [['you shall make tw', 'Exodus 28:2'], ['one who re', 'Exodus 23:2'], ['he lead', 'Exodus 13:2'], ['he leads', 'Exodus 13:2']]) expect([typed, (await texts(typed))[0]]).toEqual([typed, ref]);
});

describe('the page', () => {
  /** "L1 V1 V2": letters and verses in the order a search gives them, "V1!" one that says the typed line; "P" the story found whole, after none. */
  const found = (/** @type {string} */ s) => ({
    results: s.split(' ').filter((t) => t && t !== 'P').map((t) => ({ says: t[2] === '!', doc: { kind: t[0] === 'L' ? 'letter' : 'verse', corpus: t[0] === 'V' ? 'scriptures' : 'volumes', t: t.slice(0, 2) } })),   // (M: the Study Bible's verse, kept with the Volumes)
    passage: / ?\bP\b/.test(s) ? { place: 0, doc: { kind: 'passage', corpus: 'scriptures', t: 'P' } } : null,
  });
  const names = (/** @type {any[]} */ list) => list.map((e) => (e.card ? 'card' : e.doc.t)).join(' ');
  const screen = (/** @type {string} */ s, /** @type {any} */ more) => pageSides({ ...found(s), ...more }).map((x) => names(x.entries.slice(0, x.shown))).join(' | ');

  it('opens on the five texts that lead, by side, the first one’s side before the other, with two of each that has two', () => {
    for (const [results, is, more] of /** @type {[string, string, any?][]} */ ([
      ['L1 V1 L2 V2 L3 V3', 'L1 L2 L3 | V1 V2'], ['V1 L1 V2 V3 L2 L3', 'V1 V2 V3 | L1 L2'],
      ['V1 V2 V3 V4 V5 V6 L1 L2 L3', 'V1 V2 V3 | L1 L2'], ['V1 V2 V3 V4 V5 V6 L1', 'V1 V2 V3 V4 | L1'], ['V1 V2 V3 V4 V5 V6', 'V1 V2 V3 V4 V5'], ['L1 L2 L3 L4 L5 V1', 'L1 L2 L3 L4 | V1'], ['', ''],
      ['L1 V1 V2 V3 L2', 'V1 V2 V3 | L1 L2', { side: 'scriptures' }], ['V1 L1 V2 L2 L3', 'L1 L2 L3 | V1 V2', { asked: { side: 'volumes' } }],   // (the side he named)
      ['V1 V2 V3 V4 L1 L2 L3 V5', 'V1 V2 V3 V4 | L1 L2', { added: true }],   // (letters only its subject brings take no verse's place)
      ['L1 V1 V2 L2 V3 P', 'L1 L2 | P V1 V2 V3'], ['L1 P', 'L1 | P'], ['M1 L1', 'M1 | L1'],
      // five that say the line he typed, a side that has it once: no place for one that does not
      ['V1! L1! L2! L3! L4! V2', 'V1 | L1 L2 L3 L4'], ['V1! L1! L2! L3! L4! L5 V2!', 'V1 V2 | L1 L2 L3'], ['L1! L2! L3! L4! L5! V1 V2', 'L1 L2 L3 | V1 V2'],
      ['V1! V2! V3! V4! V5! L1! L2', 'V1 V2 V3 V4 | L1'], ['V1! V2! V3! V4! V5! L1 L2', 'V1 V2 V3 | L1 L2'], ['V1! L1! L2! L3! L4 V2', 'V1 V2 | L1 L2 L3'],
    ])) expect([results, screen(results, more)]).toEqual([results, is]);
  });
  it('a card, the first screen, then the rest of each side; a side alone is all of its own', () => {
    expect(names(pageOrder({ parsed: { kind: 'named-passage' }, ...found('V1 V2 V3 V4 L1 L2 L3') }))).toBe('card V1 V2 V3 L1 L2 V4 L3');
    expect(names(pageOrder(found('V1 V2 P'), { corpus: 'scriptures' }))).toBe('P V1 V2');
    expect(names(pageOrder(found('L1 P'), { corpus: 'volumes' }))).toBe('L1');
  });
});

it('a story has its other accounts under it, each once: those that mean it, by the verse they mean', () => {
  const of = (/** @type {string} */ bookId, /** @type {number} */ ch, /** @type {number} */ v, /** @type {number} */ ve, /** @type {string} */ heading) => ({ bookId, ch, v, ve, heading });
  const list = [of('genesis', 6, 9, 22, 'The Ark Commanded'), of('matthew', 9, 9, 13, 'Matthew Called'), of('mark', 2, 13, 17, 'Levi Called'), of('luke', 5, 27, 32, 'Levi Called'),
    of('luke', 10, 25, 37, 'The Good Samaritan'), of('matthew', 22, 34, 40, 'The Greatest Commandment'), of('hebrews', 11, 4, 7, 'The Faith of Abel, Enoch, and Noah')];
  const told = (/** @type {number} */ i) => { const s = list[i]; return toldAgain(list, { bookId: s.bookId, chapter: s.ch, verseStart: s.v, verseEnd: s.ve }); };
  expect([told(0), told(1), told(2), told(4)]).toEqual([['hebrews:11:7'], ['mark:2:13', 'luke:5:27'], ['matthew:9:9', 'luke:5:27'], []]);   // (the greatest commandment is the first four verses of the good Samaritan's)
});
