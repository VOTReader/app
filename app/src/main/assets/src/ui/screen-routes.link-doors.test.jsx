// @ts-nocheck — free-var globals stubbed per test; the routes are built with the same props stub as screen-routes.scripture-web-door.test.jsx
/* A friend's link to one of the Garden's pictures, or to a plan, opened while the reader is somewhere (break2, 2026-12-24):
   Back returns to the page he was on, not to Home or the Library, and what the link's page takes the place of comes back
   with it: his own page of the Garden, the plan he was putting together (app.jsx goNavOrigin puts them back). */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from './screen-routes.jsx';
import { setReadingHost } from '../utils/reading-list.js';
import { openPlanNav, popPlanView, keepDraft, planNavStack, keptDraft, _resetPlanNavForTests } from '../utils/plan-nav.js';

function makeRoutes(over = {}) {
  const props = {
    screen: 'bible-ch', book: null, chapter: null, bookId: 'john', chapterNum: 3,
    settings: { bibleAudio: 'brm-kjv' },
    activeVolKey: null, activeLetter: null, letterId: null, studyId: null, studyChapterId: null,
    boundaryConfig: vi.fn(() => ({})),
    readHistory: [],
    goNavOrigin: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(),
    getStudyById: vi.fn(() => null),
    studyReadKey: vi.fn((slug) => 'bible-study-' + slug),
    setActiveReadKey: vi.fn(),
    setLastReadChapters: vi.fn(), setLastReadForVol: vi.fn(),
    setGenreId: vi.fn(), navigateToLink: vi.fn(),
    clearHistory: vi.fn(), pruneHistoryDay: vi.fn(),
    theme: 'dark', setTheme: vi.fn(),
    setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
    setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
    setNavOrigin: vi.fn(), navOrigin: null, pushFromLetter: vi.fn(),
    fromSearch: false, setFromSearch: vi.fn(),
    fromStudies: false, setFromStudies: vi.fn(),
    genreId: null, setSurpriseAnchor: vi.fn(),
    audioColKey: null, setAudioColKey: vi.fn(),
    goStudiesHome: vi.fn(), goScripturesHome: vi.fn(), goHome: vi.fn(),
    goBibleIdx: vi.fn(),
    selectMatthewCh: vi.fn(), selectBibleCh: vi.fn(), selectStudy: vi.fn(), selectStudyChapter: vi.fn(),
    activeReadKey: null, lastReadChapters: {},
    getReadKey: vi.fn(() => 'k'), readKeyFor: vi.fn(() => 'k'),
    isRead: vi.fn(() => false),
    setFromWtlb: vi.fn(),
    gardenPage: 1, setGardenPage: vi.fn(),
    toggleSetting: vi.fn(), updateSetting: vi.fn(),
    titleFocusHidden: false, setTitleFocusHidden: vi.fn(),
    headingsFocusHidden: false, setHeadingsFocusHidden: vi.fn(),
    mode: 'read', setMode: vi.fn(), showStudy: false, setShowStudy: vi.fn(),
    surpriseAnchor: null,
    ...over,
  };
  const routes = buildScreenRoutes(props);
  return { props, routes };
}


const LETTER = { screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'the-wide-path' };
let tab;
beforeEach(() => {
  tab = { id: 'a', screen: 'vot-letter', plansAt: null, fromLetterStack: [], navOrigin: null };
  setReadingHost({ tab: () => tab, patch: (p) => { tab = { ...tab, ...p(tab) }; } });
  globalThis.GardenPosStore = { get: vi.fn(() => 57), set: vi.fn() };
});
afterEach(() => { setReadingHost(null); _resetPlanNavForTests(); delete globalThis.GardenPosStore; });

describe('a link to one of the Garden\'s pictures', () => {
  it('from a letter: Back is that letter, and his own page of the Garden is kept with it', () => {
    const was = { screen: 'library' };
    const { props } = makeRoutes({ ...LETTER, navOrigin: was, handleVolumeSelect: vi.fn() });
    expect(window.__openGarden('9')).toBe(true);
    expect(props.setGardenPage).toHaveBeenCalledWith(9);
    expect(props.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'vot-letter', letterId: 'the-wide-path', garden: true, gardenPage: 57, returnOrigin: was });
  });
  /* 2026-12-27: a new reader came by a friend's link to page 9, read on to 41 and pressed Back: "his own page" was the 1 every
     tab begins with, and Back put him there. */
  it('a reader with no page of his own yet: none is noted, so where the link has led him stays his', () => {
    globalThis.GardenPosStore.get.mockReturnValue(0);
    const { props } = makeRoutes({ ...LETTER, handleVolumeSelect: vi.fn() });
    window.__openGarden('9');
    expect(props.setNavOrigin.mock.calls.pop()[0].gardenPage).toBeFalsy();
  });
  it('the page the link names comes last: the Garden\'s own opening goes to the page kept on the phone', () => {
    const { props } = makeRoutes({ ...LETTER, handleVolumeSelect: vi.fn() });
    window.__openGarden('9');
    expect(props.handleVolumeSelect.mock.invocationCallOrder[0]).toBeLessThan(props.setGardenPage.mock.invocationCallOrder[0]);
  });
  it('from the Garden itself: Back is the page he was looking at', () => {
    const { props } = makeRoutes({ screen: 'garden-view', gardenPage: 30, handleVolumeSelect: vi.fn() });
    window.__openGarden('1');
    expect(props.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'garden-view', garden: true, gardenPage: 30 });
  });
});

