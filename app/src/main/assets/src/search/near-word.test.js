/* search/near-word.test.js — how near one spelling is to another, and when a real word may be a slip of a held one. */
import { describe, it, expect } from 'vitest';
import { nearestWord, otherForm, realWord, mayBeSlip, slipCost, standsBeside, skeleton, sound } from './near-word.js';

describe('the list of real words', () => {
  const list = ' police dessert>desert york ';
  it('says a word is on it, and the held word it is most often a slip of', () => {
    expect(realWord(list, 'police')).toBe('');
    expect(realWord(list, 'york')).toBe('');
    expect(realWord(list, 'dessert')).toBe('desert');
  });
  it('a word that is not on it, only named as a slip or part of one, is null', () => {
    for (const w of ['desert', 'polic', 'olice', 'ork', 'yorks']) expect(realWord(list, w), w).toBeNull();
    expect(realWord('', 'york')).toBeNull();
  });
  it('names the other form the texts say a word in, apart from what it says of the word itself', () => {
    const both = ' cremation dessert>desert cremation=cremate protection=protect ';
    expect([otherForm(both, 'protection'), otherForm(both, 'cremation'), realWord(both, 'cremation')]).toEqual(['protect', 'cremate', '']);
    expect([otherForm(both, 'protect'), otherForm(both, 'dessert'), otherForm('', 'protection'), realWord(both, 'protection')]).toEqual(['', '', '', null]);
  });
});

describe('a real word as a slip, by the words beside it', () => {
  it('one slip, or the same four consonants by ear, after the same first letter', () => {
    for (const [w, h] of [['pirate', 'pilate'], ['chafe', 'chaff'], ['manager', 'manger'], ['prosecution', 'persecution'], ['gory', 'glory'], ['fiend', 'friend']]) expect(mayBeSlip(w, h), w).toBe(true);
    for (const [w, h] of [['york', 'work'], ['pork', 'work'], ['police', 'place'], ['cat', 'cut'], ['gambling', 'humbling'], ['desert', 'desert']]) expect(mayBeSlip(w, h), w).toBe(false);
  });
  const isStop = (/** @type {string} */ w) => ['in', 'a', 'the', 'and', 'of', 'to'].includes(w);
  const text = 'laid him in a manger and pontius pilate the lion of judah'.split(' ');
  it('counts the words in a row, the near word among them', () => {
    expect(standsBeside(text, 'pilate', ['pontius'], [], isStop)).toBe(2);
    expect(standsBeside(text, 'manger', ['away', 'in', 'a'], [], isStop)).toBe(3);
    expect(standsBeside(text, 'lion', ['the'], ['of', 'judah'], isStop)).toBe(4);
  });
  it('a word of its own near it counts least', () => {
    const wheat = 'gather his wheat into the barn but the chaff he will burn'.split(' ');
    expect(standsBeside(wheat, 'chaff', ['wheat', 'and'], [], isStop)).toBe(1);
    expect(standsBeside(wheat, 'chaff', ['gather', 'and'], [], isStop)).toBe(0);
  });
  it('one small word beside it says nothing, nor does a word that stands elsewhere', () => {
    expect(standsBeside(text, 'manger', ['a'], [], isStop)).toBe(0);
    expect(standsBeside(text, 'laid', ['judah'], [], isStop)).toBe(0);
    expect(standsBeside(text, 'glory', ['pontius'], [], isStop)).toBe(0);
  });
});

