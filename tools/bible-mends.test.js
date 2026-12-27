// @ts-nocheck
/* Every Bible keeps its publisher's words: the sums, the lists, and a text that drifts is found (tools/bible-mends.mjs). */
import { describe, it, expect } from 'vitest';
import { EDITIONS, TAKEN, placesBetween, problems, versesOf, sumsOf, listOf, mendVerse, unmend, wordingsOf } from './bible-mends.mjs';

describe('the Bibles as shipped', () => {
  it('every book of every Bible has the words it was given, and every mend stands', () => {
    expect(EDITIONS).toHaveLength(16);
    expect(problems()).toEqual([]);
  }, 60_000);

  it('a few of them, read', () => {
    const asv = versesOf('asv'), nkjv = versesOf('nkjv'), web = versesOf('web'), hnv = versesOf('hnv');
    expect(asv.get('job 21:5')).toBe('Mark me, and be astonished, And lay your hand upon your mouth.');
    expect(asv.get('deuteronomy 13:4')).toMatch(/^Ye shall walk after Jehovah your God, and fear him/);
    expect(nkjv.get('psalms 129:1')).toMatch(/^A Song of Ascents\. “Many a time/);
    expect(nkjv.get('psalms 96:13')).toMatch(/^before the LORD\. For He is coming/);
    expect(web.get('psalms 119:9')).toMatch(/^BETH How can a young man/);
    expect(web.get('psalms 119:8')).toMatch(/utterly forsake me\.$/);
    expect(hnv.get('songofsolomon 5:1')).not.toContain('Friends Eat');
    const ylt = versesOf('ylt'), gnv = versesOf('gnv'), net = versesOf('net');
    expect(ylt.get('genesis 1:1')).toBe("In the beginning of God's preparing the heavens and the earth —");
    expect(ylt.get('1samuel 16:12')).toMatch(/saith, 'Rise, anoint him/);
    expect(gnv.get('genesis 32:9')).toContain('Returne vnto thy countrey and to thy kinred');
    expect(gnv.get('exodus 3:16')).toContain('thou shalt say vnto them, The Lord God');
    expect(gnv.get('numbers 32:29')).toMatch(/ye shall giue them the land of Gilead for a possession:$/);
    expect(gnv.get('1john 5:20')).toMatch(/that Sonne of God is come.* in that his Sonne Iesus Christ/);
    expect(gnv.get('isaiah 52:1')).toMatch(/^Arise, arise:/);
    expect(net.get('genesis 29:35')).toContain('praise the LORD.” That is why');
    expect(net.get('numbers 16:3')).toMatch(/the community of the LORD\?”$/);
    expect(net.get('numbers 16:30')).toMatch(/despised the LORD!”$/);
    expect(net.get('leviticus 19:37')).toMatch(/I am the LORD\.’”$/);
    expect(net.get('2samuel 15:31')).toMatch(/with Absalom\.” So David prayed, “.*O LORD\.”$/);
    expect(net.get('luke 22:42') + ' ' + net.get('luke 22:43')).toContain('but yours be done.” [Then an angel');
    expect(web.get('hosea 4:3')).toContain('will waste away, with all living things in her,');
    expect(versesOf('kjv').get('psalms 68:4')).toContain('by his name JAH,');
    // the 1898 print, where every electronic copy of Young slipped
    expect(ylt.get('ezekiel 27:33')).toMatch(/Thou hast made rich kings of earth\.$/);
    expect(ylt.get('deuteronomy 29:16')).toContain('how we dwelt in the land of Egypt');
    expect(ylt.get('joshua 6:23')).toContain('the young men, the spies, go in');
    expect(versesOf('ebr').get('genesis 4:14')).toMatch(/^Lo! thou hast driven me out,/);
  });

  it('no Bible holds a typewriter\'s dash or a misspelling its publisher has mended', () => {
    const wrong = [...versesOf('ylt')].filter(([, t]) => /--|`/.test(t)).map(([k]) => 'ylt ' + k);
    // the stroke over a vowel for an n or m, lost: "coutrey", "childre", "whe"
    for (const [k, t] of versesOf('gnv')) if (/(?<!\p{L})(whe|childre|brethre|amog|coutrey|hudreth|theselues|foud|seruats?|roud|aud|sones?|com(?:au?n|en|un)\p{L}+|baners|dume)(?!\p{L})/iu.test(t)) wrong.push('gnv ' + k);
    for (const code of ['web', 'ylt']) for (const [k, t] of versesOf(code)) if (/(?<=[\p{L}]\.) \p{Ll}|posession|gulit|siezed/u.test(t)) wrong.push(code + ' ' + k);
    // "a another raid", "it’s farthest extent": no such article, and "it’s" is "it is"
    for (const code of ['nkjv', 'web', 'bsb', 'net', 'hnv']) for (const [k, t] of versesOf(code)) if (/\b(?:a an?other|a a|an an|the the)\b|\bit’s (?:farthest|sound)\b/i.test(t)) wrong.push(code + ' ' + k);
    expect(wrong).toEqual([]);
  });

  it('in the NET no bracket stays open, and none closes that was not opened', () => {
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

  it('each names its source, and an edition taken whole from its publisher has none', () => {
    for (const code of TAKEN) expect(listOf(code), code).toEqual({});
    for (const code of ['nkjv', 'kjv', 'hnv', 'asv', 'lsv', 'ylt', 'ebr', 'rvr', 'gnv', 'orig']) expect(Object.keys(listOf(code)).length, code).toBeGreaterThan(0);
  });

  it('a verse that drifts, moves or goes changes its book\'s sum', () => {
    const book = new Map([['ruth 1:1', 'a'], ['ruth 1:2', 'b']]);
    const sum = sumsOf(book).ruth;
    expect(sumsOf(new Map([['ruth 1:1', 'a'], ['ruth 1:2', 'b.']])).ruth).not.toBe(sum);
    expect(sumsOf(new Map([['ruth 1:1', 'b'], ['ruth 1:2', 'a']])).ruth).not.toBe(sum);
    expect(sumsOf(new Map([['ruth 1:1', 'a']])).ruth).not.toBe(sum);
  });
});
