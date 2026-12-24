/* A passage as a link that opens there (A8, 2026-09-22). The link carries one
   PUBLIC corpus key and nothing else: never the reader's journal, notes,
   playback or backup. These pin the key rule, the address and the round trip. */
import { describe, it, expect } from 'vitest';
import { PUBLIC_APP_URL, publicPassageKey, passageLinkFor, pageLinkFor, sharedPassageKey, linkAsk } from './passage-link.js';

/** The key the app is asked for by a link: its file, the worker or the phone app turns the address into ?p=. @param {string} link */
const opens = (link) => { const u = new URL(link); return sharedPassageKey(u.search) || sharedPassageKey(linkAsk(u.pathname.slice('/app/'.length), u.search)); };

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

  it('refuses the reader’s own writing and anything malformed or hostile', () => {
    for (const k of ['journal:abc123:0', 'note:x', 'bible:john:x:1', 'bible:john:3', 'bible:JOHN:3:16', 'javascript:alert(1)',
      'letter:../../etc:1', 'letter:a b:1', 'bible:john:3:16\nhttps://evil', '', null, undefined, 42]) {
      expect(publicPassageKey(/** @type {any} */ (k)), String(k)).toBeNull();
    }
  });
});

describe('passage-link: the address', () => {
  it('points at the public site, whatever origin the app runs on', () => {
    // ?p= until the worker that knows a page's own address has been out a while: an older one cannot open it offline.
    expect(passageLinkFor('bible:john:3:16')).toBe(PUBLIC_APP_URL + '?p=bible:john:3:16');
    expect(PUBLIC_APP_URL).toBe('https://votreader.github.io/app/');
  });

  it('a page has an address of its own too, the block after the "?"', () => {
    expect(pageLinkFor('bible:john:3:16')).toBe(PUBLIC_APP_URL + 'bible/john/3?16');
    expect(pageLinkFor('letter:the-wide-path:3')).toBe(PUBLIC_APP_URL + 'letter/the-wide-path?3');
    // a whole page goes by its first block: the page's own address
    expect(pageLinkFor('bible:psalms:23:1')).toBe(PUBLIC_APP_URL + 'bible/psalms/23');
    expect(pageLinkFor('letter:the-wide-path:0')).toBe(PUBLIC_APP_URL + 'letter/the-wide-path');
    expect(pageLinkFor('letter:the-wide-path:1')).toBe(PUBLIC_APP_URL + 'letter/the-wide-path?1');
  });

  it('is null for a key that may not travel', () => {
    expect(passageLinkFor('journal:abc:0')).toBeNull();
    expect(pageLinkFor('journal:abc:0')).toBeNull();
  });

  it('round-trips every public key through the address the app reads at boot', () => {
    for (const k of ['bible:john:3:16', 'study:matthew-5:12-s0', 'letter:the-wide-path:3', 'wtlb:charity:0']) {
      for (const link of [passageLinkFor(k), pageLinkFor(k)]) expect(opens(/** @type {string} */ (link))).toBe(k);
    }
  });

  it('a link sent before 12-23 opens for good', () => {
    expect(opens(PUBLIC_APP_URL + '?p=bible:john:3:16')).toBe('bible:john:3:16');
    expect(opens(PUBLIC_APP_URL + '?p=letter%3Athe-wide-path%3A3&fbclid=x')).toBe('letter:the-wide-path:3');
  });

  it('the page’s first block where the link names none, and nothing for an address that is no page', () => {
    expect(linkAsk('letter/the-wide-path', '')).toBe('?p=letter:the-wide-path:0');
    expect(linkAsk('bible/john/3', '?fbclid=IwAR0')).toBe('?p=bible:john:3:1');
    expect(linkAsk('study/matthew-5.html', '?12-s0=&utm_source=x')).toBe('?p=study:matthew-5:12-s0');
    for (const p of ['', 'index.html', 'privacy', 'privacy.html', 'icons/icon-512.png', 'letter/', 'letter/a/b', 'bible/john', 'journal/abc']) expect(linkAsk(p, '?1'), p).toBe('');
  });

  it('reads nothing from an address without a valid ?p=', () => {
    expect(sharedPassageKey('')).toBeNull();
    expect(sharedPassageKey('?x=1')).toBeNull();
    expect(sharedPassageKey('?p=journal:abc:0')).toBeNull();
    expect(sharedPassageKey('?p=%E0%A4%A')).toBeNull();
  });
});
