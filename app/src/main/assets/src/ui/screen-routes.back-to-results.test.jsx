// @ts-nocheck — a stub prop bag and stub cross-bundle globals, as screen-routes.bibleaudio.test.jsx
/* Back to results (search200 UX B1).
   ──────────────────────────────────────────────────────────────────
   From a search hit, the reader's ‹ went to the parent index: a letter could
   never get back to its results by the arrows, and a Bible chapter took two taps
   (chapter, then the book index's back). The brief look was also logged as
   reading progress (the frontier "12% · 4 min left", a completion at the end).
   The system back already returned to the results.

   For a visit the system back would end at the results (searchBackActive), the
   reading routes now hand their view:
     - navBack { onBack, label: 'results' }: the ‹ goes to the results, named so;
     - the back pill as "‹ Back to results" (backHint), with the same target;
     - markAsReadEnabled false on the place the hit opened (searchLanding), so the
       read tracker records nothing for the look. A neighbour reached by the
       arrows is reading again (the landing names one place), and so is the
       place itself once the reader reads it: useReadingPositionNav retires the
       landing on their own scroll or a stay (B1 review).
   These read the elements' props; nothing is mounted. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildScreenRoutes, INDEX_ROUTES, LETTER_VIEW_ROUTES, ENTRY_VIEW_ROUTES } from './screen-routes.jsx';
import { VolumeLetterIndex } from './components/VolumeLetterIndex.jsx';
import { ContentsLinks } from './components/RelatedGroups.jsx';
import { COLLECTIONS, READING_CHAIN } from '../data/scripture-resolution.js';

vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY; }, get colLetterArr() { return /** @type {any} */ (globalThis).colLetterArr; }, get colPreface() { return /** @type {any} */ (globalThis).colPreface; } }; });

const G = /** @type {any} */ (globalThis);
const STUBS = {
  LetterView: () => null,
  WtlbEntryView: () => null,
  BibleChapterView: () => null,
  MatthewChapterView: () => null,
  BibleStudyChapterView: () => null,
  ChapterIndex: () => null,
  ScreenLayout: ({ children }) => children,
  LibraryNav: () => null,
  MATTHEW: { id: 'matthew', title: 'Matthew', chapters: [{ num: 5 }] },
  colLetterArr: () => [],
  colPreface: () => null,
  COL_BY_KEY: new Map([
    ['two', { volKey: 'two', readKey: 'volume-two', letterScreen: 'vot-letter', indexScreen: 'vot-index', label: 'Volume Two' }],
    ['wtlb1', { volKey: 'wtlb1', readKey: 'wtlb-one', letterScreen: 'wtlb-one-entry', indexScreen: 'wtlb-one-index', label: 'Words To Live By: Part One' }],
  ]),
  AudioPlayer: { collectionHasAudio: () => false, sectionsFor: () => null, hasAudio: () => false },
};

beforeEach(() => {
  for (const [k, v] of Object.entries(STUBS)) G[k] = v;
  window.__votCorpus = { loaded: true, subscribe: () => () => {}, getVersion: () => 1 };
});
afterEach(() => {
  for (const k of Object.keys(STUBS)) delete G[k];
  delete window.__votCorpus;
  vi.restoreAllMocks();
});

const LETTER = { id: 'the-wide-path', title: 'The Wide Path', prevLetter: null, nextLetter: null };
const ENTRY = { id: 'faith-and-works', title: 'Faith AND Works', prevEntry: null, nextEntry: null };
const PILL = { title: 'The Last Trump', volumeLabel: 'Volume Two' };

