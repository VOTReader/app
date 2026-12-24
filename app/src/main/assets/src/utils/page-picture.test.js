/* takePicture: what is on the glass is copied, and only that. jsdom lays nothing out, so each box is given its place here. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { takePicture } from './page-picture.js';

/** @param {Element} el @param {number} x @param {number} y @param {number} w @param {number} h */
const at = (el, x, y, w, h) => { el.getBoundingClientRect = () => /** @type {any} */ ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y }); };
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

/** A reader whose strip stands `turned` pages to the left, as it does after that many turns. @param {number} turned */
function reader(turned) {
  document.body.innerHTML = '<div id="root"><div class="layout"><div class="view" style="position:relative;overflow:clip"><div class="strip" style="position:absolute">'
    + ['before', 'here', 'after'].map((n) => `<div class="page ${n}" style="position:absolute">${'<p>x</p>'.repeat(50)}${n}</div>`).join('') + '</div></div></div></div>';
  const q = (/** @type {string} */ s) => /** @type {Element} */ (document.querySelector(s));
  for (const s of ['#root', '.layout', '.view']) at(q(s), 0, 0, 400, 800);
  at(q('.strip'), -400 * turned, 0, 400, 800);
  ['before', 'here', 'after'].forEach((n, i) => { at(q('.' + n), (i - 1) * 400, 0, 400, 800); for (const p of q('.' + n).children) at(p, (i - 1) * 400, 0, 400, 10); });
  return { root: q('#root'), box: { x: 0, y: 0, w: 400, h: 800 } };
}

describe('takePicture of the reader', () => {
  it.each([0, 1, 7])('shows the page being read after %i turns, and not the pages beside it', (turned) => {
    const p = takePicture(reader(turned));
    expect(p && p.tree.querySelector('.here')?.textContent).toContain('here');
    expect(p && p.tree.querySelector('.before, .after')).toBeNull();
  });

  it('carries no address that runs something, however it is spelled, and keeps a picture (ebe7b6a21, from tab-snap)', () => {
    const r = reader(1);
    const here = /** @type {Element} */ (document.querySelector('.here'));
    here.insertAdjacentHTML('beforeend', '<div class="x"><a href="java&#x0a;script:alert(1)" onclick="bad()">a</a><a class="ok" href="#v3">b</a><form action="  &#x01;javascript:bad()"><input formaction="data:text/html,1"></form><img src="data:image/png;base64,iVBOR"></div>');
    for (const el of here.querySelectorAll('.x, .x *')) at(el, 0, 10, 100, 10);
    const t = /** @type {Element} */ (takePicture(r)?.tree);
    expect(t.querySelector('.x a').attributes).toHaveLength(0);
    expect(t.querySelector('.x .ok').getAttribute('href')).toBe('#v3');
    expect(t.querySelector('.x form').hasAttribute('action')).toBe(false);
    expect(t.querySelector('.x input').hasAttribute('formaction')).toBe(false);
    expect(t.querySelector('.x img').getAttribute('src')).toBe('data:image/png;base64,iVBOR');
  });

  it('shows the whole page where a verse\u2019s sheet has cut it off beneath itself', () => {
    const r = reader(1), here = /** @type {HTMLElement} */ (document.querySelector('.here'));
    here.style.clipPath = 'inset(0 0 371px 0)';
    const p = /** @type {{ tree: Element }} */ (takePicture(r));
    expect(/** @type {HTMLElement} */ (p.tree.querySelector('.here')).style.clipPath).toBe('');
    expect(here.style.clipPath).not.toBe('');
  });

  it('leaves out a placed box that is off the glass with everything in it', () => {
    const r = reader(1);
    at(/** @type {Element} */ (document.querySelector('.here')), 900, 0, 400, 800);
    expect(takePicture(r)?.tree.querySelector('.strip')).toBeNull();
  });
});

/* Safari writes no WebP: toDataURL('image/webp') hands back a PNG, and one journal photo made a tab's kept picture 634 KB
   where Chrome's is about 20. A drawing with no clear pixel is written as JPEG there; one with a clear pixel stays a PNG. */
describe('a drawing in a kept picture', () => {
  /** @param {string[]} writes the kinds this browser can write @param {number} alpha the one pixel's alpha */
  const browser = (writes, alpha) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation((k) => 'data:' + (writes.includes(String(k)) ? k : 'image/png') + ';base64,AA');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(/** @type {any} */ ({ drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, alpha]) }) }));
  };
  const kept = async () => {
    vi.resetModules();                                    // each browser is asked for the first time
    const m = await import('./page-picture.js');
    const tree = document.createElement('div'); tree.innerHTML = '<canvas width="2" height="1" class="web"></canvas>';
    return /** @type {any} */ (m.pictureRow({ v: 1, tree, page: [], w: 1, h: 1, at: 0 })).html;
  };
  it.each([
    ['Chrome', ['image/webp', 'image/jpeg'], 255, 'image/webp'],
    ['Chrome, see-through', ['image/webp', 'image/jpeg'], 0, 'image/webp'],
    ['Safari', ['image/jpeg'], 255, 'image/jpeg'],
    ['Safari, see-through', ['image/jpeg'], 0, 'image/png'],
  ])('%s', async (_n, writes, alpha, kind) => {
    browser(writes, alpha);
    expect(await kept()).toBe('<div><img class="web" src="data:' + kind + ';base64,AA"></div>');
  });
  it('an empty drawing stays as empty as it was', async () => {
    browser([], 255);
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValue('data:,');
    expect(await kept()).toContain('src="data:,"');
  });
});
