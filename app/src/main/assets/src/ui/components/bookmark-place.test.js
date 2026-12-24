// @ts-nocheck
/* feat-audit 2 (hub ruling 11-28): the top bar's bookmark saves the paragraph in view, under the page's own
   paragraph-depth key, with its opening words; at the top of the page it saves the page as it always did. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { placeInView, openingWords, paragraphOf, pageBlocks } from './bookmark-place.js';

/** A page: a top bar 56 px tall, then blocks with the given tops (px from the window's top). */
function page(pageKey, tops, opts = {}) {
  document.body.innerHTML = '';
  const bar = document.createElement('div'); bar.className = 'top-nav';
  bar.getBoundingClientRect = () => ({ top: 0, bottom: 56, left: 0, right: 412, height: 56, width: 412 });
  document.body.appendChild(bar);
  const main = document.createElement('main'); document.body.appendChild(main);
  tops.forEach((t, i) => {
    const p = document.createElement('div');
    p.setAttribute('data-hl-key', pageKey + ':' + i);
    p.innerHTML = 'Paragraph ' + i + ' opens<sup class="fn-ref">3</sup> with these words and then goes on for a while';
    p.getBoundingClientRect = () => ({ top: t, bottom: t + 200, left: 0, right: 412, height: 200, width: 412 });
    p.getClientRects = () => [{}];
    if (opts.inert === i) p.setAttribute('inert', '');
    main.appendChild(p);
  });
  return main;
}

beforeEach(() => { window.innerHeight = 915; });
afterEach(() => { document.body.innerHTML = ''; });

describe('placeInView: the paragraph in view', () => {
  it('at the top of the page it is the page itself (null), as a top-bar bookmark always was', () => {
    page('letter:x', [80, 300, 520, 740, 960]);
    expect(placeInView('letter:x')).toBeNull();
  });

  it('half-way down it is the first paragraph whose top is below the bar, with its opening words', () => {
    page('letter:x', [-500, -100, 140, 360, 580]);
    expect(placeInView('letter:x')).toEqual({ key: 'letter:x:2', words: 'Paragraph 2 opens with these words and then' });
  });

  it('a paragraph taller than the screen, with no top on it, is the one being read', () => {
    page('letter:x', [-900, -300, 1200]);
    expect(placeInView('letter:x').key).toBe('letter:x:1');
  });

  it('a paragraph hidden under the bar is skipped for the next one below it', () => {
    page('letter:x', [-300, 20, 240]);
    expect(placeInView('letter:x').key).toBe('letter:x:2');
  });

  it('in a plan the day\'s names stand under the bar: a paragraph hidden under them is skipped too', () => {
    const main = page('letter:x', [-300, 70, 290]);
    main.className = 'screen-scroll'; main.getBoundingClientRect = () => ({ top: 97, bottom: 915, left: 6, right: 406, height: 818, width: 400 });
    expect(placeInView('letter:x').key).toBe('letter:x:2');
  });

  it('only this page: another page\'s blocks, ranged keys and inert copies are not candidates', () => {
    const main = page('letter:x', [-500, 140, 360], { inert: 1 });
    const other = document.createElement('div'); other.setAttribute('data-hl-key', 'letter:xy:0');
    other.getBoundingClientRect = () => ({ top: 100 }); other.getClientRects = () => [{}]; main.prepend(other);
    const ranged = document.createElement('span'); ranged.setAttribute('data-hl-key', 'letter:x:1:3-9');
    ranged.getClientRects = () => [{}]; main.appendChild(ranged);
    expect(pageBlocks('letter:x', document).map((e) => e.getAttribute('data-hl-key'))).toEqual(['letter:x:0', 'letter:x:2']);
    expect(placeInView('letter:x').key).toBe('letter:x:2');
  });

  it('a page with no paragraph keys saves the page (null)', () => {
    page('letter:x', []);
    expect(placeInView('letter:x')).toBeNull();
  });
});

describe('openingWords and paragraphOf', () => {
  it('opening words leave the footnote digit out', () => {
    const el = document.createElement('p'); el.innerHTML = 'Thus says<sup class="fn-ref">4</sup>  the Lord to all who hear';
    expect(openingWords(el, 4)).toBe('Thus says the Lord');
  });
  it('lines of a poem, and lines parted by a break, keep a space between them', () => {
    const el = document.createElement('div');
    el.innerHTML = '<div>You have heard it said:</div><div>To be absent<sup class="fn-ref">4</sup><br>from the body</div>';
    expect(openingWords(el)).toBe('You have heard it said: To be absent');
    expect(openingWords(el, 20)).toBe('You have heard it said: To be absent from the body');
  });
  it('a ranged key belongs to its paragraph', () => {
    expect(paragraphOf('letter:x:3:10-40')).toBe('letter:x:3');
    expect(paragraphOf('bible:john:3:16')).toBe('bible:john:3:16');
  });
});
