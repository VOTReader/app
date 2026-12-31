/* Opening a shared passage at boot (A8, 2026-09-22): read ?p=, take it off the
   address so a reload or Back cannot replay it, wait for the corpus that knows
   the key, and hand navigateToLink a silent jump. A key that names nothing
   leaves the reader where the app restored them. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { openSharedPassage, installSharedPassageHook, useSharedPassageLink, _resetSharedPassagePark } from './use-shared-passage-link.js';
import { appWillBeReplaced } from '../components/HydrationGate.jsx';
import { StateStore } from '../stores/state-store.js';
import { buildSourceEndpoint } from '../utils/nav-index.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../components/HydrationGate.jsx', () => ({ appWillBeReplaced: vi.fn(() => false) }));
vi.mock('../utils/toast.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get showToast() { return /** @type {any} */ (globalThis).showToast; } }; });

/** @type {any} */ (globalThis).buildSourceEndpoint = buildSourceEndpoint;   // bundle-d's global

function fakeWin(search, extra) {
  const replaced = [];
  const win = {
    location: { search, href: 'https://votreader.github.io/app/' + search + '#top' },
    history: { state: { s: 1 }, replaceState: (st, _t, url) => replaced.push({ st, url }) },
    ...extra,
  };
  return { win, replaced };
}
const JOHN = { john: { id: 'john', title: 'John', chapters: [{ num: 1 }, { num: 2 }, { num: 3 }] } };
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  delete /** @type {any} */ (globalThis).BOOKS;
  delete /** @type {any} */ (globalThis).findEntryContext;
  _resetSharedPassagePark();
});

