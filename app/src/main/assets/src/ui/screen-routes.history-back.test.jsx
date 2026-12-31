/* Wave 0 — screen-routes navigation/back tests.
   ──────────────────────────────────────────────
   P1-12 (History return path): History's onSelect was the only content
   entry point that set nav state directly with no origin capture, so
   Back from the entry never returned to History. It now routes through
   navigateToLink (the same fromLetter-stack origin capture the Library
   index screens use) with sourceLetterTitle 'History', keeping the
   setActiveReadKey dwell-gate bookkeeping navigateToLink doesn't do.

   Phase 3 (back-pill sweep): History is the ONE link surface that must NOT
   raise a "‹ Back to …" pill, so the meta now carries `silent: true`. The
   back-stack entry is still pushed and Back still unwinds to History —
   only the visible pill is suppressed (useFromLetterStack's backHint
   returns null for a silent top, while backActive stays true). Removing
   the entry outright would resurrect the filed P1-12 bug.

   Sticky-genre fix: entering content from History or selecting a search
   result is a non-genre entry — genreId must be cleared so a later
   index-level Back can't misroute into a genre visited in an earlier
   session leg.

   matthew-idx back parity: matthew-idx's Back skipped its parent hub
   (went Home while bible-idx goes to genre/scriptures) and neither index
   consumed fromSearch. Both ChapterIndex onBack props + their backLabel
   tooltips now mirror the hardware-back branches in use-android-back.js.

   navigation-tabs-1 (link-outs must not overwrite navOrigin): six index /
   viewer / web routes captured a self-referential navOrigin
   (`{ screen: <own screen> }`, no returnOrigin) immediately before handing
   off to navigateToLink. The index screens' own Back IS goNavOrigin, and
   goNotesIndex & friends had already snapshotted the reading position into
   navOrigin when the index opened — so the link-out silently destroyed the
   UX3 return-to-reading path and left Back pointing at the screen already
   showing (one dead press, then Home). navigateToLink owns the return path
   through its fromLetter entry, so the write was pure loss; the tests below
   pin its absence, and pin that journal-viewer's onOpenNotebook — a real
   cross-screen origin consumed by notes-index's Back — still writes one.

   The ROUTES factory only closes over the prop bag, so these tests build
   real routes with a stub bag and invoke the route fns — element creation
   is enough (no DOM render): onSelect/onBack/backLabel are plain props.
   Cross-bundle globals the touched routes reference (HistoryScreen,
   ChapterIndex, MATTHEW, COL_BY_KEY, COL_BY_INDEX_SC, and the link-out
   screens) are stubbed here.
*/

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { buildScreenRoutes } from './screen-routes.jsx';
import { useAndroidBack } from '../hooks/use-android-back.js';
import { useHistorySync, _resetHistoryEntries } from '../hooks/use-history-sync.js';
import { SONGS_SCREEN, decodeSongsRoute, encodeSongsRoute, songsDepth } from '../utils/songs-route.js';

// The code under test imports these; the test stubs them as globals (bridge-imports, v15-code-health-04).
vi.mock('../data/scripture-resolution.js', async (importOriginal) => { const real = /** @type {any} */ (await importOriginal()); return { ...real, get COL_BY_INDEX_SC() { return /** @type {any} */ (globalThis).COL_BY_INDEX_SC; }, get COL_BY_KEY() { return /** @type {any} */ (globalThis).COL_BY_KEY || real.COL_BY_KEY; }, colLetterArr: (/** @type {any} */ col) => (/** @type {any} */ (globalThis).colLetterArr || real.colLetterArr)(col) }; });

