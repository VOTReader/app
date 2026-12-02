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
});
