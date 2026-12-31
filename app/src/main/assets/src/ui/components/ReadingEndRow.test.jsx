import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ReadingEndRow } from './ReadingEndRow.jsx';

afterEach(() => { cleanup(); vi.useRealTimers(); });

/** The row as a reading view holds it: read or not is the view's, and the row says it back. */
function Row() {
  const [read, setRead] = React.useState(false);
  return <ReadingEndRow mark={{ read, onMark: () => setRead(true), onUndo: () => setRead(false) }} />;
}

/* "Undo" is drawn where the finger has just pressed "Mark as read": a double tap marked the letter and unmarked it
   again (18 of 18 tries at 120 to 600 ms, both engines, 2026-12-27). */
describe('ReadingEndRow: a double tap on Mark as read', () => {
  it('the second tap, landing on Undo, takes nothing back; a later one does', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const v = render(<Row />);
    fireEvent.click(v.getByRole('button', { name: 'Mark as read' }));
    vi.setSystemTime(Date.now() + 300);
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(v.container.querySelector('.mark-read-done').textContent).toBe('✓ Read');
    vi.setSystemTime(Date.now() + 800);
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(v.getByRole('button', { name: 'Mark as read' })).toBeTruthy();
  });

  it('nor does a double tap on Undo mark it read again: "Mark as read" stands there by then', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const v = render(<Row />);
    fireEvent.click(v.getByRole('button', { name: 'Mark as read' }));
    vi.setSystemTime(Date.now() + 5000);
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    vi.setSystemTime(Date.now() + 300);
    fireEvent.click(v.getByRole('button', { name: 'Mark as read' }));
    expect(v.container.querySelector('.mark-read-done')).toBeNull();
    vi.setSystemTime(Date.now() + 800);
    fireEvent.click(v.getByRole('button', { name: 'Mark as read' }));
    expect(v.container.querySelector('.mark-read-done').textContent).toBe('✓ Read');
  });

  it('a tap on its way to Mark as read when the page marks itself read takes nothing back either', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const onUndo = vi.fn();
    const v = render(<ReadingEndRow mark={{ read: false, onMark: () => {}, onUndo }} />);
    v.rerender(<ReadingEndRow mark={{ read: true, onMark: () => {}, onUndo }} />);
    vi.setSystemTime(Date.now() + 200);
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(onUndo).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 800);
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('Undo on a page that came up already read works at once', () => {
    const onUndo = vi.fn();
    const v = render(<ReadingEndRow mark={{ read: true, onMark: () => {}, onUndo }} />);
    fireEvent.click(v.getByRole('button', { name: 'Undo: mark as not read' }));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