describe('the nearest word to a misspelt one', () => {
  it('by the slip, then by the texts; heard by three consonants or more', () => {
    expect(nearestWord('wrold', { world: 5, would: 90 }, 1)).toBe('world');
    // but not to a word next to nobody says, when a likely slip away stands one they do
    expect(nearestWord('sabath', { sabtah: 1, sabbath: 160 }, 1)).toBe('sabbath');
    expect(nearestWord('erath', { earth: 700, wrath: 300 }, 1)).toBe('earth');
    expect(nearestWord('shepard', { shepherd: 3 }, 1)).toBe('shepherd');
    expect(nearestWord('tiene', { then: 900 }, 1)).toBeNull();
    expect(nearestWord('fath', { faith: 40, bath: 2 }, 1, (w) => w !== 'faith')).toBe('bath');
    // a soft c is heard as an s
    expect([skeleton('deciple'), skeleton('disciple'), skeleton('scripture'), skeleton('ceiling')]).toEqual(['dspl', 'dspl', 'scrptr', 'slng']);
  });
});

describe('what a slip costs (2026-12-25)', () => {
  it('a letter left out, a doubled one, a vowel for a vowel or a letter for one like it is one slip', () => {
    for (const [typed, meant] of [['fath', 'faith'], ['untill', 'until'], ['seperate', 'separate'], ['babtized', 'baptized']]) expect(slipCost(typed, meant), typed).toBe(1);
    expect(slipCost('farisees', 'pharisees')).toBe(0); // the same letters to the ear
  });
  it('another consonant costs more, and a wrong first letter more again', () => {
    expect(slipCost('pirate', 'pilate')).toBeGreaterThan(slipCost('pirete', 'pirate'));
    expect(slipCost('nood', 'good')).toBeGreaterThan(slipCost('goon', 'good'));
  });
  it('the word meant is the one people misspell so', () => {
    expect(nearestWord('loak', { cloak: 30, look: 700 }, 1)).toBe('look');
    expect(nearestWord('agin', { gain: 60, again: 900 }, 1)).toBe('again');
    expect(nearestWord('whot', { who: 5000, what: 3000 }, 1)).toBe('what');
  });
  it('the words typed beside it settle what the spelling can not', () => {
    const near = { goats: 130, ghost: 90 };
    expect(nearestWord('goast', near, 1)).toBe('goats');
    expect(nearestWord('goast', near, 1, undefined, (w) => (w === 'ghost' ? Math.log(91) : 0))).toBe('ghost'); // "holy goast"
  });
});

describe('sound: a name as it is heard (2026-12-25)', () => {
  it('is the same for a name spelled by ear', () => {
    for (const [typed, held] of [['sinagog', 'synagogue'], ['zakeus', 'zacchaeus'], ['malkizedek', 'melchizedek'], ['filipians', 'philippians'], ['dalila', 'delilah'],
      ['gethsemany', 'gethsemane'], ['caifas', 'caiaphas'], ['farisees', 'pharisees'], ['propisiation', 'propitiation'], ['apostal', 'apostle'], ['steven', 'stephen'], ['hagger', 'hagar']]) expect([typed, sound(typed)]).toEqual([typed, sound(held)]);
  });
  it('is not when the vowels stand between other consonants, or an e is not said', () => {
    expect(sound('zakeus')).not.toBe(sound('sakes'));
    expect(sound('caifas')).not.toBe(sound('caves'));
    expect(sound('salomon')).not.toBe(sound('salmon'));
  });
  it('says nothing of a word of fewer than three consonants', () => {
    for (const w of ['noah', 'judea', 'tiene', 'esau', 'the']) expect(sound(w)).toBe('');
  });
  it('settles which of two near words was meant', () => {
    expect(nearestWord('salomon', { salmon: 8, solomon: 250 }, 1)).toBe('solomon');
    expect(nearestWord('barrabas', { barnabas: 29, barabbas: 11 }, 2), 'the wrong letter doubled is one slip').toBe('barabbas');
    expect(nearestWord('repentant', { unrepentant: 2, repentance: 122 }, 2)).toBe('repentance'); // not its opposite
    expect(nearestWord('barabas', { barnabas: 29, barabbas: 17 }, 1)).toBe('barabbas');
    expect(nearestWord('farisees', { foresees: 2, pharisees: 90 }, 1)).toBe('pharisees');
    expect(nearestWord('wrold', { world: 400, ruled: 60 }, 1)).toBe('world');
  });
});
