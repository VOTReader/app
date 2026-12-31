// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { usePressOutside } from './use-press-outside.js';

afterEach(cleanup);

/** A menu, its button, a way out that is known by a selector, and a page that keeps its presses to itself. */
function Page({ open, onOutside }) {
  const menu = React.useRef(null), button = React.useRef(null);
  usePressOutside(open, [menu, button, '[data-way-out]'], onOutside);
  return (
    <div>
      <button ref={button}>More</button>
      {open ? <div ref={menu}><span>Find</span></div> : null}
      <button data-way-out><i>Back</i></button>
      <p onPointerDown={(e) => e.stopPropagation()}>Words</p>
    </div>
  );
}

describe('usePressOutside', () => {
  it('a press beside the menu is told, even where what lies there keeps it to itself; one in it or its button is not', () => {
    const told = vi.fn();
    const { getByText } = render(<Page open onOutside={told} />);
    ['Find', 'More', 'Back'].forEach((words) => fireEvent.pointerDown(getByText(words)));
    expect(told).not.toHaveBeenCalled();
    fireEvent.pointerDown(getByText('Words'));
    expect(told).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(document);   // the page itself: no element, so no selector to ask it for
    expect(told).toHaveBeenCalledTimes(2);
  });

  it('closed, or gone, it hears nothing; open again, it calls what the last draw gave it', () => {
    const first = vi.fn(), last = vi.fn();
    const { getByText, rerender, unmount } = render(<Page open={false} onOutside={first} />);
    fireEvent.pointerDown(getByText('Words'));
    rerender(<Page open onOutside={first} />);
    rerender(<Page open onOutside={last} />);
    fireEvent.pointerDown(getByText('Words'));
    expect([first.mock.calls.length, last.mock.calls.length]).toEqual([0, 1]);
    unmount();
    fireEvent.pointerDown(document.body);
    expect(last).toHaveBeenCalledTimes(1);
  });
});