describe('openSharedPassage', () => {
  it('opens a shared verse at that verse, silently, and takes ?p= off the address', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn();
    const { win, replaced } = fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() });
    expect(openSharedPassage(win, nav)).toBe('bible:john:3:16');
    expect(replaced).toEqual([{ st: { s: 1 }, url: '/app/' }]);
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    const [ep, meta] = nav.mock.calls[0];
    expect(ep).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16, key: 'bible:john:3:16' });
    expect(meta).toEqual({ silent: true });         // no name of its own: the arrow names the page he was on
  });

  // 12-31: the page's own name comes there next (use-page-address.js), so nothing of the link stays, nor what a messenger added
  it('leaves the app’s own address behind, whatever came with the link', () => {
    const { win, replaced } = fakeWin('?utm=x&p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() });
    openSharedPassage(win, vi.fn());
    expect(replaced[0].url).toBe('/app/');
  });

  it('&page= is the page as a whole (its own address): where he left off or at its top, no verse of it marked', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn();
    openSharedPassage(fakeWin('?p=bible:john:3:1&page=john-3', { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
    await flush();
    expect(nav.mock.calls[0][0]).toMatchObject({ bookId: 'john', chapter: 3, verse: null, key: 'bible:john:3' });
  });

  it('&web= opens the verse’s card on the Scripture Web, or its chapter’s; with no web there the verse itself (share)', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn(), web = vi.fn(() => true);
    const go = async (more, extra) => { openSharedPassage(fakeWin('?p=bible:john:3:16' + more, { __loadBibleCorpus: () => Promise.resolve(), requestAnimationFrame: (f) => f(), ...extra }).win, nav); await flush(); };
    await go('&web=verse', { __openScriptureWeb: web });
    expect(web).toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16 } });
    await go('&web=chapter&fbclid=x', { __openScriptureWeb: web });
    expect(web).toHaveBeenLastCalledWith({ book: 'john', chapter: 3 });
    await go('&web=verses:3', { __openScriptureWeb: web });
    expect(web, 'a passage: from that verse on').toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } });
    web.mockClear();
    await go('&web=verses%3A3&utm_source=x', { __openScriptureWeb: web });
    expect(web, 'an address written anew on its way has its colons as %3A').toHaveBeenLastCalledWith({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } });
    expect(nav).not.toHaveBeenCalled();
    await go('&web=verse', {});
    await go('', { __openScriptureWeb: web });
    expect(nav).toHaveBeenCalledTimes(2);
    expect(web).toHaveBeenCalledTimes(1);
  });

  it('ignores a verse in a book or chapter the Bible does not have', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn();
    openSharedPassage(fakeWin('?p=bible%3Anotabook%3A1%3A1', { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
    openSharedPassage(fakeWin('?p=bible%3Ajohn%3A99%3A1', { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
    await flush();
    expect(nav).not.toHaveBeenCalled();
  });

  it('waits for the letters before it opens a letter, and opens it on its block', async () => {
    let release;
    const loaded = new Promise((r) => { release = r; });
    const nav = vi.fn();
    /** @type {any} */ (globalThis).findEntryContext = () => null;
    openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3', { __loadVotCorpus: () => loaded }).win, nav);
    await flush();
    expect(nav).not.toHaveBeenCalled();
    /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'the-wide-path'
      ? { kind: 'letter', screen: 'vot-one-letter', collection: 'one', title: 'The Wide Path' } : null);
    release();
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav.mock.calls[0][0]).toMatchObject({ type: 'letter', letterId: 'the-wide-path', screen: 'vot-one-letter', key: 'letter:the-wide-path:3' });
  });

  it('asks for one flash on a shared letter passage, never on a verse (it flashes by its anchor) (U07.6)', async () => {
    const slots = new Map();
    const navHandoff = { set: (k, v) => slots.set(k, v) };
    /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'the-wide-path'
      ? { kind: 'letter', screen: 'vot-one-letter', collection: 'one', title: 'The Wide Path' } : null);
    openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3', { __loadVotCorpus: () => Promise.resolve(), navHandoff }).win, vi.fn());
    await flush();
    expect(slots.get('pendingScrollFlash')).toBe('letter:the-wide-path:3');
    slots.clear();
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve(), navHandoff }).win, vi.fn());
    await flush();
    expect(slots.has('pendingScrollFlash')).toBe(false);
  });

  it('hands the words picked in a letter to the landing, which lights them', async () => {
    const slots = new Map();
    const navHandoff = { set: (k, v) => slots.set(k, v) };
    /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'the-wide-path'
      ? { kind: 'letter', screen: 'vot-one-letter', collection: 'one', title: 'The Wide Path' } : null);
    openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3&r=10-7-a1b2', { __loadVotCorpus: () => Promise.resolve(), navHandoff }).win, vi.fn());
    await flush();
    expect(slots.get('pendingScrollFlash')).toBe('letter:the-wide-path:3');
    expect(slots.get('pendingScrollRange')).toEqual({ start: 10, letters: 7, sums: ['a1b2'] });
  });

  it('the words picked in a chapter go with its verse, and the Bible they are of; one this app does not know is left out', async () => {
    const g = /** @type {any} */ (globalThis), had = g.TRANSLATION_OPTIONS;
    g.BOOKS = JOHN;
    g.TRANSLATION_OPTIONS = [{ id: 'nkjv' }, { id: 'bsb' }];
    const opened = async (/** @type {string} */ more) => {
      const nav = vi.fn();
      openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16' + more, { __loadBibleCorpus: () => Promise.resolve() }).win, nav);
      await flush();
      return nav.mock.calls[0][0];
    };
    const key = 'bible:john:3:16', endKey = 'bible:john:3:18';
    try {
      expect(await opened('&r=4-9-a1-b2&e=' + endKey)).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16, verseEnd: 18, sent: { key, start: 4, letters: 9, sums: ['a1', 'b2'], endKey, ed: 'nkjv' } });
      expect((await opened('&r=4-9-a1&t=bsb')).sent).toEqual({ key, start: 4, letters: 9, sums: ['a1'], ed: 'bsb' });
      for (const none of ['', '&r=4-9-a1&t=later']) expect((await opened(none)).sent, none).toBeUndefined();
    } finally { g.TRANSLATION_OPTIONS = had; }
  });

  /* n6-01: a Bible or Letter Study chapter reads as LetterView, so it shares as
     letter:<chapterId>:<n>. findEntryContext knows study chapters only once the
     studies are loaded, which a fresh recipient's boot never did: the link
     opened nothing. */
  it('(n6-01) opens a shared study chapter once the studies are loaded, not just the Volumes', async () => {
    const nav = vi.fn();
    let studiesIn = false;
    let releaseStudies;
    const studies = new Promise((r) => { releaseStudies = () => { studiesIn = true; r(undefined); }; });
    /** @type {any} */ (globalThis).findEntryContext = (id) => (studiesIn && id === 'lamb-of-god-ch1'
      ? { kind: 'study-letter', screen: 'bible-study-chapter', collection: 'Bible Studies', title: 'The Lamb of God', studyId: 'lamb-of-god', studyChapterId: 'lamb-of-god-ch1' }
      : null);
    openSharedPassage(fakeWin('?p=letter%3Alamb-of-god-ch1%3A3', {
      __loadVotCorpus: () => Promise.resolve(),
      loadBibleStudies: () => studies,
    }).win, nav);
    await flush();
    expect(nav, 'waits for the studies').not.toHaveBeenCalled();
    releaseStudies();
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav.mock.calls[0][0]).toMatchObject({ type: 'study-letter', screen: 'bible-study-chapter', studyChapterId: 'lamb-of-god-ch1', key: 'letter:lamb-of-god-ch1:3' });
  });

  /* n6-03: a first-time visitor's first screen is the About welcome, and the jump
     waited silently for the corpus: the passage replaced About seconds later
     with nothing said. It now says so at once, and says so when it cannot open. */
  it('(n6-03) says it is opening the shared passage at once, and says so when it cannot', async () => {
    const toasts = [];
    const showToast = (o) => toasts.push(o.text);
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn();
    let release;
    const corpus = new Promise((r) => { release = r; });
    openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => corpus, showToast }).win, nav);
    expect(toasts).toEqual(['Opening the shared words…']);
    release();
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(toasts).toHaveLength(1);

    toasts.length = 0;
    openSharedPassage(fakeWin('?p=bible%3Ajohn%3A30%3A1', { __loadBibleCorpus: () => Promise.resolve(), showToast }).win, vi.fn());
    await flush();
    expect(toasts).toEqual(['Opening the shared words…', 'Couldn’t find the words this link points to.']);
  });

  /* newcomer, 12-22: every link to a letter waited for the Bible studies too (975 KB: 9 s on a slow line). */
  it('opens a letter as soon as the letters are in, and never asks for the studies', async () => {
    const nav = vi.fn();
    const studies = vi.fn(() => new Promise(() => {}));
    /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'the-wide-path'
      ? { kind: 'letter', screen: 'vot-one-letter', collection: 'one', title: 'The Wide Path' } : null);
    openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3', { __loadVotCorpus: () => Promise.resolve(), loadBibleStudies: studies }).win, nav);
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(studies).not.toHaveBeenCalled();
  });

  /* 12-27: a link cut short or misspelled waited for the studies all the same, and where they did not come it said "Couldn’t load". */
  it('a letter that is not there is said at once: only a study’s part waits for the studies', async () => {
    const toasts = [], studies = vi.fn(() => new Promise(() => {}));
    /** @type {any} */ (globalThis).findEntryContext = () => null;
    openSharedPassage(fakeWin('?p=letter%3Athe-wide-pa%3A3', { __loadVotCorpus: () => Promise.resolve(), loadBibleStudies: studies, showToast: (o) => toasts.push(o.text) }).win, vi.fn());
    await flush();
    expect([studies.mock.calls.length, toasts[1]]).toEqual([0, 'Couldn’t find the words this link points to.']);
  });

  it('says it could not load them, not that they are not there, when the connection fails', async () => {
    const toasts = [];
    const nav = vi.fn();
    openSharedPassage(fakeWin('?p=letter%3Athe-wide-path%3A3', { __loadVotCorpus: () => Promise.reject(new Error('offline')), showToast: (o) => toasts.push(o.text) }).win, nav);
    await flush();
    expect(nav).not.toHaveBeenCalled();
    expect(toasts[1]).toMatch(/^Couldn’t load these words\./);
  });

  it('and so when it is the studies that did not come: the link may well be whole, and Try again opens it', async () => {
    const nav = vi.fn(), o = cover();
    let comes = false;
    /** @type {any} */ (globalThis).findEntryContext = (id) => (comes && id === 'lamb-of-god-ch1'
      ? { kind: 'study-letter', screen: 'bible-study-chapter', collection: 'The Lamb of God', title: 'One', studyId: 'lamb-of-god', studyChapterId: id } : null);
    const { win } = winOf('?p=letter%3Alamb-of-god-ch1%3A3', null, { __votOpening: o, __loadVotCorpus: () => Promise.resolve(), loadBibleStudies: () => Promise.resolve(comes) });
    openSharedPassage(win, nav);
    await flush();
    expect(o.el.textContent).toBe('Couldn’t load these words. Check your connection.Try again');
    comes = true;
    o.el.querySelector('button').click();
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav.mock.calls[0][0]).toMatchObject({ screen: 'bible-study-chapter', key: 'letter:lamb-of-god-ch1:3' });
  });

  it('and where they do not come the second time either, the page has a way into the app', async () => {
    const nav = vi.fn(), o = cover();
    /** @type {any} */ (globalThis).findEntryContext = () => null;
    const { win } = winOf('?p=letter%3Alamb-of-god-ch1%3A3', null, { __votOpening: o, __loadVotCorpus: () => Promise.resolve(), loadBibleStudies: () => Promise.resolve(false) });
    openSharedPassage(win, nav);
    await flush();
    o.el.querySelector('button').click();
    await flush();
    expect(o.el.textContent).toBe('Couldn’t load these words. Check your connection.Open VOTReader');
    o.el.querySelector('button').click();
    expect([o.el, nav.mock.calls.length]).toEqual([null, 0]);
  });

  /* 2026-12-27, on a 1.5 Mbit/s line: his first words came at 1.7 s, "Loading…" took their place at 14 s, and the answer then opened at
     the link's line, not at the one he had read on to. */
  it('under the opening page: a link to an answer waits for the answers too; the app already open says on the page that it is loading', async () => {
    /** @type {any} */ (globalThis).findEntryContext = (id) => (id === 'regarding-pride' ? { kind: 'wtlb', screen: 'answers-entry', title: 'Regarding Pride', id } : { kind: 'wtlb', screen: 'wtlb-one-entry', title: 'Humble', id });
    const nav = vi.fn();
    let come = () => {};
    const answers = vi.fn(() => new Promise((r) => { come = () => r(undefined); }));
    const open = (id, o) => openSharedPassage(winOf('?p=wtlb%3A' + id + '%3A4', null, { __votOpening: o, __loadVotCorpus: () => Promise.resolve(), __loadAnswersCorpus: answers }).win, nav);
    open('regarding-pride', cover());
    await flush();
    expect(nav, 'waits for the answers').not.toHaveBeenCalled();
    come();
    await flush();
    expect(nav.mock.calls[0][0]).toMatchObject({ screen: 'answers-entry', key: 'wtlb:regarding-pride:4' });
    open('humble', cover());
    await flush();
    expect([nav.mock.calls.length, answers.mock.calls.length], 'a Words to Live By letter does not').toEqual([2, 1]);
    vi.stubGlobal('showToast', vi.fn());
    open('regarding-pride', null);
    await flush();
    expect([nav.mock.calls.length, answers.mock.calls.length]).toEqual([3, 1]);
    vi.unstubAllGlobals();
  });

  it('and where the answers do not come: Try again asks for them anew, and then there is a way into the app, to the answer\'s own page and its Try again', async () => {
    /** @type {any} */ (globalThis).findEntryContext = (id) => ({ kind: 'wtlb', screen: 'answers-entry', title: 'Regarding Pride', id });
    const nav = vi.fn(), o = cover(), answers = vi.fn(() => Promise.reject(new Error('offline')));
    openSharedPassage(winOf('?p=wtlb%3Aregarding-pride%3A4', null, { __votOpening: o, __loadVotCorpus: () => Promise.resolve(), __loadAnswersCorpus: answers }).win, nav);
    await flush();
    expect(o.el.textContent).toBe('Couldn’t load these words. Check your connection.Try again');
    o.el.querySelector('button').click();
    await flush();
    expect(answers).toHaveBeenLastCalledWith(true);
    expect(o.el.textContent).toBe('Couldn’t load these words. Check your connection.Open VOTReader');
    expect(nav).not.toHaveBeenCalled();
    o.el.querySelector('button').click();   // it opened the Welcome page: the words were gone, and nothing named them any more
    expect(nav).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ screen: 'answers-entry', key: 'wtlb:regarding-pride:4' }), { silent: true });
    await vi.waitFor(() => expect(o.el).toBeNull());
  });

  /* The page index.html lays over the app for a link (utils/opening.js). */
  const cover = () => { const o = { kind: 'p', after: [], el: document.createElement('div'), words: null, moved: 0, say: (t, b, fn) => { const d = document.createElement('div'); d.append(t); const btn = document.createElement('button'); btn.textContent = b; btn.onclick = fn; d.append(btn); o.el.replaceChildren(d); }, close: () => { o.el = null; o.after.splice(0).forEach((f) => f()); } }; return o; };
  const winOf = (search, load, extra) => ({ ...fakeWin(search, { __loadBibleCorpus: load, document, setTimeout, requestAnimationFrame: (f) => setTimeout(f, 0), ...extra }) });

  it('under the opening page: no toast, and the address keeps the link until the words are there', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const o = cover(); const showToast = vi.fn(); const nav = vi.fn();
    const { win, replaced } = winOf('?p=bible%3Ajohn%3A3%3A16', () => Promise.resolve(), { __votOpening: o, showToast });
    openSharedPassage(win, nav);
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
    expect(replaced).toEqual([]);
    document.dispatchEvent(new Event('vot:landing'));
    await vi.waitFor(() => expect(o.el).toBeNull(), { timeout: 5000 });   // two frames later: longer than 80 ms on a busy machine (12-25)
    expect(replaced, 'and after: marked as opened, not taken off').toEqual([{ st: { s: 1 }, url: undefined }]);
  });

  it('under the opening page: a link that names nothing, or was cut short, says so there and opens the app on a tap', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    for (const q of ['?p=bible%3Ajohn%3A30%3A1', '?p=letter%3Athe-wide']) {
      const o = cover(); const nav = vi.fn();
      const { win, replaced } = winOf(q, () => Promise.resolve(), { __votOpening: o });
      openSharedPassage(win, nav);
      await flush();
      expect(o.el.textContent, q).toContain('Couldn’t find the words this link points to.');
      o.el.querySelector('button').click();
      expect(o.el, q).toBeNull();
      expect(replaced).toHaveLength(1);
      expect(nav).not.toHaveBeenCalled();
    }
  });

  it('under the opening page: a load that failed is tried again on a tap', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const o = cover(); const nav = vi.fn();
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    openSharedPassage(winOf('?p=bible%3Ajohn%3A3%3A16', load, { __votOpening: o }).win, nav);
    await flush();
    expect(o.el.textContent).toContain('Check your connection');
    o.el.querySelector('button').click();
    await flush();
    expect(load).toHaveBeenLastCalledWith(true);
    expect(nav).toHaveBeenCalledTimes(1);
  });

  it('opens nothing for a letter the corpus does not know', async () => {
    const nav = vi.fn();
    /** @type {any} */ (globalThis).findEntryContext = () => null;
    openSharedPassage(fakeWin('?p=letter%3Anope%3A0', { __loadVotCorpus: () => Promise.resolve() }).win, nav);
    await flush();
    expect(nav).not.toHaveBeenCalled();
  });

  it('never reads the reader’s own writing from an address, and leaves such an address alone', () => {
    const nav = vi.fn();
    const { win, replaced } = fakeWin('?p=journal%3Aabc%3A0', {});
    expect(openSharedPassage(win, nav)).toBeNull();
    expect(replaced).toEqual([]);
    expect(nav).not.toHaveBeenCalled();
  });
});

