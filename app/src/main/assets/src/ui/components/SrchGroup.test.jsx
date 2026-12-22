/* SrchGroup — one collection's results under a header that opens and closes.
   A closed group renders no cards (a long result set opens with every group
   closed, and each card cuts and measures a snippet), and the header says
   whether it is open. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { SrchGroup } from './SrchGroup.jsx';

beforeEach(() => {
  /** @type {any} */ (globalThis).SRCH_GROUP_META = { v7: { label: 'Volume Seven', order: 8 } };
  /** @type {any} */ (globalThis).SrchCard = ({ entry }) => <div className="stub-card">{entry.doc.title}</div>;
});
afterEach(() => { cleanup(); });

const items = [{ doc: { title: 'Vengeance Is Mine' } }, { doc: { title: 'A Day of Slaughter' } }];

describe('SrchGroup', () => {
  it('a closed group renders no cards, and opening it renders them', () => {
    const { container, getByRole } = render(<SrchGroup gkey="v7" items={items} terms={[]} onSelect={() => {}} defaultOpen={false} />);
    const header = getByRole('button');
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelectorAll('.stub-card')).toHaveLength(0);
    fireEvent.click(header);
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect([...container.querySelectorAll('.stub-card')].map((c) => c.textContent)).toEqual(['Vengeance Is Mine', 'A Day of Slaughter']);
  });

  it('the header counts what the group holds: letters, entries, verses; "matches" only for an unknown group', () => {
    const count = (gkey, list) => {
      const { container, unmount } = render(<SrchGroup gkey={gkey} items={list} terms={[]} onSelect={() => {}} defaultOpen={false} />);
      const text = container.querySelector('.srch-group-count-inline').textContent;
      unmount();
      return text;
    };
    expect(count('v7', items)).toBe('2 letters');
    expect(count('v7', items.slice(0, 1))).toBe('1 letter');
    expect(count('wtlb1', items)).toBe('2 entries');
    expect(count('bible', items)).toBe('2 verses');
    expect(count('answers', items)).toBe('2 topics');
    expect(count('bible-studies', items)).toBe('2 chapters');
    expect(count('zz', items)).toBe('2 matches');
  });

  /* search200 B2: a short list's Best Matches come out of their groups; a group that gave some up says the
     rest are "more", so "1 letter" does not read as all its collection holds. */
  it('a group that gave its best to Best Matches counts the rest as "more"', () => {
    const { container } = render(<SrchGroup gkey="v7" items={items.slice(0, 1)} terms={[]} onSelect={() => {}} defaultOpen={false} more={true} />);
    expect(container.querySelector('.srch-group-count-inline').textContent).toBe('1 more letter');
  });

  it('a capped group says "400+" (it may hold more), in grouped thousands', () => {
    const many = Array.from({ length: 400 }, (_, i) => ({ doc: { title: 'v' + i } }));
    const { container } = render(<SrchGroup gkey="bible" items={many} terms={[]} onSelect={() => {}} defaultOpen={false} capped={true} />);
    expect(container.querySelector('.srch-group-count-inline').textContent).toBe('400+ verses');
  });

  /* search200 UX B10 (6): a group no longer dumps 50 verses at once; it shows 10, then 10 at a
     time, and the row says how many are left ("SHOW 10 MORE · 382 LEFT"). */
  it('renders a long group ten at a time, saying how many are left', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ doc: { title: 'L' + i } }));
    const { container } = render(<SrchGroup gkey="answers" items={many} terms={[]} onSelect={() => {}} defaultOpen={true} />);
    expect(container.querySelectorAll('.stub-card')).toHaveLength(10);
    const more = container.querySelector('.srch-group-more');
    expect(more.textContent).toBe('Show 10 more · 15 left');
    fireEvent.click(more);
    expect(container.querySelectorAll('.stub-card')).toHaveLength(20);
    expect(container.querySelector('.srch-group-more').textContent).toBe('Show 5 more');
    fireEvent.click(container.querySelector('.srch-group-more'));
    expect(container.querySelectorAll('.stub-card')).toHaveLength(25);
    expect(container.querySelector('.srch-group-more')).toBeNull();
  });

  it('says what is left in grouped thousands', () => {
    const many = Array.from({ length: 1210 }, (_, i) => ({ doc: { title: 'v' + i } }));
    const { container } = render(<SrchGroup gkey="bible" items={many} terms={[]} onSelect={() => {}} defaultOpen={true} />);
    expect(container.querySelector('.srch-group-more').textContent).toBe('Show 10 more · 1,200 left');
  });

  it('a card keeps its own state when Book order re-sorts the group (keyed by doc, not by index)', () => {
    // A card with state of its own: what it was first given. With index keys, the
    // re-sort handed card 0's state (an opened places list, a centred snippet) to
    // whichever result moved into slot 0.
    function StatefulCard({ entry }) {
      const [first] = React.useState(entry.doc.title);
      return <div className="stub-card">{entry.doc.title + '=' + first}</div>;
    }
    /** @type {any} */ (globalThis).SrchCard = StatefulCard;
    const a = { doc: { kind: 'letter', ref: 'Volume Seven · Letter 55', title: 'Vengeance Is Mine', text: 'x' } };
    const b = { doc: { kind: 'letter', ref: 'Volume Seven · Letter 9', title: 'Recompense', text: 'y' } };
    const { container, rerender } = render(<SrchGroup gkey="v7" items={[a, b]} terms={[]} onSelect={() => {}} defaultOpen={true} />);
    rerender(<SrchGroup gkey="v7" items={[b, a]} terms={[]} onSelect={() => {}} defaultOpen={true} />);
    expect([...container.querySelectorAll('.stub-card')].map((c) => c.textContent))
      .toEqual(['Recompense=Recompense', 'Vengeance Is Mine=Vengeance Is Mine']);
  });

  it('an open group closes again', () => {
    const { container, getByRole } = render(<SrchGroup gkey="v7" items={items} terms={[]} onSelect={() => {}} defaultOpen={true} />);
    expect(container.querySelectorAll('.stub-card')).toHaveLength(2);
    fireEvent.click(getByRole('button'));
    expect(container.querySelectorAll('.stub-card')).toHaveLength(0);
  });
});

