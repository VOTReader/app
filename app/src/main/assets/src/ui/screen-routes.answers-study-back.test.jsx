// @ts-nocheck — free-var globals stubbed per test; the props stub follows screen-routes.songs-back.test.jsx
/* reading2-1 (audit 2026-11-23): a study link in an Answers topic opened the study with no way back recorded, so
   the pill never showed and Back went to Studies. The link now records the topic as a tap-through source, with the
   destination selectStudy really lands on: the single page of a one-part study, or the index of a study in parts. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from './screen-routes.jsx';
import { COL_BY_KEY, COLLECTIONS } from '../data/scripture-resolution.js';
import { setReadingHost, readingHost, registerReadingList } from '../utils/reading-list.js';

const STUDIES = {
  'in-parts': { id: 'in-parts', slug: 'in-parts', title: 'A Study In Parts', chapters: [{ id: 'p1' }, { id: 'p2' }] },
  'one-page': { id: 'one-page', slug: 'one-page', title: 'One Page', chapters: [{ id: 'only' }] },
  'by-name': { id: 'by-name', slug: 'by-name', title: 'By Name', chapters: [{ id: 'n1', title: 'Introduction', blocks: [] },
    { id: 'n2', title: 'PART 2 - Q & A: What is the Fate of the Wicked?', blocks: [{ type: 'para', segments: [] }, { type: 'heading', text: '(*Verses Often Stumbled Over)' }] }] },
  'locked': { id: 'locked', slug: 'locked', title: 'Locked', locked: true, chapters: [{ id: 'x' }] },
};

function topicNav(over = {}) {
  const props = {
    screen: 'answers-entry', letterId: 'the-topic', book: null, chapter: null, bookId: null, chapterNum: null,
    settings: {},
    activeVolKey: 'answers', activeLetter: { id: 'the-topic', title: 'Who Is The Holy Spirit?' },
    boundaryConfig: vi.fn(() => ({})),
    readHistory: [],
    goNavOrigin: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(),
    getStudyById: vi.fn((id) => STUDIES[id] || null),
    studyReadKey: vi.fn((slug) => 'bible-study-' + slug),
    setActiveReadKey: vi.fn(), setLastReadChapters: vi.fn(), setLastReadForVol: vi.fn(),
    setGenreId: vi.fn(), navigateToLink: vi.fn(),
    theme: 'dark', setTheme: vi.fn(),
    setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
    setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
    setNavOrigin: vi.fn(), navOrigin: null, pushFromLetter: vi.fn(),
    fromSearch: false, setFromSearch: vi.fn(), fromStudies: false, setFromStudies: vi.fn(),
    genreId: null, setSurpriseAnchor: vi.fn(),
    goStudiesHome: vi.fn(), goScripturesHome: vi.fn(), goHome: vi.fn(), goBibleIdx: vi.fn(),
    selectMatthewCh: vi.fn(), selectBibleCh: vi.fn(), selectStudy: vi.fn(), selectStudyChapter: vi.fn(),
    activeReadKey: null, lastReadChapters: {},
    markRead: vi.fn(), unmarkRead: vi.fn(),
    getReadKey: vi.fn(() => 'k'), readKeyFor: vi.fn(() => 'k'), isRead: vi.fn(() => false),
    surpriseAnchor: null,
    ...over,
  };
  const el = buildScreenRoutes(props)['answers-entry']();
  return { props, nav: el.props.answers, link: el.props.onInAppLink, done: el.props.onMarkRead };
}

beforeEach(() => {
  globalThis.COL_BY_KEY = COL_BY_KEY;
  globalThis.ANSWERS = [];
  globalThis.COLLECTIONS = COLLECTIONS;
  globalThis.WtlbEntryView = () => null;
  window.__answersCorpus = { loaded: true };
  window.__votCorpus = { loaded: true };
});
afterEach(() => {
  delete globalThis.COL_BY_KEY; delete globalThis.COLLECTIONS; delete globalThis.ANSWERS; delete globalThis.WtlbEntryView;
  delete window.__answersCorpus; delete window.__votCorpus;
  vi.restoreAllMocks();
});

describe('reading2-1: a study link in an Answers topic keeps the way back', () => {
  it("the commandment's sheet: the chapter it opens names the topic as its way back, not the Answers page", () => {
    const { props, nav } = topicNav();
    nav.goToRef('Exodus 20:8');
    expect(props.navigateToLink).toHaveBeenCalledWith({ type: 'bible', bookId: 'exodus', chapter: 20, verse: 8 }, { sourceLetterTitle: 'Who Is The Holy Spirit?' });
  });

  it('a study in parts: the entry names the topic and waits on the study index', () => {
    const { props, nav } = topicNav();
    nav.openStudy('in-parts', 'https://example.invalid/study');
    expect(props.pushFromLetter).toHaveBeenCalledTimes(1);
    const e = props.pushFromLetter.mock.calls[0][0];
    expect(e.sourceScreen).toBe('answers-entry');
    expect(e.sourceLetterId).toBe('the-topic');
    expect(e.sourceLetterTitle).toBe('Who Is The Holy Spirit?');
    expect(e.destSnapshot).toEqual(expect.objectContaining({ screen: 'bible-study-index', studyId: 'in-parts', studyChapterId: null }));
    expect(props.selectStudy).toHaveBeenCalledWith('in-parts');
  });

  it('a one-page study: the entry waits on that page', () => {
    const { props, nav } = topicNav();
    nav.openStudy('one-page');
    const e = props.pushFromLetter.mock.calls[0][0];
    expect(e.destSnapshot).toEqual(expect.objectContaining({ screen: 'bible-study-chapter', studyId: 'one-page', studyChapterId: 'only' }));
  });

  it('a locked study stays in the app, as before: no web page, no back entry', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { props, nav } = topicNav();
    nav.openStudy('locked', 'https://example.invalid/locked');
    expect(open).not.toHaveBeenCalled();
    expect(props.pushFromLetter).not.toHaveBeenCalled();
  });

  it('a study the app does not have opens its web page and records nothing', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { props, nav } = topicNav();
    nav.openStudy('not-here', 'https://example.invalid/missing');
    expect(props.pushFromLetter).not.toHaveBeenCalled();
    expect(props.selectStudy).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  });
});

/* answers-12 (12-24): a link to one part of a study opened the study's contents, and in the first seconds, before the
   studies' file was there, the website in a new page. */
