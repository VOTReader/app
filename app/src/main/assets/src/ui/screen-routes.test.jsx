// @ts-nocheck -- the real routes over the real collections, with small stand-ins for the pages
/* Never a blank page: a tab whose words are gone, or not here yet, has a way on. And Back on a page leads where he came from. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, cleanup, act } from '@testing-library/react';
import { buildScreenRoutes, LETTER_VIEW_ROUTES, ENTRY_VIEW_ROUTES } from './screen-routes.jsx';
import { COL_BY_KEY, COL_BY_INDEX_SC, COL_BY_LETTER_SC, colLetterArr, colPreface } from '../data/scripture-resolution.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { planHost } from '../utils/plan-mode.js';
import { tap, controls } from './test-utils.js';

const ANY = /./, BACK = /^‹/;
/** A reading page: its ‹, and whether its reading counts. */
const Page = (p) => { const at = p.sharedViewProps || p; return <><button onClick={at.navBack ? at.navBack.onBack : undefined}>‹ {at.navBack?.label}</button><p>{at.markAsReadEnabled ? 'counted' : 'a look'}</p></>; };
const PURITY = { id: 'purity', slug: 'purity', title: 'Purity', chapters: [{ id: 'purity-ch1' }] };
const book = (id, n) => ({ id, title: id, chapters: Array.from({ length: n }, (_, i) => ({ num: i + 1, sections: [] })) });
const G = {
  COL_BY_KEY, COL_BY_INDEX_SC, COL_BY_LETTER_SC, colLetterArr, colPreface, MATTHEW: book('matthew', 28), BIBLE_STUDIES: [PURITY], ANSWERS: [],
  ScreenLayout: ({ children }) => <div>{children}</div>, LibraryNav: () => null,
  HistoryScreen: () => null, LetterView: Page, WtlbEntryView: Page, BibleChapterView: Page, MatthewChapterView: Page, BibleStudyChapterView: Page,
};
const ACT = /^(set|go|handle|select|open|push|mark|unmark|clear|save|retry|navigate|tap|create|begin|get|is|update|boundary|study)/;

/** What App hands the routes: what a test says of it, and acts that only note that they were asked for. */
function app(over = {}) {
  const has = { settings: { markAsRead: true }, readItems: {}, lastReadChapters: {}, lastReadLetterMap: {}, readHistory: [], fromLetterRef: { current: [] }, fromMatthewChRef: { current: null }, ...over };
  const all = new Proxy(has, { get: (o, k) => { if (!(k in o) && ACT.test(String(k))) o[k] = vi.fn(); return o[k]; } });
  return { app: all, asked: () => Object.keys(has).filter((k) => has[k]?.mock?.calls.length && !/^(is|get|study|boundary)/.test(k)) };
}
function show(screen, over) {
  const a = app({ screen, ...over });
  render(buildScreenRoutes(a.app)[screen]());
  return a;
}
const words = (loaded, error = false) => ({ loaded, error, subscribe: () => () => {}, getVersion: () => 1 });

beforeEach(() => {
  vi.restoreAllMocks(); localStorage.clear();
  Object.assign(globalThis, G); window.navHandoff = navHandoff;
  for (const k of ['__votCorpus', '__bibleCorpus', '__matthewCorpus', '__answersCorpus', '__screensG']) window[k] = words(true);
  for (const k of ['__loadVotCorpus', '__loadBibleCorpus', '__loadScreensG']) window[k] = vi.fn(async () => {});
});
afterEach(() => {
  cleanup();
  for (const k of Object.keys(G)) delete globalThis[k];
  for (const k of ['navHandoff', '__votCorpus', '__bibleCorpus', '__matthewCorpus', '__answersCorpus', '__screensG', '__loadVotCorpus', '__loadBibleCorpus', '__loadScreensG', '__journalEditorBack']) delete window[k];
});

