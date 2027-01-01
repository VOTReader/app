// @ts-nocheck — the routes are built with a stub prop bag, as the screen-routes tests do
/* app-sections: every screen has a place at the bottom (the layout pass, 2026-11-10). */
import { describe, it, expect, vi } from 'vitest';
import { SECTIONS, tabTap } from './app-sections.js';
import { buildScreenRoutes } from '../ui/screen-routes.jsx';

function routeKeys() {
  const props = {
    screen: 'home', book: null, chapter: null, bookId: null, chapterNum: 1,
    settings: { bibleAudio: 'brm-kjv' }, activeVolKey: null, activeLetter: null,
    boundaryConfig: vi.fn(() => ({})), readHistory: [],
    goNavOrigin: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(),
    getStudyById: vi.fn(() => null), studyReadKey: vi.fn((s) => 'bible-study-' + s),
    setActiveReadKey: vi.fn(), setLastReadChapters: vi.fn(), setLastReadForVol: vi.fn(),
    setGenreId: vi.fn(), navigateToLink: vi.fn(), clearHistory: vi.fn(), pruneHistoryDay: vi.fn(),
    theme: 'dark', setTheme: vi.fn(), setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
    setStudyId: vi.fn(), setStudyChapterId: vi.fn(), setNavOrigin: vi.fn(), navOrigin: null, pushFromLetter: vi.fn(),
    fromSearch: false, setFromSearch: vi.fn(), fromStudies: false, setFromStudies: vi.fn(),
    genreId: null, setSurpriseAnchor: vi.fn(), audioColKey: null, setAudioColKey: vi.fn(),
    goStudiesHome: vi.fn(), goScripturesHome: vi.fn(), goHome: vi.fn(), goBibleIdx: vi.fn(),
    selectMatthewCh: vi.fn(), selectBibleCh: vi.fn(), selectStudy: vi.fn(), selectStudyChapter: vi.fn(),
    activeReadKey: null, lastReadChapters: {}, getReadKey: vi.fn(() => 'k'), readKeyFor: vi.fn(() => 'k'),
    isRead: vi.fn(() => false), setFromWtlb: vi.fn(), gardenPage: 1, setGardenPage: vi.fn(),
    toggleSetting: vi.fn(), updateSetting: vi.fn(), titleFocusHidden: false, setTitleFocusHidden: vi.fn(),
    headingsFocusHidden: false, setHeadingsFocusHidden: vi.fn(), mode: 'read', setMode: vi.fn(),
    showStudy: false, setShowStudy: vi.fn(), surpriseAnchor: null,
  };
  return Object.keys(buildScreenRoutes(props));
}

describe('app-sections', () => {
  it('every screen key in screen-routes has a place, and the map names no screen that does not exist', () => {
    const keys = routeKeys();
    expect(keys.length).toBeGreaterThan(60);
    const missing = keys.filter((k) => !Object.prototype.hasOwnProperty.call(SECTIONS, k));
    expect(missing, 'screens with no entry in SECTIONS').toEqual([]);
    // 'plan-end' and 'plan-garden' are drawn by their registered kinds (utils/page-turn.js registerPageKind), not by a route.
    const extra = Object.keys(SECTIONS).filter((k) => !keys.includes(k) && !['plan-end', 'plan-garden'].includes(k));
    expect(extra, 'SECTIONS entries with no route').toEqual([]);
    // Each one belongs to exactly one tab, keeps the tab you came from, or is a full-height page (no bar).
    for (const k of keys) {
      const s = SECTIONS[k];
      expect(s.bar ? ['read', 'listen', 'library', 'keep'].includes(s.tab) : s.tab === null, k).toBe(true);
    }
  });

  it('a tap on the lit tab at its root scrolls to the top; anywhere else it opens the root', () => {
    expect(tabTap('read', 'home')).toBe('top');
    expect(tabTap('read', 'volumes-home')).toBe('root');
    expect(tabTap('listen', 'audio-library')).toBe('top');
    expect(tabTap('listen', 'home')).toBe('root');
    expect(tabTap('library', 'notes-index')).toBe('root');
    expect(tabTap('library', 'library')).toBe('top');
  });
});
