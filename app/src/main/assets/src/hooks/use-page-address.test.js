// @ts-nocheck — a small page and a stand-in window
/* The address names the page he is on (12-31, use-page-address.js): when it is written, what keeps it as it is, and what a page loaded again asks for. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePageAddress } from './use-page-address.js';
import { PlatformBridge } from '../utils/platform-bridge.js';

const JOHN = { screen: 'bible-ch', bookId: 'john', chapterNum: 3 }, SETTINGS = { screen: 'settings' }, JOURNAL = { screen: 'journal-home' }, HOME = { screen: 'home' };
const real = location.pathname;
const at = () => location.pathname.slice(4) + location.search + location.hash;
let up, browser, win, tops;

/** The window as the hook reads it: this one, with an address it can be sent to and the places its passages stand at. */
function page(address, state = null) {
  history.replaceState(state, '', '/app' + address);
  const loc = { get pathname() { return location.pathname; }, get search() { return location.search; }, get hash() { return location.hash; }, get href() { return location.href; }, hostname: 'votreader.github.io', replace: vi.fn() };
  win = {
    location: loc, history, document, navigator: { serviceWorker: null }, __votAsk: '', __votPage: '', __votHush: false,
    matchMedia: () => ({ matches: browser }), setTimeout: (f, ms) => setTimeout(f, ms),
    addEventListener: (t, f, o) => window.addEventListener(t, f, o), removeEventListener: (t, f, o) => window.removeEventListener(t, f, o),
  };
  return win;
}
/** The page over the app, until `up()`. */
function covered(kind) { const after = []; win.__votOpening = { el: {}, kind, after }; up = () => { win.__votOpening.el = null; for (const f of after.splice(0)) f(); }; }
/** John 3 as it is drawn: a verse every 100 px, 300 px of screen, scrolled to `y`. */
function drawn(base = 'bible:john:3', n = 30) {
  document.body.innerHTML = '<div id="root"><div class="pager-page is-active"><div class="screen-scroll">' + Array.from({ length: n }, (_, i) => '<p data-hl-key="' + base + ':' + (i + 1) + '"></p>').join('') + '</div></div></div>';
  const box = document.querySelector('.screen-scroll');
  box.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300 });
  tops = { y: 0 };
  box.querySelectorAll('p').forEach((p, i) => { p.getBoundingClientRect = () => ({ top: i * 100 - tops.y, bottom: i * 100 + 100 - tops.y, height: 100 }); });
}
const scrollTo = (y) => { tops.y = y; document.querySelector('.screen-scroll').dispatchEvent(new Event('scroll')); };
const blur = () => window.dispatchEvent(new Event('blur'));
const mount = (nav) => renderHook(({ n }) => usePageAddress(n, win), { initialProps: { n: nav } });

beforeEach(() => { vi.useFakeTimers(); PlatformBridge.isAndroid = false; browser = true; document.body.innerHTML = ''; delete globalThis.appWillBeReplaced; });
afterEach(() => { vi.useRealTimers(); PlatformBridge.isAndroid = false; delete globalThis.appWillBeReplaced; history.replaceState(null, '', real); document.body.innerHTML = ''; });

