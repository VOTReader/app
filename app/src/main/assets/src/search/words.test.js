/* One word, however it is written: what a text prints and what a reader types meet when they are the same word, and a word that
   only looks like another stays itself. A spelling found missing goes in its line. */
import { describe, it, expect, beforeAll } from 'vitest';
import { library, refs } from './small-library.fixture.js';
import { VotSearchMini as E } from './engine.js';
import { expandArchaicTerms, expandContractions, kjvEncode, kjvEncodeAt } from './tokenize.js';
import { buildMiniSearchOptions } from './search-config.js';
import { isOwn, isShort, wordForms } from './word-forms.js';

/** A line of pairs, "saviour savior, grey gray". @param {string} s */
const pairs = (s) => s.split(/\s*,\s*/).map((p) => p.trim().split(' '));

/** Each line is one thing written several ways. */
const ALIKE = [
  // the King James's words
  ['Thou shalt not kill', 'you shall not kill'], ['the LORD hath spoken; doth he not', 'the lord has spoken, does he not'], ['thee, ye, thou', 'you you you'], ['thy thine thyself', 'your your yourself'],
  ['wilt thou, hast thou, dost thou, didst thou, canst thou', 'will you, have you, do you, did you, can you'],
  ['for ever and ever', 'forever and ever'], ['To day, if ye will', 'to-day if you will', 'today if you will'], ['is any thing too hard', 'is anything too hard'], ['every one of them', 'everyone of them'],
  // a contraction, with its apostrophe or without
  ['don’t look back', "Don't look back", 'dont look back', 'do not look back'], ["can't", 'cant', 'can not', 'cannot'], ['won’t, shouldnt', 'will not should not'],
  ['You’re here', 'youre here', 'you are here'], ['they’re gone', 'theyre gone', 'they are gone'], ['I’ve seen', 'ive seen', 'I have seen'], ['it’ll pass', 'itll pass', 'it will pass'], ['I’m glad', 'I am glad'],
  // a number
  ['the 144,000 sealed', 'the 144000 sealed', 'the 144 000 sealed'], ['603,550 men', '603550 men'], ['Part Two', 'part 2'], ['twenty-four elders', 'twenty four elders', '24 elders'], ['the sixth seal', 'the 6th seal'], ['the twenty-first day', 'the 21st day'],
  // a name with an apostrophe in it, an accent, "&"
  ['Sha’ul', "Sha'ul", 'Sha‘ul', 'shaul'], ['YAHUWAH Tz’va’ot', 'yahuwah tzvaot'], ['Resurrección', 'resurreccion'], ['Questions & Answers', 'questions and answers'],
  ...pairs(`saviour savior, honour honor, dishonoured dishonored, honourable honorable, neighbour neighbor, neighbourhood neighborhood, favourite favorite, labourers laborers, armourbearer armorbearer, vapour vapor,
    offence offense, defenceless defenseless, pretence pretense, judgement judgment, acknowledgement acknowledgment, worshipped worshiped, worshippers worshipers, counsellor counselor, marvellous marvelous, travelling traveling,
    quarrelled quarreled, shew show, sheweth showeth, shewbread showbread, enquire inquire, plough plow, ploughshares plowshares, grey gray, practise practice, baptised baptized, realise realize, paralysed paralyzed,
    sceptre scepter, sepulchres sepulchers, fulfil fulfill, fulfilment fulfillment, unskilful unskillful, axe ax, woollen woolen, waggons wagons, sulphur sulfur, mouldy moldy`),
];
/** What is as it is written. */
const ITSELF = ['we were well ill and wed', 'the ox was wont to gore', 'the shell its lets hell', 'im the beginning', 'from day to day', 'no one', 'one thing', 'for he ever lives', 'the one who overcomes', 'psalm 119 105',
  ...(`hour your source course courage encourage journey nourish flourish sojourn mourning devour pour journal fulfilled rebelled willing filled compelled equipped grasshopper excellent baptism organism
    praise promise circumcised otherwise likewise despise merchandise paradise exercise surprise disguise bruise arise pharisees silence commence thence fence presence judges lodge central acre where there paralysis prevail`).split(/\s+/)];

