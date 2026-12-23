// The day's readings by name under the plan's bar (Corbin 12-23: "you can't really tell which one you're on").
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { DayStrip, stripOf, NEAR } from './DayStrip.jsx';

const r = (/** @type {string} */ k, /** @type {string} */ name, done = false) => /** @type {any} */ ({ k, name, from: '', minutes: 3, done, own: '' });
const DAY = [r('exodus:37', 'Exodus 37', true), r('exodus:38', 'Exodus 38', true), r('exodus:39', 'Exodus 39'), r('exodus:40', 'Exodus 40'), r('one:the-potter', 'The Potter and the Clay'), r('one:obey-god', 'Obey God')];
const labels = (/** @type {string} */ here, list = DAY) => stripOf(list, here).map((x) => x.label);

afterEach(cleanup);

describe('stripOf', () => {
  it('calls a chapter after another of its book by its number, and the one on the page by its whole name', () => {
    expect(labels('exodus:39')).toEqual(['Exodus 37', '38', 'Exodus 39', '40', 'The Potter and the Clay', 'Obey God']);
    expect(labels('exodus:38')).toEqual(['Exodus 37', 'Exodus 38', '39', '40', 'The Potter and the Clay', 'Obey God']);
    expect(labels('one:obey-god')).toEqual(['Exodus 37', '38', '39', '40', 'The Potter and the Clay', 'Obey God']);
  });
  it('names the book again where another one begins', () => {
    expect(labels('', [r('genesis:50', 'Genesis 50'), r('exodus:1', 'Exodus 1'), r('exodus:2', 'Exodus 2'), r('1-john:1', '1 John 1')])).toEqual(['Genesis 50', 'Exodus 1', '2', '1 John 1']);
  });
  it('holds the readings near the one on the page, not a whole Bible', () => {
    const long = Array.from({ length: 400 }, (_, i) => r('psalms:' + (i + 1), 'Psalms ' + (i + 1)));
    const got = stripOf(long, 'psalms:200');
    expect(got).toHaveLength(NEAR * 2 + 1);
    expect(got[0].label).toBe('Psalms 188');           // the first one shown says which book
    expect(got[NEAR]).toMatchObject({ here: true, label: 'Psalms 200' });
    expect(stripOf(long, 'psalms:1')[0]).toMatchObject({ here: true });
    expect(stripOf(long, '').pop()?.r.k).toBe('psalms:400');   // the day's own page comes after the last
  });
});

describe('DayStrip', () => {
  it('marks the one on the page whether it is read or not, and says which are read', () => {
    const { container, getByRole, rerender } = render(<DayStrip readings={DAY} here="exodus:39" day="Day 28" onOpen={() => {}} />);
    const lit = () => [...container.querySelectorAll('[aria-current="page"]')].map((b) => b.textContent);
    expect(lit()).toEqual(['Exodus 39']);
    rerender(<DayStrip readings={DAY} here="exodus:38" day="Day 28" onOpen={() => {}} />);   // back to one already read
    expect(lit()).toEqual(['Exodus 38']);
    expect(getByRole('button', { name: 'Exodus 38, read' }).getAttribute('data-state')).toBe('done');
    expect(getByRole('button', { name: 'Exodus 40' }).querySelector('svg')).toBeNull();
    rerender(<DayStrip readings={DAY} here="" day="Day 28" onOpen={() => {}} />);   // the day's own page
    expect(lit()).toEqual([]);
  });
  it('opens the one tapped', () => {
    const onOpen = vi.fn();
    const { getByRole } = render(<DayStrip readings={DAY} here="exodus:39" day="Day 28" onOpen={onOpen} />);
    fireEvent.click(getByRole('button', { name: 'Obey God' }));
    expect(onOpen).toHaveBeenCalledWith(DAY[5]);
  });
  it('brings the one on the page to the middle: at once when it opens, sliding as the pages turn', () => {
    const to = vi.fn(); const was = Element.prototype.scrollTo; Element.prototype.scrollTo = to;
    try {
      const { rerender } = render(<DayStrip readings={DAY} here="exodus:37" day="Day 28" onOpen={() => {}} />);
      expect(to).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'auto' }));
      rerender(<DayStrip readings={DAY} here="exodus:38" day="Day 28" onOpen={() => {}} />);
      expect(to).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }));
      rerender(<DayStrip readings={DAY} here="exodus:37" day="Day 29" onOpen={() => {}} />);   // another day is another strip
      expect(to).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'auto' }));
    } finally { Element.prototype.scrollTo = was; }
  });
});