/* n6-15: the installed app opens a shared link itself. At a cold start the APK
   boots index.html?p=<key> (openSharedPassage above); when the app is already
   open it asks the running page through window.__votOpenSharedPassage(key). */
describe('installSharedPassageHook (the APK, app already open)', () => {
  it('opens a key handed in by the app, and says it took it', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn();
    const { win, replaced } = fakeWin('', { __loadBibleCorpus: () => Promise.resolve() });
    installSharedPassageHook(win, nav);
    expect(typeof win.__votOpenSharedPassage).toBe('function');
    expect(win.__votOpenSharedPassage('bible:john:3:16')).toBe(true);
    expect(replaced).toEqual([]);                  // nothing on the address to take off
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(nav.mock.calls[0][0]).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16 });
    expect(nav.mock.calls[0][1]).toMatchObject({ silent: true });
  });

  it('refuses what is not a public passage key (true only when it opens something)', async () => {
    const nav = vi.fn();
    const { win } = fakeWin('', { __loadBibleCorpus: () => Promise.resolve(), __loadVotCorpus: () => Promise.resolve() });
    installSharedPassageHook(win, nav);
    expect(win.__votOpenSharedPassage('journal:abc:1')).toBe(false);
    expect(win.__votOpenSharedPassage(42)).toBe(false);
    expect(win.__votOpenSharedPassage("bible:john:3:16');x(")).toBe(false);
    await flush();
    expect(nav).not.toHaveBeenCalled();
  });
});
/* W41 (sweep 2026-10-13): on a slow start HydrationGate lets App in before every
   store has loaded and remounts it as the late ones land, putting the reader back where
   the saved record says. The first mount took ?p= off the address and opened it, so the
   link was lost with that mount. Now the key stays parked until a FINAL mount (every
   store loaded at its first render, so nothing replaces it) has made the jump. */
