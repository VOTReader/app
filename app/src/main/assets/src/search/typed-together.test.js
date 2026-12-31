/* A SPACE LEFT OUT, A NAME PRINTED IN TWO, A SLIP THAT BEGINS A WORD (2026-12-31). "the lordis my shepherd" was searched for lords
   and "inthe beginning" for nothing; "endor" missed the verse that prints "En Dor"; and "chosen by godd" kept its slip, for a goddess
   the other words have nothing to do with. Fixture texts only (no bench query). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini as E } from './engine.js';

const VOT_DATA = {
  STOP_WORDS_TRIMMED: new Set(['the', 'is', 'my', 'of', 'and', 'i', 'to', 'at', 'in', 'a', 'by', 'who', 'but']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: { ruth: 'ruth' }, BOOK_DISPLAY: { ruth: 'Ruth' },
  NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {}, VOLUME_COLLECTIONS: [],
  OT_BOOK_IDS: ['ruth'], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const TEXTS = [
  'The LORD is my shepherd; I shall not want.', 'The lords of the valley sought my shepherd.', 'The lords of the harvest came.',
  'In the beginning God created the heavens and the earth.', 'There is a woman who is a medium at En Dor.', 'The women drew water at the well.',
  'Rejected indeed by men, but chosen by God and precious.', 'The temple of the great goddess Diana was despised.',
  'The house of Israel gathered there.', 'The mercy of God is real and sure.',
];
const g = /** @type {any} */ (globalThis);
/** @type {any} */ let before;
beforeAll(async () => {
  before = window.VotSearchData;
  window.VotSearchData = VOT_DATA;
  g.BOOKS = { ruth: { id: 'ruth', title: 'Ruth', chapters: [{ num: 1, sections: [{ heading: '', verses: TEXTS.map((text, i) => ({ n: i + 1, text })) }] }] } };
  await E.init();
  E.setAlignLexicon(null, ' police york ');   // the real words no text here has
});
afterAll(() => { E.setAlignLexicon(null); window.VotSearchData = before; delete g.BOOKS; });

/** The first text's words, and what was read for what. @param {string} q */
async function said(q) {
  const r = await E.search(q, { synonyms: false });
  return [r.results[0] && r.results[0].doc.text, (r.corrections || []).map((/** @type {any} */ c) => c.from + ': ' + c.to), r.absent || []];
}

describe('a space left out', () => {
  it('is put back where some text says the two words with the ones beside them', async () => {
    expect(await said('the lordis my shepherd')).toEqual([TEXTS[0], ['lordis: lord is'], []]);
    expect(await said('inthe beginning god')).toEqual([TEXTS[3], ['inthe: in the'], []]);
  });
  it('...and nowhere else: a slip that falls into two words is still that slip', async () => {
    expect(await said('the house of isreal')).toEqual([TEXTS[8], ['isreal: israel'], []]);
  });
});

it('a name some text prints in two words is found typed as one', async () => {
  expect(await said('the water at endor')).toEqual([TEXTS[4], [], []]);   // (both words of it, before the water)
  expect(await said('endor')).toEqual([TEXTS[4], [], []]);
});

describe('a last word that is none, and begins a longer one', () => {
  it('is a slip when no text has that longer word with the others', async () => {
    expect(await said('chosen by godd')).toEqual([TEXTS[6], ['godd: god'], []]);
  });
  it('is still being typed when one has', async () => {
    expect(await said('the great godd')).toEqual([TEXTS[7], [], []]);
  });
});
