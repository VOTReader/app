/* search/confidence.js: the confidence a search result carries for the screen (search W2, 2026-12-02). */
import { describe, it, expect } from 'vitest';
import { confidenceOf } from './confidence.js';

const STOP = new Set(['the', 'is', 'my', 'of', 'a', 'in']);
const isStop = (w) => STOP.has(w);
const hit = (terms, extra) => ({ score: 1, doc: { kind: 'letter' }, terms, ...extra });
const text = (parsedTerms, results, more) => ({ parsed: { kind: 'text' }, parsedTerms, results, corrections: [], ...more });

describe('confidenceOf', () => {
  it('a card answers for sure', () => {
    expect(confidenceOf({ parsed: { kind: 'ref-bible' }, results: [] }, isStop)).toBe('sure');
    expect(confidenceOf({ parsed: { kind: 'ref-letter' }, results: [] }, isStop)).toBe('sure');
  });
  it('nothing shown is none', () => {
    expect(confidenceOf(text(['zorbplex'], []), isStop)).toBe('none');
  });
  it('words no text holds, shown only what the meaning found, is none ("zorbplex quaffnim tleep")', () => {
    const r = text(['zorbplex', 'quaffnim', 'tleep'], [hit([], { byMeaning: true }), hit([], { byMeaning: true })]);
    expect(confidenceOf(r, isStop)).toBe('none');
  });
  it('most typed words in no text is none (Spanish: "el" and "que" alone are held)', () => {
    const r = text(['el', 'que', 'tiene', 'oidos', 'que', 'oiga'], [hit(['el']), hit(['que']), hit([], { byMeaning: true })]);
    expect(confidenceOf(r, isStop)).toBe('none');
  });
  it('a lead the meaning found, words held only lower down, is weak', () => {
    const r = text(['seven', 'trumpets'], [hit([], { byMeaning: true }), hit(['seven', 'trumpets'])]);
    expect(confidenceOf(r, isStop)).toBe('weak');
  });
  it('a lead holding under half the words is weak', () => {
    const r = text(['faith', 'works', 'dead'], [hit(['faith']), hit(['works']), hit(['dead'])]);
    expect(confidenceOf(r, isStop)).toBe('weak');
  });
  it('a quote held close together is sure; the same words apart are likely', () => {
    expect(confidenceOf(text(['faith', 'without', 'works', 'dead'], [hit(['faith', 'without', 'works', 'dead'], { close: true })]), isStop)).toBe('sure');
    expect(confidenceOf(text(['faith', 'without', 'works', 'dead'], [hit(['faith', 'without', 'works', 'dead'], { close: false })]), isStop)).toBe('likely');
  });
  it('a word held in another form or by its start counts as held', () => {
    expect(confidenceOf(text(['prays'], [hit(['pray'])]), isStop)).toBe('sure');
    expect(confidenceOf(text(['faith'], [hit(['faithful'])]), isStop)).toBe('sure');
  });
  it('a corrected word held is likely, not sure', () => {
    const r = text(['lord', 'shepherd'], [hit(['lord', 'shepherd'], { close: true })], { corrections: [{ from: 'shepard', to: 'shepherd' }] });
    expect(confidenceOf(r, isStop)).toBe('likely');
  });
  it('typed punctuation and accents are cleaned the way the index cleans them (hub review 12-03)', () => {
    // "faith?" and "what is grace?" read as words no text holds: "Nothing close", the real results hidden.
    expect(confidenceOf(text(['faith?'], [hit(['faith'])]), isStop)).toBe('sure');
    expect(confidenceOf(text(['what', 'is', 'grace?'], [hit(['what', 'grace'], { close: true })]), isStop)).toBe('sure');
    expect(confidenceOf(text(['love,', 'joy,', 'peace'], [hit(['love', 'joy', 'peace'], { close: true })]), isStop)).toBe('sure');
    // a pasted verse with its commas, colon and full stop
    const verse = ['for', 'god', 'so', 'loved', 'the', 'world,', 'that', 'he', 'gave', 'his', 'only', 'begotten', 'son:'];
    const held = ['for', 'god', 'so', 'loved', 'world', 'that', 'he', 'gave', 'his', 'only', 'begotten', 'son'];
    expect(confidenceOf(text(verse, [hit(held, { close: true })]), isStop)).toBe('sure');
    // the Spanish edition: accents fold as in the index
    expect(confidenceOf(text(['señor'], [hit(['senor'])]), isStop)).toBe('sure');
    expect(confidenceOf(text(['jehová', 'es', 'mi', 'pastor'], [hit(['jehova', 'es', 'mi', 'pastor'], { close: true })]), isStop)).toBe('sure');
    // a quoted must-phrase of several words counts each word
    expect(confidenceOf(text(['lord is my shepherd'], [hit(['lord', 'shepherd'], { close: true })]), isStop)).toBe('sure');
  });
  it('a typed word that is only punctuation is no word', () => {
    expect(confidenceOf(text(['faith', '?'], [hit(['faith'])]), isStop)).toBe('sure');
  });
});
