/* keep-line (U10.1): a text size change keeps the reader's line on screen. */
import { describe, it, expect, afterEach } from 'vitest';
import { keepReadersLine } from './keep-line.js';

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

  it('past the letter\'s last paragraph too: what stands there stays', () => {
    const p = lines([long, '#Mark as read', '#A footnote']);
    p.col.scrollTop = 1000;                         // the button is the first thing on screen
    keepReadersLine(() => p.resize(1.5));
    expect(p.at(1, 0)).toBe(0);
  });

  it('a step up and a step down end where they began', () => {
    const p = lines([long, long]);
    p.col.scrollTop = 610;
    for (const s of [1.1, 1.2, 1.35, 1.2, 1.1, 1]) keepReadersLine(() => p.resize(s));
    expect(p.col.scrollTop).toBe(610);
  });

  it('with the page before it on the strip, which comes first in the document', () => {
    const p = lines([long, long], '<div class="screen-scroll"><p data-hl-key="z">The page before</p></div>');
    p.col.scrollTop = 1000;                         // the second paragraph's first line
    keepReadersLine(() => p.resize(1.25));
    expect(p.at(1, 0)).toBe(0);
  });

  it('the line under the title band stays, not the one behind it', () => {
    const p = lines([long, long]);
    p.col.insertAdjacentHTML('beforeend', '<div class="mini-title"></div>');
    p.col.lastElementChild.getBoundingClientRect = () => /** @type {any} */ ({ top: 100, bottom: 150, height: 50 });
    p.col.scrollTop = 600;
    keepReadersLine(() => p.resize(1.25));
    expect(p.at(0, 1280)).toBe(40);                 // line 32, the first one clear of the band, was 40 px down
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

  it('at the top of the page it only makes the change', () => {
    const { scroller, grow } = page();
    let ran = false;
    keepReadersLine(() => { ran = true; grow(2); });
    expect(ran).toBe(true);
    expect(scroller.scrollTop).toBe(0);
  });

  /** The verses drawn anew, each with `notes` px of study notes under it. */
  const redraw = (scroller, notes, keys = ['a', 'b', 'c']) => {
    scroller.innerHTML = keys.map((k) => '<p data-hl-key="' + k + '"></p>').join('');
    [...scroller.querySelectorAll('p')].forEach((el, i) => {
      el.getBoundingClientRect = () => { const top = 100 + i * (400 + notes) - scroller.scrollTop; return /** @type {any} */ ({ top, bottom: top + 400, height: 400 }); };
    });
  };

  it('a change that draws the text anew keeps the same verse where it was', () => {
    const { scroller } = page();
    scroller.scrollTop = 450;
    keepReadersLine(() => redraw(scroller, 1000));
    expect(scroller.querySelector('[data-hl-key="b"]').getBoundingClientRect().top).toBe(50);
  });

  it('a note that went with the change gives its place to the text before it', () => {
    const { scroller } = page();
    redraw(scroller, 0, ['a', 'b', 'b-note', 'c']);
    scroller.scrollTop = 900;                       // in b's note
    keepReadersLine(() => redraw(scroller, 0));
    expect(scroller.querySelector('[data-hl-key="b"]').getBoundingClientRect().top).toBe(100);
  });

  /* 12-27: Matthew 16:27's note is seven screens long; switched off deep in it, the page went to the chapter's first verse. */
  it('a note longer than the screen too: the next text, far below, is not what he was at', () => {
    const { scroller } = page();
    const drawnWith = (/** @type {number} */ notes) => {
      redraw(scroller, notes);
      scroller.insertAdjacentHTML('beforeend', '<div class="mini-title"></div>');
      /** @type {Element} */ (scroller.lastElementChild).getBoundingClientRect = () => /** @type {any} */ ({ top: 100, bottom: 150, height: 50 });
    };
    drawnWith(5000);                                // each verse 400 px, its note 5000 px under it
    scroller.scrollTop = 7400;                      // deep in b's note; c begins 3400 px down, below the screen
    keepReadersLine(() => drawnWith(0));
    expect(scroller.querySelector('[data-hl-key="b"]').getBoundingClientRect().top).toBe(150);   // clear of the title band
  });

  it('what stands in a closed section of a topic is no place, though it has a box as if it were open', () => {
    const { scroller } = page();
    redraw(scroller, 0);
    const c = scroller.querySelector('[data-hl-key="c"]');
    c.insertAdjacentHTML('beforebegin', '<div hidden="until-found"><p data-hl-key="shut"></p></div>');
    scroller.querySelector('[data-hl-key="shut"]').getBoundingClientRect = () => c.getBoundingClientRect();   // on top of what comes after it
    scroller.scrollTop = 850;                       // 50 px into c
    keepReadersLine(() => redraw(scroller, 0, ['a', 'b', 'shut', 'c']));   // every section open
    expect(scroller.querySelector('[data-hl-key="c"]').getBoundingClientRect().top).toBe(50);
  });

  it('a section closed over the line leaves him at its own heading, also where no heading has a key', () => {
    const { scroller } = page();
    const at = (/** @type {Element} */ el, /** @type {number} */ y) => { el.getBoundingClientRect = () => /** @type {any} */ ({ top: 100 + y - scroller.scrollTop, bottom: 140 + y - scroller.scrollTop, height: 40 }); };
    scroller.scrollTop = 850;                       // 50 px into c
    keepReadersLine(() => {
      scroller.innerHTML = '<h2>One</h2><button>Show</button><div hidden="until-found"><p data-hl-key="a"></p><p data-hl-key="b"></p></div>'
        + '<h2>Two</h2><button>Show</button><div hidden="until-found"><p data-hl-key="c"></p></div><button>Next topic</button>';
      [...scroller.children].forEach((el, i) => at(el, i * 40));
      for (const p of scroller.querySelectorAll('p')) at(p, 240);
    });
    expect(scroller.querySelectorAll('h2')[1].getBoundingClientRect().top).toBe(100);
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

  it('with no scroller on the page it only makes the change', () => {
    document.body.innerHTML = '';
    let ran = false;
    keepReadersLine(() => { ran = true; });
    expect(ran).toBe(true);
  });
});
