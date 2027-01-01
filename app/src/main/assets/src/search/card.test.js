/* What a result's card says of its text: the words round what was typed, which of them are marked, why the text is there, where
   opening it lands, and its other places. Never half a word, a mark on a word nobody meant, or an Answers dateline for its words. */
import { describe, it, expect } from 'vitest';
import './search-tables.fixture.js';
import { snippet, snippetAt, snippetAround, landingSpot, matchExcerpt, highlightSpans, morePlaces, findPlaces } from './snippet.js';
import { VotSearchMini as E } from './engine.js';

const words = (/** @type {string} */ s) => s.split(' ').filter(Boolean);
/** So many words that say nothing of it. */
const far = (/** @type {number} */ n) => 'and the word went on. '.repeat(n);
const DATED = '7/5/10 From The Lord, Our God and Savior The Word of The Lord Spoken to Timothy For All Those Who Have Ears to Hear ';

describe('the marks: a word only related to what was typed (~) is told from one typed', () => {
  it.each(Object.entries(/** @type {Record<string, [text: string, typed: string, added: string, marks: string[]][]>} */ ({
    'a word is marked whole, from where it starts, and never inside another': [
      ['Beloved, let us love one another; everyone who loves is born of God.', 'love one another', '', ['love one another', 'loves']],
      ['someone gone, done: the stone', 'one', '', []], ['Os daré corazón nuevo.', 'corazon', '', ['corazón']], ['Jesús respondió.', 'Jesús', '', ['Jesús']], ['the LORD is good', 'lord', '', ['LORD']],
      ['They were the 144,000 sealed.', '144000 sealed', '', ['144,000 sealed']], ['In 1144,0001 and 44,000.', '144000', '', []], ['in Beth-lehem of Judaea', 'bethlehem', '', ['Beth-lehem']], ['a.b c', 'a.b', '', ['a.b']],
    ],
    'a small word marks only itself, and beside a word typed': [
      ['Who is he whom you seek? The whole of it, whose it is, who knows.', 'who', '', ['Who', 'who']], ['not one thing, nothing', 'not', '', ['not']], ['There is none; therefore go', 'there', '', ['There']], ['a a a', 'a', '', []],
      ['those who are lowly, And those who mourn are lifted', 'mourn', 'who', ['who mourn']], ['A rock of offense which can not be broken, A stone which can not be moved', 'rock moved', 'which can', ['rock', 'which can not be moved']],
    ],
    'words typed that stand in a row are one mark, over three small words at most': [
      ['He leads me beside the still waters.', 'still waters', '', ['still waters']], ['Now faith is the substance of things', 'faith substance', '', ['faith is the substance']],
      ['the waters, still and deep', 'waters still', '', ['waters', 'still']], ['love the Lord your God', 'love god', '', ['love', 'God']], ['faith and it is the substance', 'faith substance', '', ['faith', 'substance']],
      ['KING OF KINGS AND LORD OF LORDS', 'king kings lord lords', '', ['KING OF KINGS AND LORD OF LORDS']],
    ],
    'one word said twice is two': [
      ['they that sleep sleep in the night', 'sleep', '', ['sleep', 'sleep']], ['He loved them and loves them still', 'love', 'charity loved loves', ['loved', 'loves']], ['into the Holiest of Holies', 'holy', 'holiest holies', ['~Holiest', '~Holies']],
    ],
    'an older form of it, a longer word it starts and what a slip meant are the word typed': [
      ['thou art mine', 'you mine', '', ['thou', 'mine']], ['Love thy neighbour, as Noe did', 'neighbor noah', '', ['neighbour', 'Noe']], ['He loves them', 'love', '', ['loves']], ['He who keeps Israel', 'keeps isreal', 'israel', ['keeps Israel']],
    ],
    'another form, a like word and His other name are related, and never run into a word typed': [
      ['Jesus wept. Then YahuShua wept, and the Jews were weeping.', 'jesus wept', 'yahushua weeping', ['Jesus wept', '~YahuShua', 'wept', '~weeping']], ['they sang a song', 'sing', 'sang', ['~sang']],
      ['the good shepherd and pastor', 'good shepherd', 'pastor', ['good shepherd', '~pastor']], ['those who wept', 'weep', 'wept who', ['~who wept']],
    ],
  })))('%s', (_, rows) => {
    for (const [text, typed, added, marks] of rows) {
      const spans = highlightSpans(text, words(typed + ' ' + added), words(typed));
      expect.soft([text, spans.filter((s) => s.hit).map((s) => (s.rel ? '~' : '') + s.text)]).toEqual([text, marks]);
      expect.soft(spans.map((s) => s.text).join('')).toBe(text);   // (the text itself is never changed)
    }
  });
});

