// @ts-nocheck - stub pages on the app's globals
/* The reader with React: what a reader would see wrong if it failed is a page that is drawn a second time when he lands on it, a
   strip that stays on the old page after a link, a plan's bar that goes missing, or a keyboard left on a page that is gone. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, cleanup } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { registerReadingList, setReadingHost } from '../../utils/reading-list.js';
import { turnPage, registerPageKind } from '../../utils/page-turn.js';
import { placeOfKey, nextPlace, prevPlace } from '../../utils/reading-order.js';
import { PageContext } from './page-context.js';
import { pageEnds } from './page-ends.js';
import { ReaderStill } from './reader-frame.jsx';
import { ReaderPager } from './ReaderPager.jsx';

vi.mock('./beside.js', () => ({ besideDeps: (deps, tab, page, act) => ({ ...deps, place: page.place, openLink: act('openLink') }), needText: () => {}, textReady: () => true }));
vi.mock('./use-page-end.js', () => ({ usePageEnd: () => () => {} }));
vi.mock('../components/TopBar.jsx', () => ({ TopBar: () => <nav className="top-nav"><button>Search</button></nav> }));
const told = vi.hoisted(() => ({ auto: null }));   // what the pager tells auto-scroll
vi.mock('../components/AutoScrollControl.jsx', () => ({ AutoScrollControl: (props) => { told.auto = props; return null; } }));

const G = globalThis;
const kept = {};
const stub = (name, value) => { kept[name] = G[name]; G[name] = value; };
const TAB = { screen: 'bible-ch', bookId: 'genesis', chapterNum: 5, scrollPositions: {}, fromLetterStack: [] };

/** A page React cannot finish drawing until the function this gives back is called. */
let slow = null;
const slowly = (key) => { let done; const p = new Promise((r) => { done = r; }); slow = { key, p }; return () => { slow = null; done(); }; };

/** Words drawn once, as every reading view's are (StaticSubtree): a link in them keeps what it was first given. */
const Words = React.memo(({ open }) => <a onClick={() => open('a letter')}>A letter</a>, () => true);
/** One chapter, as a reading view draws it. */
function Page({ place, openLink }) {
  if (slow && slow.key === place.bookId + ':' + place.chapter) throw slow.p;
  const { frame } = React.useContext(PageContext);
  React.useLayoutEffect(() => { frame({ className: 'chapter' }); }, [frame]);
  return <div className="screen-scroll"><h1>{place.bookId + ' ' + place.chapter}</h1><button>Next card</button><Words open={openLink} />{place.chapter === 8 ? <div className="reading-end" /> : null}</div>;   // Genesis 8's end is always in sight
}
const routes = (place, openLink) => ({ 'bible-ch': () => <Page place={place} openLink={openLink} /> });
const build = (deps) => routes(deps.place, deps.openLink);

let tab; let draw; let opened = [];
function App() {
  const [t, set] = React.useState(tab); draw = set; tab = t;
  const place = placeOfKey(t.bookId + ':' + t.chapterNum);
  const openLink = (name) => { opened.push(name + ' from ' + t.bookId + ' ' + t.chapterNum); };   // the app's own, made anew with every place
  return <ReaderPager tab={t} epoch="tab 1" deps={{ place, openLink }} routes={routes(place, openLink)} build={build} />;
}
/** Idle moments enough for both neighbours: each is mounted in one of its own. */
const quiet = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 15)); }); };
const page = (key) => document.querySelector('.pager-page[data-page$="' + key + '"]');
const live = () => document.querySelector('.pager-page.is-active');
/** The page the strip stands on: the one the reader sees. */
const across = (el) => Number(/translate3d\((-?[\d.]+)%/.exec(el.style.transform)[1]);
const onGlass = () => [...document.querySelectorAll('.pager-page')].find((p) => across(p) === -across(document.querySelector('.pager-strip')));
const open = async (t = TAB) => { tab = t; render(<App />); await quiet(); };

beforeEach(() => {
  opened = [];
  stub('ErrorBoundary', ({ children }) => children);
  stub('ReactDOM', ReactDOM);
  stub('StickyChapterNav', () => null);
  stub('COL_BY_LETTER_SC', new Map());
  stub('suppressNextHistoryPush', () => {});
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });   // no slide: jsdom draws none
  setReadingHost({ tab: () => tab, patch: (p) => draw((t) => ({ ...t, ...(typeof p === 'function' ? p(t) : p) })) });
});
afterEach(() => { cleanup(); slow = null; delete Element.prototype.animate; vi.restoreAllMocks(); setReadingHost(null); registerReadingList('trial', () => null); for (const k of Object.keys(kept)) { if (kept[k] === undefined) delete G[k]; else G[k] = kept[k]; delete kept[k]; } });

