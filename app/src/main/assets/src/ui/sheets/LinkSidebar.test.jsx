/* LinkSidebar — SHEETS-UX 2026-07-12 chrome polish.
   ─────────────────────────────────────────────────────────────────
   Pins: (1) the close button carries an aria-label and sits AFTER the title
   in the DOM (right side, matching every other sheet); (2) the redundant
   "No links" count row is suppressed when the passage has no links (the
   empty body message already says so). Reads bare globals, so we stub. */

import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { LinkSidebar } from './LinkSidebar.jsx';

function stubStore(links) {
  window.LinkStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    getForKey: () => links,
    getForKeyPrefix: () => links,
    getTouching: () => links,
  };
}
afterEach(() => { cleanup(); delete window.LinkStore; });

describe('LinkSidebar chrome', () => {
  it('close button is aria-labelled and comes after the title', () => {
    stubStore([]);
    const { container } = render(<LinkSidebar hlKey="bible:john:3:16" onClose={() => {}} onNavigate={() => {}} />);
    const header = container.querySelector('.link-sidebar-header');
    const kids = Array.from(header.children);
    const titleIdx = kids.findIndex(c => c.classList.contains('link-sidebar-title'));
    const closeIdx = kids.findIndex(c => c.classList.contains('link-sidebar-close'));
    expect(titleIdx).toBeGreaterThanOrEqual(0);
    expect(closeIdx).toBeGreaterThan(titleIdx); // close is on the right
    expect(container.querySelector('.link-sidebar-close').getAttribute('aria-label')).toBe('Close links');
    const dialog = screen.getByRole('dialog', { name: 'Links here' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('empty passage: no redundant count row, just the empty message', () => {
    stubStore([]);
    const { container } = render(<LinkSidebar hlKey="bible:john:3:16" onClose={() => {}} onNavigate={() => {}} />);
    expect(container.querySelector('.link-sidebar-count')).toBeNull();
    expect(container.querySelector('.link-sidebar-empty')).toBeTruthy();
  });
});

describe('LinkSidebar on a Bible verse (mw17 s29.4)', () => {
  it('lists a partial-verse link its verse icon counted, instead of "No links yet"', async () => {
    const { LinkStore } = await import('../../stores/link-store.js');
    localStorage.clear();
    LinkStore._resetForTests({ forceLoaded: true });
    localStorage.setItem('vot-links', JSON.stringify([{
      id: 'p1', created: 1,
      source: { type: 'letter', key: 'letter:wide-path:2', label: 'The Wide Path' },
      target: { type: 'bible', key: 'bible:john:3:16:12-40', label: 'John 3:16', bookId: 'john', chapter: 3, verse: 16, text: 'the world' },
    }]));
    window.LinkStore = LinkStore;
    window.LinkCard = ({ lnk }) => <div className="stub-card">{lnk.id}</div>;
    render(<LinkSidebar hlKey="bible:john:3:16" onClose={() => {}} onNavigate={() => {}} />);
    expect(screen.queryByText('No links yet')).toBeNull();
    expect(document.querySelector('.link-sidebar-count').textContent).toBe('1 link');
    expect(document.querySelector('.stub-card').textContent).toBe('p1');
    delete window.LinkCard;
  });

  // 141 letters of Romans 8:1 end in "but according to..." on a phone, and 150 were asked for before "Show more" stood there.
  it('"Show more" stands under every quote its three lines cut, and under no other', async () => {
    window.LinkCard = (await import('../components/LinkCard.jsx')).LinkCard;
    window.resolveVerseText = () => '';
    const heights = (/** @type {number} */ all) => {
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(66);
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(all);
    };
    const card = (/** @type {string} */ text) => {
      stubStore([{ id: 'r1', created: 1, source: { type: 'letter', key: 'letter:wide-path:2', label: 'The Wide Path', text }, target: { type: 'bible', key: 'bible:john:3:16', label: 'John 3:16' } }]);
      return render(<LinkSidebar hlKey="bible:john:3:16" onClose={() => {}} onNavigate={() => {}} />);
    };
    heights(88);
    const { unmount } = card('w'.repeat(141));
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy();
    unmount();
    heights(66);
    card('w'.repeat(160));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
    vi.restoreAllMocks();
    delete window.LinkCard; delete window.resolveVerseText;
  });

  it('a space stands where a chosen line ended', async () => {
    window.LinkCard = (await import('../components/LinkCard.jsx')).LinkCard;
    window.resolveVerseText = () => '';
    stubStore([{ id: 'r1', created: 1, source: { type: 'letter', key: 'letter:wide-path:2', label: 'The Wide Path', text: 'have chosen!Repent, and kiss The' }, target: { type: 'bible', key: 'bible:john:3:16', label: 'John 3:16' } }]);
    render(<LinkSidebar hlKey="bible:john:3:16" onClose={() => {}} onNavigate={() => {}} />);
    expect(document.querySelector('.link-card-preview').textContent).toBe('have chosen! Repent, and kiss The');
    delete window.LinkCard; delete window.resolveVerseText;
  });

  it('at a later verse of a typed range the card shows the other passage, not the range itself', async () => {
    window.LinkCard = (await import('../components/LinkCard.jsx')).LinkCard;
    window.resolveVerseText = () => '';
    stubStore([{ id: 'r1', created: 1,
      source: { type: 'letter', key: 'letter:wide-path:2', label: 'The Wide Path' },
      target: { type: 'bible', key: 'bible:romans:8:1', label: 'Romans 8:1-4', bookId: 'romans', chapter: 8, verse: 1, verseEnd: 4 },
    }]);
    render(<LinkSidebar hlKey="bible:romans:8:3" onClose={() => {}} onNavigate={() => {}} />);
    expect(document.querySelector('.link-card-ref').textContent).toBe('The Wide Path');
    delete window.LinkCard; delete window.resolveVerseText;
  });
});
