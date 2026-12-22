// @ts-nocheck — votNoteVolLabel is a free-var global (bundle-b)
/* 2026-12-22: a verse whose study note sits at an earlier verse showed "↑ 5:22, 29, 30", which says neither what it is
   nor where it goes; Settings needed a paragraph to explain it. The link says it itself. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { InlineEcho } from './InlineEcho.jsx';

beforeEach(() => { globalThis.votNoteVolLabel = (n) => n.vol || ''; });
afterEach(() => { cleanup(); delete globalThis.votNoteVolLabel; });

describe('InlineEcho', () => {
  it('names the verse the note stands at: the end of its first range, with its volume', () => {
    render(<InlineEcho scriptures={[{ ref: '5:22, 29, 30' }]} votNotes={[{ ref: '5:3-4, 6, 8', vol: 'Volume Three' }]} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['↑Note at verse 22', '↑Note at verse 4 · Volume Three']);
    expect(screen.getByRole('button', { name: 'Note at verse 22' })).toBeTruthy();
  });

  it('goes to that verse on its own page, not a neighbour’s verse of the same number', () => {
    const page = (id) => <div className="screen-scroll" data-page={id}><p id="v-22">x</p><InlineEcho scriptures={[{ ref: '5:22, 29' }]} votNotes={[]} /></div>;
    const { container } = render(<>{page('a')}{page('b')}</>);
    const seen = [];
    container.querySelectorAll('#v-22').forEach((v) => { v.scrollIntoView = vi.fn(() => seen.push(v.parentElement.dataset.page)); });
    fireEvent.click(screen.getAllByRole('button')[1]);
    expect(seen).toEqual(['b']);
  });

  it('draws nothing for a verse with no such note', () => {
    expect(render(<InlineEcho scriptures={[]} votNotes={[]} />).container.innerHTML).toBe('');
  });
});
