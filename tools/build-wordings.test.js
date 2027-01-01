/* A line in any translation's words (Corbin 2026-12-31: "if there's a word for word match for a different translation, that's
   okay and expected"): the file of the app's Bibles, packed here, says every verse as each of them prints it, and the search
   (src/search/wordings.js) finds the verses that word a typed line. Synthetic texts only. */
import { describe, it, expect, beforeAll } from 'vitest';
import { packOf } from './build-wordings.mjs';
import { atOnce } from '../app/src/main/assets/src/search/shares.js';
import { findWordings, openWordings, placeOf, wordingsAt } from '../app/src/main/assets/src/search/wordings.js';

/** A chapter: its verses in order, null for one the translation lacks. @param {...(string|null)} texts */
const chapter = (...texts) => new Map(texts.flatMap((t, i) => (t ? [/** @type {[number, string]} */ ([i + 1, t])] : [])));
const open = (/** @type {any} */ T, /** @type {string[]} */ order, /** @type {string[]} */ ids) => atOnce(openWordings(Uint8Array.from(packOf(T, order, ids).whole).buffer));
/** Every wording of every verse, as text. */
const textsOf = (/** @type {any} */ W) => Array.from({ length: W.count }, (_, v) => wordingsAt(W, v).map((t) => t && Array.from(t, (w) => W.words[w]).join(' ')));

const IDS = ['nkjv', 'kjv', 'net', 'ebr', 'gnv'];
const BIBLES = {
  nkjv: {
    psalms: { 1: chapter('The LORD shall watch over your lamp; He shall guard your door.', 'And the keeper of Bethel shall sing forever.', 'His hand is on the gate, and'), 2: chapter('The watchman sings at the gate of the city.', 'Blessed is the porter.') },
    matthew: { 1: chapter('The porter opened the door by night.', 'And he saw the lamp.', 'And the lamp shone.') },
  },
  kjv: {
    psalms: { 1: chapter('The LORD shall watch over thy lamp: he shall guard thy door.', 'And the keeper of Beth-el shall sing for ever.', 'His hand is upon the gate, and'), 2: chapter('The watchman singeth at the gate of the city.', 'Blessed is the doorkeeper.') },
    matthew: { 1: chapter('The doorkeeper opened the door by night.', 'And he beheld the lamp.', 'And the lamp shone.') },
  },
  net: {
    psalms: { 1: chapter('The LORD will protect your light; he will stand at your door.', 'The keeper of Bethel will always sing.', 'His hand rests on the gate,'), 2: chapter('A guard is singing near the gate of the town.', 'Blessed is the porter.') },
    matthew: { 1: chapter('The porter opened the door at night.', 'He saw the lamp there.', null) },
  },
  ebr: {
    psalms: { 1: chapter('Yahweh, will keep thy light, he will stand at thy door.', 'The keeper of Beth-el will sing age-abidingly.', 'His hand is on the gate,'), 2: chapter('The watchman lifteth up his song beside the gate of the city.', 'How happy the porter!') },
    matthew: { 1: chapter('The porter opened the door in the night.', 'And he saw the lamp.', 'And the lamp shone.') },
  },
  gnv: {
    psalms: { 1: chapter('The Lord shall keepe thy lampe: he shall garde thy doore.', 'And the keeper of Beth-el shall sing for euer.', 'His hand is vpon the gate, and'), 2: chapter('The watchman singeth at the gate of the citie.', 'Blessed is the porter.') },
    matthew: { 1: chapter('The porter opened the doore by night.', 'And he sawe the lampe.', 'And the lampe shone.') },
  },
};
/** @type {any} */ let W;
beforeAll(() => { W = open(BIBLES, ['psalms', 'matthew'], IDS); });
const ask = (/** @type {string} */ typed, /** @type {any} */ more = {}) => findWordings(W, { typed, own: 'nkjv', ownNew: 'nkjv', small: ['the', 'and', 'of', 'is', 'at', 'he', 'his', 'shall', 'will', 'your', 'by', 'a', 'on', 'in'], ...more });
const found = (/** @type {any[]} */ list) => list.map((f) => `${f.place.join(' ')}: ${f.says.map((/** @type {any} */ s) => s[0]).join(' ')}`);
/** The words of the first wording that the typed ones stand in. */
const span = (/** @type {any} */ f) => { const [, text, a, z] = f.says[0]; return text.split(' ').slice(a, z).join(' '); };

