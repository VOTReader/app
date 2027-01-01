/* The line he was at stays where it was: a page drawn again, another text size, another Bible. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { anchorContentTop, captureAnchor, isFirstContent, placeTarget } from './scroll-place.js';
import { keepReadersLine } from './keep-line.js';
import { lineToKeep, lineNow } from './page-line.js';
import { pageToTop } from './page-top.js';

describe('the place of a page', () => {
  function rect(top, width = 100, height = 20) {
    return { top, left: 0, width, height, right: width, bottom: top + height, x: 0, y: top, toJSON: () => ({}) };
  }

  function stubRect(el, r) {
    el.getBoundingClientRect = () => r;
  }

  /** A column at top 100 with scrollTop 50, holding anchored children. */
  function column() {
    const el = document.createElement('div');
    stubRect(el, rect(100));
    el.scrollTop = 50;
    return el;
  }

  function child(el, key, top, width = 100, height = 20) {
    const c = document.createElement('p');
    c.setAttribute('data-hl-key', key);
    stubRect(c, rect(top, width, height));
    el.appendChild(c);
    return c;
  }

  describe('captureAnchor', () => {
    // A note's icon sits in its paragraph and carries the paragraph's key: a place kept by the icon came back by the
    // paragraph, up to a paragraph's height away, in every letter with a note or a bookmark in it.
    it('keeps a place by the paragraph, never by a note or bookmark icon in it', () => {
      const el = column();
      stubRect(el, rect(100, 300, 500));
      const p = child(el, 'letter:x:0', -700, 300, 790);   // its last lines are above the top
      child(el, 'letter:x:1', 95, 300, 400);
      const icon = document.createElement('span');
      icon.setAttribute('data-hl-key', 'letter:x:0'); icon.setAttribute('role', 'button');
      stubRect(icon, rect(80, 14, 14)); p.appendChild(icon);
      expect(captureAnchor(el)).toMatchObject({ anchorKey: 'letter:x:1', anchorOff: 5 });
    });

    // 12-27, an Answers topic with one section open: the words of a shut one have boxes too, over what follows them, and the
    // place was kept by one of those. The app opened again, the topic's details not there yet: it stood there, 17 paragraphs away.
    it('never by a paragraph folded away', () => {
      const el = column();
      stubRect(el, rect(100, 300, 500));
      child(el, 'wtlb:x:3', -400, 300, 30);                                // the shut section's name
      const fold = document.createElement('div');
      fold.setAttribute('hidden', 'until-found');
      el.appendChild(fold);
      child(fold, 'wtlb:x:4', -370, 300, 460); child(fold, 'wtlb:x:5', 90, 300, 460);
      child(el, 'wtlb:x:9', -370, 300, 30);
      child(el, 'wtlb:x:10', -340, 300, 420); child(el, 'wtlb:x:11', 80, 300, 200);   // the open one, and he is in it
      expect(captureAnchor(el)).toMatchObject({ anchorKey: 'wtlb:x:11', anchorOff: 20 });
    });
  });

  describe('anchorContentTop', () => {
    it('finds an anchor key containing a double quote', () => {
      const el = column();
      child(el, 'a"b', 400);
      // (400 - 100) + 50 = 350; the key is escaped into the selector.
      expect(anchorContentTop(el, 'a"b')).toBe(350);
    });
  });

  describe('placeTarget', () => {
    it('returns y 0, unanchored, for a null saved place', () => {
      expect(placeTarget(column(), null)).toEqual({ y: 0, anchored: false });
    });

    it('returns the legacy number when saved is a number', () => {
      expect(placeTarget(column(), 120)).toEqual({ y: 120, anchored: false });
    });

    it('lets the anchor win over the saved y', () => {
      const el = column();
      child(el, 'k1', 300);
      child(el, 'k2', 400);
      // anchor k2: aTop (400 - 100) + 50 = 350; off 10 -> 360
      expect(placeTarget(el, { y: 80, anchorKey: 'k2', anchorOff: 10 })).toEqual({ y: 360, anchored: true });
    });

    it('falls back to the saved y when the anchor has no box', () => {
      const el = column();
      child(el, 'k1', 300, 0, 0);
      expect(placeTarget(el, { y: 80, anchorKey: 'k1', anchorOff: 10 })).toEqual({ y: 80, anchored: false });
    });

    describe('a text of another size than when the place was saved', () => {
      /** One long paragraph from the column's top, and a page that goes on `rest` px after it. */
      const letter = (height, rest = 0) => {
        const el = column();
        child(el, 'k1', 50, 100, height);            // aTop (50 - 100) + 50 = 0
        Object.defineProperty(el, 'scrollHeight', { value: height + rest });
        Object.defineProperty(el, 'clientHeight', { value: 800 });
        return el;
      };
      const half = { y: 1000, anchorKey: 'k1', anchorOff: 1000, anchorH: 2000 };

      it('deep in a long paragraph: the same share of it', () => {
        expect(placeTarget(letter(3000), half)).toEqual({ y: 1500, anchored: true });
      });

      it('what stood under the title band stands there again, not what the band covered', () => {
        const el = letter(1000), band = document.createElement('div');
        band.className = 'mini-title';
        stubRect(band, rect(50, 100, 60));
        el.appendChild(band);
        expect(placeTarget(el, half)).toEqual({ y: 470, anchored: true });   // 1060 of 2000 is 530 of 1000
      });

      it('the same size: the exact pixel', () => {
        expect(placeTarget(letter(2000), half)).toEqual({ y: 1000, anchored: true });
      });

      it('a place saved before the height was kept: the pixel, as it always was', () => {
        expect(placeTarget(letter(3000), { y: 1000, anchorKey: 'k1', anchorOff: 1000 })).toEqual({ y: 1000, anchored: true });
      });

      it('past the text: the same share of what comes after it', () => {
        const end = { y: 2300, anchorKey: 'k1', anchorOff: 2300, anchorH: 2000, anchorTail: 1200 };
        expect(placeTarget(letter(3000, 1800), end)).toEqual({ y: 3450, anchored: true });
        expect(placeTarget(letter(2000, 1200), end)).toEqual({ y: 2300, anchored: true });
      });

      it('past the text, with what comes after it not drawn yet: not there yet', () => {
        const end = { y: 2300, anchorKey: 'k1', anchorOff: 2300, anchorH: 2000, anchorTail: 1200 };
        expect(placeTarget(letter(2000, 0), end)).toEqual({ y: 2300, anchored: false });
      });
    });
  });

  describe('a list keeps its place by its row (data-place, 12-22)', () => {
    it('the row goes back to where it was when what is above it has another height', () => {
      const el = column();
      for (const [key, top] of /** @type {[string, number][]} */ ([['best|0', 60], ['v1|4', 400]])) {
        const row = document.createElement('button');
        row.setAttribute('data-place', key);
        stubRect(row, rect(top));
        el.appendChild(row);
      }
      expect(placeTarget(el, { y: 700, anchorKey: 'v1|4', anchorOff: 12, anchorH: 20 })).toEqual({ y: 362, anchored: true });
      expect(isFirstContent(el, 'best|0')).toBe(true);
    });
  });

  describe('a few pixels down is the top', () => {
    it('a place a nudge left is the top: the page title is never half under the bar', () => {
      const el = column();
      expect(placeTarget(el, { y: 11, anchorKey: null, anchorOff: 0 }).y).toBe(0);
      expect(placeTarget(el, 47).y).toBe(0);
      child(el, 'k1', 60);                               // content at 10: the anchor's own place, 25 px down the page
      expect(placeTarget(el, { y: 25, anchorKey: 'k1', anchorOff: 15 })).toEqual({ y: 0, anchored: true });
      expect(placeTarget(el, { y: 20, anchorKey: 'k1', anchorOff: -5 })).toEqual({ y: 0, anchored: true });
    });
  });
});

