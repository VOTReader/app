/* A passage as a link that opens there (A8, 2026-09-22). The link carries one
   PUBLIC corpus key and nothing else: never the reader's journal, notes,
   playback or backup. These pin the key rule, the address and the round trip. */
import { describe, it, expect } from 'vitest';
import { PUBLIC_APP_URL, publicPassageKey, passageLinkFor, sharedPassageKey, sharedPassageWords } from './passage-link.js';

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
  it('carries them beside the key, so an older app still opens the block', () => {
    const link = passageLinkFor('letter:the-wide-path:3', { start: 10, end: 42 });
    expect(link).toBe(PUBLIC_APP_URL + 'the-wide-path?p=letter:the-wide-path:3&r=10-42');
    expect(sharedPassageKey(new URL(link).search)).toBe('letter:the-wide-path:3');
    expect(sharedPassageWords(new URL(link).search)).toEqual({ start: 10, end: 42 });
    expect(passageLinkFor('letter:the-wide-path:3', { start: 10, end: 42, endKey: 'letter:the-wide-path:3' }), 'their last block is their first').toBe(link);
  });

  it('carries none that are no words, and reads none from an address made up by hand', () => {
    for (const r of [null, undefined, { start: 5, end: 5 }, { start: 9, end: 4 }, { start: -1, end: 4 }, { start: 0.5, end: 4 }]) {
      expect(passageLinkFor('letter:the-wide-path:3', r)).toBe(PUBLIC_APP_URL + 'the-wide-path?p=letter:the-wide-path:3');
    }
    for (const s of ['', '?p=letter:x:1', '?r=1-4', ...['42-10', '-1-4', '0-999999999', '1-2x', '1', '1-0&e=letter:x:4'].map((r) => '?p=letter:x:1&r=' + r)]) {
      expect(sharedPassageWords(s), s).toBeNull();
    }
  });

  it('carries the last block of words that go on into others, and only one of the same page', () => {
    const link = passageLinkFor('letter:the-wide-path:3', { start: 10, end: 5, endKey: 'letter:the-wide-path:5' });
    expect(link).toBe(PUBLIC_APP_URL + 'the-wide-path?p=letter:the-wide-path:3&r=10-5&e=letter:the-wide-path:5');
    expect(sharedPassageWords(new URL(link).search)).toEqual({ start: 10, end: 5, endKey: 'letter:the-wide-path:5' });
    for (const endKey of ['letter:another:5', 'journal:x:1', 'bible:john:3:4']) {
      expect(passageLinkFor('letter:the-wide-path:3', { start: 10, end: 5, endKey }), endKey).not.toContain('&');
      expect(sharedPassageWords('?p=letter:x:1&r=1-2&e=' + endKey), endKey).toBeNull();   // the words end where nobody can say
    }
  });

  it('a verse\'s words say which Bible they are of; the NKJV goes without saying', () => {
    const at = { start: 4, end: 20 };
    expect(passageLinkFor('bible:john:3:16', { ...at, ed: 'bsb' })).toBe(PUBLIC_APP_URL + 'john-3?p=bible:john:3:16&r=4-20&t=bsb');
    expect(passageLinkFor('bible:john:3:16', { ...at, ed: 'nkjv' })).toBe(PUBLIC_APP_URL + 'john-3?p=bible:john:3:16&r=4-20');
    expect(sharedPassageWords('?p=bible:john:3:16&r=4-20&t=bsb')).toEqual({ ...at, ed: 'bsb' });
    expect(sharedPassageWords('?p=bible:john:3:16&r=4-20')).toEqual({ ...at, ed: 'nkjv' });
    expect(sharedPassageWords('?p=bible:john:3:16&r=4-20&t=%3Cb%3E')).toEqual({ ...at, ed: 'nkjv' });
    expect(passageLinkFor('letter:the-wide-path:3', { ...at, ed: 'bsb' }), 'a letter has one text').not.toContain('&t=');
  });
});
