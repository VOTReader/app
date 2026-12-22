import { afterEach, describe, expect, it, vi } from 'vitest';
import { showReadersRow } from './reader-row.js';

afterEach(() => { document.body.innerHTML = ''; });

/** a page 856 px tall under a 56 px bar, its last 80 px behind the tab bar; the reader's row from `top`, 64 px tall */
function page(top) {
  document.body.innerHTML = '<div class="screen-scroll" style="padding-bottom:80px"><div id="p"><div class="sty-row" aria-current="true"></div></div></div>';
  const row = document.querySelector('.sty-row');
  document.querySelector('.screen-scroll').getBoundingClientRect = () => new DOMRect(0, 56, 412, 856);
  row.getBoundingClientRect = () => new DOMRect(0, top, 380, 64);
  row.scrollIntoView = vi.fn();
  return { p: document.getElementById('p'), row };
}

describe("a contents list opens on the reader's row", () => {
  it('keeps still when the row already stands on the screen', () => {
    const { p, row } = page(468);
    showReadersRow(p, 'instant');
    expect(row.scrollIntoView).not.toHaveBeenCalled();
  });
  it('brings a row further down to the middle', () => {
    const { p, row } = page(1900);
    showReadersRow(p, 'instant');
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' });
  });
  it('counts a row behind the tab bar, or half under the top bar, as not in sight', () => {
    for (const top of [800, 30]) {
      const { p, row } = page(top);
      showReadersRow(p, 'instant');
      expect(row.scrollIntoView, String(top)).toHaveBeenCalledTimes(1);
    }
  });
  it('does nothing on a list with no reader in it', () => {
    expect(() => showReadersRow(document.body)).not.toThrow();
    expect(() => showReadersRow(null)).not.toThrow();
  });
});
