// @ts-nocheck
/* StickyChapterNav — the two arrows say where they go: the page by name and its key to a mouse, plain words to a screen reader. */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { StickyChapterNav } from './StickyChapterNav.jsx';
import { pageArrows } from '../pager/page-ends.js';

afterEach(cleanup);
const end = (title) => ({ label: 'Next', title, place: {}, onClick() {} });

describe('StickyChapterNav', () => {
  it('names the page each way and the key that does the same', () => {
    const { container } = render(<StickyChapterNav arrows={pageArrows({ unit: 'chapter', prev: end('John 2'), next: end('John 4') })} />);
    const [prev, next] = container.querySelectorAll('button');
    expect([prev.title, next.title]).toEqual(['John 2 (←)', 'John 4 (→)']);
    expect([prev.getAttribute('aria-label'), next.getAttribute('aria-label')]).toEqual(['Previous chapter', 'Next chapter']);
  });
  it('is dead where there is no page that way', () => {
    const { container } = render(<StickyChapterNav arrows={pageArrows({ unit: 'letter', prev: null, next: end('B') })} />);
    const [prev, next] = container.querySelectorAll('button');
    expect([prev.disabled, next.disabled]).toEqual([true, false]);
    expect(prev.title).toBe('Previous letter');
  });
});
