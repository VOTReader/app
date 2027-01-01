// @ts-nocheck -- stub pages on the app's globals
/* The reader's strip: the page before and the page after already stand beside the one being read. Every case here has failed a reader
   once: links in the words that did nothing after Next, a page a link or Back had opened that went away again, a half-read page that lost
   its place, plan days checked off by auto-scroll, a next page that was yesterday's. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, cleanup } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { registerReadingList, setReadingHost } from '../../utils/reading-list.js';
import { turnPage, registerPageKind } from '../../utils/page-turn.js';
import { placeOfKey, nextPlace, prevPlace } from '../../utils/reading-order.js';
import { PageContext } from './page-context.js';
import { ReaderPager } from './ReaderPager.jsx';

vi.mock('../components/TopBar.jsx', () => ({ TopBar: () => null }));
const auto = vi.hoisted(() => ({ canTurn: null }));   // what the pager tells auto-scroll
vi.mock('../components/AutoScrollControl.jsx', () => ({ AutoScrollControl: (props) => { auto.canTurn = props.canTurn; return null; } }));

const G = { ErrorBoundary: ({ children }) => children, ReactDOM, StickyChapterNav: () => null, COL_BY_LETTER_SC: new Map(), suppressNextHistoryPush: () => {}, __bibleCorpus: { loaded: true } };
const TAB = { screen: 'bible-ch', bookId: 'genesis', chapterNum: 5, scrollPositions: {}, fromLetterStack: [] };

/** A page React cannot finish drawing until the function this gives back is called. */
let slow = null;
const slowly = (name) => { let done; const wait = new Promise((r) => { done = r; }); slow = { name, wait }; return () => { slow = null; done(); }; };

/** Words drawn once, as every reading page's are: a link in them keeps what it was first given. */
const Words = React.memo(({ open }) => <a onClick={() => open('a letter')}>A letter</a>, () => true);
function Page({ name, open, mark }) {
  if (slow && slow.name === name) throw slow.wait;
  const { frame } = React.useContext(PageContext);
  React.useLayoutEffect(() => { frame({}); mark(name); }, [frame, mark, name]);
  return <div className="screen-scroll" data-at={name}><h1>{name}</h1><button>Next card</button><Words open={open} />{name === 'genesis 8' ? <div className="reading-end" /> : null}</div>;   // the end of Genesis 8 is always in sight
}
const build = (d) => ({ 'bible-ch': () => <Page name={d.bookId + ' ' + d.chapterNum} open={d.openLink} mark={d.markRead} /> });

let tab, go, opened, marked;
function App() {
  const [t, set] = React.useState(tab); go = (over) => set((was) => ({ ...was, ...over })); tab = t;
  const here = t.bookId + ' ' + t.chapterNum;
  const deps = { screen: t.screen, bookId: t.bookId, chapterNum: t.chapterNum, openLink: (to) => opened.push(to + ' from ' + here), markRead: (name) => { if (!marked.includes(name)) marked.push(name); } };
  return <ReaderPager tab={t} epoch="tab 1" deps={deps} routes={build(deps)} build={build} />;
}
/** Idle moments enough for both neighbours: each is drawn in one of its own. */
const quiet = async () => { for (let i = 0; i < 4; i++) await act(async () => { await vi.advanceTimersByTimeAsync(40); }); };
const open = async (over = {}) => { tab = { ...TAB, ...over }; render(<App />); await quiet(); };
const turn = async (way) => { act(() => { turnPage(way); }); await quiet(); };

const pages = () => [...document.querySelectorAll('[data-at]')];
const page = (name) => pages().find((p) => p.dataset.at === name);
/** The one page that answers a finger, and the one that is on the glass: how far it stands along the strip is how far the strip was moved. */
const live = () => pages().find((p) => !p.closest('[inert]'));
const along = (el) => Number(/\((-?[\d.]+)%/.exec(el.style.transform)[1]);
const seen = () => pages().find((p) => { const frame = p.closest('[style*="translate"]'); return along(frame) === -along(frame.parentElement); });
const link = (name) => act(() => { page(name).querySelector('a').click(); });
const list = (over) => registerReadingList('trial', () => ({ id: 'trial:1', position: () => ({ at: 1, of: 2 }), Bar: () => null, ...over }));
const IN_LIST = { listId: 'trial:1', listAt: 'genesis:5' };

beforeEach(() => {
  vi.useFakeTimers(); opened = []; marked = [];
  for (const k of Object.keys(G)) vi.stubGlobal(k, G[k]);
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));   // no slide: jsdom draws none
  setReadingHost({ tab: () => tab, patch: (p) => go(typeof p === 'function' ? p(tab) : p) });
});
afterEach(() => { cleanup(); slow = null; delete Element.prototype.animate; vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); setReadingHost(null); registerReadingList('trial', () => null); });

