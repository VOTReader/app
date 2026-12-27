// @ts-nocheck
/* lw-ui-10 (lw-check-12): focus follows the reader from screen to screen, at the route level.
   The harness mounts screens the way app.jsx does (RouteFocusContext.Provider > ErrorBoundary key={screen} >
   RouteSlot) with the real top-bar parts (RootNav's utilityNav / rootNavStart), so a screen change remounts
   the page exactly as in the app. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { useRouteFocus, useRouteSubpage, useRouteReturn, RouteFocusContext, describeOpener, findOpener, routeUnit, openRouteFresh, placeOnGlass } from './use-route-focus.js';
import { announceUpdateIfAny, markUpdateReload } from '../utils/update-toast.js';
import { RouteSlot } from '../components/RouteSlot.jsx';
import { focusHeading, pageHeading } from '../utils/focus-return.js';
import { sharedState } from '../utils/shared-state.js';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { utilityNav, rootNavStart } from '../ui/components/RootNav.jsx';

const here = dirname(fileURLToPath(import.meta.url));
const src = (p) => readFileSync(resolve(here, '..', p), 'utf8');

const frames = (ms = 80) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
/** A keyboard press on a control: the key, focus on it, its click (what Enter on a button does). */
const press = (el) => { fireEvent.keyDown(el, { key: 'Enter' }); el.focus(); fireEvent.click(el); };
const active = () => document.activeElement;
const named = (re) => [...document.querySelectorAll('.screen-layout:not(.tab-bg-draw .screen-layout) button, .screen-layout:not(.tab-bg-draw .screen-layout) a')]
  .filter((b) => re.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
const desc = (el) => (el ? el.tagName + ':' + (el.getAttribute('aria-label') || el.textContent || '').trim() : String(el));

let api;
function Layout({ nav, children }) {
  return (
    <div className="screen-layout">
      <nav className="top-nav">{nav}</nav>
      <main className="screen-scroll">{children}</main>
    </div>
  );
}
function SettingsLike() {
  const [group, setGroup] = React.useState(null);
  useRouteSubpage(group);
  const nav = utilityNav({ title: group ? 'Your data' : 'Settings', onBack: () => (group ? setGroup(null) : api.go('home')) });
  return (
    <Layout nav={nav}>
      {group ? <button type="button">Back up now</button> : (
        <>
          <button type="button" onClick={() => setGroup('appearance')}>Appearance</button>
          <button type="button" onClick={() => setGroup('data')}>Your data</button>
        </>
      )}
    </Layout>
  );
}
/** A list that draws its layout anew after it opens (data arriving), as Volume One's index does. */
function RedrawnList() {
  const [n, setN] = React.useState(0);
  React.useEffect(() => { const id = setTimeout(() => setN(1), 120); return () => clearTimeout(id); }, []);
  return (
    <Layout key={n} nav={utilityNav({ title: 'A volume', onBack: () => api.go('home') })}>
      <button type="button" onClick={() => api.go('letter')}>Row one</button>
      <button type="button" onClick={() => api.go('letter')}>Row two</button>
    </Layout>
  );
}
const ROUTES = {
  list: () => <RedrawnList />,
  home: () => (
    <Layout nav={rootNavStart({ title: 'Home' })}>
      <button type="button" onClick={() => api.go('volumes')}>Volumes</button>
      <button type="button" onClick={() => api.go('settings')}>Settings</button>
      <button type="button" onClick={() => api.go('volumes')}>Volumes</button>
      <button type="button" onClick={() => api.go('search')}>Search</button>
    </Layout>
  ),
  volumes: () => (
    <Layout nav={utilityNav({ title: 'Volumes', onBack: () => api.go('home') })}>
      {['Letter A', 'Letter B', 'Letter C'].map((t) => <button type="button" key={t} onClick={() => api.go('letter')}>{t}</button>)}
    </Layout>
  ),
  letter: () => (
    <Layout nav={utilityNav({ title: 'The Letter', onBack: () => api.go('volumes') })}>
      <p>Words of the letter.</p>
    </Layout>
  ),
  settings: () => <SettingsLike />,
  search: () => (
    <Layout nav={utilityNav({ title: 'Search', onBack: () => api.go('home') })}>
      <input aria-label="Search" autoFocus />
    </Layout>
  ),
  web: () => <div className="sw-root" role="application" aria-label="The Scripture Web" tabIndex={0}><button type="button" onClick={() => api.go('home')}>Back</button><h1>The Scripture Web</h1></div>,
  garden: () => <div className="garden-fullscreen"><button type="button" onClick={() => api.go('home')}>Back</button><h1>A Return to The Garden</h1></div>,
  results: () => <ResultsLike />,
  lists: () => <ListsLike />,
  /* An Answers entry opened at a section (WtlbEntryView's jumpToPara): the page focuses that heading itself. */
  anchored: () => <Anchored />,
  /* A reading screen: every chapter is the same screen id (bible-ch); the chapter is its unit. */
  chapter: () => (
    <Layout nav={<>{utilityNav({ title: 'Chapter ' + curUnit, onBack: () => api.go('results'), backLabel: 'Back to results' })}<button type="button" onClick={() => { openRouteFresh('results'); api.go('results'); }}>Search</button></>}>
      <p>The chapter&apos;s words</p>
      <button type="button" onClick={() => api.go('chapter', curUnit === 'gen:1' ? 'gen:2' : 'gen:1')}>Next chapter</button>
    </Layout>
  ),
  /* The reader's own way (ui/pager): the layout stays, the pages change inside it, and the ones beside are inert. */
  reader: () => <ReaderLike />,
  readerTwo: () => <ReaderLike />,
  hit: () => (
    <Layout nav={utilityNav({ title: 'A hit', onBack: () => api.go('results'), backLabel: 'Back to results' })}>
      <p>The letter the hit opened</p>
    </Layout>
  ),
};

/* Search's way (SearchScreen.jsx): the box takes focus as it mounts, so a key typed right after the tap that opened
   the screen is not lost; but not on a return to the results, where the row the reader opened takes it back. */
function ResultsLike() {
  const returning = useRouteReturn('results');
  const box = React.useRef(null);
  React.useLayoutEffect(() => { if (!returning && box.current) box.current.focus(); }, [returning]);
  return (
    <Layout nav={utilityNav({ title: '', onBack: () => api.go('home') })}>
      <input aria-label="Search" ref={box} defaultValue="living water" />
      <button type="button" onClick={() => api.go('hit')}>Result one</button>
      <button type="button" onClick={() => api.go('hit')}>Result two</button>
      <button type="button" onClick={() => api.go('chapter', 'john:4')}>Result in John</button>
    </Layout>
  );
}

/* A verse's link opens its sheet, the sheet opens the place it leads to and closes in the same moment: the focus trap gives
   the focus back to the icon, which has gone with its page, so to the title that stands there now (focus-return.js). */
function ReaderLike() {
  const [open, setOpen] = React.useState(null);
  const was = React.useRef(open);
  React.useLayoutEffect(() => { if (was.current && !open) focusHeading(pageHeading()); was.current = open; }, [open]);
  const page = (u, live) => (
    <div key={u} className={'pager-page' + (live ? ' is-active' : '')} ref={(el) => { if (el && !live) el.setAttribute('inert', ''); }}>
      {live ? <h1>{'Page ' + u}</h1> : null}
      <p>Words of {u} <span role="button" tabIndex={0} aria-label="Open link" data-of={u + ' 1'} onClick={() => setOpen('next')} /></p>
      <p>More of {u} <span role="button" tabIndex={0} aria-label="Open link" data-of={u + ' 2'} onClick={() => setOpen('next')} /></p>
      <a href="#x" onClick={(e) => { e.preventDefault(); api.go(curScreen, 'psalms:23'); }}>See the psalm</a>
    </div>
  );
  return (
    <div className="screen-layout reader">
      <nav className="top-nav"><button type="button" onClick={() => api.go(curScreen, 'john:15')}>Contents</button></nav>
      {drawnBefore ? page('genesis:1', false) : null}
      {page(curUnit.replace(/~\d$/, ''), true)}
      <button type="button" className="back-hint-pill" key={'pill ' + curUnit} onClick={() => api.go('reader', 'john:15')}>Back to John 15</button>
      {open ? <div role="dialog" aria-modal="true"><button type="button" onClick={() => { setOpen(null); api.go(...goesTo); }}>Open</button></div> : null}
    </div>
  );
}
let goesTo = ['reader', 'psalms:23']; let drawnBefore = false;

/* A list that shows more, a row that goes, a question that closes with its own press. */
function ListsLike() {
  const [all, setAll] = React.useState(false);
  const [rows, setRows] = React.useState(['Row 1', 'Row 2', 'Row 3']);
  const more = ['Row 4', 'Row 5'];
  return (
    <Layout nav={utilityNav({ title: 'A list', onBack: () => api.go('home') })}>
      <div className="ui-group">
        <ul>{[...rows, ...(all ? more : [])].map((r) => <li key={r}><button type="button" onClick={() => setTimeout(() => setRows((was) => was.filter((x) => x !== r)), 100)}>{r}</button></li>)}</ul>
        {all ? null : <button type="button" onClick={() => setAll(true)}>Show all</button>}
      </div>
    </Layout>
  );
}

function Anchored() {
  const h = React.useRef(null);
  React.useEffect(() => { h.current.focus({ preventScroll: true }); }, []);
  return (
    <Layout nav={utilityNav({ title: 'An entry', onBack: () => api.go('home') })}>
      <h2 tabIndex={-1} ref={h}>The section linked to</h2>
    </Layout>
  );
}
let curUnit = null; let curScreen = 'home';
function Harness({ drawn = null }) {
  const [screen, setScreen] = React.useState('home');
  const [unit, setUnit] = React.useState(null);
  curUnit = unit; curScreen = screen;
  const [tab, setTab] = React.useState('0');
  const [overlay, setOverlay] = React.useState(false);
  const [sheet, setSheet] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  api = { go: (s, u) => { setScreen(s); if (u !== undefined) setUnit(u); }, tab: setTab, overlay: setOverlay, sheet: setSheet, menu: setMenu };
  const routeFocus = useRouteFocus({ screen, tab, overlayOpen: overlay, unit: screen === 'chapter' || /^reader/.test(screen) ? unit : null });
  return (
    <>
      {drawn ? <div className="tab-bg-draw" aria-hidden="true" inert=""><RouteSlot route={ROUTES[drawn]} /></div> : null}
      <RouteFocusContext.Provider value={routeFocus}><ErrorBoundary key={/^reader/.test(screen) ? 'reader' : screen}><RouteSlot route={ROUTES[screen] || ROUTES.home} /></ErrorBoundary></RouteFocusContext.Provider>
      <nav className="tab-bar"><button type="button" onClick={() => setScreen('home')}>Read</button></nav>
      {sheet ? <div role="dialog" aria-modal="true"><button type="button">Sheet button</button></div> : null}
      {menu ? <div role="menu" aria-label="Quick settings"><button type="button" role="menuitem">Settings row</button></div> : null}
    </>
  );
}

let focusSpy;
beforeEach(() => { focusSpy = vi.spyOn(HTMLElement.prototype, 'focus'); });
afterEach(() => { cleanup(); focusSpy.mockRestore(); api = null; });

async function boot(props) { const r = render(<Harness {...props} />); await frames(); return r; }

describe('a screen opened by the keyboard gives focus to its heading', () => {
  it('Home > Settings: the Settings heading has focus, by script only (tabindex -1), with no scroll', async () => {
    await boot();
    press(named(/^Settings$/)[0]);
    focusSpy.mockClear(); // press() focused the row plainly, as a key would
    await frames();
    expect(desc(active())).toBe('H1:Settings');
    expect(active().getAttribute('tabindex')).toBe('-1');
    expect(focusSpy).toHaveBeenCalledTimes(1);
    for (const call of focusSpy.mock.calls) expect(call[0]).toEqual({ preventScroll: true });
  });

  it('a heading the page draws a moment later is waited for; the Back button is not taken in its place', async () => {
    const Late = () => {
      const [on, setOn] = React.useState(false);
      React.useEffect(() => { const id = setTimeout(() => setOn(true), 120); return () => clearTimeout(id); }, []);
      return <Layout nav={utilityNav({ title: '', onBack: () => api.go('home') })}>{on ? <h1>The Bible</h1> : null}</Layout>;
    };
    ROUTES.late = () => <Late />;
    await boot();
    press(named(/^Settings$/)[0]);
    await frames();
    act(() => api.go('late'));
    await frames(200);
    await frames(); // act() draws what the timer set once it ends
    expect(desc(active())).toBe('H1:The Bible');
    delete ROUTES.late;
  });

  it('a screen whose bar has no title gives focus to its Back button', async () => {
    ROUTES.untitled = () => <Layout nav={utilityNav({ title: '', onBack: () => api.go('home') })}><p>x</p></Layout>;
    await boot();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => api.go('untitled'));
    await frames(600); // a heading may still be drawn: it is waited for
    expect(desc(active())).toBe('BUTTON:Back');
    delete ROUTES.untitled;
  });
});

