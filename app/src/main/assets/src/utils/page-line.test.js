/* page-line — a line kept by its first character is found again whatever the text's size is by then. */
import { describe, it, expect, afterEach } from 'vitest';
import { lineToKeep, lineNow } from './page-line.js';
import { placeTarget } from './scroll-place.js';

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

describe('lineToKeep', () => {
  it('names the first line on screen by its character in the whole paragraph', () => {
    const { col } = letter();
    col.scrollTop = 410;                                  // line 20 is half gone, 10 px of it left
    expect(lineToKeep(col, 100)).toEqual(['k', 400, -10, 1]);
  });

  /* A poem's empty line has no character: a place left with one at the top was kept without its line. */
  it('an empty line at the top is not the line: the next one is', () => {
    document.body.innerHTML = '<div id="col"><p data-hl-key="k"><span>one<br></span><span><em><br></em></span><span>two</span></p></div>';
    const col = /** @type {HTMLElement} */ (document.getElementById('col')), p = /** @type {HTMLElement} */ (col.firstElementChild);
    const box = (/** @type {number} */ top, /** @type {number} */ height) => /** @type {any} */ ({ top, bottom: top + height, height, width: 200 });
    p.getBoundingClientRect = () => box(75, 90);
    [...p.querySelectorAll('span')].forEach((e, i) => { e.getBoundingClientRect = () => box(75 + 30 * i, 30); });
    [...p.querySelectorAll('br, em')].forEach((e) => { e.getBoundingClientRect = () => box(105, 30); });
    Range.prototype.getClientRects = /** @this {Range} */ function () { return /** @type {any} */ ([box(/** @type {Text} */ (this.startContainer).data === 'one' ? 75 : 135, 30)]); };
    col.getBoundingClientRect = () => box(106, 800);
    expect(lineToKeep(col, 106)).toEqual(['k', 3, 29, 1]);
  });

  it('past the text there is no line to keep', () => {
    const { col } = letter();
    col.scrollTop = 1200;
    expect(lineToKeep(col, 100)).toBeNull();
  });
});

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
