// @ts-nocheck
/* HeroPlace: the line over a reading page's title opens what the page is part of, and is only words in a plan. */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { HeroPlace } from './HeroPlace.jsx';
import { setReadingHost, readingHost, registerReadingList } from '../../utils/reading-list.js';

const prior = readingHost();
afterEach(() => { cleanup(); setReadingHost(prior); });

describe('HeroPlace', () => {
  it('opens the contents, and says so', () => {
    const onOpen = vi.fn();
    render(<HeroPlace onOpen={onOpen} opens="All chapters of John" holds="21 chapters">The Bible</HeroPlace>);
    const line = document.querySelector('button.hero-eyebrow');
    expect(line.textContent).toBe('The Bible · 21 chapters');
    expect(line.title).toBe('All chapters of John');
    fireEvent.click(line);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('is only words where there is nothing to open', () => {
    render(<HeroPlace>Hidden Manna</HeroPlace>);
    expect(document.querySelector('button')).toBe(null);
    expect(document.querySelector('.hero-eyebrow').textContent).toBe('Hidden Manna');
  });

  it('is only words on a page of a plan\u2019s day: the plan\u2019s own bar is the way on', () => {
    registerReadingList('heroplace', (id) => ({ id, next: () => null, prev: () => null, Bar: () => null }));
    setReadingHost({ tab: () => ({ screen: 'bible-ch', bookId: 'john', chapterNum: 3, listId: 'heroplace:1', listAt: 'john:3' }) });
    render(<HeroPlace onOpen={() => {}} holds="21 chapters">The Bible</HeroPlace>);
    expect(document.querySelector('button')).toBe(null);
    expect(document.querySelector('.hero-eyebrow').textContent).toBe('The Bible');
  });
});