beforeEach(() => {
  /** @type {any} */ (globalThis).HistoryScreen = () => null;
  /** @type {any} */ (globalThis).ChapterIndex = () => null;
  /** @type {any} */ (globalThis).LibraryScreen = () => null;
  /** @type {any} */ (globalThis).HomeScreen = () => null;
  /** @type {any} */ (globalThis).MyProgressScreen = () => null;
  // The Listening Library went lazy in landing 24 — its routes render behind a
  // typeof guard, so the origin chain these cases walk needs them defined.
  /** @type {any} */ (globalThis).AudioLibraryScreen = () => null;
  /** @type {any} */ (globalThis).AudioVolumesScreen = () => null;
  /** @type {any} */ (globalThis).AudioCollectionScreen = () => null;
  /** @type {any} */ (globalThis).AudioSavedScreen = () => null;
  /** @type {any} */ (globalThis).AudioBibleScreen = () => null;
  // The link-out surfaces under navigation-tabs-1. notes/links/bookmarks are
  // rendered unguarded by their routes, so they must exist as real globals.
  /** @type {any} */ (globalThis).NotesIndexScreen = () => null;
  /** @type {any} */ (globalThis).LinksScreen = () => null;
  /** @type {any} */ (globalThis).BookmarksScreen = () => null;
  /** @type {any} */ (globalThis).HighlightsScreen = () => null;
  /** @type {any} */ (globalThis).SettingsScreen = () => null;
  /** @type {any} */ (globalThis).SearchScreen = () => null;
  /** @type {any} */ (globalThis).JournalViewerScreen = () => null;
  /** @type {any} */ (globalThis).ScriptureWebScreen = () => null;
  /** @type {any} */ (globalThis).MATTHEW = { title: 'Matthew', chapters: [{ num: 1 }] };
  /** @type {any} */ (globalThis).COL_BY_INDEX_SC = new Map([
    ['vot-one-index', { volKey: 'one', letterScreen: 'vot-one-letter' }],
  ]);
  /** @type {any} */ (globalThis).COL_BY_KEY = new Map([
    ['one', { volKey: 'one', letterScreen: 'vot-one-letter' }],
    ['two', { volKey: 'two', letterScreen: 'vot-letter' }],
  ]);
  /** @type {any} */ (globalThis).COL_BY_LETTER_SC = new Map();   // a page's own name (describeTab) asks it
  // SCRIPTURE_GENRES deliberately left undefined — the routes guard it
  // with typeof, so backLabel falls back to 'The Bible' here.
});
afterEach(() => {
  delete /** @type {any} */ (globalThis).HistoryScreen;
  delete /** @type {any} */ (globalThis).ChapterIndex;
  delete /** @type {any} */ (globalThis).LibraryScreen;
  delete /** @type {any} */ (globalThis).HomeScreen;
  delete /** @type {any} */ (globalThis).MyProgressScreen;
  delete /** @type {any} */ (globalThis).AudioLibraryScreen;
  delete /** @type {any} */ (globalThis).AudioVolumesScreen;
  delete /** @type {any} */ (globalThis).AudioCollectionScreen;
  delete /** @type {any} */ (globalThis).AudioSavedScreen;
  delete /** @type {any} */ (globalThis).AudioBibleScreen;
  delete /** @type {any} */ (globalThis).NotesIndexScreen;
  delete /** @type {any} */ (globalThis).LinksScreen;
  delete /** @type {any} */ (globalThis).BookmarksScreen;
  delete /** @type {any} */ (globalThis).HighlightsScreen;
  delete /** @type {any} */ (globalThis).JournalViewerScreen;
  delete /** @type {any} */ (globalThis).SettingsScreen;
  delete /** @type {any} */ (globalThis).SearchScreen;
  delete /** @type {any} */ (globalThis).ScriptureWebScreen;
  delete /** @type {any} */ (globalThis).MATTHEW;
  delete /** @type {any} */ (globalThis).COL_BY_INDEX_SC;
  delete /** @type {any} */ (globalThis).COL_BY_KEY;
  delete /** @type {any} */ (globalThis).COL_BY_LETTER_SC;
  vi.restoreAllMocks();
});

/** Stub prop bag — only what the history / matthew-idx / bible-idx routes touch. */
function makeRoutes(overrides = {}) {
  // Partial stub cast: buildScreenRoutes' inferred prop type demands the
  // full 100+-key bag; the routes under test touch only these keys.
  const props = /** @type {any} */ ({
    // history route
    screen: 'history', readHistory: [],
    goNavOrigin: vi.fn(), goSearch: vi.fn(), goSettings: vi.fn(), goHistory: vi.fn(),
    getStudyById: vi.fn(() => ({ slug: 'purity' })),
    studyReadKey: (slug) => 'study:' + slug,
    setActiveReadKey: vi.fn(),
    setLastReadChapters: vi.fn(), setLastReadForVol: vi.fn(),
    setGenreId: vi.fn(),
    navigateToLink: vi.fn(),
    clearHistory: vi.fn(), pruneHistoryDay: vi.fn(),
    theme: 'dark', setTheme: vi.fn(),
    setScreen: vi.fn(), setBookId: vi.fn(), setChapterNum: vi.fn(), setLetterId: vi.fn(),
    setStudyId: vi.fn(), setStudyChapterId: vi.fn(),
    setNavOrigin: vi.fn(), navOrigin: null, pushFromLetter: vi.fn(),
    // index routes
    fromSearch: false, setFromSearch: vi.fn(),
    fromStudies: false, setFromStudies: vi.fn(),
    genreId: null, setSurpriseAnchor: vi.fn(),
    audioColKey: null, setAudioColKey: vi.fn(),
    goStudiesHome: vi.fn(), goScripturesHome: vi.fn(), goHome: vi.fn(),
    selectMatthewCh: vi.fn(), selectBibleCh: vi.fn(),
    activeReadKey: null, lastReadChapters: {},
    isRead: vi.fn(() => false),
    settings: {},
    // link-out routes (navigation-tabs-1)
    setNoteSheetTarget: vi.fn(),
    journalEntryId: 'j1', goJournalViewer: vi.fn(),
    backHint: null, tapThroughBack: vi.fn(),
    updateSetting: vi.fn(),
    ...overrides,
  });
  return { routes: buildScreenRoutes(props), props };
}

describe('Scripture Web has one way in: Read > Explore (the three tabs, 2026-11-10)', () => {
  it('the Home route opens Scripture Web from Home and back returns through the captured origin', () => {
    const { routes, props } = makeRoutes();
    routes.home().props.onScriptureWeb();
    expect(props.setNavOrigin).toHaveBeenCalledWith({ screen: 'home', returnOrigin: null });
    expect(props.setScreen).toHaveBeenCalledWith('scripture-web');

    const next = makeRoutes({ navOrigin: { screen: 'home', returnOrigin: null } });
    next.routes['scripture-web']().props.onBack();
    expect(next.props.goNavOrigin).toHaveBeenCalledTimes(1);
    expect(next.props.setScreen).not.toHaveBeenCalled();
  });

  it('the Library no longer offers it', () => {
    const { routes } = makeRoutes();
    expect(routes.library().props.onOpenScriptureWeb).toBeUndefined();
  });

  it('the route itself still resolves, so deep links keep working', () => {
    const { routes } = makeRoutes();
    expect(typeof routes['scripture-web']).toBe('function');
    expect(routes['scripture-web']()).toBeTruthy();
  });
});

