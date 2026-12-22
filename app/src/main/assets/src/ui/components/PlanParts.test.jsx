// @vitest-environment jsdom
// @ts-nocheck
/* PlanParts — the readings of a day, a long one folded round the reading the reader is at. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { DayReadings } from './PlanParts.jsx';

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
