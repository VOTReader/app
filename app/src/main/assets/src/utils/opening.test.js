// @ts-nocheck — runs index.html's own script over a small page
/* The page over the app while a link's words are on their way (newcomer, 12-22): index.html lays it, utils/opening.js
   takes it away when the app stands on the words, or says in its place why it cannot. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  askedFor, openingUp, whenOpened, whenLineFree, landOpening, failOpening, closeOpening, settleAddress, placeTyped, plainAddress, linkAgain, leaveAddress,
} from './opening.js';
import { scrollBehavior } from './reduced-motion.js';

const HTML = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../index.html'), 'utf8');
const SCRIPT = HTML.split('<script>').slice(1).map((s) => s.split('</script>')[0]).find((s) => s.includes('window.__votOpening = {'));
const HEAD = HTML.split('<script>').slice(1).map((s) => s.split('</script>')[0]).find((s) => s.includes('window.__votFirst = {'));
const ROOT = HTML.slice(HTML.indexOf('<div id="root"'), HTML.indexOf('</div></div></div>', HTML.indexOf('<div id="root"')) + 18);
const frames = (n) => { let p = Promise.resolve(); for (let i = 0; i < n; i++) p = p.then(() => new Promise((r) => requestAnimationFrame(() => r()))); return p; };
const real = window.location.pathname;

function open(search) {
  document.body.innerHTML = ROOT;
  window.history.replaceState(null, '', '/app/' + search);
  new Function(SCRIPT)();
}
beforeEach(() => { delete window.__votOpening; });
afterEach(() => { closeOpening(); delete window.__votOpening; window.history.replaceState(null, '', real); });

describe('index.html: a link somebody sent opens under one page', () => {
  it('lays the splash over the app for a passage and for a set of songs, the app under it out of reach', () => {
    for (const q of ['?p=letter%3Athe-wide-path%3A3', '?utm=x&songs=col:one']) {
      open(q);
      expect(openingUp()).toBe(true);
      expect(document.querySelector('#opening .hydration-loading-text').textContent).toBe('VOTReader');
      expect(document.getElementById('root').inert).toBe(true);
      closeOpening();
      expect(document.getElementById('opening')).toBeNull();
      expect(document.getElementById('root').inert).toBe(false);
    }
  });

  it('is not there for the plain address, nor for an empty link', () => {
    for (const q of ['', '?p=', '?xp=letter:a:1', '?nostats=1']) { open(q); expect(openingUp(), q).toBe(false); }
  });

  it('knows which kind of link it is up for', () => {
    open('?songs=words');
    expect(openingUp(window, 'songs')).toBe(true);
    expect(openingUp(window, 'p')).toBe(false);
  });
});

describe('utils/opening.js: the app\'s side', () => {
  it('without the page everything is as it was: nothing waits, nothing fails', () => {
    const fn = vi.fn();
    whenOpened(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(failOpening({ text: 'x', button: 'y', onTap: fn })).toBe(false);
    landOpening(); closeOpening();
    expect(openingUp()).toBe(false);
    expect(scrollBehavior()).toBe('smooth');
  });

  it('what fetches a lot waits for the letters on a page no worker serves, and only there (12-23)', async () => {
    const page = (over) => ({ navigator: { serviceWorker: { controller: null } }, document: { readyState: 'complete' }, addEventListener: vi.fn(),
      __votCorpus: { loaded: false, error: false }, __loadVotCorpus: vi.fn(() => Promise.resolve()), ...over });
    const nothingToWaitFor = {
      'a worker serves it': page({ navigator: { serviceWorker: { controller: {} } } }),
      'the letters are here': page({ __votCorpus: { loaded: true } }),
      'they would not come': page({ __votCorpus: { loaded: false, error: true } }),
      'the phone app': page({ PlatformBridge: { isAndroid: true } }),
    };
    for (const [why, win] of Object.entries(nothingToWaitFor)) {
      const fn = vi.fn();
      whenLineFree(fn, win);
      expect(fn, why).toHaveBeenCalledTimes(1);
      expect(win.__loadVotCorpus, why).not.toHaveBeenCalled();
    }
    for (const answer of [() => Promise.resolve(), () => Promise.reject(new Error('gone'))]) {
      const win = page({ __loadVotCorpus: vi.fn(answer), navigator: {} });   // a browser with no workers at all waits too
      const fn = vi.fn();
      whenLineFree(fn, win);
      expect(fn).not.toHaveBeenCalled();
      await new Promise((r) => setTimeout(r, 0));
      expect(fn).toHaveBeenCalledTimes(1);
    }
    const early = page({ document: { readyState: 'loading' } });
    whenLineFree(vi.fn(), early);
    expect(early.__loadVotCorpus, 'the app itself comes first').not.toHaveBeenCalled();
    early.addEventListener.mock.calls.find((c) => c[0] === 'load')[1]();
    expect(early.__loadVotCorpus).toHaveBeenCalledTimes(1);
  });

  it('what fetches a lot waits for a recording he asked for, worker or not (12-24)', () => {
    vi.useFakeTimers();
    try {
      for (const sw of [{ controller: {} }, { controller: null }]) {
        let coming = true;
        const win = { navigator: { serviceWorker: sw }, document: { readyState: 'complete' }, __votCorpus: { loaded: true }, AudioPlayer: { needsLine: () => coming } };
        const fn = vi.fn();
        whenLineFree(fn, win);
        vi.advanceTimersByTime(60000);
        expect(fn).not.toHaveBeenCalled();
        coming = false;
        vi.advanceTimersByTime(500);
        expect(fn).toHaveBeenCalledTimes(1);
      }
    } finally { vi.useRealTimers(); }
  });

  it('goes when the app has announced its landing, and not before; who waited for it is told once', async () => {
    open('?p=bible%3Ajohn%3A3%3A16');
    const fn = vi.fn();
    whenOpened(fn);
    expect(scrollBehavior()).toBe('instant');       // nobody sees the way there
    landOpening();
    await frames(4);
    expect(openingUp()).toBe(true);
    const col = document.createElement('div');
    document.getElementById('root').appendChild(col);
    col.dispatchEvent(new Event('vot:landing'));    // it does not bubble
    await new Promise((r) => setTimeout(r, 60));
    await frames(4);
    expect(openingUp()).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('the address keeps naming the words while he is on their page, marked as opened; a reload then goes where he was', () => {
    open('?p=bible%3Ajohn%3A3%3A16&x=1');
    settleAddress();
    expect(history.state, 'not opened yet: a reload asks for the words again').toBeNull();
    closeOpening();
    expect(window.location.search).toBe('?p=bible%3Ajohn%3A3%3A16&x=1');   // "Open in Chrome" from a chat's own browser hands this on
    expect(history.state).toEqual({});
    expect(plainAddress()).toBe('/app/');
    new Function(HEAD)();
    expect(window.location.pathname + window.location.search).toBe('/app/');
    expect(window.__votFirst).toBeUndefined();
  });

  it('the app\u2019s own reload, after his library came back, opens the words again: before they were there, and after', () => {
    for (const early of [true, false]) {
      open('?p=bible%3Ajohn%3A3%3A16');
      settleAddress();
      if (early) linkAgain();
      closeOpening();
      if (!early) linkAgain();
      expect(history.state, String(early)).toBeNull();
      new Function(HEAD)();
      expect(window.location.search, String(early)).toBe('?p=bible%3Ajohn%3A3%3A16');
      delete window.__votOpening;
    }
  });

  it('that reload keeps a page’s own address and its mark, so it is that page loaded again; one that is not to come back here leaves it', () => {
    window.history.replaceState({ n: 3 }, '', '/app/john-3#16');
    linkAgain();
    expect([window.location.pathname + window.location.hash, history.state]).toEqual(['/app/john-3#16', { n: 3 }]);
    window.history.replaceState(null, '', '/app/john-3#16'); window.__votAsk = '?page=john-3#16';   // asked for, and not open yet
    linkAgain();
    expect(history.state).toBeNull();
    delete window.__votAsk;
    window.history.replaceState({ n: 3 }, '', '/app/john-3?p=bible:john:3:16#16');
    leaveAddress();
    expect([window.location.pathname + window.location.search + window.location.hash, history.state]).toEqual(['/app/', { n: 3 }]);
  });

  // 12-27: it came with the state of the page it replaces, so it was taken for a reload: he stood where he had read to, not at the link's words.
  it('the same link tapped again while he is still on its page opens its words; a reload and a tab brought back do not', () => {
    for (const [type, search] of [['replace', '?p=bible%3Ajohn%3A3%3A16'], ['reload', ''], ['traverse', '']]) {
      window.history.replaceState({}, '', '/app/?p=bible%3Ajohn%3A3%3A16');
      vi.stubGlobal('navigation', { activation: { navigationType: type } });
      new Function(HEAD)();
      expect(window.location.search, type).toBe(search);
    }
    vi.unstubAllGlobals();
    delete window.__votFirst;
  });

  // 12-31, src/utils/page-names.js
  it('a page’s own address stays as it is: opened, it asks for that page; loaded again, it says which page it was', () => {
    const at = (/** @type {string} */ address, /** @type {any} */ state) => {
      delete window.__votPage; delete window.__votAsk;
      window.history.replaceState(state, '', address);
      new Function(HEAD)();
      return [window.location.pathname + window.location.search + window.location.hash, askedFor(), window.__votPage];
    };
    expect(at('/app/the-wide-path#3', null)).toEqual(['/app/the-wide-path#3', '?page=the-wide-path#3', undefined]);
    expect(at('/app/The_Wide_Path?fbclid=x', null)).toEqual(['/app/The_Wide_Path?fbclid=x', '?page=The_Wide_Path', undefined]);
    const words = '/app/the-wide-path?p=letter:the-wide-path:3&r=1-a-b';
    expect(at(words, null), 'a link’s words go before the page’s name').toEqual([words, '?p=letter:the-wide-path:3&r=1-a-b', undefined]);
    expect(at('/app/the-wide-path#3', { n: 2 })).toEqual(['/app/the-wide-path#3', '', 'the-wide-path#3']);
    expect(window.history.state).toEqual({ n: 2 });
    expect(at('/app/songs?songs=words', { n: 2 })).toEqual(['/app/songs', '', 'songs']);
    expect(at(words, { n: 2 })).toEqual(['/app/the-wide-path', '', 'the-wide-path']);
    for (const own of ['/app/', '/app/index.html', '/app/index.html?x=1']) for (const state of [null, { n: 1 }]) expect(at(own, state)).toEqual([own, own.includes('?') ? '?x=1' : '', undefined]);
    delete window.__votPage; delete window.__votAsk; delete window.__votFirst;
  });

  it('the page over the app is there for a page’s name as for a link', () => {
    window.__votAsk = '?page=john-3#16';
    open('');
    expect(openingUp()).toBe(true);
    delete window.__votAsk;
  });

  it('a place changed by hand after the "#" is that place asked for, in a document of its own; an entry of the app’s is a Back', () => {
    const win = (/** @type {string} */ pathname, /** @type {string} */ hash) => ({ location: { pathname, hash, href: 'https://votreader.github.io' + pathname + hash, replace: vi.fn() } });
    const john = win('/app/john-3', '#17');
    expect(placeTyped(john, null)).toBe(true);
    expect(john.location.replace).toHaveBeenCalledWith('/app/?page=john-3#17');
    const home = win('/app/', '#x');
    expect(placeTyped(home, null), 'no page of its own: nothing to ask for, and no Back either').toBe(true);
    expect(home.location.replace).not.toHaveBeenCalled();
    for (const [hash, state] of [['#17', { n: 3 }], ['', null]]) {
      const w = win('/app/john-3', /** @type {string} */ (hash));
      expect(placeTyped(w, state)).toBe(false);
      expect(w.location.replace).not.toHaveBeenCalled();
    }
  });

  it('a page as a whole announces no landing: the page over the app goes as soon as it is drawn', async () => {
    open('?page=john-3');
    landOpening(window, true);
    await frames(4);
    expect(openingUp()).toBe(false);
  });

  it('with no page over the app the address is plain at once', () => {
    window.history.replaceState(null, '', '/app/?songs=words#a');
    settleAddress();
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/app/');
  });

  it('says what went wrong in its place, with one button; trying again puts the splash back', () => {
    open('?p=bible%3Ajohn%3A3%3A16');
    const again = vi.fn();
    expect(failOpening({ text: 'Couldn’t load these words. Check your connection.', button: 'Try again', onTap: again })).toBe(true);
    const box = document.querySelector('#opening .boot-failed');
    expect(box.getAttribute('role')).toBe('alert');
    expect(box.textContent).toContain('Couldn’t load these words.');
    expect(box.querySelectorAll('button')).toHaveLength(1);
    box.querySelector('button').click();
    expect(again).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#opening .boot-failed')).toBeNull();
    expect(document.querySelector('#opening .hydration-loading')).not.toBeNull();
  });
});
