import { describe, it, expect, vi } from 'vitest';
import { landingRange, scrollLandingIntoView, fillsPage } from './landing-mark.js';

const block = (html) => { const el = document.createElement('p'); el.innerHTML = html; return el; };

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

  it('is null for words the block does not hold, or none', () => {
    expect(landingRange(block('Nothing here.'), 'zebra crossing at dawn')).toBeNull();
    expect(landingRange(block('Nothing here.'), '')).toBeNull();
    expect(landingRange(null, 'x')).toBeNull();
  });
});