describe('the words it quotes', () => {
  it('are the ones typed, whole words at any width, a … only where it cuts', () => {
    const text = 'And now I will make you understand... Understand Love. For in My love were you created, To receive and to give; And in the giving does one also receive. Therefore, love one another As I have loved you, Says The Lord.';
    for (let width = 40; width <= 240; width += 3) {
      const out = snippet(text, ['love', 'one', 'another'], width), bare = out.replace(/^…|…$/g, ''), at = text.indexOf(bare);
      expect([width, at >= 0, bare.includes('love one another')]).toEqual([width, true, true]);
      expect([width, /[a-z]$/i.test(text.slice(0, at)) && /^[a-z]/i.test(bare), /[a-z]$/i.test(bare) && /^[a-z]/i.test(text.slice(at + bare.length))]).toEqual([width, false, false]);
      expect([width, out.startsWith('…'), out.endsWith('…')]).toEqual([width, at > 0, at + bare.length < text.length]);
    }
    expect([snippet('short text', []), snippet('', ['x']), snippet('The long road home', ['zebra'], 8), snippet('The long road home', ['zebra'], 9), snippetAt('Preface. Remember now your Creator in the days', 9, 30)]).toEqual(['short text', '', 'The long…', 'The long…', 'Remember now your Creator in…']);
  });

  it.each(/** @type {[string, string[], string, string][]} */ ([
    ['where most of them stand together', ['call', 'beloved', 'ones'], 'My beloved. ' + far(9) + 'Now I call My beloved ones to come.', 'call My beloved ones'],
    ['the one said least, where they never meet', ['lord', 'shepherd'], 'Lord, '.repeat(500) + 'my shepherd. ' + far(3), 'my shepherd'],
    ['the word typed, not one like it', ['love', 'charity'], 'I love you. ' + far(9) + 'love one another. ' + far(9) + 'put on charity.', 'I love you'],
    ['nor two forms of one', ['flood', 'flooding', 'flooded'], 'the flood rose. ' + far(9) + 'the flooding came, flooded and flooding.', 'the flood rose'],
    ['nor a word and a longer one it starts', ['king', 'kingdom'], 'the king came. ' + far(9) + 'the kingdom of the king.', 'the king came'],
    ['a word typed without its accents', ['jesus'], far(9) + 'Jesús respondió: Mi reino no es de este mundo. ' + far(9), 'Jesús respondió'],
  ]))('%s', (_, typed, text, quoted) => { expect(snippet(text, typed, 120)).toContain(quoted); });
});