describe('Back gives focus to the control that opened the page, by any road', () => {
  it('Volumes > Letter B > the bar\'s Back: Letter B again; the phone\'s Back (a bare screen change) to Home: the second Volumes', async () => {
    await boot();
    press(named(/^Volumes$/)[1]);
    await frames();
    expect(desc(active())).toBe('H1:Volumes');
    press(named(/^Letter B$/)[0]);
    await frames();
    expect(desc(active())).toBe('H1:The Letter');
    press(named(/^Back$/)[0]);
    await frames();
    expect(active()).toBe(named(/^Letter B$/)[0]);
    // the phone's Back / the browser's Back only set the screen (use-android-back, use-history-sync)
    fireEvent.keyDown(document.body, { key: 'Escape' });
    act(() => api.go('home'));
    await frames();
    expect(active()).toBe(named(/^Volumes$/)[1]);
  });

  it('Home > Settings > Your data > Back > Back (lw-check-12\'s walk)', async () => {
    await boot();
    press(named(/^Settings$/)[0]);
    await frames();
    expect(desc(active())).toBe('H1:Settings');
    press(named(/^Your data$/)[0]);
    await frames();
    expect(desc(active())).toBe('H1:Your data');
    press(named(/^Back$/)[0]); // the same bar Back stays mounted: focus still moves to the row
    await frames();
    expect(active()).toBe(named(/^Your data$/)[0]);
    press(named(/^Back$/)[0]);
    await frames();
    expect(active()).toBe(named(/^Settings$/)[0]);
  });

  it('a page that drew its layout anew, then a focus and its click in one frame (a screen reader\'s double tap): Back finds the row', async () => {
    await boot();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => api.go('list'));
    await frames(300); // the list has drawn itself again
    const row = named(/^Row two$/)[0];
    act(() => { row.focus(); fireEvent.click(row); });
    await frames();
    expect(desc(active())).toBe('H1:The Letter');
    act(() => api.go('list')); // the phone's Back
    await frames();
    expect(desc(active())).toBe('BUTTON:Row two');
  });

  it('a screen deeper in the stack opened forward again (the first run\'s letter, then Home > Volumes > a letter) is an open, not a Back', async () => {
    await boot();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => api.go('letter')); // a letter read earlier, left by a road that is not Back
    await frames();
    act(() => api.go('settings'));
    await frames();
    act(() => api.go('volumes'));
    await frames();
    await frames();
    press(named(/^Letter B$/)[0]);
    await frames();
    expect(desc(active()), 'a fresh open: the heading').toBe('H1:The Letter');
    press(named(/^Back$/)[0]);
    await frames();
    expect(active()).toBe(named(/^Letter B$/)[0]);
  });

  it('an opener no longer there: the heading instead', async () => {
    await boot();
    press(named(/^Volumes$/)[0]);
    await frames();
    press(named(/^Letter C$/)[0]);
    await frames();
    const keep = ROUTES.volumes;
    ROUTES.volumes = () => <Layout nav={utilityNav({ title: 'Volumes', onBack: () => api.go('home') })}><button type="button">Letter A</button></Layout>;
    press(named(/^Back$/)[0]);
    await frames(1100);
    expect(desc(active())).toBe('H1:Volumes');
    ROUTES.volumes = keep;
  });

  it('a control described in one page is found again by its name and place among its namesakes', () => {
    const root = document.createElement('div');
    root.innerHTML = '<button>Open</button><button>Other</button><button>Open</button>';
    const d = describeOpener(root.children[2], root);
    expect(d).toEqual({ sig: 'BUTTON||Open', n: 1 });
    const again = document.createElement('div');
    again.innerHTML = '<button>Open</button><button>Open</button>';
    expect(findOpener(d, again)).toBe(again.children[1]);
    // a row whose name carries live meta (reading progress) is found again by the words it starts with
    const rows = document.createElement('div');
    rows.innerHTML = '<button>ContinueRegarding Christmas · 10% read</button><button>Duty · Letter 13</button><button>Regarding Christmas · Letter 12</button>';
    const dr = describeOpener(rows.children[2], rows);
    const after = document.createElement('div');
    after.innerHTML = '<button>ContinueRegarding Christmas · 40% read</button><button>Duty · Letter 13</button><button>Regarding Christmas · Letter 12 · 40% read</button>';
    expect(findOpener(dr, after)).toBe(after.children[2]);
    after.innerHTML = '<button>Duty · Letter 13</button><button>Re: something else</button>';
    expect(findOpener(dr, after), 'no near namesake: none (the heading then)').toBeNull();
    const input = document.createElement('input');
    root.appendChild(input);
    expect(describeOpener(input, root), 'a field is never an opener (no keyboard pops up on Back)').toBeNull();
  });
});

