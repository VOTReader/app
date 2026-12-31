import { describe, it, expect } from 'vitest';
import { kjvEncode, kjvEncodeAt, expandContractions, expandArchaicTerms, ARCHAIC_NORMALIZE, ARCHAIC_EXPAND } from './tokenize.js';
import { buildMiniSearchOptions } from './search-config.js';
import { highlightSpans } from './snippet.js';

describe('kjvEncode', () => {
  it('lowercases and splits on whitespace', () => {
    expect(kjvEncode('Hello World')).toEqual(['hello', 'world']);
  });

  it('strips punctuation to spaces (phrase stays tokenized)', () => {
    expect(kjvEncode('be still, and know!')).toEqual(['be', 'still', 'and', 'know']);
  });

  it('folds diacritics via NFD (SRCH-4)', () => {
    expect(kjvEncode('resurrección')).toEqual(['resurreccion']);
    expect(kjvEncode('Misérables')).toEqual(['miserables']);
  });

  it('normalizes archaic pronouns bidirectionally at token time', () => {
    expect(kjvEncode('thee thou ye')).toEqual(['you', 'you', 'you']);
    expect(kjvEncode('thy thine')).toEqual(['your', 'your']);
    expect(kjvEncode('thyself')).toEqual(['yourself']);
  });

  it('collapses whitespace runs and drops empties', () => {
    expect(kjvEncode('a   b\t\nc')).toEqual(['a', 'b', 'c']);
  });

  it('returns [] for empty / non-string input', () => {
    expect(kjvEncode('')).toEqual([]);
    expect(kjvEncode(/** @type {any} */ (null))).toEqual([]);
    expect(kjvEncode(/** @type {any} */ (undefined))).toEqual([]);
    expect(kjvEncode(/** @type {any} */ (123))).toEqual([]);
  });

  it('keeps digits (verse-number tokens survive)', () => {
    expect(kjvEncode('psalm 23')).toEqual(['psalm', '23']);
  });
});

describe('kjvEncode: numbers and KJV auxiliaries (search audit 2026-09-27)', () => {
  it('reads a number with thousands separators as one number, as a reader types it', () => {
    expect(kjvEncode('the 144,000 sealed')).toEqual(['the', '144000', 'sealed']);
    expect(kjvEncode('1,000,000 men')).toEqual(['1000000', 'men']);
  });

  it('leaves a comma that is not a thousands separator alone', () => {
    expect(kjvEncode('verses 16,17 and 1,2345')).toEqual(['verses', '16', '17', 'and', '1', '2345']);
  });

  it('folds the archaic auxiliaries to their one modern form, so KJV wording lines up with the NKJV', () => {
    expect(kjvEncode('Thou shalt not kill')).toEqual(['you', 'shall', 'not', 'kill']);
    expect(kjvEncode('the LORD hath spoken; doth he not')).toEqual(['the', 'lord', 'has', 'spoken', 'does', 'he', 'not']);
    expect(kjvEncode('wilt thou, hast thou, dost thou, didst thou, canst thou'))
      .toEqual(['will', 'you', 'have', 'you', 'do', 'you', 'did', 'you', 'can', 'you']);
  });
});

/* "counsellor", "offence" and "dishonour" found nothing in the Volumes, "neighbour" 7 of 147 letters, and a reader of the KJV who
   typed "love thy neighbor" was shown another Bible (2026-12-31). */
describe('the British spelling is the same word', () => {
  const PAIRS = `saviour savior, saviours saviors, honour honor, dishonoured dishonored, honourable honorable, neighbour neighbor, neighbourhood neighborhood,
    favour favor, favourite favorite, labourers laborers, colours colors, armourbearer armorbearer, vapour vapor, offence offense, defenceless defenseless,
    pretence pretense, judgement judgment, acknowledgement acknowledgment, worshipped worshiped, worshippers worshipers, worshipping worshiping, counsellor counselor,
    marvellous marvelous, travelling traveling, quarrelled quarreled, shew show, shewed showed, sheweth showeth, shewbread showbread, enquire inquire,
    plough plow, ploughshares plowshares, grey gray, practise practice, baptised baptized, baptising baptizing, realise realize, sympathise sympathize,
    paralysed paralyzed, sceptre scepter, sepulchres sepulchers, fulfil fulfill, fulfils fulfills, fulfilment fulfillment, skilful skillful, unskilful unskillful, ax axe, woollen woolen, waggons wagons, sulphur sulfur, mouldy moldy`.split(/,\s*/).map((p) => p.split(' '));

  it('typed or in a text', () => {
    for (const [here, there] of PAIRS) expect(kjvEncode(here), here).toEqual([there]);
    for (const [, there] of PAIRS) expect(kjvEncode(there), there).toEqual([there]);
  });

  it('and is found at every key while it is being typed', () => {
    for (const w of ['saviour', 'honourable', 'neighbourhood', 'favourite', 'labourers', 'offences', 'defence', 'pretence', 'worshippers', 'counsellor', 'marvellous', 'travelling', 'skilful', 'fulfilment']) {
      const [whole] = kjvEncode(w);
      for (let n = 3; n <= w.length; n++) expect(whole.startsWith(kjvEncode(w.slice(0, n))[0]), w.slice(0, n)).toBe(true);
    }
  });

  it('a word that only looks so is left alone', () => {
    for (const w of ('hour your source course courage encourage journey nourish flourish discourse sojourn mourning devour tambourine pour journal '
      + 'fulfilled rebelled willing filled compelled controlled equipped equally grasshopper excellent baptism baptist baptisms organism criticism '
      + 'praise promise circumcised otherwise likewise despise merchandise paradise chastise exercise surprise disguise bruise devise arise pharisees treatise '
      + 'silence commence thence fence presence judges lodge central acre where there paralysis prevail avail stable foul clothe basins').split(' ')) expect(kjvEncode(w), w).toEqual([w]);
  });

  it('and either marks the other in a text', () => {
    expect(expandArchaicTerms(['savior'])).toContain('saviour');
    expect(expandArchaicTerms(['neighbour'])).toEqual(expect.arrayContaining(['neighbour', 'neighbor']));
    expect(expandArchaicTerms(['worshiped'])).toContain('worshipped');
    expect(expandArchaicTerms(['offense'])).toContain('offence');
    expect(expandArchaicTerms(['judgment'])).toContain('judgement');
    expect(expandArchaicTerms(['showbread'])).toContain('shewbread');
    expect(expandArchaicTerms(['lord'])).toEqual(['lord']);
    expect(expandArchaicTerms(['glory'])).toEqual(['glory']);
  });
});

