// @ts-nocheck — free-var globals stubbed per test (bundle-d screen contract)
/* A list is as the reader left it on the way back from what he opened in it, and plain when opened anew.
   A reader with four hundred highlights looked at his green ones; opening one and coming back showed all four hundred. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { ListSearch, useListView, useOpenList } from './LibraryList.jsx';
import { setReadingHost } from '../../utils/reading-list.js';
import { _forgetViewsForTests } from '../../utils/tab-view.js';
import { BgDrawContext } from './bg-draw.js';

function List() {
  const [view, setView] = useListView('highlights-index', { query: '', color: null, newest: true });
  return (
    <div>
      <ListSearch placeholder="Search highlights" value={view.query} onChange={(q) => setView({ query: q })} />
      <button onClick={() => { setView({ color: 'green' }); setView({ newest: false }); }}>Green</button>
      <output>{JSON.stringify(view)}</output>
    </div>
  );
}
function Door() { const open = useOpenList(); return <button onClick={open('highlights-index', () => {})}>Highlights</button>; }
let tab = 't1';
const host = { tab: () => ({ id: tab }), patch: () => {} };
const inTab = (id, el) => { tab = id; return el; };
const shown = () => JSON.parse(document.querySelector('output').textContent);

beforeEach(() => { _forgetViewsForTests(); setReadingHost(host); });
afterEach(() => { cleanup(); setReadingHost(null); });

describe('useListView', () => {
  it('keeps the words, the filter and the order while the reader is in what he opened', () => {
    const first = render(inTab('t1', <List />));
    fireEvent.change(document.querySelector('input'), { target: { value: 'shepherd' } });
    fireEvent.click(screen.getByText('Green'));
    first.unmount();
    render(inTab('t1', <List />));
    expect(shown()).toEqual({ query: 'shepherd', color: 'green', newest: false });
  });

  it('starts plain when it is opened anew from the Library', () => {
    const first = render(inTab('t1', <List />));
    fireEvent.click(screen.getByText('Green'));
    first.unmount();
    const door = render(inTab('t1', <Door />));
    fireEvent.click(screen.getByText('Highlights'));
    door.unmount();
    render(inTab('t1', <List />));
    expect(shown()).toEqual({ query: '', color: null, newest: true });
  });

  it('one tab’s filter is not another’s, also where the list stays on the page', () => {
    const r = render(inTab('t1', <List />));
    fireEvent.click(screen.getByText('Green'));
    r.rerender(inTab('t2', <List />));
    expect(shown().color).toBe(null);
    r.rerender(inTab('t1', <List />));
    expect(shown().color).toBe('green');
  });

  it('a tab’s picture shows that tab’s list, not the filter of the one on screen', () => {
    const first = render(inTab('t1', <List />));
    fireEvent.click(screen.getByText('Green'));
    first.unmount();
    render(<BgDrawContext.Provider value={{ restore: null, views: { 'highlights-index': { color: 'pink' } } }}><List /></BgDrawContext.Provider>);
    expect(shown()).toEqual({ query: '', color: 'pink', newest: true });
  });
});
