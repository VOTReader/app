/* useNewTabClick: Ctrl-click and the wheel's button open a place in a new tab, behind this one, on real tab state. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { unlessAside, useNewTabClick } from './use-new-tab-click.js';
import { _resetToasts } from '../utils/toast.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { setPageEngine, turnPage } from '../utils/page-turn.js';
import { setReadingHost } from '../utils/reading-list.js';
import { _resetHistoryEntries, isHistoryPushSuppressed, noteOwnBack } from './use-history-sync.js';

vi.mock('../utils/tabs.js', () => ({ scrollKeyForTab: (/** @type {any} */ t) => t.letterId, tabContentKey: (/** @type {any} */ t) => t.screen + '|' + (t.letterId || '') + (t.plansAt || ''), tabLabel: (/** @type {any} */ t) => ({ title: 'Page ' + (t.letterId || t.screen), subtitle: '' }) }));

/** @type {any} */ let now;
/** @type {string[]} */ let drawn;
const arm = vi.fn(); const cancelDwell = vi.fn();
function App({ on = true, max = 50, start = [{ id: 'a', screen: 'list' }], withLivePlace = (/** @type {any} */ t) => t }) {
  const [tabs, setTabs] = React.useState(/** @type {any[]} */ (start)); const [activeTabIdx, setActiveTabIdx] = React.useState(0);
  useNewTabClick({ tabState: { tabs, activeTabIdx, setTabs, setActiveTabIdx }, switchToTab: setActiveTabIdx, cancelDwell, withLivePlace, max, on });
  const [plays, setPlays] = React.useState(0);
  now = { tabs, activeTabIdx, plays };
  const t = tabs[activeTabIdx]; drawn.push(t.screen + (t.letterId || ''));
  const go = (/** @type {any} */ patch) => setTabs((p) => p.map((x, i) => (i === activeTabIdx ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x)));
  setReadingHost({ tab: () => t, patch: go });
  return <div>
    <button id="letter" onClick={() => { unlessAside(arm)('vol:x'); go({ screen: 'letter' }); go({ letterId: 'x' }); }}><svg><path /></svg></button>
    <button id="verse" onClick={() => { navHandoff.set('pendingScrollHlKey', 'letter:x:3'); go({ screen: 'letter', letterId: 'x' }); }}>A verse</button>
    <button id="home" onClick={() => { navHandoff.set('openAtTop', 'home'); go({ screen: 'home' }); }}>Read</button>
    <button id="change" onClick={() => go({ plansAt: 'change' })}>Change plan</button>
    <button id="play" onClick={() => setPlays((n) => n + 1)}>Play</button>
    <button id="next" onClick={() => go({ letterId: 'y', scrollPositions: { y: 0 } })}>Next</button>
    <button id="turn" onClick={() => turnPage('next')}>Next letter</button>
    <button id="back" onClick={() => { noteOwnBack(); go({ screen: 'list', letterId: null }); }}>Back to the list</button>
    <button id="back-inside" onClick={() => { noteOwnBack(); go({ fromLetterStack: [] }); }}>Back to the line</button>
    <button id="tab" onClick={() => setTabs((p) => [...p, { id: 'new', screen: 'home' }])}>New tab</button>
    <p id="words">Words</p><a id="link" href="#x">Site</a>
    <p><a href="#" onClick={(e) => { e.preventDefault(); go({ screen: 'letter', letterId: 'y' }); }}>From <i id="source">a letter</i></a></p>
  </div>;
}
const mouse = (/** @type {string} */ sel, /** @type {string} */ type, over = {}) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, ...over });
  act(() => { /** @type {Element} */ (document.querySelector(sel)).dispatchEvent(e); });
  act(() => { vi.advanceTimersByTime(20); });
  return e;
};
const notice = () => document.querySelector('.vot-toast.show')?.textContent || '';

beforeEach(() => { vi.useFakeTimers(); drawn = []; arm.mockClear(); cancelDwell.mockClear(); navHandoff._resetForTests(); });
afterEach(() => { _resetToasts(); setPageEngine(null); setReadingHost(null); _resetHistoryEntries(); vi.useRealTimers(); });

