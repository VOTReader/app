/* A pasted playlist link (songs-sort slice 2): …/app/?songs=<key> opens Songs on that playlist once. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharedSongsKey, openSharedSongs, openSharedPlace, useSharedSongsLink } from './use-shared-songs-link.js';
import { songsFrameOfKey } from '../utils/songs-route.js';

function fakeWin(search, open) {
  return {
    location: { search, href: 'https://votreader.github.io/app/' + search },
    history: { state: { s: 1 }, replaceState: vi.fn() },
    setTimeout: (fn) => setTimeout(fn, 1),
    __openSongs: open,
  };
}
afterEach(() => { vi.useRealTimers(); });

describe('songsFrameOfKey', () => {
  it('reads sets, makers, volumes and their chips; refuses anything else', () => {
    expect(songsFrameOfKey('words')).toEqual({ k: 'list', v: 'set:words' });
    expect(songsFrameOfKey('maker:Sariah & Eliana')).toEqual({ k: 'list', v: 'set:maker:Sariah & Eliana' });
    expect(songsFrameOfKey('col:wtlb1')).toEqual({ k: 'list', v: 'col:wtlb1' });
    expect(songsFrameOfKey('col:wtlb1:about')).toEqual({ k: 'list', v: 'col:wtlb1', sp: 'about' });
    for (const bad of ['', 'col:wtlb1:bogus', 'col:WT LB', 'col:a:words:x', 'Words!', 'x'.repeat(121), 7, null]) expect(songsFrameOfKey(bad)).toBeNull();
  });
});

describe('?songs=', () => {
  it('names the playlist key, or nothing', () => {
    expect(sharedSongsKey('?songs=maker%3ASky')).toBe('maker:Sky');
    expect(sharedSongsKey('?p=x&songs=spoken')).toBe('spoken');
    expect(sharedSongsKey('?songs=%3Cscript%3E')).toBe('');
    expect(sharedSongsKey('?p=x')).toBe('');
    expect(sharedSongsKey(undefined)).toBe('');
  });

  it('opens Songs on the playlist over the hub, and takes the parameter out of the address', () => {
    const open = vi.fn();
    const win = fakeWin('?songs=col%3Awtlb1%3Awords&x=1', open);
    expect(openSharedSongs(win)).toBe('col:wtlb1:words');
    expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1', sp: 'words' }], '');
    expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/');
  });

  it('&song= opens that song\'s page over the list it is in (an app from before 12-23 opens the list alone)', () => {
    const open = vi.fn();
    const win = fakeWin('?songs=col:wtlb1&song=27009c0316ce&fbclid=x', open);
    openSharedSongs(win);
    expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }, { k: 'song', v: '27009c0316ce' }], '');
    expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/');
    openSharedSongs(fakeWin('?songs=col:wtlb1&song=%3Cscript', open));
    expect(open).toHaveBeenLastCalledWith([{ k: 'hub' }, { k: 'list', v: 'col:wtlb1' }], '');
  });

  it('waits for the songs screen\'s opener when the routes have not drawn yet', async () => {
    const win = fakeWin('?songs=words', undefined);
    openSharedSongs(win);
    const open = vi.fn();
    win.__openSongs = open;
    await vi.waitFor(() => { expect(open).toHaveBeenCalledWith([{ k: 'hub' }, { k: 'list', v: 'set:words' }], ''); });
  });

  it('under the opening page: it goes once the songs are open; a link cut short says so and opens Songs on a tap', async () => {
    const cover = () => { const o = { kind: 'songs', after: [], el: document.createElement('div'), say: (t, b, fn) => { const d = document.createElement('div'); d.append(t); const btn = document.createElement('button'); btn.textContent = b; btn.onclick = fn; d.append(btn); o.el.replaceChildren(d); }, close: () => { o.el = null; o.after.splice(0).forEach((f) => f()); } }; return o; };
    for (const q of ['?songs=words', '?songs=bad%20key!']) {
      const o = cover(); const open = vi.fn();
      const win = { ...fakeWin(q, open), document, __votOpening: o, requestAnimationFrame: (f) => setTimeout(f, 0) };
      openSharedSongs(win);
      if (q.includes('bad')) {
        expect(open).not.toHaveBeenCalled();
        expect(o.el.textContent).toContain('Couldn’t find the songs this link points to.');
        o.el.querySelector('button').click();
        expect(open).toHaveBeenCalledWith([{ k: 'hub' }], '');
      }
      await vi.waitFor(() => { expect(o.el).toBeNull(); });
      expect(win.history.replaceState).toHaveBeenCalledTimes(1);
      expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', undefined);   // the address stays, marked as opened
    }
  });

  it('an address with no playlist opens nothing', () => {
    const open = vi.fn();
    expect(openSharedSongs(fakeWin('?songs=bad%20key!', open))).toBe('');
    expect(open).not.toHaveBeenCalled();
  });
});

describe('?garden= and ?plan=', () => {
  it('each opens by its own door, once, and leaves the address plain', () => {
    const win = { ...fakeWin('?garden=9&fbclid=x'), requestAnimationFrame: (f) => f(), __openGarden: vi.fn(() => true), __openPlan: vi.fn(() => true) };
    openSharedPlace(win);
    expect(win.__openGarden).toHaveBeenCalledWith('9');
    expect(win.history.replaceState).toHaveBeenCalledWith({ s: 1 }, '', '/app/');
    win.location.search = '?plan=volumes:20m';
    openSharedPlace(win);
    expect(win.__openPlan).toHaveBeenCalledWith('volumes:20m');
    expect(win.__openGarden).toHaveBeenCalledTimes(1);
    win.location.search = '?songs=words';
    openSharedPlace(win);
    expect(win.history.replaceState).toHaveBeenCalledTimes(2);
  });

  it('?page= opens the app’s other pages by their own door', () => {
    const doors = { requestAnimationFrame: (/** @type {any} */ f) => f(), __openPage: vi.fn(() => true), __openGarden: vi.fn(() => true) };
    for (const ask of ['?page=settings', '?page=john', '?p=letter:the-wide-path:0&page=the-wide-path']) openSharedPlace({ ...fakeWin(ask), ...doors });
    expect(doors.__openPage.mock.calls, 'a passage’s page is use-shared-passage-link’s').toEqual([['settings'], ['john']]);
    expect(doors.__openGarden).not.toHaveBeenCalled();
  });

  it('a name no page has is said, however it is written', () => {
    for (const name of ['no-such-page', '%E2%80%99', 'Do_This%2C']) {
      const say = vi.fn();
      openSharedPlace({ ...fakeWin('?page=' + name), __openPage: () => false, __votOpening: { el: {}, kind: 'page', after: [], say, close: vi.fn() } });
      expect(say.mock.calls[0].slice(0, 2), name).toEqual(['Couldn’t find what this link points to. Part of the link may be missing.', 'Open VOTReader']);
    }
  });

  it('what the app does not have is said, with a way into the app', () => {
    const say = vi.fn(), close = vi.fn();
    openSharedPlace({ ...fakeWin('?garden=900'), __openGarden: () => false, __votOpening: { el: {}, kind: 'garden', after: [], say, close } });
    expect(say.mock.calls[0].slice(0, 2)).toEqual(['Couldn’t find what this link points to. Part of the link may be missing.', 'Open VOTReader']);
    say.mock.calls[0][2]();
    expect(close).toHaveBeenCalled();
  });
});

