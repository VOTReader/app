/* A passage as a link that opens there (A8, 2026-09-22). The link carries one
   PUBLIC corpus key and nothing else: never the reader's journal, notes,
   playback or backup. These pin the key rule, the address and the round trip. */
import { describe, it, expect } from 'vitest';
import { PUBLIC_APP_URL, publicPassageKey, passageLinkFor, sharedPassageKey, sharedPassageWords, wordsNow, wordsPicked } from './passage-link.js';

describe('passage-link: which keys may travel', () => {
  it('accepts the canonical public keys (utils/hl-keys.js)', () => {
    for (const k of ['bible:john:3:16', 'bible:1-john:4:7', 'study:matthew-5:12', 'study:matthew-5:12-s0',
      'letter:the-wide-path:3', 'wtlb:charity:0', 'blessed:introduction:2', 'holy-days:passover:1']) {
      expect(publicPassageKey(k), k).toBe(k);
    }
  });

  it('accepts the longest corpus ids and still caps an id (sweep v008)', () => {
    // The longest letter id is Volume Seven's, 149 characters; every corpus id: passage-link.corpus.test.js.
    const longest = 'letter:the-prophets-are-sent-out-true-and-false-the-high-minded-abased-the-lowly-uplifted-the-great-and-terrible-day-of-the-lord-is-near-and-who-shall-stand:4';
    expect(publicPassageKey(longest)).toBe(longest);
    expect(publicPassageKey(longest + ':10-42')).toBe(longest);
    expect(publicPassageKey('letter:' + 'a'.repeat(200) + ':1')).not.toBeNull();
    expect(publicPassageKey('letter:' + 'a'.repeat(201) + ':1')).toBeNull();
  });

  it('a passage in the card of a prophecy keeps its place in the card', () => {
    for (const k of ['letter:more-than-a-man-ch2:2:ot:1', 'letter:more-than-a-man-ch5:24:nt:38', 'letter:more-than-a-man-ch2:2:intro:0', 'letter:more-than-a-man-ch2:2:vot:5']) {
      expect(publicPassageKey(k), k).toBe(k);
      expect(publicPassageKey(k + ':3-9'), k).toBe(k);
      const link = passageLinkFor(k) || '';
      expect(link).toBe(PUBLIC_APP_URL + k.split(':')[1] + '?p=' + k);
      expect(sharedPassageKey(link.slice(link.indexOf('?')))).toBe(k);
    }
    for (const k of ['letter:a:2:xx:1', 'letter:a:2:ot', 'letter:a:2:ot:12345', 'bible:john:3:16:ot:1']) expect((publicPassageKey(k) || '').includes('ot:') || (publicPassageKey(k) || '').includes('xx'), k).toBe(false);
  });

  it('drops a character range and keeps the block', () => {
    expect(publicPassageKey('bible:john:3:16:4-19')).toBe('bible:john:3:16');
    expect(publicPassageKey('letter:the-wide-path:3:10-42')).toBe('letter:the-wide-path:3');
  });

  it('takes Matthew by the name anybody would write', () => {
    expect(publicPassageKey('bible:matthew:5:3')).toBe('bible:matthew-plain:5:3');
    expect(sharedPassageKey('?p=bible:matthew:5:3')).toBe('bible:matthew-plain:5:3');
    expect(passageLinkFor('bible:matthew-plain:5:3')).toBe(PUBLIC_APP_URL + 'matthew-5?p=bible:matthew-plain:5:3');
    expect(publicPassageKey('study:matthew-5:3')).toBe('study:matthew-5:3');
  });

  it('refuses the reader’s own writing and anything malformed or hostile', () => {
    for (const k of ['journal:abc123:0', 'note:x', 'bible:john:x:1', 'bible:john:3', 'bible:JOHN:3:16', 'javascript:alert(1)',
      'letter:../../etc:1', 'letter:a b:1', 'bible:john:3:16\nhttps://evil', '', null, undefined, 42]) {
      expect(publicPassageKey(/** @type {any} */ (k)), String(k)).toBeNull();
    }
  });
});

describe('passage-link: the address', () => {
  it('points at the public site, whatever origin the app runs on', () => {
    expect(passageLinkFor('bible:john:3:16')).toBe(PUBLIC_APP_URL + 'john-3?p=bible:john:3:16');
    expect(PUBLIC_APP_URL).toBe('https://votreader.github.io/app/');
  });

  it('is null for a key that may not travel', () => {
    expect(passageLinkFor('journal:abc:0')).toBeNull();
  });

  it('round-trips every public key through the address the app reads at boot', () => {
    for (const k of ['bible:john:3:16', 'study:matthew-5:12-s0', 'letter:the-wide-path:3', 'wtlb:charity:0']) {
      const link = /** @type {string} */ (passageLinkFor(k));
      expect(sharedPassageKey(new URL(link).search)).toBe(k);
    }
  });

  it('reads nothing from an address without a valid ?p=', () => {
    expect(sharedPassageKey('')).toBeNull();
    expect(sharedPassageKey('?x=1')).toBeNull();
    expect(sharedPassageKey('?p=journal:abc:0')).toBeNull();
    expect(sharedPassageKey('?p=%E0%A4%A')).toBeNull();
  });
});