describe('the heads of an Answers topic are not its words', () => {
  const SHORT = '10/7/04 From The Lord, Our God and Savior The Word of The Lord Spoken to Timothy ', FROM = '1/18/06 An Exhortation from Timothy For All Those Who Have Ears to Hear ';
  it.each([['as most are', '', DATED], ['a short one', '', SHORT], ['one from Timothy', '', FROM], ['under the topic’s title', 'The Name of The Lord ', DATED]])('%s', (_, title, head) => {
    const text = title + head + 'Thus says The Lord: Behold, little children, ' + far(9) + 'the day of the Lord is near. ' + head + far(6) + 'Return to the Lord your God. ' + far(4);
    const day = ['day', 'lord'];
    const said = [snippet(text, ['lord'], 180), snippet(text, ['zebra'], 60), snippetAt(text, 0, 60), snippet(text, day, 180), snippetAround(text, landingSpot(text, day)), ...morePlaces(text, ['lord'], 120).map((p) => p.clip)];
    for (const clip of said) expect.soft(clip).not.toMatch(/\d\/\d|Spoken to|Ears to Hear|Exhortation|Name of The/);
    expect(said.map((clip) => /(?<=^…?)Thus says The Lord|the day of the Lord is near|Return to the Lord/.exec(clip)?.[0])).toEqual(['Thus says The Lord', 'Thus says The Lord', 'Thus says The Lord', 'the day of the Lord is near', 'the day of the Lord is near', 'the day of the Lord is near', 'Return to the Lord']);
    expect(text.slice(landingSpot(text, ['lord'])?.start)).not.toMatch(/^Lord(?:,| Spoken)/);
  });
  it('but a date in its words is, and a head that holds the only such word', () => {
    for (const [before, said] of [['', 'On 3/4/05 the Lord came near, and the word was spoken to Timothy. '], [DATED + 'Behold. ' + far(9), 'On 3/4/05 word came from the Lord of peace. ' + DATED]]) {
      expect(snippet(before + said + far(9) + 'the Lord is here. ', ['lord'], 120)).toMatch(/On 3.4.05 .*the Lord/);
    }
    expect(snippet(DATED + 'Behold. ' + far(3), ['timothy'], 120)).toContain('Timothy');
  });
  it('a topic, or a part of it, found by its title opens on that title, and quotes the first words under it', () => {
    const text = 'The Fire of His Word ' + DATED + 'Thus says The Lord: Behold. ' + far(12) + 'Suicide ' + DATED + 'Thus says The Lord: No man may take his own life. ' + far(8);
    for (const [typed, title, under] of [['fire word', 'Fire of His Word', 'Thus says The Lord: Behold'], ['suicide', 'Suicide', 'Thus says The Lord: No man']]) {
      const spot = /** @type {any} */ (landingSpot(text, words(typed)));
      expect([text.slice(spot.start, spot.start + spot.span), snippetAround(text, spot).startsWith(under)]).toEqual([title, true]);
    }
  });
});

describe('where it opens', () => {
  const text = 'The nation was very old, and of its people the sins were great. ' + far(20) + 'Woe to you, great nation! For the wicked have become a sore. ' + far(20);
  it('is where the words stand side by side, and the card quotes that place', () => {
    const spot = /** @type {any} */ (landingSpot(text, ['great', 'nation']));
    expect(text.slice(spot.start, spot.start + spot.span)).toBe('great nation');
    expect(snippetAround(text, spot)).toContain('Woe to you, great nation! For the wicked');
    expect(matchExcerpt(text, ['great', 'nation'])).toBe(text.slice(spot.start, spot.start + 48));
    expect(morePlaces(text, ['great', 'nation'], undefined, undefined, spot).some((p) => p.start === spot.start)).toBe(false);
  });
  it('by the word it was found by, where it holds none typed; nowhere, where it holds neither', () => {
    expect([landingSpot('A flood came.', ['deluge'], ['flood'])?.start, landingSpot('A flood came.', ['deluge'], []), landingSpot('', ['deluge']), matchExcerpt(text, ['zebra']), matchExcerpt('the 144,000 sealed', ['144000'], 7)]).toEqual([2, null, null, '', '144,000']);
  });
  it('another form of a word typed counts for it, and a small word is only itself', () => {
    const letter = 'For those who obey My Commandments remain in My love. ' + far(4) + 'For My people are those who keep My Commandments.';
    expect(matchExcerpt(letter, ['people', 'obey', 'commandments', 'keeping'], undefined, ['keep', 'god'])).toMatch(/^people are those who keep/);
    expect(matchExcerpt('He stood within, with him.', ['with'], 8)).toBe('with him');
  });
});