function makeRoutes(overrides = {}) {
  const props = {
    screen: 'vot-letter', bookId: null, chapterNum: null, letterId: 'the-wide-path',
    studyId: null, studyChapterId: null,
    activeVolKey: 'two', activeLetter: LETTER,
    setScreen: vi.fn(), setLetterId: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(),
    setActiveReadKey: vi.fn(), setLastReadForVol: vi.fn(), setLastReadChapters: vi.fn(),
    fromSearch: true, setFromSearch: vi.fn(), setFromSurprise: vi.fn(), fromSurprise: false,
    fromWtlb: null, setFromWtlb: vi.fn(),
    fromMatthewChRef: { current: null }, setFromMatthewCh: vi.fn(),
    fromLetterRef: { current: [] }, backActive: false,
    backHint: null, tapThroughBack: vi.fn(),
    searchLanding: 'vot-letter:the-wide-path',
    fromSearchIndex: false, setFromSearchIndex: vi.fn(),
    setSurpriseAnchor: vi.fn(), surpriseAnchor: null,
    settings: { markAsRead: true }, activeReadKey: null, lastReadLetterMap: {}, lastReadChapters: {}, readItems: {},
    markRead: vi.fn(), unmarkRead: vi.fn(),
    isRead: () => false, getReadKey: (rk, id) => `${rk}:${id}`,
    boundaryConfig: () => ({}),
    goHome: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(), goNavOrigin: vi.fn(),
    goVolumesHome: vi.fn(), goColIdx: vi.fn(), goBibleIdx: vi.fn(), goMatthewIdx: vi.fn(), goScripturesHome: vi.fn(),
    selectBibleCh: vi.fn(), selectMatthewCh: vi.fn(),
    getStudyById: (id) => (id === 'purity' ? { slug: 'purity', title: 'Purity', chapters: [{ id: 'purity-ch1' }] } : null),
    getStudyChapter: () => ({ id: 'purity-ch1' }),
    studyReadKey: (slug) => 'bible-study-' + slug,
    openInAppLetter: vi.fn(), navigateToLink: vi.fn(), openLinkSidebar: vi.fn(), pushFromLetter: vi.fn(),
    theme: 'dark', setTheme: vi.fn(),
    mode: 'pdf', setMode: vi.fn(), showStudy: true, setShowStudy: vi.fn(),
    fromStudies: false, setFromStudies: vi.fn(),
    titleFocusHidden: false, setTitleFocusHidden: vi.fn(), headingsFocusHidden: false, setHeadingsFocusHidden: vi.fn(),
    gardenPage: 1, setGardenPage: vi.fn(),
    ...overrides,
  };
  return { routes: buildScreenRoutes(props), props };
}

/** The first element in a (possibly nested) element tree whose type is `type`. */
function find(el, type) {
  if (!el || typeof el !== 'object') return null;
  if (el.type === type) return el;
  const kids = el.props && el.props.children;
  for (const c of Array.isArray(kids) ? kids : [kids]) {
    const hit = find(c, type);
    if (hit) return hit;
  }
  return null;
}

const expectResultsTarget = (fn, props) => {
  fn();
  expect(props.setFromSearch).toHaveBeenCalledWith(false);
  expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
  expect(props.setScreen).toHaveBeenCalledWith('search');
};

describe('a letter opened from a search hit backs to the results', () => {
  it('the ‹ names the results and goes there, and so does the pill', () => {
    const { routes, props } = makeRoutes();
    const v = find(routes['vot-letter'](), G.LetterView);
    expect(v, 'the letter route did not render - this measured nothing').toBeTruthy();
    expect(v.props.navBack.label).toBe('results');
    expect(v.props.backHint).toEqual({ title: 'results', volumeLabel: null, plain: true });
    expectResultsTarget(v.props.navBack.onBack, props);
    props.setScreen.mockClear();
    v.props.onBack();   // the pill
    expect(props.setScreen).toHaveBeenCalledWith('search');
  });

  it('records nothing for the look: the read tracker is off on the place the hit opened', () => {
    const { routes } = makeRoutes();
    expect(find(routes['vot-letter'](), G.LetterView).props.markAsReadEnabled).toBe(false);
  });

  it('once the reader reads the place (the landing retired), the tracker is on and the ‹ still goes to the results', () => {
    const { routes } = makeRoutes({ searchLanding: null });
    const v = find(routes['vot-letter'](), G.LetterView);
    expect(v.props.markAsReadEnabled).toBe(true);
    expect(v.props.navBack.label).toBe('results');
  });

  it('a neighbour reached by the arrows is reading again (the ‹ still goes to the results)', () => {
    const { routes } = makeRoutes({ letterId: 'the-narrow-way', activeLetter: { ...LETTER, id: 'the-narrow-way' } });
    const v = find(routes['vot-letter'](), G.LetterView);
    expect(v.props.markAsReadEnabled).toBe(true);
    expect(v.props.navBack.label).toBe('results');
  });

  it('a WTLB entry does the same', () => {
    const { routes, props } = makeRoutes({ screen: 'wtlb-one-entry', letterId: 'faith-and-works', activeVolKey: 'wtlb1', activeLetter: ENTRY, searchLanding: 'wtlb-one-entry:faith-and-works' });
    const v = find(routes['wtlb-one-entry'](), G.WtlbEntryView);
    expect(v, 'the WTLB route did not render - this measured nothing').toBeTruthy();
    expect(v.props.navBack.label).toBe('results');
    expect(v.props.backHint).toEqual({ title: 'results', volumeLabel: null, plain: true });
    expect(v.props.markAsReadEnabled).toBe(false);
    expectResultsTarget(v.props.navBack.onBack, props);
  });

  it('a letter reached any other way keeps its own back, pill and tracker', () => {
    const { routes } = makeRoutes({ fromSearch: false, backHint: PILL, searchLanding: null });
    const v = find(routes['vot-letter'](), G.LetterView);
    expect(v.props.navBack).toBe(null);
    expect(v.props.backHint).toBe(PILL);
    expect(v.props.markAsReadEnabled).toBe(true);
  });

  it('a tap-through pill on top of the search visit wins (the system back pops it first)', () => {
    const { routes } = makeRoutes({ fromLetterRef: { current: [{ sourceScreen: 'vot-letter' }] }, backHint: PILL, backActive: true });
    const v = find(routes['vot-letter'](), G.LetterView);
    expect(v.props.navBack.label).toBe('Volume Two · The Last Trump');
    expect(v.props.backHint).toBe(PILL);
  });
});

