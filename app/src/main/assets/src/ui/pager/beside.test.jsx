// @ts-nocheck - a stub prop bag and stub views, as screen-routes.back-to-results.test.jsx
/* beside: the pages next to the one being read are drawn by the app's own routes, each from its own place. What a reader
   would see wrong if they were not: the wrong volume's "Read" tick, a search hit's "Back to results" on the page after it, a
   page beside marked as read. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from '../screen-routes.jsx';
import { besideDeps, textReady, needText } from './beside.js';
import { placeOfKey } from '../../utils/reading-order.js';
import { COL_BY_KEY } from '../../data/scripture-resolution.js';

vi.mock('../../data/scripture-resolution.js', async (importOriginal) => { const real = await importOriginal(); return { ...real, colLetterArr: (c) => globalThis.LETTERS[c.volKey] || [], colPreface: () => null }; });

const G = globalThis;
const VIEWS = ['LetterView', 'WtlbEntryView', 'BibleChapterView', 'MatthewChapterView', 'BibleStudyChapterView'];
beforeEach(() => {
  for (const v of VIEWS) G[v] = () => null;
  G.COL_BY_KEY = COL_BY_KEY;
  G.AudioPlayer = { collectionHasAudio: () => false, sectionsFor: () => null, hasAudio: () => false };
  G.LETTERS = { two: [{ id: 'the-wide-path', title: 'The Wide Path' }, { id: 'the-seventh-day', title: 'The Seventh Day' }], wtlb1: [{ id: 'faith-and-works', title: 'Faith AND Works' }] };
});
afterEach(() => { for (const v of [...VIEWS, 'AudioPlayer', 'LETTERS', 'COL_BY_KEY']) delete G[v]; for (const k of Object.keys(window)) if (/^__(vot|bible|answers)Corpus$|^__load(Vot|Bible|Answers|Matthew)Corpus$/.test(k)) delete window[k]; });

/** The first element of a type in a tree of elements. */
const find = (el, type) => { if (!el || typeof el !== 'object') return null; if (el.type === type) return el; for (const c of [].concat((el.props && el.props.children) || [])) { const hit = find(c, type); if (hit) return hit; } return null; };

/** Reading The Wide Path, opened from a search. */
const TAB = { screen: 'vot-letter', letterId: 'the-wide-path', searchLanding: 'vot-letter:the-wide-path' };
const deps = (over = {}) => new Proxy({
  bookId: null, chapterNum: null, studyId: null, studyChapterId: null, ...TAB, settings: { markAsRead: true }, activeVolKey: 'two', activeLetter: G.LETTERS.two[0], fromSearch: true, readItems: {}, lastReadLetterMap: {}, lastReadChapters: {},
  isRead: () => false, getReadKey: (rk, id) => rk + ':' + id, markRead: vi.fn(), setScreen: vi.fn(), goSearch: vi.fn(), fromLetterRef: { current: [] }, fromMatthewChRef: { current: null },
  backHint: { title: 'A note' }, backActive: true, backAt: (nav) => (nav.letterId === 'the-wide-path' ? { backHint: { title: 'A note' }, backActive: true } : { backHint: null, backActive: false }), ...over,
}, {});
const viewOf = (d, key, type) => { window.__votCorpus = { loaded: true }; const place = placeOfKey(key); const at = besideDeps(d, TAB, { place, list: null }); return find(buildScreenRoutes(at)[at.screen](), G[type]).props; };