// 2026-12-27: a journal entry opened from Search went Back to the Journal list, and from there Home: the results were
// off the way back, where a verse or a letter opened from them comes back to them.
describe('a journal entry opened from Search goes Back to the results', () => {
  it('leaves the way back, then opens the entry', () => {
    const { routes, props } = makeRoutes({ screen: 'search' });
    routes.search().props.onOpenJournal('j7');
    expect(props.pushFromLetter).toHaveBeenCalledWith({
      sourceScreen: 'search', sourceLetterTitle: 'Search', destSnapshot: { screen: 'journal-viewer', journalEntryId: 'j7' },
    });
    expect(props.goJournalViewer).toHaveBeenCalledWith('j7');
  });
});

// 2026-12-27: Settings > The Garden > "Open The Garden", then Back, went Home, and the letter the Settings had been
// opened from was gone with it. goGardenBack (app.jsx) leaves by an origin marked `garden`; this door set none.
describe('The Garden opened from Settings goes Back to Settings, and from there where Settings was opened', () => {
  it('sets the way back over the one that was there, then opens the pictures', () => {
    const letter = { screen: 'vot-letter', letterId: 'the-wide-path', returnOrigin: null };
    const { routes, props } = makeRoutes({ screen: 'settings', navOrigin: letter, handleVolumeSelect: vi.fn() });
    routes.settings().props.onOpenGarden();
    expect(props.setNavOrigin).toHaveBeenCalledWith({ screen: 'settings', garden: true, returnOrigin: letter });
    expect(props.handleVolumeSelect).toHaveBeenCalledWith('garden');   // which opens it where the reader was last (app.jsx)
  });
});

describe('screen-routes — P1-12 History onSelect routes through navigateToLink', () => {
  it('chapter entry → { type: "bible" } endpoint with the History back-pill title', () => {
    const { routes, props } = makeRoutes();
    routes.history().props.onSelect({ type: 'chapter', bookId: 'john', chapterNum: 3 });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { type: 'bible', bookId: 'john', chapter: 3 },
      { sourceLetterTitle: 'History', silent: true, resume: true },
    );
    // The dwell-gate / last-read bookkeeping stays (navigateToLink doesn't do it).
    expect(props.setActiveReadKey).toHaveBeenCalledWith('john', expect.any(Function));
    // Routing is delegated — the route no longer setScreens directly.
    expect(props.setScreen).not.toHaveBeenCalled();
  });

  it('from a Continue the arrow names the page it was tapped on, not History', () => {
    for (const [screen, name] of [['volumes-home', 'Volumes'], ['scriptures-home', 'The Bible'], ['library', 'Yours']]) {
      const { routes, props } = makeRoutes({ screen });
      routes.history().props.onSelect({ type: 'chapter', bookId: 'john', chapterNum: 3 });
      expect(props.navigateToLink.mock.calls[0][1]).toEqual({ sourceLetterTitle: name, silent: true, resume: true });
    }
  });

  // The page after one he has finished is no return (2026-12-27): read before, it opened on its last line, as he had left it.
  it('the page after a finished one is opened to be read, not where he left it once', () => {
    const { routes, props } = makeRoutes({ screen: 'home' });
    routes.home().props.onContinue({ type: 'chapter', bookId: 'john', chapterNum: 4, next: true });
    expect(props.navigateToLink.mock.calls[0][1]).toEqual({ sourceLetterTitle: 'Read', silent: true });
  });

  it('matthew chapter entry → { type: "bible", bookId: "matthew" } endpoint', () => {
    const { routes, props } = makeRoutes();
    routes.history().props.onSelect({ type: 'chapter', bookId: 'matthew', chapterNum: 5 });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { type: 'bible', bookId: 'matthew', chapter: 5 },
      { sourceLetterTitle: 'History', silent: true, resume: true },
    );
  });

  /* s17.8: an old row (no volumeScreen) opened Volume Two whatever its letter.
     It now opens the collection whose letters hold its letterId. */
  describe('a letter row without volumeScreen (s17.8)', () => {
    beforeEach(() => {
      /** @type {any} */ (globalThis).COL_BY_KEY = new Map([
        ['one', { volKey: 'one', letterScreen: 'vot-one-letter', letters: [{ id: 'wide-path' }] }],
        ['two', { volKey: 'two', letterScreen: 'vot-letter', letters: [{ id: 'two-a' }] }],
        ['three', { volKey: 'three', letterScreen: 'vot-three-letter', letters: [{ id: 'three-a' }] }],
      ]);
      /** @type {any} */ (globalThis).colLetterArr = (/** @type {any} */ col) => (col && col.letters) || [];
      /** @type {any} */ (window).__votCorpus = { loaded: true };
    });
    afterEach(() => {
      delete /** @type {any} */ (globalThis).colLetterArr;
      delete /** @type {any} */ (window).__votCorpus;
      delete /** @type {any} */ (window).__loadVotCorpus;
    });

    it('opens the collection that holds the letter, not Volume Two', () => {
      const { routes, props } = makeRoutes();
      routes.history().props.onSelect({ type: 'letter', letterId: 'three-a', volume: 2 });
      expect(props.navigateToLink).toHaveBeenCalledWith(
        { screen: 'vot-three-letter', letterId: 'three-a' },
        { sourceLetterTitle: 'History', silent: true, resume: true },
      );
      expect(props.setActiveReadKey).toHaveBeenCalledWith('vol:three', expect.any(Function));
    });

    it('a Volume One letter still opens Volume One', () => {
      const { routes, props } = makeRoutes();
      routes.history().props.onSelect({ type: 'letter', letterId: 'wide-path', volume: 1 });
      expect(props.navigateToLink).toHaveBeenCalledWith(
        { screen: 'vot-one-letter', letterId: 'wide-path' },
        { sourceLetterTitle: 'History', silent: true, resume: true },
      );
    });

    it('a letter no collection holds goes to a letter route that holds no such id: the dead-letter view', () => {
      const { routes, props } = makeRoutes();
      routes.history().props.onSelect({ type: 'letter', letterId: 'gone', volume: 2 });
      // No collection holds 'gone', so the route _wrapVot renders _deadLetter
      // ("This letter is no longer available"), never some other letter.
      expect(props.navigateToLink).toHaveBeenCalledWith(
        { screen: 'vot-letter', letterId: 'gone' },
        { sourceLetterTitle: 'History', silent: true, resume: true },
      );
    });

    it('with the letters not loaded yet, loads them first, then opens the right collection', async () => {
      /** @type {any} */ (window).__votCorpus = { loaded: false };
      let land = () => {};
      /** @type {any} */ (window).__loadVotCorpus = vi.fn(() => new Promise((r) => { land = () => { /** @type {any} */ (window).__votCorpus.loaded = true; r(undefined); }; }));
      const { routes, props } = makeRoutes();
      routes.history().props.onSelect({ type: 'letter', letterId: 'three-a', volume: 2 });
      expect(props.navigateToLink).not.toHaveBeenCalled();
      land();
      await Promise.resolve(); await Promise.resolve();
      expect(props.navigateToLink).toHaveBeenCalledWith(
        { screen: 'vot-three-letter', letterId: 'three-a' },
        { sourceLetterTitle: 'History', silent: true, resume: true },
      );
    });
  });

  it('letter entry prefers volumeScreen over the volume-number fallback', () => {
    const { routes, props } = makeRoutes();
    routes.history().props.onSelect({ type: 'letter', letterId: 'wide-path', volumeScreen: 'vot-one-index', volume: 2 });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { screen: 'vot-one-letter', letterId: 'wide-path' },
      { sourceLetterTitle: 'History', silent: true, resume: true },
    );
  });

  it('study-chapter entry → { type: "study-letter" } endpoint', () => {
    const { routes, props } = makeRoutes();
    routes.history().props.onSelect({ type: 'study-chapter', studyId: 'purity', studyChapterId: 'ch1' });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { type: 'study-letter', studyId: 'purity', studyChapterId: 'ch1' },
      { sourceLetterTitle: 'History', silent: true, resume: true },
    );
    expect(props.setActiveReadKey).toHaveBeenCalledWith('study:purity', expect.any(Function));
  });

  it('study-chapter entry routes even before the lazy study corpus resolves', () => {
    const { routes, props } = makeRoutes({ getStudyById: vi.fn(() => null) });
    routes.history().props.onSelect({ type: 'study-chapter', studyId: 'gone', studyChapterId: 'ch1' });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { type: 'study-letter', studyId: 'gone', studyChapterId: 'ch1' },
      { sourceLetterTitle: 'History', silent: true, resume: true },
    );
    expect(props.setGenreId).toHaveBeenCalledWith(null);
    expect(props.setActiveReadKey).toHaveBeenCalledWith('study:gone', expect.any(Function));
  });

  it('every entry clears genreId (History is a non-genre entry)', () => {
    const { routes, props } = makeRoutes();
    routes.history().props.onSelect({ type: 'chapter', bookId: 'john', chapterNum: 3 });
    expect(props.setGenreId).toHaveBeenCalledWith(null);
  });
});

