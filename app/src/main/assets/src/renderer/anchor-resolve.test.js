/* anchor-resolve — re-anchoring a stored annotation onto the text on screen.
   ────────────────────────────────────────────────────────────────────────
   Every fixture below is REAL text pulled out of the running app, because
   the whole point is that translations differ in ways synthetic strings
   don't reproduce (an added comma here, a substituted divine name there, a
   completely restructured sentence in Young's Literal).

   The defect this locks down: a Bible verse annotation is anchored by
   bibleHlKey(book, chapter, verse), which says nothing about WHICH
   rendering was marked, while the record holds character offsets. Pick a
   different translation and those offsets point at different words —
   silently, and wrongly.

   (Scope, verified: `settings.restoredNames` is NOT part of this — it swaps
   chapter titles and section headings only, never verse text. The Name is
   restored in verse text by choosing the NKJV-R / KJV-R TRANSLATIONS, which
   is exactly the picker path this file is about.)
*/

import { describe, it, expect } from 'vitest';
import { resolveAnchor, resolveEdited } from './anchor-resolve.js';

// John 3:16 — measured from the app on 2026-08-04.
const NKJV = 'For God so loved the world that He gave His only begotten Son, that whoever believes in Him should not perish but have everlasting life.';
const KJV  = 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.';
const YLT  = 'for God did so love the world, that His Son -- the only begotten -- He gave, that every one who is believing in him may not perish, but may have life age-during.';

// 1 Corinthians 12:3 under NKJV vs the NKJV-R (Restored Name) translation.
// The substitution is six characters longer and occurs twice, so every offset
// after it shifts — the subtlest form of the bug, and the likeliest one for
// this app's reader, who has a standing reason to want the restored Name.
const PLAIN    = 'Therefore I make known to you that no one speaking by the Spirit of God calls Jesus accursed, and no one can say that Jesus is Lord except by the Holy Spirit.';
const RESTORED = 'Therefore I make known to you that no one speaking by the Spirit of God calls YahuShua accursed, and no one can say that YahuShua is Lord except by the Holy Spirit.';

/** Build a stored record the way SelectionToolbar does: offsets + the exact slice. */
const mark = (src, phrase) => {
  const start = src.indexOf(phrase);
  if (start < 0) throw new Error('fixture error: phrase not in source');
  return { start, end: start + phrase.length, text: phrase };
};

describe('resolveAnchor — tier 1: nothing changed', () => {
  it('returns the stored offsets untouched when the text still matches', () => {
    const m = mark(NKJV, 'should not perish');
    expect(resolveAnchor(NKJV, m)).toEqual({ start: m.start, end: m.end, exact: true });
  });

  it('is the identity for a mark spanning the whole verse', () => {
    const m = mark(NKJV, NKJV);
    expect(resolveAnchor(NKJV, m)).toEqual({ start: 0, end: NKJV.length, exact: true });
  });
});

describe('resolveAnchor — a letter\'s line breaks (2026-12-25)', () => {
  const now = 'I am The I AM.\nI am The Lord Your God.\nI am The I AM.\n\nYet you.';
  it('a mark made while its lines ran together keeps its own place, its last full stop too', () => {
    const was = 'I AM. I am The Lord Your God.', start = 9;
    expect(resolveAnchor(now, { start, end: start + was.length, text: was })).toEqual({ start, end: start + was.length, exact: true });
  });
  it('over an empty line too, which the text is one longer for', () => {
    const start = now.lastIndexOf('AM.');
    expect(resolveAnchor(now, { start, end: now.length, text: 'AM. Yet you.' })).toEqual({ start, end: now.length, exact: true });
  });
});

describe('resolveAnchor — tier 2: same words, moved', () => {
  it('follows the phrase across a translation that only adds punctuation (KJV)', () => {
    // The bug: stored NKJV offsets 92-109 render as "him should not pe" in KJV.
    const m = mark(NKJV, 'should not perish');
    expect(KJV.slice(m.start, m.end)).toBe('him should not pe');   // the defect, pinned
    const at = resolveAnchor(KJV, m);
    expect(KJV.slice(at.start, at.end)).toBe('should not perish'); // the fix
    expect(at.exact).toBe(true);
  });

  it('absorbs a restored-name substitution EARLIER in the verse (the default mode)', () => {
    const m = mark(PLAIN, 'except by the Holy Spirit');
    expect(RESTORED.slice(m.start, m.end)).not.toBe('except by the Holy Spirit'); // shifted by +12
    const at = resolveAnchor(RESTORED, m);
    expect(RESTORED.slice(at.start, at.end)).toBe('except by the Holy Spirit');
  });

  it('picks the occurrence NEAREST the stored offset when a phrase repeats', () => {
    // "YahuShua" appears twice; a mark on the SECOND must not jump to the first.
    const second = RESTORED.indexOf('YahuShua', RESTORED.indexOf('YahuShua') + 1);
    const m = { start: second, end: second + 8, text: 'YahuShua' };
    const at = resolveAnchor(RESTORED, m);
    expect(at.start).toBe(second);
  });
});

