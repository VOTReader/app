// @ts-nocheck — runs index.html's own script over a small page
/* The page over the app while a link's words are on their way (newcomer, 12-22): index.html lays it, utils/opening.js
   takes it away when the app stands on the words, or says in its place why it cannot. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openingUp, whenOpened, whenLineFree, landOpening, failOpening, closeOpening, settleAddress, plainAddress, linkAgain } from './opening.js';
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
beforeEach(() => { delete window.__votOpening; vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 0)); });   // a screen that is never slow
afterEach(() => { vi.unstubAllGlobals(); closeOpening(); delete window.__votOpening; window.history.replaceState(null, '', real); });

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
});

describe('utils/opening.js: the app\'s side', () => {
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

  // Corbin 2027-01-01. A link opened in a tab in the back keeps its cover until he looks (nothing is drawn there): the worker was never asked for, and days later the tab had no app.
  it('in a tab in the back nothing waits for the cover, and it is done once', async () => {
    open('?p=bible%3Ajohn%3A3%3A16');
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    window.__votCorpus = { loaded: true };
    try {
      const fn = vi.fn();
      whenLineFree(fn);
      expect(fn, 'he waits for the words').not.toHaveBeenCalled();
      seen.mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      expect(openingUp()).toBe(true);
      expect(fn).toHaveBeenCalledTimes(1);
      closeOpening();
      await new Promise((r) => setTimeout(r, 300));
      document.dispatchEvent(new Event('visibilitychange'));
      expect(fn).toHaveBeenCalledTimes(1);
      const there = vi.fn();
      open('?p=bible%3Ajohn%3A3%3A16');
      whenLineFree(there);
      expect(there, 'opened in the back').toHaveBeenCalledTimes(1);
    } finally { seen.mockRestore(); delete window.__votCorpus; }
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
    await vi.waitFor(() => expect(openingUp()).toBe(false));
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

  // Corbin 2027-01-01. Safari forgets an entry's state once it was ended: his own tab came back as somebody's link, a gold line beside the verse he had been near.
  it('a tab Safari gives back without its state is the page he left, and no link; another address is one', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get'), safari = 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Version/26.5 Safari/604.1', chrome = 'Mozilla/5.0 AppleWebKit/537.36 Chrome/159 Safari/537.36';
    localStorage.setItem('vot-at', 'john-3#15');
    try {
      for (const [agent, at, page, ask] of [[safari, 'john-3#15', 'john-3#15', undefined], [safari, 'john-3#16', undefined, '?page=john-3#16'], [chrome, 'john-3#15', undefined, '?page=john-3#15']]) {
        ua.mockReturnValue(agent); delete window.__votPage; delete window.__votAsk;
        window.history.replaceState(null, '', '/app/' + at);
        new Function(HEAD)();
        expect([window.__votPage, window.__votAsk], agent.slice(12, 30) + at).toEqual([page, ask]);
      }
    } finally { ua.mockRestore(); localStorage.removeItem('vot-at'); delete window.__votPage; delete window.__votAsk; }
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