describe('screen-routes — matthew-idx onBack mirrors hardware-back (hub parity + fromSearch)', () => {
  const idxProps = (overrides) => {
    const { routes, props } = makeRoutes(overrides);
    const el = routes['matthew-idx']();
    return { el, props };
  };

  // 2026-12-27: the Bible lists a Matthew of its own, so the Study Bible's chapters are Studies' however the reader came: opened
  // from Home's Continue they said "Back to The Bible", where Matthew is the other one.
  it('plain back goes to Studies, where the Study Bible is listed, with a part of the Bible open before or not', () => {
    for (const over of [undefined, { genreId: 'gospels' }]) {
      const { el, props } = idxProps(over);
      el.props.onBack();
      expect(props.goStudiesHome).toHaveBeenCalledTimes(1);
      expect(props.goScripturesHome).not.toHaveBeenCalled();
      expect(props.goHome).not.toHaveBeenCalled();
      expect(el.props.backLabel).toBe('Studies');
    }
  });

  it('back from a study still goes to Studies (regression guard)', () => {
    const { el, props } = idxProps({ fromStudies: true });
    el.props.onBack();
    expect(props.setFromStudies).toHaveBeenCalledWith(false);
    expect(props.goStudiesHome).toHaveBeenCalledTimes(1);
    expect(el.props.backLabel).toBe('Studies');
  });

  it('back with fromSearch armed returns to search and consumes the flag', () => {
    const { el, props } = idxProps({ fromSearch: true, genreId: 'gospels' });
    el.props.onBack();
    expect(props.setFromSearch).toHaveBeenCalledWith(false);
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('search');
    expect(props.setScreen).not.toHaveBeenCalledWith('scripture-genre');
    expect(el.props.backLabel).toBe('results');   // search200 UX B1: "Back to results", as in the reader
  });
});