describe('resolveAnchor — never on words he did not mark', () => {
  /** @param {string} from the verse he marked @param {string} mine @param {number} nth @param {string} to the verse now */
  const moved = (from, mine, nth, to) => {
    let start = -1;
    for (let i = 0; i < nth; i++) start = from.indexOf(mine, start + 1);
    const at = resolveAnchor(to, { start, end: start + mine.length, text: mine });
    return at && [at.start, to.slice(at.start, at.end)];
  };
  it('the Name is not the title "Lord" beside it (Psalm 8:1)', () => {
    const nkjv = 'O LORD, our Lord, How excellent is Your name in all the earth';
    expect(moved(nkjv, 'LORD', 1, 'O Jehovah, our Lord, How excellent is thy name in all the earth')).toBeNull();
    expect(moved(nkjv, 'Lord', 1, 'O Jehovah, our Lord, How excellent is thy name in all the earth')).toEqual([15, 'Lord']);
    expect(moved(nkjv, 'LORD', 1, 'O Lord our Lord, how excellent is thy Name in all the worlde!'), 'a Bible that writes both so').toEqual([2, 'Lord']);
  });
  it('words taken from the opening quotation mark on are found where the verse begins without one (John 3:16)', () => {
    const at = resolveAnchor('For God so loved the world, that he gave his only begotten Son', { start: 0, end: 27, text: '“For God so loved the world' });
    expect(at).toMatchObject({ start: 0, end: 26 });
  });

  it('the second of two like phrases stays the second, though it begins no sentence there (Ecclesiastes 1:2)', () => {
    const nkjv = '“Vanity of vanities,” says the Preacher; “Vanity of vanities, all is vanity.”';
    const kjv = 'Vanity of vanities, saith the Preacher, vanity of vanities; all is vanity.';
    expect(moved(nkjv, 'Vanity of vanities', 2, kjv)).toEqual([40, 'vanity of vanities']);
    expect(moved(nkjv, 'Vanity of vanities', 1, kjv)).toEqual([0, 'Vanity of vanities']);
  });
});

describe('resolveAnchor — tier 3: punctuation-insensitive', () => {
  it('re-anchors a phrase whose only difference is an inserted comma', () => {
    // NKJV "the world that He gave" vs KJV "the world, that he gave".
    const m = mark(NKJV, 'the world that He gave');
    expect(KJV.indexOf('the world that He gave')).toBe(-1);   // exact search cannot find it
    const at = resolveAnchor(KJV, m);
    expect(at).not.toBeNull();
    expect(KJV.slice(at.start, at.end)).toBe('the world, that he gave');
    expect(at.exact).toBe(false);
  });

  // sweep mw14: a stored start at or past the new text's last letter mapped to folded
  // index 0, so 'nearest' picked the FIRST occurrence instead of the one by the mark.
  it('a stored start past the last letter keeps the LAST loose occurrence, not the first', () => {
    const text = 'Holy, holy, holy is the Lord — holy!';
    const at = resolveAnchor(text, { start: text.length, end: text.length + 5, text: 'HOLY' });
    expect(at).not.toBeNull();
    expect(at.start).toBe(text.lastIndexOf('holy'));
    expect(at.exact).toBe(false);
  });

  // mw14 refuter r1: the scan stopped at 64 occurrences, so a later, nearer one was never seen.
  it('past 64 repeats the nearest occurrence still wins, loose and exact', () => {
    const text = 'holy! '.repeat(70).trim();
    const loose = resolveAnchor(text, { start: text.length, end: text.length + 4, text: 'HOLY' });
    expect(loose.start).toBe(text.lastIndexOf('holy'));
    const exact = resolveAnchor(text, { start: text.length - 2, end: text.length + 2, text: 'holy' });
    expect(exact.start).toBe(text.lastIndexOf('holy'));
    expect(exact.exact).toBe(true);
    // a tie keeps the earlier occurrence, as before
    expect(resolveAnchor('ab  ab', { start: 2, end: 2, text: 'ab' }).start).toBe(0);
    expect(resolveAnchor('ab x ab', { start: 2, end: 9, text: 'ab' }).start).toBe(0);
    // i18n-text-n1: the nearer 'ab' inside 'xab' is no word, so the farther standalone one wins
    expect(resolveAnchor('xab ab', { start: 2, end: 9, text: 'ab' }).start).toBe(4);
  });
});