describe('the file of the Bibles', () => {
  it('says every verse as each translation prints it, and which lacks it', () => {
    expect(textsOf(W)[0]).toEqual(IDS.map((e) => /** @type {any} */ (BIBLES)[e].psalms[1].get(1)));
    expect(textsOf(W)[7]).toEqual(['And the lamp shone.', 'And the lamp shone.', null, 'And the lamp shone.', 'And the lampe shone.']);
    expect([0, 3, 7].map((v) => placeOf(W, v))).toEqual([['psalms', 1, 1], ['psalms', 2, 1], ['matthew', 1, 3]]);
  });

  it('holds long verses, long words out, and more words than two bytes name', () => {
    // 13,000 words, 200 to a verse; the second Bible leaves forty in a row out, puts one in, and goes on
    const word = (/** @type {number} */ n) => 'w' + n.toString(36), verse = (/** @type {number} */ v) => Array.from({ length: 200 }, (_, i) => word(v * 200 + i));
    const verses = Array.from({ length: 65 }, (_, v) => verse(v)), other = verses.map((t) => [...t.slice(0, 70), ...t.slice(110, 180), 'instead', ...t.slice(181)]);
    const T = { one: { matthew: { 1: chapter(...verses.map((t) => t.join(' '))) } }, two: { matthew: { 1: chapter(...other.map((t) => t.join(' '))) } } };
    const texts = textsOf(open(T, ['matthew'], ['one', 'two']));
    expect(texts[64]).toEqual([verses[64].join(' '), other[64].join(' ')]);
    expect(texts).toHaveLength(65);
  });
});