describe('openSharedPassage — W41: the key outlives every mount that is replaced', () => {
  afterEach(() => { vi.mocked(appWillBeReplaced).mockReset(); vi.mocked(appWillBeReplaced).mockReturnValue(false); });

  it('a replaced mount opens it, every later mount opens it again, a final mount settles it', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav1 = vi.fn();
    const a = fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() });
    expect(openSharedPassage(a.win, nav1, false)).toBe('bible:john:3:16');
    expect(a.replaced).toHaveLength(1);                 // a reload must not replay it
    await flush();
    expect(nav1).toHaveBeenCalledTimes(1);              // the stores may never load: it opens now
    const nav2 = vi.fn();                                // vot-state landed, another store has not
    expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, nav2, false)).toBe('bible:john:3:16');
    await flush();
    expect(nav2).toHaveBeenCalledTimes(1);
    const nav3 = vi.fn();                                // the last store landed: the final mount
    expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, nav3, true)).toBe('bible:john:3:16');
    await flush();
    expect(nav3).toHaveBeenCalledTimes(1);
    expect(nav3.mock.calls[0][0]).toMatchObject({ type: 'bible', bookId: 'john', chapter: 3, verse: 16 });
    expect(openSharedPassage(fakeWin('', {}).win, vi.fn(), true)).toBeNull(); // settled: nothing left to replay
  });

  it('a replaced mount whose corpus lands late never settles the key for the mount after it', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    let land;
    const slow = new Promise((r) => { land = r; });
    openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => slow }).win, vi.fn(), false);
    const nav2 = vi.fn();
    openSharedPassage(fakeWin('', { __loadBibleCorpus: () => slow }).win, nav2, false);
    land();
    await flush();
    expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, vi.fn(), true)).toBe('bible:john:3:16');
  });

  it('a final mount on a normal boot opens it once and leaves nothing parked', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const nav = vi.fn();
    openSharedPassage(fakeWin('?p=bible%3Ajohn%3A3%3A16', { __loadBibleCorpus: () => Promise.resolve() }).win, nav, true);
    await flush();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(openSharedPassage(fakeWin('', {}).win, vi.fn(), true)).toBeNull();
  });

  it('a key that opens nothing is settled by a final mount too', async () => {
    openSharedPassage(fakeWin('?p=bible%3Anotabook%3A1%3A1', { __loadBibleCorpus: () => Promise.resolve() }).win, vi.fn(), true);
    await flush();
    expect(openSharedPassage(fakeWin('', {}).win, vi.fn(), true)).toBeNull();
  });

  it('the APK hand-off to a mount that is then replaced is parked for the next one', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    const { win } = fakeWin('', { __loadBibleCorpus: () => Promise.resolve() });
    installSharedPassageHook(win, vi.fn(), false);
    expect(win.__votOpenSharedPassage('bible:john:3:16')).toBe(true);
    await flush();
    const nav2 = vi.fn();
    expect(openSharedPassage(fakeWin('', { __loadBibleCorpus: () => Promise.resolve() }).win, nav2, true)).toBe('bible:john:3:16');
    await flush();
    expect(nav2).toHaveBeenCalledTimes(1);
  });

  it('the way back is named after the page the tab was on, by the name it remembers while that page\'s text is not loaded', async () => {
    const nav = vi.fn();
    const w = /** @type {any} */ (window);
    const realLoad = w.__loadBibleCorpus;
    w.__loadBibleCorpus = () => { /** @type {any} */ (globalThis).BOOKS = JOHN; return Promise.resolve(); };
    try {
      renderHook(() => useSharedPassageLink(nav, { screen: 'bible-ch', bookId: 'romans', chapterNum: 8, title: 'Romans 8', customTitle: 'Morning' }));
      expect(w.__votOpenSharedPassage('bible:john:3:16')).toBe(true);
      await flush();
      expect(nav.mock.calls[0][1]).toEqual({ silent: true, sourceLetterTitle: 'Romans 8' });
    } finally {
      w.__loadBibleCorpus = realLoad;
      delete w.__votOpenSharedPassage;
    }
  });

  it('useSharedPassageLink takes "final" from the gate at the first render, never at effect time', async () => {
    /** @type {any} */ (globalThis).BOOKS = JOHN;
    // the gate will replace this mount; by the effect every store has landed (refuter rounds 1 and 2)
    vi.mocked(appWillBeReplaced).mockReturnValueOnce(true).mockReturnValue(false);
    const gs = vi.spyOn(StateStore, 'getState').mockReturnValue('loaded'); // vot-state landed before the effect
    const realLocation = window.location.href;
    window.history.replaceState(null, '', '/app/?p=bible%3Ajohn%3A3%3A16');
    const realLoad = /** @type {any} */ (window).__loadBibleCorpus;
    /** @type {any} */ (window).__loadBibleCorpus = () => Promise.resolve();
    try {
      const nav = vi.fn();
      const hook = renderHook(() => useSharedPassageLink(nav));
      await flush();
      expect(nav).toHaveBeenCalledTimes(1);
      expect(window.location.search).toBe('');
      hook.unmount();
      // HydrationGate's remount: the key is still there for it
      const nav2 = vi.fn();
      const hook2 = renderHook(() => useSharedPassageLink(nav2));
      await flush();
      expect(nav2).toHaveBeenCalledTimes(1);
      hook2.unmount();
    } finally {
      /** @type {any} */ (window).__loadBibleCorpus = realLoad;
      window.history.replaceState(null, '', realLocation);
      gs.mockRestore();
    }
  });
});