describe('besideDeps', () => {
  it('draws the neighbour from its own place, over a volume edge too, with that volume\'s own read record', () => {
    const isRead = vi.fn((rk, id) => rk === 'wtlb-one' && id === 'faith-and-works');
    const next = viewOf(deps({ isRead }), 'volume-two:the-seventh-day', 'LetterView');
    expect(next.letter.id).toBe('the-seventh-day');
    const far = viewOf(deps({ isRead }), 'wtlb-one:faith-and-works', 'WtlbEntryView');
    expect(far.entry.id).toBe('faith-and-works');
    expect(far.isRead('faith-and-works')).toBe(true);
    expect(isRead).toHaveBeenLastCalledWith('wtlb-one', 'faith-and-works');
  });
  it('the page after a search hit is ordinary reading: it counts, and carries no "Back to" row', () => {
    const next = viewOf(deps(), 'volume-two:the-seventh-day', 'LetterView');
    expect(next.markAsReadEnabled).toBe(true);
    expect(next.backHint).toBeNull();
    // and back on the page the link opened, its row is there again
    expect(besideDeps(deps(), { ...TAB, letterId: 'the-seventh-day' }, { place: placeOfKey('volume-two:the-wide-path'), list: null }).backHint).toEqual({ title: 'A note' });
  });
  it('the page beside one a link opened already has the way back it will have, at its head', () => {
    const entry = { sourceScreen: 'matthew-ch', sourceLetterTitle: 'Matthew 5', destSnapshot: { screen: 'vot-letter', letterId: 'the-wide-path' } };
    const asked = vi.fn(() => ({ backHint: { title: 'Matthew 5', turned: true }, backActive: true }));
    const at = besideDeps(deps({ backAt: asked }), { ...TAB, fromLetterStack: [entry] }, { place: placeOfKey('volume-two:the-seventh-day'), list: null });
    expect(asked).toHaveBeenCalledWith(expect.objectContaining({ letterId: 'the-seventh-day' }), expect.objectContaining({ sourceLetterTitle: 'Matthew 5', turned: 1, destSnapshot: expect.objectContaining({ letterId: 'the-seventh-day' }) }));
    expect(at.backHint).toEqual({ title: 'Matthew 5', turned: true });
  });
  it('nothing on it acts', () => {
    const d = deps(); const at = besideDeps(d, TAB, { place: placeOfKey('genesis:2'), list: null });
    at.markRead('genesis', 2); at.setScreen('home');
    expect(d.markRead).not.toHaveBeenCalled(); expect(d.setScreen).not.toHaveBeenCalled();
    expect([at.screen, at.bookId, at.chapterNum]).toEqual(['bible-ch', 'genesis', 2]);
  });
  it('what its views were given acts once the pager lets it: a letter named in the words opens, with the page it stands in as the way back', () => {
    let read = false;
    const d = deps({ openInAppLetter: vi.fn(), navigateToLink: vi.fn(), setSurpriseAnchor: vi.fn(), setFromWtlb: vi.fn() });
    window.__votCorpus = { loaded: true };
    const at = (/** @type {string} */ key) => besideDeps(d, TAB, { place: placeOfKey(key), list: null }, (name) => (...a) => (read ? d[name](...a) : undefined));
    const letter = at('volume-two:the-seventh-day'), view = find(buildScreenRoutes(letter)[letter.screen](), G.LetterView).props;
    const entry = at('wtlb-one:faith-and-works'), words = find(buildScreenRoutes(entry)[entry.screen](), G.WtlbEntryView).props;
    const link = { collection: 'Volume Two', letterTitle: 'The Wide Path' }, from = { sourceLetterTitle: 'The Seventh Day' };
    view.onInAppLink(link, from); words.onNavToChapter('genesis', 1, 'Faith AND Works');
    expect(d.openInAppLetter).not.toHaveBeenCalled(); expect(d.navigateToLink).not.toHaveBeenCalled();
    read = true;
    view.onInAppLink(link, from);
    expect(d.openInAppLetter).toHaveBeenCalledWith(link, from);
    words.onNavToChapter('genesis', 1, 'Faith AND Works');
    expect(d.navigateToLink).toHaveBeenCalledWith({ type: 'bible', bookId: 'genesis', chapter: 1 }, { sourceLetterTitle: 'Faith AND Works' });
  });
});

describe('the text a neighbour needs', () => {
  const load = (...names) => Object.fromEntries(names.map((n) => [n, (window[n] = vi.fn())]));
  it('a page is ready once its own file is in; its file, and no other, is asked for', () => {
    const l = load('__loadBibleCorpus', '__loadVotCorpus', '__loadAnswersCorpus', '__loadMatthewCorpus');
    expect(textReady(placeOfKey('genesis:1'))).toBe(false);
    needText(placeOfKey('genesis:1'), {});
    expect(l.__loadBibleCorpus).toHaveBeenCalledTimes(1); expect(l.__loadVotCorpus).not.toHaveBeenCalled();
    needText(placeOfKey('answers:answers-main-page'), {});
    expect(l.__loadAnswersCorpus).toHaveBeenCalledTimes(1); expect(l.__loadVotCorpus).toHaveBeenCalledTimes(1);
    window.__bibleCorpus = { loaded: true };
    expect(textReady(placeOfKey('genesis:1'))).toBe(true);
    needText(placeOfKey('genesis:2'), {}); expect(l.__loadBibleCorpus).toHaveBeenCalledTimes(1);
    expect(textReady(placeOfKey('garden-door')), 'a page of its own words').toBe(true);
  });
  it('the studies file: asked for once, not again while it comes or after it failed', () => {
    const retryStudies = vi.fn(); const p = placeOfKey('bible-study-purity:purity-ch1');
    needText(p, { retryStudies }); needText(p, { retryStudies, studiesLoading: true }); needText(p, { retryStudies, studiesError: true });
    expect(retryStudies).toHaveBeenCalledTimes(1);
  });
});