describe('a line as another translation words it', () => {
  it('is found word for word, with who says it and the words it stands in', () => {
    const { line } = ask('the lord will keep your light');
    expect(found(line)).toEqual(['psalms 1 1: ebr']);
    expect(span(line[0])).toBe('Yahweh, will keep thy light,');
  });

  it('while its last word is half typed', () => {
    expect(found(ask('the watchman lifteth up his so').line)).toEqual(['psalms 2 1: ebr']);
    expect(found(ask('the watchman lifteth up his xo').line)).toEqual([]);
  });

  it('is his own Bible’s when that prints it as typed: nobody else is asked', () => {
    expect(ask('the keeper of bethel shall sing')).toEqual({ line: [], words: [], near: [], weight: [] });
    expect(found(ask('blessed is the doorkeeper').line)).toEqual(['psalms 2 2: kjv']);
  });

  it('so too when a space is all that differs, or his Name as his Bible writes it', () => {
    expect(ask('bethel shall sing for ever').line).toEqual([]);
    expect(ask('bethel shall sing forever', { own: 'kjv' }).line).toEqual([]);
    expect(ask('the lord will keep thy light', { own: 'ebr' }).line).toEqual([]);
    expect(found(ask('yahweh shall watch over your lamp').line)).toEqual(['psalms 1 1: nkjv kjv']);
  });

  it('with an old word typed that his Bible words anew, everybody who says it is there, his own too', () => {
    expect(found(ask('the lord shall watch over thy lamp').line)).toEqual(['psalms 1 1: nkjv kjv']);
  });

  it('goes on from the end of a verse into the next', () => {
    const { line } = ask('his hand is upon the gate and the watchman singeth');
    expect(found(line)).toEqual(['psalms 1 3: kjv gnv']);
    expect(span(line[0])).toBe('His hand is upon the gate, and');
  });

  it('is the same line with a hyphen, in one word or in two', () => {
    for (const typed of ['the keeper of beth-el will sing', 'the keeper of bethel will sing', 'the keeper of beth el will sing']) expect(found(ask(typed).line), typed).toEqual(['psalms 1 2: ebr']);
    expect(found(ask('bethel shall sing forever', { own: 'net' }).line)).toEqual(['psalms 1 2: nkjv kjv gnv']);
  });

  it('is the same line with a word printed in two, "for ever", and found by its parts as well', () => {
    const wide = (/** @type {any} */ f) => f.says.map((/** @type {any} */ s) => s[0] + ': ' + s[1].split(' ').slice(s[2], s[3]).join(' ').replace(/\u00a0/g, '_'));
    expect(ask('keeper of bethel shall sing forever', { own: 'net', ownNew: 'net' }).line.map(wide)).toEqual([['nkjv: keeper of Bethel shall sing forever.', 'kjv: keeper of Beth-el shall sing for_ever.', 'gnv: keeper of Beth-el shall sing for_euer.']]);
    expect(ask('keeper of bethel shall sing for ever', { own: 'net', ownNew: 'net' }).line).toHaveLength(1);
    expect(found(ask('ever bethel', { own: 'net', ownNew: 'net' }).words)).toEqual(['psalms 1 2: kjv gnv']);
  });

  it('begins at a word’s start', () => {
    expect(ask('eeper of beth-el will sing').line).toEqual([]);
    expect(ask('he will stand at thy door').line).toHaveLength(1);
    expect(ask('e will stand at thy door').line).toEqual([]);
  });

  it('is the Geneva’s in its old spelling and in today’s', () => {
    for (const typed of ['the lord shall keepe thy lampe', 'the lord shall keep thy lamp']) expect(found(ask(typed).line), typed).toEqual(['psalms 1 1: gnv']);
  });

  it('is found however far on it stands, when nearly every verse has its words but the last ("do not be afraid")', () => {
    const before = Array.from({ length: 700 }, () => 'He will not be in the city.'), last = { matthew: { 1: chapter('And the lamp shone.') } };
    const far = open({ nkjv: { psalms: { 1: chapter(...before, 'His heart will rest.') }, ...last }, net: { psalms: { 1: chapter(...before, 'He will not be afraid.') }, ...last } }, ['psalms', 'matthew'], ['nkjv', 'net']);
    for (const typed of ['he will not be afraid', 'he will not be afr']) expect(found(findWordings(far, { typed, own: 'nkjv', ownNew: 'nkjv', small: ['he', 'will', 'not', 'be'] }).line)).toEqual(['psalms 1 701: net']);
  });

  it('is looked for in the book and the chapters searched', () => {
    expect(found(ask('the watchman singeth at the gate', { book: 'psalms', chapters: [2, 2] }).line)).toEqual(['psalms 2 1: kjv gnv']);
    expect(ask('the watchman singeth at the gate', { book: 'psalms', chapters: [1, 1] }).line).toEqual([]);
    expect(ask('the watchman singeth at the gate', { book: 'matthew' }).line).toEqual([]);
  });

  it('"his own" is another Bible in the New Testament beside the Septuagint', () => {
    expect(ask('he saw the lamp there', { own: 'ebr', ownNew: 'net' }).line).toEqual([]);
    expect(found(ask('he saw the lamp there', { own: 'net', ownNew: 'ebr' }).line)).toEqual(['matthew 1 2: net']);
  });
});

describe('a few words, and a line with a slip in it', () => {
  it('all its words, in any order, where his own Bible has not all of them', () => {
    const { words, line } = ask('light keep');
    expect(line).toEqual([]);
    expect(found(words)).toEqual(['psalms 1 1: ebr']);
    expect(span(words[0])).toBe('keep thy light,');
    expect(found(ask('bethel', { own: 'none' }).words)).toEqual(['psalms 1 2: nkjv kjv net ebr gnv']);
    expect(ask('bethel').words).toEqual([]);
  });

  it('the verses holding most of a line that nobody says as typed, and what each of its words weighs', () => {
    const typed = 'the lord will protect your lightt and stand near', forms = typed.split(' ').slice(1).map((w) => [w === 'lightt' ? 'light' : w]);
    const { near, weight, line } = ask(typed, { forms });
    expect(line).toEqual([]);
    expect(near[0].place).toEqual(['psalms', 1, 1]);
    expect(near[0].says.map((s) => s[0])).toContain('net');
    expect(weight).toHaveLength(forms.length);
    expect(weight.every((w) => w > 0)).toBe(true);
  });
});