describe('a word a text prints in two is one word', () => {
  // the King James's "for ever", "to day", "any thing", the letters' "can not": a reader types them as one
  it('in a text and in a typed line', () => {
    const one = { 'for ever and ever': 'forever and ever', 'for evermore': 'forevermore', 'To day, if ye will': 'today if you will', 'take no thought for to morrow': 'take no thought for tomorrow',
      'every one of them': 'everyone of them', 'is any thing too hard': 'is anything too hard', 'neither hear any more': 'neither hear anymore', 'some where else': 'somewhere else', 'I can not': 'i cannot' };
    for (const [two, as] of Object.entries(one)) {
      expect(kjvEncode(two), two).toEqual(as.split(' '));
      expect(kjvEncode(expandContractions(two)), two).toEqual(as.split(' '));
      expect(expandContractions(two).split(' ').length, two).toBe(as.split(' ').length);
    }
  });

  it('two words that only stand together stay two', () => {
    for (const s of ['from day to day', 'night to night', 'no one', 'one thing', 'day by day', 'for he ever lives', 'the lord to whom']) {
      expect(kjvEncode(s)).toEqual(s.split(' '));
      expect(expandContractions(s)).toBe(s);
    }
  });

  it('starts where its first word does, and the index has the two beside it', () => {
    expect(kjvEncodeAt('Lo, to day I have')).toEqual({ tokens: ['lo', 'today', 'i', 'have'], starts: [0, 4, 11, 13] });
    expect(buildMiniSearchOptions().tokenize('His mercy endureth for ever, to-day.').sort()).toEqual(['day', 'endureth', 'ever', 'for', 'forever', 'his', 'mercy', 'to', 'today', 'today']);
    expect(buildMiniSearchOptions().tokenize('Don’t, can’t, twenty four').sort()).toEqual(['24', 'cannot', 'do', 'not']);
  });

  it('and either marks the other', () => {
    expect(highlightSpans('His mercy endureth for ever.', ['forever'])).toEqual([{ text: 'His mercy endureth ', hit: false }, { text: 'for ever', hit: true }, { text: '.', hit: false }]);
    expect(highlightSpans('Fear them not to day', ['today']).filter((x) => x.hit).map((x) => x.text)).toEqual(['to day']);
  });
});

describe('ARCHAIC_NORMALIZE / ARCHAIC_EXPAND tables', () => {
  it('normalize maps the six archaic forms', () => {
    expect(ARCHAIC_NORMALIZE.thee).toBe('you');
    expect(ARCHAIC_NORMALIZE.thy).toBe('your');
    expect(ARCHAIC_NORMALIZE.thyself).toBe('yourself');
  });

  it('expand is bidirectional and includes siblings', () => {
    expect(ARCHAIC_EXPAND.you).toEqual(expect.arrayContaining(['you', 'thee', 'thou', 'ye']));
    expect(ARCHAIC_EXPAND.thee).toEqual(expect.arrayContaining(['thee', 'you', 'thou', 'ye']));
    expect(ARCHAIC_EXPAND.your).toEqual(expect.arrayContaining(['your', 'thy', 'thine']));
  });
});

describe('expandArchaicTerms', () => {
  it('expands modern → archaic forms', () => {
    const out = expandArchaicTerms(['you']);
    expect(out).toEqual(expect.arrayContaining(['you', 'thee', 'thou', 'ye']));
  });

  it('expands an archaic term → modern + siblings', () => {
    const out = expandArchaicTerms(['thee']);
    expect(out).toEqual(expect.arrayContaining(['thee', 'you', 'thou']));
  });

  it('passes non-archaic terms through unchanged', () => {
    expect(expandArchaicTerms(['shepherd'])).toEqual(['shepherd']);
  });

  it('dedups across multiple expanding terms', () => {
    const out = expandArchaicTerms(['thee', 'thou']); // both expand to overlapping sets
    expect(new Set(out).size).toBe(out.length);
  });

  it('handles empty input', () => {
    expect(expandArchaicTerms([])).toEqual([]);
    expect(expandArchaicTerms(/** @type {any} */ (null))).toEqual([]);
  });
});
