// @ts-nocheck
/* ListSearch's placeholder (history-headers, 12-01): a one-line field cannot wrap its placeholder, so at 280-300 % on a
   360 px phone Chrome cut "Search history" to "Search hi…". The placeholder shortens to its first word only where the
   whole one does not fit; the field's accessible name keeps every word. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { ListSearch, fittingPlaceholder } from './LibraryList.jsx';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('fittingPlaceholder', () => {
  it('keeps the whole placeholder while it fits', () => {
    expect(fittingPlaceholder('Search history', 120, 254)).toBe('Search history');
    expect(fittingPlaceholder('Search history', 254, 254)).toBe('Search history');
  });
  it('shows the first word where the whole one would be cut', () => {
    expect(fittingPlaceholder('Search history', 297, 254)).toBe('Search');
    expect(fittingPlaceholder('Search this notebook', 400, 254)).toBe('Search');
    expect(fittingPlaceholder('Song, letter or songwriter', 400, 254)).toBe('Song');
  });
  it('changes nothing where nothing is laid out or measured', () => {
    expect(fittingPlaceholder('Search history', 0, 0)).toBe('Search history');
    expect(fittingPlaceholder('Search history', 297, 0)).toBe('Search history');
    expect(fittingPlaceholder('', 10, 5)).toBe('');
  });
});

describe('ListSearch', () => {
  it('an x stands in it while it holds words: one tap empties it and the keyboard stays; Enter puts the keyboard away', () => {
    const typed = [];
    const { container, rerender } = render(<ListSearch placeholder="Search notes" value="" onChange={(v) => typed.push(v)} />);
    const clear = () => container.querySelector('button[aria-label="Clear search"]');
    expect(clear()).toBeNull();
    rerender(<ListSearch placeholder="Search notes" value="still waters" onChange={(v) => typed.push(v)} />);
    const input = container.querySelector('input');
    input.focus();
    expect(fireEvent.mouseDown(clear())).toBe(false);   // the tap does not take the focus from the field
    fireEvent.click(clear());
    expect(typed).toEqual(['']);
    expect(document.activeElement).toBe(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(document.activeElement).not.toBe(input);
  });

  it('in jsdom (no layout) the field shows its whole placeholder and is named by it', () => {
    const { container } = render(<ListSearch placeholder="Search history" value="" onChange={() => {}} />);
    const input = container.querySelector('input');
    expect(input.getAttribute('placeholder')).toBe('Search history');
    expect(input.getAttribute('aria-label')).toBe('Search history');
  });

  it('a field too narrow for its words shows "Search", keeps its whole name, and gets the words back when it widens', async () => {
    let width = 254;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ font: '', measureText: (t) => ({ width: t.length * 21.2 }) }));
    const { container } = render(<ListSearch placeholder="Search history" value="" onChange={() => {}} />);
    const input = container.querySelector('input');
    expect(input.getAttribute('placeholder')).toBe('Search');
    expect(input.getAttribute('aria-label')).toBe('Search history');
    // the text size goes back down: the root's style changes and the field measures again
    width = 400;
    await act(async () => { document.documentElement.style.setProperty('--font-scale', '1'); await Promise.resolve(); });
    expect(input.getAttribute('placeholder')).toBe('Search history');
  });
});
