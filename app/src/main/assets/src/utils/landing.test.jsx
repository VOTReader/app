/* A link, a search hit or a shared passage lands on its words. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { blocksTo, keepLanding, landingRange, offsetRange, sentWords, spanOf, scrollLandingIntoView, fillsPage, markPlace } from './landing-mark.js';
import { wordsPicked } from './passage-link.js';
import { splitWithHighlight, highlightExcerptInDom } from './highlight.jsx';

describe('the page goes to the words', () => {
  const block = (html) => { const el = document.createElement('p'); el.innerHTML = html; return el; };

  describe('offsetRange: the shared words by their place in the block', () => {
    it('names exactly the characters the sender picked, across inline marks', () => {
      const el = block('alpha <b>bravo</b> charlie');
      expect(offsetRange(el, 6, 11).toString()).toBe('bravo');
      expect(offsetRange(el, 3, 14).toString()).toBe('ha bravo ch');
    });
  });

  describe('the words somebody sent', () => {
    const page = (inner = '') => {
      document.body.innerHTML = '<div class="screen-scroll">' + (inner || '<p data-hl-key="a:1">alpha bravo</p><h2>A heading</h2><p data-hl-key="a:2">charlie delta</p><p data-hl-key="a:3">echo foxtrot</p>')
        + '</div><div class="screen-scroll"><p data-hl-key="b:1">a page beside</p></div>';
      return (/** @type {string} */ key) => /** @type {HTMLElement} */ (document.querySelector('[data-hl-key="' + key + '"]'));
    };
    const read = (words) => words.map(String);

    it('go from their first block to their last, without what stands between the blocks', () => {
      const at = page(), blocks = blocksTo(at('a:1'), at('a:3'));
      expect(blocks).toEqual([at('a:1'), at('a:2'), at('a:3')]);
      const words = sentWords(blocks, wordsPicked(6, ['bravo', 'echo'], { endKey: 'a:3' }));
      expect(read(words)).toEqual(['bravo', 'charlie delta', 'echo']);
      expect(spanOf(words).toString()).toBe('bravoA headingcharlie deltaecho');
      expect(read(sentWords([at('a:2')], wordsPicked(0, ['charlie'])))).toEqual(['charlie']);
      expect(spanOf([])).toBeNull();
    });

    it('are the same words in a text corrected since, and none where they are others by now', () => {
      const sent = wordsPicked(6, ['bravo', 'echo'], { endKey: 'a:3' });
      const words = (/** @type {string} */ one, /** @type {string} */ three) => {
        const at = page('<p data-hl-key="a:1">' + one + '</p><p data-hl-key="a:2">charlie</p><p data-hl-key="a:3">' + three + '</p>');
        return read(sentWords(blocksTo(at('a:1'), at('a:3')), sent));
      };
      expect(words('alpha <b>br</b>avo', 'echo foxtrot')).toEqual(['bravo', 'charlie', 'echo']);
      expect(words('the alpha, bravo', '“Echo foxtrot')).toEqual(['bravo', 'charlie', '“Echo']);
      expect(words('alpha beta', 'echo foxtrot')).toEqual(['charlie', 'echo']);
      expect(words('alpha beta', 'golf hotel'), 'and what stands between is of another passage').toEqual([]);
    });

    describe('stay lit', () => {
      const g = /** @type {any} */ (globalThis), lit = () => { const h = g.CSS.highlights.get('vot-landing'); return h ? [...h].map(String) : []; };
      const had = [g.CSS, g.Highlight];
      beforeEach(() => { g.Highlight = class extends Set { constructor(...r) { super(r); } }; g.CSS = { highlights: new Map(), supports: () => true }; });
      afterEach(() => { [g.CSS, g.Highlight] = had; document.body.innerHTML = ''; });
      const keep = (at) => keepLanding(() => (at('a:1') ? sentWords([at('a:1')], wordsPicked(6, ['bravo'])) : []), document.querySelector('.screen-scroll'));

      it('until he taps', () => {
        const at = page();
        keep(at);
        expect(lit()).toEqual(['bravo']);
        document.dispatchEvent(new Event('scroll'));
        expect(lit()).toEqual(['bravo']);
        at('a:3').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(lit()).toEqual([]);
      });
    });
  });

  describe('scrollLandingIntoView: the words a link or a search hit points to', () => {
    const page = (top, height) => {
      document.body.innerHTML = '<div class="screen-scroll"><p id="w">words</p></div>';
      const sc = /** @type {any} */ (document.querySelector('.screen-scroll'));
      const el = /** @type {any} */ (document.getElementById('w'));
      Object.defineProperty(sc, 'clientHeight', { value: 800 });
      sc.getBoundingClientRect = () => ({ top: 66, bottom: 866, height: 800 });
      el.getBoundingClientRect = () => ({ top: 66 + top, bottom: 66 + top + height, height });
      sc.scrollTo = vi.fn(); el.scrollIntoView = vi.fn();
      return { sc, el };
    };

    it('stays at the top of the page, under its title, when the words show whole there', () => {
      const { sc, el } = page(420, 300);
      scrollLandingIntoView(el, null, 'instant');
      expect(sc.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
      expect(el.scrollIntoView).not.toHaveBeenCalled();
    });

    it('centres words further down, and tells the column first that a landing is on its way', () => {
      const { sc, el } = page(620, 300);
      const order = [];
      sc.addEventListener('vot:landing', () => order.push('landing'));
      el.scrollIntoView = vi.fn(() => order.push('scroll'));
      scrollLandingIntoView(el, null, 'smooth');
      expect(order).toEqual(['landing', 'scroll']);
      expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
      expect(sc.scrollTo).not.toHaveBeenCalled();
    });

    // a link, or a mark from the Library, to words in a topic he keeps folded: the topic opened at its top, the words shut away
    it('opens the folded section the words stand in, and only then goes to them', () => {
      const { sc, el } = page(620, 300);
      const fold = document.createElement('div'), order = [];
      fold.setAttribute('hidden', 'until-found');
      sc.append(fold); fold.append(el);
      fold.addEventListener('beforematch', () => order.push('open'));
      el.scrollIntoView = vi.fn(() => order.push(fold.hasAttribute('hidden') ? 'shut' : 'scroll'));
      scrollLandingIntoView(el, null, 'instant');
      expect(order).toEqual(['open', 'scroll']);
    });
  });

  describe('a block taller than the page (a whole Blessed entry is one block)', () => {
    const tall = (top) => {
      document.body.innerHTML = '<div class="screen-scroll"><div class="mini-title"></div><p id="w">words</p></div>';
      const sc = /** @type {any} */ (document.querySelector('.screen-scroll'));
      const el = /** @type {any} */ (document.getElementById('w'));
      Object.defineProperty(sc, 'clientHeight', { value: 800 });
      Object.defineProperty(document.querySelector('.mini-title'), 'offsetHeight', { value: 50 });
      sc.getBoundingClientRect = () => ({ top: 66, bottom: 866, height: 800 });
      el.getBoundingClientRect = () => ({ top: 66 + top, bottom: 66 + top + 8000, height: 8000 });
      sc.scrollTo = vi.fn(); el.scrollIntoView = vi.fn();
      scrollLandingIntoView(el, null, 'instant');
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      expect(fillsPage(el)).toBe(true);
      return sc.scrollTo.mock.calls[0][0].top;
    };
    it('opens at its beginning, not in its middle: the page itself where it begins on the first screen', () => {
      expect(tall(250)).toBe(0);
      expect(tall(1200)).toBe(1200 - 50 - 16);
      expect(document.activeElement, 'its beginning is the page\'s title, where the voice is already').toBe(document.body);
    });
  });

  /* 2026-12-22 (TalkBack, S22): a search result opened at its sentence, and the voice began at the title, screens above. */
  describe('the voice and the keyboard land where the eye does', () => {
    const open = (inner = '<p id="w">the found words</p>') => {
      document.body.innerHTML = '<div class="screen-layout"><div class="top-nav"><h1 tabindex="-1">A letter</h1></div><button id="b">Listen</button><input id="i"><div class="screen-scroll">' + inner + '</div></div>';
      const el = /** @type {any} */ (document.getElementById('w'));
      el.scrollIntoView = vi.fn();
      return el;
    };
    const on = () => /** @type {any} */ (document.activeElement);

    it('from the page\'s heading, where opening it put them, and from nowhere', () => {
      let el = open();
      /** @type {any} */ (document.querySelector('h1')).focus();
      scrollLandingIntoView(el, null, 'instant');
      expect(on()).toBe(el);
      el.blur();
      expect(el.hasAttribute('tabindex'), 'never a Tab stop').toBe(false);
      el = open();
      expect(on()).toBe(document.body);
      scrollLandingIntoView(el, null, 'instant');
      expect(on()).toBe(el);
    });
  });

  describe('landingRange: the landed sentence in a block\'s DOM text', () => {
    it('finds the words across text nodes, past a footnote number, in the squashed domain', () => {
      const el = block('Repent, for <em>the  penalty</em><sup class="fn-ref">3</sup> of sin is death, says The Lord.');
      const r = landingRange(el, 'the penalty of sin is death');
      expect(r && r.toString()).toBe('the  penalty3 of sin is death');
    });

    it('falls back to the sentence\'s head when its tail runs past the block', () => {
      const el = block('And He said: the wages of sin is death, but the gift of God is eternal life.');
      const r = landingRange(el, 'the wages of sin is death, but the gift of God is eternal life. And the next block begins');
      expect(r && r.toString()).toBe('the wages of sin is death, but the gift');
    });

    it('of words said twice, the ones at the place meant', () => {
      const el = block('HE LOOKS NOTHING like it<sup class="fn-ref">1</sup> and again HE LOOKS NOTHING like it');
      const at = (/** @type {number} */ near) => { const r = /** @type {Range} */ (landingRange(el, 'HE LOOKS NOTHING', near)), pre = document.createRange(); pre.setStart(el, 0); pre.setEnd(r.startContainer, r.startOffset); return String(pre).length; };
      expect([at(0), at(36)]).toEqual([0, 36]);
    });

    it('is null for words the block does not hold, or none', () => {
      expect(landingRange(block('Nothing here.'), 'zebra crossing at dawn')).toBeNull();
      expect(landingRange(block('Nothing here.'), '')).toBeNull();
      expect(landingRange(null, 'x')).toBeNull();
    });
  });

  describe('markPlace: the line beside the place a link led to', () => {
    /** @type {any} */ let io;
    const setup = () => {
      globalThis.IntersectionObserver = /** @type {any} */ (class { constructor(cb) { io = { cb, on: new Set() }; } observe(e) { io.on.add(e); } unobserve(e) { io.on.delete(e); } disconnect() { io.on.clear(); } });
      document.body.innerHTML = '<span class="verse" id="v-1"><i>1</i><b id="w">words</b></span><p id="p">more</p>';
    };
    const landed = () => [...document.querySelectorAll('[data-led-to]')].map((e) => e.id);
    const seen = (id, isIntersecting) => io.cb([{ target: document.getElementById(id), isIntersecting }]);

    it('waits for the page to reach the place, stays while it shows, and goes when he has read past it', () => {
      setup();
      markPlace([document.getElementById('w')]);
      seen('v-1', false);            // the page is still on its way there
      expect(landed()).toEqual(['v-1']);
      seen('v-1', true); seen('v-1', false);
      expect(landed()).toEqual([]);
      expect(io.on.size).toBe(0);
      delete globalThis.IntersectionObserver;
    });
  });
});