describe('a Bible chapter opened from a search hit backs to the results in one tap', () => {
  const bible = (over = {}) => makeRoutes({
    screen: 'bible-ch', bookId: 'psalms', chapterNum: 23, letterId: null,
    book: { id: 'psalms', title: 'Psalms', chapters: [{ num: 22 }, { num: 23 }] }, chapter: { num: 23 },
    searchLanding: 'bible-ch:psalms:23', ...over,
  });

  it('the ‹ and the pill go to the results; the tracker is off for the look', () => {
    const { routes, props } = bible();
    const v = find(routes['bible-ch'](), G.BibleChapterView);
    expect(v, 'the bible-ch route did not render - this measured nothing').toBeTruthy();
    expect(v.props.navBack.label).toBe('results');
    expect(v.props.backHint).toEqual({ title: 'results', volumeLabel: null, plain: true });
    expect(v.props.markAsReadEnabled).toBe(false);
    expectResultsTarget(v.props.onTapThroughBack, props);
    expect(props.tapThroughBack).not.toHaveBeenCalled();
  });

  it('a chapter breadcrumbed from a WTLB entry keeps its own back', () => {
    const { routes } = bible({ fromWtlb: 'wtlb-one-entry' });
    const v = find(routes['bible-ch'](), G.BibleChapterView);
    expect(v.props.navBack).toBe(null);
  });
});

describe('a chapter a link opened: the ‹ goes back where the pill and the phone\'s Back go', () => {
  const at = (over = {}) => makeRoutes({
    screen: 'bible-ch', bookId: 'revelation', chapterNum: 14, letterId: null, fromSearch: false, searchLanding: null,
    book: { id: 'revelation', title: 'Revelation', chapters: [{ num: 14 }] }, chapter: { num: 14 },
    fromLetterRef: { current: [{ sourceScreen: 'vot-letter', sourceLetterTitle: 'The Last Trump' }] }, ...over,
  });

  it('from a footnote: back to the letter, named as the pill names it', () => {
    const { routes, props } = at({ backHint: PILL, backActive: true });
    const v = find(routes['bible-ch'](), G.BibleChapterView);
    expect(v.props.navBack.label).toBe('Volume Two · The Last Trump');
    v.props.navBack.onBack();
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    expect(props.goBibleIdx).not.toHaveBeenCalled();
  });

  it('from History, which has no pill: back to History', () => {
    const { routes } = at({ backActive: true, fromLetterRef: { current: [{ sourceScreen: 'history', sourceLetterTitle: 'History', silent: true }] } });
    expect(find(routes['bible-ch'](), G.BibleChapterView).props.navBack.label).toBe('History');
  });

  it('a Matthew study chapter does the same', () => {
    const { routes, props } = at({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5, chapter: { num: 5 }, backHint: PILL, backActive: true });
    find(routes['matthew-ch'](), G.MatthewChapterView).props.navBack.onBack();
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
  });

  it('a page Surprise me picked: back Home, the surprise spent', () => {
    const { routes, props } = at({ fromSurprise: true, fromLetterRef: { current: [] } });
    const { navBack } = find(routes['bible-ch'](), G.BibleChapterView).props;
    expect(navBack.label).toBe('Read');
    navBack.onBack();
    expect(props.setFromSurprise).toHaveBeenCalledWith(false);
    expect(props.goHome).toHaveBeenCalledTimes(1);
  });

  it('opened from its own book, or with the way back gone: up to the chapters', () => {
    const { routes } = at({ fromLetterRef: { current: [] } });
    expect(find(routes['bible-ch'](), G.BibleChapterView).props.navBack).toBe(null);
  });
});

