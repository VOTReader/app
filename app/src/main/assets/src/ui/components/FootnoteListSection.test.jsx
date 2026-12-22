/* FootnoteListSection.test.jsx: the list at a page's end. A row is one paragraph; the card a tap opens has the rest. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { FootnoteListSection } from './FootnoteListSection.jsx';

const NOTES = {
  1: { type: 'scripture', ref: 'John 3:16' },
  2: { type: 'scripture', ref: 'Matthew 19:14 (CJB)' },
  3: { type: 'note', text: 'A word on the word.' },
  4: { type: 'scripture', ref: 'Joel 2:28, Acts 2:17' },
};
const VERSES = {
  'John 3:16': 'For God so loved the world.', 'Matthew 19:14 (CJB)': 'Let the children come.',
  'Joel 2:28, Acts 2:17': 'Joel 2:28 — And it shall come. | Acts 2:17 — In the last days.',
};
const mount = (/** @type {Record<string, any>} */ footnotes = NOTES) => {
  const onOpen = vi.fn();
  const r = render(<FootnoteListSection footnotes={footnotes} lookup={(ref) => VERSES[ref] || null} onOpen={onOpen} />);
  return { ...r, onOpen, rows: [...r.container.querySelectorAll('.footnote-list-item')] };
};
afterEach(() => { cleanup(); document.getSelection().removeAllRanges(); });

describe('FootnoteListSection', () => {
  it('a row is its number, what it is and the words; only an edition that is not the NKJV is named', () => {
    const { rows } = mount();
    expect(rows.map((r) => r.textContent)).toEqual([
      '1John 3:16 For God so loved the world.',
      '2Matthew 19:14 CJB Let the children come.',
      '3A word on the word. ',
      '4Joel 2:28 And it shall come. Acts 2:17 In the last days. ',
    ]);
  });
  it('a tap on the row, or Enter or Space on its number, opens that note', () => {
    const { rows, onOpen, getByRole } = mount();
    fireEvent.click(rows[1]);
    const num = getByRole('button', { name: 'Footnote 3' });
    fireEvent.keyDown(num, { key: 'Enter' });
    fireEvent.keyDown(num, { key: ' ' });
    fireEvent.keyDown(num, { key: 'a' });
    expect(onOpen.mock.calls).toEqual([['2'], ['3'], ['3']]);
  });
  it('a click that ends a selection copies; it opens nothing', () => {
    const { rows, onOpen } = mount();
    document.getSelection().selectAllChildren(rows[0].querySelector('.footnote-list-words'));
    fireEvent.click(rows[0]);
    expect(onOpen).not.toHaveBeenCalled();
  });
  it('the number is the only control in a row (axe nested-interactive), and a copied verse names itself', () => {
    const { rows } = mount();
    rows.forEach((r) => expect(r.querySelectorAll('button, a, [role="button"], [tabindex]')).toHaveLength(1));
    expect(rows[1].querySelector('.footnote-list-words').getAttribute('data-copy-ref')).toContain('Matthew 19:14');
    expect(rows[2].querySelector('.footnote-list-words').hasAttribute('data-copy-ref')).toBe(false);
  });
  it('one note is a "Footnote"; none is nothing at all', () => {
    expect(mount({ 1: NOTES[1] }).getByRole('heading').textContent).toBe('Footnote');
    cleanup();
    expect(mount({}).container.innerHTML).toBe('');
  });
});
