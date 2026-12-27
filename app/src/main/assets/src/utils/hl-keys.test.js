// @ts-nocheck -- reads the Holy Days corpus through node's fs + vm
/* hl-keys — the Holy Days key space.
 *
 * screen-routes.jsx sends a Holy Days entry whose type is 'wtlb' to
 * WtlbEntryView (hl-keys wtlb:<id>:<n>) and every other one to LetterView
 * (letter:<id>:<n>). A link endpoint has to be keyed the way its reader paints,
 * or the chain icon never shows and a tap cannot scroll to the picked block.
 * HOLY_DAYS_LETTER_IDS is written out by hand because LinkStore repairs saved
 * links before the corpus has loaded; this suite holds it to the corpus. */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { runInNewContext } from 'vm';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

import { HOLY_DAYS_LETTER_IDS, entryHlBase, blockId, blockIndexOf, keyIdOf, keyReadingPlace, sharedIdOf } from './hl-keys.js';
import { findEntryContext } from '../data/scripture-resolution.js';

const HERE = dirname(fileURLToPath(import.meta.url));

function holyDays() {
  const ctx = {};
  runInNewContext(readFileSync(resolve(HERE, '..', 'data', 'holy-days.js'), 'utf8'), ctx);
  return ctx.HOLY_DAYS;
}

describe('HOLY_DAYS_LETTER_IDS', () => {
  it('names exactly the Holy Days entries LetterView renders', () => {
    const fromCorpus = holyDays().filter((e) => e.type !== 'wtlb').map((e) => e.id).sort();
    expect(fromCorpus.length).toBeGreaterThan(0);
    expect([...HOLY_DAYS_LETTER_IDS].sort()).toEqual(fromCorpus);
  });
});

describe('entryHlBase', () => {
  it('keys a block-shaped Holy Days entry letter:, as LetterView paints it', () => {
    expect(entryHlBase('holy-days', 'unleavened')).toBe('letter:unleavened');
    expect(entryHlBase('holy-days', 'atonement')).toBe('letter:atonement');
  });

  it('keys a paragraph-shaped Holy Days entry wtlb:, as WtlbEntryView paints it', () => {
    expect(entryHlBase('holy-days', 'the-holy-days')).toBe('wtlb:the-holy-days');
  });

  it('keeps WTLB, Blessed and Answers on wtlb:, even for an id Holy Days also uses', () => {
    // "devotion" is a block-shaped Holy Days entry AND a WTLB One entry.
    expect(entryHlBase('wtlb', 'devotion')).toBe('wtlb:devotion');
    expect(entryHlBase('holy-days', 'devotion')).toBe('letter:devotion');
    expect(entryHlBase('blessed', 'unleavened')).toBe('wtlb:unleavened');
  });
});

