/* TabSwitcher - cards closed and tapped quicker than the app draws: every close and every tap keeps to its own tab. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { HOLD_MS, TabSwitcher } from './TabSwitcher.jsx';
import { useTabActions } from '../../hooks/use-tab-actions.js';
import { setTabsOpen } from '../../utils/tab-switcher-state.js';
import { keepPicture, pictureOf } from '../../utils/tab-pictures.js';
import { _resetToasts } from '../../utils/toast.js';

// The switcher reads its tabs' names from utils/tabs.js, whose real one needs the app's collections.
vi.mock('../../utils/tabs.js', async (real) => ({ .../** @type {any} */ (await real()), tabContentKey: (/** @type {any} */ t) => t.id, tabLabel: (/** @type {any} */ t) => ({ title: 'Page ' + t.id.toLowerCase(), subtitle: '' }) }));

/** The copy of the page on screen: none, or a test's own. */
const live = vi.hoisted(() => ({ take: /** @type {() => any} */ (() => null) }));
vi.mock('../../utils/page-picture.js', async (real) => ({ .../** @type {any} */ (await real()), takePicture: () => live.take() }));

/** What is moving, ended by hand. @type {Array<{ el: Element, ms: number, end: () => void }>} */
let moving = [];
/** Frames waiting. @type {any[]} */
let frames = [];
/** @type {any} */ let app = null;

function Tabs({ ids = '', list = [...ids].map((id) => ({ id, screen: 'letter', letterId: id })) }) {
  const [tabs, setTabs] = React.useState(/** @type {any[]} */ (list));
  const [activeTabIdx, setActiveTabIdx] = React.useState(0);
  const actions = useTabActions({ tabState: { tabs, activeTabIdx, setTabs, setActiveTabIdx }, cancelDwell: () => {} });
  app = { tabs: tabs.map((t) => t.id).join(''), on: tabs[activeTabIdx].id };
  return <TabSwitcher tabs={tabs} activeTabIdx={activeTabIdx} look="" actions={actions} />;
}
const settled = () => act(async () => { await Promise.resolve(); });
/** One frame of the browser: motions that are over end, then the frame's own work. @param {(m: any) => boolean} [over] */
const frame = (over = () => false) => act(async () => {
  moving.filter(over).forEach((m) => m.end());
  await new Promise((r) => { setTimeout(r, 0); });
  const now = frames; frames = [];
  now.forEach((f) => f(performance.now()));
});
const goes = (/** @type {any} */ m) => m.el.matches('.tab-tile') && !m.over;

beforeEach(() => {
  vi.stubGlobal('ReactDOM', ReactDOM);
  vi.stubGlobal('TabsContext', React.createContext({ enabled: true, count: 3, onOpen: () => {} }));
  vi.stubGlobal('tabLabel', (/** @type {any} */ t) => ({ title: 'Page ' + t.id.toLowerCase(), subtitle: '' }));
  vi.stubGlobal('tabContentKey', (/** @type {any} */ t) => t.id);
  vi.stubGlobal('requestAnimationFrame', (/** @type {any} */ f) => frames.push(f));
  /** @type {any} */ (Element.prototype).animate = function animate() {
    const m = /** @type {any} */ ({ el: this, over: false });
    const finished = new Promise((r) => { m.end = () => { m.over = true; r(m); }; });
    moving.push(m);
    return { finished, ready: Promise.resolve(), cancel() {}, reverse() {} };
  };
});
afterEach(() => {
  act(() => setTabsOpen(false)); cleanup(); _resetToasts();
  delete (/** @type {any} */ (Element.prototype).animate);
  moving = []; frames = []; app = null; live.take = () => null; vi.unstubAllGlobals();
});

