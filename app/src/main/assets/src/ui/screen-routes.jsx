/* The table App() draws the active screen from: buildScreenRoutes(...) once a render, then the function by screen name.
   Every dependency is a prop of its own, not a bundle: tsc checks each name at App's call site. A new one goes into
   ScreenRouteDeps, the destructure here and app.jsx. */

/* The contents page's mark of the chapter last read in THIS book. Not settings.showReadingDot's business: that one is
   the resume dot in the top bar. */
import { movedInPlace } from '../hooks/use-route-focus.js';
import { BarAction } from './components/RootNav.jsx';
import { yearsOf } from '../utils/volume-facts.js';
import { whenKnown, whenStudies, studyPlace } from '../utils/note-links.js';
import { bookTitle } from '../data/plan-catalog.js';
import { setPlanHost, notePlanPage, planGoesOnWith, planStore } from '../utils/plan-mode.js';
import { openPlanNav, planNavNow, planNavOpens } from '../utils/plan-nav.js';
import { planOfLink } from '../utils/plan-link.js';
import { askOfPage } from '../utils/page-names.js';
import { setOfKind } from '../utils/plan-set.js';
import { inListNow, tabNow, readingOf } from '../utils/reading-list.js';
import { removeHistoryRow } from '../utils/history-undo.js';
import { openHistoryEntry } from '../utils/open-history-entry.js';
import { visitOf } from '../utils/next-visit.js';
import { AudioPlayer } from '../utils/audio-player.js';
import { setWifiOnly } from '../utils/download-gate.js';
import { setAutoDownloads } from '../utils/auto-download.js';
import { MATTHEW_STUDY, placeOfKey, studyTitles } from '../utils/reading-order.js';
import { STUDY_BIBLE_VOL, bibleAudioEdition, bibleAudioOffered, recordedBookId, resolveBibleAudio } from '../utils/audio-track.js';
import { textKeyOf } from './components/AudioShelf.jsx';
import { visitRows } from './components/HistoryEntryCard.jsx';
import { requestFullPlayer } from './components/player-open.js';
import { SONGS_SCREEN, decodeSongsRoute, encodeSongsRoute, pushSongsFrame, popSongsFrame, replaceSongsTop, songsDepth } from '../utils/songs-route.js';
import { AnswersHome, resetAnswersLanding, openAnswersLandingFromSearch, openAnswersLandingWith } from './screens/AnswersHome.jsx';
import { answersFromSearch, setAnswersFromSearch } from '../utils/answers-from-search.js';
import { openDownloadsAt } from './screens/AudioOfflineScreen.jsx';
import { navOriginLabel } from '../utils/tabs.js';
import { AnswersShelf } from './screens/AnswersShelf.jsx';
import { AnswersMedia } from './screens/AnswersMedia.jsx';
import { AnswersSaved } from './screens/AnswersSaved.jsx';
import { readAnswersPath, writeAnswersPath } from './components/AnswersParts.jsx';
import { isAnswersGroupKey } from '../utils/answers-retired.js';
import { answersSectionAnchor } from '../utils/answers-sections.js';
import { GARDEN_DEFAULT_TIER, GARDEN_TOTAL } from '../utils/garden.js';
import { GardenDoor } from './screens/GardenDoor.jsx';
import { ContentsLinks } from './components/RelatedGroups.jsx';
import { WriteScreen } from './screens/WriteScreen.jsx';
import { setWriteDoor } from '../utils/write-door.js';
import { studiesInOrder } from './screens/StudiesHome.jsx';
import { searchBackActive, isSearchLook, RESULTS_LABEL } from '../utils/search-visit.js';
import { PANEL_MODES } from './scripture-web/use-web-selection.js';
import { onTheWeb } from '../utils/scripture-web/verse-cites.js';
import { leaveNote } from '../hooks/use-note-place.js';
import { showToast } from '../utils/toast.js';
import { pageEnds } from './pager/page-ends.js';
import { openYourData } from '../utils/your-data-link.js';
import { keepView, tabOnScreen } from '../utils/tab-view.js';
import { continueEntry, continueLabel } from './screens/HomeScreen.jsx';
import { readKind, countedReads } from '../utils/read-kind.js';
import { deviceCopy } from '../utils/device-word.js';
import { chapterName } from '../utils/chapter-name.js';
import { pageIn, pagesIn } from '../utils/collection-pages.js';
import { FIRST_LETTER } from '../utils/first-letter.js';

/** Where the reader is in this book or study, whatever they have read since (as a volume's contents, 586528dcf). */
export function chapterIndexCurrentChapter(readKey, lastReadChapters) {
  return lastReadChapters[readKey] || null;
}

/**
 * What App() must hand over, checked by tsc at the call site: a missing name is an error there, not an undefined in a
 * route. A `*` is still `any` where App() gets it: type that source first.
 * @typedef {Object} ScreenRouteDeps
 * @property {import('../hooks/use-tabs.js').Tab['screen']} screen
 * @property {import('../hooks/use-tabs.js').TabSetter<'screen'>} setScreen
 * @property {string} tabId the id of the app's tab on screen (hooks/use-tabs.js)
 * @property {import('../hooks/use-tabs.js').Tab['bookId']} bookId
 * @property {import('../hooks/use-tabs.js').TabSetter<'bookId'>} setBookId
 * @property {import('../hooks/use-tabs.js').Tab['chapterNum']} chapterNum
 * @property {import('../hooks/use-tabs.js').TabSetter<'chapterNum'>} setChapterNum
 * @property {import('../hooks/use-tabs.js').Tab['letterId']} letterId
 * @property {import('../hooks/use-tabs.js').TabSetter<'letterId'>} setLetterId
 * @property {import('../hooks/use-tabs.js').Tab['studyId']} studyId
 * @property {import('../hooks/use-tabs.js').TabSetter<'studyId'>} [setStudyId]
 * @property {import('../hooks/use-tabs.js').Tab['studyChapterId']} studyChapterId
 * @property {import('../hooks/use-tabs.js').TabSetter<'studyChapterId'>} setStudyChapterId
 * @property {import('../hooks/use-tabs.js').TabSetter<'fromStudies'>} setFromStudies
 * @property {import('../hooks/use-tabs.js').Tab['fromSearch']} fromSearch
 * @property {import('../hooks/use-tabs.js').TabSetter<'fromSearch'>} setFromSearch
 * @property {(v: boolean) => void} setFromSurprise
 * @property {import('../hooks/use-tabs.js').Tab['mode']} mode
 * @property {import('../hooks/use-tabs.js').TabSetter<'mode'>} setMode
 * @property {import('../hooks/use-tabs.js').Tab['showStudy']} showStudy
 * @property {import('../hooks/use-tabs.js').TabSetter<'showStudy'>} setShowStudy
 * @property {import('../hooks/use-tabs.js').Tab['genreId']} genreId
 * @property {import('../hooks/use-tabs.js').TabSetter<'genreId'>} setGenreId
 * @property {import('../hooks/use-tabs.js').Tab['audioColKey']} audioColKey
 * @property {import('../hooks/use-tabs.js').TabSetter<'audioColKey'>} setAudioColKey
 * @property {import('../hooks/use-tabs.js').Tab['surpriseAnchor']} surpriseAnchor
 * @property {import('../hooks/use-tabs.js').TabSetter<'surpriseAnchor'>} setSurpriseAnchor
 * @property {*} theme
 * @property {import('react').Dispatch<any>} setTheme
 * @property {import('../hooks/use-settings.js').Settings} settings
 * @property {(key: string) => void} toggleSetting
 * @property {(key: string, val: any) => void} updateSetting
 * @property {import('../hooks/use-tabs.js').Tab['titleFocusHidden']} titleFocusHidden
 * @property {import('../hooks/use-tabs.js').TabSetter<'titleFocusHidden'>} setTitleFocusHidden
 * @property {import('../hooks/use-tabs.js').Tab['headingsFocusHidden']} headingsFocusHidden
 * @property {import('../hooks/use-tabs.js').TabSetter<'headingsFocusHidden'>} setHeadingsFocusHidden
 * @property {(key: any, commitFn: any) => void} setActiveReadKey
 * @property {*} lastReadChapters
 * @property {import('react').Dispatch<any>} setLastReadChapters
 * @property {*} lastReadLetterMap
 * @property {(volKey: string, id: string) => void} setLastReadForVol
 * @property {Record<string, number | true>} readItems
 * @property {import('../hooks/use-history.js').HistoryEntry[]} readHistory
 * @property {(bid: string, cid: string | number, payload?: { words: number; activeMs: number; }) => void} markRead
 * @property {(bid: string, cid: string | number) => void} unmarkRead
 * @property {(bid: string, cid: string | number) => boolean} isRead
 * @property {(bid: string, cid: string | number) => string} getReadKey
 * @property {(bid: string) => void} clearReadForBook
 * @property {() => void} clearAllProgress
 * @property {() => void} clearHistory
 * @property {*} activeLetter
 * @property {*} activeVolKey
 * @property {*} book
 * @property {*} chapter
 * @property {() => void} goHome
 * @property {() => void} goNavOrigin
 * @property {import('../hooks/use-tabs.js').Tab['navOrigin']} navOrigin
 * @property {() => void} goSearch
 * @property {() => void} goHistory
 * @property {() => void} goSettings
 * @property {() => void} goAbout
 * @property {() => void} goVolumesHome
 * @property {() => void} goGardenBack  the Garden's Back: where the reader came in, else Home (walk #76)
 * @property {() => void} openGardenFromHome  Home's Explore door to the Garden (walk #76)
 * @property {() => void} goScripturesHome
 * @property {() => void} goBibleIdx
 * @property {() => void} goMatthewIdx
 * @property {() => void} goStudiesHome
 * @property {() => void} goNotesIndex
 * @property {() => void} goLinksIndex
 * @property {() => void} goBookmarksIndex
 * @property {() => void} goJournalHub
 * @property {() => void} goHighlightsIndex
 * @property {() => void} goProgress
 * @property {() => void} goReadingPlans
 * @property {(eid: any) => void} goJournalViewer
 * @property {(eid: any) => void} goJournalEditor
 * @property {() => void} goSearchOrigin
 * @property {any} searchOrigin  where Search's Back goes (its name is read as "Back to X")
 * @property {(volKey: any) => void} goColIdx
 * @property {(id: any) => void} handleSelect
 * @property {() => void} handleSurprise
 * @property {(id: string, clearGenre?: boolean) => void} handleScriptureSelect
 * @property {(id: any) => void} handleVolumeSelect
 * @property {(entry: any, terms?: string[], query?: string, stopTyped?: string[]) => void} handleSearchSelect
 * @property {(action: any) => void} handleSearchCommand
 * @property {(num: number) => void} selectMatthewCh
 * @property {(num: number) => void} selectBibleCh
 * @property {(id: any) => void} selectStudy
 * @property {(sid: any, chId: any) => void} selectStudyChapter
 * @property {(id: any) => any} getStudyById
 * @property {(study: any, chId: any) => any} getStudyChapter
 * @property {(slug: any) => string} studyReadKey
 * @property {boolean} studiesLoading
 * @property {boolean} studiesError
 * @property {() => void} retryStudies
 * @property {*} searchQuery
 * @property {*} setSearchQuery
 * @property {*} searchScope
 * @property {*} setSearchScope
 * @property {*} searchContext
 * @property {*} journalEntryId
 * @property {() => void} createAndEditJournal
 * @property {(card: any, open: (id: string) => void) => void} beginJournalWith
 * @property {(target: any, meta: any) => void} openInAppLetter
 * @property {*} openLinkSidebar
 * @property {(endpoint: any, meta?: any) => void} navigateToLink
 * @property {(entry: any) => void} pushFromLetter
 * @property {*} backHint
 * @property {*} [backAt]
 * @property {() => void} tapThroughBack
 * @property {(vol: any, letter: any, excerpt: any) => void} goToLetterFromMatthew
 * @property {import('../hooks/use-tabs.js').TabSetter<'navOrigin'>} setNavOrigin
 * @property {*} setNoteSheetTarget
 * @property {*} setNotebookPickerTarget
 * @property {{ current: any; }} prophecyCardStatesRef
 * @property {() => void} saveProphecyCardStates
 * @property {{ current: { chapterNum: number; }; }} fromMatthewChRef
 * @property {import('../hooks/use-tabs.js').TabSetter<'fromMatthewCh'>} setFromMatthewCh
 * @property {import('../hooks/use-tabs.js').TabSetter<'fromWtlb'>} setFromWtlb
 * @property {import('../hooks/use-tabs.js').Tab['fromWtlb']} fromWtlb
 * @property {import('../hooks/use-tabs.js').Tab['fromSurprise']} fromSurprise
 * @property {boolean} backActive
 * @property {{ current: any[] }} fromLetterRef
 * @property {string | null} searchLanding
 * @property {boolean} [fromSearchIndex]
 * @property {(v: boolean) => void} [setFromSearchIndex]
 * @property {import('../hooks/use-tabs.js').Tab['gardenPage']} gardenPage
 * @property {import('../hooks/use-tabs.js').TabSetter<'gardenPage'>} setGardenPage
 * @property {boolean} [bgDraw] true when the routes are built to draw another tab off screen (TabStage)
 */