describe('the words are found and lit', () => {
  afterEach(cleanup);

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
  });

  describe('highlightExcerptInDom', () => {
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

    it('a passage put together from several letters: this letter\'s part of it, further in, by many words in a row', () => {
      const part = 'Behold, He is coming again, and He have I poured out on every nation, yet you are offended in Him. Blessed are the thirsty, who have drunk deeply from His cup.';
      const others = 'More Declarations of Blessedness From The Lord, Our God and Savior. Blessed are all those with Their heads raised toward Heaven. ';
      const root = letter('<p>Blessed are all those who choose Him.</p><p>' + part + '</p><p>One more.</p>');
      expect(highlightExcerptInDom(root, others + part).map((e) => e.textContent)).toEqual([part]);
      // a few words there may stand anywhere: they say nothing
      expect(highlightExcerptInDom(letter('<p>Blessed are all those who choose Him.</p>'), others + part)).toEqual([]);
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

    it('refuses a match so broad it would light up the whole letter (85% guard)', () => {
      const root = document.createElement('div');
      root.innerHTML = '<p>alpha beta gamma delta</p><p>epsilon zeta eta theta</p>';
      expect(highlightExcerptInDom(root, 'alpha beta gamma delta epsilon zeta eta theta')).toEqual([]);
      expect(root.querySelector('[data-led-to]')).toBeNull();
    });

    it('a footnote number inside the words does not break the match', () => {
      const root = letter('<p>For God so loved<sup class="fn-ref">12</sup> the world that He gave His only Son.</p>');
      expect(highlightExcerptInDom(root, 'For God so loved the world that He gave')).toHaveLength(1);
    });
  });
});