describe('a word, in a text and typed', () => {
  it.each(ALIKE.map((line) => [line[0], line]))('%s', (_, line) => {
    const is = kjvEncode(line[line.length - 1]);
    for (const s of line) expect([s, kjvEncode(s), kjvEncode(expandContractions(s))]).toEqual([s, is, is]);
  });
  it('typed in two and printed in one, it is one to the meaning model too', () => { expect(expandContractions('he lives for ever, from day to day')).toBe('he lives forever, from day to day'); });
  it('a word that only looks like one of those is itself', () => {
    for (const s of ITSELF) expect([kjvEncode(s), expandContractions(s)]).toEqual([s.split(' '), s]);
    expect(kjvEncode('verses 16,17 and the Lord’s house, he said, ‘Come’')).toEqual(['verses', '16', '17', 'and', 'the', 'lord', 's', 'house', 'he', 'said', 'come']);
    for (const none of ['', null, undefined, 123]) expect(kjvEncode(/** @type {any} */ (none))).toEqual([]);
  });
  it('is known where it stands in the text', () => {
    for (const [s] of ALIKE) expect([s, kjvEncodeAt(s).tokens]).toEqual([s, kjvEncode(s)]);
    expect(kjvEncodeAt('Lo, to day Sha’ul and I have')).toEqual({ tokens: ['lo', 'today', 'shaul', 'and', 'i', 'have'], starts: [0, 4, 11, 18, 22, 24] });
  });
  it('is in the index by its parts and whole, and stays found at every key while it is typed', () => {
    const { tokenize } = buildMiniSearchOptions();
    expect(tokenize('They came to Beth-el.')).toEqual(['they', 'came', 'to', 'beth', 'el', 'bethel']);
    expect(tokenize('a mother-in-law')).toContain('motherinlaw');
    expect(tokenize('Behold—the Lord, 3-4')).toEqual(['behold', 'the', 'lord', '3', '4']);
    expect(tokenize('endureth for ever').sort()).toEqual(['endureth', 'ever', 'for', 'forever']);
    for (const w of ['saviour', 'honourable', 'neighbourhood', 'labourers', 'offences', 'worshippers', 'counsellor', 'marvellous', 'travelling', 'skilful', 'fulfilment']) {
      for (let n = 3; n <= w.length; n++) expect([w.slice(0, n), kjvEncode(w)[0].startsWith(kjvEncode(w.slice(0, n))[0])]).toEqual([w.slice(0, n), true]);
    }
  });
  it('marks its other spellings', () => {
    for (const [typed, ...others] of [['you', 'thee', 'thou', 'ye'], ['thee', 'you', 'thou'], ['your', 'thy', 'thine'], ['savior', 'saviour'], ['neighbour', 'neighbor'], ['offense', 'offence'], ['showbread', 'shewbread'], ['6', 'six'], ['six', '6'], ['24th', 'twenty-fourth']]) {
      expect(expandArchaicTerms([typed])).toEqual(expect.arrayContaining([typed, ...others]));
    }
    expect(expandArchaicTerms(['lord', 'shepherd'])).toEqual(['lord', 'shepherd']);
  });
});

describe('a word and its forms', () => {
  const forms = (/** @type {string} */ w) => wordForms(w, (x) => x === 'the' || x === 'as');
  it('reaches the forms it does not begin', () => {
    for (const [w, ...is] of [['flooding', 'flood', 'floods', 'flooded'], ['prayed', 'pray', 'praying', 'prayeth'], ['loving', 'love', 'loved', 'loveth'], ['sinned', 'sin', 'sins'], ['cried', 'cry', 'cries', 'crieth'], ['cry', 'cries', 'cried'],
      ['wept', 'weep', 'weeping'], ['weep', 'wept'], ['spake', 'speak', 'spoke', 'spoken'], ['fleeing', 'flee', 'fled'], ['whosoever', 'whoever'], ['whoever', 'whosoever'], ['whatsoever', 'whatever']]) expect(forms(w)).toEqual(expect.arrayContaining(is));
    for (const w of ['flood', 'the', 'as', '12', 'ever']) expect([w, forms(w)]).toEqual([w, []]);
  });
  it('and no word that is another', () => {
    for (const [w, not] of [['saw', 'seed'], ['see', 'seed'], ['fleeing', 'fling'], ['evening', 'even'], ['called', 'cal']]) expect(forms(w)).not.toContain(not);
    for (const [w, longer, is] of /** @type {[string, string, boolean][]} */ ([['sin', 'sinful', true], ['king', 'kingdom', true], ['burn', 'burnt', true], ['love', 'lovers', true], ['levi', 'levites', true],
      ['man', 'many', false], ['sea', 'search', false], ['hear', 'heart', false], ['moth', 'mother', false], ['eve', 'ever', false]])) expect([w, longer, isOwn(w, longer)]).toEqual([w, longer, is]);
    expect(['of', 'war', 'warn', 'heart'].filter(isShort)).toEqual(['war', 'warn']);
  });
});