describe('a letter-shaped page a link opened: its ‹ goes back there too, and the line over its title goes up', () => {
  const letterAt = (over = {}) => makeRoutes({ fromSearch: false, searchLanding: null, backHint: PILL, backActive: true,
    fromLetterRef: { current: [{ sourceScreen: 'vot-letter', sourceLetterTitle: 'The Last Trump' }] }, ...over });

  it('from a footnote: back to the letter he left; the volume is one tap up', () => {
    const { routes, props } = letterAt();
    const v = find(routes['vot-letter'](), G.LetterView);
    expect(v.props.navBack.label).toBe('Volume Two · The Last Trump');
    v.props.navBack.onBack();
    expect(props.tapThroughBack).toHaveBeenCalledTimes(1);
    v.props.onHome();
    expect(props.goColIdx).toHaveBeenCalledWith('two');
  });

  it('from Continue reading, which has no pill: back to Read', () => {
    const { routes } = letterAt({ backHint: null, fromLetterRef: { current: [{ sourceScreen: 'home', silent: true }] } });
    expect(find(routes['vot-letter'](), G.LetterView).props.navBack.label).toBe('Read');
  });

  it('from a link somebody sent, over the page he was on: back to that page, by its name', () => {
    const { routes } = letterAt({ backHint: null, fromLetterRef: { current: [{ sourceScreen: 'scriptures-home', sourceLetterTitle: null, silent: true }] } });
    expect(find(routes['vot-letter'](), G.LetterView).props.navBack.label).toBe('The Bible');
  });

  it('Words To Live By and a study part do the same', () => {
    const w = letterAt({ screen: 'wtlb-one-entry', letterId: 'faith-and-works', activeVolKey: 'wtlb1', activeLetter: ENTRY });
    expect(find(w.routes['wtlb-one-entry'](), G.WtlbEntryView).props.navBack.label).toBe('Volume Two · The Last Trump');
    const s = letterAt({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'purity-ch1', letterId: null });
    expect(find(s.routes['bible-study-chapter'](), G.BibleStudyChapterView).props.sharedViewProps.navBack.label).toBe('Volume Two · The Last Trump');
  });

  it('picked from its own contents: up to them', () => {
    const { routes } = letterAt({ backHint: null, backActive: false, fromLetterRef: { current: [] } });
    expect(find(routes['vot-letter'](), G.LetterView).props.navBack).toBe(null);
  });
});

describe('a Matthew study chapter and a study chapter do the same', () => {
  it('matthew-ch: the ‹, the pill and the tracker', () => {
    const { routes, props } = makeRoutes({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5, letterId: null, chapter: { num: 5 }, searchLanding: 'matthew-ch:5' });
    const v = find(routes['matthew-ch'](), G.MatthewChapterView);
    expect(v, 'the matthew-ch route did not render - this measured nothing').toBeTruthy();
    expect(v.props.navBack.label).toBe('results');
    expect(v.props.backHint).toEqual({ title: 'results', volumeLabel: null, plain: true });
    expect(v.props.markAsReadEnabled).toBe(false);
    expectResultsTarget(v.props.tapThroughBack, props);
  });

  it('bible-study-chapter: the shared view props carry it', () => {
    const { routes } = makeRoutes({ screen: 'bible-study-chapter', studyId: 'purity', studyChapterId: 'purity-ch1', letterId: null, searchLanding: 'bible-study-chapter:purity:purity-ch1' });
    const v = find(routes['bible-study-chapter'](), G.BibleStudyChapterView);
    expect(v, 'the study route did not render - this measured nothing').toBeTruthy();
    const shared = v.props.sharedViewProps;
    expect(shared.navBack.label).toBe('results');
    expect(shared.backHint).toEqual({ title: 'results', volumeLabel: null, plain: true });
    expect(shared.markAsReadEnabled).toBe(false);
  });
});

