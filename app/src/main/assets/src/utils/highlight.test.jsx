/* highlight — excerpt-highlight helpers (TEST1).
   ─────────────────────────────────────────────────────────────────────
   normalizeForHighlight + splitWithHighlight were load-bearing but 0%
   covered: they decide what the user sees highlighted in search results
   and cross-volume excerpt tap-throughs. Diacritic/smart-quote folding is
   exactly the string logic that breaks silently. highlightExcerptInDom is
   the imperative post-render path (anchor + drift-tolerant walk). */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { normalizeForHighlight, splitWithHighlight, highlightExcerptInDom } from './highlight.jsx';

afterEach(cleanup);

describe('normalizeForHighlight', () => {
  it('folds smart quotes + en/em dashes to ASCII and lowercases', () => {
    expect(normalizeForHighlight('“Grace” — Thy')).toBe('"grace" - thy');
    expect(normalizeForHighlight('It’s a – test')).toBe("it's a - test");
    expect(normalizeForHighlight('I am He.\nI am')).toBe('i am he. i am');
  });
  it('stringifies non-strings + tolerates null/undefined', () => {
    expect(normalizeForHighlight(null)).toBe('');
    expect(normalizeForHighlight(undefined)).toBe('');
    expect(normalizeForHighlight(42)).toBe('42');
  });
});

describe('splitWithHighlight', () => {
  it('wraps the first case-insensitive match in <mark class="letter-highlight">, preserving casing + surrounding text', () => {
    const { container } = render(/** @type {any} */ (<div>{splitWithHighlight('Amazing Grace abounds', 'grace', 'k')}</div>));
    const mark = container.querySelector('mark.letter-highlight');
    expect(mark).toBeTruthy();
    expect(mark.textContent).toBe('Grace');                          // original casing preserved
    expect(container.textContent).toBe('Amazing Grace abounds');     // before + match + after intact
  });
  it('matches across smart-quote normalization', () => {
    const { container } = render(/** @type {any} */ (<div>{splitWithHighlight('the Lord’s word', "lord's", 'k')}</div>));
    expect(container.querySelector('mark.letter-highlight').textContent).toBe('Lord’s');
  });
  it('returns null on no match / empty inputs / needle longer than text', () => {
    expect(splitWithHighlight('hello', 'zzz', 'k')).toBeNull();
    expect(splitWithHighlight('', 'x', 'k')).toBeNull();
    expect(splitWithHighlight('hi', null, 'k')).toBeNull();
    expect(splitWithHighlight('hi', 'a longer needle', 'k')).toBeNull();
  });
});

