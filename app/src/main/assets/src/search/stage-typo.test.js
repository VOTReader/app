/* search/stage-typo.test.js — the typo fallback: a word nothing found, searched as its nearest spelling.
   First tests of typoFallback (stage-typo.js). The corrected search itself is real (stage-match.js
   accumulate); the spelling lookup (eng.searchCorrected / eng.formMisspelt) is a mock — the real ones
   need the MiniSearch index (engine.js:589/658). */
import { describe, it, expect, vi } from 'vitest';
import { typoFallback } from './stage-typo.js';

/* The score tables accumulate writes, as matchWords builds them. */
function makeCtx(overrides = {}) {
  return {
    unheard: [],
    heard: Object.create(null),
    heardOwn: Object.create(null),
    unitOpts: (unit) => ({ prefix: unit.literal, fuzzy: false }),
    navAlso: false,
    keyword: 'sheperd',
    spent: () => false,
    pause: async () => null,
    scoreMap: Object.create(null),
    termMask: Object.create(null),
    literalHit: Object.create(null),
    matchedTerms: Object.create(null),
    answersHits: Object.create(null),
    kjvScore: Object.create(null),
    kjvMask: Object.create(null),
    saidIn: { scriptures: 0, volumes: 0 },
    docLookup: Object.create(null),
    contentTyped: true,
    corrections: [],
    /** @type {any[]} */ nearWords: [],
    /** @type {any[]} */ lost: [],
    /** @type {any[]} */ absent: [],
    eng: {
      isStopTerm: () => false,
      searchCorrected: /** @type {any} */ (vi.fn(() => ({ res: [], to: undefined }))),
      formMisspelt: vi.fn(),
    },
    ...overrides,
  };
}

const SHEPERD = { term: 'sheperd', origin: 0, literal: true };
const SHEPHERD_HIT = [{ id: 'd1', score: 2, kind: 'verse', terms: ['shepherd'], kjv: 1 }];