/* Track D (1): a book-level hit ("Open book index") lands on the book's chapter
   index; a chapter picked there went back to the results, skipping the index. The
   pick marks the chapter as picked from the index (fromSearchIndex); its ‹ then
   goes to the index (named for the book, no "Back to results" pill), and the
   index's own back still goes to the results. */
describe('a chapter picked from the index a search opened backs to that index, then the results', () => {
  const ROMANS = { id: 'romans', title: 'Romans', chapters: [{ num: 6 }, { num: 7 }] };
  const JUDE = { id: 'jude', title: 'Jude', chapters: [{ num: 1 }] };
  const at = (over = {}) => makeRoutes({ screen: 'bible-idx', bookId: 'romans', chapterNum: null, letterId: null, book: ROMANS, searchLanding: null, ...over });

  it('the book index marks a pick made during the search, and its back still names the results', () => {
    const { routes, props } = at();
    const idx = find(routes['bible-idx'](), G.ChapterIndex);
    expect(idx, 'the bible-idx route did not render - this measured nothing').toBeTruthy();
    expect(idx.props.backLabel).toBe('results');
    idx.props.onSelect(6);
    expect(props.setFromSearchIndex).toHaveBeenCalledWith(true);
    expect(props.selectBibleCh).toHaveBeenCalledWith(6);
  });

  it('a pick made outside a search marks nothing', () => {
    const { routes, props } = at({ fromSearch: false });
    find(routes['bible-idx'](), G.ChapterIndex).props.onSelect(6);
    expect(props.setFromSearchIndex).not.toHaveBeenCalledWith(true);
  });

  it('the chapter it opens backs to the index: no results label, no results pill', () => {
    const { routes, props } = at({ screen: 'bible-ch', chapterNum: 6, chapter: { num: 6 }, fromSearchIndex: true });
    const v = find(routes['bible-ch'](), G.BibleChapterView);
    expect(v, 'the bible-ch route did not render - this measured nothing').toBeTruthy();
    expect(v.props.navBack).toBe(null);
    expect(v.props.backHint).toBe(null);
    v.props.onIndex();
    expect(props.goBibleIdx).toHaveBeenCalled();
    expect(props.setFromSearchIndex).toHaveBeenCalledWith(false);
    expect(props.setScreen).not.toHaveBeenCalledWith('search');
  });

  it('a one-chapter book backs to the index it was picked from too', () => {
    const { routes, props } = at({ screen: 'bible-ch', bookId: 'jude', book: JUDE, chapterNum: 1, chapter: { num: 1 }, fromSearchIndex: true, genreId: 'general' });
    find(routes['bible-ch'](), G.BibleChapterView).props.onIndex();
    expect(props.goBibleIdx).toHaveBeenCalled();
    expect(props.goScripturesHome).not.toHaveBeenCalled();
    expect(props.setScreen).not.toHaveBeenCalledWith('scripture-genre');
  });

  it('a one-chapter book opened from the Bible backs to it, and its ‹ names it, not the book it is on', () => {
    const { routes, props } = at({ screen: 'bible-ch', bookId: 'jude', book: JUDE, chapterNum: 1, chapter: { num: 1 }, fromSearch: false });
    const v = find(routes['bible-ch'](), G.BibleChapterView);
    v.props.onIndex();
    expect(props.goScripturesHome).toHaveBeenCalled();
    expect(v.props.indexLabel).toBe('The Bible');
    const own = (over) => find(at({ screen: 'bible-ch', ...over }).routes['bible-ch'](), G.BibleChapterView).props.indexLabel;
    expect(own({ chapterNum: 6, chapter: { num: 6 }, fromSearch: false }), 'Romans 6: its own contents, named for the book').toBe('');
    expect(own({ bookId: 'jude', book: JUDE, chapterNum: 1, chapter: { num: 1 }, fromSearchIndex: true }), 'Jude, back to its page').toBe('');
  });

  it('the Matthew study index and its chapter do the same', () => {
    const a = makeRoutes({ screen: 'matthew-idx', bookId: 'matthew', chapterNum: null, letterId: null, searchLanding: null });
    const idx = find(a.routes['matthew-idx'](), G.ChapterIndex);
    expect(idx, 'the matthew-idx route did not render - this measured nothing').toBeTruthy();
    idx.props.onSelect(5);
    expect(a.props.setFromSearchIndex).toHaveBeenCalledWith(true);
    expect(a.props.selectMatthewCh).toHaveBeenCalledWith(5);
    const b = makeRoutes({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: 5, letterId: null, chapter: { num: 5 }, searchLanding: null, fromSearchIndex: true });
    const v = find(b.routes['matthew-ch'](), G.MatthewChapterView);
    expect(v.props.navBack).toBe(null);
    v.props.goMatthewIdx();
    expect(b.props.goMatthewIdx).toHaveBeenCalled();
    expect(b.props.setFromSearchIndex).toHaveBeenCalledWith(false);
  });
});