describe('a control that goes with its own press gives the focus to what stands in its place', () => {
  const at = async () => { await boot(); act(() => api.go('lists')); await frames(); };
  const text = () => desc(active());

  it('"Show all" gives it to the first row that was not there before', async () => {
    await at();
    press(named(/^Show all$/)[0]);
    await frames(120);
    expect(text()).toBe('BUTTON:Row 4');
  });

  it('a row put away gives it to the row that moved up, though it goes a moment after the press', async () => {
    await at();
    press(named(/^Row 2$/)[0]);
    await frames(150);
    await frames(700);
    expect(text()).toBe('BUTTON:Row 3');
  });

  it('after a mouse nothing is moved, nor when the reader went on elsewhere', async () => {
    await at();
    const b = named(/^Show all$/)[0];
    b.focus();
    const mouse = new MouseEvent('click', { bubbles: true });
    Object.defineProperty(mouse, 'pointerType', { value: 'mouse' });
    act(() => { b.dispatchEvent(mouse); });
    await frames(300);
    expect(active()).toBe(document.body);
    press(named(/^Row 1$/)[0]);
    named(/^Row 5$/)[0].focus();
    await frames(400);
    expect(text()).toBe('BUTTON:Row 5');
  });

  it('TalkBack’s double tap looks like a mouse’s click on a phone, and keeps its place', async () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0.0.0 Mobile');
    await at();
    const b = named(/^Show all$/)[0];
    b.focus();
    const tap = new MouseEvent('click', { bubbles: true, detail: 1 });
    Object.defineProperty(tap, 'pointerType', { value: 'mouse' });
    act(() => { b.dispatchEvent(tap); });
    await frames(120);
    expect(text()).toBe('BUTTON:Row 4');
    ua.mockRestore();
  });
});