// c89: a letter's dash lost its spaces, and the mark over it stopped one character early, before the full stop he had taken.
describe('resolveAnchor — tier 3: the marks at either end of his words', () => {
  const now = 'He says, “Whoever is in Me is a new creation—virgin.” Amen...', of = (text) => { const r = resolveAnchor(now, { start: 9, end: 9 + text.length, text }); return now.slice(r.start, r.end); };
  it('are his still where they stand there', () => {
    expect(of('a new creation — virgin.')).toBe('a new creation—virgin.');
    expect(of('“Whoever is in Me is a new creation — virgin.”')).toBe('“Whoever is in Me is a new creation—virgin.”');
    expect(of('creation — virgin.” Amen...')).toBe('creation—virgin.” Amen...');
  });
  it('are not taken where he took none, and are his still when they are others now', () => {
    expect(of('a new creation — virgin')).toBe('a new creation—virgin');
    expect(of('a new creation — virgin!')).toBe('a new creation—virgin.');
    expect(of('"Whoever is in Me is a new creation — virgin')).toBe('“Whoever is in Me is a new creation—virgin');
  });
});

describe('resolveAnchor — no honest anchor', () => {
  it('returns null when the wording genuinely differs (YLT restructures the verse)', () => {
    const m = mark(NKJV, 'whoever believes in Him');
    expect(resolveAnchor(YLT, m)).toBeNull();
  });

  it('null means SKIP, never paint — the caller must not fall back to raw offsets', () => {
    const m = mark(NKJV, 'should not perish');
    // Proof of why: those raw offsets land on unrelated words in YLT.
    expect(YLT.slice(m.start, m.end)).toBe('who is believing ');
    expect(resolveAnchor(YLT, m)).toBeNull();
  });
});

describe('resolveAnchor — robustness', () => {
  it('keeps a legacy record that has no stored text (clamped offsets, best effort)', () => {
    const at = resolveAnchor(NKJV, { start: 4, end: 7 });
    expect(at).toEqual({ start: 4, end: 7, exact: false });
  });

  it('clamps out-of-range offsets instead of throwing', () => {
    expect(resolveAnchor(NKJV, { start: 9999, end: 10000 })).toBeNull();
    const at = resolveAnchor(NKJV, { start: 0, end: 9999 });
    expect(at.end).toBe(NKJV.length);
  });

  it('handles empty / missing inputs', () => {
    expect(resolveAnchor('', { start: 0, end: 1, text: 'x' })).toBeNull();
    expect(resolveAnchor(NKJV, null)).toBeNull();
    expect(resolveAnchor(null, { start: 0, end: 1 })).toBeNull();
  });

  it('never returns an inverted or empty range', () => {
    for (const src of [NKJV, KJV, YLT, PLAIN, RESTORED]) {
      for (const phrase of ['God', 'the', 'Son', 'not']) {
        const i = NKJV.indexOf(phrase);
        if (i < 0) continue;
        const at = resolveAnchor(src, { start: i, end: i + phrase.length, text: phrase });
        if (at) expect(at.end).toBeGreaterThan(at.start);
      }
    }
  });
});

/* ── Integration: what HighlightableText does with an unanchorable mark ──
   The rule the engine implements on top of resolveAnchor: a bare highlight
   that cannot be placed is SKIPPED (never paint words the reader did not
   mark), but a mark carrying the reader's own NOTE is kept over the whole
   verse with its paint blanked — because dropping it would take the note
   icon with it and leave text the user WROTE unreachable in that
   translation. This suite pins the decision, not the pixels. */