describe('ReaderPager', () => {
  it('lands on the very nodes that waited beside the page', async () => {
    await open();
    const next = page('genesis:6'); const words = next.querySelector('h1');
    expect(next.hasAttribute('inert')).toBe(true); expect(next.getAttribute('aria-hidden')).toBe('true'); expect(page('genesis:4')).toBeTruthy();
    act(() => { turnPage('next'); }); await quiet();
    expect(live()).toBe(next); expect(live().querySelector('h1')).toBe(words);
    expect(next.hasAttribute('inert')).toBe(false); expect(next.hasAttribute('aria-hidden')).toBe(false); expect(tab.chapterNum).toBe(6);
    expect(page('genesis:5').hasAttribute('inert')).toBe(true); expect(page('genesis:7')).toBeTruthy();
  });

  // From 12-22 to 12-26 no link in the words of a letter, a study or an entry opened anything once its page was reached by Next.
  it('a link in the words of a page beside does nothing until he is on that page, and there what the app does now', async () => {
    await open();
    const link = (key) => page(key).querySelector('a');
    act(() => { link('genesis:6').click(); link('genesis:4').click(); });
    expect(opened).toEqual([]);
    act(() => { turnPage('next'); }); await quiet();
    act(() => { link('genesis:6').click(); });
    expect(opened).toEqual(['a letter from genesis 6']);
    act(() => { link('genesis:7').click(); });
    expect(opened).toHaveLength(1);
    act(() => { turnPage('prev'); }); await quiet(); act(() => { turnPage('prev'); }); await quiet();
    act(() => { link('genesis:4').click(); });
    expect(opened).toEqual(['a letter from genesis 6', 'a letter from genesis 4']);
  });

  it('a link to another page starts a new strip there', async () => {
    await open(); const old = live();
    act(() => { draw((t) => ({ ...t, bookId: 'psalms', chapterNum: 100 })); }); await quiet();
    expect(live().querySelector('h1').textContent).toBe('psalms 100'); expect(old.isConnected).toBe(false);
    expect([...document.querySelectorAll('.pager-page h1')].map((h) => h.textContent).sort()).toEqual(['psalms 100', 'psalms 101', 'psalms 99']);
  });

  /* A neighbour is drawn in a transition, which a slow phone takes a while over: the app can go elsewhere meanwhile. */
  it('a link keeps the page it opened while a neighbour is still being drawn', async () => {
    const drawn = slowly('genesis:6'); await open();
    let opened = null;
    await act(async () => { ReactDOM.flushSync(() => draw((t) => ({ ...t, bookId: 'psalms', chapterNum: 100 }))); opened = live(); });
    expect(opened.querySelector('h1').textContent).toBe('psalms 100');
    drawn(); await quiet();
    expect(live()).toBe(opened); expect(page('psalms:101')).toBeTruthy();
  });

  it('Back while the strip still slides shows the page it went back to, with a neighbour still being drawn', async () => {
    const slides = [];
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    Element.prototype.animate = () => { const a = { currentTime: 0, onfinish: null, cancel() {} }; slides.push(a); return a; };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 400 });
    const drawn = slowly('genesis:4'); await open();
    act(() => { turnPage('next'); }); await quiet();
    expect(slides).toHaveLength(1); expect(tab.chapterNum).toBe(6);
    act(() => { draw((t) => ({ ...t, chapterNum: 5 })); }); await quiet();
    act(() => { for (const a of slides) if (a.onfinish) a.onfinish(); }); drawn(); await quiet();
    expect(live().querySelector('h1').textContent).toBe('genesis 5'); expect(onGlass()).toBe(live());
  });

  it('gives the new page\'s heading the focus when the page left behind held it', async () => {
    await open(); live().querySelector('button').focus();
    act(() => { turnPage('next'); }); await quiet();
    expect(document.activeElement).toBe(live().querySelector('h1')); expect(document.activeElement.textContent).toBe('genesis 6');
  });

  // It went to the title far above them, and the next Tab carried the page up there (both engines, 2026-12-27).
  it('come back to a page read part way, the focus goes to the words in sight', async () => {
    await open(); const col = live().querySelector('.screen-scroll');
    col.insertAdjacentHTML('beforeend', '<p data-hl-key="a">Read</p><p data-hl-key="b">In sight</p>');
    const [read, seen] = col.querySelectorAll('p');
    read.getBoundingClientRect = () => ({ top: -300, bottom: -20, height: 280 }); seen.getBoundingClientRect = () => ({ top: 90, bottom: 200, height: 110 });
    col.scrollTop = 700; live().querySelector('button').focus();
    act(() => { turnPage('next'); }); await quiet();
    act(() => { turnPage('prev'); }); await quiet();
    expect(document.activeElement).toBe(seen);
    seen.blur(); expect(seen.hasAttribute('tabindex')).toBe(false);
  });

  it('leaves the focus alone where it stands in the bar, or nowhere', async () => {
    await open(); const search = document.querySelector('.top-nav button'); search.focus();
    act(() => { turnPage('next'); }); await quiet();
    expect(document.activeElement).toBe(search);
    search.blur(); act(() => { turnPage('next'); }); await quiet();
    expect(document.activeElement).toBe(document.body); expect(tab.chapterNum).toBe(7);
  });

  it('opens a page of this sitting where it was left, the app closed in between or not, and one of another day at its top', async () => {
    const hour = 3600e3; const place = (h) => ({ y: 700, pct: 0.5, anchorKey: null, anchorOff: 0, at: Date.now() - h * hour });
    const { at: _none, ...before } = place(0);   // kept by a version that did not say when
    await open({ ...TAB, scrollPositions: { 'genesis-6': place(2), 'genesis-4': place(30), 'genesis-7': before } });
    expect(page('genesis:6').querySelector('.screen-scroll').scrollTop).toBe(700); expect(page('genesis:4').querySelector('.screen-scroll').scrollTop).toBe(0);
    act(() => { turnPage('next'); }); await quiet();
    expect(tab.scrollPositions['genesis-6'].y).toBe(700); expect(live().querySelector('.screen-scroll').scrollTop).toBe(700);
    act(() => { turnPage('next'); }); await quiet();
    expect(tab.scrollPositions['genesis-7'].y).toBe(0);
  });

  it('opens a page read to its end at its top, but turned straight back to it stands as it was left', async () => {
    await open({ ...TAB, chapterNum: 7, scrollPositions: { 'genesis-8': { y: 700, pct: 1, anchorKey: null, anchorOff: 0, at: Date.now() } } });
    act(() => { turnPage('next'); }); await quiet();
    const col = live().querySelector('.screen-scroll');
    expect(col.scrollTop).toBe(0); expect(tab.scrollPositions['genesis-8'].y).toBe(0);
    col.scrollTop = 650;
    act(() => { turnPage('prev'); }); await quiet();
    act(() => { turnPage('next'); }); await quiet();
    expect(live().querySelector('.screen-scroll')).toBe(col); expect(col.scrollTop).toBe(650);
  });

  it('reads on in a list, under the list\'s own bar', async () => {
    const Bar = ({ at, of }) => <nav className="trial-bar">{at + ' of ' + of}</nav>;
    const list = { id: 'trial:1', next: (p) => (p.chapter < 7 ? nextPlace(p) : null), prev: (p) => (p.chapter > 5 ? prevPlace(p) : null), position: (p) => ({ at: p.chapter - 4, of: 3 }), Bar };
    registerReadingList('trial', () => list);
    await open({ ...TAB, listId: 'trial:1', listAt: 'genesis:5' });
    const frame = document.querySelector('.screen-layout.reader'); const bar = document.querySelector('.trial-bar');
    expect(frame.dataset.list).toBe('trial'); expect(bar.textContent).toBe('1 of 3'); expect(document.querySelector('.top-nav')).toBeNull();
    expect(page('genesis:4')).toBeNull();   // the list begins here
    act(() => { turnPage('next'); }); await quiet();
    expect(document.querySelector('.trial-bar')).toBe(bar); expect(bar.textContent).toBe('2 of 3'); expect(tab.listAt).toBe('genesis:6');
  });

  // It turned on from "Day 1 is done" by itself, into tomorrow's reading and the one after, and each was checked off as read (12-27).
  it('auto-scroll turns to the page that ends a plan\u2019s day and stops there, as the voice does; the reader himself goes on', async () => {
    const day1 = placeOfKey('genesis:5'), end = placeOfKey('plan-end:r:0'), day2 = placeOfKey('genesis:6');
    registerPageKind('plan-end', () => <div className="screen-scroll"><h1>Day 1 is done</h1></div>);
    const after = (p) => (p.kind === 'plan-end' ? day2 : p.chapter === 5 ? end : null);
    registerReadingList('trial', () => ({ id: 'trial:1', next: after, prev: (p) => (p.kind === 'plan-end' ? day1 : p.chapter === 6 ? end : null), position: () => ({ at: 1, of: 2 }), Bar: () => <nav /> }));
    await open({ ...TAB, listId: 'trial:1', listAt: 'genesis:5' });
    expect(told.auto.canTurn).toBe(true);
    act(() => { turnPage('next'); }); await quiet();
    expect(live().querySelector('h1').textContent).toBe('Day 1 is done'); expect(told.auto.canTurn).toBe(false);
    act(() => { turnPage('next'); }); await quiet();
    expect(live().querySelector('h1').textContent).toBe('genesis 6'); expect(told.auto.canTurn).toBe(false);   // nothing comes after it in this list
  });

  // A plan with a finish date shares its days out anew while a reading of it lies open: a morning has more than the evening before.
  it('turns to the page the list has next now, not to the one that waited there', async () => {
    let last = 5;
    registerReadingList('trial', () => ({ id: 'trial:1', next: (p) => (p.bookId === 'exodus' ? null : p.chapter < last ? nextPlace(p) : placeOfKey('exodus:1')), prev: (p) => (p.chapter > 5 ? prevPlace(p) : null) }));
    await open({ ...TAB, listId: 'trial:1', listAt: 'genesis:5' });
    const here = live(); expect(page('exodus:1')).toBeTruthy();
    last = 7; act(() => { draw((t) => ({ ...t })); }); await quiet();
    expect(page('exodus:1')).toBeNull(); expect(live()).toBe(here);
    act(() => { turnPage('next'); }); await quiet();
    expect(live().querySelector('h1').textContent).toBe('genesis 6');
  });
});