describe('the line kept', () => {
  /** A scroller whose blocks move down by `grow` px each after the change (the text got bigger above them). */
  function page() {
    document.body.innerHTML = '<div class="screen-scroll"><p data-hl-key="a"></p><p data-hl-key="b"></p><p data-hl-key="c"></p></div>';
    const scroller = /** @type {HTMLElement} */ (document.querySelector('.screen-scroll'));
    let scale = 1;
    const tops = { a: 0, b: 400, c: 800 };
    scroller.getBoundingClientRect = () => /** @type {any} */ ({ top: 100, bottom: 900, height: 800 });
    for (const el of scroller.querySelectorAll('p')) {
      const k = /** @type {'a'|'b'|'c'} */ (el.getAttribute('data-hl-key'));
      el.getBoundingClientRect = () => {
        const top = 100 + tops[k] * scale - scroller.scrollTop;
        return /** @type {any} */ ({ top, bottom: top + 400 * scale, height: 400 * scale });
      };
    }
    return { scroller, grow: (s) => { scale = s; } };
  }

  /**
   * A column of real text: lines of 40 characters, 20 px each, at size 1; bigger text has fewer on a line and taller lines.
   * @param {string[]} blocks  the text of each; '#' first: not a block of the letter (the footnotes, Mark as read)
   */
  function lines(blocks, before = '') {
    document.body.innerHTML = before + '<div class="screen-scroll" id="read">' + blocks.map((t, i) => (t[0] === '#' ? '<button>' + t.slice(1) + '</button>' : '<p data-hl-key="k' + i + '">' + t + '</p>')).join('') + '</div>';
    const col = /** @type {HTMLElement} */ (document.getElementById('read'));
    let size = 1;
    const wide = () => Math.floor(40 / size), tall = () => 20 * size;
    const rows = (/** @type {Element} */ el) => Math.ceil((el.textContent || '').length / wide());
    const topOf = (/** @type {Element} */ el) => { let y = 100 - col.scrollTop; for (const c of col.children) { if (c === el) break; y += rows(c) * tall(); } return y; };
    col.getBoundingClientRect = () => /** @type {any} */ ({ top: 100, bottom: 900, height: 800 });
    for (const el of col.children) el.getBoundingClientRect = () => /** @type {any} */ ({ top: topOf(el), bottom: topOf(el) + rows(el) * tall(), height: rows(el) * tall() });
    Range.prototype.getClientRects = /** @this {Range} */ function () {   // jsdom has none
      const from = Math.floor(this.startOffset / wide()), to = Math.max(from, Math.ceil(this.endOffset / wide()) - 1), top = topOf(/** @type {Element} */ (this.startContainer.parentElement));
      return /** @type {any} */ (Array.from({ length: to - from + 1 }, (_, i) => ({ top: top + (from + i) * tall(), bottom: top + (from + i + 1) * tall(), height: tall() })));
    };
    return {
      col, resize: (/** @type {number} */ s) => { size = s; },
      /** Where the line with this character of a block's text stands, from the column's top. */
      at: (/** @type {number} */ block, /** @type {number} */ ch) => topOf(col.children[block]) + Math.floor(ch / wide()) * tall() - 100,
    };
  }

  describe('the line, not the block', () => {
    afterEach(() => { delete /** @type {any} */ (Range.prototype).getClientRects; });
    const long = 'word '.repeat(400);                 // 50 lines of 40

    it('deep in a long paragraph the first line on screen stays', () => {
      const p = lines([long, long]);
      p.col.scrollTop = 600;                          // line 30 of the first: character 1200
      keepReadersLine(() => p.resize(1.25));
      expect(p.at(0, 1200)).toBeLessThan(25);
      expect(p.at(0, 1200)).toBeGreaterThan(-25);
    });

    it('other words in the same place (another Bible, longer or shorter): the verse stays, by its top', () => {
      for (const [first, second] of [['longer '.repeat(500), long], ['short '.repeat(20), 'short '.repeat(20)]]) {
        const p = lines([long, long]);
        p.col.scrollTop = 1100;                       // five lines into the second
        keepReadersLine(() => { for (const [i, t] of [first, second].entries()) /** @type {Text} */ (p.col.children[i].firstChild).data = t; });
        expect(p.at(1, 0)).toBe(-100);
      }
    });
  });

  describe('keepReadersLine', () => {
    it('the block the reader is in keeps its place on screen after the text grows', () => {
      const { scroller, grow } = page();
      scroller.scrollTop = 450;                       // block b's top is 50 px above the scroller's top
      const before = scroller.querySelector('[data-hl-key="b"]').getBoundingClientRect().top;
      keepReadersLine(() => grow(1.5));
      expect(scroller.querySelector('[data-hl-key="b"]').getBoundingClientRect().top).toBe(before);
    });

    it('on the strip it is the page being read that keeps its line, not the one before it', () => {
      const { scroller, grow } = page();
      scroller.insertAdjacentHTML('beforebegin', '<div class="screen-scroll"><p data-hl-key="z"></p></div>');
      const g = /** @type {any} */ (globalThis);
      g.__scrollEl = scroller;
      try {
        scroller.scrollTop = 450;
        keepReadersLine(() => grow(1.5));
        expect(scroller.querySelector('[data-hl-key="b"]').getBoundingClientRect().top).toBe(50);
      } finally { delete g.__scrollEl; }
    });
  });
});