describe('?songs= — junk addresses and giving up', () => {
  it('empty and non-string keys name nothing; a throwing parser names nothing', () => {
    expect(sharedSongsKey('?songs=')).toBe('');
    expect(sharedSongsKey(7)).toBe('');
    expect(sharedSongsKey(null)).toBe('');
    vi.stubGlobal('URLSearchParams', class { constructor() { throw new Error('no parser'); } });
    try { expect(sharedSongsKey('?songs=words')).toBe(''); } finally { vi.unstubAllGlobals(); }
  });

  it('no location opens nothing', () => {
    expect(openSharedSongs({ location: null })).toBe('');
    expect(openSharedSongs({})).toBe('');
  });

  it('an address that cannot be rewritten still opens the playlist', () => {
    const open = vi.fn();
    const bad = fakeWin('?songs=words', open);
    bad.location.href = 'not a url';
    expect(openSharedSongs(bad)).toBe('words');
    expect(open).toHaveBeenCalledTimes(1);
    const open2 = vi.fn();
    const throwing = fakeWin('?songs=words', open2);
    throwing.history.replaceState = vi.fn(() => { throw new Error('denied'); });
    expect(openSharedSongs(throwing)).toBe('words');
    expect(open2).toHaveBeenCalledTimes(1);
  });

  it('gives up quietly when the opener never arrives', () => {
    /** @type {any[]} */
    const queued = [];
    const win = fakeWin('?songs=words', undefined);
    win.setTimeout = (/** @type {any} */ fn) => { queued.push(fn); return queued.length; };
    expect(openSharedSongs(win)).toBe('words');
    while (queued.length) queued.shift()();
    expect(win.__openSongs).toBeUndefined();
  });

  it('the boot hook runs the opener once on mount', () => {
    const g = /** @type {any} */ (globalThis);
    const seen = [];
    g.React = { useEffect: (/** @type {any} */ fn, /** @type {any} */ deps) => { seen.push(deps); fn(); } };
    try {
      useSharedSongsLink();
      expect(seen).toEqual([[]]);
    } finally { delete g.React; }
  });
});
