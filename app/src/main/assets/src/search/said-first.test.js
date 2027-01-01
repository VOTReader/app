/* The verse that is the typed line before the letters that quote it (2026-12-31). */
import { describe, it, expect } from 'vitest';
import { saidFirst, ownWords } from './said-first.js';
import { lineAsCompared } from './compared.js';

const verse = (/** @type {string} */ ref, /** @type {string} */ text, more = {}) => ({ doc: { kind: 'verse', ref, text }, ...more });
const letter = (/** @type {string} */ title) => ({ doc: { kind: 'letter', ref: title, title, text: '' } });
const order = (/** @type {any[]} */ results, /** @type {string} */ typed, more = {}) => saidFirst({ results, parsed: { kind: 'text' }, ...more }, typed).results.map((/** @type {any} */ e) => e.doc.ref);
const says = (/** @type {string} */ text, /** @type {string} */ typed) => ownWords(text, lineAsCompared(typed));

describe('a saying everyone knows', () => {
  const judge = letter('Judge Not Others'), john = verse('John 19:30', 'So when Jesus had received the sour wine, He said, “It is finished!” And bowing His head, He gave up His spirit.'), james = verse('James 1:15', 'and sin, when it is finished, bringeth forth death.');

  it('has its verse before the letters that quote it, every other text in its place', () => {
    expect(order([judge, letter('Unleavened'), john, letter('Stricken'), james], 'it is finished')).toEqual(['John 19:30', 'Judge Not Others', 'Unleavened', 'Stricken', 'James 1:15']);
    // (while its last word is typed, and in the words of the Bible it was found in)
    expect(order([judge, john], 'It is finishe')[0]).toBe('John 19:30');
    expect(order([judge, verse('Matthew 7:7', 'Ask, and it will be given to you', { words: 'seek, and ye shall find; knock' })], 'seek and ye shall find')[0]).toBe('Matthew 7:7');
  });

  it('leaves a letter titled with it first, and a verse that only has it among others', () => {
    expect(order([letter('I Am With You Always'), verse('Matthew 28:20', 'and lo, I am with you always, even to the end of the age.')], 'i am with you alw')[0]).toBe('I Am With You Always');
    // (the first verse is the one looked at: the order of a side is the search's own)
    expect(order([judge, verse('Ezra 6:20', 'for all the children of Israel who ate'), verse('Ezra 6:16', 'Then the children of Israel, the priests')], 'the children of israel')[0]).toBe('Judge Not Others');
    expect(order([judge, john], 'it is')[0]).toBe('Judge Not Others');
    expect(order([judge, john], 'it is finished', { parsed: { kind: 'named-passage' } })[0]).toBe('Judge Not Others');
    expect(order([judge, john], 'it is finished', { asked: { from: 'finished' } })[0]).toBe('Judge Not Others');
  });

  it('and one still being typed, when a verse of his own Bible begins with it ("in the beginning was t")', () => {
    const word = verse('John 1:1', 'In the beginning was the Word, and the Word was with God, and the Word was God.'), praise = letter('The One Worthy of All Praise');
    for (const q of ['in the beginning was', 'in the beginning was t', 'in the beginning was the w']) expect([q, order([praise, word], q)[0]]).toEqual([q, 'John 1:1']);
    // (three words begin too much, and another Bible's verse is not what he reads)
    expect(order([praise, word], 'in the beginning')[0]).toBe('The One Worthy of All Praise');
    expect(order([praise, verse('1 Peter 3:9', 'not returning evil for evil', { wording: 'net', words: 'Do not return evil for evil or insult for insult' })], 'do not return evil for')[0]).toBe('The One Worthy of All Praise');
  });

  it('is one with a stop on each side, or a word that only joins it to the rest', () => {
    for (const [text, typed] of [['He who does not love does not know God, for God is love.', 'god is love'], ['Resist the devil and he will flee from you.', 'resist the devil'], ['Blessed are the meek, For they shall inherit', 'blessed are the meek'], ['the truth—I am the way—and', 'i am the way'], ['“I AM WHO I AM.”', 'i am who i am']]) expect([text, says(text, typed)]).toEqual([text, true]);
    for (const [text, typed] of [['We know that the God is love of', 'god is love'], ['and called its name, The-LORD-Is-My-Banner;', 'the lord is my'], ['The fear of the LORD is the beginning', 'the fear of the lord'], ['You shall not kill them.', 'you shall not kill']]) expect([text, says(text, typed)]).toEqual([text, false]);
  });
});
