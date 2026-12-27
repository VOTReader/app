// @ts-nocheck -- node:fs reads app.jsx, which the browser typecheck has no types for
/* TabStage: which tabs are drawn off screen, the route deps they are drawn from, and a phone turned while one is drawn. */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import ReactDOM from 'react-dom';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TabStage, bgRouteDeps, canDrawInBackground, bgReading, BG_READERS } from './TabStage.jsx';
import { setTabsOpen } from '../../utils/tab-switcher-state.js';
import { keepPicture, pictureOf } from '../../utils/tab-pictures.js';

// A page of its own is a plain element here, and its picture only its size.
vi.mock('../../utils/page-picture.js', async (real) => ({ .../** @type {any} */ (await real()),
  openPage: (/** @type {HTMLElement} */ host) => ({ body: host.appendChild(document.createElement('div')) }),
  readyPictures: async () => {}, stylesName: () => '', takePicture: (/** @type {any} */ { box }) => ({ w: box.w, h: box.h, html: '' }) }));

beforeAll(() => {
  /** @type {any} */ (globalThis).READING_SCREENS = new Set(['bible-ch', 'vot-one-letter', 'answers-entry', 'garden-view']);
  /** @type {any} */ (globalThis).COL_BY_LETTER_SC = new Map();
});

describe('canDrawInBackground', () => {
  it('draws the reading screens and the plain lists, never a screen with app-wide side effects', () => {
    for (const t of [{ screen: 'bible-ch', bookId: 'john', chapterNum: 3 }, { screen: 'vot-one-letter', letterId: 'chosen-by-god' }, { screen: 'answers-entry', letterId: 'answers-main-page' },
      { screen: 'home' }, { screen: 'history' }, { screen: 'library' }]) expect(canDrawInBackground(t), t.screen).toBe(true);
    for (const s of ['settings', 'search', 'journal-editor', 'about', 'scripture-web', 'garden-view', 'audio-library']) expect(canDrawInBackground({ screen: s })).toBe(false);
    expect(bgReading('garden-view')).toBe(false);
  });
});

describe('the phone turned while a page is being drawn', () => {
  it('the page is drawn again as the phone lies now: no card keeps the other way\'s picture', async () => {
    vi.useFakeTimers(); vi.stubGlobal('ReactDOM', ReactDOM); vi.stubGlobal('ErrorBoundary', (/** @type {any} */ { children }) => children);
    let w = 844;
    const lies = (/** @type {number} */ now) => { w = now; vi.stubGlobal('innerWidth', now); vi.stubGlobal('innerHeight', now === 844 ? 390 : 844); };
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockImplementation(() => w);
    const tabs = [{ id: 'on', screen: 'home' }, { id: 'other', screen: 'library' }];
    const page = () => <div className="screen-scroll"><p>Yours</p></div>;
    const until = async (/** @type {() => any} */ f) => { for (let i = 0; i < 300 && !f(); i++) await act(async () => { await vi.advanceTimersByTimeAsync(10); }); };
    const drawing = () => !!document.querySelector('.tab-stage .screen-scroll');
    try {
      lies(844); setTabsOpen(true);
      render(<TabStage tabs={tabs} activeTabIdx={0} look="" deps={{}} buildRoutes={() => ({ library: page })} />);
      await until(drawing);
      expect(drawing()).toBe(true); expect(pictureOf(tabs[1])).toBeNull();
      lies(390);   // turned back before it was done
      await until(() => (pictureOf(tabs[1]) || {}).w === 390);
      expect(pictureOf(tabs[1]).w).toBe(390);
      lies(844); act(() => keepPicture(tabs[0], { w: 844, h: 390, html: '' }, ''));   // turned once more: the page on screen is taken anew, and the drawing that was cut short is no reason to leave the card
      await until(() => pictureOf(tabs[1]).w === 844);
      expect(pictureOf(tabs[1]).w).toBe(844);
    } finally { act(() => setTabsOpen(false)); cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
});

describe('bgRouteDeps', () => {
  it('takes the tab\'s fields, turns every action into a no-op and keeps the readers', () => {
    const setScreen = vi.fn(); const goHome = vi.fn(); const markRead = vi.fn();
    const isRead = vi.fn(() => true);
    const deps = { screen: 'home', bookId: null, chapterNum: null, letterId: 'x', setScreen, goHome, markRead, isRead,
      backHint: { label: 'Back' }, backActive: true, settings: { a: 1 } };
    const out = bgRouteDeps(deps, { screen: 'bible-ch', bookId: 'john', chapterNum: 12, letterId: null });
    expect(out.screen).toBe('bible-ch'); expect(out.bookId).toBe('john'); expect(out.chapterNum).toBe(12); expect(out.letterId).toBeNull();
    out.setScreen('x'); out.goHome(); out.markRead('a', 'b');
    expect(setScreen).not.toHaveBeenCalled(); expect(goHome).not.toHaveBeenCalled(); expect(markRead).not.toHaveBeenCalled();
    expect(out.isRead).toBe(isRead);
    expect(out.settings).toBe(deps.settings);
    expect(out.backHint).toBeNull(); expect(out.backActive).toBe(false);
    expect(deps.screen).toBe('home');   // the app's own deps are untouched
  });
});

/** The keys of App's real route deps, read from app.jsx (the `_routeDeps = { ... }` literal). */
function appRouteDepKeys() {
  const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'app.jsx'), 'utf8');
  const m = /const _routeDeps = \{([\s\S]*?)\}; const ROUTES/.exec(src);
  if (!m) throw new Error('app.jsx: _routeDeps literal not found');
  const body = m[1].replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  return body.split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean);
}

