// @ts-nocheck
/* Every Bible keeps its publisher's words: the sums, the lists, and a text that drifts is found (tools/bible-mends.mjs). */
import { describe, it, expect } from 'vitest';
import { EDITIONS, problems, versesOf, sumsOf, listOf, mendVerse, unmend } from './bible-mends.mjs';

describe('the Bibles as shipped', () => {
  it('every book of every Bible has the words it was given, and every mend stands', () => {
    expect(EDITIONS).toHaveLength(15);
    expect(problems()).toEqual([]);
  }, 60_000);

  it('a few of them, read', () => {
    const asv = versesOf('asv'), nkjv = versesOf('nkjv'), web = versesOf('web'), hnv = versesOf('hnv');
    expect(asv.get('job 21:5')).toBe('Mark me, and be astonished, And lay your hand upon your mouth.');
    expect(asv.get('deuteronomy 13:4')).toMatch(/^Ye shall walk after Jehovah your God, and fear him/);
    expect(nkjv.get('psalms 129:1')).toMatch(/^A Song of Ascents\. “Many a time/);
    expect(nkjv.get('psalms 96:13')).toMatch(/^before the LORD\. For He is coming/);
    expect(web.get('psalms 119:9')).toMatch(/^BET How can a young man/);
    expect(web.get('psalms 119:8')).toMatch(/utterly forsake me\.$/);
    expect(hnv.get('songofsolomon 5:1')).not.toContain('Friends Eat');
  });

  it('no Bible holds a number where a word was, or a stray space', () => {
    for (const code of EDITIONS.filter((c) => c !== 'orig')) {
      // Young's dash stands free ("rest -- !"); everywhere else a space before a mark, or inside a hyphened word, was cut in by a machine.
      const stray = code === 'ylt' ? /[^-] [,.;:?!]/ : / [,.;:?!)\]]|[([] |\p{L}- \p{Ll}|\p{L} -\p{L}/u;
      const wrong = [...versesOf(code)].filter(([, t]) => (code === 'asv' && /\d/.test(t)) || stray.test(t)).map(([k]) => code + ' ' + k);
      expect(wrong, code).toEqual([]);
    }
  });
});

describe('the lists', () => {
  it('a verse mended and taken back is what it was; a place that is not there once is refused', () => {
    const m = mendVerse('He dank the wine', [['dank', 'drank']], 'x');
    expect(m).toEqual({ text: 'He drank the wine', was: [[3, 'dank', 'drank']] });
    expect(unmend(m.text, m.was)).toBe('He dank the wine');
    expect(unmend('She drank', m.was)).toBe(null);
    expect(mendVerse('land — he', [['land — he', 'land—he']], 'x').was).toBe(null);
    expect(() => mendVerse('the man and the ox', [['the', 'a']], 'x')).toThrow(/once/);
    expect(() => mendVerse('a man', [['ox', 'cow']], 'x')).toThrow(/once/);
  });

  it('each names its source', () => {
    for (const code of ['nkjv', 'kjv', 'web', 'hnv', 'asv', 'lsv', 'ylt', 'ebr', 'rvr']) expect(Object.keys(listOf(code)).length, code).toBeGreaterThan(0);
  });

  it('a verse that drifts, moves or goes changes its book\'s sum', () => {
    const book = new Map([['ruth 1:1', 'a'], ['ruth 1:2', 'b']]);
    const sum = sumsOf(book).ruth;
    expect(sumsOf(new Map([['ruth 1:1', 'a'], ['ruth 1:2', 'b.']])).ruth).not.toBe(sum);
    expect(sumsOf(new Map([['ruth 1:1', 'b'], ['ruth 1:2', 'a']])).ruth).not.toBe(sum);
    expect(sumsOf(new Map([['ruth 1:1', 'a']])).ruth).not.toBe(sum);
  });
});