it('a card that leaves the screen keeps its picture; past a dozen of them the one drawn first gives it up', async () => {
  const ids = 'abcdefghijklmnop';
  /** @type {any} */ let seen = null;
  vi.stubGlobal('IntersectionObserver', class { constructor(/** @type {any} */ f) { seen = f; } observe() {} disconnect() {} });
  [...ids].forEach((id) => keepPicture({ id, screen: 'letter', letterId: id }, { w: 412, h: 915, html: '' }, ''));
  render(<Tabs ids={ids} />); act(() => setTabsOpen(true)); await settled();
  const cards = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('.tab-tile')]);
  const drawn = () => cards.filter((c) => c.querySelector('.has-picture')).map((c) => c.dataset.tab).join('');
  const on = (/** @type {string} */ now) => act(() => seen(cards.map((target) => ({ target, isIntersecting: now.includes(String(target.dataset.tab)) }))));
  on('abcd'); expect(drawn()).toBe('abcd');
  on('efgh'); expect(drawn()).toBe('abcdefgh');
  on('ijkl'); on('mnop'); expect(drawn()).toBe(ids);
  on('p'); expect(drawn()).toBe('defghijklmnop');
  on('abcd'); expect(drawn()).toBe(ids);
});

it('a closed card that Undo brings back has its picture, and the pictures follow the number of tabs and the width of their cards', async () => {
  ['y', 'z'].forEach((id) => keepPicture({ id, screen: 'letter', letterId: id }, { w: 400, h: 900, html: '<p>words <b class="tabs-nav-btn-count">7</b></p>' }, ''));
  /** @type {any} */ (ShadowRoot.prototype).adoptedStyleSheets = [{}];   // jsdom has none
  const wide = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => (document.querySelector('.tab-grid.is-one') ? 200 : 100));
  const shows = () => [...document.querySelectorAll('.tab-tile')].map((c) => {
    const host = /** @type {HTMLElement} */ (c.querySelector('.page-picture'));
    return [/** @type {HTMLElement} */ (c).dataset.tab, String(host.shadowRoot && host.shadowRoot.querySelector('.tabs-nav-btn-count')?.textContent), host.style.getPropertyValue('--pic-scale')].join(' ');
  });
  try {
    render(<Tabs ids="yz" />); act(() => setTabsOpen(true)); await settled(); await frame(); await frame();
    expect(shows()).toEqual(['y 2 0.25', 'z 2 0.25']);
    fireEvent.click(screen.getByRole('button', { name: 'Close Page z' }));
    await frame(goes); await frame(); await frame();
    expect(shows()).toEqual(['y 1 0.5']);
    fireEvent.click(screen.getByText('Undo')); await frame(); await frame();
    expect(shows()).toEqual(['y 2 0.25', 'z 2 0.25']);
  } finally { wide.mockRestore(); delete (/** @type {any} */ (ShadowRoot.prototype)).adoptedStyleSheets; }
});

it('the phone turned with the tabs open: the page on screen is taken again at its new width, and not for a keyboard', async () => {
  let wide = 390; let taken = 0;
  const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => wide);
  live.take = () => { taken++; return { w: wide, h: 800, html: '' }; };
  const resized = async () => { act(() => { window.dispatchEvent(new Event('resize')); }); await act(async () => { await new Promise((r) => { setTimeout(r, 200); }); }); for (let i = 0; i < 4; i++) await frame(); };
  try {
    render(<Tabs ids="uv" />); act(() => setTabsOpen(true)); await settled();
    const u = { id: 'u', screen: 'letter', letterId: 'u' };
    expect(pictureOf(u).w).toBe(390);
    await resized(); expect(taken).toBe(1);   // the same width: only its height changed
    wide = 844; await resized();
    expect(pictureOf(u).w).toBe(844);
  } finally { width.mockRestore(); }
});

it('turned among many tabs, the overview stands at the same cards, though the list is a third as long; and so turned back', async () => {
  let wide = 390;
  const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => wide);
  const long = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => (wide === 390 ? 4800 : 1500));
  const high = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => (wide === 390 ? 800 : 300));
  try {
    render(<Tabs ids="abcdefghijklmnopqrstuvwx" />); act(() => setTabsOpen(true)); await settled();
    const list = /** @type {HTMLElement} */ (document.querySelector('.tab-switcher-scroll'));
    const turn = (/** @type {number} */ to) => { wide = to; act(() => { window.dispatchEvent(new Event('resize')); }); };
    list.scrollTop = 3000; fireEvent.scroll(list);
    wide = 844; list.scrollTop = 1200; fireEvent.scroll(list);   // the browser's own, before the page knows: the list ends there now
    turn(844); expect(list.scrollTop).toBe(900);
    fireEvent.scroll(list); turn(390); expect(list.scrollTop).toBe(3000);
  } finally { width.mockRestore(); long.mockRestore(); high.mockRestore(); }
});

