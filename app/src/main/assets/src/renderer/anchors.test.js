// @ts-nocheck
/* A mark stands on its words: found again when the text, the Bible or the page's layout changed, and never on half a word. */
import { describe, it, expect, afterEach } from 'vitest';
import { resolveAnchor, resolveEdited } from './anchor-resolve.js';
import { chromeAwareView, refindRange } from './anchor-view.js';
import { snapRangeToWords } from './annotation-engine.jsx';

describe('found again in words that changed', () => {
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
  });

  describe('resolveAnchor — a letter\'s line breaks (2026-12-25)', () => {
    const now = 'I am The I AM.\nI am The Lord Your God.\nI am The I AM.\n\nYet you.';
    it('a mark made while its lines ran together keeps its own place, its last full stop too', () => {
      const was = 'I AM. I am The Lord Your God.', start = 9;
      expect(resolveAnchor(now, { start, end: start + was.length, text: was })).toEqual({ start, end: start + was.length, exact: true });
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
  });

  describe('resolveAnchor — no honest anchor', () => {
    it('returns null when the wording genuinely differs (YLT restructures the verse)', () => {
      const m = mark(NKJV, 'whoever believes in Him');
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
  });

  describe('the signs at the ends of a mark, where the text was set right', () => {
    const on = (/** @type {string} */ was, /** @type {string} */ words, /** @type {string} */ now) => {
      const start = was.indexOf(words), r = resolveAnchor(now, { start, end: start + words.length, text: words });
      return r && now.slice(r.start, r.end);
    };
    it('a straight quotation mark that is a curly one now is still in it, at both ends', () => {
      expect(on('And he said, "Come now." So he went.', '"Come now."', 'And he said, “Come now.” So he went.')).toBe('“Come now.”');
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
    it('keeps as many of the words as it can, and whole words only', () => { expect(at(LETTER, 'down every', 66)).toBe('down truly every'); });
    it('takes the nearest of two that are as near in words', () => {
      expect(at('She was good. A long line between them. It was good.', 'He was good', 42)).toBe('It was good');
      expect(at('She was good. A long line between them. It was good.', 'He was good', 0)).toBe('She was good');
    });
    it('gives up when more than half of the words are gone, and on one word', () => {
      expect(at(LETTER, 'the lanterns of a harbor')).toBeNull();
      expect(at(LETTER, 'lantern')).toBeNull();
      expect(resolveEdited('', { start: 0, text: 'some words' })).toBeNull();
      expect(resolveEdited(LETTER, { start: 0 })).toBeNull();
    });
  });
});

describe('between the page and the stored text', () => {
  const block = (html) => {
    document.body.innerHTML = '<div id="c">' + html + '</div>';
    return document.getElementById('c');
  };

  afterEach(() => { document.body.innerHTML = ''; });

  describe('chromeAwareView', () => {
    it('inserts a line break when the text crosses into another P, taking the next character offset', () => {
      // textContent is 'Bestrong' (8 chars); the view is 'Be\nstrong' (9 chars).
      const v = chromeAwareView(block('<p>Be</p><p>strong</p>'));
      expect(v.text).toBe('Be\nstrong');
      expect(v.at).toEqual([0, 1, 2, 2, 3, 4, 5, 6, 7]);
    });

    it('leaves every chrome class out, including a glyph nested inside a chrome span', () => {
      const v = chromeAwareView(block('<p>Be<span class="hl-note-icon"><span>\u266A</span></span> strong<span class="verse-link-icon">\u2197</span>.</p>'));
      expect(v.text).toBe('Be strong.');
      expect(v.at[0]).toBe(0);
      expect(v.at[v.at.length - 1]).toBe(11);
    });
  });

  describe('refindRange', () => {
    // A mark kept before the <br> counted has its two lines run together: it stays where it is, and follows its words.
    it('finds a mark kept with two lines glued together, where it was and where it moved to', () => {
      const c = block('<p>that proceeds<br>From the mouth of God</p>');
      expect(refindRange(chromeAwareView(c), 5, 27, 'proceedsFrom the mouth')).toEqual({ start: 5, end: 27 });
      const d = block('<p>Every word that proceeds<br>From the mouth of God</p>');
      expect(refindRange(chromeAwareView(d), 5, 27, 'proceedsFrom the mouth')).toEqual({ start: 16, end: 38 });
    });

    it('maps back through chrome: stored textContent offsets become view offsets and back', () => {
      const c = block('<p>Be<span class="fn-ref">1</span> strong and of good courage.</p>');
      // 'strong' is textContent 4..10 (the '1' at 2 is chrome, the space at 3).
      expect(refindRange(chromeAwareView(c), 4, 10, 'strong')).toEqual({ start: 4, end: 10 });
    });

    it('returns null when the words are nowhere', () => {
      const c = block('<p>Be strong and of good courage</p>');
      expect(refindRange(chromeAwareView(c), 0, 9, 'should not perish')).toBeNull();
    });
  });
});

describe('what counts as a word', () => {
  // heart-1 + i18n-text-n1 (audit 2026-11-23 #5): ASCII \w trimmed accented letters off saved marks,
  // and re-anchoring in another translation matched inside other words.
  const RVR_316 = 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.';

  const sel = (text, word) => { const i = text.indexOf(word); return snapRangeToWords(text, i, i + word.length); };
  const pick = (text, r) => text.slice(r.start, r.end);

  describe('snapRangeToWords keeps accented words whole (heart-1)', () => {
    it('"amó" saves as amó, not am', () => { expect(pick(RVR_316, sel(RVR_316, 'amó'))).toBe('amó'); });
    it('Hebrew snaps to the word, not to nothing', () => {
      const t = 'The Name שָׁלוֹם means peace.';
      const w = 'שָׁלוֹם';
      expect(pick(t, sel(t, w))).toBe(w);
    });
    it('a superscript verse number stays out of the mark ("¹⁶For" -> For)', () => {
      const t = '¹⁶For God so loved the world';
      expect(pick(t, snapRangeToWords(t, 0, 5))).toBe('For');
    });
  });

  describe('resolveAnchor needs a word boundary in tiers 2-3 (i18n-text-n1)', () => {
    it('tier 1 still keeps a mark whose own offsets match, so an old cut mark keeps painting where it was made', () => {
      expect(resolveAnchor(RVR_316, { start: 21, end: 23, text: 'am' })).toEqual({ start: 21, end: 23, exact: true });
    });
    it('a stored "the" does not land inside "there"', () => {
      expect(resolveAnchor('and there was light', { start: 0, end: 3, text: 'the' })).toBeNull();
    });
  });
});