describe('the pages beside the one being read', () => {
  it('do nothing until he is on them; then a link in their words opens, and from there', async () => {
    await open();
    expect([page('genesis 4'), page('genesis 6')].every(Boolean)).toBe(true);
    link('genesis 6'); link('genesis 4');
    expect([opened, marked]).toEqual([[], ['genesis 5']]);
    await turn('next'); link('genesis 6'); link('genesis 7');
    expect(opened).toEqual(['a letter from genesis 6']);
    await turn('prev'); await turn('prev'); link('genesis 4');
    expect(opened).toEqual(['a letter from genesis 6', 'a letter from genesis 4']);
  });

  it('are the ones his list has now, not the ones it had when they were drawn', async () => {
    let last = 5;
    list({ next: (p) => (p.bookId === 'exodus' ? null : p.chapter < last ? nextPlace(p) : placeOfKey('exodus:1')), prev: (p) => (p.chapter > 5 ? prevPlace(p) : null) });
    await open(IN_LIST);
    expect(page('exodus 1')).toBeTruthy();
    last = 7; act(() => go({})); await quiet();
    await turn('next');
    expect(live().dataset.at).toBe('genesis 6');
  });
});

describe('the page he went to stays, though one beside it is still being drawn', () => {
  it('by a link', async () => {
    const drawn = slowly('genesis 6'); await open();
    let there;
    await act(async () => { ReactDOM.flushSync(() => go({ bookId: 'psalms', chapterNum: 100 })); there = live(); });
    drawn(); await quiet();
    expect(there.dataset.at).toBe('psalms 100');
    expect(live()).toBe(there); expect(seen()).toBe(there);   // the same page, not one drawn anew under his eyes
  });

  it('by Back, while the strip still slides', async () => {
    const slides = [];
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    Element.prototype.animate = () => { const a = { currentTime: 0, onfinish: null, cancel() {} }; slides.push(a); return a; };
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 400 });
    const drawn = slowly('genesis 4'); await open();
    await turn('next');
    act(() => go({ chapterNum: 5 })); await quiet();
    act(() => { for (const a of slides) a.onfinish?.(); }); drawn(); await quiet();
    expect([slides.length > 0, live().dataset.at, seen().dataset.at]).toEqual([true, 'genesis 5', 'genesis 5']);
  });
});

describe('where a page he turns to opens', () => {
  const place = (hoursAgo, pct = 0.5) => ({ y: 700, pct, anchorKey: null, anchorOff: 0, at: Date.now() - hoursAgo * 3600e3 });

  it('where he left it in this sitting; at its top on another day', async () => {
    await open({ scrollPositions: { 'genesis-6': place(2), 'genesis-4': place(30) } });
    await turn('next');
    expect([live().scrollTop, tab.scrollPositions['genesis-6'].y]).toEqual([700, 700]);
    await turn('prev'); await turn('prev');
    expect([live().dataset.at, live().scrollTop]).toEqual(['genesis 4', 0]);
  });

  it('at its top when he had read it to its end; turned straight back to, as he left it', async () => {
    await open({ chapterNum: 7, scrollPositions: { 'genesis-8': place(0, 1) } });
    await turn('next');
    expect(live().scrollTop).toBe(0);
    live().scrollTop = 650;
    await turn('prev'); await turn('next');
    expect([live().dataset.at, live().scrollTop]).toEqual(['genesis 8', 650]);
  });

  it('by keyboard: the next Tab goes on from the words in sight, not from the title far above', async () => {
    await open(); const col = live();
    col.insertAdjacentHTML('beforeend', '<p data-hl-key="a">Read</p><p data-hl-key="b">In sight</p>');
    const [read, here] = col.querySelectorAll('p');
    read.getBoundingClientRect = () => ({ top: -300, bottom: -20, height: 280 }); here.getBoundingClientRect = () => ({ top: 90, bottom: 200, height: 110 });
    col.scrollTop = 700; col.querySelector('button').focus();
    await turn('next');
    expect(live().contains(document.activeElement)).toBe(true);
    await turn('prev');
    expect(document.activeElement).toBe(here);
  });
});

it('auto-scroll turns to the end of a plan\'s day and no further: the next day is his to open', async () => {
  const end = placeOfKey('plan-end:r:0');
  registerPageKind('plan-end', () => <div className="screen-scroll" data-at="the day is done" />);
  list({ next: (p) => (p.kind === 'plan-end' ? placeOfKey('genesis:6') : p.chapter === 5 ? end : null), prev: (p) => (p.kind === 'plan-end' ? placeOfKey('genesis:5') : p.chapter === 6 ? end : null) });
  await open(IN_LIST);
  expect(auto.canTurn).toBe(true);
  await turn('next');
  expect([live().dataset.at, auto.canTurn]).toEqual(['the day is done', false]);
  await turn('next');
  expect(live().dataset.at).toBe('genesis 6');
});
