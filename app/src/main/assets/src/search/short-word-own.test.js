/* A short word is itself (2026-12-24). "a man" under the Volumes marked "Many" as a find, and "war" listed warn and
   warning: a word of three or four letters found every longer one it starts. Fixture texts only (no benchmark query). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { VotSearchMini } from './engine.js';
import { isOwn, isShort } from './word-forms.js';
import { highlightSpans, landingSpot } from './snippet.js';

const VOT_DATA = {
  STOP_WORDS: new Set(['the', 'a', 'of', 'and', 'in', 'to', 'was']), STOP_WORDS_TRIMMED: new Set(['the', 'a', 'of', 'and', 'in', 'to', 'was']),
  SYNONYM_MAP: {}, BOOK_ABBREVS: {}, BOOK_DISPLAY: {}, NAMED_PASSAGES: [], NAMED_PASSAGE_INDEX: {}, COMMANDS: [], COMMAND_MAP: {}, VOLUME_TOKEN_MAP: {},
  VOLUME_COLLECTIONS: [{ id: 'v4', screen: 'vot-four-letter', dataVar: 'LETTERS_V4', prefaceVar: null, label: 'Volume Four' }],
  OT_BOOK_IDS: [], NT_BOOK_IDS: [], GENRE_GROUPS: {}, WORD_NUMS: {}, ROMAN_NUMS: {},
};
const letter = (num, title, v) => ({ id: 'l' + num, num, title, blocks: [{ type: 'para', segments: [{ t: 'text', v }] }] });
const GLOBALS = {
  BOOKS: {},
  LETTERS_V4: [
    letter(1, 'The Watch', 'The watchmen warn the city, and the warning is loud, and they warn again: warned, warned.'),
    letter(2, 'The Field', 'A war came to the valley and the plough stood idle.'),
    letter(3, 'The Hill', 'The wars of the kings were ended.'),
    ...[4, 5, 6, 7, 8].map((n) => letter(n, 'The Road ' + n, 'No war was in the land in those days, and the road lay open.')),
    letter(9, 'The Harvest', 'The wheat and the tares grew together until the harvest.'),
    ...[10, 11, 12, 13, 14, 15].map((n) => letter(n, 'The Pit ' + n, 'Black tar filled the pit beside the road.')),
    letter(16, 'The Shepherd', 'The shepherd counts the flock at evening.'),
  ],
};
const nums = (r) => r.results.map((x) => Number(String(x.doc.ref).split(' ').pop()));
const marked = (text, terms, typed) => highlightSpans(text, terms, typed).filter((s) => s.hit).map((s) => s.text);

describe('a short word the texts say reaches its own words alone', () => {
  let prev;
  beforeAll(async () => {
    prev = window.VotSearchData;
    window.VotSearchData = VOT_DATA;
    for (const k of Object.keys(GLOBALS)) globalThis[k] = GLOBALS[k];
    await VotSearchMini.init();
  });
  afterAll(() => {
    window.VotSearchData = prev;
    for (const k of Object.keys(GLOBALS)) delete globalThis[k];
  });

  it('its forms and the words made of it are its own; a word it only starts is not', () => {
    for (const [w, l] of [['sin', 'sinned'], ['sin', 'sinful'], ['king', 'kingdom'], ['burn', 'burnt'], ['love', 'lovers'], ['show', 'shown'], ['levi', 'levites']]) expect([w, l, isOwn(w, l)]).toEqual([w, l, true]);
    for (const [w, l] of [['man', 'many'], ['man', 'manner'], ['sea', 'search'], ['hear', 'heart'], ['sin', 'since'], ['moth', 'mother'], ['eve', 'ever'], ['see', 'seed']]) expect([w, l, isOwn(w, l)]).toEqual([w, l, false]);
    expect(['of', 'war', 'warn', 'heart'].map(isShort)).toEqual([false, true, true, false]);
  });

  it('"war" lists the texts that say war or wars, not warn and warning', async () => {
    const found = nums(await VotSearchMini.search('war'));
    expect(found).toContain(2);
    expect(found).toContain(3);
    expect(found).not.toContain(1);
  });

  it('beside another word it may be half typed: "wheat and tar" is still the wheat and the tares', async () => {
    expect(nums(await VotSearchMini.search('wheat and tar'))[0]).toBe(9);
  });

  it('a word no text says is being typed: "shep" finds the shepherd', async () => {
    const r = await VotSearchMini.search('shep');
    expect(nums(r)).toEqual([16]);
    expect(r.results[0].terms).toContain('shepherd');
  });

  it('a card marks the word, not a longer one it starts, unless the search matched that one', () => {
    expect(marked('The Apostles Worked Many Miracles for a man', ['man'], ['man'])).toEqual(['man']);
    expect(marked('Many men and a man’s sins', ['man'], ['man'])).toEqual(['man']);
    expect(marked('The shepherd', ['shep', 'shepherd'], ['shep'])).toEqual(['shepherd']);
  });

  it('a page opens on the word, not on a longer one before it', () => {
    const text = 'Many came to the gate and many went away. ' + 'The road was long and the night was cold. '.repeat(8) + 'Then a man stood up.';
    expect(landingSpot(text, ['man'], ['man']).start).toBeGreaterThan(300);
  });
});
