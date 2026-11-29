// @ts-nocheck — BOOKS stubbed per test (bookItemsFor reads the corpus as a free global)
/* ReadProgressItems — Settings > Reading progress, one book drilled down to its items (11-29). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { ReadProgressItems } from './ReadProgressItems.jsx';

afterEach(() => { cleanup(); delete globalThis.BOOKS; });

const DAY = 86400000;
const now = Date.now();
function setup(props = {}) {
  globalThis.BOOKS = { mark: { chapters: [{ num: 1 }, { num: 2 }, { num: 3 }] } };
  const onMark = vi.fn(), onUnmark = vi.fn();
  const utils = render(
    <ReadProgressItems bookId="mark" readItems={{ 'v1:mark:1': 13, 'v1:mark:3': true }}
      progress={{ 'v1:mark:2': { b: 10, c: [0, 1, 2], t: now - DAY, w: 620, tw: 1000 } }}
      history={[
        { type: 'chapter', bookId: 'mark', chapterNum: 1, ts: now - 2 * DAY, visits: 2 },
        { type: 'chapter', bookId: 'mark', chapterNum: 1, ts: now, visits: 1 },
      ]}
      historyOn onMark={onMark} onUnmark={onUnmark} {...props} />,
  );
  return { ...utils, onMark, onUnmark };
}
const heads = () => [...document.querySelectorAll('.ws3-item-head')];

describe('ReadProgressItems', () => {
  it('lists every chapter with its status, and sums the book', () => {
    setup();
    expect(heads().map((h) => h.textContent)).toEqual([
      'Chapter 1Read 13 times', 'Chapter 2' + '62% read', 'Chapter 3Read once',
    ]);
    expect(document.querySelector('.ws3-items-sum').textContent).toContain('2 of 3 read · 14 reads in all · 1 part read');
  });

  it('a chapter opens to its count, its days in History, and Mark not read, which asks first', () => {
    const { onUnmark } = setup();
    fireEvent.click(heads()[0]);
    expect(heads()[0].getAttribute('aria-expanded')).toBe('true');
    const facts = document.querySelector('.ws3-facts').textContent;
    expect(facts).toContain('13 times');
    expect(facts).toContain('3 times, on 2 days');
    expect(facts).toContain('(today)');
    expect(facts).toContain('2 visits');
    fireEvent.click(screen.getByText('Mark not read'));
    expect(screen.getByText('Its count of 13 reads goes back to none.')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Mark not read').find((b) => b.closest('.ui-confirm')));
    expect(onUnmark).toHaveBeenCalledWith('mark', 1);
  });

  it('an unfinished read shows how far, in words, and can be marked read', () => {
    const { onMark } = setup();
    fireEvent.click(heads()[1]);
    expect(document.querySelector('.ws3-facts').textContent).toContain('62% of it (620 of 1,000 words), last');
    fireEvent.click(screen.getByText('Mark read'));
    expect(onMark).toHaveBeenCalledWith('mark', 2);
  });

  it('with History off it says the days are not kept', () => {
    setup({ historyOn: false });
    fireEvent.click(heads()[0]);
    expect(document.querySelector('.ws3-facts').textContent).toContain('Not kept while History is off.');
  });
});