describe('screen-routes — bible-idx onBack consumes fromSearch', () => {
  const idxProps = (overrides) => {
    const { routes, props } = makeRoutes({ book: { title: 'John', chapters: [{ num: 1 }] }, ...overrides });
    const el = routes['bible-idx']();
    return { el, props };
  };

  it('back with fromSearch armed returns to search (not the genre hub)', () => {
    const { el, props } = idxProps({ fromSearch: true, genreId: 'the-law' });
    el.props.onBack();
    expect(props.setFromSearch).toHaveBeenCalledWith(false);
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    expect(props.setScreen).toHaveBeenCalledWith('search');
    expect(props.setScreen).not.toHaveBeenCalledWith('scripture-genre');
    expect(el.props.backLabel).toBe('results');   // search200 UX B1: "Back to results", as in the reader
  });

  it('back with an active genre (no fromSearch) still returns to scripture-genre', () => {
    const { el, props } = idxProps({ genreId: 'the-law' });
    el.props.onBack();
    expect(props.setScreen).toHaveBeenCalledWith('scripture-genre');
    // SCRIPTURE_GENRES is undefined in this harness → generic label fallback.
    expect(el.props.backLabel).toBe('The Bible');
  });

  it('plain back goes to Scriptures (regression guard)', () => {
    const { el, props } = idxProps();
    el.props.onBack();
    expect(props.goScripturesHome).toHaveBeenCalledTimes(1);
    expect(el.props.backLabel).toBe('The Bible');
  });
});

describe('screen-routes — the Listening Library returns to its actual origin', () => {
  it('is the Listen tab root: no Back of its own (system Back goes to Read); Letter voice, on the Volumes page, sets the one letterReader key', () => {
    const { routes, props } = makeRoutes();
    const audio = routes['audio-library']();
    expect(audio.props.onBack).toBeUndefined();
    expect(audio.props.backLabel).toBeUndefined();
    routes['audio-library-volumes']().props.onSetLetterReader('B');
    expect(props.updateSetting).toHaveBeenCalledWith('letterReader', 'B');
  });

  it('has no Milestones route, and neither Library nor My Progress offers one (removed 2026-10-05)', () => {
    const { routes } = makeRoutes({ navOrigin: { screen: 'library' } });
    expect(routes.milestones).toBeUndefined();
    expect(routes.library().props.onOpenMilestones).toBeUndefined();
    expect(routes['my-progress']().props.onOpenMilestones).toBeUndefined();
  });

  // The player's "Open the letter" on the Listen root, where its card opens the player (12-22: no Read button on it).
  it('Listening Library Text opens with a silent one-shot return to the shelf (no pill, Back still returns)', () => {
    const { props } = makeRoutes({ screen: 'audio-library' });
    window.__openAudioText({ key: 'one:wide-path' });
    expect(props.pushFromLetter).toHaveBeenCalledWith({
      sourceScreen: 'audio-library',
      sourceLetterTitle: 'Listen',
      destSnapshot: { screen: 'vot-one-letter', letterId: 'wide-path' },
      silent: true, midway: true,
    });
    expect(props.setScreen).toHaveBeenCalledWith('vot-one-letter');
    expect(props.setActiveReadKey).not.toHaveBeenCalled();   // a look: the reading dot stays
  });

  it('a Bible-edition track jumps to the PLAYING chapter through navigateToLink (2026-08-09 desk-title jump)', () => {
    const { props } = makeRoutes({ screen: 'audio-library' });
    window.__openAudioText({ key: 'bible-brm-kjv:jeremiah', partLabel: 'Chapter 46' });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { type: 'bible', bookId: 'jeremiah', chapter: 46 },
      { sourceLetterTitle: 'Listen', silent: true, midway: true }
    );
    // The letter machinery must not fire for a Bible destination.
    expect(props.pushFromLetter).not.toHaveBeenCalled();
    expect(props.setLetterId).not.toHaveBeenCalled();
  });

  it('a letter picked in "Letters read with music" is one to read, not a look (review of batch 51)', () => {
    const { props } = makeRoutes({ screen: 'audio-library' });
    window.__openAudioText({ key: 'one:wide-path' }, true);
    expect(props.pushFromLetter).toHaveBeenCalledTimes(1);
    expect(props.pushFromLetter.mock.calls[0][0]).not.toHaveProperty('midway');
  });

  it('an unlabeled Bible part lands on chapter 1', () => {
    const { props } = makeRoutes({ screen: 'audio-library' });
    window.__openAudioText({ key: 'bible-wop-nkjv:matthew', partLabel: null });
    expect(props.navigateToLink).toHaveBeenCalledWith(
      { type: 'bible', bookId: 'matthew-plain', chapter: 1 },
      { sourceLetterTitle: 'Listen', silent: true, midway: true }
    );
  });

  it('hub → The Bible → an edition chains each level so back unwinds level by level (au-bible)', () => {
    const hubOrigin = { screen: 'library', returnOrigin: null };
    const { routes, props } = makeRoutes({ navOrigin: hubOrigin });
    routes['audio-library']().props.onOpenBible();
    expect(props.setNavOrigin).toHaveBeenCalledWith({ screen: 'audio-library', returnOrigin: hubOrigin });
    expect(props.setScreen).toHaveBeenCalledWith('audio-library-bible');

    const bibleOrigin = { screen: 'audio-library', returnOrigin: hubOrigin };
    const { routes: bRoutes, props: bProps } = makeRoutes({ navOrigin: bibleOrigin });
    const bible = bRoutes['audio-library-bible']();
    expect(bible.props.onBack).toBe(bProps.goNavOrigin);
    bible.props.onOpenEdition('bible-brm-kjv');
    expect(bProps.setAudioColKey).toHaveBeenCalledWith('bible-brm-kjv');
    expect(bProps.setNavOrigin).toHaveBeenCalledWith({ screen: 'audio-library-bible', returnOrigin: bibleOrigin });
    expect(bProps.setScreen).toHaveBeenCalledWith('audio-library-collection');

    const { routes: nextRoutes, props: nextProps } = makeRoutes({ navOrigin: { screen: 'audio-library-bible', returnOrigin: bibleOrigin } });
    const collection = nextRoutes['audio-library-collection']();
    expect(collection.props.onBack).toBe(nextProps.goNavOrigin);
    expect(collection.props.backLabel).toBe('Back to The Bible');
  });

  it('hub → The Volumes → collection is a four-deep chain that still unwinds level by level', () => {
    const hubOrigin = { screen: 'home', returnOrigin: null };
    const { routes, props } = makeRoutes({ navOrigin: hubOrigin });
    routes['audio-library']().props.onOpenVolumes();
    expect(props.setNavOrigin).toHaveBeenCalledWith({ screen: 'audio-library', returnOrigin: hubOrigin });
    expect(props.setScreen).toHaveBeenCalledWith('audio-library-volumes');

    const volumesOrigin = { screen: 'audio-library', returnOrigin: hubOrigin };
    const { routes: volRoutes, props: volProps } = makeRoutes({ navOrigin: volumesOrigin });
    const volumes = volRoutes['audio-library-volumes']();
    expect(volumes.props.onBack).toBe(volProps.goNavOrigin);
    expect(volumes.props.backLabel).toBe('Back to Listen');
    volumes.props.onOpenCollection('two');
    expect(volProps.setAudioColKey).toHaveBeenCalledWith('two');
    expect(volProps.setNavOrigin).toHaveBeenCalledWith({ screen: 'audio-library-volumes', returnOrigin: volumesOrigin });
    expect(volProps.setScreen).toHaveBeenCalledWith('audio-library-collection');

    // The collection's pill names the volumes list it came from.
    const { routes: colRoutes } = makeRoutes({ navOrigin: { screen: 'audio-library-volumes', returnOrigin: volumesOrigin } });
    expect(colRoutes['audio-library-collection']().props.backLabel).toBe('Back to The Volumes of Truth');
  });

  it('hub → saved shelf takes the same chain, and its Text taps name their own screen', () => {
    const { routes, props } = makeRoutes({ navOrigin: { screen: 'volumes-home' } });
    routes['audio-library']().props.onOpenSaved();
    expect(props.setNavOrigin).toHaveBeenCalledWith({ screen: 'audio-library', returnOrigin: { screen: 'volumes-home' } });
    expect(props.setScreen).toHaveBeenCalledWith('audio-library-saved');

    const { routes: nextRoutes, props: nextProps } = makeRoutes();
    const saved = nextRoutes['audio-library-saved']();
    expect(saved.props.onBack).toBe(nextProps.goNavOrigin);
    expect(saved.props.backLabel).toBe('Back to Listen');
    saved.props.onOpenTrack({ key: 'one:wide-path' });
    expect(nextProps.pushFromLetter).toHaveBeenCalledWith({
      sourceScreen: 'audio-library-saved',
      sourceLetterTitle: 'Listen',
      destSnapshot: { screen: 'vot-one-letter', letterId: 'wide-path' },
      silent: true,
    });

    const collection = nextRoutes['audio-library-collection']();
    collection.props.onOpenText({ key: 'one:wide-path' });
    expect(nextProps.pushFromLetter).toHaveBeenCalledWith({
      sourceScreen: 'audio-library-collection',
      sourceLetterTitle: 'Listen',
      destSnapshot: { screen: 'vot-one-letter', letterId: 'wide-path' },
      silent: true,
    });
  });
});