describe('the address is the page’s', () => {
  it('each page he comes to puts its name in its own entry; Home has none', () => {
    page('/', { n: 1 });
    const { rerender } = mount(JOHN);
    expect([at(), history.state]).toEqual(['/john-3', { n: 1 }]);
    history.pushState({ n: 2 }, ''); rerender({ n: SETTINGS });
    expect([at(), history.state]).toEqual(['/settings', { n: 2 }]);
    history.pushState({ n: 3 }, ''); rerender({ n: HOME });
    expect(at()).toBe('/');
    history.pushState({ n: 4 }, ''); rerender({ n: { screen: 'audio-library-songs', audioColKey: 'songs:' + JSON.stringify([{ k: 'hub' }, { k: 'list', v: 'set:words' }]) } });
    expect(at()).toBe('/songs?songs=words');
  });
  it('its own entry is marked, or a page loaded again would be asked for as if by a link', () => {
    page('/john-3');
    mount(JOHN);
    expect([at(), history.state]).toEqual(['/john-3', { n: 0 }]);
  });
  it('after a Back it is said again, with the place that stands there', () => {
    page('/', { n: 1 });
    drawn();
    mount(JOHN);
    history.replaceState({ n: 1 }, '', '/app/john-3#16');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { n: 1 } })); vi.advanceTimersByTime(200);
    expect(at()).toBe('/john-3#16');
    history.replaceState({ n: 1 }, '', '/app/settings');
    window.dispatchEvent(new PopStateEvent('popstate', { state: { n: 1 } })); vi.advanceTimersByTime(200);
    expect(at()).toBe('/john-3');
  });
  it('not in the phone app, nor where nothing would answer to a name, nor while an App stands that will be replaced', () => {
    PlatformBridge.isAndroid = true; page('/', { n: 1 }); mount(JOHN); expect(at()).toBe('/');
    PlatformBridge.isAndroid = false; page('/', { n: 1 }); win.location.hostname = '127.0.0.1'; mount(JOHN); expect(at()).toBe('/');
    globalThis.appWillBeReplaced = () => true; page('/', { n: 1 }); mount(JOHN); expect(at()).toBe('/');
    globalThis.appWillBeReplaced = () => false; page('/', { n: 1 }); win.location.hostname = '127.0.0.1'; win.navigator.serviceWorker = { controller: {} }; mount(JOHN);
    expect(at(), 'a local server with the app’s worker').toBe('/john-3');
  });
  it('for the moment Cloudflare’s script runs it stays the app’s own', () => {
    page('/', { n: 1 }); win.__votHush = true;
    mount(JOHN);
    expect(at()).toBe('/');
    blur(); expect(at()).toBe('/');
    win.__votHush = false; window.dispatchEvent(new Event('vot:names'));
    expect(at()).toBe('/john-3');
  });
  it('the tour’s pages are nobody’s place: his own page’s address stands until they have gone', () => {
    page('/', { n: 1 }); drawn();
    const { rerender } = mount(JOHN);
    history.pushState({ n: 2 }, ''); rerender({ n: null });
    scrollTo(1550); blur(); vi.advanceTimersByTime(1000);
    expect([at(), win.location.replace.mock.calls.length]).toEqual(['/john-3', 0]);
    history.pushState({ n: 3 }, ''); rerender({ n: SETTINGS });
    expect(at()).toBe('/settings');
  });
  it('a page left before the names are free writes nothing over the next one', () => {
    page('/', { n: 1 }); win.__votHush = true;
    const { rerender } = mount(JOHN);
    rerender({ n: SETTINGS });
    win.__votHush = false; window.dispatchEvent(new Event('vot:names'));
    expect(at()).toBe('/settings');
  });
});

describe('where he is on it', () => {
  it('is written when he turns to the browser, and nothing at the page’s top', () => {
    page('/', { n: 1 }); drawn(); mount(JOHN);
    scrollTo(1550); vi.advanceTimersByTime(1000);
    expect(at(), 'reading on writes nothing: the browser lists every address').toBe('/john-3');
    blur(); expect(at()).toBe('/john-3#17');
    scrollTo(0); blur(); expect(at()).toBe('/john-3');
  });
  it('waits for the moment Cloudflare’s script runs, which would hear it', () => {
    page('/', { n: 1 }); drawn(); mount(JOHN); scrollTo(1550);
    win.__votHush = true; blur(); expect(at()).toBe('/john-3');
    win.__votHush = false; blur(); expect(at()).toBe('/john-3#17');
  });
  it('goes once the passage has left the screen, not before', () => {
    page('/', { n: 1 }); drawn(); mount(JOHN);
    scrollTo(1550); blur();
    scrollTo(1600); vi.advanceTimersByTime(1000); expect(at()).toBe('/john-3#17');
    scrollTo(2300); vi.advanceTimersByTime(300); expect(at()).toBe('/john-3#17');
    vi.advanceTimersByTime(700); expect(at()).toBe('/john-3');
  });
  it('the installed app shows no address: only its page is named', () => {
    browser = false; page('/', { n: 1 }); drawn(); mount(JOHN);
    scrollTo(1550); blur();
    expect(at()).toBe('/john-3');
  });
  it('a page without passages is its name alone', () => {
    page('/', { n: 1 }); drawn('letter:the-wide-path'); mount(SETTINGS);
    scrollTo(900); blur();
    expect(at()).toBe('/settings');
  });
});