it('turned back, the other cards have the page at once as it lay before, not one after the other', async () => {
  let wide = 390;
  const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => wide);
  const turn = (/** @type {number} */ to) => { wide = to; act(() => { window.dispatchEvent(new Event('resize')); }); };
  const other = { id: 't', screen: 'letter', letterId: 't' };
  try {
    keepPicture(other, { w: 390, h: 800, html: '<p>upright</p>' }, '');
    render(<Tabs ids="ut" />); act(() => setTabsOpen(true)); await settled();
    turn(844); act(() => keepPicture(other, { w: 844, h: 390, html: '<p>on its side</p>' }, ''));   // drawn anew by TabStage
    turn(600);   // a width it passes on the way
    turn(390); expect(pictureOf(other).html).toBe('<p>upright</p>');
    turn(844); expect(pictureOf(other).html).toBe('<p>on its side</p>');
  } finally { width.mockRestore(); }
});

it('turned back, a page kept in another translation is not given back as this one', async () => {
  let wide = 390;
  const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => wide);
  const turn = (/** @type {number} */ to) => { wide = to; act(() => { window.dispatchEvent(new Event('resize')); }); };
  const other = { id: 't', screen: 'letter', letterId: 't' };
  try {
    keepPicture(other, { w: 390, h: 800, html: '<p>the words before</p>' }, 'another look');
    render(<Tabs ids="ut" />); act(() => setTabsOpen(true)); await settled();
    turn(844); act(() => keepPicture(other, { w: 844, h: 390, html: '<p>the words now</p>' }, ''));
    turn(390); expect(pictureOf(other).html).toBe('<p>the words now</p>');   // on its side still: TabStage draws it anew
  } finally { width.mockRestore(); }
});

it('the page he came from, closed with the phone on its side and brought back upright, is taken anew', async () => {
  let wide = 844;
  const width = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => wide);
  live.take = () => ({ w: wide, h: 1234 - wide, html: '' });
  /** @type {any} */ (ShadowRoot.prototype).adoptedStyleSheets = [{}];   // jsdom has none
  try {
    render(<Tabs ids="xy" />); act(() => setTabsOpen(true)); await settled();
    expect(pictureOf({ id: 'x' }).w).toBe(844);
    fireEvent.click(screen.getByRole('button', { name: 'Close Page x' })); await frame(goes); await settled();
    wide = 390; act(() => { window.dispatchEvent(new Event('resize')); });
    act(() => /** @type {HTMLElement} */ (document.querySelector('#vot-toast-undo.show .vot-undo-btn')).click());
    for (let i = 0; i < 6; i++) await frame(() => true);
    expect([app, pictureOf({ id: 'x' }).w]).toEqual([{ tabs: 'xy', on: 'x' }, 390]);
  } finally { width.mockRestore(); delete (/** @type {any} */ (ShadowRoot.prototype)).adoptedStyleSheets; }
});