describe('a link that names a part of a study', () => {
  afterEach(() => { delete globalThis.loadBibleStudies; document.body.innerHTML = ''; });

  it('opens that part, and the way back waits on it', () => {
    const { props, nav } = topicNav();
    nav.openStudy('by-name', 'https://example.invalid/s', 'PART_2_-_Q_&_A:_What_is_the_Fate_of_the_Wicked?');
    expect(props.selectStudyChapter).toHaveBeenCalledWith('by-name', 'n2');
    expect(props.selectStudy).not.toHaveBeenCalled();
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);   // the part's own top
    expect(props.pushFromLetter.mock.calls[0][0].destSnapshot).toMatchObject({ screen: 'bible-study-chapter', studyId: 'by-name', studyChapterId: 'n2' });
  });

  it('a section inside a part: that part, at the section', () => {
    const { props, nav } = topicNav();
    nav.openStudy('by-name', 'https://example.invalid/s', '(*Verses_Often_Stumbled_Over)');
    expect(props.selectStudyChapter).toHaveBeenCalledWith('by-name', 'n2');
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(expect.objectContaining({ type: 'excerpt', letterId: 'n2', para: 1 }));
  });

  it('a name the study does not have opens the study', () => {
    const { props, nav } = topicNav();
    nav.openStudy('by-name', 'https://example.invalid/s', 'No_Such_Part');
    expect(props.selectStudy).toHaveBeenCalledWith('by-name');
  });

  it('before the studies are on the page it waits for them; when they do not come it says so and stays in the app', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    let there = false, came;
    globalThis.loadBibleStudies = vi.fn(() => new Promise((r) => { came = r; }));
    const { props, nav } = topicNav({ getStudyById: vi.fn((id) => (there ? STUDIES[id] : null)) });
    nav.openStudy('by-name', 'https://example.invalid/s', 'PART_2_-_Q_&_A:_What_is_the_Fate_of_the_Wicked?');
    expect(props.pushFromLetter).not.toHaveBeenCalled();
    there = true; came(true);
    await vi.waitFor(() => expect(props.selectStudyChapter).toHaveBeenCalledWith('by-name', 'n2'));
    there = false;
    nav.openStudy('by-name', 'https://example.invalid/s', 'x');
    came(false);
    await vi.waitFor(() => expect(document.body.textContent).toContain('Couldn’t load the study.'));
    expect(open).not.toHaveBeenCalled();
    expect(props.pushFromLetter).toHaveBeenCalledTimes(1);
  });
});

