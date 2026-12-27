// @ts-nocheck
/* What a screen shows is kept with its tab: over a reload, over another tab, and no longer than it is wanted.
   A reader's green highlights came back as all four hundred after an update reloaded the page. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { setReadingHost } from './reading-list.js';
import { _forgetViewsForTests, holdViews, keepView, leadsBackTo, useTabView, viewOf, viewsOver } from './tab-view.js';

let tabs, at;
const host = {
  tab: () => tabs[at],
  patch: (p) => { tabs = tabs.map((t, i) => (i === at ? { ...t, ...(typeof p === 'function' ? p(t) : p) } : t)); },
};
/** The page goes and comes back with what was stored: JSON, and nothing of this module's memory. */
const reload = () => { vi.advanceTimersByTime(400); tabs = JSON.parse(JSON.stringify(tabs)); _forgetViewsForTests(); };

function List({ anew, drawn }) {
  const [view, set] = useTabView('highlights-index', { query: '', color: null }, { anew, drawn });
  return <button onClick={() => { set({ color: 'green' }); set({ query: 'shepherd' }); }}>{JSON.stringify(view)}</button>;
}
const shown = () => JSON.parse(screen.getByRole('button').textContent);

beforeEach(() => { vi.useFakeTimers(); _forgetViewsForTests(); tabs = [{ id: 't1', screen: 'highlights-index' }, { id: 't2', screen: 'highlights-index' }]; at = 0; setReadingHost(host); });
afterEach(() => { cleanup(); setReadingHost(null); vi.useRealTimers(); });

describe('tab-view', () => {
  it('a reload finds the list as it was: its color and its words', () => {
    render(<List />);
    fireEvent.click(screen.getByRole('button'));
    cleanup(); reload();
    render(<List />);
    expect(shown()).toEqual({ query: 'shepherd', color: 'green' });
  });

  it('a tab stored before there were records starts plain, and one with nonsense in it too', () => {
    render(<List />);
    expect(shown()).toEqual({ query: '', color: null });
    cleanup(); _forgetViewsForTests();
    tabs[0].views = 'green';
    render(<List />);
    expect(shown()).toEqual({ query: '', color: null });
    cleanup(); _forgetViewsForTests();
    tabs[0].views = { 'highlights-index': ['green'] };
    render(<List />);
    expect(shown()).toEqual({ query: '', color: null });
  });

  it('the tour gives back the page of Settings and About that was open, and a change it came in the way of is still written', () => {
    keepView('settings', { open: 'data' });
    vi.advanceTimersByTime(400);
    keepView('about', { page: 'features' });
    const back = holdViews();
    keepView('settings', null); keepView('about', null);
    vi.advanceTimersByTime(400);
    back();
    expect([viewOf('settings'), viewOf('about')]).toEqual([{ open: 'data' }, { page: 'features' }]);
    vi.advanceTimersByTime(400);
    expect(tabs[0].views).toEqual({ settings: { open: 'data' }, about: { page: 'features' } });
  });

  it('one tab’s list is not another’s, and the last change of a tab left at once is still written', () => {
    const r = render(<List />);
    fireEvent.click(screen.getByRole('button'));
    at = 1; r.rerender(<List />);
    expect(shown().color).toBe(null);
    vi.advanceTimersByTime(400);
    expect(tabs[1].views).toBeUndefined();
    at = 0; r.rerender(<List />);
    expect(shown().color).toBe('green');
    vi.advanceTimersByTime(400);
    expect(tabs[0].views['highlights-index'].color).toBe('green');
  });

  it('a page drawn for another tab reads that tab’s records and writes none', () => {
    keepView('highlights-index', { query: 'mine', color: null });
    render(<List drawn={{ 'highlights-index': { color: 'pink' } }} />);
    expect(shown()).toEqual({ query: '', color: 'pink' });
    fireEvent.click(screen.getByRole('button'));
    expect(viewOf('highlights-index').query).toBe('mine');
  });

  it('typing writes to the tab once, when it rests', () => {
    const patch = vi.spyOn(host, 'patch');
    for (const q of ['s', 'sh', 'she']) keepView('history', { query: q });
    expect(patch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(patch).toHaveBeenCalledTimes(1);
    expect(tabs[0].views.history).toEqual({ query: 'she' });
    patch.mockRestore();
  });

  it('Settings keeps its page while a way back leads there, and the Bible its testament until he has been Home', () => {
    const views = { settings: { open: ['reading'] }, 'scriptures-home': { half: 'nt' }, history: { query: 'john' } };
    expect(viewsOver({ screen: 'settings', views })).toBe('');
    expect(viewsOver({ screen: 'my-progress', navOrigin: { screen: 'settings' }, views })).toBe('');
    expect(viewsOver({ screen: 'bible-ch', navOrigin: null, views })).toBe('settings');
    expect(viewsOver({ screen: 'home', navOrigin: { screen: 'settings' }, views })).toBe('settings scriptures-home');
    expect(viewsOver({ screen: 'home' })).toBe('');
    // A contents list he opens on another visit opens on the row he is in (utils/reader-row.js).
    expect(viewsOver({ screen: 'search', views: { contents: { list: 'genesis', row: 3 } } })).toBe('');
    for (const screen of ['home', 'scriptures-home', 'scripture-genre', 'volumes-home', 'studies-home']) expect(viewsOver({ screen, views: { contents: { list: 'genesis', row: 3 } } })).toBe('contents');
    expect(leadsBackTo({ screen: 'about', navOrigin: { screen: 'library', returnOrigin: { screen: 'settings' } } }, 'settings')).toBe(true);
  });
});