describe('a place opened in a new tab', () => {
  it('by Ctrl, by ⌘ and by the wheel\'s button: this tab stays, and the page under the reader is never drawn as another', () => {
    render(<App />);
    mouse('#letter', 'click', { ctrlKey: true });
    mouse('#letter path', 'click', { metaKey: true });
    mouse('#letter', 'auxclick', { button: 1 });
    expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['list', 'letter', 'letter', 'letter']);
    expect(now.tabs[0]).toEqual({ id: 'a', screen: 'list' });
    expect(new Set(now.tabs.map((/** @type {any} */ t) => t.id)).size).toBe(4);
    expect(now.activeTabIdx).toBe(0);
    expect(new Set(drawn)).toEqual(new Set(['list']));
    expect(arm).not.toHaveBeenCalled();   // a page nobody has seen is no resume place
  });
  it('a link in the text that opens a page of the app is no different: the source of an answer, a letter named in a letter', () => {
    render(<App />);
    expect(mouse('#source', 'click', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(mouse('#source', 'auxclick', { button: 1 }).defaultPrevented).toBe(true);
    expect(now.tabs.map((/** @type {any} */ t) => t.screen + (t.letterId || ''))).toEqual(['list', 'lettery', 'lettery']);
    expect(now.activeTabIdx).toBe(0);
  });
  it('the new tab does not take this page\'s remembered name along: its own may not be known yet', () => {
    render(<App start={[{ id: 'a', screen: 'list', title: 'The Wide Path', subtitle: 'Volume Two' }]} />);
    mouse('#letter', 'click', { ctrlKey: true });
    expect(now.tabs[0].title).toBe('The Wide Path');
    expect(now.tabs[1]).toMatchObject({ screen: 'letter', title: null, subtitle: null });
  });
  it('the notice names it and goes there', () => {
    render(<App />);
    mouse('#letter', 'click', { ctrlKey: true });
    expect(notice()).toContain('“Page x” is open in a new tab.');
    mouse('.vot-toast.show .vot-undo-btn', 'click');
    expect(now.activeTabIdx).toBe(1);
  });
  it('a place that opens at a line opens in front: what waits for the next page is that page\'s, not this one\'s', () => {
    render(<App />);
    mouse('#verse', 'click', { ctrlKey: true });
    expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['list', 'letter']);
    expect(now.activeTabIdx).toBe(1);
    expect(new Set(drawn)).toEqual(new Set(['list', 'letterx']));
    expect(cancelDwell).toHaveBeenCalledTimes(1);
    expect(notice()).toBe('');
  });
  it('Home opens behind like Listen and Yours, at its top; with no room it opens here, at its top', () => {
    render(<App start={[{ id: 'a', screen: 'list', scrollPositions: { home: 900, list: 300 } }]} max={2} />);
    mouse('#home', 'click', { ctrlKey: true });
    expect(now.activeTabIdx).toBe(0);
    expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['list', 'home']);
    expect(now.tabs[1].scrollPositions).toEqual({ list: 300 });
    expect(now.tabs[0].scrollPositions).toEqual({ home: 900, list: 300 });
    expect(navHandoff.peek('openAtTop')).toBeNull();   // or this tab's way Back to Home had been to its top
    mouse('#home', 'click', { ctrlKey: true });
    expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['home', 'home']);
    expect(navHandoff.peek('openAtTop')).toBe('home');
  });
  it('Back in it finds this page where it stands: scrolling reaches the tab only when the page is left', () => {
    const start = [{ id: 'a', screen: 'letter', letterId: 'w', scrollPositions: { w: 40 } }];
    render(<App start={start} withLivePlace={(t) => ({ ...t, scrollPositions: { ...t.scrollPositions, w: 2800 } })} />);
    mouse('#verse', 'click', { ctrlKey: true });
    expect(now.tabs[1]).toMatchObject({ letterId: 'x', scrollPositions: { w: 2800 } });
    expect(now.tabs[0]).toBe(start[0]);
  });
  // The slide tells the app of the page two frames later, when the click is long over: the page turned here, in this tab.
  it('the card of the next page does not turn this one: that page opens in its tab, at its top', () => {
    const slide = vi.fn(() => true);
    setPageEngine({ turn: slide });
    render(<App start={[{ id: 'a', screen: 'vot-letter', letterId: 'the-wide-path', scrollPositions: { 'the-seventh-day': { y: 900 } } }]} />);
    mouse('#turn', 'click', { ctrlKey: true });
    expect(now.tabs.map((/** @type {any} */ t) => t.letterId)).toEqual(['the-wide-path', 'the-seventh-day']);
    expect(now.tabs[1].scrollPositions['the-seventh-day'].y).toBe(0);
    expect(now.activeTabIdx).toBe(0);
    expect(slide).not.toHaveBeenCalled();
    mouse('#turn', 'click');
    expect(slide).toHaveBeenCalledWith('next');
  });
  it('a page turned that way keeps the place the turn gave it', () => {
    render(<App start={[{ id: 'a', screen: 'letter', letterId: 'x', scrollPositions: { x: 40, y: 700 } }]}
      withLivePlace={(t) => ({ ...t, scrollPositions: { ...t.scrollPositions, x: 2800 } })} />);
    mouse('#next', 'click', { ctrlKey: true });
    expect(now.tabs[1]).toMatchObject({ letterId: 'y', scrollPositions: { y: 0 } });
  });
  // The next page he opened here gave the browser no entry: it stepped back instead, and Back left the app a page early.
  it('the way back opened in a tab of its own is no step back in this one', () => {
    render(<App start={[{ id: 'a', screen: 'letter', letterId: 'x' }]} />);
    mouse('#back', 'auxclick', { button: 1 });
    expect(now.tabs.map((/** @type {any} */ t) => t.screen)).toEqual(['letter', 'list']);
    expect(isHistoryPushSuppressed()).toBe(false);
    mouse('#back-inside', 'auxclick', { button: 1 });   // to another line of the page: no tab for that, a step here
    expect(now.tabs).toHaveLength(2);
    expect(isHistoryPushSuppressed()).toBe(true);
  });
  it('a pin and a name given to this tab stay with it, and so does what its page was called', () => {
    render(<App start={[{ id: 'a', screen: 'list', pinned: true, customTitle: 'Mine', title: 'A list', subtitle: 'Of letters' }]} />);
    mouse('#letter', 'click', { ctrlKey: true });
    expect(now.tabs[0]).toMatchObject({ pinned: true, customTitle: 'Mine', title: 'A list' });
    expect(now.tabs[1]).toMatchObject({ screen: 'letter', pinned: false, customTitle: null, title: null, subtitle: null });
  });
});

