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

  it('leaves out a placed box that is off the glass with everything in it', () => {
    const r = reader(1);
    at(/** @type {Element} */ (document.querySelector('.here')), 900, 0, 400, 800);
    expect(takePicture(r)?.tree.querySelector('.strip')).toBeNull();
  });
});
