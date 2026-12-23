/* ChapterPicker — a chapter's name opens the way to every other chapter (12-23). */

import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import * as ReactDOM from 'react-dom';
import { render, cleanup, fireEvent, act, screen } from '@testing-library/react';
import { useChapterPicker } from './ChapterPicker.jsx';
import { setReadingHost } from '../../utils/reading-list.js';

const GENRES = {
  ot: [{ id: 'poetry', label: 'Poetry', books: [{ id: 'psalms', title: 'Psalms' }] }, { id: 'minor', label: 'Minor Prophets', books: [{ id: 'joel', title: 'Joel' }, { id: 'obadiah', title: 'Obadiah' }] }],
  nt: [{ id: 'gospels', label: 'Gospels', books: [{ id: 'matthew-plain', title: 'Matthew' }, { id: 'john', title: 'John' }] }],
};
beforeEach(() => { window.SCRIPTURE_GENRES = GENRES; window.ReactDOM = ReactDOM; });
afterEach(() => { cleanup(); setReadingHost(null); delete window.SCRIPTURE_GENRES; });

/** @param {any} props */
function Page(props) {
  const pick = useChapterPicker(props);
  return <><h1>{pick.title}</h1><i data-band={String(!!pick.open)} />{pick.sheet}</>;
}
const tap = (/** @type {string} */ name) => act(() => { fireEvent.click(screen.getByRole('button', { name })); });
const at = (/** @type {any} */ extra = {}) => { const onPick = vi.fn(); render(<Page name="John 3" bookId="john" chapter={3} onPick={onPick} {...extra} />); return onPick; };

describe('ChapterPicker', () => {
  it('opens on the chapters of the book he is in, his own marked; one tap goes there', () => {
    const onPick = at();
    expect(screen.queryByRole('dialog')).toBeNull();
    tap('John 3');
    expect(screen.getByRole('dialog', { name: 'John' })).toBeTruthy();
    expect(document.querySelectorAll('.is-num .book-cell')).toHaveLength(21);
    expect([...document.querySelectorAll('[aria-current]')].map((e) => e.textContent)).toEqual(['3']);
    tap('John 15');
    expect(onPick).toHaveBeenCalledWith('john', 15);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the chapter he is in only closes it', () => {
    const onPick = at();
    tap('John 3');
    act(() => { fireEvent.click(document.querySelector('.is-num [aria-current]')); });
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('another book: its testament, the book, the chapter; a book of one chapter opens at once', () => {
    const onPick = at();
    tap('John 3'); tap('Another book');
    expect([...document.querySelectorAll('.book-cell')].map((e) => e.textContent)).toEqual(['Matthew', 'John']);
    act(() => { fireEvent.click(screen.getByRole('radio', { name: 'Old Testament' })); });
    tap('Psalms');
    expect(screen.getByRole('dialog', { name: 'Psalms' })).toBeTruthy();
    tap('Psalm 119');
    expect(onPick).toHaveBeenLastCalledWith('psalms', 119);
    tap('John 3'); tap('Another book');
    act(() => { fireEvent.click(screen.getByRole('radio', { name: 'Old Testament' })); });
    tap('Obadiah');
    expect(onPick).toHaveBeenLastCalledWith('obadiah', 1);
  });

  it('from a book of one chapter it opens on the books', () => {
    at({ name: 'Obadiah 1', bookId: 'obadiah', chapter: 1 });
    tap('Obadiah 1');
    expect(screen.getByRole('dialog', { name: 'The Bible' })).toBeTruthy();
    expect([...document.querySelectorAll('[aria-current]')].map((e) => e.textContent)).toEqual(['Obadiah']);
  });

  it('the page of the book he is in, with its headings, is one tap away; another book\'s is not offered', () => {
    const onBook = vi.fn();
    const onPick = at({ onBook });
    tap('John 3'); tap('Another book'); tap('Matthew');
    expect(screen.queryByRole('button', { name: 'Chapter headings' })).toBeNull();
    tap('Another book'); tap('John'); tap('Chapter headings');
    expect(onBook).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the Matthew Study Bible stays the study for its own chapters', () => {
    const onPick = at({ name: 'Matthew 3', bookId: 'matthew', chapter: 3 });
    tap('Matthew 3'); tap('Matthew 5');
    expect(onPick).toHaveBeenLastCalledWith('matthew', 5);
  });

  it('in a plan\'s day, or with nowhere to go, the name is only a name', () => {
    at({ onPick: null });
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.querySelector('[data-band]').getAttribute('data-band')).toBe('false');
  });
});