describe('highlightExcerptInDom', () => {
  it('returns [] on empty inputs', () => {
    expect(highlightExcerptInDom(null, 'x')).toEqual([]);
    expect(highlightExcerptInDom(document.createElement('div'), '')).toEqual([]);
  });

  it('wraps the matched paragraph in <mark>, returns the hit, then auto-clears after the timeout', () => {
    // jsdom doesn't implement scrollIntoView (called once a hit is found).
    Element.prototype.scrollIntoView = function () {};
    vi.useFakeTimers();
    try {
      const root = document.createElement('div');
      root.innerHTML = '<p>An unrelated opening line sits here first.</p>' +
        '<p>Behold I stand at the door and knock today.</p>';
      const hits = highlightExcerptInDom(root, 'Behold I stand at the door and knock');
      expect(hits.length).toBe(1);                                            // only the matching paragraph
      expect([...root.querySelectorAll('[data-led-to]')]).toEqual(hits);
      expect(root.querySelector('mark')).toBeNull();                          // the words themselves are not touched: a choice of words made over them holds
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns [] when the anchor is not found', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>Nothing in here matches the needle text at all friend.</p>';
    expect(highlightExcerptInDom(root, 'completely different words absent entirely from source')).toEqual([]);
  });
});

describe('highlightExcerptInDom — the anchor, the drift walk and the guards', () => {
  let scrolled;
  beforeEach(() => {
    scrolled = [];
    Element.prototype.scrollIntoView = function (opts) { scrolled.push([this, opts]); };
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  /** A letter body: an opening, the given paragraphs, a closing. Enough
      unrelated paragraphs that a real hit stays under the 85% guard. */
  function letter(...paras) {
    const root = document.createElement('div');
    root.innerHTML = '<p>Dear children, hear this opening word now.</p>' +
      paras.join('') +
      '<p>Another unrelated paragraph sits here.</p>' +
      '<div class="letter-closing">Sincerely, your servant always.</div>';
    return root;
  }
  const marked = (root) => Array.from(root.querySelectorAll('[data-led-to]')).map((m) => m.textContent).join('|');

  it('an excerpt with no word characters highlights nothing', () => {
    expect(highlightExcerptInDom(letter('<p>Some text here</p>'), '— … —')).toEqual([]);
  });

  it('a body with no text paragraphs highlights nothing', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>   </p><span>not a paragraph</span>';
    expect(highlightExcerptInDom(root, 'not a paragraph')).toEqual([]);
  });

  it('falls back to a 6- then 4-token anchor when the full 8-token prefix is not in the text', () => {
    // The excerpt's 7th word differs from the letter: the 8-token anchor fails,
    // the 6-token one lands.
    const root = letter('<p>Behold I stand at the door and knock loudly.</p>');
    const hits = highlightExcerptInDom(root, 'Behold I stand at the door AND WAIT for you');
    expect(hits).toHaveLength(1);
    expect(hits[0].textContent).toContain('Behold');
    const root4 = letter('<p>Behold I stand here and knock.</p>');
    expect(highlightExcerptInDom(root4, 'Behold I stand here ALWAYS WITHOUT FAIL')).toHaveLength(1);
  });

  it('skips lead-in words the letter does not have there (an Answers passage\'s "Thus says The Lord:")', () => {
    const root = letter('<p>Come forth, O acolytes of satan, all you wicked vipers who shake your fists!</p>');
    const hits = highlightExcerptInDom(root, 'Thus says The Lord: Come forth, O acolytes of satan, all you wicked vipers');
    expect(hits).toHaveLength(1);
    expect(marked(root)).toContain('Come forth');
    expect(marked(root)).not.toMatch(/Thus/);
    // nine lead-in words is past the skip: nothing is marked
    expect(highlightExcerptInDom(letter('<p>Come forth, O acolytes of satan, all you wicked vipers.</p>'),
      'one two three four five six seven eight nine Come forth O acolytes of satan')).toEqual([]);
  });

  it('a passage put together from several letters: this letter\'s part of it, further in, by many words in a row', () => {
    const part = 'Behold, He is coming again, and He have I poured out on every nation, yet you are offended in Him. Blessed are the thirsty, who have drunk deeply from His cup.';
    const others = 'More Declarations of Blessedness From The Lord, Our God and Savior. Blessed are all those with Their heads raised toward Heaven. ';
    const root = letter('<p>Blessed are all those who choose Him.</p><p>' + part + '</p><p>One more.</p>');
    expect(highlightExcerptInDom(root, others + part).map((e) => e.textContent)).toEqual([part]);
    // a few words there may stand anywhere: they say nothing
    expect(highlightExcerptInDom(letter('<p>Blessed are all those who choose Him.</p>'), others + part)).toEqual([]);
  });

  it('goes by the passage\'s own words, not by the lead-in\'s, where those stand in the letter as well, earlier', () => {
    const root = letter('<p>Thus says The Lord to the nations of old.</p>', '<p>Hear, all of you.</p>', '<p>Come forth, O acolytes of satan, all you wicked vipers who shake your fists!</p>');
    highlightExcerptInDom(root, 'Thus says The Lord: Come forth, O acolytes of satan, all you wicked vipers');
    expect(marked(root)).toBe('Come forth, O acolytes of satan, all you wicked vipers who shake your fists!');
  });

  it('and not by the few words an excerpt ends on, where its longer runs stand elsewhere', () => {
    const root = letter('<p>And they shall know that I am The Lord.</p>', '<p>Hear, all of you.</p>', '<p>I will gather My people from the north, says your God.</p>');
    highlightExcerptInDom(root, 'I will gather My people from the north, know that I am The Lord');
    expect(marked(root)).toMatch(/^I will gather My people/);
  });

  it('a short excerpt (under 4 tokens) still anchors on what it has', () => {
    const root = letter('<p>Be still and know.</p>');
    expect(highlightExcerptInDom(root, 'Be still')).toHaveLength(1);
  });

  it('walks past small insertions in the text (lookahead) into the next paragraph', () => {
    const root = letter(
      '<p>The Lord is my shepherd, I shall not want.</p>',
      '<p>He makes me lie down in green pastures.</p>',
    );
    // The 8-token anchor is intact; past it the excerpt omits "me" (the text's
    // extra word is stepped over by the lookahead) and adds "truly" (a drift
    // the walk absorbs), and still reaches paragraph two.
    const hits = highlightExcerptInDom(root,
      'The Lord is my shepherd I shall not want He makes lie down in green truly pastures');
    expect(hits.map((h) => h.textContent)).toEqual([
      'The Lord is my shepherd, I shall not want.',
      'He makes me lie down in green pastures.',
    ]);
    expect(scrolled).toHaveLength(1);
    expect(scrolled[0][0]).toBe(hits[0]);
    expect(scrolled[0][1]).toEqual({ block: 'center' });
  });

  it('stops walking once the excerpt drifts too far from the text', () => {
    const root = letter(
      '<p>Blessed are the poor in spirit for theirs is the kingdom.</p>',
      '<p>' + 'zz '.repeat(4) + 'Blessed are they that mourn.</p>',
    );
    const noise = Array.from({ length: 12 }, (_, i) => 'nomatch' + i).join(' ');
    const hits = highlightExcerptInDom(root,
      'Blessed are the poor in spirit for theirs ' + noise + ' blessed are they that mourn');
    expect(hits).toHaveLength(1); // never reached the second paragraph
  });

  it('refuses a match so broad it would light up the whole letter (85% guard)', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>alpha beta gamma delta</p><p>epsilon zeta eta theta</p>';
    expect(highlightExcerptInDom(root, 'alpha beta gamma delta epsilon zeta eta theta')).toEqual([]);
    expect(root.querySelector('[data-led-to]')).toBeNull();
  });

  describe('the page goes to the words, not to the middle of their paragraph', () => {
    /** A page of 800 px whose first paragraph is 4000 high; words stand at 10 px per character of the paragraph. */
    const page = (/** @type {string} */ html, /** @type {string} */ words) => {
      const sc = /** @type {any} */ (document.createElement('div')); sc.className = 'screen-scroll'; sc.innerHTML = '<main>' + html + '</main>';
      document.body.replaceChildren(sc);
      const box = (/** @type {number} */ top, /** @type {number} */ height) => /** @type {any} */ ({ top, height, bottom: top + height });
      Object.defineProperty(sc, 'clientHeight', { value: 800 });
      sc.getBoundingClientRect = () => box(0, 800); sc.scrollTo = vi.fn();
      sc.querySelectorAll('p').forEach((/** @type {any} */ p) => { p.getBoundingClientRect = () => box(300, 4000); });
      const was = Range.prototype.getBoundingClientRect;
      Range.prototype.getBoundingClientRect = function () { return box(300 + 10 * this.startOffset, 20); };
      try { return [highlightExcerptInDom(sc.firstChild, words), sc.scrollTo.mock.calls[0][0].top, sc]; } finally { Range.prototype.getBoundingClientRect = was; }
    };
    const long = 'x '.repeat(100) + 'Behold, the day is coming and is already here.';

    it('in a paragraph five screens tall', () => {
      const [hits, top] = page('<p>' + long + '</p><p>One more.</p><p>And one more.</p>', 'Behold, the day is coming and is already here.');
      expect(hits).toHaveLength(1);
      expect(top).toBe(300 + 2000 + 10 - 400);   // the words' own line in the middle of the page
      expect(scrolled).toEqual([]);
    });

    it('to the passage itself where an earlier one opens with the same words', () => {
      const opens = 'Thus says The Lord to all who dwell in this land: ';
      const [hits] = page('<p>' + opens + 'Hear Me.</p><p>Another word.</p><p>' + opens + 'Turn from your ways and live, says The Lord.</p>', opens + 'Turn from your ways and live, says The Lord.');
      expect(hits.map((/** @type {any} */ e) => e.textContent.slice(-9))).toEqual(['The Lord.']);
    });

    it('in a letter quoted all but whole too, though nothing is marked there', () => {
      const [hits, top, sc] = page('<p>' + long + '</p>', 'Behold, the day is coming and is already here.');
      expect(hits).toEqual([]);
      expect(sc.querySelector('[data-led-to]')).toBeNull();
      expect(top).toBe(300 + 2000 + 10 - 400);
    });
  });

  it('a footnote number inside the words does not break the match', () => {
    const root = letter('<p>For God so loved<sup class="fn-ref">12</sup> the world that He gave His only Son.</p>');
    expect(highlightExcerptInDom(root, 'For God so loved the world that He gave')).toHaveLength(1);
  });

  it('matches through poetry and closing blocks, not only <p>', () => {
    const root = document.createElement('div');
    root.innerHTML = '<p>Opening words go here.</p><div class="letter-poetry">Sing to the Lord a new song</div>' +
      '<p>Something else.</p><p>More text.</p><div class="letter-closing-fn">End</div>';
    const hits = highlightExcerptInDom(root, 'Sing to the Lord a new song');
    expect(hits).toHaveLength(1);
    expect(hits[0].className).toBe('letter-poetry');
  });
});
