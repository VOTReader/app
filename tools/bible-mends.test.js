// @ts-nocheck
/* Every Bible keeps its publisher's words: the sums, the lists, and a text that drifts is found (tools/bible-mends.mjs). */
import { describe, it, expect } from 'vitest';
import { CARRIED, EDITIONS, placesBetween, problems, versesOf, sumsOf, listOf, mendVerse, unmend, wordingsOf } from './bible-mends.mjs';
import { inTheApp, translationLines } from './translation-lines.js';

/** Those of these that the app has: a test of one translation's words stands down with its line. */
const of = (...codes) => codes.filter((code) => inTheApp(code));

describe('the Bibles as shipped', () => {
  it('every book of every Bible has the words it was given, and every mend stands', () => {
    expect(EDITIONS).toEqual(translationLines().map((o) => o.id));
    expect(problems()).toEqual([]);
  }, 60_000);

  // The verses that went wrong once, as their publisher has them: all of a verse, or what of it to find.
  const READ = {
    asv: { 'job 21:5': 'Mark me, and be astonished, And lay your hand upon your mouth.', 'deuteronomy 13:4': /^Ye shall walk after Jehovah your God, and fear him/ },
    nkjv: { 'psalms 129:1': /^A Song of Ascents\. “Many a time/, 'psalms 96:13': /^before the LORD\. For He is coming/ },
    web: { 'psalms 119:9': /^BETH How can a young man/, 'psalms 119:8': /utterly forsake me\.$/, 'hosea 4:3': /will waste away, with all living things in her,/ },
    hnv: { 'songofsolomon 5:1': /^(?!.*Friends Eat)/, 'psalms 119:81': /^KAPH My soul/, 'daniel 4:26': /will be restored to you/ },
    lsv: { 'genesis 1:5': /—day one\.$/, 'genesis 4:7': /(?<!\*)\[\[or/, 'john 3:1': /his name Nicodemus,/, '3john 1:14': /by name\.$/ },
    // the last three: the 1898 print, where every electronic copy of Young slipped
    ylt: { 'genesis 1:1': "In the beginning of God's preparing the heavens and the earth —", '1samuel 16:12': /saith, 'Rise, anoint him/,
      'ezekiel 27:33': /Thou hast made rich kings of earth\.$/, 'deuteronomy 29:16': /how we dwelt in the land of Egypt/, 'joshua 6:23': /the young men, the spies, go in/ },
    gnv: { 'genesis 32:9': /Returne vnto thy countrey and to thy kinred/, 'exodus 3:16': /thou shalt say vnto them, The Lord God/,
      'numbers 32:29': /ye shall giue them the land of Gilead for a possession:$/, '1john 5:20': /that Sonne of God is come.* in that his Sonne Iesus Christ/,
      'isaiah 52:1': /^Arise, arise:/ },
    net: { 'genesis 29:35': /praise the LORD\.” That is why/, 'numbers 16:3': /the community of the LORD\?”$/, 'numbers 16:30': /despised the LORD!”$/,
      'leviticus 19:37': /I am the LORD\.’”$/, '2samuel 15:31': /with Absalom\.” So David prayed, “.*O LORD\.”$/, 'luke 22:42': /but yours be done\.”$/, 'luke 22:43': /^\[Then an angel/ },
    kjv: { 'psalms 68:4': /by his name JAH,/ },
    ebr: { 'genesis 4:14': /^Lo! thou hast driven me out,/ },
  };
  it.each(of(...Object.keys(READ)))('a few of them, read: %s', (code) => {
    const verses = versesOf(code);
    for (const [at, words] of Object.entries(READ[code])) expect(verses.get(at), at).toMatch(typeof words === 'string' ? new RegExp('^' + words.replace(/[.]/g, '\\.') + '$') : words);
  });

  it('no Bible holds a typewriter\'s dash or a misspelling its publisher has mended', () => {
    const wrong = [], look = (codes, at) => { for (const code of of(...codes)) for (const [k, t] of versesOf(code)) if (at.test(t)) wrong.push(code + ' ' + k); };
    look(['ylt'], /--|`/);
    look(['kjv', 'rkjv'], /\p{L}–\p{L}/u);      // "Beth-el", with a hyphen as it is printed
    // the stroke over a vowel for an n or m, lost: "coutrey", "childre", "whe"
    look(['gnv'], /(?<!\p{L})(whe|childre|brethre|amog|coutrey|hudreth|theselues|foud|seruats?|roud|aud|sones?|com(?:au?n|en|un)\p{L}+|baners|dume)(?!\p{L})/iu);
    look(['web', 'ylt'], /(?<=[\p{L}]\.) \p{Ll}|posession|gulit|siezed/u);
    // "a another raid", "it’s farthest extent": no such article, and "it’s" is "it is"
    look(['nkjv', 'web', 'bsb', 'net', 'hnv'], /\b(?:a an?other|a a|an an|the the)\b|\bit’s (?:farthest|sound)\b/i);
    expect(wrong).toEqual([]);
  });

  it.skipIf(!inTheApp('net'))('in the NET no bracket stays open, and none closes that was not opened', () => {
    /** @type {Record<string, number>} */ const open = {};
    const wrong = [];
    for (const [k, t] of versesOf('net')) for (const [sign] of t.matchAll(/[()[\]]/g)) {
      const at = k.split(' ')[0] + (/[()]/.test(sign) ? ' ()' : ' []');
      open[at] = (open[at] || 0) + (/[([]/.test(sign) ? 1 : -1);
      if (open[at] < 0) { wrong.push('net ' + k); open[at] = 0; }
    }
    expect(wrong.concat(Object.keys(open).filter((at) => open[at]))).toEqual([]);
  });

  it('no Bible holds a number where a word was, or a stray space', () => {
    for (const code of EDITIONS.filter((c) => c !== 'orig')) {
      // Young's dash stands free ("rest — !"); everywhere else a space before a mark, or inside a hyphened word, was cut in by a machine.
      const stray = code === 'ylt' ? /[^—] [,.;:?!]|\] -\p{L}/u : / [,.;:?!)\]]|[([] |\p{L}- (?!or )\p{Ll}|\p{L} -\p{L}/u;
      const wrong = [...versesOf(code)].filter(([, t]) => (code === 'asv' && /\d/.test(t)) || stray.test(t)).map(([k]) => code + ' ' + k);
      expect(wrong, code).toEqual([]);
    }
  });
});

describe('the Bibles taken anew', () => {
  it('the places between two wordings are the words that differ, and lead back to the older one', () => {
    const was = (a, b) => placesBetween(a, b);
    expect(was('Listen, Israel: he is one!', 'Hear, O Israel: he is one!')).toEqual([[0, 'Listen', 'Hear, O']]);
    expect(was('He said to them, Go', 'He said, “Go')).toEqual([[10, 'to them ', '']]);
    expect(was('a man of war', 'a man at war')).toEqual([[6, 'of', 'at']]);
    expect(was('he came', 'He came')).toEqual([[0, 'he', 'He']]);
    expect(was('he came', 'Then he came')).toEqual([[0, '', 'Then ']]);
    expect(was('land — he', 'land—he.')).toBe(null);      // a mark is found without its commas
    const words = (s) => s.match(/\p{L}+/gu);
    for (const [a, b] of [['the man and the ox and the ass', 'the ox, the man and an ass'], ['one two', 'three'], ['x', 'x y z'], ['x y z', 'z']]) expect(words(unmend(b, was(a, b)))).toEqual(words(a));
  });

  it('carry every wording their readers may have marked: the last, and those before it', () => {
    const [last, before] = wordingsOf('net'), [bsb, ...none] = wordingsOf('bsb');
    expect(last.get('deuteronomy 6:4')).toMatch(/^Listen Israel/);
    expect([before.get('numbers 31:35'), last.get('numbers 31:35')].map((t) => /women ?who/.exec(t)[0])).toEqual(['womenwho', 'women who']);
    expect(bsb.get('genesis 2:14')).toContain('Hiddekel');
    expect(none).toEqual([]);
    // the Greek: with the words of the older manuscripts, then with the accents its words have beside others
    const [accents, words] = wordingsOf('orig');
    expect([words, accents, versesOf('orig')].map((v) => /ταλιθ\S+ \p{L}+/u.exec(v.get('mark 5:41'))[0])).toEqual(['ταλιθα κουμ', 'ταλιθα κοῦμι', 'ταλιθὰ κοῦμι']);
  });
});

describe('the lists', () => {
  it('a verse mended and taken back is what it was; a place that is not there once is refused', () => {
    const m = mendVerse('He dank the wine', [['dank', 'drank']], 'x');
    expect(m).toEqual({ text: 'He drank the wine', was: [[3, 'dank', 'drank']] });
    expect(unmend(m.text, m.was)).toBe('He dank the wine');
    expect(unmend('She drank', m.was)).toBe(null);
    expect(mendVerse('land — he', [['land — he', 'land—he']], 'x').was).toBe(null);
    // a capital and a word cut in two are other words to a mark; a dash is not
    expect(mendVerse('do good. seek peace', [['good. seek', 'good. Seek']], 'x').was).toEqual([[9, 'seek', 'Seek']]);
    expect(mendVerse('shall see the the offering', [['see the the', 'seethe the']], 'x').was).toEqual([[6, 'see the', 'seethe']]);
    expect(mendVerse('αὐτῷ· ὁ', [['αὐτῷ·', 'αὐτῷ']], 'x').was).toEqual([[4, '·', '']]);      // the high dot is a letter to a mark
    expect(() => mendVerse('the man and the ox', [['the', 'a']], 'x')).toThrow(/once/);
    expect(() => mendVerse('a man', [['ox', 'cow']], 'x')).toThrow(/once/);
  });

  it('each names its source, and an edition made whole from its sources has none', () => {
    for (const code of CARRIED) expect(listOf(code), code).toEqual({});
    for (const code of of('nkjv', 'kjv', 'asv', 'ylt', 'ebr', 'rvr', 'gnv')) expect(Object.keys(listOf(code)).length, code).toBeGreaterThan(0);
  });

  it('a verse that drifts, moves or goes changes its book\'s sum', () => {
    const book = new Map([['ruth 1:1', 'a'], ['ruth 1:2', 'b']]);
    const sum = sumsOf(book).ruth;
    expect(sumsOf(new Map([['ruth 1:1', 'a'], ['ruth 1:2', 'b.']])).ruth).not.toBe(sum);
    expect(sumsOf(new Map([['ruth 1:1', 'b'], ['ruth 1:2', 'a']])).ruth).not.toBe(sum);
    expect(sumsOf(new Map([['ruth 1:1', 'a']])).ruth).not.toBe(sum);
  });
});