/* An open group's heading stays at the top over its cards: the place in the list is kept by a card, or a closed heading. */
it('a heading is a place to come back to only while its group is closed', () => {
  const { container, getByRole } = render(<SrchGroup gkey="v7" items={items} terms={[]} onSelect={() => {}} defaultOpen={false} />);
  const head = /** @type {Element} */ (container.querySelector('.srch-group-h'));
  expect(head.getAttribute('data-place')).toBe('v7');
  fireEvent.click(getByRole('button'));
  expect(head.hasAttribute('data-place')).toBe(false);
});

/* Back from a result re-mounted the screen with every group closed (search audit
   2026-09-27, "flood": Volume Seven opened, a letter read, Back, the group closed). */
describe('SrchGroup remembers, for one search, what the reader opened', () => {
  it('opened and paged, it comes back open for the same search, and closed for another', () => {
    const first = render(<SrchGroup gkey="v7" items={items} terms={[]} onSelect={() => {}} defaultOpen={false} memo="flood" />);
    fireEvent.click(first.getByRole('button'));
    first.unmount();
    const again = render(<SrchGroup gkey="v7" items={items} terms={[]} onSelect={() => {}} defaultOpen={false} memo="flood" />);
    expect(again.container.querySelectorAll('.stub-card')).toHaveLength(2);
    again.unmount();
    const other = render(<SrchGroup gkey="v7" items={items} terms={[]} onSelect={() => {}} defaultOpen={false} memo="rain" />);
    expect(other.container.querySelectorAll('.stub-card')).toHaveLength(0);
  });

  it('paged, it comes back paged as far as the reader took it', () => {
    const many = Array.from({ length: 45 }, (_, i) => ({ doc: { title: 'L' + i } }));
    const first = render(<SrchGroup gkey="bible" items={many} terms={[]} onSelect={() => {}} defaultOpen={true} memo="love" />);
    fireEvent.click(first.container.querySelector('.srch-group-more'));
    fireEvent.click(first.container.querySelector('.srch-group-more'));
    expect(first.container.querySelectorAll('.stub-card')).toHaveLength(30);
    first.unmount();
    const again = render(<SrchGroup gkey="bible" items={many} terms={[]} onSelect={() => {}} defaultOpen={true} memo="love" />);
    expect(again.container.querySelectorAll('.stub-card')).toHaveLength(30);
    expect(again.container.querySelector('.srch-group-more').textContent).toBe('Show 10 more · 15 left');
  });

  /* sr12: Book order opens every group (SearchScreen re-mounts them per order); each order keeps its own memory,
     so a group the reader opened under Relevance is open again after a trip to Book order and back. */
  it('remembers each order on its own: Relevance as the reader left it, Book order open with a short first page', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ doc: { title: 'L' + i } }));
    const rel = render(<SrchGroup gkey="v7" items={many} terms={[]} onSelect={() => {}} defaultOpen={false} memo="lord" />);
    fireEvent.click(rel.getByRole('button'));
    rel.unmount();
    const book = render(<SrchGroup gkey="v7" items={many} terms={[]} onSelect={() => {}} defaultOpen={true} memo="lord" view="book" page={10} />);
    expect(book.container.querySelectorAll('.stub-card')).toHaveLength(10);
    expect(book.container.querySelector('.srch-group-more').textContent).toBe('Show 10 more · 20 left');
    fireEvent.click(book.container.querySelector('.srch-group-header'));   // closed under Book order
    book.unmount();
    const back = render(<SrchGroup gkey="v7" items={many} terms={[]} onSelect={() => {}} defaultOpen={false} memo="lord" />);
    expect(back.container.querySelectorAll('.stub-card'), 'Relevance as the reader left it: open').toHaveLength(10);
    back.unmount();
    const bookAgain = render(<SrchGroup gkey="v7" items={many} terms={[]} onSelect={() => {}} defaultOpen={true} memo="lord" view="book" page={10} />);
    expect(bookAgain.container.querySelectorAll('.stub-card'), 'Book order as the reader left it: closed').toHaveLength(0);
  });
});
