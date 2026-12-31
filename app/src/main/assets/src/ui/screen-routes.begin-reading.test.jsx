// @ts-nocheck — free-var globals stubbed per test; the routes are built with the same props stub as screen-routes.songs-back.test.jsx
/* n114 (A08.1): ten fresh installs pressed Begin Reading and all ten landed on Home, three taps from any reading.
   First run's Begin Reading opens the Volumes where they begin; About opened later (from (i), with a way back) still
   returns where it came from, and a reader who has seen About before goes back too. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from './screen-routes.jsx';
import { COL_BY_KEY } from '../data/scripture-resolution.js';
import { takeYourDataAsk } from '../utils/your-data-link.js';

let seen = false;
function makeRoutes(over = {}) {
  const props = {
    screen: 'about', book: null, chapter: null, bookId: null, chapterNum: 1,
    settings: { bibleAudio: 'brm-kjv' }, activeVolKey: null, activeLetter: null,
    boundaryConfig: vi.fn(() => ({})), readHistory: [],
    goNavOrigin: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(), goHome: vi.fn(),
    getStudyById: vi.fn(() => null), studyReadKey: vi.fn((slug) => 'bible-study-' + slug),
    setActiveReadKey: vi.fn(), setLastReadChapters: vi.fn(), setLastReadForVol: vi.fn(),
    setGenreId: vi.fn(), navigateToLink: vi.fn(), clearHistory: vi.fn(), pruneHistoryDay: vi.fn(),
    theme: 'dark', setTheme: vi.fn(),
    setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
    setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
    setNavOrigin: vi.fn(), navOrigin: null, pushFromLetter: vi.fn(),
    fromSearch: false, setFromSearch: vi.fn(), fromStudies: false, setFromStudies: vi.fn(),
    genreId: null, setSurpriseAnchor: vi.fn(), audioColKey: null, setAudioColKey: vi.fn(),
    goStudiesHome: vi.fn(), goScripturesHome: vi.fn(), goBibleIdx: vi.fn(),
    selectMatthewCh: vi.fn(), selectBibleCh: vi.fn(), selectStudy: vi.fn(), selectStudyChapter: vi.fn(),
    activeReadKey: null, lastReadChapters: {}, getReadKey: vi.fn(() => 'k'), readKeyFor: vi.fn(() => 'k'),
    isRead: vi.fn(() => false), setFromWtlb: vi.fn(), gardenPage: 1, setGardenPage: vi.fn(),
    toggleSetting: vi.fn(), updateSetting: vi.fn(),
    titleFocusHidden: false, setTitleFocusHidden: vi.fn(), headingsFocusHidden: false, setHeadingsFocusHidden: vi.fn(),
    mode: 'read', setMode: vi.fn(), showStudy: false, setShowStudy: vi.fn(), surpriseAnchor: null,
    ...over,
  };
  const routes = buildScreenRoutes(props);
  return { props, about: routes.about(), home: () => routes.home() };
}

beforeEach(() => {
  seen = false;
  globalThis.COL_BY_KEY = COL_BY_KEY;
  globalThis.AboutSeenFlagStore = { is: () => seen, set: vi.fn(() => { seen = true; }) };
  globalThis.AboutScreen = () => null;
});
afterEach(() => {
  delete globalThis.COL_BY_KEY; delete globalThis.AboutSeenFlagStore; delete globalThis.AboutScreen;
  delete window.__openAudioText; delete window.__setBibleAudioEdition;
});

describe('n114: Begin Reading on first run opens the Volumes where they begin', () => {
  it('first run (About never seen, nowhere to go back to): the first letter, counted as reading', () => {
    const { props, about } = makeRoutes();
    about.props.onContinue();
    expect(globalThis.AboutSeenFlagStore.set).toHaveBeenCalled();
    expect(props.goNavOrigin).not.toHaveBeenCalled();
    expect(props.setLetterId).toHaveBeenCalledWith('a-word-of-warning');
    expect(props.setScreen).toHaveBeenLastCalledWith('vot-one-letter');
    expect(props.setActiveReadKey).toHaveBeenCalledWith('vol:one', expect.any(Function));
  });

  it('brought by a friend’s link (12-31): what he was sent, a letter, a chapter or a study’s part, not Volume One', () => {
    const begin = (/** @type {any} */ sent) => { seen = false; const { props, about } = makeRoutes({ readHistory: [sent] }); about.props.onContinue(); return props; };
    const letter = begin({ type: 'letter', letterId: 'the-wide-path', volumeScreen: 'vot-two-index' });
    expect(letter.setLetterId.mock.calls).toEqual([['the-wide-path']]);
    expect(letter.setScreen).toHaveBeenLastCalledWith('vot-letter');
    expect(letter.setActiveReadKey).toHaveBeenCalledWith('vol:two', expect.any(Function));
    expect(letter.navigateToLink, 'no way back to the welcome').not.toHaveBeenCalled();
    const john = begin({ type: 'chapter', bookId: 'john', chapterNum: 3 });
    expect([john.setBookId.mock.calls, john.setChapterNum.mock.calls, john.setScreen.mock.lastCall]).toEqual([[['john']], [[3]], ['bible-ch']]);
    expect(begin({ type: 'chapter', bookId: 'matthew', chapterNum: 5 }).setScreen).toHaveBeenLastCalledWith('matthew-ch');
    const part = begin({ type: 'study-chapter', studyId: 's1', studyChapterId: 'c2' });
    expect(part.selectStudyChapter.mock.calls).toEqual([['s1', 'c2']]);
    expect(part.setLetterId).not.toHaveBeenCalled();
  });

  it('About opened from (i) goes back where it came from', () => {
    const { props, about } = makeRoutes({ navOrigin: { screen: 'home' } });
    about.props.onContinue();
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
    expect(props.setScreen).not.toHaveBeenCalledWith('vot-one-letter');
  });

  it('a reader who has seen About before goes back too', () => {
    seen = true;
    const { props, about } = makeRoutes();
    about.props.onContinue();
    expect(props.goNavOrigin).toHaveBeenCalledTimes(1);
    expect(props.setLetterId).not.toHaveBeenCalled();
  });
});

describe('Home, "Start here"', () => {
  beforeEach(() => { globalThis.HomeScreen = () => null; });
  afterEach(() => { delete globalThis.HomeScreen; });

  it('is for who has read nothing; not after a plan, whose chapters are not in the History', () => {
    const { props, home } = makeRoutes({ readItems: {} });
    home().props.onStartHere();
    expect(props.setActiveReadKey).toHaveBeenCalledWith('vol:one', expect.any(Function));
    expect(makeRoutes({ readItems: { 'v1:john:3': 1 } }).home().props.onStartHere).toBeUndefined();
  });
});

describe('About, "Your notes stay on this phone"', () => {
  it('asks for Your data; the app\'s shell, which hears it, goes to Settings (AppShellOverlays.jsx)', () => {
    const { props, about } = makeRoutes({ navOrigin: { screen: 'home' } });
    about.props.onYourData();
    expect(takeYourDataAsk()).toBe(true);
    expect(props.goSettings).not.toHaveBeenCalled();
  });
});
