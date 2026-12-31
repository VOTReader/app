// @vitest-environment jsdom
// @ts-nocheck
/* PlanParts — the readings of a day, a long one folded round the reading the reader is at; the finish date typed. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { DayReadings, DateBox, Stepper } from './PlanParts.jsx';

afterEach(cleanup);
const day = (n, done = 0) => Array.from({ length: n }, (_, i) => ({ k: 'wtlb:' + i, name: 'Letter ' + (i + 1), done: i < done, words: 100 }));
const shown = (c) => [...c.querySelectorAll('.pl-reads > li')].map((li) => li.textContent.match(/Letter \d+/)[0].slice(7)).join(' ');
const list = (readings, more = {}) => <DayReadings readings={readings} now={new Date(2026, 11, 22)} onOpen={() => {}} onToggle={() => {}} {...more} />;

describe('DayReadings', () => {
  it('eight readings all stand there', () => {
    const { container } = render(list(day(8, 3)));
    expect(shown(container)).toBe('1 2 3 4 5 6 7 8');
    expect(container.querySelector('.pl-more')).toBe(null);
  });
  it('more than that starts at the next unread one, and opens whole', () => {
    const { container, getByText } = render(list(day(25, 9)));
    expect(shown(container)).toBe('10 11 12 13 14 15');
    fireEvent.click(getByText('All 25 readings'));
    expect(container.querySelectorAll('.pl-reads > li')).toHaveLength(25);
    expect(container.querySelector('.pl-more')).toBe(null);
  });
  it('starts at the reading on screen, and near the end still shows six', () => {
    expect(shown(render(list(day(25), { here: 'wtlb:12' })).container)).toBe('13 14 15 16 17 18');
    cleanup();
    expect(shown(render(list(day(25, 24))).container)).toBe('20 21 22 23 24 25');
  });
  it('checking one off leaves the list where it is', () => {
    const onToggle = vi.fn(), { container, rerender } = render(list(day(25, 2), { onToggle }));
    rerender(list(day(25, 3), { onToggle }));
    expect(shown(container)).toBe('3 4 5 6 7 8');
  });
});

describe('DateBox', () => {
  const box = (value, more = {}) => { const onChange = vi.fn(), { container } = render(<DateBox label="Finish by" value={value} onChange={onChange} {...more} />); return { onChange, field: container.querySelector('input[type="date"]') }; };
  it('a date in the next year can be typed: its year half typed is kept, not put back', () => {
    const { onChange, field } = box('2026-12-09', { min: '2026-11-10' });
    // '' is a field half typed over: Chrome gives none while the month reads "0".
    for (const value of ['', '2026-02-09', '2026-02-15', '0002-02-15', '0202-02-15']) { fireEvent.change(field, { target: { value } }); expect(field.value).toBe(value); }
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '2027-02-15' } });
    expect(onChange.mock.calls).toEqual([['2027-02-15']]);
    fireEvent.change(field, { target: { value: '0002-02-15' } });
    fireEvent.blur(field);
    expect(field.value).toBe('2026-12-09');
  });
  it('a date typed past the last there can be is that one', () => {
    const { onChange, field } = box('2027-01-05', { min: '2026-12-22', max: '2027-01-11' });
    fireEvent.change(field, { target: { value: '2027-03-15' } });
    expect([field.value, onChange.mock.calls]).toEqual(['2027-03-15', [['2027-01-11']]]);   // he may still be typing
    onChange.mockClear(); fireEvent.blur(field);
    expect(onChange).not.toHaveBeenCalled();
  });
  it('a "0" and no more: the browser makes it "01" as the field is left, and the date stays as it is', () => {
    const { onChange, field } = box('2027-05-26'), set = (value) => fireEvent.change(field, { target: { value } });
    const type = (key, value) => { fireEvent.keyDown(field, { key }); set(value); fireEvent.keyUp(field, { key }); };
    type('0', ''); set('2027-01-26'); fireEvent.blur(field);
    type('0', ''); fireEvent.keyDown(field, { key: 'Escape' }); set('2027-01-26'); fireEvent.blur(field);
    type('0', ''); type('ArrowRight', '2027-01-26'); fireEvent.blur(field);   // or as its month is left for the day
    expect([onChange.mock.calls, field.value]).toEqual([[], '2027-05-26']);
    type('0', ''); type('1', '2027-01-26');
    expect(onChange.mock.calls).toEqual([['2027-01-26']]);
    // A phone's picker emptied ("Reset") and set again without a key.
    onChange.mockClear(); set(''); set('2027-02-03');
    expect(onChange.mock.calls).toEqual([['2027-02-03']]);
  });
});

describe('Stepper', () => {
  it('its two buttons are named for what they change, and stop at an end', () => {
    const onMore = vi.fn(), { getByRole } = render(<Stepper what="Sunday" value="Rest" off onLess={null} onMore={onMore} />);
    expect([getByRole('button', { name: 'Less, Sunday' }).disabled, getByRole('group', { name: 'Sunday' }).textContent]).toEqual([true, 'Rest']);
    fireEvent.click(getByRole('button', { name: 'More, Sunday' }));
    expect(onMore).toHaveBeenCalledTimes(1);
  });
});
