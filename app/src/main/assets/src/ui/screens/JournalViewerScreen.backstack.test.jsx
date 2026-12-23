/* An entry opened from a card in another entry goes back to that one: by the arrow, the pill and hardware back, in its
   own tab, and after a reload (12-23). The way back is the app's one tap-through stack (hooks/use-from-letter-stack.js,
   whose tests hold the chain); the viewer only says where the card leads and shows the way back it is given. */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { JournalViewerScreen } from './JournalViewerScreen.jsx';

const A = {
  id: 'eA', title: 'Entry A', created: 1720000000000, updated: 1720000000000, tags: [],
  blocks: [{ id: 'bA1', type: 'journal-card', entryId: 'eB' }],
};
const B = {
  id: 'eB', title: 'Entry B', created: 1720000100000, updated: 1720000100000, tags: [],
  blocks: [{ id: 'bB1', type: 'p', text: 'Second entry.' }],
};

function setupGlobals() {
  window.ScreenLayout = ({ children, utility }) => (
    <div>
      <div className="test-nav">{utility && utility.onBack ? <button type="button" className="test-nav-back" onClick={utility.onBack}>Nav back</button> : null}</div>
      {children}
    </div>
  );
  window.JournalStore = {
    subscribe: () => () => {},
    getVersion: () => 1,
    get: (id) => [A, B].find(e => e.id === id) || null,
    all: () => [A, B],
    associatedDataSummary: () => null,
    collectAllMediaIds: () => [],
  };
  window.JournalHelpers = {
    entryDisplayTitle: (e) => e.title,
    previewText: () => 'a short preview',
    attachmentSummary: () => [],
    shortDate: () => 'Jul 3',
    shortTime: () => '9:00 AM',
    longDate: () => 'July 3, 2024',
  };
}

beforeEach(() => { modalRegistry._reset(); setupGlobals(); });
afterEach(() => {
  cleanup();
  modalRegistry._reset();
  delete window.ScreenLayout;
  delete window.JournalStore;
  delete window.JournalHelpers;
});

describe('JournalViewerScreen — the way back between entries', () => {
  it('a card for another entry opens it as a link from this one', () => {
    const onNavigateToLink = vi.fn();
    const { container } = render(<JournalViewerScreen entryId="eA" onBack={() => {}} onNavigateToLink={onNavigateToLink} />);
    fireEvent.click(container.querySelector('.jrn-embed-journal'));
    expect(onNavigateToLink).toHaveBeenCalledWith({ type: 'journal', entryId: 'eB' }, { sourceLetterTitle: 'Entry A' });
  });

  it('the arrow and the pill go where he came from', () => {
    const onBack = vi.fn(); const back = vi.fn();
    render(<JournalViewerScreen entryId="eB" onBack={onBack} backHint={{ title: 'Entry A', volumeLabel: null }} tapThroughBack={back} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Entry A' }));
    fireEvent.click(screen.getByText('Nav back'));
    expect(back).toHaveBeenCalledTimes(2);
    expect(onBack).not.toHaveBeenCalled();
  });

  it('opened from the Journal, the arrow goes back to it and there is no pill', () => {
    const onBack = vi.fn();
    render(<JournalViewerScreen entryId="eB" onBack={onBack} backHint={null} tapThroughBack={() => {}} />);
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();
    fireEvent.click(screen.getByText('Nav back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
