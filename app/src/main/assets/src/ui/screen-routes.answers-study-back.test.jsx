// @ts-nocheck — free-var globals stubbed per test; the props stub follows screen-routes.songs-back.test.jsx
/* reading2-1 (audit 2026-11-23): a study link in an Answers topic opened the study with no way back recorded, so
   the pill never showed and Back went to Studies. The link now records the topic as a tap-through source, with the
   destination selectStudy really lands on: the single page of a one-part study, or the index of a study in parts. */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes } from './screen-routes.jsx';
import { COL_BY_KEY, COLLECTIONS } from '../data/scripture-resolution.js';
import { registerReadingList, setReadingHost, tabNavOf } from '../utils/reading-list.js';
import { placeOfKey } from '../utils/reading-order.js';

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
  const routes = buildScreenRoutes(props), el = routes['answers-entry']();
  return { props, routes, nav: el.props.answers, link: el.props.onInAppLink };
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

/* plans: the Introduction's "Browse all topics" went out of a reading plan, and Back from there was Home. */
describe('a topic\'s link to every topic', () => {
  const read = (over) => {
    const tab = { id: 'a', ...tabNavOf(placeOfKey('answers:the-topic')), listId: 'plan:p1:0', listAt: 'answers:the-topic', fromLetterStack: [], ...over };
    setReadingHost({ tab: () => tab, patch: () => {} });
    const { props, nav } = topicNav();
    nav.openLanding();
    expect(props.setScreen).toHaveBeenCalledWith('answers-home');
    return props;
  };
  beforeEach(() => { registerReadingList('plan', (id) => ({ id, next: () => null, prev: () => null, Bar: () => null })); });
  afterEach(() => { setReadingHost(null); registerReadingList('plan', () => null); });

  it('in a plan it is a side trip: Back, the page\'s own and the phone\'s, is the reading', () => {
    expect(read().pushFromLetter.mock.calls[0][0]).toEqual({ sourceScreen: 'answers-entry', sourceLetterId: 'the-topic', sourceLetterTitle: 'Who Is The Holy Spirit?', destSnapshot: { screen: 'answers-home' } });
    const tapThroughBack = vi.fn(), goHome = vi.fn();
    const draw = (over) => { let el = null; const find = (n) => { if (!n || typeof n !== 'object') return; if (n.type && n.type.name === 'AnswersHome') el = n; else [].concat((n.props && n.props.children) || []).forEach(find); }; find(topicNav({ screen: 'answers-home', tapThroughBack, goHome, ...over }).routes['answers-home']()); return el.props; };
    const home = draw({ backActive: true, backHint: { title: 'Who Is The Holy Spirit?' } });
    expect(home.backLabel).toBe('Who Is The Holy Spirit?');
    home.onBack(); expect(tapThroughBack).toHaveBeenCalled(); expect(goHome).not.toHaveBeenCalled();
    draw({}).onBack(); expect(goHome).toHaveBeenCalled();
  });
  it('outside one it is Answers\' own first page, as before', () => {
    expect(read({ listId: null, listAt: null }).pushFromLetter).not.toHaveBeenCalled();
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