describe('screen-routes — link-outs never overwrite the captured navOrigin (navigation-tabs-1)', () => {
  // The origin goNotesIndex & friends snapshotted when the index opened: the
  // reading screen the user must land back on after the destination's Back.
  const READING_ORIGIN = { screen: 'vot-one-letter', letterId: 'wide-path' };
  const ENDPOINT = { screen: 'vot-letter', letterId: 'the-narrow-way' };

  /** @type {Array<[string, string, string]>} screen, link-out prop, default pill title */
  const LINK_OUTS = [
    ['highlights-index', 'onNavigateToSource', 'Highlights'],
    ['notes-index', 'onNavigateToSource', 'Notes'],
    ['links-index', 'onNavigateToSource', 'Links'],
    ['links-index', 'onNavigateToTarget', 'Links'],
    ['bookmarks-index', 'onNavigateToSource', 'Bookmarks'],
    ['journal-viewer', 'onNavigateToLink', 'Journal'],
    ['scripture-web', 'navigateToLink', 'The Scripture Web'],
  ];

  for (const [screenName, propName, title] of LINK_OUTS) {
    it(`${screenName} ${propName} delegates to navigateToLink and leaves navOrigin alone`, () => {
      const { routes, props } = makeRoutes({ navOrigin: READING_ORIGIN });
      routes[screenName]().props[propName](ENDPOINT);
      expect(props.navigateToLink).toHaveBeenCalledWith(ENDPOINT, { sourceLetterTitle: title });
      // navigateToLink's fromLetter entry owns the return path; writing a
      // self-referential origin here only destroys the reading snapshot.
      expect(props.setNavOrigin).not.toHaveBeenCalled();
    });

    it(`${screenName} ${propName} forwards an explicit meta unchanged`, () => {
      const { routes, props } = makeRoutes({ navOrigin: READING_ORIGIN });
      const meta = { sourceLetterTitle: 'Some Letter', silent: true };
      routes[screenName]().props[propName](ENDPOINT, meta);
      expect(props.navigateToLink).toHaveBeenCalledWith(ENDPOINT, meta);
      expect(props.setNavOrigin).not.toHaveBeenCalled();
    });

    it(`${screenName} ${propName} is a no-op for a missing endpoint`, () => {
      const { routes, props } = makeRoutes({ navOrigin: READING_ORIGIN });
      routes[screenName]().props[propName](null);
      expect(props.navigateToLink).not.toHaveBeenCalled();
      expect(props.setNavOrigin).not.toHaveBeenCalled();
    });
  }

  it('journal-viewer: Earlier and Later turn the page, and the way back stays what it was', () => {
    const { routes, props } = makeRoutes({ navOrigin: READING_ORIGIN });
    const g = /** @type {any} */ (globalThis), push = g.suppressNextHistoryPush = vi.fn();
    routes['journal-viewer']().props.onTurnTo('e2');
    delete g.suppressNextHistoryPush;
    expect(push, 'and the browser has no entry more').toHaveBeenCalled();
    expect(props.goJournalViewer).toHaveBeenCalledWith('e2');
    expect(props.navigateToLink).not.toHaveBeenCalled();
    expect(props.setNavOrigin).not.toHaveBeenCalled();
  });

  it('journal-viewer → notebook STILL captures its origin (a real cross-screen hop)', () => {
    // The keeper: notes-index's own Back IS goNavOrigin, so this write is the
    // thing that gets consumed. Deleting it would strand the user in Notes.
    const handoff = { set: vi.fn(), clear: vi.fn(), get: vi.fn() };
    const prev = /** @type {any} */ (window).navHandoff;
    /** @type {any} */ (window).navHandoff = handoff;
    try {
      const { routes, props } = makeRoutes({ navOrigin: READING_ORIGIN });
      routes['journal-viewer']().props.onOpenNotebook('nb1', 'Morning Pages');
      expect(handoff.set).toHaveBeenCalledWith('notesReturnCtx', {
        tab: 'notebooks', drilledNbId: 'nb1', anew: true, backPill: { title: 'Morning Pages' },
      });
      // Sweep mw12: the hop chains the Journal hub's own origin (returnOrigin, as every sibling hop does), so
      // after notes-index's Back consumes this one, journal-home's Back still reaches the reading place.
      expect(props.setNavOrigin).toHaveBeenCalledWith({ screen: 'journal-viewer', journalEntryId: props.journalEntryId, returnOrigin: READING_ORIGIN });
      expect(props.setScreen).toHaveBeenCalledWith('notes-index');
    } finally {
      /** @type {any} */ (window).navHandoff = prev;
    }
  });

  it('each of these lists is told where its Back leads, and its arrow says so', () => {
    const { routes } = makeRoutes({ navOrigin: { screen: 'library' } });
    for (const list of ['highlights-index', 'notes-index', 'links-index', 'bookmarks-index'])
      expect([list, routes[list]().props.backLabel]).toEqual([list, 'Yours']);
  });

  it('notes-index is handed the live navOrigin, so a note tap-through can carry its back pill (sweep v027)', () => {
    // NotesIndexScreen stamps the pill it stashes with this origin and restores the pill only while
    // it is still the origin: the pill's tap IS onBack (goNavOrigin).
    const { routes } = makeRoutes({ navOrigin: READING_ORIGIN });
    expect(routes['notes-index']().props.navOrigin).toBe(READING_ORIGIN);
  });
});

