/* A word spelt wrong finds what was meant, and the page says which word it changed. And a word that is not wrong is never changed:
   a real word no text says, a name, another language, a word he is still typing. A slip found uncorrected goes in its list. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { library, refs } from './small-library.fixture.js';
import { VotSearchMini as E } from './engine.js';
import { nearestWord } from './near-word.js';

beforeAll(async () => {
  library({
    bible: {
      genesis: { 1: ['In the beginning God created the heavens and the earth.'], 3: ['You are dust, and the dust is real.'] },
      exodus: { 5: { 2: 'And Pharaoh said, Who is the LORD?' } },
      '1samuel': { 7: ['So the ark was in Kirjath Jearim a long time.'], 28: { 7: 'There is a woman who is a medium at En Dor.' } },
      psalms: { 4: { 8: 'I will both lie down in peace, and sleep; You make me dwell in safety.' }, 23: ['The LORD is my shepherd; I shall not want.'], 90: ['By Your wrath we are terrified, and the wrath of the day.', 'So teach us, for Your wrath is great.'],
        136: { 20: 'And Og king of Bashan, for His mercy endures forever.' } },
      proverbs: { 6: { 9: 'How long will you slumber, O sluggard?', 10: 'A little sleep, a little slumber, and the odds are against you.' } },
      daniel: { 5: { 6: 'The joints of his loins were loosened.' }, 6: { 16: 'They cast Daniel into the den of lions.' } },
      matthew: { 5: { 3: 'Blessed are the poor in spirit.', 45: 'He sends rain on the righteous.' }, 7: { 24: 'A wise man built his house on the rock.', 25: 'A mouse on the rock was seen by a horse.' }, 8: { 10: 'I have not found such great faith, not even in Israel!' }, 9: { 28: 'Do you believe that I am able to do this?' },
        21: { 22: 'Believing, you will receive.' }, 25: { 32: 'As a shepherd divides his sheep from the goats.', 33: 'The goats on the left, the holy ones on the right.' }, 27: { 50: 'He yielded up the ghost.', 54: 'Truly this was the Son of God.' } },
      john: { 18: { 38: 'Pilate said to Him, What is truth?' } },
      acts: { 19: { 27: 'The temple of the great goddess Diana is despised.' } },
      romans: { 13: { 8: 'Owe no one anything.' } },
      titus: { 2: { 13: 'The glorious appearing of our great God.' } },
      '1peter': { 2: { 4: 'Rejected indeed by men, but chosen by God and precious.' } },
    },
    v1: [{ title: 'The Sun', text: 'The sun rose over the lords of the valley, a place of water, water and water. The world shall relieve no man of his platitudes. Every nation is at war, in the year 16. Great is His compassion.' }],
  });
  E.setAlignLexicon(null, ' peach police sleet>sleep humor ');   // real words no text here has, and what one of them may be a slip of
  await E.rebuild();
});
afterAll(() => { E.setAlignLexicon(null); });
/** What a search changed ("from: to"), and the first text it found. */
const read = async (/** @type {string} */ q, /** @type {any} */ o = {}) => { const r = await E.search(q, o); return [(r.corrections || []).map((/** @type {any} */ c) => c.from + ': ' + c.to).join(', '), refs(r)[0]]; };

it('of the words near it in the texts, the one meant', () => {
  for (const [typed, held, meant, slips = 1] of /** @type {[string, Record<string, number>, string | null, number?][]} */ ([
    ['wrold', { world: 5, would: 90 }, 'world'], ['erath', { earth: 700, wrath: 3000 }, 'earth'], ['sabath', { sabtah: 1, sabbath: 160 }, 'sabbath'], ['loak', { cloak: 30, look: 700 }, 'look'], ['agin', { gain: 60, again: 900 }, 'again'],
    ['whot', { who: 5000, what: 3000 }, 'what'], ['shepard', { shepherd: 3 }, 'shepherd'], ['barabas', { barnabas: 29, barabbas: 17 }, 'barabbas'], ['barrabas', { barnabas: 29, barabbas: 11 }, 'barabbas', 2],
    ['salomon', { salmon: 8, solomon: 250 }, 'solomon'], ['farisees', { foresees: 2, pharisees: 90 }, 'pharisees'], ['repentant', { unrepentant: 2, repentance: 122 }, 'repentance', 2], ['tiene', { then: 900 }, null],
    ['pashent', { present: 160, patient: 20 }, 'patient'], ['gentials', { genitals: 1, gentiles: 130 }, 'gentiles', 2],
  ])) expect([typed, nearestWord(typed, held, slips)]).toEqual([typed, meant]);
  const near = { goats: 130, ghost: 90 }, beside = (/** @type {string} */ w) => (w === 'ghost' ? Math.log(91) : 0);
  expect([nearestWord('goast', near, 1), nearestWord('goast', near, 1, undefined, beside)]).toEqual(['goats', 'ghost']);   // ("holy goast")
});