describe('found in the library', () => {
  beforeAll(async () => {
    /** Six letters that say some of a line's words, over and over: the text that says the line comes before them. */
    const crowd = (/** @type {string} */ text) => Array.from({ length: 6 }, (_, i) => ({ title: text.split(' ', 1)[0] + ' ' + 'abcdef'[i], text }));
    library({
      bible: {
        exodus: { 13: ['Consecrate to Me all the firstborn.'] },
        genesis: { 7: { 17: 'Now the flood was on the earth forty days.' }, 8: { 22: 'While the earth remains, seedtime and harvest shall not cease.' } },
        ruth: { 1: ['So they came to Beth-lehem at the beginning of barley harvest.'] },
        joshua: { 10: ['There were more who died from the hailstones.'], 11: Array(7).fill('Then the land rested from war.') },
        judges: { 7: ['By the three hundred men who lapped I will save you.', 'Then the battle is not yours, but theirs.'] },
        '1kings': { 10: ['The weight of gold that came to Solomon yearly was six hundred and sixty-six talents.'], 18: ['And Elijah came to all the people.'] },
        '2chronicles': { 20: { 15: 'Be not dismayed by this great multitude, for the battle is not yours, but God’s.' } },
        psalms: { 23: ['The LORD is my shepherd; I shall not want.'], 19: { 4: 'In them He has set the rays of the sun.' } },
        isaiah: { 7: { 14: 'Behold, the virgin shall conceive and bear a Son.' } },
        john: { 11: { 35: 'Jesus wept.' }, 17: { 9: 'I pray for them. I do not pray for the world.' } },
        '1corinthians': { 11: { 20: 'It is not to eat the Lord’s Supper.' } },
        '2corinthians': { 5: { 14: 'For the love of Christ compels us.' } },
        ephesians: { 3: { 6: 'The Gentiles are fellow heirs with them.' } },
        hebrews: { 13: { 8: 'Jesus Christ is the same yesterday, today, and forever.' } },
        revelation: { 13: { 18: 'For it is the number of a man: His number is 666.' } },
      },
      v1: [
        { title: 'The Flooding Rain', text: 'I shall bring upon them a flooding rain, a great deluge.' },
        { title: 'Many Things', text: 'Urgent authority ahead, abundant after again, ancient answer. Skillful smoke, sweet savor, sons and saints, the whole city and the warning of the watchmen. '.repeat(20) },
        { title: 'The Anointed', text: 'Behold, YahuShua HaMashiach, your King, comes. They’re not of the field.' },
        { title: 'The Seeds, Part Five', text: 'Seeds, seeds, seeds and seeds: part of them fell on the path, part on the rock.' }, { title: 'The Seeds, Part Six', text: 'And others fell on good ground.' },
        { title: 'The Road', text: 'Then Sha’ul the tentmaker went up. A war came to the valley. Flee, and do not look back. Woe to the nay-sayers.' },
      ],
      v2: [{ title: 'YahuShua HaMashiach Is King', text: 'He reigns over every nation.' }, ...crowd('Yahuwah, is He my shepherd? I shall not want.'), ...crowd('Love HaMashiach, love Mashiach with all your heart.'),
        ...crowd('Battle? Is the battle yours? No, the battle is YAHUWAH’s, YAHUWAH’s.'), ...crowd('Stones! A heap of stones, stones upon stones.'), ...crowd('Men of the city, men of war, men of old, men and three men.')],
      answers: [{ title: 'Regarding the 144,000 Witnesses', text: 'They are sealed, and not one is lost.' }],
    });
    await E.rebuild();
  });
  const found = async (/** @type {string} */ q) => refs(await E.search(q));

  it('typed one way, written another', async () => {
    expect(await found('flooding')).toEqual(['Volume One · Letter 1', 'Genesis 7:17']);   // (the word as typed first)
    for (const [q, at] of Object.entries({
      'prayed': 'John 17:9', 'weeping': 'John 11:35', 'shep': 'Psalms 23:1',
      '300 men': 'Judges 7:1', 'the one hundred forty four thousand witnesses': 'Answers Only God Can Give', '144000 witnesses': 'Answers Only God Can Give',
      'bethlehem': 'Ruth 1:1', 'beth lehem': 'Ruth 1:1', 'fellow-heirs': 'Ephesians 3:6', 'first-born': 'Exodus 13:1', 'naysayers': 'Volume One · Letter 6', 'seeds part 6': 'Volume One · Letter 5',
      'shaul the tentmaker': 'Volume One · Letter 6', 'dont look back': 'Volume One · Letter 6', '"they are not of the field"': 'Volume One · Letter 3', 'elias': '1 Kings 18:1',
      'yahuwah is my shepherd i shall not want': 'Psalms 23:1', 'yahushua wept': 'John 11:35', 'for the love of mashiach constraineth us': '2 Corinthians 5:14', 'hail stones': 'Joshua 10:1', 'ha mashiach': 'Volume Two · Letter 1', 'jesus christ is king': 'Volume Two · Letter 1', 'the battle is not yours but yahuwahs': '2 Chronicles 20:15',
      'a virgin shall conceive': 'Isaiah 7:14', 'lord’s supper': '1 Corinthians 11:20', 'lords supper': '1 Corinthians 11:20', 'who wept': 'John 11:35',
    })) expect.soft([q, (await found(q))[0]]).toEqual([q, at]);
    expect((await found('six hundred and sixty six')).slice(0, 2).sort()).toEqual(['1 Kings 10:1', 'Revelation 13:18']);
  });
  it('and a word is not another it is near, or one it only begins', async () => {
    for (const [q, not] of [['prays', 'Psalms 19:4'], ['saw', 'Genesis 8:22'], ['war', 'Volume One · Letter 2'], ['who wept', 'Volume One · Letter 2'], ['ur', 'Volume One · Letter 2'], ['a virgin shall conceive', 'Volume One · Letter 2'], ['lord’s supper', 'Volume One · Letter 2'], ['144', 'Answers Only God Can Give']]) expect.soft(await found(q), q).not.toContain(not);
    for (const q of ['prays', 'bethlehem', '316', 'dont look back', 'cant', 'youre my king']) expect.soft([q, (await E.search(q)).corrections || []]).toEqual([q, []]);
  });
});
