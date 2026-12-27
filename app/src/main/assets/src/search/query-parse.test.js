import { describe, it, expect } from 'vitest';
import { parseTextQuery, applyCorrections } from './query-parse.js';

describe('parseTextQuery', () => {
  it('parses a fully-quoted phrase', () => {
    const r = parseTextQuery('"the lord is my shepherd"');
    expect(r.phrase).toBe('the lord is my shepherd');
    expect(r.terms).toEqual([]);
  });

  it('parses bare terms (lowercased)', () => {
    const r = parseTextQuery('Mercy Grace');
    expect(r.phrase).toBeNull();
    expect(r.terms).toEqual(['mercy', 'grace']);
  });

  it('parses +required and -excluded operators', () => {
    const r = parseTextQuery('grace +mercy -wrath');
    expect(r.terms).toEqual(['grace']);
    expect(r.must).toEqual(['mercy']);
    expect(r.mustNot).toEqual(['wrath']);
  });

  it('eats boolean glue words (AND/OR/NOT)', () => {
    const r = parseTextQuery('mercy AND grace OR peace');
    expect(r.terms).toEqual(['mercy', 'grace', 'peace']);
  });

  it('extracts an embedded phrase alongside terms', () => {
    const r = parseTextQuery('"still small voice" elijah');
    expect(r.phrase).toBe('still small voice');
    expect(r.terms).toEqual(['elijah']);
  });

  /* A second quoted phrase replaced the first (sweep low, REPORT.md:646): '"still small voice" "mount horeb"'
     searched only "mount horeb". The first stays the phrase; each later one is a run the text must hold. */
  it('keeps every quoted phrase: the first is the phrase, a later one is required', () => {
    const r = parseTextQuery('"still small voice" "mount horeb" elijah');
    expect(r.phrase).toBe('still small voice');
    expect(r.must).toEqual(['mount horeb']);
    expect(r.terms).toEqual(['elijah']);
  });

  it('always reports kind text + a cleanQuery', () => {
    const r = parseTextQuery('Love One Another');
    expect(r.kind).toBe('text');
    expect(r.cleanQuery).toBe('love one another');
  });
});

// 12-26: "talents," is no word of the synonym list, so with its comma the word lost its related words
describe('parseTextQuery: the marks about a word are no part of it', () => {
  it('a comma, a bracket, a dash or an open quotation mark goes, a mark alone is no word', () => {
    expect(parseTextQuery('Talents, virgins; (grace) \u2013 \u201Cfaith & works\u2026').terms).toEqual(['talents', 'virgins', 'grace', 'faith', 'works']);
    expect(parseTextQuery('- + ?!').terms).toEqual([]);
  });
  it('an apostrophe, a number\'s own comma and a word\'s own hyphen stay', () => {
    expect(parseTextQuery("the Lord\u2019s 144,000 first-born, th'").terms).toEqual(['the', 'lord\u2019s', '144,000', 'first-born', "th'"]);
  });
  it('a +word and a -word lose their marks too', () => {
    const r = parseTextQuery('grace +faith, -works! -');
    expect([r.terms, r.must, r.mustNot]).toEqual([['grace'], ['faith'], ['works']]);
  });
});

/* search200 bugcheck #3: "fear not", "judge not", "love not the world" lost their "not" (the parse ate any case of
   NOT/OR/AND as boolean glue). Only the operators typed in capitals are glue; a query typed all in capitals keeps them. */
describe('parseTextQuery: lower-case not/or/and are words', () => {
  it('keeps "not", "or" and "and" typed in lower case', () => {
    expect(parseTextQuery('fear not').terms).toEqual(['fear', 'not']);
    expect(parseTextQuery('love not the world').terms).toEqual(['love', 'not', 'the', 'world']);
    expect(parseTextQuery('judge Not').terms).toEqual(['judge', 'not']);
  });
  it('still eats NOT, OR and AND typed in capitals beside other words', () => {
    expect(parseTextQuery('mercy AND grace').terms).toEqual(['mercy', 'grace']);
    expect(parseTextQuery('faith OR works').terms).toEqual(['faith', 'works']);
  });
  it('a query typed all in capitals keeps them as words', () => {
    expect(parseTextQuery('FEAR NOT').terms).toEqual(['fear', 'not']);
  });
});

/* tests-9 item 16: applyCorrections was never called (query-parse branch 61.53%
   at the claim-time re-check — the whole function sat uncovered), and two
   parseTextQuery edges had never run: an empty query and an empty quoted part. */
describe('parseTextQuery: empty query and empty quoted part', () => {
  it('an empty query matches nothing and parses to empty everything', () => {
    expect(parseTextQuery('')).toEqual({
      kind: 'text', phrase: null, cleanQuery: '', must: [], mustNot: [], terms: [],
    });
  });

  it('an empty quoted part is skipped, the words around it still parse', () => {
    const r = parseTextQuery('"" grace');
    expect(r.phrase).toBeNull();
    expect(r.terms).toEqual(['grace']);
  });
});

describe('applyCorrections — the engine\'s corrected query', () => {
  it('rewrites a word the engine corrected, leaves the rest alone', () => {
    expect(applyCorrections('grace mercy', [{ from: 'grace', to: 'favour' }])).toBe('favour mercy');
  });

  it('rewrites an accented typo the way the engine read it', () => {
    expect(applyCorrections('café', [{ from: 'cafe', to: 'coffee' }])).toBe('coffee');
  });

  it('rewrites a curly-apostrophe name through the kjv fold', () => {
    expect(applyCorrections('sha’ul', [{ from: 'shaul', to: 'saul' }])).toBe('saul');
  });

  it('rewrites a possessive by its word or with its "s", and leaves it one', () => {
    expect(applyCorrections("isreal's king", [{ from: 'isreal', to: 'israel' }])).toBe("israel's king");
    expect(applyCorrections('Loin\u2019s den', [{ from: 'loins', to: 'lions' }])).toBe("lion's den");
  });

  it('leaves a word whose token is not in the corrections map', () => {
    expect(applyCorrections('grace mercy', [{ from: 'peace', to: 'shalom' }])).toBe('grace mercy');
  });

  it('leaves a multi-token word alone even when its first half matches', () => {
    // kjvEncode("don't") is ['do', 'not'] — two tokens, so no single-token lookup.
    expect(applyCorrections("don't", [{ from: 'do', to: 'does' }])).toBe("don't");
  });

  it('leaves a thousands-separated number alone: the comma splits it into two words', () => {
    expect(applyCorrections('144,000', [{ from: '144000', to: '144001' }])).toBe('144,000');
  });

  it('an empty or missing query corrects to nothing', () => {
    expect(applyCorrections(null, [{ from: 'grace', to: 'favour' }])).toBe('');
    expect(applyCorrections('', [{ from: 'grace', to: 'favour' }])).toBe('');
  });

  it('missing corrections correct nothing', () => {
    expect(applyCorrections('grace', null)).toBe('grace');
    expect(applyCorrections('grace', undefined)).toBe('grace');
  });

  it('skips malformed correction entries and still applies the good ones', () => {
    const corrections = /** @type {any[]} */ ([null, { to: 'peace' }, { from: 'mercy' }, { from: 'grace', to: 'favour' }]);
    expect(applyCorrections('grace mercy', corrections)).toBe('favour mercy');
  });
});