it('two tabs on the same page: their buttons say which', async () => {
  render(<Tabs ids="aAb" />); act(() => setTabsOpen(true)); await settled();
  expect(screen.getAllByRole('button', { name: /^Close Page/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Close Page a, tab 1', 'Close Page a, tab 2', 'Close Page b']);
  expect(screen.getByRole('button', { name: 'Move, pin or name Page a, tab 2' })).toBeTruthy();
});

it('naming a tab has its field ready within the tap (an iPhone brings its keyboard up for no later focus)', async () => {
  render(<Tabs ids="ab" />); act(() => setTabsOpen(true)); await settled();
  fireEvent.click(screen.getByRole('button', { name: 'Move, pin or name Page a' }));
  fireEvent.click(screen.getByText('Give it a name'));
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));
});

it('Undo of a closed tab is still there on the page he goes to, and leaves him on it', async () => {
  render(<Tabs ids="abcde" />); act(() => setTabsOpen(true)); await settled();
  fireEvent.click(screen.getByRole('button', { name: 'Close Page b' }));
  await frame(goes); await settled();
  fireEvent.click(screen.getByRole('button', { name: /^Page d/ }));
  for (let i = 0; i < 6; i++) await frame(() => true);
  expect(document.querySelector('.tab-switcher'), 'on the page now').toBeNull();
  expect(app).toEqual({ tabs: 'acde', on: 'd' });
  const undo = /** @type {HTMLElement} */ (document.querySelector('#vot-toast-undo.show .vot-undo-btn'));
  expect(undo.textContent).toBe('Undo');
  act(() => undo.click());
  expect(app).toEqual({ tabs: 'abcde', on: 'd' });
});

it('"Close all tabs" leaves the focus on the card that is left, not on the page behind', async () => {
  render(<><button type="button">The page behind</button><Tabs ids="ab" /></>); act(() => setTabsOpen(true)); await settled();
  const more = screen.getByRole('button', { name: 'Tab options' });
  more.focus(); fireEvent.click(more); await settled();
  fireEvent.click(screen.getByText('Close all tabs')); await settled();
  screen.getByText('The page behind').focus();   // as the Home that comes behind takes it (hooks/use-route-focus.js)
  for (let i = 0; i < 6; i++) await frame(() => true);
  expect(document.querySelectorAll('.tab-switcher .tab-tile').length).toBe(1);
  expect(document.activeElement).toBe(document.querySelector('.tab-switcher .tab-tile-open'));
});

it('a lone Home offers nothing to close; with a name of its own, or beside another tab, it does', async () => {
  const offers = async (/** @type {any[]} */ list) => {
    const { unmount } = render(<Tabs list={list} />); act(() => setTabsOpen(true)); await settled();
    const seen = [screen.queryByRole('button', { name: 'Tab options' }), screen.queryByRole('button', { name: 'Close Page h' })].map(Boolean);
    fireEvent.click(screen.getByRole('button', { name: 'Move, pin or name Page h' }));
    seen.push(!!screen.queryByText('Close this tab')); expect(screen.getByText('Pin')).toBeTruthy();
    act(() => setTabsOpen(false)); unmount();
    return seen;
  };
  expect(await offers([{ id: 'h', screen: 'home' }])).toEqual([false, false, false]);
  render(<Tabs list={/** @type {any[]} */ ([{ id: 'h', screen: 'home' }])} />); act(() => setTabsOpen(true)); await settled();
  fireEvent.keyDown(screen.getByRole('button', { name: /^Page h/ }), { key: 'Delete' });
  await frame(goes); await settled();
  expect([app, document.querySelector('.vot-toast.show')], 'nor by the Delete key').toEqual([{ tabs: 'h', on: 'h' }, null]);
  act(() => setTabsOpen(false)); cleanup();
  expect(await offers([{ id: 'h', screen: 'home', customTitle: 'Mine' }])).toEqual([true, true, true]);
  expect(await offers([{ id: 'h', screen: 'home' }, { id: 'b', screen: 'letter', letterId: 'b' }])).toEqual([true, true, true]);
});

describe('quicker than the app draws', () => {
  it('two cards closed one after the other are both gone, and only they', async () => {
    render(<Tabs ids="abcde" />); act(() => setTabsOpen(true)); await settled();
    fireEvent.click(screen.getByRole('button', { name: 'Close Page b' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close Page c' }));
    await frame(goes);   // a slow phone: both have gone by the next frame it draws
    expect(app.tabs).toBe('ade');
  });
  it('a card tapped while the one before it goes opens its own page', async () => {
    render(<Tabs ids="abcde" />); act(() => setTabsOpen(true)); await settled();
    fireEvent.click(screen.getByRole('button', { name: 'Close Page b' }));
    fireEvent.click(screen.getByRole('button', { name: /^Page c/ }));
    await frame(); await frame(goes); await frame(); await frame();
    expect(app).toEqual({ tabs: 'acde', on: 'c' });
  });
  it('a card held while the one before it goes is the one that lifts', async () => {
    const { container } = render(<Tabs ids="abcde" />); act(() => setTabsOpen(true)); await settled();
    fireEvent.click(screen.getByRole('button', { name: 'Close Page b' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Page c/ }), { pointerId: 1, clientX: 10, clientY: 10, button: 0, isPrimary: true });
    await frame(goes);
    await act(async () => { await new Promise((r) => { setTimeout(r, HOLD_MS + 40); }); });
    expect([...container.querySelectorAll('.is-lifted')].map((c) => c.getAttribute('data-tab'))).toEqual(['c']);
  });
});