describe('unanchorable marks — the note-access rule', () => {
  const bare = mark(NKJV, 'whoever believes in Him');

  it('a bare highlight cannot be anchored in YLT (so the engine skips it)', () => {
    expect(resolveAnchor(YLT, bare)).toBeNull();
  });

  it('the same is true for a note-bearing mark — the engine, not the resolver, keeps it', () => {
    // resolveAnchor is deliberately kind-agnostic: it answers "where is this
    // text", not "what should be painted". The keep-the-note policy lives in
    // HighlightableText so the resolver stays a pure string function.
    const noteMark = { ...bare, kind: 'note', groupId: 'g1' };
    expect(resolveAnchor(YLT, noteMark)).toBeNull();
    expect(resolveAnchor(NKJV, noteMark)).not.toBeNull();
  });
});

describe('the signs at the ends of a mark, where the text was set right', () => {
  const on = (/** @type {string} */ was, /** @type {string} */ words, /** @type {string} */ now) => {
    const start = was.indexOf(words), r = resolveAnchor(now, { start, end: start + words.length, text: words });
    return r && now.slice(r.start, r.end);
  };
  it('a dash that was two hyphens is still his last sign (Young, Genesis 1:1)', () => {
    expect(on('the heavens and the earth --', 'the earth --', 'the heavens and the earth —')).toBe('the earth —');
  });
  it('a straight quotation mark that is a curly one now is still in it, at both ends', () => {
    expect(on('And he said, "Come now." So he went.', '"Come now."', 'And he said, “Come now.” So he went.')).toBe('“Come now.”');
  });
  it('takes no more signs than he took', () => {
    expect(on('He said: go,', 'go', 'He said—go.”')).toBe('go');
    expect(on('and he went, then', 'he went,', 'and He went.” Then')).toBe('He went.');
  });
});

describe('resolveEdited — the marked words themselves were edited', () => {
  const at = (/** @type {string} */ text, /** @type {string} */ words, start = 0) => {
    const r = resolveEdited(text, { start, text: words });
    return r && text.slice(r.start, r.end);
  };
  const LETTER = 'Vines of wickedness grow unimpeded, putting down roots, and break down truly every barrier.';
  it('covers a word the author put in', () => { expect(at(LETTER, 'break down every barrier', 60)).toBe('break down truly every barrier'); });
  it('closes over a word he took out', () => { expect(at('the prideful humbled and the abased', 'humbled and the haughty abased', 13)).toBe('humbled and the abased'); });
  it('keeps the sentence’s last sign with it', () => {
    expect(at(LETTER, 'and break down every barrier.', 56)).toBe('and break down truly every barrier.');
    expect(at('He said, “Go down now.” So he went.', '"Go now."', 9)).toBe('“Go down now.”');
  });
  it('takes the changed word, at an end too', () => {
    expect(at('break down each and every wall', 'every barrier', 20)).toBe('every wall');
    expect(at('He speaks; hear Him', 'He spoke', 0)).toBe('He speaks');
  });
  it('keeps as many of the words as it can, and whole words only', () => { expect(at(LETTER, 'down every', 66)).toBe('down truly every'); });
  it('takes the nearest of two that are as near in words', () => {
    expect(at('She was good. A long line between them. It was good.', 'He was good', 42)).toBe('It was good');
    expect(at('She was good. A long line between them. It was good.', 'He was good', 0)).toBe('She was good');
  });
  it('a curly and a straight apostrophe are one word', () => { expect(at('it is God\u2019s own holy mountain', "God's holy mountain", 6)).toBe('God\u2019s own holy mountain'); });
  it('gives up when more than half of the words are gone, and on one word', () => {
    expect(at(LETTER, 'the lanterns of a harbor')).toBeNull();
    expect(at(LETTER, 'lantern')).toBeNull();
    expect(resolveEdited('', { start: 0, text: 'some words' })).toBeNull();
    expect(resolveEdited(LETTER, { start: 0 })).toBeNull();
  });

  // The last look has no spaces in it at all.
  it('finds words that differ only in their spaces, on whole words', () => {
    expect(resolveAnchor('His mercy endures forever.', { start: 10, end: 28, text: 'endures for ever' })).toEqual({ start: 10, end: 25, exact: false });
    expect(resolveAnchor('that proceeds\nFrom the mouth', { start: 5, end: 22, text: 'proceedsFrom the' })).toEqual({ start: 5, end: 22, exact: false });
    expect(resolveAnchor('The forevermore', { start: 4, end: 12, text: 'for ever' }), 'never a part of a word').toBeNull();
  });
});
