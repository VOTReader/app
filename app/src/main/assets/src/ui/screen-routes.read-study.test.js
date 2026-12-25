// @ts-nocheck — classic-global screen contract, as AudioStudiesScreen.test.jsx and screen-routes.studyaudio.test.jsx
/* Fix list 42: tapping a locked To read study in Listen pushed a silent Back entry and then did nothing (selectStudy
   refuses a locked study), so the next Back seemed to do nothing. onReadStudy bails on a locked study before it
   pushes anything. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { buildScreenRoutes } from './screen-routes.jsx';
import { AudioStudiesScreen } from './screens/AudioStudiesScreen.jsx';

const G = /** @type {any} */ (globalThis);

function makeRoutes(over = {}) {
  const props = {
    screen: 'audio-library-studies', book: null, chapter: null, bookId: null, chapterNum: 1,
    settings: { bibleAudio: 'brm-kjv' },
    activeVolKey: null, activeLetter: null,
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
  return { props, routes: buildScreenRoutes(props) };
}

beforeEach(() => {
  G.AudioStudiesScreen = AudioStudiesScreen;
  G.ScreenLayout = ({ children, utility }) => React.createElement('main', null, utility ? React.createElement('h1', null, utility.title) : null, children);
  G.AudioPlayer = {
    subscribe: () => () => {},
    hasAudio: () => false,
    getShape: () => '0|',
    getState: () => ({ status: 'idle', queue: [], qi: 0 }),
  };
  G.AUDIO_MANIFEST = {};
});

afterEach(() => {
  cleanup();
  delete G.AudioStudiesScreen;
  delete G.ScreenLayout;
  delete G.AudioPlayer;
  delete G.AUDIO_MANIFEST;
  delete G.BIBLE_STUDIES;
  delete window.__openAudioText;
});

describe('onReadStudy pushes no Back step for a study it will not open (fix list 42)', () => {
  it('renders audio-library-studies with a locked study: clicking it does not call pushFromLetter or selectStudy', () => {
    const lockedStudy = {
      id: 'locked-study',
      slug: 'locked-study',
      title: 'Locked Study',
      locked: true,
      chapters: [{ id: 'locked-study-ch1', num: 1, title: 'One' }],
    };
    G.BIBLE_STUDIES = [lockedStudy];
    const { props, routes } = makeRoutes({
      getStudyById: vi.fn((id) => (id === 'locked-study' ? lockedStudy : null)),
    });
    render(routes['audio-library-studies']());
    fireEvent.click(screen.getByText('Locked Study').closest('button'));
    expect(props.pushFromLetter).not.toHaveBeenCalled();
    expect(props.selectStudy).not.toHaveBeenCalled();
  });

  it('renders audio-library-studies with an unlocked study: clicking it calls pushFromLetter and selectStudy', () => {
    const openStudy = {
      id: 'open-study',
      slug: 'open-study',
      title: 'Open Study',
      chapters: [{ id: 'open-study-ch1', num: 1, title: 'One' }],
    };
    G.BIBLE_STUDIES = [openStudy];
    const { props, routes } = makeRoutes({
      getStudyById: vi.fn((id) => (id === 'open-study' ? openStudy : null)),
    });
    render(routes['audio-library-studies']());
    fireEvent.click(screen.getByText('Open Study').closest('button'));
    expect(props.pushFromLetter).toHaveBeenCalledWith({
      sourceScreen: 'audio-library-studies',
      sourceLetterTitle: 'Studies',
      destSnapshot: { screen: 'bible-study-chapter', studyId: 'open-study', studyChapterId: 'open-study-ch1' },
      silent: true,
    });
    expect(props.selectStudy).toHaveBeenCalledWith('open-study');
  });
});