/* A letter opened from a volume index or the Listening Library is not a search hit
   (search200 audit 295/309, U08.2). The tab's find anchor from an older search still
   named the letter, so FindInUnit raised the old "1 of 1" pill and hit marks on it.
   Those opens now clear the anchor, as the list opens (_listOpen) already did. */
describe('a letter opened from a volume index or the Library drops an old search\'s find', () => {
  beforeEach(() => { G.VolumeLetterIndex = () => null; G.AudioLibraryScreen = () => null; });
  afterEach(() => { delete G.VolumeLetterIndex; delete G.AudioLibraryScreen; });

  it('a volume index pick clears the anchor', () => {
    const { routes, props } = makeRoutes({ screen: 'vot-index', fromSearch: false, searchLanding: null });
    const idx = find(routes['vot-index'](), G.VolumeLetterIndex);
    expect(idx, 'the vot-index route did not render - this measured nothing').toBeTruthy();
    idx.props.onSelect('the-wide-path');
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('vot-letter');
  });

  it('a Listening Library Text open clears the anchor', () => {
    const { routes, props } = makeRoutes({ screen: 'audio-library', fromSearch: false, searchLanding: null });
    expect(routes['audio-library'](), 'the audio-library route did not render - this measured nothing').toBeTruthy();
    window.__openAudioText({ key: 'two:the-wide-path' });
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('vot-letter');
  });
});

/* Search's Reading plans row (rp-c8s, mw18 C8): the row the search screen shows for "reading plan" opens the
   Reading plans screen, through the same goReadingPlans as More > Reading plans (so Back returns to the search). */
describe('search route: Reading plans row, and a page named', () => {
  beforeEach(() => { G.SearchScreen = () => null; G.COLLECTIONS = [{ volKey: 'three', indexScreen: 'vot-three-index' }]; });
  afterEach(() => { delete G.SearchScreen; delete G.COLLECTIONS; });
  it('hands SearchScreen goReadingPlans as onOpenPlans', () => {
    const goReadingPlans = vi.fn();
    const { routes } = makeRoutes({ screen: 'search', goReadingPlans, searchQuery: 'reading plan', setSearchQuery: vi.fn(), handleSearchSelect: vi.fn(), handleSearchCommand: vi.fn(), goSearchOrigin: vi.fn(), setSearchScope: vi.fn(), updateSetting: vi.fn() });
    const el = routes.search();
    expect(el.props.onOpenPlans).toBe(goReadingPlans);
  });

  /* 2026-12-23: a page of the app named in Search ("volume 3", "bookmarks") opens, and its Back returns to the results. */
  it('a page named in Search opens with its way back: a list of letters or the studies by the stack, another by the origin', () => {
    const go = (/** @type {string} */ to, over = {}) => {
      const { routes, props } = makeRoutes({ screen: 'search', searchQuery: 'x', setSearchQuery: vi.fn(), handleSearchSelect: vi.fn(), handleSearchCommand: vi.fn(), goSearchOrigin: vi.fn(), setSearchScope: vi.fn(),
        navOrigin: { screen: 'library-home' }, setNavOrigin: vi.fn(), handleVolumeSelect: vi.fn(), ...over });
      routes.search().props.onOpenPlace(to);
      return props;
    };
    const origin = { screen: 'search', label: 'Search', returnOrigin: { screen: 'library-home' } };
    for (const to of ['vot-three-index', 'studies-home']) {
      const p = go(to);
      expect(p.pushFromLetter, to).toHaveBeenCalledWith({ sourceScreen: 'search', sourceLetterTitle: 'Search', destSnapshot: { screen: to } });
      expect(p.setNavOrigin).not.toHaveBeenCalled();
      expect(p.setScreen).toHaveBeenCalledWith(to);
    }
    for (const to of ['bookmarks-index', 'settings', 'history']) {
      const p = go(to);
      expect(p.setNavOrigin, to).toHaveBeenCalledWith(origin);
      expect(p.setScreen).toHaveBeenCalledWith(to);
    }
    for (const to of ['scriptures-home', 'audio-library']) {
      const p = go(to);
      expect([p.setNavOrigin.mock.calls.length, p.setScreen.mock.lastCall]).toEqual([0, [to]]);
    }
    const garden = go('garden');
    expect(garden.handleVolumeSelect).toHaveBeenCalledWith('garden');
    expect(garden.setNavOrigin).toHaveBeenCalledWith({ ...origin, garden: true });
    expect(go('answers-home').setScreen).toHaveBeenCalledWith('answers-home');
  });
});