describe('ReaderStill', () => {
  it('is the page and its bar, with nothing beside it and nothing that acts', async () => {
    let seen = null;
    function Still() { seen = React.useContext(PageContext); return <Page place={placeOfKey('genesis:5')} />; }
    render(<ReaderStill tab={TAB} build={() => ({ 'bible-ch': () => <Still /> })} />); await quiet();
    expect(document.querySelectorAll('.pager-page')).toHaveLength(1); expect(live().querySelector('h1').textContent).toBe('genesis 5');
    expect(document.querySelector('.screen-layout.reader').classList.contains('chapter')).toBe(true); expect(document.querySelector('.top-nav')).toBeTruthy();
    expect(seen.active).toBe(false);
  });
});

describe('pageEnds', () => {
  const at = (key, list = null) => pageEnds({ place: placeOfKey(key), list });
  it('says the reading order\'s names', () => {
    expect(at('genesis:5')).toMatchObject({ prev: { label: 'Previous chapter', title: 'Genesis 4' }, next: { label: 'Next chapter', title: 'Genesis 6' } });
    expect(at('genesis:50').next.label).toBe('Next book');
  });
  it('says a list\'s own names, and never "Next book" inside one', () => {
    const list = { id: 'trial:1', next: nextPlace, prev: prevPlace, nameOf: (p) => (p.bookId === 'genesis' ? { title: 'Reading ' + p.chapter, label: 'Up next' } : null) };
    registerReadingList('trial', () => list);
    expect(at('genesis:5', 'trial:1').next).toMatchObject({ label: 'Up next', title: 'Reading 6' });
    expect(at('genesis:50', 'trial:1').next).toMatchObject({ label: 'Next', title: 'Exodus 1' });
    registerReadingList('trial', () => ({ ...list, next: () => null }));
    expect(at('genesis:5', 'trial:1').next).toBeNull();
  });
});