describe('every door names the whole page it was opened from, or the way back that led there is dropped', () => {
  it('a plan over a page of the Garden: that page of it', () => {
    const { props } = makeRoutes({ screen: 'garden-view', gardenPage: 9 });
    window.__openPlan('psalms:30');
    expect(props.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'garden-view', gardenPage: 9 });
  });
  it('songs, over a chapter and over an entry being written', () => {
    const { props } = makeRoutes({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    window.__openSongs([{ k: 'hub' }], '');
    expect(props.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'bible-ch', bookId: 'john', chapterNum: 3 });
    const e = makeRoutes({ screen: 'journal-editor', journalEntryId: 'e1' }).props;
    window.__openSongs([{ k: 'hub' }], '');
    expect(e.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'journal-editor', journalEntryId: 'e1' });
  });
});

describe('a link to a plan', () => {
  it('from a letter: Back is that letter', () => {
    const { props } = makeRoutes(LETTER);
    expect(window.__openPlan('psalms:30')).toBe(true);
    expect(props.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'vot-letter', letterId: 'the-wide-path' });
    expect([keptDraft().id, keptDraft().set.name, keptDraft().set.pace.mode]).toEqual(['new', 'Psalms', 'by']);
  });
  it('over a plan he is putting together: his own is kept with the way back', () => {
    tab.screen = 'reading-plans';
    openPlanNav([{ v: 'home' }, { v: 'add', id: 'new' }, { v: 'add', id: 'new', shelf: 'bible' }]);
    keepDraft({ id: 'new', picks: [{ t: 'b', id: 'ruth', some: null }] });
    const { props } = makeRoutes({ screen: 'reading-plans' });
    window.__openPlan('psalms:30');
    const o = props.setNavOrigin.mock.calls.pop()[0];
    expect(o.screen).toBe('reading-plans');
    expect(o.plansAt).toMatchObject({ stack: [{ v: 'home' }, { v: 'add', id: 'new' }, { v: 'add', id: 'new', shelf: 'bible' }], draft: { id: 'new', picks: [{ id: 'ruth' }] } });
    expect(planNavStack(), 'that plan, ready to start').toEqual([{ v: 'change', id: 'new' }]);
  });
  it('its settings stand alone: under it lay the plan he follows, a page he had not been on', () => {
    makeRoutes(LETTER);
    window.__openPlan('psalms:30');
    expect(popPlanView()).toBe(false);
  });
});

describe('one of the app\'s pages by its address', () => {
  it('opens it, with Back to the page he was on; a name no page has opens nothing', () => {
    const { props } = makeRoutes(LETTER);
    expect(window.__openPage('settings')).toBe(true);
    expect(props.setScreen).toHaveBeenLastCalledWith('settings');
    expect(props.setNavOrigin.mock.calls.pop()[0]).toMatchObject({ screen: 'vot-letter', letterId: 'the-wide-path' });
    for (const [name, screen, set, id] of [['book-of-revelation', 'bible-idx', 'setBookId', 'revelation'], ['purity', 'bible-study-index', 'setStudyId', 'purity'],
      ['answers-3', 'answers-group', 'setLetterId', '3'], ['listen-bible-web', 'audio-library-collection', 'setAudioColKey', 'bible-web']]) {
      expect(window.__openPage(name), name).toBe(true);
      expect(props.setScreen, name).toHaveBeenLastCalledWith(screen);
      expect(props[set], name).toHaveBeenLastCalledWith(id);
    }
    props.setScreen.mockClear();
    for (const name of ['no-such-page', '', 'the-wide-path']) expect(window.__openPage(name), name).toBe(false);   // (a reading page opens as a link does)
    expect(props.setScreen).not.toHaveBeenCalled();
  });
});