describe('a slip', () => {
  it.each(Object.entries({
    'beleive': ['beleive: believe', 'Matthew 9:28'], 'recieve': ['recieve: receive', 'Matthew 21:22'], 'the lord is my shepard': ['shepard: shepherd', 'Psalms 23:1'], 'a little tleep a little slumber': ['tleep: sleep', 'Proverbs 6:10'],
    'in the begining god creatd': ['begining: beginning, creatd: created', 'Genesis 1:1'],   // (though "begin" is a word of it)
    'slambour': ['slambour: slumber', 'Proverbs 6:9'], 'wat is truth': ['wat: what', 'John 18:38'], 'holy goast': ['goast: ghost', undefined], 'goast': ['goast: goats', undefined],
    'isreal': ['isreal: israel', 'Matthew 8:10'],   // (no "is real")
    'faroh': ['faroh: pharaoh', 'Exodus 5:2'], 'ritchous': ['ritchous: righteous', 'Matthew 5:45'],
    'the lordis my shepherd': ['lordis: lord is', 'Psalms 23:1'], 'inthe beginning god': ['inthe: in the', 'Genesis 1:1'], 'kirjathjerim': ['kirjathjerim: kirjath jearim', '1 Samuel 7:1'], 'longtime': ['longtime: long time', '1 Samuel 7:1'],
    'chosen by godd': ['godd: god', '1 Peter 2:4'], 'the sun of god': ['sun: son', 'Matthew 27:54'],
  }))('%s', async (q, [changed, first]) => {
    const is = await read(q);
    expect(first ? is : [is[0], undefined]).toEqual([changed, first]);
  });
  it('is searched as if it had been spelt right, by the words like it too', async () => {
    for (const [slip, meant, like] of [['the lord is my shephard', 'the lord is my shepherd', 'Psalms 23:1'], ['mercey', 'mercy', 'Volume One · Letter 1']]) {
      const found = refs(await E.search(slip));
      expect([slip, found]).toEqual([slip, refs(await E.search(meant))]);
      expect(found).toContain(like);
    }
  });

  it('in a passage’s name opens the passage, marks and all', async () => {
    for (const [q, book, changed] of [['loins den', 'daniel', 'loins: lions'], ['loins, den', 'daniel', 'loins: lions'], ['loin’s den', 'daniel', 'loins: lions'], ['the hose on the rock', 'matthew', 'hose: house'], ['lions, den', 'daniel', '']]) {
      const r = await E.search(q);
      expect([q, r.parsed.kind, r.parsed.bookId, (await read(q))[0]]).toEqual([q, 'named-passage', book, changed]);
    }
    for (const [q, o] of /** @type {[string, any][]} */ ([['mouse on the rock', {}], ['house on the roc', {}], ['loins den', { asTyped: true }]])) expect([q, (await E.search(q, o)).parsed.kind, (await read(q, o))[0]]).toEqual([q, 'text', '']);   // (a line; one he is typing; his own words)
  });
});

describe('no slip', () => {
  it('a word as the texts have it, whatever more common word is near it, and what it marks', async () => {
    for (const [q, at, not] of [['son', 'Matthew 27:54', 'Volume One · Letter 1'], ['one', 'Romans 13:8', 'Genesis 1:1'], ['peace', 'Psalms 4:8', 'Volume One · Letter 1']]) {
      const r = await E.search(q);
      expect([q, r.corrections, refs(r).includes(at), refs(r).includes(not)]).toEqual([q, [], true, false]);
      for (const { terms } of r.results) expect([q, terms.every((/** @type {string} */ t) => t.startsWith(q))]).toEqual([q, true]);
    }
  });
  it.each(Object.entries({
    'the great godd': 'Acts 19:27', 'great godd': null,   // (he is still typing it)
    'endor': '1 Samuel 28:7', 'kirjathjearim': '1 Samuel 7:1',   // (names in two words)
    'el que tiene oidos que oiga': null, 'cuando dormire': null, 'zorbplex quaffnim tleep': null, '316': null, 'fe': null, 'fo': null, 'beatitudes': 'nothing',   // (its card is the answer)
  }))('%s', async (q, first) => { const [changed, is = 'nothing'] = await read(q); expect([changed, first && is]).toEqual(['', first]); });

  it('a real word no text says is named, and its like offered, never searched', async () => {
    expect(await E.search('sleet')).toMatchObject({ corrections: [], absent: ['sleet'], results: [], instead: [{ from: 'sleet', to: 'sleep' }] });
    expect(await E.search('sleet in safety')).toMatchObject({ corrections: [], absent: ['sleet'], results: [{ doc: { ref: 'Psalms 4:8' } }] });
    expect(await E.search('lie down in peach')).toMatchObject({ corrections: [], instead: [{ from: 'peach', to: 'peace' }], results: [{ doc: { ref: 'Psalms 4:8' } }] });
    for (const q of ['peach', 'police of water']) expect([q, await E.search(q)]).toMatchObject([q, { absent: [q.split(' ')[0]], instead: [] }]);   // (nothing like it stands there)
    expect((await E.search('humour')).absent).toEqual(['humour']);   // (as he spells it)
  });
  it('where a word is no word at all the others are not guessed at, and the near one is offered', async () => {
    expect(await E.search('zorbplex tleep')).toMatchObject({ corrections: [], nearWords: [{ from: 'tleep', to: 'sleep' }] });
  });
});

// A name with a mark in it was searched again for ever, and the page never answered.
it('a name that no text says comes back, marks and all', async () => {
  const plain = refs(await E.search('climate change'));
  for (const q of ['climate, change', 'climate change,', 'Climate: change', 'climate — change', '"climate change', '"climate change"']) expect([q, (await E.search(q)).corrections || []]).toEqual([q, []]);
  expect(refs(await E.search('climate, change'))).toEqual(plain);
});