describe('a page that is not there', () => {
  const letters = [...LETTER_VIEW_ROUTES, ...ENTRY_VIEW_ROUTES, ['holy-days-entry', 'holydays'], ['answers-entry', 'answers']];
  const studies = { getStudyById: (id) => (id === 'purity' ? PURITY : null), getStudyChapter: (s, id) => s.chapters.find((c) => c.id === id) };

  it.each([
    ...letters.map(([screen, volKey]) => [screen + ': a letter the app has no more', screen, { activeVolKey: volKey, activeLetter: null, letterId: 'gone' }]),
    ['a study it has no more', 'bible-study-index', { ...studies, studyId: 'gone' }],
    ['a part of one', 'bible-study-chapter', { ...studies, studyId: 'gone', studyChapterId: 'x' }],
    ['a part that is gone, its study there', 'bible-study-chapter', { ...studies, studyId: 'purity', studyChapterId: 'gone' }],
    ['a book of the Bible it has no more', 'bible-idx', { bookId: 'gone' }],
    ['a chapter of one', 'bible-ch', { bookId: 'gone', chapterNum: 1 }],
    ['John 30', 'bible-ch', { bookId: 'john', book: book('john', 21), chapterNum: 30 }],
    ['Jude 3', 'bible-ch', { bookId: 'jude', book: book('jude', 1), chapterNum: 3 }],
    ['Matthew 40', 'matthew-ch', { bookId: 'matthew', book: G.MATTHEW, chapterNum: 40 }],
  ])('%s: says so, with one way on', (_what, screen, over) => {
    const { asked } = show(screen, over);
    expect([document.body.textContent.length > 20, controls(ANY).length, asked()]).toEqual([true, 1, []]);
    tap(ANY);
    expect(asked()).toHaveLength(1);
  });

  it.each([
    ['a letter', 'vot-letter', { activeVolKey: 'two' }, '__votCorpus', '__loadVotCorpus'],
    ['a chapter', 'bible-ch', { bookId: 'john', chapterNum: 3 }, '__bibleCorpus', '__loadBibleCorpus'],
  ])('%s still on its way says nothing is gone; one that did not come can be asked for again', (_what, screen, over, corpus, load) => {
    window[corpus] = words(false);
    show(screen, over);
    expect([window[load].mock.calls.length, controls(ANY).length, document.body.textContent.length > 0]).toEqual([1, 0, true]);
    cleanup(); window[corpus] = words(false, true); window[load].mockClear();
    show(screen, over); tap(ANY);
    expect(window[load]).toHaveBeenCalledTimes(1);
  });

  it('a study that did not come can be asked for again too', () => {
    delete globalThis.BIBLE_STUDIES;
    const { asked } = show('bible-study-chapter', { studyId: 'purity', studyChapterId: 'purity-ch1', studiesError: true });
    tap(ANY);
    expect(asked()).toEqual(['retryStudies']);
  });
});