describe('invisible to a touch or mouse reader, and never a thief', () => {
  it('before the first key or touch (boot, an update reload restoring a screen) focus is not moved', async () => {
    await boot();
    act(() => api.go('volumes'));
    await frames();
    expect(active()).toBe(document.body);
  });

  it('after an update has reloaded the page the voice stands on its title, with no ring, and not once he has touched it', async () => {
    markUpdateReload(); // what the page before said as it reloaded, and this one reads as it starts
    await act(async () => { await announceUpdateIfAny(); });
    await boot();
    expect(active()).toBe(document.body); // the page is being put back first
    await frames(900);
    expect(desc(active())).toBe('H1:Home');
    expect(active().hasAttribute('data-landed')).toBe(true);
    cleanup();
    await boot();
    fireEvent.pointerDown(document.body);
    await frames(900);
    expect(active()).toBe(document.body);
    sharedState('focus-return', () => ({})).updated = false;
  });

  it('a page read part way: the first verse that begins on the glass; at its top, none', () => {
    const root = document.createElement('div');
    root.innerHTML = '<nav class="top-nav"></nav><main class="screen-scroll" inert><p data-hl-key="beside">x</p></main>'
      + '<main class="screen-scroll">' + [1, 2, 3, 4].map((n) => '<p data-hl-key="v-' + n + '">verse</p>').join('') + '</main>';
    document.body.appendChild(root);
    const at = (el, top, bottom) => { el.getBoundingClientRect = () => ({ top, bottom, height: bottom - top, left: 0, right: 100, width: 100 }); };
    const col = root.querySelectorAll('.screen-scroll')[1];
    at(root.querySelector('.top-nav'), 0, 60); at(col, 0, 700);
    [...col.children].forEach((p, i) => at(p, -200 + i * 150, -60 + i * 150)); // 1 gone, 2 under the bar, 3 begins on the glass
    expect(placeOnGlass(root)).toBe(null);
    Object.defineProperty(col, 'scrollTop', { value: 300 });
    expect(placeOnGlass(root).getAttribute('data-hl-key')).toBe('v-3');
    col.children[2].outerHTML = '<div hidden="until-found">' + col.children[2].outerHTML + '</div>';   // in a closed section: focus() on it does nothing
    at(col.children[2].firstChild, 100, 240);
    expect(placeOnGlass(root).getAttribute('data-hl-key')).toBe('v-4');
    root.remove();
  });

  it('focus in an open sheet stays there through a screen change', async () => {
    await boot();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => api.sheet(true));
    document.querySelector('[role="dialog"] button').focus();
    act(() => api.go('volumes'));
    await frames(1400); // past the wait for a closing sheet: still never taken
    expect(desc(active())).toBe('BUTTON:Sheet button');
  });

  it('a menu row that opens a screen as its menu closes (Quick settings > Settings): the heading, once the menu is gone', async () => {
    await boot();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => api.menu(true));
    document.querySelector('[role="menu"] button').focus();
    act(() => api.go('settings')); // the screen changes first; the menu draws its way out a few frames later
    await frames(50);
    expect(desc(active()), 'not taken while the menu is up').toBe('BUTTON:Settings row');
    act(() => api.menu(false));
    await frames();
    expect(desc(active())).toBe('H1:Settings');
  });

  it('a screen that opens on its own field (Search) keeps it: no heading over the typing', async () => {
    await boot();
    fireEvent.keyDown(document.body, { key: 'Enter' });
    act(() => api.go('search'));
    await frames();
    expect(active().tagName).toBe('INPUT');
  });

  it('Back from a screen that focused its own field on open gives focus to its opener (the field is not taken for the old page\'s)', async () => {
    await boot();
    press(named(/^Search$/)[0]);
    await frames();
    expect(active().tagName).toBe('INPUT');
    press(named(/^Back$/)[0]);
    await frames();
    expect(active()).toBe(named(/^Search$/)[0]);
  });

  /* 2026-12-22: both opened with focus on <body>. The web's keys are its own only while it has the focus itself (use-web-keys.js),
     so it takes it, with its name and its help; the Garden's title takes it as any page's does. */
  it('the pages drawn without the shared layout: the Scripture Web itself, the Garden\'s title, and Back to what opened them', async () => {
    await boot();
    press(named(/^Settings$/)[0]);
    await frames();
    act(() => api.go('web'));
    await frames();
    expect(active().className).toBe('sw-root');
    expect(pageHeading(), 'a sheet over the web closes onto the web').toBe(active());
    const back = [...document.querySelectorAll('.sw-root button')][0];
    press(back);
    await frames();
    act(() => api.go('garden'));
    await frames();
    expect(desc(active())).toBe('H1:A Return to The Garden');
    expect(pageHeading()).toBe(active());
  });

  it('the scroll place is never written: no scrollTop change, every focus with preventScroll', async () => {
    await boot();
    press(named(/^Volumes$/)[0]);
    await frames();
    press(named(/^Letter A$/)[0]);
    await frames();
    press(named(/^Back$/)[0]);
    const main = document.querySelector('.screen-layout main');
    main.scrollTop = 480;
    await frames();
    expect(main.scrollTop).toBe(480);
    expect(focusSpy.mock.calls.filter((c) => !(c[0] && c[0].preventScroll)).length,
      'the harness\'s own press() focuses plainly; the hook never does').toBe(focusSpy.mock.calls.filter((c) => c[0] === undefined).length);
  });
});