describe('heart-5: a drawing keeps only the readers, named one by one', () => {
  const keys = appRouteDepKeys();
  it('reads the real deps (a parse that found nothing would pass vacuously)', () => {
    expect(keys.length).toBeGreaterThan(100);
    expect(keys).toContain('setScreen');
    expect(keys).toContain('isRead');
  });
  it('every reader named is one of App\'s route deps', () => {
    for (const k of BG_READERS) expect(keys, k).toContain(k);
  });
  it('every other function dep, whatever its name, is a no-op in the drawing', () => {
    const deps = Object.fromEntries(keys.map((k) => [k, vi.fn(() => 'ran')]));
    const out = bgRouteDeps(deps, { screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    for (const k of keys) {
      if (typeof out[k] !== 'function') continue;   // a tab field, or a value the drawing sets itself
      if (BG_READERS.has(k)) expect(out[k], k).toBe(deps[k]);
      else expect(out[k](), k).not.toBe('ran');
    }
    expect(deps.setScreen).not.toHaveBeenCalled();
  });
  // Every dep is classified by a person: a reader (BG_READERS, runs in the drawing) or not (a value, or an action
  // the drawing no-ops). A dep added to app.jsx without a decision fails here instead of silently going inert.
  const NOT_READERS = new Set([
    'activeLetter', 'activeVolKey', 'audioColKey', 'backActive', 'backAt',
    'backHint', 'book', 'bookId', 'chapter', 'chapterNum', 'clearAllProgress', 'clearHistory',
    'beginJournalWith', 'clearReadForBook', 'createAndEditJournal', 'fromLetterRef', 'fromMatthewChRef', 'fromSearch', 'fromSearchIndex',
    'fromStudies', 'fromSurprise', 'fromWtlb', 'gardenPage', 'genreId', 'goAbout', 'goBibleIdx', 'goBookmarksIndex',
    'goColIdx', 'goGardenBack', 'goHighlightsIndex', 'goHistory', 'goHome', 'goJournalEditor', 'goJournalHub', 'goJournalViewer',
    'goLinksIndex', 'goMatthewIdx', 'goNavOrigin', 'goNotesIndex', 'goProgress', 'goReadingPlans',
    'goScripturesHome', 'goSearch', 'goSearchOrigin', 'goSettings', 'goStudiesHome',
    'goToLetterFromMatthew', 'goVolumesHome', 'handleScriptureSelect', 'handleSearchCommand',
    'handleSearchSelect', 'handleSelect', 'handleSurprise', 'handleVolumeSelect', 'headingsFocusHidden',
    'journalEntryId', 'lastReadChapters', 'lastReadLetterMap', 'letterId', 'markRead', 'mode', 'navOrigin',
    'navigateToLink', 'openGardenFromHome', 'openInAppLetter', 'openLinkSidebar', 'prophecyCardStatesRef', 'pushFromLetter', 'readHistory',
    'readItems', 'retryStudies', 'saveProphecyCardStates', 'screen', 'searchContext', 'searchLanding', 'searchOrigin',
    'searchQuery', 'searchScope', 'selectBibleCh', 'selectMatthewCh', 'selectStudy', 'selectStudyChapter',
    'setActiveReadKey', 'setAudioColKey', 'setBookId', 'setChapterNum', 'setFromMatthewCh', 'setFromSearch',
    'setFromSearchIndex', 'setFromStudies', 'setFromSurprise', 'setFromWtlb', 'setGardenPage', 'setGenreId',
    'setHeadingsFocusHidden', 'setLastReadChapters', 'setLastReadForVol', 'setLetterId', 'setMode', 'setNavOrigin',
    'setNoteSheetTarget', 'setNotebookPickerTarget', 'setScreen', 'setSearchQuery', 'setSearchScope', 'setShowStudy',
    'setStudyChapterId', 'setStudyId', 'setSurpriseAnchor', 'setTheme', 'setTitleFocusHidden', 'settings', 'showStudy',
    'studiesError', 'studiesLoading', 'studyChapterId', 'studyId', 'surpriseAnchor', 'tabId', 'tapThroughBack', 'theme',
    'titleFocusHidden', 'toggleSetting', 'unmarkRead', 'updateSetting',
  ]);
  it('every dep of App is classified as a reader or not; a new one fails here until someone decides', () => {
    const unclassified = keys.filter((k) => !BG_READERS.has(k) && !NOT_READERS.has(k));
    expect(unclassified, 'new _routeDeps keys: add each to BG_READERS (TabStage.jsx) if it only reads, else to NOT_READERS here').toEqual([]);
    expect([...NOT_READERS].filter((k) => !keys.includes(k)), 'NOT_READERS names a dep app.jsx no longer has').toEqual([]);
    expect([...BG_READERS].filter((k) => NOT_READERS.has(k)), 'a dep in both lists').toEqual([]);
  });
  it('a dep App adds later is inert until named a reader', () => {
    const out = bgRouteDeps({ playEverything: vi.fn(() => 'ran'), screen: 'home' }, { screen: 'home' });
    expect(out.playEverything()).toBeUndefined();
  });
  it('the drawn page raises no back pill from the active tab\'s stack', () => {
    const backAt = vi.fn(() => ({ backHint: { title: 'X' }, backActive: true }));
    const out = bgRouteDeps({ backAt, screen: 'home' }, { screen: 'bible-ch' });
    expect(out.backAt({})).toEqual({ backHint: null, backActive: false });
    expect(backAt).not.toHaveBeenCalled();
  });
});