/** The contents pages of the Volumes and the collections: [route, volKey, title, the line over it, what its rows are called]. The title is
    the collection's label where a row names none; its line is the years of its letters (yearsOf); a page of entries has no preface of its own. */
export const INDEX_ROUTES = Object.freeze([
  ['vot-index', 'two'],
  ['vot-one-index', 'one'],
  ['vot-three-index', 'three'],
  ['vot-four-index', 'four'],
  ['vot-five-index', 'five'],
  ['vot-six-index', 'six'],
  ['vot-seven-index', 'seven'],
  ['vot-timothy-index', 'timothy', '', 'The Volumes of Truth'],
  ['vot-flock-index', 'flock', '', 'The Volumes of Truth'],
  ['vot-rebuke-index', 'rebuke', '', 'A Testament Against The World'],
  ['wtlb-one-index', 'wtlb1', 'Words To Live By', 'Part One \xB7 Words of Wisdom', 'entry'],
  ['wtlb-two-index', 'wtlb2', 'Words To Live By', 'Part Two \xB7 More Words of Wisdom', 'entry'],
  ['blessed-index', 'blessed', '', 'More Declarations of Blessedness', 'entry'],
  ['holy-days-index', 'holydays', '', 'The Volumes of Truth'],
].map((r) => Object.freeze(r)));

/**
 * The reading routes drawn by LetterView, [route, volKey]. Written out, not COLLECTIONS filtered by kind: answers-entry
 * is letter-like by kind and has a view of its own.
 */
export const LETTER_VIEW_ROUTES = Object.freeze([
  ['vot-one-letter', 'one'],
  ['vot-letter', 'two'],
  ['vot-three-letter', 'three'],
  ['vot-four-letter', 'four'],
  ['vot-five-letter', 'five'],
  ['vot-six-letter', 'six'],
  ['vot-seven-letter', 'seven'],
  ['vot-timothy-letter', 'timothy'],
  ['vot-flock-letter', 'flock'],
  ['vot-rebuke-letter', 'rebuke'],
].map((r) => Object.freeze(r)));
/** The WtlbEntryView routes: [route, volKey]. */
export const ENTRY_VIEW_ROUTES = Object.freeze([
  ['wtlb-one-entry', 'wtlb1'],
  ['wtlb-two-entry', 'wtlb2'],
  ['blessed-entry', 'blessed'],
].map((r) => Object.freeze(r)));

/** @param {ScreenRouteDeps} deps
    @returns {Record<string, () => any>} screen id → its route (twenty-seven of them from the lists above) */
