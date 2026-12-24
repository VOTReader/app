// @ts-nocheck
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { Tiles } from './Tiles.jsx';

/* jsdom has no layout: a row is ROOM px wide with 8 px between its tiles, and a letter of a name is `size` px. */
const ROOM = 340;
let size = 7;
const was = { offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'), clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth') };
const lay = () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get() { return size * Math.max(...this.textContent.split(' ').map((w) => w.length)); } });
  Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get() { const per = +this.parentElement.style.getPropertyValue('--per'); return (ROOM - 8 * (per - 1)) / per; } });
};
afterEach(() => { cleanup(); Object.defineProperty(HTMLElement.prototype, 'offsetWidth', was.offsetWidth); Object.defineProperty(Element.prototype, 'clientWidth', was.clientWidth); });

const row = (...names) => <Tiles>{names.map((n) => <button key={n} type="button" className="rd-tile"><i /><span>{n}</span></button>)}</Tiles>;
const per = (r) => r.container.firstChild.style.getPropertyValue('--per');

describe('Tiles: how many to a row, by their names and the room', () => {
  it('all in one row while every name fits; then two to a row; then one', () => {
    lay();
    const four = ['Related verses', '4 letters', 'Compare', 'Hebrew'];
    for (const [px, n] of [[7, '4'], [10, '4'], [11, '2'], [22, '2'], [23, '1']]) {
      size = px;
      const r = render(row(...four));
      expect([px, per(r)]).toEqual([px, n]);
      r.unmount();
    }
  });
  it('five stand three and two before they stand by twos', () => {
    lay();
    size = 11;
    expect(per(render(row('Note', 'Link', 'Copy', 'Share', 'Search')))).toBe('3');
  });
  it('a longer name that comes later is fitted too', () => {
    lay();
    size = 10;
    const r = render(row('Letters', 'Compare'));
    expect(per(r)).toBe('2');
    r.rerender(row('Letters', 'Interlinearly so'));
    expect(per(r)).toBe('2');
    r.rerender(row('Letters', 'Concordance-like'));
    expect(per(r)).toBe('1');
  });
});
