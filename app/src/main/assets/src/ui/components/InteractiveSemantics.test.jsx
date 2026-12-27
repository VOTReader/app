// @ts-nocheck — test installs the classic-script globals these components read
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Segments } from './Segments.jsx';
import { ProphecyCard } from './ProphecyCard.jsx';
import { LinkCard } from './LinkCard.jsx';
import { ConfirmStrip } from './ConfirmStrip.jsx';

beforeEach(() => {
  globalThis.resolveVerseText = () => '';
  globalThis.bookCategory = () => 'Scripture';
  globalThis.relativeDate = () => 'Today';
  globalThis.LinkStore = { remove: vi.fn() };
  globalThis.ConfirmStrip = ConfirmStrip;
  modalRegistry._reset();
});

afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete globalThis.resolveVerseText;
  delete globalThis.bookCategory;
  delete globalThis.relativeDate;
  delete globalThis.LinkStore;
  delete globalThis.ConfirmStrip;
});

describe('inline reading controls', () => {
  it('activates footnotes and in-app letter links from the keyboard', () => {
    const onFnClick = vi.fn();
    const onInAppLink = vi.fn();
    render(<Segments
      segments={[
        { t: 'fn', v: 3 },
        { t: 'letter-link', label: 'Linked letter', link: { collection: 'v1', letterTitle: 'A Letter' } },
      ]}
      onFnClick={onFnClick}
      onInAppLink={onInAppLink}
    />);

    fireEvent.keyDown(screen.getByRole('button', { name: 'Footnote 3' }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Footnote 3' }), { key: ' ' });
    expect(onFnClick).toHaveBeenCalledTimes(2);       // role=button: Enter AND Space
    expect(onFnClick).toHaveBeenCalledWith(3);
    // role=link matches native anchors: Enter activates, Space does NOT
    // (it must stay free to scroll the page).
    fireEvent.keyDown(screen.getByRole('link', { name: 'Linked letter' }), { key: ' ' });
    expect(onInAppLink).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('link', { name: 'Linked letter' }), { key: 'Enter' });
    expect(onInAppLink).toHaveBeenCalledWith({ collection: 'v1', letterTitle: 'A Letter' });
  });

  it('uses a native disclosure button for prophecy cards', () => {
    render(<ProphecyCard type="warning" tag="Warning" blocks={[]} stateKey="p1" statesRef={{ current: {} }} />);
    const disclosure = screen.getByRole('button', { name: 'Warning' });
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(disclosure);
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('LinkCard controls', () => {
  it('separates keyboard navigation from destructive native buttons', () => {
    const onNavigate = vi.fn();
    const target = { key: 'bible:john:3:16', type: 'bible', bookId: 'john', verse: 16, label: 'John 3:16' };
    render(<LinkCard
      lnk={{ id: 'l1', source: { key: 'letter:one', label: 'Letter One' }, target }}
      hlKey="letter:one"
      onNavigate={onNavigate}
    />);

    const open = screen.getByRole('button', { name: 'Open John 3:16' });
    expect(open.textContent).toBe('Open');   // the place is the card's title: on a phone "Open Psalm 122:1" was cut to "Open Psalm 1…"
    fireEvent.click(open);
    expect(onNavigate).toHaveBeenCalledWith(target);
    fireEvent.click(screen.getByRole('button', { name: 'Delete link' }));
    expect(screen.getByText('Delete this link?')).toBeTruthy();
  });

  it('Greek a link was made from opens its words, as it does on every other card (12-26)', () => {
    const source = { type: 'bible', key: 'bible:john:3:18', bookId: 'john', chapter: 3, verse: 18, label: 'John 3:18', text: 'ὁ πιστεύων' };
    const target = { type: 'letter', key: 'letter:the-wide-path:3', letterId: 'the-wide-path', label: 'The Wide Path' };
    const words = (/** @type {string} */ hlKey) => [...render(<LinkCard lnk={{ id: 'g', source, target }} hlKey={hlKey} onNavigate={() => {}} />)
      .container.querySelectorAll('.link-card-preview [data-ow]')].map((e) => [e.textContent, e.getAttribute('data-ow'), e.getAttribute('role')]);
    expect(words(target.key)).toEqual([['ὁ πιστεύων', 'bible:john:3:18', 'button']]);   // From John 3:18
    expect(words(source.key)).toEqual([['ὁ πιστεύων', 'bible:john:3:18', 'button']]);   // no words at the other end: this one's stand in
  });

  it('...and of several verses it opens them all, however the end keeps them (12-27: the tap closed every sheet and showed nothing)', () => {
    const at = 'bible:john:3:', target = { type: 'bible', key: 'bible:ephesians:6:5', bookId: 'ephesians', chapter: 6, verse: 5, label: 'Ephesians 6:5' };
    const opens = (/** @type {string} */ key, /** @type {any} */ more) => { const lnk = { id: 'g', target, source: { type: 'bible', key, bookId: 'john', chapter: 3, verse: 18, label: 'John 3', text: 'ἡ κρίσις', ...more } };
      return render(<LinkCard lnk={lnk} hlKey={target.key} onNavigate={() => {}} />).container.querySelector('.link-card-preview [lang=el]').getAttribute('data-ow'); };
    expect(opens(at + '18-19')).toBe(at + '18 ' + at + '19');                 // chosen
    expect(opens(at + '18-19:5-90')).toBe(at + '18 ' + at + '19');            // a part of them
    expect(opens(at + '18', { verseEnd: 19 })).toBe(at + '18 ' + at + '19');  // typed
    expect(opens('bible:john:3', { verse: null })).toBe(null);                // a whole chapter: no word to open
  });
});