describe('its other places', () => {
  const text = far(3) + 'I shall bring upon them a flooding rain. ' + far(30) + 'nor shall I flood the face of the earth. ' + far(30) + 'not a flood of water which covers, But a flood of judgment to destroy. ' + far(3);
  const at = (/** @type {string} */ t, /** @type {any} */ p) => t.slice(p.start, p.start + 12);
  it('are the ones its quote does not show, those a line apart as one, in reading order', () => {
    const places = morePlaces(text, ['flood', 'flooding'], 120);
    expect([snippet(text, ['flood', 'flooding'], 180).includes('a flooding rain'), places.map((p) => at(text, p))]).toEqual([true, ['flood the fa', 'flood of wat']]);
    expect(places[1].clip).toContain('a flood of water which covers, But a flood of judgment');
    const near = far(3) + 'the flood came ' + 'x '.repeat(30) + 'a flood again. ' + far(30);   // (one place, the end of it past the card's edge)
    for (const [t, typed] of /** @type {[string, string[]][]} */ ([[near, ['flood']], [text, []], [text, ['zebra']], [far(9) + 'one flood only. ' + far(9), ['flood']]])) expect([typed, morePlaces(t, typed, 120)]).toEqual([typed, []]);
  });
  it('hold as many of the words typed as any does, or the one said least', () => {
    const apart = 'the flood came first. ' + far(20) + 'a flood of judgment. ' + far(20) + 'judgment alone. ' + far(20) + 'a flood, a judgment. ' + far(3);
    expect(morePlaces(apart, ['flood', 'judgment'], 120).map((p) => at(apart, p))).toEqual(['flood, a jud']);
    const topic = 'the Lord spoke. ' + far(20) + 'our shepherd. ' + far(20) + 'the Lord came. ' + far(20) + 'The good shepherd knows. ' + far(20) + 'the Lord reigns. ';
    expect(morePlaces(topic, ['lord', 'shepherd'], 120).map((p) => at(topic, p))).toEqual(['shepherd kno']);
  });
  it('past a card that opens at a place of its own: what its window does not show', () => {
    const t = 'alpha ' + 'x '.repeat(100) + 'beta';
    expect([morePlaces(t, ['beta'], undefined, 0).map((p) => p.start), morePlaces(t, ['alpha'], undefined, 0)]).toEqual([[t.indexOf('beta')], []]);
  });
});

describe('Find in the text', () => {
  it('steps through every place, its words as the card marks them, and which of them are only related', () => {
    const many = Array.from({ length: 450 }, (_, i) => 'And the flood came on day ' + i + '.').join(' ');
    expect(findPlaces(many, ['flood'], 120).flatMap((p) => p.hits)).toHaveLength(450);
    const t = 'There is none that seeks. ' + far(9) + 'Jesus wept. ' + far(9) + 'And they were weeping. ' + far(9) + 'Therefore He came, and there He stood.';
    const found = (/** @type {string[]} */ terms, /** @type {string[]} */ typed) => findPlaces(t, terms, 120, typed).map((p) => p.hits.map((/** @type {any} */ h) => (h.rel ? '~' : '') + t.slice(h.idx, h.idx + h.len)));
    expect([found(['there'], ['there']), found(['wept', 'weep'], ['wept']), found(['zebra'], ['zebra'])]).toEqual([[['There'], ['there']], [['wept'], ['~weep']], []]);
  });
  it('is never empty where the words stand, however they fall', () => {
    const t = 'Lord' + ' '.repeat(96) + 'Lord' + ' '.repeat(26) + 'shepherd.';
    expect(findPlaces(t, ['lord', 'shepherd'], 120).map((p) => p.hits.map((h) => t.slice(h.idx, h.idx + h.len)))).toEqual([['Lord', 'shepherd']]);
  });
});

it('why a text is there that does not say what was typed', () => {
  const both = { kjv: true, meaning: true };
  for (const [text, typed, added, how, why] of /** @type {[string, string, string, any, any][]} */ ([
    ['Jesus wept.', 'jesus wept', '', both, null], ['I will never leave thee', 'you leave', '', both, null], ['Hear, O Israel', 'isreal', 'israel', both, null], ['anything at all', '', '', both, null], ['', 'shepherd', '', {}, null],
    ['YahuShua wept at the grave, and the Jews were weeping.', 'jesus wept', 'yahushua', both, { kind: 'name', from: 'jesus', to: 'YahuShua' }], ['YAHUSHUA MORE THAN A MAN\nYahuShua wept.', 'jesus wept', 'yahushua', {}, { kind: 'name', from: 'jesus', to: 'YahuShua' }],
    ['I will give you pastors', 'shepherd', 'pastor', both, { kind: 'swap', from: 'shepherd', to: 'pastor' }], ['the women were weeping', 'wept', 'weeping', {}, { kind: 'swap', from: 'wept', to: 'weeping' }],
    ['The shepherd and the pastor', 'shepherd', 'pastor', both, null], ['He will feed His flock', 'shepherd flock', '', both, { kind: 'kjv' }], ['He will feed His flock', 'shepherd flock', '', { meaning: true }, { kind: 'meaning' }], ['He will feed His flock', 'shepherd flock', '', {}, null],
  ])) expect.soft([text, typed, E.whyMatched(text, words(typed + ' ' + added), words(typed), how)]).toEqual([text, typed, why]);
});