describe('what stays as it was', () => {
  it('a click without the key goes there in this tab', () => {
    render(<App />);
    mouse('#letter', 'click');
    expect(now.tabs).toEqual([{ id: 'a', screen: 'letter', letterId: 'x' }]);
    expect(arm).toHaveBeenCalledTimes(1);
    expect(notice()).toBe('');
  });
  it('a button that goes nowhere does its own work, once', () => {
    render(<App />);
    mouse('#play', 'click', { ctrlKey: true });
    expect(now.plays).toBe(1);
    expect(now.tabs).toHaveLength(1);
    mouse('#tab', 'click', { ctrlKey: true });
    expect(now.tabs.map((/** @type {any} */ t) => t.id)).toEqual(['a', 'new']);
    expect(notice()).toBe('');
  });
  it('a page inside Reading plans opens in this tab: which page is up is the screen\'s own, and no second tab holds it', () => {
    render(<App start={[{ id: 'a', screen: 'reading-plans', plansAt: 'plan' }]} />);
    mouse('#change', 'click', { ctrlKey: true });
    expect(now.tabs).toEqual([{ id: 'a', screen: 'reading-plans', plansAt: 'change' }]);
    expect(notice()).toBe('');
  });
  it('a real link, bare words and the right button are the browser\'s', () => {
    render(<App />);
    expect(mouse('#link', 'click', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(mouse('#words', 'mousedown', { button: 1 }).defaultPrevented).toBe(false);
    expect(mouse('#letter', 'mousedown', { button: 1 }).defaultPrevented).toBe(true);
    mouse('#letter', 'auxclick', { button: 2 });
    expect(now.tabs).toEqual([{ id: 'a', screen: 'list' }]);
  });
  it('with no room for a tab it opens here; with Tabs off in Settings nothing is changed', () => {
    const full = render(<App max={1} />);
    mouse('#letter', 'click', { ctrlKey: true });
    expect(now.tabs).toEqual([{ id: 'a', screen: 'letter', letterId: 'x' }]);
    full.unmount();
    render(<App on={false} />);
    mouse('#letter', 'click', { ctrlKey: true });
    expect(now.tabs).toEqual([{ id: 'a', screen: 'letter', letterId: 'x' }]);
  });
});