describe('screen-routes — a letter opened from a list drops an old search\'s find (search200 U08.2)', () => {
  /* A search landing leaves its anchor (find: terms, label) on the tab. A letter opened
     later from Highlights, History or another list is not a search hit, but the anchor
     still named that letter, so FindInUnit raised the old pill ("1 of 1") and hit marks.
     Every list open now clears the anchor before it navigates; an endpoint that carries
     its own landing (a verse, an Answers section) still sets it after. */
  const ENDPOINT = { screen: 'vot-letter', letterId: 'the-narrow-way' };
  /** the anchor was cleared, and before the navigation */
  const clearedFirst = (/** @type {any} */ props) => {
    expect(props.setSurpriseAnchor).toHaveBeenCalledWith(null);
    expect(props.navigateToLink).toHaveBeenCalled();
    expect(props.setSurpriseAnchor.mock.invocationCallOrder[0])
      .toBeLessThan(props.navigateToLink.mock.invocationCallOrder[0]);
  };

  for (const entry of [
    { type: 'letter', letterId: 'wide-path', volumeScreen: 'vot-one-index' },
    { type: 'study-chapter', studyId: 's1', studyChapterId: 'c1' },
    { type: 'chapter', bookId: 'john', chapterNum: 3 },
  ]) {
    it(`History ${entry.type} row`, () => {
      const { routes, props } = makeRoutes();
      routes.history().props.onSelect(entry);
      clearedFirst(props);
    });
  }

  for (const [screenName, propName] of [
    ['highlights-index', 'onNavigateToSource'],
    ['notes-index', 'onNavigateToSource'],
    ['links-index', 'onNavigateToSource'],
    ['links-index', 'onNavigateToTarget'],
    ['bookmarks-index', 'onNavigateToSource'],
    ['journal-viewer', 'onNavigateToLink'],
    ['scripture-web', 'navigateToLink'],
  ]) {
    it(`${screenName} ${propName}`, () => {
      const { routes, props } = makeRoutes();
      routes[screenName]().props[propName](ENDPOINT);
      clearedFirst(props);
    });
  }

  it('a missing endpoint changes nothing', () => {
    const { routes, props } = makeRoutes();
    routes['highlights-index']().props.onNavigateToSource(null);
    expect(props.setSurpriseAnchor).not.toHaveBeenCalled();
  });
});

/* "1 · Chapter 1" (the hub, 2026-11-10): a plan's Bible chapter was queued with no book title, so a per-chapter
   edition titled the recording by its number alone. The book's title now rides the item to the track builder. */
