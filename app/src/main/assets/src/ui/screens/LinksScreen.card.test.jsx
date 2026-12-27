// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* intuit-fix #26: the loudest thing on each link card was a gold "See in My Web", which the card's ⋯ already offers;
   the card is the two ends and their words, with My Web in the menu. intuit-fix #85: the menu opened the two ends
   with two different icons (a note and a book) for the same act. */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import * as ReactDOM from 'react-dom';
import { LinkRow, LinkRowActionSheet } from './LinksScreen.jsx';
import { LinkCard } from '../components/LinkCard.jsx';

const LNK = { id: 'l1', created: 1, source: { label: 'John 3:16', text: 'For God so loved the world' }, target: { label: 'Romans 5:8', text: 'while we were still sinners' } };

beforeEach(() => {
  globalThis.ReactDOM = ReactDOM;
  globalThis.relativeDate = () => 'Today';
});
afterEach(() => { cleanup(); delete globalThis.ReactDOM; delete globalThis.relativeDate; });

describe('LinkRow (intuit-fix #26)', () => {
  it('shows both ends with their words, and no My Web door on the card', () => {
    const { container } = render(<LinkRow lnk={LNK} onNavigateSource={vi.fn()} onNavigateTarget={vi.fn()} onMenu={vi.fn()} />);
    expect([...container.querySelectorAll('.link-half-quote')].map((q) => q.textContent)).toEqual(['For God so loved the world', 'while we were still sinners']);
    expect(container.textContent).not.toMatch(/My Web/);
    expect(container.querySelector('[aria-label^="Link options: "]')).not.toBeNull();
  });

  // The verse stood there in the NKJV beside a page of the KJV: the words kept with the link, whatever Bible is read.
  it('quotes a verse in the reader\u2019s own Bible, as the card in "Links here" does', () => {
    const said = 'to those who love God', own = 'to them that love God', key = 'bible:romans:8:28';
    window.__ALL_BOOKS = { romans: { id: 'romans', chapters: [{ num: 8, sections: [{ verses: [{ n: 28, text: said }] }] }] } };
    window.BIBLE_KJV = { romans: { 8: [{ n: 28, text: own }] } };
    globalThis.StateStore = { get: () => ({ settings: { translation: 'kjv' } }) };
    const lnk = { ...LNK, source: { type: 'letter', key: 'letter:the-wide-path:4', label: 'The Wide Path' }, target: { type: 'bible', key, bookId: 'romans', chapter: 8, verse: 28, label: 'Romans 8:28', preview: said } };
    try {
      expect(render(<LinkRow lnk={lnk} />).container.querySelector('.link-half-quote').textContent).toBe(own);
      expect(render(<LinkCard lnk={lnk} hlKey="letter:the-wide-path:4" />).container.querySelector('.link-card-preview').textContent).toBe(own);
    } finally { delete window.__ALL_BOOKS; delete window.BIBLE_KJV; delete globalThis.StateStore; }
  });

  // The app's own word for the kind of an end stood there, "journal", beside "Journal · A quiet morning".
  it('says where an end is found, and nothing for a journal entry, whose name says it', () => {
    const source = { type: 'journal', key: 'journal:e1:b1', label: 'Journal · A quiet morning' }, target = { type: 'letter', key: 'letter:the-wide-path:4', label: 'The Wide Path', collection: 'Volume Two' };
    const { container } = render(<LinkRow lnk={{ ...LNK, source, target }} />);
    expect([...container.querySelectorAll('.link-half-word')].map((q) => q.textContent)).toEqual(['From', 'ToVolume Two']);
  });
});

it('a space stands where a chosen line ended, on the row as in "Links here"', () => {
  const { container } = render(<LinkRow lnk={{ ...LNK, source: { type: 'letter', label: 'The Wide Path', text: 'have chosen!Repent, and kiss The' } }} />);
  expect(container.querySelector('.link-half-quote').textContent).toBe('have chosen! Repent, and kiss The');
});

describe('LinkRowActionSheet', () => {
  // Both opened My Web in general, among all his threads.
  it('its See in My Web, and My Web on the link\u2019s card, say which link', () => {
    const onMyWeb = vi.fn();
    render(<LinkRowActionSheet lnk={LNK} onClose={vi.fn()} onMyWeb={onMyWeb} />);
    fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent.includes('See in My Web')));
    cleanup();
    fireEvent.click(render(<LinkCard lnk={LNK} hlKey={LNK.source.key} onMyWeb={onMyWeb} />).container.querySelector('.link-card-web'));
    expect(onMyWeb.mock.calls).toEqual([[LNK.id], [LNK.id]]);
  });

  it('keeps See in My Web in the menu (intuit-fix #26), and opens both ends with one icon (intuit-fix #85)', () => {
    render(<LinkRowActionSheet lnk={LNK} onClose={vi.fn()} onNavigateSource={vi.fn()} onNavigateTarget={vi.fn()} onMyWeb={vi.fn()} onDelete={vi.fn()} />);
    expect(document.body.textContent).toContain('See in My Web');
    const icons = ['Open John 3:16', 'Open Romans 5:8'].map((label) => {
      const item = [...document.querySelectorAll('button')].find((b) => b.textContent.includes(label));
      const svg = item && item.querySelector('svg[data-icon]');
      return svg ? svg.getAttribute('data-icon') : null;
    });
    expect(icons[0]).toBeTruthy();
    expect(icons[0]).toBe(icons[1]);
  });

  it('two places in one page are told apart by their words, not by its one name twice', () => {
    const end = (text) => ({ type: 'letter', key: 'letter:the-wide-path:1', label: 'The Wide Path', text });
    const { rerender } = render(<LinkRowActionSheet lnk={{ ...LNK, source: end('why do you corrupt'), target: end('Repent, and kiss The Son, that you may live and not die') }} onClose={vi.fn()} />);
    const rows = () => [...document.querySelectorAll('button')].map((b) => b.textContent).filter((t) => t.startsWith('Open '));
    expect(rows()).toEqual(['Open \u201cwhy do you corrupt\u201d', 'Open \u201cRepent, and kiss The Son, that you may\u2026\u201d']);
    rerender(<LinkRowActionSheet lnk={{ ...LNK, source: { type: 'letter', key: 'letter:the-wide-path', label: 'The Wide Path' }, target: end('kiss The Son') }} onClose={vi.fn()} />);
    expect(rows()).toEqual(['Open The Wide Path', 'Open \u201ckiss The Son\u201d']);
  });
});