/* words-3: Words To Live By: Part One, Part Two and The Blessed all open with an "introduction". */
describe('an id that three texts share', () => {
  const load = (file) => { const c = {}; runInNewContext(readFileSync(resolve(HERE, '..', 'data', file), 'utf8'), c); return c; };
  const books = { wtlb1: ['WTLB_ONE', 'wtlb-one.js'], wtlb2: ['WTLB_TWO', 'wtlb-two.js'], blessed: ['THE_BLESSED', 'the-blessed.js'] };
  it('has a key of its own in each book but the first, and the key leads back to the book', () => {
    const g = globalThis;
    try {
      for (const [name, file] of Object.values(books)) g[name] = load(file)[name];
      const keys = Object.keys(books).map((k) => entryHlBase(k === 'blessed' ? 'blessed' : 'wtlb', 'introduction', k));
      expect(keys).toEqual(['wtlb:introduction', 'wtlb:wtlb2-introduction', 'wtlb:blessed-introduction']);
      Object.entries(books).forEach(([k, [name]], i) => {
        const [kind, id] = keys[i].split(':'), at = findEntryContext(id, kind);
        expect([at.id, at.entry], k).toEqual(['introduction', g[name].find((e) => e.id === 'introduction')]);
      });
    } finally { for (const [name] of Object.values(books)) delete g[name]; }
  });
  it('no other id is touched, and no other two texts of these books share one', () => {
    expect([keyIdOf('introduction', 'wtlb1'), keyIdOf('the-voice-of-the-lord', 'wtlb2'), sharedIdOf('the-voice-of-the-lord'), sharedIdOf('introduction')]).toEqual(['introduction', 'the-voice-of-the-lord', null, null]);
    const ids = Object.entries(books).flatMap(([k, [name, file]]) => load(file)[name].map((e) => keyIdOf(e.id, k)));
    expect(ids.length).toBeGreaterThan(300);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});

describe('keyTouchesVerse (mw17 s29.4)', () => {
  it('the verse, part of it, and a span covering it; never a neighbour, the chapter or another chapter', async () => {
    const { keyTouchesVerse } = await import('./hl-keys.js');
    const v = 'bible:john:3:16';
    expect(keyTouchesVerse('bible:john:3:16', v)).toBe(true);
    expect(keyTouchesVerse('bible:john:3:16:12-40', v)).toBe(true);
    expect(keyTouchesVerse('bible:john:3:14-16', v)).toBe(true);
    expect(keyTouchesVerse('bible:john:3:16-18:0-9', v)).toBe(true);
    expect(keyTouchesVerse('bible:john:3:17-18', v)).toBe(false);
    expect(keyTouchesVerse('bible:john:3:161', v)).toBe(false);
    expect(keyTouchesVerse('bible:john:3', v)).toBe(false);
    expect(keyTouchesVerse('bible:john:4:16', v)).toBe(false);
    expect(keyTouchesVerse('study:matthew-5:3-5', 'study:matthew-5:4')).toBe(true);
  });

  it('a key that is not a string touches nothing', async () => {
    const { keyTouchesVerse } = await import('./hl-keys.js');
    const v = 'bible:john:3:16';
    expect(keyTouchesVerse(null, v)).toBe(false);
    expect(keyTouchesVerse(undefined, v)).toBe(false);
    expect(keyTouchesVerse(16, v)).toBe(false);
  });
});

describe('verseKeyParts', () => {
  it('splits a verse key into its chapter part and verse number', async () => {
    const { verseKeyParts } = await import('./hl-keys.js');
    expect(verseKeyParts('bible:john:3:16')).toEqual(['bible:john:3', 16]);
    expect(verseKeyParts('study:matthew-5:4')).toEqual(['study:matthew-5', 4]);
  });

  it('returns null for anything that is not a verse key', async () => {
    const { verseKeyParts } = await import('./hl-keys.js');
    expect(verseKeyParts('bible:john:3')).toBeNull();
    expect(verseKeyParts('letter:some-letter:2')).toBeNull();
    expect(verseKeyParts('study:matthew-5:12-s0')).toBeNull();
    expect(verseKeyParts(null)).toBeNull();
    expect(verseKeyParts('')).toBeNull();
  });
});

describe('blockId / blockIndexOf (address stage)', () => {
  const list = [{ v: 'new', bid: 7 }, { v: 'a' }, { v: 'b', bid: 0 }, { v: 'c' }];
  it('a block with no id is keyed by its index; one with an id by its id', () => {
    expect(list.map(blockId)).toEqual([7, 1, 0, 3]);
    expect(blockId(null, 4)).toBe(4);
    expect(blockId({ bid: -1 }, 2)).toBe(2);
    expect(blockId({ bid: '3' }, 2)).toBe(2);
  });
  it('an id finds its block wherever it sits; an id no block holds finds nothing', () => {
    expect(blockIndexOf(list, 7)).toBe(0);
    expect(blockIndexOf(list, 0)).toBe(2);
    expect(blockIndexOf(list, 3)).toBe(3);
    expect(blockIndexOf(list, 2)).toBe(-1);
    expect(blockIndexOf(list, 99)).toBe(-1);
    expect(blockIndexOf(null, 0)).toBe(-1);
  });
});

describe('keyReadingPlace (address stage)', () => {
  const group = { type: 'prophecy-group', intro: [{ v: 'i0' }], nt: { blocks: [{ v: 'n-new', bid: 3 }, { v: 'n0' }] } };
  const entries = { l: { blocks: [{ v: 'a' }, { v: 'new', bid: 9 }, { v: 'b', bid: 1 }] }, w: { paragraphs: [{ text: 'x', bid: 2 }, { text: 'y', bid: 0 }] } };
  const of = (id) => entries[id] || null;
  it('names where the block sits, not its id', () => {
    expect(keyReadingPlace('letter:l:9', of)).toEqual([1]);
    expect(keyReadingPlace('letter:l:1', of)).toEqual([2]);
    expect(keyReadingPlace('wtlb:w:0', of)).toEqual([1]);
  });
  it('a prophecy card paragraph: its group, its card, its place in the card', () => {
    const e = { blocks: [{ v: 'a' }, { ...group, bid: 7 }] };
    expect(keyReadingPlace('letter:g:7:nt:3', () => e)).toEqual([1, 2, 0]);
    expect(keyReadingPlace('letter:g:7:nt:1', () => e)).toEqual([1, 2, 1]);
    expect(keyReadingPlace('letter:g:7:intro:0', () => e)).toEqual([1, 0, 0]);
  });
  it('a journal page: where the paragraph stands now, not when it was written', () => {
    const page = { blocks: [{ id: 'b_100_a', type: 'heading' }, { id: 'b_300_c', type: 'text' }, { id: 'b_200_b', type: 'text' }] };
    expect(['b_100_a', 'b_200_b', 'b_300_c'].map((b) => keyReadingPlace('journal:j_1:' + b, () => page))).toEqual([[0], [2], [1]]);
    expect(keyReadingPlace('journal:j_1:b_gone', () => page)).toBeNull();
    expect(keyReadingPlace('journal:j_2:b_100_a', () => null)).toBeNull();
  });
  it('null when the entry is not at hand, the id is unknown, or the key is not a block key', () => {
    expect(keyReadingPlace('letter:nope:0', of)).toBeNull();
    expect(keyReadingPlace('letter:l:42', of)).toBeNull();
    expect(keyReadingPlace('bible:john:3:16', of)).toBeNull();
    expect(keyReadingPlace('letter:l:x', of)).toBeNull();
    expect(keyReadingPlace('letter:l:0', () => { throw new Error('no corpus'); })).toBeNull();
  });
});
