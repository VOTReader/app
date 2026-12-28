// @ts-nocheck — loose fixtures
/* 2026-12-22: a verse whose study note sits at an earlier verse showed "↑ 5:22, 29, 30", which says neither what it is
   nor where it goes; Settings needed a paragraph to explain it. The link says it itself. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { InlineEcho } from './InlineEcho.jsx';

afterEach(cleanup);

describe('InlineEcho', () => {
  it('names the verse the note stands at: the end of its first range', () => {
    render(<InlineEcho scriptures={[{ ref: '5:22, 29, 30' }]} votNotes={[{ ref: '5:3-4, 6, 8', vol: 'Volume Three' }]} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['↑Note at verse 22', '↑Note at verse 4']);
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

  /* Corbin, 2026-12-27, at Matthew 16:12, where four links in a row said "Note at verse 6": "It takes me to the verse but not
     the note?" */
  it('is one link for the notes of one verse, and goes to those notes, not to the verse over them', () => {
    vi.useFakeTimers();
    const refs = ['16:6, 11-12', '16:6', '16:6, 11-12'];
    const { container } = render(<div className="screen-scroll">
      <span id="v-6" className="verse">x</span>
      <div className="inline-notes">{refs.map((r, i) => <div key={i} data-row={i}><span className="inline-vot-ref">{r}</span></div>)}</div>
      <InlineEcho scriptures={[]} votNotes={[{ ref: refs[0], vol: 'Volume Two' }, { ref: refs[2], vol: 'Volume One' }]} />
    </div>);
    const went = [];
    container.querySelectorAll('#v-6, [data-row]').forEach((el) => { el.scrollIntoView = vi.fn(() => went.push(el.dataset.row || el.id)); });
    fireEvent.click(screen.getByRole('button', { name: '2 notes at verse 6' }));
    expect(went).toEqual(['0']);
    vi.runAllTimers();
    vi.useRealTimers();
    expect([...container.querySelectorAll('[data-led-to]')].map((el) => el.dataset.row)).toEqual(['0', '2']);
  });

  it('draws nothing for a verse with no such note', () => {
    expect(render(<InlineEcho scriptures={[]} votNotes={[]} />).container.innerHTML).toBe('');
  });
});
