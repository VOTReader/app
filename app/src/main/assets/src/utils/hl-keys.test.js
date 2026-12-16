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

import { HOLY_DAYS_LETTER_IDS, entryHlBase, blockId, blockIndexOf } from './hl-keys.js';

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