describe('typoFallback', () => {
  it('does nothing under a card: navAlso means no typo guess', async () => {
    const ctx = makeCtx({ navAlso: true, unheard: [SHEPERD] });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.searchCorrected).not.toHaveBeenCalled();
    expect(ctx.corrections).toEqual([]);
  });

  it('does nothing with nothing unheard', async () => {
    const ctx = makeCtx({ unheard: [] });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.searchCorrected).not.toHaveBeenCalled();
    expect(ctx.corrections).toEqual([]);
  });

  it('skips a word its own forms already found (heardOwn)', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD], heardOwn: { 0: true } });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.searchCorrected).not.toHaveBeenCalled();
    expect(ctx.corrections).toEqual([]);
  });

  it('skips a number: "316" is not "16"', async () => {
    const ctx = makeCtx({ unheard: [{ term: '316', origin: 0, literal: true }] });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.searchCorrected).not.toHaveBeenCalled();
    expect(ctx.corrections).toEqual([]);
  });

  it('returns what the page turn returns when the run is spent', async () => {
    const ctx = makeCtx({
      unheard: [SHEPERD],
      spent: () => true,
      pause: async () => 'STOPPED',
    });
    expect(await typoFallback(ctx)).toBe('STOPPED');
    expect(ctx.eng.searchCorrected).not.toHaveBeenCalled();
  });

  it('goes on when the page turn returns nothing', async () => {
    const ctx = makeCtx({
      unheard: [SHEPERD],
      spent: () => true,
      pause: async () => null,
    });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'shepherd' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.searchCorrected).toHaveBeenCalledTimes(1);
    expect(ctx.corrections).toEqual([{ from: 'sheperd', to: 'shepherd' }]);
  });

  it('skips a word whose correction throws, and tries the next', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD, { term: 'creatd', origin: 1, literal: true }] });
    ctx.eng.searchCorrected
      .mockImplementationOnce(() => { throw new Error('no index'); })
      .mockReturnValueOnce({ res: [{ id: 'd2', score: 1, kind: 'verse', terms: ['created'] }], to: 'created' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.searchCorrected).toHaveBeenCalledTimes(2);
    expect(ctx.scoreMap.d2).toBe(1);
    expect(ctx.corrections).toEqual([{ from: 'creatd', to: 'created' }]);
  });

  it('an empty correction finds nothing and reports nothing', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD] });
    ctx.eng.searchCorrected.mockReturnValue({ res: [], to: 'shepherd' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.scoreMap).toEqual(Object.create(null));
    expect(ctx.corrections).toEqual([]);
  });

  it('adds what the corrected word finds to the score tables, and reports the correction', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD] });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'shepherd' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.scoreMap.d1).toBe(2);
    expect(ctx.termMask.d1).toBe(1);
    expect(ctx.literalHit.d1).toBe(true);
    expect(ctx.matchedTerms.d1).toEqual(['shepherd']);
    expect(ctx.kjvScore.d1).toBe(1);
    expect(ctx.kjvMask.d1).toBe(1);
    expect(ctx.docLookup.d1).toEqual(SHEPHERD_HIT[0]);
    expect(ctx.corrections).toEqual([{ from: 'sheperd', to: 'shepherd' }]);
  });

  it('reports no correction when the nearest spelling is the typed word', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD] });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'sheperd' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.scoreMap.d1).toBe(2);
    expect(ctx.corrections).toEqual([]);
  });

  it('reports no correction when the typed word is more than one token', async () => {
    const ctx = makeCtx({ unheard: [{ term: 'shep herd', origin: 0, literal: true }] });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'shepherd' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.scoreMap.d1).toBe(2);
    expect(ctx.corrections).toEqual([]);
  });

  it('passes an accept callback when the word was heard, so its forms count as misspellings', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD], heard: { 0: true } });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'shepherd' });
    await typoFallback(ctx);
    const accept = ctx.eng.searchCorrected.mock.calls[0][3];
    expect(typeof accept).toBe('function');
    accept('shepherd');
    expect(ctx.eng.formMisspelt).toHaveBeenCalledWith(['sheperd'], 'shepherd');
  });

  it('passes no accept callback when the word was never heard', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD], heard: Object.create(null) });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'shepherd' });
    await typoFallback(ctx);
    expect(ctx.eng.searchCorrected.mock.calls[0][3]).toBeUndefined();
  });

  describe('a finished word that is none, though longer ones start with it (2026-12-25)', () => {
    const TAK = { term: 'tak', origin: 1, literal: true };
    const TAKE = { res: [{ id: 'd1', score: 2, kind: 'verse', terms: ['take'], kjv: 1 }], to: 'take', stands: true };
    const half = (/** @type {any} */ o = {}, /** @type {any} */ eng = {}) => {
      const ctx = makeCtx({ units: [TAK], heard: { 1: true }, heardOwn: { 1: true }, keyword: 'not tak revenge', wanted: 'not tak revenge', ...o });
      Object.assign(ctx.eng, { isWord: (/** @type {string} */ w) => w !== 'tak', knowsWords: () => true, searchCorrected: vi.fn(() => TAKE), ...eng });
      return ctx;
    };
    it('is the word a slip away that stands beside its neighbours', async () => {
      const ctx = half();
      await typoFallback(ctx);
      expect(ctx.corrections).toEqual([{ from: 'tak', to: 'take' }]);
      expect(ctx.eng.searchCorrected.mock.calls[0].slice(4)).toEqual([['', 'not', 'revenge', ''], true]);
      expect(ctx.eng.searchCorrected.mock.calls[0][3]('taken')).toBe(false);
    });
    it('stays while it is still being typed, when it is a word, and when no list says what a word is', async () => {
      for (const ctx of [half({ wanted: 'not tak' }), half({}, { isWord: () => true }), half({}, { knowsWords: () => false })]) {
        await typoFallback(ctx);
        expect(ctx.eng.searchCorrected).not.toHaveBeenCalled();
      }
    });
    it('stays when the near word stands beside neither neighbour and is no form of it', async () => {
      const ctx = half({}, { formMisspelt: () => false, searchCorrected: (/** @type {any[]} */ ...a) => (a[3]('take') ? { ...TAKE, stands: false } : { res: [], to: null }) });
      await typoFallback(ctx);
      expect(ctx.corrections).toEqual([]);
    });
  });

  it('searches with the unit options the match stage built', async () => {
    const unitOpts = vi.fn(() => ({ prefix: true, fuzzy: false }));
    const ctx = makeCtx({ unheard: [SHEPERD], unitOpts });
    ctx.eng.searchCorrected.mockReturnValue({ res: [], to: undefined });
    await typoFallback(ctx);
    expect(unitOpts).toHaveBeenCalledWith(SHEPERD);
    expect(ctx.eng.searchCorrected).toHaveBeenCalledWith(
      'sheperd', { prefix: true, fuzzy: false }, 'sheperd', undefined, undefined, true,
    );
  });

  it('asks what an absent word may be a slip of with the words typed beside it, and adds nothing to the scores', async () => {
    /** @type {any} */ const ctx = makeCtx({ unheard: [{ term: 'pirate', origin: 1, literal: true }], keyword: 'pontius pirate spoke', wanted: 'Pontius pirate spoke' });
    ctx.eng.searchCorrected.mockReturnValue({ res: [], to: null, real: true });
    ctx.eng.slipOf = vi.fn(() => 'pilate');
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.eng.slipOf.mock.calls[0].slice(0, 3)).toEqual(['pirate', ['pontius'], ['spoke']]);
    expect(ctx.absent).toEqual(['pirate']);
    expect(ctx.instead).toEqual([{ from: 'pirate', to: 'pilate' }]);
    expect(ctx.corrections).toEqual([]);
    expect(ctx.scoreMap).toEqual(Object.create(null));
    ctx.eng.slipOf = vi.fn(() => null);
    await typoFallback(ctx);
    expect(ctx.instead).toEqual([]);
  });

  it('tells him of a word as he spells it: no text has "humour", not "humor"', async () => {
    /** @type {any} */ const ctx = makeCtx({ unheard: [{ term: 'humour', origin: 0, literal: true }], keyword: 'humour', wanted: 'humour' });
    ctx.eng.searchCorrected.mockReturnValue({ res: [], to: null, real: true });
    ctx.eng.slipOf = vi.fn(() => 'rumor');
    await typoFallback(ctx);
    expect([ctx.absent, ctx.instead]).toEqual([['humour'], [{ from: 'humour', to: 'rumor' }]]);
    expect(ctx.eng.slipOf.mock.calls[0][0]).toBe('humor');
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'rumor' });
    await typoFallback(ctx);
    expect(ctx.corrections).toEqual([{ from: 'humour', to: 'rumor' }]);
  });

  /* "fe" read "Showing results for few" (lw-check-5, 2026-12-03): a word of one or two letters is most often a word
     still being typed, and one slip from it is half the word. It is searched as typed and never corrected. */
  it('corrects no word shorter than three letters: "fe" is not "few"', async () => {
    const ctx = makeCtx({ unheard: [{ term: 'fe', origin: 0, literal: true }], keyword: 'fe' });
    ctx.eng.searchCorrected.mockReturnValue({ res: SHEPHERD_HIT, to: 'few' });
    expect(await typoFallback(ctx)).toBeNull();
    expect(ctx.scoreMap).toEqual(Object.create(null));
    expect(ctx.corrections).toEqual([]);
  });

  it('still corrects a longer word beside a short one', async () => {
    const ctx = makeCtx({ unheard: [SHEPERD, { term: 'fe', origin: 1, literal: true }], keyword: 'sheperd fe' });
    ctx.eng.searchCorrected.mockImplementation((t) => (t === 'fe' ? { res: [{ ...SHEPHERD_HIT[0], id: 'd2' }], to: 'few' } : { res: SHEPHERD_HIT, to: 'shepherd' }));
    await typoFallback(ctx);
    expect(ctx.scoreMap.d1).toBe(2);
    expect(ctx.scoreMap.d2).toBeUndefined();
    expect(ctx.corrections).toEqual([{ from: 'sheperd', to: 'shepherd' }]);
  });

  /* 2026-12-23: "bragging" is a topic, "yaweh" a slip of a word only readers say, "deciple" two slips from a held one. */
  it('a slip of a word only readers say is that word, though no text holds it', async () => {
    const ctx = makeCtx({ unheard: [{ term: 'yaweh', origin: 0, literal: true }] });
    ctx.eng.readersWord = vi.fn(() => 'yahweh');
    await typoFallback(ctx);
    expect(ctx.eng.readersWord).toHaveBeenCalledWith('yaweh');
    expect(ctx.corrections).toEqual([{ from: 'yaweh', to: 'yahweh' }]);
    expect(ctx.scoreMap).toEqual({});
  });

  it('names the words no text holds, near none it does', async () => {
    const ZORB = { term: 'zorbplex', origin: 0, literal: true };
    const ctx = makeCtx({ unheard: [ZORB], units: [ZORB, { term: 'faith', origin: 1, literal: true }] });
    await typoFallback(ctx);
    expect([ctx.lost, ctx.absent, ctx.corrections]).toEqual([['zorbplex'], [], []]);
  });

  it('a term with no word in it asks for none', async () => {
    const ctx = makeCtx({ unheard: [{ term: '\u2026', origin: 0, literal: true }] });
    ctx.eng.readersWord = vi.fn(() => 'yahweh');
    await typoFallback(ctx);
    expect(ctx.eng.readersWord).not.toHaveBeenCalled();
    expect(ctx.corrections).toEqual([]);
  });

  it('a word alone, two slips from a held one, is offered it and searched as typed', async () => {
    const DECIPLE = { term: 'deciple', origin: 0, literal: true };
    const eng = { isStopTerm: () => false, formMisspelt: vi.fn(), searchCorrected: vi.fn(() => ({ res: [], to: null, far: 'disciple' })) };
    const alone = makeCtx({ unheard: [DECIPLE], units: [DECIPLE], eng });
    await typoFallback(alone);
    expect([alone.corrections, alone.nearWords]).toEqual([[], [{ from: 'deciple', to: 'disciple' }]]);
    const beside = makeCtx({ unheard: [DECIPLE], units: [DECIPLE, { term: 'peter', origin: 1, literal: true }, { term: 'james', origin: 2, literal: true }], eng });
    await typoFallback(beside);
    expect(beside.nearWords).toEqual([]);
  });
});