describe('tabs: the Tabs overview\'s drawn cards and a tab switch', () => {
  it('a card drawn off stage (TabSnapDrawer) never takes focus, though it comes first in the page', async () => {
    await boot({ drawn: 'settings' });
    press(named(/^Volumes$/)[0]);
    await frames();
    expect(desc(active())).toBe('H1:Volumes');
    expect(active().closest('.tab-bg-draw')).toBeNull();
  });

  it('while the overview is open nothing moves; a tab switch leaves live focus where it is', async () => {
    await boot();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    const read = document.querySelector('.tab-bar button');
    read.focus();
    act(() => { api.overlay(true); });
    act(() => { api.tab('1'); api.go('volumes'); });
    await frames();
    expect(active()).toBe(read);
    act(() => { api.overlay(false); });
    await frames();
    expect(active(), 'focus still alive on the tab bar: stays put').toBe(read);
  });

  it('a tab switch whose old page took focus with it: the new tab\'s heading', async () => {
    await boot();
    press(named(/^Volumes$/)[0]);
    await frames();
    act(() => { api.tab('1'); api.go('settings'); });
    await frames();
    expect(desc(active())).toBe('H1:Settings');
  });
});

describe('wired once, at the route level', () => {
  it('app.jsx: one manager, the provider around the live screen only', () => {
    const app = src('app.jsx');
    const scope = app.slice(app.indexOf('<RouteFocusScope '), app.indexOf('</RouteFocusScope>'));
    expect(scope).toMatch(/screen=\{screen\} tab=\{activeTab\.id\} unit=\{routeUnit\(\{ screen, isLetterScreen: !!activeVolKey, bookId, chapterNum, letterId, studyId, studyChapterId, inPage \}\)\}/);
    expect(scope.match(/<RouteSlot |<ReaderPager /g), 'the reader, or a keyed screen, and nothing else').toEqual(['<ReaderPager ', '<RouteSlot ']);
    expect(app.match(/<RouteFocusScope /g), 'one scope, one manager').toHaveLength(1);
    expect(src('ui/components/TabStage.jsx')).not.toMatch(/RouteFocus/);
  });
  it('no screen focuses itself on open: the one place is the hook', () => {
    expect(src('ui/screen-routes.jsx')).not.toMatch(/\.focus\(/);
    expect(src('ui/components/ScreenLayout.jsx')).not.toMatch(/\.focus\(/);
  });
  it('app.css: the heading\'s ring is for the keyboard only, and a page turn or a landing draws none', () => {
    const css = readFileSync(resolve(here, '..', '..', 'app.css'), 'utf8');
    expect(css).toMatch(/\[data-landed\]:focus, [^{]*\{ outline: none; \}/);
    expect(css).toMatch(/h1\[tabindex="-1"\]:focus:not\(:focus-visible\), h1\[data-turned\]:focus \{ outline: none; \}/);
    expect(css).toMatch(/h1\[tabindex="-1"\]:not\(\[data-turned\]\):focus-visible \{ outline: 2px solid var\(--gold\)/);
  });
});

/* lw-check-6 (TalkBack pass, 2026-12-03): Search > a result > "Back to results" put focus in the search box
   ("Editing, living water, Edit box"), so the reader started the results over; the volume lists give the row back. */
describe('a return to Search gives focus to the result the reader opened, not the box', () => {
  it('Home > Search (the box has focus) > Result two > Back to results: Result two', async () => {
    await boot();
    act(() => { api.go('results'); });
    await frames();
    expect(desc(active())).toBe('INPUT:Search');
    press(named(/^Result two$/)[0]);
    await frames();
    press(named(/^Back to results$/)[0]);
    await frames(200);
    expect(desc(active())).toBe('BUTTON:Result two');
  });

  it('a fresh open of Search still gives the box the focus (Home > Search > Back > Search)', async () => {
    await boot();
    act(() => { api.go('results'); });
    await frames();
    press(named(/^Back$/)[0]);
    await frames();
    act(() => { api.go('results'); });
    await frames();
    expect(desc(active())).toBe('INPUT:Search');
  });

  /* lw-check-fix-8 (review 12-03, MED 1): the stack was [home, results, chapter], so Search opened again from the
     chapter's bar (goSearch) was taken for Back to the results: the box lost the focus and typed keys went nowhere. */
  it("Search opened again from a result's bar is a new open: the box has the focus (Home > Search > John 4 > Search)", async () => {
    await boot();
    act(() => { api.go('results'); });
    await frames();
    press(named(/^Result in John$/)[0]);
    await frames(200);
    press(named(/^Search$/).find((b) => b.tagName === 'BUTTON'));
    await frames(200);
    expect(desc(active())).toBe('INPUT:Search');
  });

  it('after that new open, Back to results from a result still gives the row back', async () => {
    await boot();
    act(() => { api.go('results'); });
    await frames();
    press(named(/^Result in John$/)[0]);
    await frames(200);
    press(named(/^Search$/).find((b) => b.tagName === 'BUTTON'));
    await frames(200);
    press(named(/^Result two$/)[0]);
    await frames();
    press(named(/^Back to results$/)[0]);
    await frames(200);
    expect(desc(active())).toBe('BUTTON:Result two');
  });
});


/* Hub review 12-03 (item 1): a page was named by its screen id alone, and every Bible chapter is one screen id, so
   Genesis 1 > Search > a result in John 4 was taken for Back to Genesis 1: focus went to the bar's Search button and
   Search fell off the page stack, so Back to results put focus in the box again. The chapter is part of the page. */
describe('a reading is its screen and its unit: a result in another chapter is an open, not a Back', () => {
  it('Genesis 1 > Search (from the bar) > a result in John 4: the John 4 heading; Back to results: that result', async () => {
    await boot();
    act(() => { api.go('chapter', 'gen:1'); });
    await frames();
    press(named(/^Search$/)[0]);
    await frames();
    expect(desc(active())).toBe('INPUT:Search');
    press(named(/^Result in John$/)[0]);
    await frames(200);
    expect(desc(active())).toBe('H1:Chapter john:4');
    press(named(/^Back to results$/)[0]);
    await frames(200);
    expect(desc(active())).toBe('BUTTON:Result in John');
  });

  it('results > John 4 > on to another chapter by a link or Go to > Back to results: that result, and never the box', async () => {
    await boot();
    press(named(/^Search$/)[0] || named(/^Volumes$/)[0]);
    act(() => { api.go('results'); });
    await frames();
    press(named(/^Result in John$/)[0]);
    await frames(200);
    act(() => { active().blur(); api.go('chapter', 'psalms:23'); });
    await frames(200);
    focusSpy.mockClear();
    press(named(/^Back to results$/)[0]);
    await frames(200);
    expect(desc(active())).toBe('BUTTON:Result in John');
    expect(focusSpy.mock.contexts.some((e) => e.matches('input')), 'the box would bring up a phone’s keyboard').toBe(false);
  });

  it('a chapter turn on the same screen moves no focus, and Back from Search lands on the bar\'s Search of the chapter now shown', async () => {
    await boot();
    act(() => { api.go('chapter', 'gen:1'); });
    await frames();
    const next = named(/^Next chapter$/)[0];
    press(next);
    await frames(200);
    expect(desc(active())).toBe('BUTTON:Next chapter');
    press(named(/^Search$/)[0]);
    await frames();
    act(() => { api.go('chapter'); }); // the phone's Back: a bare screen change, the tab still on Genesis 2
    await frames(200);
    expect(desc(active())).toBe('BUTTON:Search');
    expect(document.querySelector('h1').textContent).toBe('Chapter gen:2');
  });
});

/* 2026-12-27: the reader keeps one layout for all its pages, so the title of the page a link opened was taken for the control
   that had opened it, and a link from one Bible chapter to another (one screen id) for a page turn: Back gave the focus to the
   page's title, screens above the verse, or to nothing. */
describe('Back from a link in the reader gives the focus to the link', () => {
  const icon = (of) => document.querySelector('[data-of="' + of + '"]');
  afterEach(() => { goesTo = ['reader', 'psalms:23']; drawnBefore = false; });
  /** Opens John 15 and follows its second link, by the sheet. */
  async function follow() {
    await boot();
    act(() => { api.go('reader', 'john:15'); });
    await frames();
    press(icon('john:15 2'));
    await frames();
    press([...document.querySelectorAll('[role="dialog"] button')][0]);
    await frames(200);
    expect(desc(active()), 'there: the title').toBe('H1:Page ' + goesTo[1]);
  }

  it.each([['another page of the same screen', 'reader'], ['a page of another screen', 'readerTwo']])('to %s', async (_n, screen) => {
    goesTo = [screen, 'psalms:23'];
    await follow();
    press(document.querySelector('.back-hint-pill'));
    await frames(200);
    expect(active()).toBe(icon('john:15 2'));
  });

  it('one after another, each Back to its own link', async () => {
    await follow();
    const second = icon('psalms:23 1');
    goesTo = ['readerTwo', 'acts:2'];
    press(second);
    await frames();
    press(document.querySelector('[role="dialog"] button'));
    await frames(200);
    act(() => { active().blur(); api.go('reader', 'psalms:23'); });   // Escape, the phone's Back: a bare change of page
    await frames(200);
    expect(active()).toBe(icon('psalms:23 1'));
    act(() => { api.go('reader', 'john:15'); });
    await frames(200);
    expect(active()).toBe(icon('john:15 2'));
  });

  it('the page beside, drawn when he left and not yet when he is back, does not count', async () => {
    drawnBefore = true;
    await follow();
    drawnBefore = false;
    press(document.querySelector('.back-hint-pill'));
    await frames(200);
    expect(active()).toBe(icon('john:15 2'));
  });

  it('to another place of the same page: Back finds the link, from the place it led to and from the pill', async () => {
    for (const from of ['place', 'pill']) {
      await boot();
      act(() => { api.go('reader', 'john:15'); });
      await frames();
      press(icon('john:15 2'));
      goesTo = ['reader', 'john:15~1'];
      await frames();
      press(document.querySelector('[role="dialog"] button'));
      await frames(200);
      const place = document.querySelector('.is-active p');
      place.tabIndex = -1; place.focus();   // the landing (utils/landing-mark.js)
      await frames();
      if (from === 'pill') press(document.querySelector('.back-hint-pill')); else act(() => { api.go('reader', 'john:15'); });
      await frames(200);
      expect(active(), from).toBe(icon('john:15 2'));
      cleanup();
    }
  });

  it('pressed in the frame the title took the focus: Back finds the link all the same', async () => {
    await boot();
    act(() => { api.go('reader', 'john:15'); });
    await frames();
    act(() => { focusHeading(pageHeading()); press(icon('john:15 2')); });
    await frames();
    press(document.querySelector('[role="dialog"] button'));
    await frames(200);
    press(document.querySelector('.back-hint-pill'));
    await frames(200);
    expect(active()).toBe(icon('john:15 2'));
  });

  it('a page a sheet opened keeps the focus on its title, also one he had left by a link', async () => {
    await follow();
    goesTo = ['reader', 'john:15'];
    press(icon('psalms:23 1'));
    await frames();
    press(document.querySelector('[role="dialog"] button'));
    await frames(200);
    expect(desc(active())).toBe('H1:Page john:15');
  });

  it('a link in the words, with no sheet, gives it to the title; what still has it keeps it', async () => {
    await boot();
    act(() => { api.go('reader', 'john:15'); });
    await frames();
    press([...document.querySelectorAll('.is-active a')][0]);
    await frames(200);
    expect(desc(active())).toBe('H1:Page psalms:23');
    const contents = named(/^Contents$/)[0];
    contents.focus();
    act(() => { api.go('reader', 'acts:2'); });
    await frames(200);
    expect(active()).toBe(contents);
  });
});

describe('routeUnit: only the fields the screen reads', () => {
  it('a chapter, a letter, a study chapter; none for a screen without a reading', () => {
    const tab = { bookId: 'john', chapterNum: 4, letterId: 'v1-l5', studyId: 'mt', studyChapterId: 'c3' };
    expect(routeUnit({ screen: 'bible-ch', ...tab })).toBe('john:4');
    expect(routeUnit({ screen: 'matthew-ch', ...tab })).toBe('matthew:4');
    expect(routeUnit({ screen: 'study-letter', ...tab })).toBe('mt:c3');
    expect(routeUnit({ screen: 'vot-one-letter', isLetterScreen: true, ...tab })).toBe('v1-l5');
    expect(routeUnit({ screen: 'search', ...tab })).toBe(null);
    expect(routeUnit({ screen: 'history', ...tab })).toBe(null);
    expect(routeUnit({ screen: 'bible-ch', ...tab, inPage: 0 })).toBe('john:4');
    expect(routeUnit({ screen: 'bible-ch', ...tab, inPage: 1 }), 'followed to another place of it').not.toBe('john:4');
  });
});

/* Hub review 12-03 (item 3): a page that gives focus to a place of its own as it opens (an Answers entry opened at
   a section) keeps it; the route's heading does not take it a frame later. */
describe('a page that focuses its own place on open keeps it', () => {
  it('Home > an entry opened at a section: the section heading, not the bar heading', async () => {
    await boot();
    act(() => { press(named(/^Volumes$/)[0]); api.go('anchored'); });
    await frames(200);
    expect(desc(active())).toBe('H2:The section linked to');
  });
});

/* The lead, 12-23: Safari 16.4 counts what a script focuses after a tap as the keyboard's (:focus-visible), so every page
   opened by a tap had a gold frame round its title. The root says which came last, and app.css draws no ring after a tap. */
describe('html.by-tap: a tap was the last thing he did', () => {
  const byTap = () => document.documentElement.classList.contains('by-tap');
  beforeEach(() => { document.documentElement.classList.remove('by-tap'); });
  it('a tap says so, the next key takes it back', async () => {
    await boot();
    expect(byTap()).toBe(false);
    const row = named(/^Volumes$/)[0];
    fireEvent.pointerDown(row);
    expect(byTap()).toBe(true);
    fireEvent.keyDown(row, { key: 'Tab' });
    expect(byTap()).toBe(false);
  });
  it('letters typed in a field leave it, Tab out of the field does not; a click alone (a screen reader) sets nothing', async () => {
    await boot();
    const field = document.body.appendChild(document.createElement('input'));
    fireEvent.click(field);
    expect(byTap()).toBe(false);
    fireEvent.pointerDown(field);
    fireEvent.keyDown(field, { key: 'a' });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(byTap()).toBe(true);
    fireEvent.keyDown(field, { key: 'Tab' });
    expect(byTap()).toBe(false);
    field.remove();
  });
  it('a touch screen has it before anybody touched it, and no touch or letter writes the class again; a mouse has not', async () => {
    const touch = (/** @type {boolean} */ on) => vi.stubGlobal('matchMedia', (q) => ({ matches: on && q === '(pointer: coarse)', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    try {
      touch(false);
      await boot();
      expect(byTap()).toBe(false);
      cleanup();
      touch(true);
      await boot();
      expect(byTap()).toBe(true);
      const wrote = [];
      const seen = new MutationObserver((l) => wrote.push(...l));
      seen.observe(document.documentElement, { attributes: true });
      fireEvent.pointerDown(document.body);
      await frames(20);
      expect(wrote).toEqual([]);
      fireEvent.keyDown(document.body, { key: 'ArrowDown' });
      expect(byTap()).toBe(false);
      seen.disconnect();
    } finally { vi.unstubAllGlobals(); }
  });
  it('app.css takes the ring from everything but a field while it stands', () => {
    const css = src('../app.css');
    expect(css).toContain('html.by-tap :focus-visible:not(input, textarea, select, [contenteditable]) { outline-color: transparent !important; outline-style: solid !important; }');
  });
});