/* heart-6: the thirteen LetterView / WtlbEntryView routes come from one explicit list, never from COLLECTIONS by
   kind (that would turn answers-entry, which draws a view of its own, into a LetterView). */
describe('the letter and entry routes come from an explicit list (heart-6)', () => {
  it('names the ten letter routes and the three entry routes, and nothing letter-like by kind', () => {
    expect(LETTER_VIEW_ROUTES.map((r) => r[0])).toEqual(['vot-one-letter', 'vot-letter', 'vot-three-letter', 'vot-four-letter',
      'vot-five-letter', 'vot-six-letter', 'vot-seven-letter', 'vot-timothy-letter', 'vot-flock-letter', 'vot-rebuke-letter']);
    expect(ENTRY_VIEW_ROUTES.map((r) => r[0])).toEqual(['wtlb-one-entry', 'wtlb-two-entry', 'blessed-entry']);
    const all = [...LETTER_VIEW_ROUTES, ...ENTRY_VIEW_ROUTES].map((r) => r[0]);
    for (const own of ['answers-entry', 'holy-days-entry']) expect(all).not.toContain(own);
  });

  it('each route draws its view with its own volume and label', () => {
    G.COL_BY_KEY = new Map(COLLECTIONS.map((c) => [c.volKey, c]));
    for (const [route, k] of LETTER_VIEW_ROUTES) {
      const { routes } = makeRoutes({ screen: route, activeVolKey: k, fromSearch: false, searchLanding: null });
      const v = find(routes[route](), G.LetterView);
      expect(v, route).toBeTruthy();
      expect([v.props.volumeLabel, route], route).toEqual([G.COL_BY_KEY.get(k).label, G.COL_BY_KEY.get(k).letterScreen]);
      expect(v.props.letter, route).toBe(LETTER);
    }
    for (const [route, k] of ENTRY_VIEW_ROUTES) {
      const { routes } = makeRoutes({ screen: route, activeVolKey: k, activeLetter: ENTRY, letterId: ENTRY.id, fromSearch: false, searchLanding: null });
      const v = find(routes[route](), G.WtlbEntryView);
      expect(v, route).toBeTruthy();
      expect([v.props.partLabel, route], route).toEqual([G.COL_BY_KEY.get(k).label, G.COL_BY_KEY.get(k).letterScreen]);
      expect(v.props.entry, route).toBe(ENTRY);
      expect(typeof v.props.onNavToChapter, route).toBe('function');
    }
  });

  it('each collection has its contents page, under its own name, with what the website has under it (words-10)', () => {
    G.VolumeLetterIndex = VolumeLetterIndex;
    G.COL_BY_KEY = new Map(COLLECTIONS.map((c) => [c.volKey, c]));
    expect(INDEX_ROUTES.map((r) => r[1]).sort()).toEqual([...READING_CHAIN].sort());
    for (const [route, k] of INDEX_ROUTES) {
      const col = G.COL_BY_KEY.get(k), { routes, props } = makeRoutes({ screen: route, activeVolKey: k, fromSearch: false, searchLanding: null });
      const v = find(routes[route](), VolumeLetterIndex);
      expect([route, v && v.props.volumeTitle], k).toEqual([col.indexScreen, k.startsWith('wtlb') ? 'Words To Live By' : col.label]);
      expect([v.props.after.type, v.props.after.props.volKey, v.props.after.props.label, v.props.after.props.onNavigateToLink], k).toEqual([ContentsLinks, k, col.label, props.navigateToLink]);
    }
    delete G.VolumeLetterIndex;
  });
});