describe('opened by its address', () => {
  it('a page for reading is asked for as a link to it does: its passage, or the page as a whole', () => {
    for (const [ask, want, kind] of [['?page=john-3#16', '?p=bible:john:3:16', 'p'], ['?page=john-3', '?p=bible:john:3:1&page=john-3', 'p'], ['?page=garden-9', '?garden=9', 'garden'],
      ['?page=The_Wide_Path#3', '?p=letter:the-wide-path:3', 'p']]) {
      page('/x'); win.__votAsk = ask; covered('page');
      const { unmount } = mount(HOME);
      expect([win.__votAsk, win.__votOpening.kind], ask).toEqual([want, kind]);
      unmount();
    }
  });
  it('one of the app’s other pages, or a name no page has, is left to its own door (use-shared-songs-link.js)', () => {
    for (const ask of ['?page=settings', '?page=no-such-page']) { page('/x'); win.__votAsk = ask; covered('page'); const { unmount } = mount(HOME); expect([win.__votAsk, win.__votOpening.kind]).toEqual([ask, 'page']); unmount(); }
  });
  it('while it opens the address stays; then it is the page’s, with the passage asked for, and the ask is done', () => {
    page('/john-3#16'); win.__votAsk = '?page=john-3#16'; covered('page');
    const { rerender } = mount(HOME);
    rerender({ n: JOHN });
    expect([at(), history.state]).toEqual(['/john-3#16', null]);
    up();
    expect([at(), history.state, win.__votAsk]).toEqual(['/john-3#16', { n: 0 }, '']);
  });
  it('the passage asked for is said once: his next page has its own', () => {
    page('/?p=bible:john:3:16'); covered('p');
    const { rerender } = mount(JOHN); up();
    expect(at()).toBe('/john-3#16');
    history.pushState({ n: 1 }, ''); rerender({ n: SETTINGS });
    history.pushState({ n: 2 }, ''); rerender({ n: JOHN });
    expect(at()).toBe('/john-3');
  });
  it('a link that carried words keeps them in the address until he has read past them, or gone on', () => {
    const link = '/john-3?p=bible:john:3:16&r=4-abc-k3f';
    page(link); covered('p'); drawn(); tops.y = 1400;
    const { rerender } = mount(JOHN); up();
    expect(at()).toBe(link);
    blur(); expect(at(), 'they are on the screen').toBe(link);
    scrollTo(2550); blur(); expect(at()).toBe('/john-3#27');
    history.replaceState({ n: 0 }, '', '/app' + link);
    history.pushState({ n: 1 }, ''); rerender({ n: SETTINGS });
    expect(at()).toBe(link);   // (use-history-sync.js takes the ask off with the entry it makes)
  });
});

describe('a page loaded again is the page its address names', () => {
  it('the app came back to another, his last in any window: that page is asked for, at its place', () => {
    page('/john-3#16', { n: 4 }); win.__votPage = 'john-3#16';
    mount(JOURNAL);
    expect(win.location.replace).toHaveBeenCalledWith('/app/?page=john-3#16');
    expect(at(), 'nothing is written meanwhile').toBe('/john-3#16');
  });
  it('the same page: it stays, with its place', () => {
    page('/john-3#16', { n: 4 }); win.__votPage = 'john-3#16'; drawn();
    const { rerender } = mount(JOHN);
    expect([at(), win.location.replace.mock.calls.length]).toEqual(['/john-3#16', 0]);
    history.pushState({ n: 5 }, ''); rerender({ n: JOURNAL });
    expect([at(), win.location.replace.mock.calls.length], 'it is said once').toEqual(['/journal', 0]);
  });
  it('a name no page has any more: the page he is on', () => {
    page('/gone', { n: 4 }); win.__votPage = 'gone';
    mount(JOURNAL);
    expect([at(), win.location.replace.mock.calls.length]).toEqual(['/journal', 0]);
  });
});

/* Chrome clears a nearly full phone. The start after it finds an empty library, puts the newest copy back by itself and loads again (data-safety.js). */
describe('a start the browser has just emptied', () => {
  const emptied = () => { let say; const judged = new Promise((r) => { say = r; }); win.DataSafety = { freshDatabase: () => true, whenJudged: () => judged }; return async (v) => { say(v); await judged; await Promise.resolve(); }; };
  it('the page his address names is not asked for while his library is being put back, and its address stays for the reload', async () => {
    page('/john-3#16', { n: 4 }); win.__votPage = 'john-3#16'; const judge = emptied();
    mount(HOME); blur();
    await judge('restored');
    expect([at(), win.location.replace.mock.calls.length]).toEqual(['/john-3#16', 0]);
  });
  it('nothing to put back: a new reader’s pages have their names', async () => {
    page('/', { n: 1 }); const judge = emptied();
    const { rerender } = mount(JOHN);
    expect(at()).toBe('/');
    await judge('empty');
    expect(at()).toBe('/john-3');
    history.pushState({ n: 2 }, ''); rerender({ n: SETTINGS });
    expect(at(), 'judged once: from then on at once, before the title is said').toBe('/settings');
  });
});