describe('the line on a turned page', () => {
  afterEach(() => { delete /** @type {any} */ (Range.prototype).getClientRects; document.body.innerHTML = ''; });

  /** One paragraph of 60 lines (20 characters, 20 px each at size 1) in three pieces of text, a footnote number among them. */
  function letter() {
    document.body.innerHTML = '<div id="col"><p data-hl-key="k">' + 'a'.repeat(300) + '<sup>' + '1'.repeat(20) + '</sup>' + 'b'.repeat(880) + '</p><button>Mark as read</button></div>';
    const col = /** @type {HTMLElement} */ (document.getElementById('col')), p = /** @type {HTMLElement} */ (col.firstElementChild), end = /** @type {HTMLElement} */ (col.lastElementChild);
    const texts = [p.childNodes[0], /** @type {Element} */ (p.childNodes[1]).firstChild, p.childNodes[2]];
    let size = 1;
    const wide = () => Math.floor(20 / size), tall = () => 20 * size, rows = () => Math.ceil(1200 / wide());
    const box = (/** @type {number} */ top, /** @type {number} */ height) => /** @type {any} */ ({ top, bottom: top + height, height, width: 200 });
    const row = (/** @type {number} */ ch) => Math.floor(ch / wide());
    col.getBoundingClientRect = () => box(100, 800);
    p.getBoundingClientRect = () => box(100 - col.scrollTop, rows() * tall());
    /** @type {HTMLElement} */ (p.childNodes[1]).getBoundingClientRect = () => box(100 - col.scrollTop + row(300) * tall(), (row(319) - row(300) + 1) * tall());
    end.getBoundingClientRect = () => box(100 - col.scrollTop + rows() * tall(), 40);
    Object.defineProperty(col, 'scrollHeight', { get: () => rows() * tall() + 900 });
    Object.defineProperty(col, 'clientHeight', { value: 800 });
    Range.prototype.getClientRects = /** @this {Range} */ function () {   // jsdom has none
      const i = texts.indexOf(/** @type {any} */ (this.startContainer));
      if (i < 0) return /** @type {any} */ ([end.getBoundingClientRect()]);
      const before = [0, 300, 320][i], from = row(before + this.startOffset), to = row(before + this.endOffset - 1);
      return /** @type {any} */ (Array.from({ length: to - from + 1 }, (_, n) => box(100 - col.scrollTop + (from + n) * tall(), tall())));
    };
    return { col, p, resize: (/** @type {number} */ s) => { size = s; } };
  }

  describe('a saved place at another text size', () => {
    it('puts the same line where it was', () => {
      const { col, p, resize } = letter();
      col.scrollTop = 800;                                  // line 40: character 800
      const saved = { y: 800, anchorKey: 'k', anchorOff: 800, anchorH: 1200, line: lineToKeep(col, 100) };
      resize(1.25);                                         // 16 characters a line, 25 px each: 75 lines
      col.scrollTop = 0;
      expect(placeTarget(col, saved)).toEqual({ y: 50 * 25, anchored: true });
      col.scrollTop = 50 * 25;
      expect(lineNow(p, 800).top).toBe(100);
    });

    it('a paragraph that has fewer characters by now goes by its share', () => {
      const { col, resize } = letter();
      resize(2);                                            // 10 a line, 40 px each: 4800 px
      expect(placeTarget(col, { y: 600, anchorKey: 'k', anchorOff: 600, anchorH: 1200, line: ['k', 5000, 0] })).toEqual({ y: 2400, anchored: true });
    });
  });
});

describe('the top of a page', () => {
  const vv0 = window.visualViewport;
  const at = (y, vv = {}) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    Object.defineProperty(window, 'visualViewport', { value: { scale: 1, offsetTop: 0, ...vv }, configurable: true });
  };
  /** @type {any} */ let to;
  beforeEach(() => { to = vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); });
  afterEach(() => { to.mockRestore(); at(0); Object.defineProperty(window, 'visualViewport', { value: vv0, configurable: true }); document.body.innerHTML = ''; document.documentElement.classList.remove('kb-up'); });

  describe('pageToTop', () => {
    it('puts back a document that was scrolled, or a view left pushed up, at once', () => {
      at(120); pageToTop();
      expect(to).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });
      at(0, { offsetTop: 90 }); pageToTop();
      expect(to).toHaveBeenCalledTimes(2);
    });
  });
});
