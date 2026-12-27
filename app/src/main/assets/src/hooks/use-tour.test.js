/* useTour — what a task of "What you can do" leaves behind when the reader does it himself (take). With the real
   controller and the real way back, for it is where the two meet: Done puts everything back, a finger on the thing
   leaves him on the page, and that page may not take the place of the letter he is reading. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTour } from './use-tour.js';
import { useFromLetterStack } from './use-from-letter-stack.js';
import { TourController } from '../utils/tour-controller.js';
import { FIRST_LETTER } from '../utils/tour-steps.js';
import { navHandoff } from '../utils/nav-handoff.js';
import { viewsOver } from '../utils/tab-view.js';

const HERE = { screen: 'about', letterId: 'the-holy-spirit', views: { about: { page: 'do' } } };
/** @type {any} */ let before;
beforeEach(() => { before = window.navHandoff; window.navHandoff = navHandoff; TourController._resetForTests(); });
afterEach(() => { window.navHandoff = before; TourController._resetForTests(); });

/** An app of one tab, on the page About. */
function app() {
  return renderHook(() => {
    const [tab, setTab] = React.useState(/** @type {any} */ ({ id: 't', fromLetterStack: [], ...HERE }));
    const put = (/** @type {string} */ k) => (/** @type {any} */ v) => setTab((/** @type {any} */ t) => ({ ...t, [k]: typeof v === 'function' ? v(t[k]) : v }));
    const nothing = () => {};
    // as the app does (use-page-turns.js): a page of About he is done with is let go
    const over = viewsOver(tab);
    React.useEffect(() => { if (over) put('views')({}); }, [over]);
    const way = useFromLetterStack({
      tabField: (k) => [tab[k] || null, put(k)], screen: tab.screen, letterId: tab.letterId,
      bookId: null, chapterNum: null, studyId: null, studyChapterId: null, journalEntryId: null,
      setScreen: put('screen'), setLetterId: put('letterId'),
      setBookId: nothing, setChapterNum: nothing, setStudyId: nothing, setStudyChapterId: nothing, setJournalEntryId: nothing,
    });
    useTour({
      goHome: () => put('screen')('home'), goScripturesHome: () => put('screen')('scriptures-home'),
      goJournalHub: () => put('screen')('journal-home'), goSettings: () => put('screen')('settings'),
      setScreen: put('screen'), setLetterId: put('letterId'), pushFromLetter: way.pushFromLetter,
      tabState: { tabs: [tab], activeTabIdx: 0, setTabs: (/** @type {any[]} */ ts) => setTab(ts[0]), setActiveTabIdx: nothing,
        updateActiveTab: (/** @type {any} */ fn) => setTab((/** @type {any} */ t) => ({ ...t, ...fn(t) })) },
      withLivePlace: (/** @type {any} */ t) => t, forgetLivePlace: nothing,
    });
    return { tab, way };
  }).result;
}

describe('useTour, a task done by hand', () => {
  it('on the sample letter: he only looks at it, and Back is the list he came from, on his own letter', () => {
    const at = app();
    act(() => TourController.show('highlight'));
    expect(at.current.tab).toMatchObject({ screen: FIRST_LETTER.screen, letterId: FIRST_LETTER.id });
    expect(at.current.tab.views).toEqual({});
    act(() => TourController.take());
    expect(at.current.tab.screen).toBe(FIRST_LETTER.screen);
    expect(at.current.way.aside).toBe(true);          // History's row says so, and Continue passes it over
    expect(at.current.way.backActive).toBe(true);
    expect(at.current.way.backHint).toBe(null);       // no line of words comes over the line under his finger
    act(() => at.current.way.tapThroughBack());
    expect(at.current.tab).toMatchObject({ ...HERE, fromLetterStack: [] });
  });

  it('on a page that is no reading there is nothing to keep', () => {
    const at = app();
    act(() => TourController.show('journal'));
    act(() => TourController.take());
    expect(at.current.tab).toMatchObject({ screen: 'journal-home', fromLetterStack: [] });
  });

  it('Done puts him back, with no way back left over', () => {
    const at = app();
    act(() => TourController.show('highlight'));
    act(() => TourController.next());
    expect(at.current.tab).toMatchObject({ ...HERE, fromLetterStack: [] });
  });
});