describe('screen-routes — a plan portion queues its Bible chapters by book', () => {
  it('hands the track builder the book title with the chapter', async () => {
    const G = /** @type {any} */ (globalThis);
    const { AudioPlayer } = await import('../utils/audio-player.js');
    const spy = vi.spyOn(AudioPlayer, 'playPortion').mockReturnValue(true);
    const { planHost } = await import('../utils/plan-mode.js');
    const hadCols = 'COLLECTIONS' in G;
    if (!hadCols) G.COLLECTIONS = [];   // no collection is called 'genesis': the Bible branch
    const prevManifest = G.BIBLE_AUDIO_MANIFEST;
    G.BIBLE_AUDIO_MANIFEST = { 'bible-brm-kjv:genesis': [['g', '']] };
    const hadHub = 'PlansHub' in G;
    if (!hadHub) G.PlansHub = () => null;
    try {
      makeRoutes({ settings: { bibleAudio: 'brm-kjv' } });
      expect(planHost().listen([{ bid: 'genesis', cid: 1 }], 'Day 1', 'r1')).toBe(true);
      const { items } = spy.mock.calls[0][0];
      expect(items).toHaveLength(1);
      expect(items[0].item).toEqual({ id: 'genesis', title: 'Genesis' });
      expect(items[0].chapterNum).toBe(1);
      // 2026-12-27: a study's recorded chapters were passed over, and Listen on their page went on past the day.
      delete G.COL_BY_KEY;   // the studies' names are the real ones
      expect(planHost().listen([{ bid: 'genesis', cid: 1 }, { bid: 'bible-study-purity', cid: 'purity-ch1' }], 'Day 2', 'r1')).toBe(true);
      expect(spy.mock.calls[1][0].items[1]).toEqual({ volKey: 'study', item: { id: 'purity-ch1', title: 'Purity Part One: Purity is Important to God' }, collectionLabel: 'Purity - Bible/Letter Study' });
    } finally {
      spy.mockRestore(); if (!hadCols) delete G.COLLECTIONS; if (!hadHub) delete G.PlansHub;
      if (prevManifest === undefined) delete G.BIBLE_AUDIO_MANIFEST; else G.BIBLE_AUDIO_MANIFEST = prevManifest;
    }
  });
});

// 2026-12-31: a friend's songs link, its arrow up to Songs, "Your songs", and the phone's Back: the app was gone, with
// "Back to Songs" over the list. A page inside Songs had no entry of the browser's.
describe('each page inside Songs has a Back of its own in the browser', () => {
  const list = { k: 'list', v: 'saved' };
  /** Songs as the app joins them: the real routes, the browser's entries and the Back router. */
  const songs = (/** @type {any[]} */ frames) => renderHook(() => {
    const [key, setKey] = React.useState(encodeSongsRoute(frames));
    const [screen, setScreen] = React.useState(SONGS_SCREEN);
    const leave = () => setScreen('audio-library');
    const { routes } = makeRoutes({ screen, audioColKey: key, setAudioColKey: setKey, goNavOrigin: leave });
    useHistorySync({ screen, bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, genreId: null, gardenPage: null, inPage: songsDepth(screen, key) });
    useAndroidBack(/** @type {any} */ ({ screen, goNavOrigin: leave, cancelDwell: () => {}, setScreen, getStudyById: () => null }));
    return { screen, at: decodeSongsRoute(key), props: screen === SONGS_SCREEN ? routes[SONGS_SCREEN]().props : null };
  }).result;
  let pushed = /** @type {any} */ (null);
  const entries = () => pushed.mock.calls.length;
  const back = () => act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { n: Math.max(0, pushed.mock.calls.at(-1)[0].n - 1) } })); });
  beforeEach(() => { /** @type {any} */ (globalThis).AudioSongsScreen = () => null; _resetHistoryEntries(); pushed = vi.spyOn(history, 'pushState').mockImplementation(() => {}); });
  afterEach(() => { delete /** @type {any} */ (globalThis).AudioSongsScreen; delete /** @type {any} */ (window).__votOpening; delete window.__historyReady; delete window.__songsBack; _resetHistoryEntries(); });

  it('on a page a friend’s link opened too: a list opened from Songs goes back to Songs', () => {
    /** @type {any} */ (window).__votOpening = { el: document.createElement('div') };
    const r = songs([{ k: 'hub' }, { k: 'list', v: 'set:all' }]);
    /** @type {any} */ (window).__votOpening.el = null;
    expect(entries()).toBe(0);   // Back from the link's own page is the chat it came from
    act(() => r.current.props.onBack());
    const up = entries();
    act(() => r.current.props.onPush(list));
    expect(entries()).toBe(up + 1);
    back();
    expect(r.current.at).toEqual([{ k: 'hub' }]);
    expect(entries()).toBe(up + 1);
  });

  it('a link’s song that gives way to its list is no step, and takes none from the next', () => {
    const r = songs([{ k: 'hub' }, list, { k: 'song', v: 'x' }]);
    const own = entries();
    act(() => r.current.props.onBack());   // AudioSongsScreen: the song's page opens over the list, this frame goes
    expect(entries()).toBe(own);
    act(() => r.current.props.onPush({ k: 'list', v: 'liked' }));
    expect(entries()).toBe(own + 1);
  });

  it('Back that finds only such a song leaves the next page its entry', () => {
    const r = songs([{ k: 'hub' }, list, { k: 'song', v: 'x' }]);
    back();
    expect(r.current.at).toEqual([{ k: 'hub' }, list]);
    const own = entries();
    act(() => r.current.props.onPush({ k: 'list', v: 'liked' }));
    expect(entries()).toBe(own + 1);
  });
});