export function buildScreenRoutes({
  screen, setScreen, tabId,
  bookId, setBookId, chapterNum, setChapterNum,
  letterId, setLetterId,
  studyId, setStudyId, studyChapterId, setStudyChapterId,
  setFromStudies,
  fromSearch, setFromSearch, setFromSurprise,
  mode, setMode, showStudy, setShowStudy,
  genreId, setGenreId, surpriseAnchor, setSurpriseAnchor,
  audioColKey, setAudioColKey,
  theme, setTheme,
  settings, toggleSetting, updateSetting,
  titleFocusHidden, setTitleFocusHidden,
  headingsFocusHidden, setHeadingsFocusHidden,
  setActiveReadKey,
  lastReadChapters, setLastReadChapters,
  lastReadLetterMap, setLastReadForVol,
  readItems, readHistory,
  markRead, unmarkRead, isRead, getReadKey, clearReadForBook, clearAllProgress, clearHistory,
  activeLetter, activeVolKey,
  book, chapter,
  goHome, goNavOrigin, navOrigin, goSearch, goHistory, goSettings, goAbout,
  goVolumesHome, goScripturesHome, goBibleIdx, goMatthewIdx,
  goStudiesHome, goGardenBack, openGardenFromHome,
  goNotesIndex, goLinksIndex, goBookmarksIndex, goJournalHub, goHighlightsIndex,
  goProgress,
  goReadingPlans,
  goJournalViewer, goJournalEditor,
  goSearchOrigin, searchOrigin, goColIdx,
  handleSelect, handleSurprise, handleScriptureSelect, handleVolumeSelect,
  handleSearchSelect, handleSearchCommand,
  selectMatthewCh, selectBibleCh, selectStudy, selectStudyChapter,
  getStudyById, getStudyChapter, studyReadKey,
  studiesLoading, studiesError, retryStudies,
  searchQuery, setSearchQuery, searchScope, setSearchScope, searchContext,
  journalEntryId, createAndEditJournal, beginJournalWith,
  openInAppLetter, openLinkSidebar, navigateToLink, pushFromLetter,
  backHint, tapThroughBack, goToLetterFromMatthew,
  setNavOrigin, setNoteSheetTarget, setNotebookPickerTarget,
  prophecyCardStatesRef, saveProphecyCardStates,
  fromMatthewChRef, setFromMatthewCh,
  setFromWtlb,
  fromWtlb, fromSurprise, backActive, fromLetterRef, searchLanding,
  fromSearchIndex = false, setFromSearchIndex = undefined,
  gardenPage, setGardenPage,
  // True while drawing another tab's card (TabStage): that must change nothing in the app.
  bgDraw,
}) {
  // Settings' Search switch is one rule: off, searchDoor is undefined and no screen draws a way into Search.
  const searchDoor = settings.searchEnabled !== false ? goSearch : undefined;
  // The open letter, for its own volume's route only: any other route gets null and draws nothing.
  const actL = (k) => (activeVolKey === k ? activeLetter : null);
  // The chosen Bible edition for THIS book, null when off: no Listen button. Per book, because an edition may lack some
  // books.
  // BibleChapterView's ReadAlongHighlight reads its timings by this volKey without asking whether there is a recording.
  const bibleAudioFor = (bookIdForAudio) => {
    const ed = resolveBibleAudio({ settings, bookId: bookIdForAudio }).offer;
    return ed ? { volKey: ed.volKey, label: ed.label, bookId: recordedBookId(bookIdForAudio) } : null;
  };
  // Opens a row of a list (History, Notes, Today…). It clears the find anchor first: it is not a search hit, and
  // navigateToLink keeps an anchor the endpoint doesn't name.
  const _listOpen = (endpoint, meta) => { setSurpriseAnchor(null); navigateToLink(endpoint, meta); };
  /** What a list named `name` does with a row's link: it opens, and the way back says the list's name. */
  const _openFor = (/** @type {string} */ name) => (/** @type {any} */ endpoint, /** @type {any} */ meta) => { if (endpoint) _listOpen(endpoint, meta || { sourceLetterTitle: name }); };
  /** A chapter chosen from the one he is in (its title, ChapterPicker): "Back to John 3" stands over it. */
  const _pickChapter = (/** @type {string} */ bookId, /** @type {number} */ chapter, /** @type {string} */ from) => _listOpen({ type: 'bible', bookId, chapter }, { sourceLetterTitle: from, picked: true });
  const _planCol = (bid) => COLLECTIONS.find((c) => c.readKey === bid) || null;
  /** Where the Volumes begin, from an empty Home, Progress or History ("Start here"): Back returns there. */
  const _openFirstLetter = (/** @type {string} */ from) => {
    setGenreId(null);
    setActiveReadKey('vol:' + FIRST_LETTER.volKey, () => setLastReadForVol(FIRST_LETTER.volKey, FIRST_LETTER.id));
    _listOpen({ screen: FIRST_LETTER.screen, letterId: FIRST_LETTER.id }, { sourceLetterTitle: from, silent: true });
  };
  // The Listen tab's "Start here": the letter Home begins with, read aloud, then the rest of its volume.
  const _playFirstLetter = async () => {
    await window.__loadVotCorpus?.();
    const col = COL_BY_KEY.get(FIRST_LETTER.volKey);
    AudioPlayer.playCollection({ volKey: FIRST_LETTER.volKey, items: pagesIn(col), collectionLabel: col.label, startId: FIRST_LETTER.id });
  };
  // What the places' own Continue reads (PlaceContinue): nothing with History switched off.
  const _placeHistory = settings.historyEnabled !== false ? readHistory : null;
  // The Bible's page. An old tab on 'scripture-genre' opens it on that group's testament.
  const _bibleHome = () => (
    <ScripturesHome
      onSelect={(/** @type {[id: string, clearGenre?: boolean]} */ ...a) => { _startNewTrail(); handleScriptureSelect(...a); }}
      group={genreId} onBack={goHome}
      onSearch={searchDoor}
      history={_placeHistory} onContinue={_openHistoryEntry}
      translation={settings.translation}
      onTranslation={(/** @type {string} */ v) => updateSetting('translation', v)}
    />
  );
  /** The group a book stands in ("The Law"), the small line over its name. @param {any} id */
  const _groupOf = (id) => {
    const g = typeof SCRIPTURE_GENRES === 'undefined' ? null : [...SCRIPTURE_GENRES.ot, ...SCRIPTURE_GENRES.nt].find((x) => x.books.some((b) => b.id === id));
    return g && !(g.books.length === 1) ? g.label : null;
  };
  // What a reading plan asks of the app (utils/plan-mode.js). Listen plays the readings as one queue, each in its own
  // recording;
  // one with none is passed over. An off-screen draw (bgDraw) hands over nothing. Back from a plan's page: Home when
  // Home opened it; from inside a reading, where its page led before; else the Library.
  const _openPlansAt = (/** @type {any[]} */ views, /** @type {any} */ draft = null) => {
    openPlanNav(views, draft);
    if (!(readingOf(tabNow()).inList && navOrigin)) setNavOrigin({ screen: screen === 'home' ? 'home' : 'library', returnOrigin: null });
    setScreen('reading-plans');
  };
  const _leaveList = () => { if (!backActive) return false; tapThroughBack(); return true; };
  if (!bgDraw) {
    const at = readingOf(tabNow()), inPlan = at.inList && at.list.id.startsWith('plan:');
    setPlanHost({
      gardenTier: settings.gardenTier, markRead, unmarkRead, isRead, openPlans: _openPlansAt, leave: _leaveList, search: searchDoor,
      listen: (refs, label, runId) => {
        const items = planPortion(refs);
        return items.length > 0 && AudioPlayer.playPortion({ items, label, run: runId }) !== false;
      },
      recorded: (ref) => planPortion([ref]).some((it) => AudioPlayer.hasAudio(it.volKey, it.item.id)),
    });
    notePlanPage(inPlan && at ? at.list.id : null);
  }
  // The recordings of a plan's coming days, to save on the phone: the same tracks Listen plays.
  const planTracks = (refs) => AudioPlayer.portionTracks(planPortion((Array.isArray(refs) ? refs : []).filter(Boolean)));
  function planPortion(list) {
    const items = [];
    for (const ref of list) {
      const col = _planCol(ref.bid), page = placeOfKey(ref.bid + ':' + ref.cid);
      if (page && page.kind === 'study' && page.studyId !== MATTHEW_STUDY) {
        const { title, study } = studyTitles(page);
        items.push({ volKey: 'study', item: { id: ref.cid, title }, collectionLabel: study });
      } else if (col) {
        const item = pageIn(col, ref.cid);
        if (item) items.push({ volKey: col.volKey, item, collectionLabel: col.label });
      } else {
        const audio = bibleAudioFor(ref.bid);
        // With the book's title, or the player and Recently played say only "1 · Chapter 1".
        if (audio) items.push({ volKey: audio.volKey, item: { id: audio.bookId, title: bookTitle(ref.bid) }, collectionLabel: audio.label, chapterNum: Number(ref.cid) });
      }
    }
    return items;
  }
  // The player is a plain module, so the settings are pushed to it at each render. An unknown voice means the main
  // reading.
  AudioPlayer.setPreferredReader(settings.letterReader);
  // The same for the download stores.
  setWifiOnly(settings.downloadWifiOnly === true);
  // The step of every skip control, the lock screen's too.
  AudioPlayer.setSkipSeconds(settings.skipSeconds);
  // A plan's next 7 days, and if asked the next 3 after the one playing, download on Wi-Fi.
  setAutoDownloads(planTracks, settings.keepNextReady === true, settings.keepStarred === true);
  const colReadNavProps = (volKey, clearSurprise) => {
    const rk = COL_BY_KEY.get(volKey).readKey;
    return {
      volKey, // the reading view's collection
      onMarkRead: (payload) => markRead(rk, letterId, payload),
      // The key markRead's record uses: progress and completion must share one.
      readTrackKey: getReadKey(rk, letterId),
      onUnmark: () => unmarkRead(rk, letterId),
      isRead: (id) => isRead(rk, id),
      onNavigate: (id) => { if (clearSurprise) setSurpriseAnchor(null); setLetterId(id); setActiveReadKey('vol:' + volKey, () => setLastReadForVol(volKey, id)); },
      onHome: () => goColIdx(volKey),
    };
  };
  // Picking from a contents page starts a new trail: Back would read a stale Surprise, search, study or Matthew flag
  // before the page's own way. The find anchor goes too, or its old pill comes back on the same letter.
  const _startNewTrail = () => { setFromSearch(false); setFromSurprise?.(false); setFromStudies?.(false); setFromMatthewCh?.(null); setSurpriseAnchor(null); };
  // A chapter picked from a Bible or Matthew index ends a Surprise but keeps fromSearch: a book found in Search lands
  // there, and
  // Back still returns to the results.
  const _leaveSurprise = () => { setFromSurprise?.(false); };
  // ...and Back from that chapter goes to the index first, then to the results.
  const _pickFromIndex = () => { _leaveSurprise(); setFromSearchIndex?.(!!fromSearch); };
  const _fromSearchIndex = !!fromSearch && !!fromSearchIndex;
  /** The way back to the index a chapter was picked from: that index, the mark spent. @param {() => void} go */
  const _backToIndex = (go) => () => { setFromSearchIndex?.(false); go(); };
  const colIdxProps = (volKey) => {
    const col = COL_BY_KEY.get(volKey);
    const nav = (id) => { _startNewTrail(); setLetterId(id); setActiveReadKey('vol:' + volKey, () => setLastReadForVol(volKey, id)); setScreen(col.letterScreen); };
    const props = {
      onSelect: nav,
      onSelectPreface: col.prefaceGlobal ? nav : undefined,
      // Where the reader is in THIS volume, whatever they read since. Not the resume dot: no showReadingDot here.
      currentLetter: lastReadLetterMap[volKey] || null,
      isRead: (id) => isRead(col.readKey, id),
      progressKeyFor: (id) => getReadKey(col.readKey, id),
      markAsReadEnabled: settings.markAsRead,
      after: <ContentsLinks volKey={volKey} label={col.label} onInAppLink={sharedViewProps.onInAppLink} onNavigateToLink={navigateToLink} />,
    };
    // The whole collection as one queue. AUDIO_MANIFEST comes with the letters' file: until then no Listen.
    if (AudioPlayer.collectionHasAudio(volKey)) props.listen = { volKey, items: pagesIn(col), label: col.label };
    return props;
  };
  const _idxNav = () => _navTo(goVolumesHome, 'Volumes')();
  // The contents pages' bar: Back to Volumes and Search; the page's name moves into it once the title has scrolled
  // away.
  const _idxBar = () => ({
    ...(backHint ? _barTo(tapThroughBack, backHint.title) : _barTo(goVolumesHome, 'Volumes'))(),
    heroTitle: ([...COL_BY_KEY.values()].find((col) => col && col.indexScreen === screen) || {}).label || '',
  });
  // From a search hit the ‹ and the back pill go to the results, whenever the phone's Back would (searchBackActive
  // mirrors use-android-back.js's order).
  const _searchBack = searchBackActive({
    screen, fromSearch, fromSurprise, fromWtlb,
    fromMatthewCh: fromMatthewChRef ? fromMatthewChRef.current : null,
    backActive, fromSearchIndex: _fromSearchIndex,
  });
  const _backToResults = () => { setFromSearch(false); setSurpriseAnchor(null); setScreen('search'); };
  const _resultsBack = _searchBack ? { onBack: _backToResults, label: RESULTS_LABEL } : null;
  // The ‹ of a reading page keeps the phone's Back's order: the results; the page whose link, note, list or Continue
  // opened this one; Home after a Surprise. None of them: null, and it goes up to the contents, as the line over the
  // title always does.
  const _navBack = (() => {
    if (_resultsBack) return _resultsBack;
    if (backActive) {
      const top = (fromLetterRef && Array.isArray(fromLetterRef.current) ? fromLetterRef.current : []).slice(-1)[0] || {};
      const place = backHint ? (backHint.volumeLabel ? backHint.volumeLabel + ' · ' : '') + backHint.title
        : (top.sourceScreen !== 'home' && top.sourceLetterTitle) || navOriginLabel({
          screen: top.sourceScreen, bookId: top.sourceBookId, chapterNum: top.sourceChapterNum, letterId: top.sourceLetterId,
          studyId: top.sourceStudyId, studyChapterId: top.sourceStudyChapterId,
        });
      return { onBack: tapThroughBack, label: place };
    }
    return fromSurprise ? { onBack: () => { _leaveSurprise(); goHome(); }, label: 'Read' } : null;
  })();
  // `plain`: "results" is a word, not a title, so the pill writes it small.
  const _readerBackHint = _searchBack ? { title: RESULTS_LABEL, volumeLabel: null, plain: true } : backHint;
  const _searchLook = isSearchLook({ fromSearch, fromSurprise, searchLanding, screen, bookId, chapterNum, letterId, studyId, studyChapterId });
  // A plan's readings count even with Mark as read off.
  // A place: { bookId, chapterNum } (a Bible or Matthew chapter) or { volKey, letterId } (a letter-shaped page).
  const _planHoldsOpen = (/** @type {any} */ at) => {
    const store = planStore();
    if (!store || typeof store.holds !== 'function') return false;
    if (at.bookId) return store.holds(at.bookId, at.chapterNum);
    const col = at.volKey ? COL_BY_KEY.get(at.volKey) : null;
    return !!(col && at.letterId && store.holds(col.readKey, at.letterId));
  };
  const _markAsReadAt = (/** @type {any} */ at, /** @type {boolean} */ look) => (look ? false : settings.markAsRead === false && _planHoldsOpen(at) ? true : settings.markAsRead);
  const _readerMarkAsRead = _markAsReadAt(screen === 'bible-ch' || screen === 'matthew-ch'
    ? { bookId: screen === 'matthew-ch' ? 'matthew' : bookId, chapterNum } : { volKey: activeVolKey, letterId }, _searchLook);
  // "Write in your journal" on a page: Back from the editor is that page. `goOn`: the entry begun there earlier today
  // opens, its caret after the last words.
  const _writeInJournal = (/** @type {any} */ card, /** @type {any} */ from, /** @type {string} */ goOn = '') => {
    const open = (/** @type {string} */ id) => { navigateToLink({ type: 'journal', entryId: id }, from); setScreen('journal-editor'); };
    if (!goOn) { beginJournalWith(card, open); return; }
    window.navHandoff.set('journalNewEntry', goOn);
    window.navHandoff.set('journalWriteOn', goOn);
    open(goOn);
  };
  const sharedViewProps = {
    onSearch: searchDoor, onSettings: goSettings, onHistory: goHistory,
    theme, onThemeChange: setTheme, surpriseAnchor,
    onInAppLink: (/** @type {any} */ link, /** @type {any} */ from) => whenKnown(link, (l) => {
      const list = l.letterTitle ? null : COLLECTIONS.find((c) => c.registryLabel === l.collection);   // a collection's own page ("Regarding The Holy Days")
      if (list) { navigateToLink({ screen: list.indexScreen }, from); return; }
      if (l.landing) setSurpriseAnchor(l.landing);   // the section of the page the link names
      openInAppLetter(l, from);
    }), backHint: _readerBackHint, navBack: _navBack,
    onNavigateToLink: navigateToLink, onWriteInJournal: _writeInJournal,
    onLinkOpen: openLinkSidebar,
    onBack: _resultsBack ? _resultsBack.onBack : () => window.handleAndroidBack && window.handleAndroidBack(),
    markAsReadEnabled: _readerMarkAsRead,
    // The light on the words and the following scroll are two settings. Missing means on: an older backup doesn't have
    // them.
    readAlongOn: settings.readAlongHighlight !== false,
    readAlongFollow: settings.readAlongFollow !== false,
    showSongs: settings.showLetterSongs !== false,
  };
  // A {{nav:bookId:chapter}} chip, by navigateToLink: it gives the pill "Back to <entry>" and loads the Bible. The
  // phone's Back still reads fromWtlb once the pill is spent.
  const _navToChapter = (bid, ch, srcTitle) => {
    setFromWtlb(screen);
    navigateToLink({ type: 'bible', bookId: bid, chapter: ch }, { sourceLetterTitle: srcTitle || null });
  };

  // Opens the words of what is playing, without touching the playback. The key is "volKey:itemId": a collection's
  // letter; a Bible edition's chapter (1 when the track names none); a study's chapter, whose id begins with the
  // study's, so nothing waits for the 4 MB studies file. A recording of several letters has no key: textKeyOf says
  // which is being read.
  // The pill names the page it returns to: the Songs screen's top frame, Listen, or that page's own title.
  const _audioTextFrom = (sourceScreen) => {
    if (sourceScreen === SONGS_SCREEN) {
      const frames = decodeSongsRoute(audioColKey);
      const fn = /** @type {any} */ (globalThis).songsFrameTitle;
      return fn ? fn(frames[frames.length - 1], /** @type {any} */ (globalThis).AudioLibraryStore) : 'Songs of The Volumes of Truth';
    }
    if (String(sourceScreen).startsWith('audio-library')) return 'Listen';
    if (sourceScreen === 'home') return 'Read';
    const title = document.title.replace(/\s+[—-]\s+VOTReader$/, '').trim();
    return title && title !== 'VOTReader' ? title : 'Back';
  };
  // From a Listen screen, or a player opened over one, there is no pill (the owner's choice), but the phone's Back
  // still returns.
  // `look`: only the words of what he hears, so Continue keeps the page he was reading.
  const _openAudioText = (track, sourceScreen, look = false) => {
    /** Already the page on the screen: the player closes over it, and it is not opened again with a way back to itself. */
    const here = (/** @type {string} */ sc, /** @type {boolean} */ same) => screen === sc && same;
    const fromTitle = _audioTextFrom(sourceScreen);
    // Home too: the bar's own back goes there.
    const silent = sourceScreen === 'home'
      || (sourceScreen !== SONGS_SCREEN && String(sourceScreen).startsWith('audio-library'));
    const linkMeta = { sourceLetterTitle: fromTitle, ...(silent ? { silent: true } : null), ...(look ? { midway: true } : null) };
    // textKeyOf (AudioShelf): the track's own key, or for a WTLB compilation the
    // letter under the clock — the same rule hasTextDestination gates the tap on.
    const key = textKeyOf(track) || '';
    const divider = key.indexOf(':');
    if (divider < 1 || divider >= key.length - 1) return;
    setSurpriseAnchor(null);   // no old find pill
    const volKey = key.slice(0, divider);
    const id = key.slice(divider + 1);
    if (volKey.indexOf('bible-') === 0) {
      // navigateToLink gives the pill and loads the Bible.
      const m = typeof track.partLabel === 'string' ? track.partLabel.match(/^Chapter (\d+)$/) : null;
      // A Bible edition's Matthew opens the Bible's Matthew; the Study Bible's own recording, the Study Bible's.
      const plain = id === 'matthew' && volKey !== STUDY_BIBLE_VOL, book = plain ? 'matthew-plain' : id, chapter = m ? Number(m[1]) : 1;
      if (here(book === 'matthew' ? 'matthew-ch' : 'bible-ch', (book === 'matthew' || bookId === book) && chapterNum === chapter)) return;
      navigateToLink({ type: 'bible', bookId: book, chapter }, linkMeta);
      return;
    }
    if (volKey === 'study') {
      const stem = id.match(/^(.+)-ch\d+$/);
      if (!stem) return;   // a key of another build, from a saved row: nothing, not a crash
      if (here('bible-study-chapter', studyChapterId === id)) return;
      navigateToLink({ type: 'study-letter', studyId: stem[1], studyChapterId: id }, linkMeta);
      return;
    }
    const collection = COL_BY_KEY.get(volKey);
    if (!collection || !collection.letterScreen || here(collection.letterScreen, letterId === id)) return;
    // The reading dot moves once the page is there, unless this is only a look (use-reading-position-nav.js).
    pushFromLetter({
      sourceScreen,
      // Where the pill returns: the screen AND the place on it (a letter or chapter the desk was opened over).
      sourceLetterId: letterId, sourceBookId: bookId, sourceChapterNum: chapterNum,
      sourceStudyId: studyId, sourceStudyChapterId: studyChapterId,
      destSnapshot: { screen: collection.letterScreen, letterId: id },
      ...linkMeta,
    });
    setLetterId(id);
    setScreen(collection.letterScreen);
  };
  /** Read, or heard to its end, on a volume's Listen page: the same marks its contents page and the player's credit
   *  (useMarkAsRead) use. A Bible edition asks by chapter. */
  const _audioItemRead = (volKey, id, chapterNum) => {
    if (volKey.indexOf('bible-') === 0) {
      const bid = id === 'matthew' && volKey !== 'bible-tsot-matthew' ? 'matthew-plain' : id;
      return !!chapterNum && isRead(bid, chapterNum);
    }
    if (volKey.indexOf('study:') === 0) {
      const s = getStudyById(volKey.slice(6));
      return !!s && isRead(studyReadKey(s.slug), id);
    }
    const col = COL_BY_KEY.get(volKey);
    return !!(col && col.readKey) && isRead(col.readKey, id);
  };
  // The player is drawn outside the routes, so what it opens goes through window, set anew at each build: the closure
  // must know the CURRENT screen. Send feedback: goAbout keeps the way back, and the last setScreen counts.
  if (!bgDraw) setWriteDoor(() => { goAbout(); setScreen('write'); });
  if (!bgDraw) window.__openAudioText = (track, picked = false) => _openAudioText(track, screen, !picked);
  // The player's Voice chips move settings.bibleAudio too, or every other Listen button keeps the edition just left.
  // Not an unknown or hidden edition, and not the Study Bible's own Matthew: one book in its own words.
  if (!bgDraw) window.__setBibleAudioEdition = (id) => { if (id !== 'tsot-matthew' && bibleAudioOffered(bibleAudioEdition(id))) updateSetting('bibleAudio', id); };
  /** Another page of the app, whose Back comes back to `origin`, and from there to where that came from. */
  const _goFrom = (/** @type {any} */ origin, /** @type {any} */ to) => { setNavOrigin({ ...origin, returnOrigin: navOrigin || null }); setScreen(to); };
  // The sub-screen's Back is Listen, and Listen's own Back stays what it was.
  const _enterAudioSub = (destination) => _goFrom({ screen: 'audio-library' }, destination);
  /** Opens one list of recordings from the Listen page `from`, where its Back returns. */
  const _openRecordings = (/** @type {string} */ from) => (/** @type {string} */ vk) => { setAudioColKey(vk); _goFrom({ screen: from }, 'audio-library-collection'); };
  // The Songs are one screen with a stack of frames in the tab's audioColKey (utils/songs-route.js). Back pops a frame
  // first, the phone's Back by __songsBack; then it returns to `origin`.
  const _openSongs = (frames, origin) => {
    setAudioColKey(encodeSongsRoute(frames));
    setNavOrigin({ ...origin, returnOrigin: navOrigin || null });
    setScreen(SONGS_SCREEN);
  };
  /** The Garden's pictures over the page `origin`, where their Back returns (app.jsx goGardenBack). */
  const _toGarden = (/** @type {any} */ origin) => { setNavOrigin({ ...origin, garden: true, returnOrigin: navOrigin || null }); handleVolumeSelect('garden'); };
  /** The open player, over the page he is on; with nothing in it yet, Listen. */
  const _openPlayer = () => { if (AudioPlayer.getState().status === 'idle' || !requestFullPlayer()) setScreen('audio-library'); };
  /**
   * A page of the app named in Search: its Back returns to the results, a letter list by the way-back stack, any other
   * by the origin. The Bible, the Volumes and Listen go Back to Read, as ever.
   */
  const _openFromSearch = (/** @type {string} */ to, /** @type {string} */ page = '') => {
    const origin = { screen: 'search', label: 'Search', returnOrigin: navOrigin || null };
    if (to === 'player') { _openPlayer(); return; }
    if (page) keepView(to, { open: [page], straight: page });
    if (to === SONGS_SCREEN) { _openSongs([{ k: 'hub', q: '' }], { screen: 'search' }); return; }
    if (to === 'matthew-idx') { handleSearchSelect({ __direct: true, ref: { kind: 'ref-book', bookId: 'matthew', study: true } }); return; }
    if (to === 'garden') { _toGarden(origin); return; }
    if (to === 'answers-home') openAnswersLandingFromSearch('');
    else if (to === 'studies-home' || COLLECTIONS.some((c) => c.indexScreen === to)) pushFromLetter({ sourceScreen: 'search', sourceLetterTitle: 'Search', destSnapshot: { screen: to } });
    else if (to !== 'scriptures-home' && to !== 'volumes-home' && to !== 'audio-library') setNavOrigin(origin);
    setScreen(to);
  };
  // True when the popped frame was no step of the browser's (songsDepth).
  const _songsBack = () => {
    const popped = popSongsFrame(audioColKey);
    if (popped) { setAudioColKey(popped); return songsDepth(screen, popped) === songsDepth(screen, audioColKey); }
    goNavOrigin();
    return false;
  };
  if (!bgDraw) window.__songsBack = screen === SONGS_SCREEN ? _songsBack : null;
  // The journal editor's Back, its own and the phone's: a new entry goes to where it was begun, any other to its page.
  const _journalEditorBack = () => {
    const way = (fromLetterRef.current || []).slice(-1)[0], to = way && way.destSnapshot;
    let isNew = window.navHandoff.take('journalNewEntry') === journalEntryId;
    // The app was loaded again meanwhile: an entry still empty is marked as new on the phone.
    try { isNew = isNew || localStorage.getItem('vot-journal-new-entry-stats') === journalEntryId; } catch (_e) { /* no storage */ }
    if (!isNew) goJournalViewer(journalEntryId);
    else if (to && to.screen === 'journal-viewer' && to.journalEntryId === journalEntryId) tapThroughBack();
    else setScreen('journal-home');
  };
  if (!bgDraw) window.__journalEditorBack = screen === 'journal-editor' ? _journalEditorBack : null;
  // Downloads, opened at a collection ("Choose…") or On this phone; Back returns to the page it came from.
  if (!bgDraw) window.__openDownloads = (at, label) => {
    openDownloadsAt(at);
    setNavOrigin(_hereOrigin({ label: label || '' }));
    setScreen('audio-library-offline');
  };
  /** The page on screen as a way back to it (goNavOrigin). @param {any} [more] */
  const _hereOrigin = (more) => ({ screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, audioColKey, ...(screen === 'garden-view' ? { gardenPage } : null), returnOrigin: navOrigin || null, ...more });
  // A link to a picture of the Garden or to a plan (hooks/use-shared-songs-link.js). What it takes the place of comes
  // back with Back: his own page of the Garden, the plan he was putting together.
  if (!bgDraw) window.__openGarden = (/** @type {string} */ page) => {
    if (!(+page >= 1 && +page <= GARDEN_TOTAL)) return false;
    // (0: he has none yet, and keeps where the link leads him.)
    setNavOrigin(_hereOrigin({ garden: true, gardenPage: screen === 'garden-view' ? gardenPage : GardenPosStore.get() }));
    if (+page === 1) GardenPosStore.set(1);   // or it goes on to the page he left
    handleVolumeSelect('garden');
    setGardenPage(+page);
    return true;
  };
  if (!bgDraw) window.__openPlan = (/** @type {string} */ value) => {
    const of = planOfLink(value), set = of && setOfKind(of.kind, of.pace, new Date());
    if (!set) return false;
    const plansAt = planNavNow();
    _openPlansAt([{ v: 'change', id: 'new' }], { id: 'new', set, was: JSON.stringify(set), picks: [] });   // that plan, ready to start; Back is where he was
    setNavOrigin(_hereOrigin({ plansAt }));
    return true;
  };
  // One of the app's pages by its address (utils/page-names.js). Back is the page he was on. Songs and Reading plans open at their first
  // page, which is what the address names, and not at the one he left inside them.
  if (!bgDraw) window.__openPage = (/** @type {string} */ name) => {
    const page = (askOfPage(name) || {}).nav;
    if (!page) return false;
    setNavOrigin(_hereOrigin(page.screen === 'reading-plans' ? { plansAt: planNavNow() } : undefined));
    if (page.screen === 'reading-plans') openPlanNav([]);
    if (page.bookId) setBookId(page.bookId);
    if (page.studyId && setStudyId) setStudyId(page.studyId);
    if (page.letterId) setLetterId(page.letterId);
    if (page.audioColKey || page.screen === SONGS_SCREEN) setAudioColKey(page.audioColKey || encodeSongsRoute([]));
    setScreen(page.screen);
    return true;
  };
  if (!bgDraw) window.__openSongs = (frames, label) => {
    if (screen === SONGS_SCREEN) {
      // Not the page already on top again: the first Back would go nowhere.
      const stack = decodeSongsRoute(audioColKey);
      const top = stack[stack.length - 1];
      const fresh = (frames || []).filter((f, i) => i > 0 || !(f && top && f.k === top.k && (f.v || '') === (top.v || '')));
      if (fresh.length) setAudioColKey(encodeSongsRoute(/** @type {any[]} */ (stack).concat(fresh)));
      return;
    }
    _openSongs(frames, _hereOrigin({ label: label || (screen === 'home' ? '' : _audioTextFrom(screen)) }));
  };

  // The doors into the Scripture Web. start: { verse }, { book, chapter? }, { letterKey } or 'this-letter'; opts.check
  // only asks whether there is a door. This page becomes the way back, and the start rides navHandoff 'webStart' into
  // the route below.
  if (!bgDraw) window.__openScriptureWeb = (start, opts) => {
    // opts.mine: My Web, without a start; a link's id opens its card.
    if (opts && opts.mine) {
      if (opts.check) return true;
      window.navHandoff.set('webMine', opts.mine);
      setNavOrigin(_hereOrigin());
      setScreen('scripture-web');
      return true;
    }
    let to = start;
    if (start === 'this-letter') {
      to = screen === 'bible-study-chapter' && studyId && studyChapterId
        ? { letterKey: 'study:' + studyId + '/' + studyChapterId }
        : activeVolKey && activeLetter && activeLetter.id ? { letterKey: activeVolKey + '/' + activeLetter.id } : null;
    }
    if (!to || typeof to !== 'object') return false;
    // no letter mode in the web's panel: it would open at its old place
    if (to.letterKey && !PANEL_MODES.letter) return false;
    // nor does the web know every letter; one offered before that was known says so when tapped
    const there = !to.letterKey || onTheWeb(to.letterKey);
    if (opts && opts.check) return there;
    if (!there) {
      showToast({ id: 'vot-toast-web', className: 'vot-toast', text: 'Nothing from this page is on the Scripture Web.' });
      return false;
    }
    window.navHandoff.set('webStart', to);
    // what stood open over the page is open again on Back: a footnote's card, or the verse's sheet
    const sourceNote = leaveNote(), sourceSheet = opts && opts.sheet;
    setNavOrigin(_hereOrigin(sourceNote || sourceSheet ? { left: { sourceNote, sourceSheet } } : undefined));
    setScreen('scripture-web');
    return true;
  };
  if (!bgDraw && screen !== 'scripture-web' && window.navHandoff) window.navHandoff.clear('webStart');
  // Home ends a visit to Answers that began in Search.
  if (!bgDraw && screen === 'home') setAnswersFromSearch(null);

  // The letters' file loads late: every route that needs it shows a loading page until then. App() follows its version.
  const _votReady = !!window.__votCorpus?.loaded;
  // A file can fail to load (offline, 404): a retry, not an endless "Loading…". The loader clears its promise on
  // failure, so calling it again starts anew.
  /**
   * What every page shows that is loading, gone or failed: the words, a way on, and the bars. Loading is a status, a
   * failure an alert, for a screen reader. It must not be able to fail itself, so ScreenLayout and LibraryNav are used
   * only if they are there.
   * @param {{ say: any, label?: string, onGo?: () => void, nav?: () => any, bar?: (() => any) | null, role?: 'status' | 'alert' }} v
   * @returns {any} never null
   */
  const _fallbackView = ({ say, label, onGo, nav, bar, role }) => {
    const body = (
      <div className={'route-fallback' + (role === 'status' ? ' sc-sheet-loading' : '')} role={role}>
        <div>{say}</div>
        {label ? <button type="button" className="ui-btn" onClick={onGo}>{label}</button> : null}
      </div>
    );
    if (typeof ScreenLayout !== 'function') return body;
    // In a contents page's own bar, so nothing jumps when it lands.
    let utility = null;
    try { utility = bar ? bar() : null; } catch (_e) { utility = null; }
    if (utility) return <ScreenLayout utility={utility}>{body}</ScreenLayout>;
    let navEl = null;
    try { navEl = (typeof LibraryNav === 'function' && nav) ? nav() : null; } catch (_e) { navEl = null; }
    return <ScreenLayout navChildren={navEl}>{body}</ScreenLayout>;
  };
  /** LibraryNav with the way back the page itself will have (_navBack), else one to `onBack` (named `backLabel`), and
   * the usual top-bar actions. */
  const _navTo = (/** @type {() => void} */ onBack, /** @type {string} */ backLabel) => () => LibraryNav({
    onBack: _navBack ? _navBack.onBack : onBack, backLabel: _navBack ? _navBack.label : backLabel,
    onSettings: goSettings, onHistory: goHistory, onSearch: searchDoor,
    theme, onThemeChange: setTheme,
  });
  /** A contents page's utility bar for its loading view: Back to `backLabel`, Search (as the page itself has). */
  const _barTo = (/** @type {() => void} */ onBack, /** @type {string} */ backLabel) => () => ({
    title: '', onBack, backLabel: 'Back to ' + backLabel,
    actions: [searchDoor ? <BarAction key="s" icon="search" label="Search" onClick={searchDoor} /> : null],
  });
  /** Why a page is not here, as far as the app can know. */
  const _notHere = () => (navigator.onLine === false
    ? deviceCopy('You’re offline, and this isn’t on this phone yet. Go online to read it.')
    : 'Couldn’t load this. Check your connection, then try again.');
  const _corpusView = (corpus, loadFn, loadingLabel, nav = _navTo(goHome, 'Read'), bar = null) => {
    if (corpus && corpus.error) {
      return _fallbackView({
        say: _notHere(), label: 'Try again', role: 'alert', nav, bar,
        onGo: () => { loadFn?.(true); },   // an explicit retry (h1104-19: a render's ask waits out a fresh failure)
      });
    }
    // A load started while rendering. That is safe only because the loader does nothing while a load is running and
    // never tells anyone at once: one that did would loop the render.
    loadFn?.();
    return _fallbackView({ say: loadingLabel, role: 'status', nav, bar });
  };
  const _matthewView = (/** @type {any} */ bar = null) => _corpusView(window.__matthewCorpus, window.__loadMatthewCorpus, 'Loading Matthew…', _navTo(goStudiesHome, 'Studies'), bar);
  /**
   * The letter is no longer in the file: a saved tab can name one, and would open blank at every start.
   * _validateTabState can't see it, for the letters load later. A way back to its collection, no error.
   * @param {string} volKey
   * @returns {any} never null
   */
  /**
   * The same for a study or a part of one: loading, failed (try again), or no longer there.
   * @param {boolean} [partGone] the study is there, the part is not
   * @returns {any} never null
   */
  const _deadStudy = (partGone) => {
    const failed = studiesError && !studiesLoading;
    if (!failed && (studiesLoading || typeof BIBLE_STUDIES === 'undefined')) {
      return _fallbackView({ say: 'Loading…', role: 'status', nav: _navTo(goStudiesHome, 'Studies') });
    }
    const say = failed ? _notHere() : partGone ? 'This part is no longer available.' : 'This study is no longer available.';
    const label = failed ? 'Try again' : partGone ? 'Back to the study' : 'Back to Studies';
    const go = failed ? retryStudies : partGone ? () => setScreen('bible-study-index') : goStudiesHome;
    return _fallbackView({ say, label, onGo: go, role: failed ? 'alert' : undefined, nav: _navTo(goStudiesHome, 'Studies') });
  };

  const _deadLetter = (volKey) => {
    const col = COL_BY_KEY.get(volKey);
    const idxScreen = (col && col.indexScreen) || 'volumes-home';
    return _fallbackView({ say: 'This letter is no longer available.', label: 'Back to the list', onGo: () => setScreen(idxScreen), nav: _idxNav });
  };

  /**
   * The same for a chapter the book doesn't have ("John 30:1"): what the book holds, and a way into it.
   * @param {any} bk the resolved book
   * @param {number} num the chapter asked for
   * @param {() => void} [openBook] the way into the book (default: its chapter list)
   * @returns {any} never null
   */
  const _missingChapter = (bk, num, openBook) => {
    const count = (bk && bk.chapters && bk.chapters.length) || 0;
    const one = count === 1;
    // Matthew passes its own way in.
    const onGo = openBook || (() => (one ? selectBibleCh(1) : goBibleIdx()));
    return _fallbackView({
      say: bk.title + (one ? ' has one chapter' : ' has ' + count + ' chapters') + (num ? ', so there is no chapter ' + num + '.' : '.'),
      label: 'Open ' + bk.title, onGo, nav: _idxNav,
    });
  };

  /**
   * The same for a book that is no longer there.
   * @returns {any} never null
   */
  const _missingBook = () => _fallbackView({
    say: 'This book is no longer available.', label: 'Back to the Bible', onGo: goScripturesHome,
    nav: _navTo(goScripturesHome, 'The Bible'),
  });

  /** A row of History or any Continue: its page, with the way back to this one. */
  const _openHistoryEntry = (/** @type {any} */ entry) => openHistoryEntry({
    screen, bookId, letterId, studyId, navigateToLink, setSurpriseAnchor, setGenreId, setActiveReadKey, setLastReadForVol, setLastReadChapters, getStudyById, studyReadKey,
  }, entry);

  /**
   * @param {any} jsx     the route's element, or falsy when the letter did not resolve
   * @param {string} [volKey] the collection, for the dead-letter fallback. Pass it
   *   on every letter/entry route; index routes have no letter to lose.
   */
  const _wrapVot = (jsx, volKey) => {
    // A contents page (no volKey) loads under its own utility bar; a letter under the reading bar it opens with.
    if (!_votReady) return _corpusView(window.__votCorpus, window.__loadVotCorpus, 'Loading…', _idxNav, volKey ? null : _idxBar);
    if (!jsx && volKey) return _deadLetter(volKey);
    return jsx;
  };
  // Lists of his own (notes, bookmarks, journal…) show letters' titles, which need the letters' file: it is loaded in
  // the background, and the titles come when it lands. The loader's rule at _corpusView holds here too.
  const _kickVot = (jsx) => { window.__loadVotCorpus?.(); return jsx; };

  // Answers has a file of its own, and its links open letters: the letters' file is loaded along with it.
  const _answersCorpus = window.__answersCorpus;
  const _answersReady = !!(_answersCorpus && _answersCorpus.loaded) && typeof ANSWERS !== 'undefined';
  // The whole list, the Main Page included: these screens list it first, as the site does.
  const _wrapAnswers = (render) => {
    if (!_answersReady) return _corpusView(_answersCorpus, window.__loadAnswersCorpus, 'Loading…');
    return _kickVot(render(ANSWERS));
  };
  const _answersSite = () => (typeof ANSWERS_SITE_META !== 'undefined' ? ANSWERS_SITE_META : null);
  const _answersPathOn = settings.answersReadingPath !== false;
  const _answersBrowseProps = () => ({
    isRead: (id) => isRead('answers', id), pathOn: _answersPathOn, fontScale: settings.fontScale,
  });
  // A shelf: '1'..'12' or 'other', carried in letterId.
  const _openAnswersGroup = (key) => { setLetterId(key); setScreen('answers-group'); };
  const _answersShelf = (entries, key) => (isAnswersGroupKey(key)
    ? <AnswersShelf {..._answersNavProps} {..._answersBrowseProps()} entries={entries} groupKey={String(key)} onBack={() => setScreen('answers-home')} />
    : _answersLanding(entries));
  // The head and the search box paint at once; the lists come with the file.
  const _answersLanding = (entries) => (
    <AnswersHome
      {..._answersNavProps}
      {..._answersBrowseProps()}
      entries={entries}
      site={entries ? _answersSite() : null}
      pathLast={_answersPathOn ? readAnswersPath() : null}
      onBack={() => { if (answersFromSearch() !== null) setScreen('search'); else if (backHint) tapThroughBack(); else goHome(); }}
      backTo={backHint ? backHint.title : undefined}
      onOpenMedia={() => setScreen('answers-media')}
      onOpenSaved={() => setScreen('answers-saved')}
      /* With Search off, the "Search everything for" rows go too; Answers' own finder stays. */
      onSearchLibrary={settings.searchEnabled !== false ? (q) => { setSearchQuery(q); goSearch(); } : undefined}
      onGoToRef={(ref) => {
        const m = /^Exodus 20:(\d+)$/.exec(ref);
        if (m) navigateToLink({ type: 'bible', bookId: 'exodus', chapter: 20, verse: Number(m[1]) }, { sourceLetterTitle: 'Answers' });
      }}
    />
  );
  // Opens a topic by the tap-through stack, so Back returns to the exact list. section: a part of it; find: the query a
  // search hit brings; para: the paragraph itself, for words a topic repeats; mark: the saved mark, as its words can
  // stand twice in one.
  const _openAnswersTopic = (id, anchorText, fromTitle, section, find, para, mark) => {
    pushFromLetter({
      sourceScreen: screen, sourceLetterId: letterId,
      sourceBookId: null, sourceChapterNum: null, sourceStudyId: null, sourceStudyChapterId: null,
      sourceLetterTitle: fromTitle || 'Answers', sourceVolumeLabel: null,
      destSnapshot: { screen: 'answers-entry', bookId: null, chapterNum: null, letterId: id, studyId: null, studyChapterId: null },
    });
    window.navHandoff.clear('pendingHighlight');
    setSurpriseAnchor(section ? answersSectionAnchor(id, section)
      : anchorText ? { type: 'excerpt', text: anchorText, letterId: id, ...(find ? { find } : {}), ...(Number.isInteger(para) ? { para } : {}), ...(mark ? { mark } : {}) } : null);
    setLetterId(id);
    setActiveReadKey('vol:answers', () => setLastReadForVol('answers', id));
    setScreen('answers-entry');
  };
  const _answersNavProps = {
    onSearch: searchDoor, onOpenTopic: _openAnswersTopic,
  };
  // From a topic of a plan this is a side trip: Back is the plan's page.
  const _toAnswersLanding = (/** @type {string} */ fromTitle) => {
    if (inListNow()) navigateToLink({ screen: 'answers-home' }, { sourceLetterTitle: fromTitle || 'Answers' });
    else setScreen('answers-home');
  };
  // What a topic page can open. Another topic goes by the tap-through stack; a group and the landing have the
  // collection's own Back (use-android-back.js); a search goes back where it was opened.
  const _answersTopicNav = (entries, fromTitle, go) => ({
    entries, isRead: (id) => isRead('answers', id), pathOn: _answersPathOn,
    openTopic: (id, anchor) => _openAnswersTopic(id, null, fromTitle, anchor || null),
    // Next and Previous read on: no step back
    go: (id) => { setSurpriseAnchor(null); go(id); },
    openGroup: _openAnswersGroup,
    openLanding: () => { resetAnswersLanding(); _toAnswersLanding(fromTitle); },
    // A study link leaves a way back to this topic. It lands where selectStudy lands: the one page of a short study,
    // else its index; or on the part the link names, for which the studies' file is waited for.
    openStudy: (slug, url, anchor) => whenStudies(() => {
      const study = getStudyById?.(slug);
      if (study && !study.locked && study.chapters && study.chapters.length) {
        const part = anchor ? studyPlace(study, anchor.replace(/_/g, ' ')) : null;
        const only = part ? part.ch : (study.chapters.length === 1 || study.singlePage) ? study.chapters[0] : null;
        pushFromLetter({
          sourceScreen: screen, sourceLetterId: letterId,
          sourceBookId: null, sourceChapterNum: null, sourceStudyId: null, sourceStudyChapterId: null,
          sourceLetterTitle: fromTitle || 'Answers', sourceVolumeLabel: null,
          destSnapshot: only
            ? { screen: 'bible-study-chapter', bookId: null, chapterNum: null, letterId: null, studyId: slug, studyChapterId: only.id }
            : { screen: 'bible-study-index', bookId: null, chapterNum: null, letterId: null, studyId: slug, studyChapterId: null },
        });
        _startNewTrail();
        if (part) { setSurpriseAnchor(part.landing); selectStudyChapter(slug, part.ch.id); } else selectStudy(slug);
      } else if (!study && url) window.open(url, '_blank', 'noopener');
      // A study that can't be opened (locked, no chapters): nothing happens, and the trail is kept.
    }),
    // With Search off, the link opens Answers' own finder on the same words.
    searchLibrary: (q) => { if (searchDoor) { setSearchQuery(q); searchDoor(); } else { openAnswersLandingWith(q); _toAnswersLanding(fromTitle); } },
    goToRef: (ref) => {
      const m = /^Exodus 20:(\d+)$/.exec(ref);
      if (m) navigateToLink({ type: 'bible', bookId: 'exodus', chapter: 20, verse: Number(m[1]) }, { sourceLetterTitle: fromTitle || 'Answers' });
    },
  });

  return {
    ...Object.fromEntries(INDEX_ROUTES.map(([route, k, title, eyebrow, noun]) => [route, () => {
      const col = COL_BY_KEY.get(k), letters = colLetterArr(col);
      return _wrapVot(
        <ScreenLayout utility={_idxBar()}>
          <VolumeLetterIndex volumeTitle={title || col.label} eyebrow={eyebrow} sub={yearsOf(k, letters)} noun={noun} preface={noun ? null : colPreface(col)}
            letters={k === 'blessed' ? letters.map((/** @type {any} */ e) => ({ ...e, date: e.sourceLabel || '' })) : letters} {...colIdxProps(k)} />
        </ScreenLayout>
      );
    }])),

    ...Object.fromEntries(LETTER_VIEW_ROUTES.map(([route, k]) => [route,
      () => _wrapVot(actL(k) && <LetterView {...sharedViewProps} {...colReadNavProps(k, true)} letter={actL(k)} volumeLabel={COL_BY_KEY.get(k).label} />, k)])),
    ...Object.fromEntries(ENTRY_VIEW_ROUTES.map(([route, k]) => [route,
      () => _wrapVot(actL(k) && <WtlbEntryView {...sharedViewProps} {...colReadNavProps(k)} entry={actL(k)} partLabel={COL_BY_KEY.get(k).label} onNavToChapter={_navToChapter} />, k)])),

    'settings': () => (
      <SettingsScreen
        settings={settings}
        onToggle={toggleSetting}
        onSetting={updateSetting}
        onBack={goNavOrigin}
        backLabel={navOriginLabel(navOrigin)}
        onHistory={goHistory}
        readItems={readItems}
        onClearBook={clearReadForBook}
        onClearAll={clearAllProgress}
        onClearHistory={clearHistory}
        historyCount={visitRows(readHistory)}
        theme={theme} onThemeChange={setTheme}
        onAbout={() => { window.navHandoff.set('openAtTop', 'about'); goAbout(); }}
        onTasks={() => { keepView('about', { page: 'features', straight: true }); window.navHandoff.set('openAtTop', 'about'); goAbout(); }}
        onSearchLibrary={settings.searchEnabled !== false ? (q) => { setSearchQuery(q); goSearch(); } : null}
        onOpenPlans={goReadingPlans}
        onOpenGarden={() => _toGarden({ screen: 'settings' })}
        onOpenYours={() => _goFrom({ screen: 'settings' }, 'library')}
        onOpenPlayer={_openPlayer} onHome={goHome}
        onOpenProgress={navOrigin && navOrigin.screen === 'my-progress' ? null : () => { _goFrom({ screen: 'settings' }, 'my-progress'); }}
        history={readHistory}
        onOpenItem={(bid, cid) => { const row = visitOf(placeOfKey(bid + ':' + cid)); if (row) _openHistoryEntry({ ...row, next: true }); }}
        onMarkItem={(bid, cid) => markRead(bid, cid)}
        onUnmarkItem={(bid, cid) => unmarkRead(bid, cid)}
      />
    ),
    'search': () => (
      <SearchScreen
        query={searchQuery}
        onQueryChange={setSearchQuery}
        settings={settings}
        onSettingsChange={updateSetting}
        onSelect={handleSearchSelect}
        onCommand={handleSearchCommand}
        onBack={goSearchOrigin}
        backLabel={navOriginLabel(searchOrigin)}
        searchScope={searchScope}
        searchContext={searchContext}
        onToggleScope={() => setSearchScope((prev) => prev ? null : searchContext)}
        onOpenPlace={_openFromSearch}
        onOpenSongs={(q) => _openSongs([{ k: 'hub', q }], { screen: 'search' })}
        onOpenPlans={goReadingPlans}
        onOpenAnswers={(/** @type {string} */ q) => { openAnswersLandingFromSearch(q); setScreen('answers-home'); }}
        onOpenCite={(/** @type {any} */ endpoint) => _listOpen(endpoint, { sourceLetterTitle: 'Search' })}
        onOpenJournal={(/** @type {any} */ eid) => {
          pushFromLetter({ sourceScreen: 'search', sourceLetterTitle: 'Search', destSnapshot: { screen: 'journal-viewer', journalEntryId: eid } });
          goJournalViewer(eid);
        }}
        listenRef={{
          // A passage card's Listen plays its chapter in the reader's edition; no recording, no button.
          can: (/** @type {any} */ r) => planPortion([r]).length > 0,
          play: (/** @type {any} */ r, /** @type {string} */ label) => {
            const items = planPortion([r]);
            if (items.length) AudioPlayer.playPortion({ items, label });
          },
        }}
      />
    ),
    'home': () => (
      <HomeScreen
        onSelect={handleSelect}
        onSurprise={handleSurprise}
        showSurprise={settings.showSurpriseButton}
        onSettings={goSettings}
        onSearch={searchDoor}
        onContinue={_openHistoryEntry}
        // A plan's chapters are not in the History: who has read one is no beginner.
        onStartHere={Object.keys(readItems || {}).length ? undefined : () => _openFirstLetter('Read')}
        onScriptureWeb={() => {
          // The Scripture Web's one way in.
          _goFrom({ screen: 'home' }, 'scripture-web');
        }}
        onGarden={openGardenFromHome}
        historyEnabled={settings.historyEnabled !== false}
        searchEnabled={settings.searchEnabled !== false}
        history={readHistory}
        translation={settings.translation}
      />
    ),
    'about': () => (
      <AboutScreen
        onContinue={() => {
          /* The first run's Begin Reading opens the Volumes where they begin. About opened later still goes back. */
          const firstRun = !navOrigin && !AboutSeenFlagStore.is();
          AboutSeenFlagStore.set();
          if (!firstRun) { goNavOrigin(); return; }
          _startNewTrail();
          // A friend's link brought him: he goes on with that, not with Volume One.
          if (readHistory?.[0]) {
            openHistoryEntry({ screen, bookId, letterId, studyId, setSurpriseAnchor, setGenreId, setActiveReadKey, setLastReadForVol, setLastReadChapters, getStudyById, studyReadKey,
              navigateToLink: (/** @type {any} */ to) => {
                if (to.studyId) { selectStudyChapter(to.studyId, to.studyChapterId); return; }
                if (to.bookId) { setBookId(to.bookId); setChapterNum(to.chapter); setScreen(to.bookId === 'matthew' ? 'matthew-ch' : 'bible-ch'); return; }
                setLetterId(to.letterId); setScreen(to.screen);
              } }, readHistory[0]);
            return;
          }
          setLetterId(FIRST_LETTER.id);
          setActiveReadKey('vol:' + FIRST_LETTER.volKey, () => setLastReadForVol(FIRST_LETTER.volKey, FIRST_LETTER.id));
          setScreen(FIRST_LETTER.screen);
        }}
        onBack={() => { AboutSeenFlagStore.set(); goNavOrigin(); }}
        firstRun={!navOrigin && !AboutSeenFlagStore.is()}
        /* The tour begins and ends on Home. */
        onTour={() => { AboutSeenFlagStore.set(); goHome(); setTimeout(TourController.start, 0); }}
        onYourData={() => openYourData()}
        able={{ search: settings.searchEnabled !== false, bookmark: settings.showBookmarkNav !== false, continue: settings.historyEnabled !== false && !!continueLabel(continueEntry(readHistory || [])) }}
        /* "I have used VOTReader before": Your data, with the steps of moving open. */
        onMove={() => { AboutSeenFlagStore.set(); goHome(); openYourData('move'); setNavOrigin({ screen: 'home', returnOrigin: null }); setScreen('settings'); }}
      />
    ),
    'write': () => (
      <WriteScreen onBack={goNavOrigin} backLabel={navOriginLabel(navOrigin)} origin={navOrigin} settings={settings} />
    ),
    'history': () => (
      <HistoryScreen
        history={readHistory}
        onBack={goNavOrigin}
        backLabel={navOriginLabel(navOrigin)}
        onHome={goHome}
        onSelect={_openHistoryEntry}
        onStartReading={() => _openFirstLetter('History')}
        onClearHistory={clearHistory}
        onRemoveVisit={removeHistoryRow}
      />
    ),
    'library': () => _kickVot(
        <LibraryScreen
          onOpenNotes={goNotesIndex}
          onOpenLinks={goLinksIndex}
          onOpenBookmarks={goBookmarksIndex}
          onOpenJournal={goJournalHub}
          onOpenHighlights={goHighlightsIndex}
          onOpenProgress={goProgress}
          onOpenPlans={goReadingPlans}
          totalReadCount={Object.keys(countedReads(readItems)).length} readKind={readKind(countedReads(readItems))}
          onSearch={searchDoor}
          onSettings={goSettings}
          historyEnabled={settings.historyEnabled !== false}
          history={readHistory}
          onOpenHistory={goHistory}
          onOpenHistoryEntry={_openHistoryEntry}
        />
    ),
    // One screen, a stack of pages (utils/plan-nav.js).
    'reading-plans': () => (
      <PlansScreen key={tabOnScreen() + '-plans' + planNavOpens()} onBack={goNavOrigin} backLabel={navOriginLabel(navOrigin)} isRead={isRead} over={!!navOrigin && navOrigin.screen === 'reading-plans'} />
    ),
    // The Personal Study screens.
    'my-progress': () => _kickVot(
      <MyProgressScreen
        onBack={goNavOrigin} backLabel={navOriginLabel(navOrigin)}
        onSearch={searchDoor}
        onHistory={goHistory}
        settings={settings}
        readItems={readItems}
        historyCount={visitRows(readHistory)}
        historyEnabled={settings.historyEnabled !== false}
        onStartReading={() => _openFirstLetter('Progress')}
        onEnableMarkAsRead={() => updateSetting('markAsRead', true)}
        onOpenRead={(id) => {
          keepView('settings', { open: ['progress'], straight: 'read', sections: [id] });
          _goFrom({ screen: 'my-progress' }, 'settings');
        }}
        onOpenNotes={goNotesIndex}
        onOpenHighlights={goHighlightsIndex}
        onOpenBookmarks={goBookmarksIndex}
        onOpenLinks={goLinksIndex}
        onOpenJournal={goJournalHub}
        onOpenSaved={() => _goFrom({ screen: 'my-progress' }, 'audio-library-saved')}
        onOpenPlan={(id) => { openPlanNav([{ v: 'plan', id }]); _goFrom({ screen: 'my-progress' }, 'reading-plans'); }}
        onOpenSource={(endpoint) => _listOpen(endpoint, { sourceLetterTitle: 'Progress' })}
      />
    ),
    // Links out of these lists must not write navOrigin: it holds where the list itself was opened from, and their Back
    // would lead to themselves. navigateToLink keeps the way back.
    'highlights-index': () => _kickVot(
      <HighlightsScreen
        onBack={goNavOrigin}
        backLabel={navOriginLabel(navOrigin)}
        onNavigateToSource={_openFor('Highlights')}
        onStartReading={() => _openFirstLetter('Highlights')}
      />
    ),
    'journal-home': () => _kickVot(
      <JournalHubScreen
        onBack={goNavOrigin} backLabel={navOriginLabel(navOrigin)}
        onOpenEntry={(eid) => goJournalViewer(eid)}
        onEditEntry={(eid) => goJournalEditor(eid)}
        onCreateEntry={createAndEditJournal}
      />
    ),
    // A note, a link or another entry can lead here: the pill.
    'journal-viewer': () => _kickVot(
      <JournalViewerScreen
        entryId={journalEntryId}
        onBack={() => setScreen('journal-home')}
        onEdit={() => setScreen('journal-editor')}
        onTurnTo={(eid) => {
          // In place, as a page turns: no step for the browser's Back, no new focus.
          if (typeof suppressNextHistoryPush === 'function') suppressNextHistoryPush();
          movedInPlace();
          goJournalViewer(eid);
        }}
        backHint={backHint}
        tapThroughBack={tapThroughBack}
        onNavigateToLink={_openFor('Journal')}
        onOpenNotebook={(nbId, sourceTitle) => {
          // Straight into that notebook: NotesIndexScreen reads 'notesReturnCtx' as it opens.
          window.navHandoff.set('notesReturnCtx', { tab: 'notebooks', drilledNbId: nbId, anew: true, backPill: sourceTitle ? { title: sourceTitle } : null });
          // With the Journal's own way back along, as every hop here.
          _goFrom({ screen: 'journal-viewer', journalEntryId }, 'notes-index');
        }}
      />
    ),
    'journal-editor': () => _kickVot(
      <JournalEditorScreen
        entryId={journalEntryId}
        // A new entry goes straight Back to the list.
        onBack={_journalEditorBack}
      />
    ),
    'notes-index': () => _kickVot(
      <NotesIndexScreen
        onBack={goNavOrigin}
        backLabel={navOriginLabel(navOrigin)}
        navOrigin={navOrigin}
        onOpenNote={(gid) => setNoteSheetTarget({ groupId: gid, startInEditMode: false })}
        onEditNote={(gid) => setNoteSheetTarget({ groupId: gid, startInEditMode: true })}
        onMoveNote={setNotebookPickerTarget}
        onStartReading={() => _openFirstLetter('Notes')}
        onNavigateToSource={_openFor('Notes')}
      />
    ),
    'links-index': () => _kickVot(
      <LinksScreen
        onBack={goNavOrigin}
        backLabel={navOriginLabel(navOrigin)}
        onHome={goHome}
        onNavigateToSource={_openFor('Links')}
        onNavigateToTarget={_openFor('Links')}
        onStartReading={() => _openFirstLetter('Links')}
        onOpenMyWeb={(/** @type {string | undefined} */ id) => {
          window.navHandoff.set('webMine', id || true);
          _goFrom({ screen: 'links-index' }, 'scripture-web');
        }}
      />
    ),
    'bookmarks-index': () => _kickVot(
      <BookmarksScreen
        onBack={goNavOrigin}
        backLabel={navOriginLabel(navOrigin)}
        onHome={goHome}
        onStartReading={() => _openFirstLetter('Bookmarks')}
        onNavigateToSource={_openFor('Bookmarks')}
      />
    ),
    'scriptures-home': _bibleHome,
    'scripture-genre': _bibleHome,
    'volumes-home': () => (
      <VolumesHome
        onSelect={(id) => {
          _startNewTrail();
          handleVolumeSelect(id);
        }}
        onBack={goHome}
        onSearch={searchDoor}
        history={_placeHistory} onContinue={_openHistoryEntry}
      />
    ),
    'audio-library': () => (
      <AudioLibraryScreen
        onOpenVolumes={() => _enterAudioSub('audio-library-volumes')}
        onOpenSaved={() => _enterAudioSub('audio-library-saved')}
        onOpenStudies={() => _enterAudioSub('audio-library-studies')}
        onOpenBible={() => _enterAudioSub('audio-library-bible')}
        onOpenOffline={() => _enterAudioSub('audio-library-offline')}
        onOpenSongs={() => { setAudioColKey(encodeSongsRoute([{ k: 'hub' }])); _enterAudioSub(SONGS_SCREEN); }}
        onStartHere={_playFirstLetter}
        inPlan={(/** @type {any} */ track) => planGoesOnWith((ref) => planTracks([ref]).some((t) => t.url === track.url))}
        onSearch={searchDoor}
        onSettings={goSettings}
      />
    ),
    'audio-library-volumes': () => (
      <AudioVolumesScreen
        onBack={goNavOrigin}
        backLabel="Back to Listen"
        onSearch={searchDoor}
        letterReader={settings.letterReader}
        onSetLetterReader={(/** @type {string} */ v) => updateSetting('letterReader', v)}
        onOpenCollection={_openRecordings('audio-library-volumes')}
      />
    ),
    'audio-library-offline': () => (
      <AudioOfflineScreen
        onBack={goNavOrigin}
        backLabel={'Back to ' + ((navOrigin && navOrigin.label) || 'Listen')}
        bibleAudio={settings.bibleAudio}
        keepStarred={settings.keepStarred === true}
        keepNextReady={settings.keepNextReady === true}
        wifiOnly={settings.downloadWifiOnly === true}
        onToggleSetting={toggleSetting}
        letterReader={settings.letterReader}
      />
    ),
    'audio-library-bible': () => (
      <AudioBibleScreen
        onBack={goNavOrigin}
        backLabel="Back to Listen"
        onSearch={searchDoor}
        onOpenEdition={_openRecordings('audio-library-bible')}
      />
    ),
    'audio-library-studies': () => (
      <AudioStudiesScreen
        onBack={goNavOrigin}
        backLabel="Back to Listen"
        onSearch={searchDoor}
        onOpenStudy={(studyId) => {
          // A study opens the same recordings screen, as 'study:<id>'; Matthew's is a Bible edition's.
          _openRecordings('audio-library-studies')(studyId === MATTHEW_STUDY ? STUDY_BIBLE_VOL : 'study:' + studyId);
        }}
        onReadStudy={(studyId) => {
          // No recording yet: it opens to be read, and Back returns here without a pill.
          const s = getStudyById(studyId);
          // A locked study doesn't open: no silent step back for it.
          if (!s || s.locked || !Array.isArray(s.chapters) || !s.chapters.length) return;
          const single = s.chapters.length === 1 || s.singlePage;
          pushFromLetter({
            sourceScreen: 'audio-library-studies',
            sourceLetterTitle: 'Studies',
            destSnapshot: single
              ? { screen: 'bible-study-chapter', studyId, studyChapterId: s.chapters[0].id }
              : { screen: 'bible-study-index', studyId },
            silent: true,
          });
          selectStudy(studyId);
        }}
      />
    ),
    'audio-library-collection': () => {
      const from = navOrigin ? navOrigin.screen : '', col = COL_BY_KEY.get(audioColKey);
      const way = { onBack: goNavOrigin, backLabel: from === 'bible-study-index' && navOrigin.label ? navOrigin.label
        : 'Back to ' + ({ 'audio-library-volumes': 'The Volumes of Truth', 'audio-library-studies': 'Studies', 'audio-library-bible': 'The Bible' }[from] || 'Listen') };
      // Which letters are recorded is known with the letters' file: until then this would say "0 recordings".
      if (col && !_votReady) return _corpusView(window.__votCorpus, window.__loadVotCorpus, 'Loading the recordings…', undefined, () => ({ ..._barTo(goNavOrigin, '')(), title: col.label, ...way }));
      return (
        <AudioCollectionScreen
          volKey={audioColKey}
          {...way}
          onSearch={searchDoor}
          onOpenText={(track) => _openAudioText(track, 'audio-library-collection')}
          isItemRead={settings.markAsRead ? (id, chapterNum) => _audioItemRead(audioColKey, id, chapterNum) : null}
        />
      );
    },
    [SONGS_SCREEN]: () => (
      <AudioSongsScreen
        route={decodeSongsRoute(audioColKey)}
        // As functions: the hub's `open` replaces its frame and pushes the list in one go.
        onPush={(frame) => setAudioColKey((key) => pushSongsFrame(key, frame))}
        onReplaceTop={(frame) => setAudioColKey((key) => replaceSongsTop(key, frame))}
        onBack={_songsBack}
        rootBackLabel={(navOrigin && navOrigin.label) || navOriginLabel(navOrigin)}
      />
    ),
    'audio-library-saved': () => (
      <AudioSavedScreen
        onBack={goNavOrigin}
        backLabel={navOrigin && navOrigin.screen === 'my-progress' ? 'Back to Progress' : 'Back to Listen'}
        onOpenTrack={(track) => _openAudioText(track, 'audio-library-saved')}
        onOpenVolumes={() => _enterAudioSub('audio-library-volumes')}
      />
    ),
    'matthew-idx': () => {
      // Q8.2: MATTHEW lazy-loaded — show loading (or a retry on failure, E1).
      if (typeof MATTHEW === 'undefined') return _matthewView(_barTo(goStudiesHome, 'Studies'));
      // The phone's Back's order (use-android-back.js): the results first, then Studies.
      return (
        <ChapterIndex
          book={MATTHEW}
          eyebrow="Study Bible"
          bibleAudio={bibleAudioFor(MATTHEW.id)}
          onSelect={(num) => { _pickFromIndex(); selectMatthewCh(num); }}
          onBack={() => { if (fromSearch) { _backToResults(); } else { setFromStudies(false); goStudiesHome(); } }}
          // Wave 0: label names the real destination (Search / Studies).
          backLabel={fromSearch ? RESULTS_LABEL : 'Studies'}
          onSearch={searchDoor}
          currentChapter={chapterIndexCurrentChapter('matthew', lastReadChapters)}
          isRead={(num) => isRead('matthew', num)}
          progressKeyFor={(num) => getReadKey('matthew', num)}
          study
          onInAppLink={sharedViewProps.onInAppLink}
          markAsReadEnabled={settings.markAsRead}
          // Chapter Titles and Restored Names reach this index too.
          restoredNames={settings.restoredNames}
          showChapterTitle={settings.showChapterTitle !== false}
          bookmarkKeyFor={(num) => 'study:matthew-' + num}
        />
      );
    },
    'studies-home': () => (
      <StudiesHome
        studies={studiesInOrder(getStudyById)}
        studiesLoading={studiesLoading}
        studiesError={studiesError}
        onRetry={retryStudies}
        onSelectStudy={(slug) => {
          _startNewTrail();
          if (slug === 'matthew-study') {
            setFromStudies(true);
            setBookId('matthew'); setChapterNum(null); setScreen('matthew-idx');
          } else {
            selectStudy(slug);
          }
        }}
        onBack={backHint ? tapThroughBack : goHome} backLabel={backHint ? 'Back to ' + backHint.title : undefined}
        onSearch={searchDoor}
        history={_placeHistory} onContinue={_openHistoryEntry}
      />
    ),
    'bible-idx': () => {
      // The phone's Back's order (use-android-back.js): the results first, then the Bible's page.
      if (book) return (
        <ChapterIndex
          book={book}
          eyebrow={_groupOf(bookId) || 'The Holy Bible'}
          bibleAudio={bibleAudioFor(book.id)}
          onSelect={(num) => { _pickFromIndex(); selectBibleCh(num); }}
          onBack={fromSearch ? _backToResults : genreId ? () => setScreen('scripture-genre') : goScripturesHome}
          backLabel={fromSearch ? RESULTS_LABEL : 'The Bible'}
          onSearch={searchDoor}
          currentChapter={chapterIndexCurrentChapter(bookId, lastReadChapters)}
          isRead={(num) => isRead(bookId, num)}
          progressKeyFor={(num) => getReadKey(bookId, num)}
          markAsReadEnabled={settings.markAsRead}
          restoredNames={settings.restoredNames}
          showChapterTitle={settings.showChapterTitle !== false}
          bookmarkKeyFor={(num) => 'bible:' + bookId + ':' + num}
        />
      );
      // Q8: BOOKS not loaded yet — show loading (or a retry on failure, E1).
      if (bookId && window.__bibleCorpus && !window.__bibleCorpus.loaded) {
        return _corpusView(window.__bibleCorpus, window.__loadBibleCorpus, 'Loading the Bible…', _navTo(goScripturesHome, 'The Bible'), _barTo(goScripturesHome, 'The Bible'));
      }
      return _missingBook();
    },
    'bible-ch': () => {
      if (book && chapter) return (
      <BibleChapterView
        book={book} chapter={chapter}
        bibleAudio={bibleAudioFor(book.id)}
        onIndex={_fromSearchIndex ? _backToIndex(goBibleIdx) : book?.chapters.length === 1 ? genreId ? () => setScreen('scripture-genre') : goScripturesHome : goBibleIdx}
        // A one-chapter book has no contents to go up to: the ‹ leads to the Bible's page and says so.
        indexLabel={!_fromSearchIndex && book.chapters.length === 1 ? 'The Bible' : ''}
        onPickChapter={(id, n) => _pickChapter(id, n, chapterName(book.title, chapter.num))}
        onMarkRead={(payload) => markRead(bookId, chapterNum, payload)}
        readTrackKey={getReadKey(bookId, chapterNum)}
        markAsReadEnabled={_readerMarkAsRead}
        translation={settings.translation}
        restoredNames={settings.restoredNames}
        showChapterTitle={settings.showChapterTitle !== false}
        showSectionHeadings={settings.showSectionHeadings !== false}
        poemLines={settings.poemLines}
        paragraphs={settings.bibleParagraphs}
        verseNumbers={settings.verseNumbers}
        redLetters={settings.redLetters}
        addedItalics={settings.addedItalics}
        bibleNotes={settings.bibleNotes}
        twoBibles={settings.twoBibles}
        secondBible={settings.secondBible}
        titleFocusHidden={titleFocusHidden}
        setTitleFocusHidden={setTitleFocusHidden}
        headingsFocusHidden={headingsFocusHidden}
        setHeadingsFocusHidden={setHeadingsFocusHidden}
        onSearch={searchDoor}
        onSettings={goSettings}
        onHistory={goHistory}
        theme={theme} onThemeChange={setTheme}
        surpriseAnchor={surpriseAnchor}
        backHint={_readerBackHint} onTapThroughBack={_resultsBack ? _resultsBack.onBack : tapThroughBack} navBack={_navBack}
        onLinkOpen={openLinkSidebar} onNavigateToLink={navigateToLink} onWriteInJournal={_writeInJournal}
        readAlongOn={sharedViewProps.readAlongOn}
        readAlongFollow={sharedViewProps.readAlongFollow}
        onStudyNotes={book.id === 'matthew-plain' ? () => navigateToLink({ type: 'bible', bookId: 'matthew', chapter: chapter.num }, { sourceLetterTitle: chapterName(book.title, chapter.num), sourceVolumeLabel: 'The Bible' }) : null}
      />
      );
      // Q8: BOOKS not loaded yet — show loading (or a retry on failure, E1).
      if (bookId && window.__bibleCorpus && !window.__bibleCorpus.loaded) {
        return _corpusView(window.__bibleCorpus, window.__loadBibleCorpus, 'Loading the Bible…', _navTo(goScripturesHome, 'The Bible'));
      }
      if (book && !chapter) return _missingChapter(book, chapterNum);
      // The corpus is in and the book itself did not resolve (v109).
      return _missingBook();
    },

    'matthew-ch': () => {
      // Q8.2: MATTHEW lazy-loaded — show loading (or a retry on failure, E1).
      if (typeof MATTHEW === 'undefined') return _matthewView();
      // The study's cards open letters: their file is loaded in the background, and the cards can be tapped once it
      // lands.
      window.__loadVotCorpus?.();
      // A saved tab past the last chapter.
      if (!chapter) return _missingChapter(MATTHEW, chapterNum, goMatthewIdx);
      return (
        <MatthewChapterView
          chapter={chapter} chapterNum={chapterNum} mode={mode} showStudy={showStudy}
          settings={settings}
          bibleAudio={bibleAudioFor(MATTHEW.id)}
          readAlongOn={sharedViewProps.readAlongOn}
          readAlongFollow={sharedViewProps.readAlongFollow}
          titleFocusHidden={titleFocusHidden} setTitleFocusHidden={setTitleFocusHidden}
          setMode={setMode} setShowStudy={setShowStudy}
          markRead={markRead}
          getReadKey={getReadKey}
          onPickChapter={(id, n) => _pickChapter(id, n, chapterName(MATTHEW.title, chapterNum))}
          goMatthewIdx={_fromSearchIndex ? _backToIndex(goMatthewIdx) : goMatthewIdx} goSearch={searchDoor} goSettings={goSettings} goHistory={goHistory}
          goToLetterFromMatthew={goToLetterFromMatthew}
          theme={theme} setTheme={setTheme} surpriseAnchor={surpriseAnchor}
          backHint={_readerBackHint} tapThroughBack={_resultsBack ? _resultsBack.onBack : tapThroughBack} navBack={_navBack}
          markAsReadEnabled={_readerMarkAsRead}
          openLinkSidebar={openLinkSidebar}
          onNavigateToLink={navigateToLink} onWriteInJournal={_writeInJournal}
        />
      );
    },

    'bible-study-index': () => {
      const study = studyId ? getStudyById(studyId) : null;
      if (!study) return _deadStudy();   // W28
      // A study with a recording gets a volume's Listen.
      const _manifest = typeof AUDIO_MANIFEST !== 'undefined' && AUDIO_MANIFEST ? AUDIO_MANIFEST : null;
      const _recorded = !!_manifest && (study.chapters || []).some((c) => c && _manifest['study:' + c.id]);
      return (
        <BibleStudyIndex
          listen={_recorded ? { volKey: 'study', items: study.chapters, label: study.title } : null}
          study={study}
          onSelect={(chId) => { _startNewTrail(); selectStudyChapter(studyId, chId); }}
          onBack={goStudiesHome}
          onSearch={searchDoor}
          currentChapter={chapterIndexCurrentChapter(studyReadKey(study.slug), lastReadChapters)}
          isRead={(chId) => isRead(studyReadKey(study.slug), chId)}
          progressKeyFor={(chId) => getReadKey(studyReadKey(study.slug), chId)}
          markAsReadEnabled={settings.markAsRead}
          backHint={backHint} onTapThroughBack={tapThroughBack}
        />
      );
    },

    'bible-study-chapter': () => {
      // W28: the view returned null for a study or part that does not resolve.
      const study = studyId ? getStudyById(studyId) : null;
      if (!study) return _deadStudy();
      if (!studyChapterId || !getStudyChapter(study, studyChapterId)) return _deadStudy(true);
      return (
        <BibleStudyChapterView
          studyId={studyId}
          studyChapterId={studyChapterId}
          getStudyById={getStudyById}
          getStudyChapter={getStudyChapter}
          studiesLoading={studiesLoading}
          setStudyChapterId={setStudyChapterId}
          setScreen={setScreen}
          setFromStudies={setFromStudies}
          setLetterId={setLetterId}
          setSurpriseAnchor={setSurpriseAnchor}
          markRead={markRead}
          getReadKey={getReadKey}
          unmarkRead={unmarkRead}
          isRead={isRead}
          studyReadKey={studyReadKey}
          prophecyCardStatesRef={prophecyCardStatesRef}
          saveProphecyCardStates={saveProphecyCardStates}
          selectStudyChapter={selectStudyChapter}
          goStudiesHome={goStudiesHome}
          pushFromLetter={pushFromLetter}
          sharedViewProps={sharedViewProps}
        />
      );
    },

    'holy-days-entry': () => {
      // Not null: a start straight into one of these would stay blank and never load the letters.
      if (!_votReady) return _wrapVot(null);
      const hdEntry = actL('holydays');
      if (!hdEntry) return _deadLetter('holydays');   // navigation-tabs-4
      if (hdEntry.type === 'wtlb') {
        return <WtlbEntryView {...sharedViewProps} {...colReadNavProps('holydays')} entry={hdEntry} partLabel="Regarding The Holy Days" onNavToChapter={_navToChapter} footnotesMode={true} />;
      }
      return <LetterView {...sharedViewProps} {...colReadNavProps('holydays')} letter={hdEntry} volumeLabel="Regarding The Holy Days" />;
    },

    'answers-home': () => {
      if (_answersCorpus && _answersCorpus.error) return _corpusView(_answersCorpus, window.__loadAnswersCorpus, 'Loading…');
      if (!_answersReady) {
        window.__loadAnswersCorpus?.();   // idempotent, async-notify (see _corpusView)
        return _answersLanding(null);
      }
      return _kickVot(_answersLanding(ANSWERS));
    },
    'answers-group': () => _wrapAnswers((entries) => _answersShelf(entries, letterId)),
    'answers-media': () => _wrapAnswers((entries) => (
      <AnswersMedia {..._answersNavProps} entries={entries} site={_answersSite()} fontScale={settings.fontScale} onBack={() => setScreen('answers-home')} />
    )),
    // His highlights and notes in Answers, by topic in the site's order.
    'answers-saved': () => _wrapAnswers((entries) => (
      <AnswersSaved {..._answersNavProps} entries={entries} fontScale={settings.fontScale} onBack={() => setScreen('answers-home')} />
    )),
    // A place saved on a screen that is gone opens where its topics are now (use-saved-state rewrites the record).
    'answers-entry': () => (_kickVot(null), _wrapAnswers(() => {
      // A topic waits for the letters too: its links open them.
      if (!_votReady) return _wrapVot(null);
      // Its footnotes quote the Bible.
      window.__loadBibleCorpus?.();
      const ansEntry = actL('answers');
      if (!ansEntry) return _deadLetter('answers');   // navigation-tabs-4
      const ansRead = colReadNavProps('answers');
      // A topic read to its end is the new place of Continue, but not one read for a plan.
      const onMarkRead = (payload) => { ansRead.onMarkRead(payload); if (_answersPathOn && !inListNow()) writeAnswersPath(letterId); };
      // On a topic the references stand in the line, no numbers.
      return <WtlbEntryView {...sharedViewProps} {...ansRead} onMarkRead={onMarkRead} entry={ansEntry} partLabel="Answers" onNavToChapter={_navToChapter}
        footnotesMode={false} fontScale={settings.fontScale} answers={_answersTopicNav(ANSWERS, ansEntry.title, ansRead.onNavigate)} />;
    })),

    // The Garden's one page in the reading order; the pictures open over it.
    'garden-door': () => (
      <GardenDoor
        onOpen={() => _toGarden({ screen: 'garden-door' })}
        onBack={goHome}
        onSearch={searchDoor} onSettings={goSettings} onHistory={goHistory}
        theme={theme} onThemeChange={setTheme}
      />
    ),

    'garden-view': () => (
      <GardenView
        page={gardenPage}
        onPageChange={(p) => setGardenPage(p)}
        onBack={goGardenBack}
        // Past the last picture the order goes on.
        after={gardenPage >= GARDEN_TOTAL ? pageEnds({ place: { kind: 'garden', page: gardenPage }, list: null }).next : null}
        tier={settings.gardenTier || GARDEN_DEFAULT_TIER}
        onTier={(t) => updateSetting('gardenTier', t)}
        onRead={({ vol, id, at }) => {
          const col = /** @type {any} */ (COL_BY_KEY.get(vol));
          navigateToLink({ type: col.kind, letterId: id, screen: col.letterScreen, surpriseAnchor: { type: 'excerpt', text: at, letterId: id } }, { sourceLetterTitle: 'A Return to The Garden' });
        }}
      />
    ),

    // The Bible's words fill its cards, the letters My Web's top rail: both load in the background.
    'scripture-web': () => {
      window.__loadBibleCorpus?.();
      window.__loadVotCorpus?.();
      return (
        <ScriptureWebScreen
          tab={tabId}
          navigateToLink={(endpoint, meta) => {
            if (!endpoint) return;
            _listOpen(endpoint, meta || { sourceLetterTitle: 'The Scripture Web' });
          }}
          onBack={goNavOrigin}
          settings={settings}
          updateSetting={updateSetting}
          start={(window.navHandoff && window.navHandoff.peek('webStart')) || undefined}
        />
      );
    },
  };
}