describe('Back', () => {
  const letter = { screen: 'vot-letter', activeVolKey: 'two', activeLetter: { id: 'l1', title: 'A letter' }, letterId: 'l1' };
  const chapter = { screen: 'bible-ch', bookId: 'john', book: book('john', 21), chapter: { num: 3 }, chapterNum: 3 };
  const from = (sourceScreen, sourceLetterTitle) => ({ backActive: true, fromLetterRef: { current: [{ sourceScreen, sourceLetterTitle, silent: true }] } });
  const pill = { backHint: { title: 'The Last Trump', volumeLabel: 'Volume Two' }, backActive: true, fromLetterRef: { current: [{ sourceScreen: 'vot-letter' }] } };

  it.each([
    ['a letter found in Search', { ...letter, fromSearch: true, searchLanding: 'vot-letter:l1' }, /results/, 'setScreen', 'a look'],
    ['the letter after it', { ...letter, fromSearch: true, searchLanding: 'vot-letter:l0' }, /results/, 'setScreen', 'counted'],
    ['a chapter found in Search', { ...chapter, fromSearch: true, searchLanding: 'bible-ch:john:3' }, /results/, 'setScreen', 'a look'],
    ['a chapter a footnote opened', { ...chapter, ...pill }, /The Last Trump/, 'tapThroughBack', 'counted'],
    ['a letter a footnote opened', { ...letter, ...pill }, /The Last Trump/, 'tapThroughBack', 'counted'],
    ['a letter found in Search, from which a link led to this one', { ...letter, ...pill, fromSearch: true }, /The Last Trump/, 'tapThroughBack', 'counted'],
    ['a chapter opened from History', { ...chapter, ...from('history', 'History') }, /History/, 'tapThroughBack', 'counted'],
    ['a chapter Surprise me picked', { ...chapter, fromSurprise: true }, /Read/, 'goHome', 'counted'],
  ])('on %s names where he came from and goes there', (_what, over, name, act, counts) => {
    const { asked } = show(over.screen, over);
    expect(controls(BACK)[0].textContent).toMatch(name);
    expect(document.body.textContent).toContain(counts);
    tap(BACK);
    expect(asked()).toContain(act);
  });

  const viewer = { current: [{ destSnapshot: { screen: 'journal-viewer', journalEntryId: 'e1' } }] };
  it.each([
    ['one begun on a page goes back to the page', true, viewer, 'tapThroughBack', undefined],
    ['one begun in the Journal to its list', true, { current: [] }, 'setScreen', 'journal-home'],
    ['one opened to be changed to the entry', false, viewer, 'goJournalViewer', 'e1'],
  ])('from writing an entry: %s', (_what, begun, fromLetterRef, act, where) => {
    for (const again of begun ? [false, true] : [false]) {   // again: the app was loaded anew meanwhile, and only the phone knows
      if (again) localStorage.setItem('vot-journal-new-entry-stats', 'e1'); else if (begun) navHandoff.set('journalNewEntry', 'e1');
      const a = app({ screen: 'journal-editor', journalEntryId: 'e1', fromLetterRef });
      buildScreenRoutes(a.app);
      window.__journalEditorBack();
      expect(a.asked()).toEqual([act]);
      expect(a.app[act].mock.calls[0][0]).toBe(where);
    }
  });
});

it('a letter of an old History, which did not say its volume, opens in its own, also before the letters are here', async () => {
  let here;
  window.LETTERS_V3 = [{ id: 'an-old-letter' }]; window.__votCorpus = words(false);
  window.__loadVotCorpus = vi.fn(() => new Promise((r) => { here = () => { window.__votCorpus.loaded = true; r(); }; }));
  try {
    const a = app({ screen: 'history', readHistory: [] });
    buildScreenRoutes(a.app).history().props.onSelect({ type: 'letter', letterId: 'an-old-letter', volume: 2 });
    expect(a.app.navigateToLink).not.toHaveBeenCalled();
    await act(async () => { here(); });
    expect(a.app.navigateToLink.mock.calls.map(([to]) => to)).toEqual([{ screen: 'vot-three-letter', letterId: 'an-old-letter' }]);
  } finally { delete window.LETTERS_V3; }
});

it('a page drawn only for its card among the tabs takes nothing over from the page he is on', () => {
  const doors = () => Object.entries(window).filter(([k]) => k.startsWith('__')), host = () => planHost();
  buildScreenRoutes(app({ screen: 'journal-editor', journalEntryId: 'e1' }).app);
  const were = [doors(), host()];
  buildScreenRoutes(app({ screen: 'home', bgDraw: true }).app);
  expect([doors(), host()]).toEqual(were);
  expect(host()).toBe(were[1]);
});

it('the words of a study recording are a tap away: each part of every study the app ships opens in its own study', () => {
  const studies = new Function(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../data/bible-studies.js'), 'utf8') + ';return BIBLE_STUDIES;')();
  const a = app({ screen: 'audio-library' });
  buildScreenRoutes(a.app);
  const parts = studies.flatMap((s) => s.chapters.map((c) => [s.id, c.id]));
  for (const [, id] of parts) window.__openAudioText({ key: 'study:' + id });
  expect(parts.length).toBeGreaterThan(50);
  expect(a.app.navigateToLink.mock.calls.map(([to]) => [to.studyId, to.studyChapterId])).toEqual(parts);
});