/* notes-16: "Regarding The Holy Days" names a page that lists letters; the link opened its first letter, or the web. */
describe('a link to a whole collection', () => {
  it('opens the collection\'s own list', () => {
    const { props, link } = topicNav();
    link({ collection: 'Volume Seven' });
    expect(props.navigateToLink.mock.calls[0][0]).toEqual({ screen: 'vot-seven-index' });
    link({ collection: 'Regarding The Holy Days' });
    expect(props.navigateToLink.mock.calls[1][0]).toEqual({ screen: COL_BY_KEY.get('holydays').indexScreen });
  });
});

/* 12-27: "Browse all topics" in a plan's topic opened the landing with no way back: Back went Home, and the plan was left. */
describe('the landing, from a topic', () => {
  const prior = readingHost();
  afterEach(() => { setReadingHost(prior); });
  const leave = (tab, open) => {
    setReadingHost({ tab: () => ({ screen: 'answers-entry', letterId: 'the-topic', ...tab }) });
    const { props, nav } = topicNav({ settings: { searchEnabled: false } });
    open(nav);
    return [props.navigateToLink.mock.calls, props.setScreen.mock.calls];
  };

  it('in a plan it is a side trip, as what any link there opens is; in his own reading it is the way up', () => {
    registerReadingList('pathplan', (id) => ({ id, next: () => null, prev: () => null, Bar: () => null }));
    const side = [[{ screen: 'answers-home' }, { sourceLetterTitle: 'Who Is The Holy Spirit?' }]];
    for (const open of [(n) => n.openLanding(), (n) => n.searchLibrary('new moon')]) {   // Search switched off: the landing's own finder
      expect(leave({ listId: 'pathplan:1', listAt: 'answers:the-topic' }, open)).toEqual([side, []]);
      expect(leave({}, open)).toEqual([[], [['answers-home']]]);
    }
  });

  it('its Back returns there', () => {
    const back = (over) => {
      const { props } = topicNav({ screen: 'answers-home', letterId: null, tapThroughBack: vi.fn(), ...over });
      const el = buildScreenRoutes(props)['answers-home']();
      el.props.onBack();
      return [el.props.backTo, props.tapThroughBack.mock.calls.length, props.goHome.mock.calls.length];
    };
    expect(back({ backHint: { title: 'Who Is The Holy Spirit?', volumeLabel: null } })).toEqual(['Who Is The Holy Spirit?', 1, 0]);
    expect(back({ backHint: null })).toEqual([undefined, 0, 1]);
  });
});

/* 12-27: a plan's topic, read to its end, moved the Answers page's "Continue" from the reader's own place to the topic
   after the plan's. A plan never moves the reader's own reading (utils/plan-mode.js). */
describe('a topic read to its end', () => {
  const prior = readingHost();
  afterEach(() => { setReadingHost(prior); localStorage.removeItem('vot-answers-path'); });
  const read = (tab) => {
    setReadingHost({ tab: () => ({ screen: 'answers-entry', letterId: 'the-topic', ...tab }) });
    const { props, done } = topicNav();
    done();
    return [props.markRead.mock.calls.length, localStorage.getItem('vot-answers-path')];
  };

  it('is the reader\'s new place in Answers; read for a plan it is read, and his place stays', () => {
    registerReadingList('pathplan', (id) => ({ id, next: () => null, prev: () => null, Bar: () => null }));
    localStorage.setItem('vot-answers-path', 'his-own');
    expect(read({ listId: 'pathplan:1', listAt: 'answers:the-topic' })).toEqual([1, 'his-own']);
    // and so for a topic a link of the plan's page led to, while Back still leads into the plan
    const plan = { listId: 'pathplan:1', listAt: 'answers:regarding-pride' };
    expect(read({ ...plan, fromLetterStack: [{ sourceScreen: 'answers-entry', sourceLetterId: 'regarding-pride', sourceLetterTitle: 'Regarding Pride' }] })).toEqual([1, 'his-own']);
    // no way back to the plan left: he reads for himself again
    expect(read(plan)).toEqual([1, 'the-topic']);
    localStorage.setItem('vot-answers-path', 'his-own');
    expect(read()).toEqual([1, 'the-topic']);
  });
});