describe('passage-link: the words picked in the passage', () => {
  const at = { start: 10, letters: 17, sums: ['a1b2'] }, W = PUBLIC_APP_URL + 'the-wide-path?p=letter:the-wide-path:3';
  it('carries them beside the key, so an older app still opens the block', () => {
    const link = passageLinkFor('letter:the-wide-path:3', at);
    expect(link).toBe(W + '&r=10-17-a1b2');
    expect(sharedPassageKey(new URL(link).search)).toBe('letter:the-wide-path:3');
    expect(sharedPassageWords(new URL(link).search)).toEqual(at);
    expect(passageLinkFor('letter:the-wide-path:3', { ...at, endKey: 'letter:the-wide-path:3' }), 'their last block is their first').toBe(link);
  });

  it('carries none that are no words, and reads none from an address made up by hand', () => {
    for (const r of [null, undefined, { ...at, letters: 0 }, { ...at, start: -1 }, { ...at, start: 0.5 }, { ...at, sums: [] }, { ...at, sums: ['a', 'b'] }]) {
      expect(passageLinkFor('letter:the-wide-path:3', r)).toBe(W);
    }
    for (const s of ['', '?p=letter:x:1', '?r=1-4-a', ...['1', '1-4', '-1-4-a', '0-0-a', '0-999999999-a', '1-2x-a', '1-4-', '1-4-a1b2c', '1-4-A', '1-4-%3C', '1-4-a-b', '1-4-a-b-c', '1-4-a&e=letter:x:4']
      .map((r) => '?p=letter:x:1&r=' + r)]) expect(sharedPassageWords(s), s).toBeNull();
  });

  it('carries the last block of words that go on into others, and only one of the same page', () => {
    const more = { start: 10, letters: 5, sums: ['a1b2', 'z'], endKey: 'letter:the-wide-path:5' };
    const link = passageLinkFor('letter:the-wide-path:3', more);
    expect(link).toBe(W + '&r=10-5-a1b2-z&e=letter:the-wide-path:5');
    expect(sharedPassageWords(new URL(link).search)).toEqual(more);
    for (const endKey of ['letter:another:5', 'journal:x:1', 'bible:john:3:4']) {
      expect(passageLinkFor('letter:the-wide-path:3', { ...more, endKey }), endKey).toBe(W);
      expect(sharedPassageWords('?p=letter:x:1&r=1-2-a-b&e=' + endKey), endKey).toBeNull();   // the words end where nobody can say
    }
  });

  it('a verse\'s words say which Bible they are of; the NKJV goes without saying', () => {
    const J = PUBLIC_APP_URL + 'john-3?p=bible:john:3:16&r=10-17-a1b2';
    expect(passageLinkFor('bible:john:3:16', { ...at, ed: 'bsb' })).toBe(J + '&t=bsb');
    expect(passageLinkFor('bible:john:3:16', { ...at, ed: 'nkjv' })).toBe(J);
    expect(sharedPassageWords(new URL(J + '&t=bsb').search)).toEqual({ ...at, ed: 'bsb' });
    expect(sharedPassageWords(new URL(J).search)).toEqual({ ...at, ed: 'nkjv' });
    expect(sharedPassageWords(new URL(J + '&t=%3Cb%3E').search)).toEqual({ ...at, ed: 'nkjv' });
    expect(passageLinkFor('letter:the-wide-path:3', { ...at, ed: 'bsb' }), 'a letter has one text').not.toContain('&t=');
  });
});

/* A link stays in a chat for years, and the letters are corrected now and then (the website's, every week). */
describe('passage-link: the same words in a text corrected since', () => {
  const WAS = 'For God so loved the world that He gave His only begotten Son';
  /** What is lit of a text by a link to `words`, made where they stood in WAS. */
  const now = (/** @type {string} */ text, /** @type {string} */ words = 'loved the world', start = WAS.indexOf(words)) => {
    const { sums, letters } = wordsPicked(start, [words]), found = wordsNow(text, sums[0], start, letters);
    return found && text.slice(...found);
  };

  it('what they add up to never changes: links that are out hold it', () => {
    expect(['loved the world', 'God so loved the world', 'בְּרֵאשִׁית', 'Ἐν ἀρχῇ', '40 days'].map((w) => wordsPicked(0, [w]))).toEqual([
      [13, 'vy8z'], [18, 'swiz'], [6, 'mmjl'], [6, 'mn02'], [6, 'y40f']].map(([letters, sum]) => ({ start: 0, letters, sums: [sum] })));
  });

  it('they stand where the link says, or where they went', () => {
    expect(now(WAS)).toBe('loved the world');
    expect(now('For God (the Father) so loved the world, that He gave')).toBe('loved the world,');
    expect(now('God so loved the world')).toBe('loved the world');
    expect(now('For God so “loved, the\n World” that He gave'), 'a comma, a mark, a space, a capital: the same words').toBe('“loved, the\n World”');
    const twice = 'So loved the world, so He loved the world', { sums, letters } = wordsPicked(0, ['loved the world']);
    expect([4, 22].map((start) => wordsNow(twice, sums[0], start, letters)?.[0]), 'of words said twice, those nearer to it').toEqual([3, 26]);
  });

  it('or nowhere: words that are others by now are not lit', () => {
    for (const text of ['For God so loved the word that He gave', 'For God', '']) expect(now(text), text).toBeNull();
  });

  it('those that go on into the next block, and those that came from the one before', () => {
    const [first, last] = ['loved the world that He gave', 'For God he so loved'].map((w) => wordsPicked(0, [w]));
    const lit = (/** @type {string} */ text, /** @type {[number, number] | null} */ found) => found && text.slice(...found);
    const a = 'For God so greatly loved the world that He gave.', b = 'For God, he so loved the world';
    expect(lit(a, wordsNow(a, first.sums[0], 11, null))).toBe('loved the world that He gave.');
    expect(lit(b, wordsNow(b, last.sums[0], null, last.letters))).toBe('For God, he so loved');
    expect(wordsNow('For God, she so loved', last.sums[0], null, last.letters)).toBeNull();
  });
});
