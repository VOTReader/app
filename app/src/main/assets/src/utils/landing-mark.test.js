import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { blocksTo, clearLanding, keepLanding, landingRange, markLanding, offsetRange, sentWords, spanOf, scrollLandingIntoView, fillsPage, markPlace, markAgain } from './landing-mark.js';
import { wordsPicked } from './passage-link.js';

const block = (html) => { const el = document.createElement('p'); el.innerHTML = html; return el; };

describe('offsetRange: the shared words by their place in the block', () => {
  it('names exactly the characters the sender picked, across inline marks', () => {
    const el = block('alpha <b>bravo</b> charlie');
    expect(offsetRange(el, 6, 11).toString()).toBe('bravo');
    expect(offsetRange(el, 3, 14).toString()).toBe('ha bravo ch');
  });

  it('clamps to the block and refuses an empty or backwards range', () => {
    const el = block('alpha bravo');
    expect(offsetRange(el, 6, 999).toString()).toBe('bravo');
    expect(offsetRange(el, 5, 5)).toBeNull();
    expect(offsetRange(el, 9, 4)).toBeNull();
    expect(offsetRange(el, 50, 60)).toBeNull();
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

  it('end with their first block where the last one is not on the page any more, or stands before it', () => {
    const at = page();
    for (const last of [null, at('b:1'), at('a:1')]) {
      const blocks = blocksTo(at('a:2'), last);
      expect(blocks).toEqual([at('a:2')]);
      expect(read(sentWords(blocks, wordsPicked(8, ['delta', 'xx'], { endKey: 'a:9' })))).toEqual(['delta']);
    }
    expect(sentWords([at('a:2')], wordsPicked(80, ['golf hotel'])), 'a text cut short since').toEqual([]);
  });

  describe('stay lit', () => {
    const g = /** @type {any} */ (globalThis), lit = () => { const h = g.CSS.highlights.get('vot-landing'); return h ? [...h].map(String) : []; };
    const drawn = () => new Promise((r) => { setTimeout(r, 0); });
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
    it('or their page is left', () => {
      const end = keep(page());
      end();
      expect(lit()).toEqual([]);
    });
    it('when the page is drawn anew under them, and not after that tap', async () => {
      const at = page();
      keep(at);
      at('a:1').innerHTML = 'alpha <mark>bravo</mark>';
      await drawn();
      expect(lit()).toEqual(['bravo']);
      at('a:1').click();
      at('a:1').textContent = 'alpha bravo';
      await drawn();
      expect(lit()).toEqual([]);
    });
    it('till another landing has its words lit, which they never take down', async () => {
      const at = page(), end = keep(at), other = offsetRange(at('a:3'), 0, 4);
      markLanding(other);
      at('a:1').textContent = 'alpha bravo';
      await drawn();
      end();
      at('a:1').click();
      expect(lit()).toEqual(['echo']);
      clearLanding(other);
      expect(lit()).toEqual([]);
    });
    it('and an engine that cannot light words is left alone', () => {
      g.CSS = {};
      expect(() => keep(page())()).not.toThrow();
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

  it('a whole letter, kept by its first passage and no words of it, opens at its title though the passage runs past the screen', () => {
    const { sc, el } = page(520, 500);
    el.setAttribute('data-hl-key', 'letter:the-holy-spirit:0');
    scrollLandingIntoView(el, null, 'instant', true);
    expect(sc.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(el.scrollIntoView).not.toHaveBeenCalled();
  });

  it.each([[1200, 500], [0, 0]])('and where a picture stands over that passage, or it is in a prophecy card he keeps folded, the title of a study chapter', (top, height) => {
    const { sc, el } = page(top, height);
    el.setAttribute('data-hl-key', 'letter:lamb-of-god-ch11:1');
    el.insertAdjacentHTML('beforebegin', '<div class="letter-meta" data-hl-key="letter:lamb-of-god-ch11:0"></div>');   // the lines over "Atonement" have a key
    scrollLandingIntoView(el, null, 'instant', true);
    expect(sc.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('a bookmark on a first passage is brought to it', () => {
    const { sc, el } = page(520, 500);
    el.setAttribute('data-hl-key', 'letter:lamb-of-god-ch11:0');
    scrollLandingIntoView(el, null, 'instant', false);
    expect(sc.scrollTo).not.toHaveBeenCalled();
    expect(el.scrollIntoView).toHaveBeenCalled();
  });
});

describe('a block taller than the page (a whole Blessed entry is one block)', () => {
  // review of 12-24: centred, its first line stood under the band
  it.each([[760, true], [701, true], [699, false], [300, false]])('one of %i px in a page of 800, under a band of 50: from its beginning (%s)', (height, fromTop) => {
    document.body.innerHTML = '<div class="screen-scroll"><div class="mini-title"></div><p id="w">words</p></div>';
    const sc = /** @type {any} */ (document.querySelector('.screen-scroll')), el = /** @type {any} */ (document.getElementById('w'));
    Object.defineProperty(sc, 'clientHeight', { value: 800 });
    Object.defineProperty(document.querySelector('.mini-title'), 'offsetHeight', { value: 50 });
    sc.getBoundingClientRect = () => ({ top: 66, bottom: 866, height: 800 });
    el.getBoundingClientRect = () => ({ top: 1266, bottom: 1266 + height, height });
    sc.scrollTo = vi.fn(); el.scrollIntoView = vi.fn();
    scrollLandingIntoView(el, null, 'instant');
    expect(sc.scrollTo.mock.calls).toEqual(fromTop ? [[{ top: 1200 - 50 - 16, behavior: 'instant' }]] : []);
    expect(el.scrollIntoView).toHaveBeenCalledTimes(fromTop ? 0 : 1);
  });

  // an Answers topic's running head hangs over the page from outside its column: the landed paragraph's first line stood behind it
  it.each([[720, true], [6000, true], [690, false]])('one of %i px in an Answers topic, under its running head of 53', (height, fromTop) => {
    document.body.innerHTML = '<div class="screen-scroll"><p id="w">words</p></div><button class="ans-runhead is-under"></button>';
    const sc = /** @type {any} */ (document.querySelector('.screen-scroll')), el = /** @type {any} */ (document.getElementById('w'));
    Object.defineProperty(sc, 'clientHeight', { value: 800 });
    Object.defineProperty(document.querySelector('.ans-runhead'), 'offsetHeight', { value: 53 });
    sc.getBoundingClientRect = () => ({ top: 56, bottom: 856, height: 800 });
    el.getBoundingClientRect = () => ({ top: 1256, bottom: 1256 + height, height });
    sc.scrollTo = vi.fn(); el.scrollIntoView = vi.fn();
    scrollLandingIntoView(el, null, 'instant');
    expect(sc.scrollTo.mock.calls).toEqual(fromTop ? [[{ top: 1200 - 53 - 16, behavior: 'instant' }]] : []);
  });

  // Saved answers, a highlight over the whole of a long paragraph: opened in its middle, its first line 2,600 px above the screen
  it.each([[3000, 1200 - 50 - 16], [700, 1200 - 50 - 16], [300, 1200 - 250]])('words of %i px in it, under a band of 50: in the middle, but never begun above the page or behind the band', (height, top) => {
    document.body.innerHTML = '<div class="screen-scroll"><div class="mini-title"></div><p id="w">words</p></div>';
    const sc = /** @type {any} */ (document.querySelector('.screen-scroll')), el = /** @type {any} */ (document.getElementById('w'));
    Object.defineProperty(sc, 'clientHeight', { value: 800 });
    Object.defineProperty(document.querySelector('.mini-title'), 'offsetHeight', { value: 50 });
    sc.getBoundingClientRect = () => ({ top: 66, bottom: 866, height: 800 });
    el.getBoundingClientRect = () => ({ top: 1266, bottom: 5266, height: 4000 });
    sc.scrollTo = vi.fn();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.getBoundingClientRect = () => /** @type {any} */ ({ top: 1266, bottom: 1266 + height, height });
    scrollLandingIntoView(el, range, 'instant');
    expect(sc.scrollTo.mock.calls).toEqual([[{ top, behavior: 'instant' }]]);
  });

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

/* A shared passage of a topic he has folded opened at the page's top, a row of Yours at its end: the words were not drawn. */
it('a landing in a section of a topic he has folded opens it, as the browser\'s own find does, and then goes there', () => {
  document.body.innerHTML = '<div class="screen-scroll"><div class="ans-fold" hidden="until-found"><p id="w">words</p></div></div>';
  const fold = /** @type {any} */ (document.querySelector('.ans-fold')), el = /** @type {any} */ (document.getElementById('w'));
  const order = [];
  fold.addEventListener('beforematch', () => order.push('opened'));
  el.scrollIntoView = () => order.push(fold.hasAttribute('hidden') ? 'gone there while shut' : 'gone there');
  scrollLandingIntoView(el, null, 'instant');
  expect(order).toEqual(['opened', 'gone there']);
});

/* A highlight over a long paragraph, opened from Yours: the page stood at its middle, its first words a screen above. The
   "Back to Highlights" row stands over the page's first lines too, above the title band. */
describe('words taller than the page (a long highlight opened from the list)', () => {
  it.each([
    [1500, 'their beginning', 1200 - 45 - 50 - 16], [579, 'their beginning', 1200 - 45 - 50 - 16], [577, 'their middle', 1200 + 577 / 2 - 400],
  ])('of %i px, in a page of 800 under a row of 45 and a band of 50: at %s', (height, _where, at) => {
    document.body.innerHTML = '<div class="screen-scroll"><div class="back-hint-row"><div class="mini-title"></div></div><p id="w">before the marked words after</p></div>';
    const sc = /** @type {any} */ (document.querySelector('.screen-scroll')), el = /** @type {any} */ (document.getElementById('w'));
    Object.defineProperty(sc, 'clientHeight', { value: 800 });
    Object.defineProperty(document.querySelector('.back-hint-row'), 'offsetHeight', { value: 45 });
    Object.defineProperty(document.querySelector('.mini-title'), 'offsetHeight', { value: 50 });
    sc.getBoundingClientRect = () => ({ top: 66, bottom: 866, height: 800 });
    el.getBoundingClientRect = () => ({ top: 866, bottom: 3000, height: 2134 });
    const words = /** @type {any} */ (landingRange(el, 'the marked words'));
    words.getBoundingClientRect = () => ({ top: 1266, bottom: 1266 + height, height });
    sc.scrollTo = vi.fn(); el.scrollIntoView = vi.fn();
    scrollLandingIntoView(el, words, 'instant');
    expect(sc.scrollTo.mock.calls).toEqual([[{ top: at, behavior: 'instant' }]]);
    expect(el.scrollIntoView).not.toHaveBeenCalled();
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

  it('under the page a shared link opens with, once that page has gone (the app takes no focus until then)', () => {
    const el = open();
    /** @type {any} */ (window).__votOpening = { el: document.createElement('div'), after: [] };
    scrollLandingIntoView(el, null, 'instant');
    expect(on()).toBe(document.body);
    const after = /** @type {any} */ (window).__votOpening.after;
    delete (/** @type {any} */ (window)).__votOpening;
    after.forEach((/** @type {() => void} */ f) => f());
    expect(on()).toBe(el);
    expect(el.hasAttribute('data-landed'), 'marked by the app, no ring (app.css)').toBe(true);
  });

  it('not from a field, nor from a button the reader went to since', () => {
    for (const id of ['i', 'b']) {
      const el = open();
      const at = /** @type {any} */ (document.getElementById(id));
      at.focus();
      scrollLandingIntoView(el, null, 'instant');
      expect(on()).toBe(at);
    }
  });

  it('from the icon of the link he followed to another place of the page, which its sheet gave the focus back to', () => {
    for (const cls of ['verse-link-icon', 'inline-link-icon inline-link-icon-source']) {
      const el = open();
      const icon = document.createElement('span');
      icon.className = cls; icon.tabIndex = 0;
      el.before(icon);
      icon.focus();
      scrollLandingIntoView(el, null, 'instant');
      expect(on()).toBe(el);
    }
  });

  it('in an entry that is one long block, on the line that holds the words', () => {
    const el = open('<div id="w"><p>First.</p><p id="line">Then the found words.</p><p>Last.</p></div>');
    scrollLandingIntoView(el, landingRange(el, 'the found words'), 'instant');
    expect(on().id).toBe('line');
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

  it('a head cut mid-word marks to the end of that word', () => {
    const el = block('Behold, the multitudes be divided among themselves, and they know it not.');
    const r = landingRange(el, 'the multitudes be divided among themselvesXX and more words than the block');
    expect(r && r.toString()).toBe('the multitudes be divided among themselves');
  });

  it('finds a link’s words over the page’s own line breaks, which are no text there', () => {
    const r = landingRange(block('For as I live, says The Lord,<br>I take no pleasure<br>In the destruction of the wicked.'), 'For as I live, says The Lord,\nI take no pleasure\nIn the destruction of the wicked.');
    expect(String(r)).toBe('For as I live, says The Lord,I take no pleasureIn the destruction of the wicked.');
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

  it('stands beside the whole verse, and beside a paragraph as it is; the words are not touched', () => {
    setup();
    const before = document.getElementById('w').outerHTML;
    markPlace([document.getElementById('w'), document.getElementById('p')]);
    expect(landed()).toEqual(['v-1', 'p']);
    expect(document.getElementById('w').outerHTML).toBe(before);
    delete globalThis.IntersectionObserver;
  });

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

  it('carried over to a page drawn anew, it stays while the words are on the screen, and is over where they are folded away', () => {
    for (const [there, left] of [[true, ['p']], [false, []]]) {
      setup();
      markPlace([document.getElementById('p')]);
      const was = document.getElementById('p'), anew = /** @type {Element} */ (was.cloneNode(true));
      anew.removeAttribute('data-led-to');
      was.replaceWith(anew);
      markAgain(was, anew);
      seen('p', there);
      expect(landed()).toEqual(left);
    }
    delete globalThis.IntersectionObserver;
  });

  it('is taken down at once by who put it there', () => {
    setup();
    markPlace([document.getElementById('w'), document.getElementById('p')])();
    expect(landed()).toEqual([]);
    delete globalThis.IntersectionObserver;
  });
});
