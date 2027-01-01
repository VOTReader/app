/* useReadingPositionNav: where the reader is in each book, volume and study. In bundle-b.

   - setLastReadForVol(volKey, id): a volume's cursor.
   - selectMatthewCh(num), selectBibleCh(num): open a chapter and make it the place to go on from.
   - selectScriptureBook(id, clear): a book's tile.
   - lastReadPlace(): the page read last, for the top bar's Continue while the History is off.
   - the arm effect: being on a reading screen, however one came there, makes it the place to go on from.
   - prophecyCardStatesRef, saveProphecyCardStates(): which prophecy cards stand open ('vot-prophecy-cards',
   ProphecyCardsStore).
   - searchLanding, setSearchLanding (a tab field), searchLook: a page opened from a search is a look and no reading,
   until the reader reads it. While isSearchLook is true the cursor, the read tracker and the History leave it alone.
   Another reading place ends it, and so do the reader's own scroll (utils/reader-hand.js) and a stay of SEARCH_LOOK_MS.

   The states belong to App() and useReadingDwell; this writes through their setters. From the page: COL_BY_KEY, BOOKS,
   SCRIPTURE_GENRES, __loadBibleCorpus. */

import { ProphecyCardsStore } from '../stores/prophecy-cards-store.js';
import { COL_BY_KEY, COL_BY_LETTER_SC } from '../data/scripture-resolution.js';
import { readingPlaceKey, isSearchLook, SEARCH_LOOK_MS } from '../utils/search-visit.js';
import { watchReaderScroll } from '../utils/reader-hand.js';

/**
 * On the Scriptures shelves (SCRIPTURE_GENRES, there from the start)? Then it can be opened before BOOKS is here.
 * @param {string} id
 * @returns {boolean}
 */
function _isBibleBookId(id) {
  if (typeof SCRIPTURE_GENRES === 'undefined') return false;
  return [...SCRIPTURE_GENRES.ot, ...SCRIPTURE_GENRES.nt].some((g) => g.books.some((b) => b.id === id));
}

/**
 * See above.
 * @param {{
 * bookId: string | null,
 * screen: string | null,
 * chapterNum: number | null,
 * letterId: string | null,
 * studyId: string | null,
 * studyChapterId: string | null,
 * activeReadKey: string | null,
 * lastReadLetterMap: Record<string, string>,
 * lastReadChapters: Record<string, any>,
 * setBookId: (v: any) => void,
 * setChapterNum: (v: any) => void,
 * setScreen: (v: any) => void,
 * setGenreId: (v: any) => void,
 * setActiveReadKey: (key: string, commitFn?: (() => void) | null, dayOnly?: boolean) => void,
 * setLastReadLetterMap: (updater: (prev: any) => any) => void,
 * setLastReadChapters: (updater: (prev: any) => any) => void,
 * getStudyById: (id: string) => any,
 * tabField?: (key: string) => any[],
 * fromSearch?: boolean,
 * fromSurprise?: boolean,
 * inList?: boolean,
 * aside?: boolean | null
 * }} args  inList: the page is read in a list (a plan day); aside: a link in the middle of another page opened it
 * (use-from-letter-stack.js). Either counts for the reading day, never for Continue reading
 * @returns {{
 * prophecyCardStatesRef: { current: any },
 * saveProphecyCardStates: () => void,
 * setLastReadForVol: (volKey: string, id: string) => void,
 * selectMatthewCh: (num: number) => void,
 * selectBibleCh: (num: number) => void,
 * selectScriptureBook: (id: string, clearGenre?: boolean) => void,
 * lastReadPlace: () => ({ screen: string, letterId?: string, studyId?: string, studyChapterId?: string, bookId?: string, chapterNum?: number } | null),
 * searchLanding: string | null,
 * setSearchLanding: ((v: string | null) => void) | null,
 * searchLook: boolean
 * }}
 */
export function useReadingPositionNav({
  bookId, screen, chapterNum, letterId, studyId, studyChapterId,
  activeReadKey, lastReadLetterMap, lastReadChapters,
  setBookId, setChapterNum, setScreen, setGenreId,
  setActiveReadKey,
  setLastReadLetterMap, setLastReadChapters,
  getStudyById,
  tabField, fromSearch, fromSurprise, inList = false, aside = false,
}) {
  // search200 UX B1: the place a search hit opened (see PARAMS above). Per tab,
  // so a tab switch or a cold-boot restore onto the look still records nothing.
  const [searchLanding, setSearchLanding] = typeof tabField === 'function' ? tabField('searchLanding') : [null, null];
  const lookHere = isSearchLook({ fromSearch, fromSurprise, searchLanding, screen, bookId, chapterNum, letterId, studyId, studyChapterId });
  // ── The look ends when the reader reads ──
  // By the reader's own scroll or a stay of SEARCH_LOOK_MS with the app on screen; not by the jump to the hit. By the
  // landing, so that another look starts its own clock.
  const lookKey = lookHere ? searchLanding : null;
  const setLandingRef = React.useRef(setSearchLanding);
  setLandingRef.current = setSearchLanding;
  React.useEffect(() => {
    if (!lookKey) return undefined;
    let timer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
    let stayed = 0;            // ms on screen before the app last went to the background
    let since = 0;
    let stopWatch = /** @type {(() => void) | null} */ (null);
    const pause = () => {
      if (!timer) return;
      clearTimeout(timer); timer = null;
      stayed += Date.now() - since;
    };
    const stop = () => {
      pause();
      if (stopWatch) { stopWatch(); stopWatch = null; }
      document.removeEventListener('visibilitychange', onVisibility);
    };
    const retire = () => {
      stop();
      const set = setLandingRef.current;
      if (set) set(null);
    };
    const resume = () => {
      if (timer || !stopWatch || document.visibilityState === 'hidden') return;
      since = Date.now();
      timer = setTimeout(retire, Math.max(0, SEARCH_LOOK_MS - stayed));
    };
    function onVisibility() { if (document.visibilityState === 'hidden') pause(); else resume(); }
    stopWatch = watchReaderScroll(null, retire);
    document.addEventListener('visibilitychange', onVisibility);
    resume();
    return stop;
  }, [lookKey]);
  // ── Any way of being on a reading screen arms it ──
  // A tab switch, a cold start and a Continue go through no selector. Arming twice does no harm; other screens match
  // nothing and leave the cursor.
  // The study's key is found here, in the render, and is a dep: BIBLE_STUDIES is lazy, and the effect must run again
  // once it is there (ARCHITECTURE "Lazy corpora").
  const armStudy = (screen === 'bible-study-chapter' && studyId && studyChapterId) ? getStudyById(studyId) : null;
  const studyArmKey = armStudy ? 'bible-study-' + armStudy.slug : null;   // studyReadKey format (lastReadPlace slices this prefix)
  React.useEffect(() => {
    // A look arms nothing. Another reading place retires it; a screen that is not for reading keeps it, for the way
    // back to the same hit.
    if (lookHere) return;
    const here = readingPlaceKey({ screen, bookId, chapterNum, letterId, studyId, studyChapterId });
    if (!inList && here && searchLanding && setSearchLanding) setSearchLanding(null);
    if (inList || (aside && here)) { setActiveReadKey('list:' + here, null, true); return; }
    if (screen === 'bible-ch' || screen === 'matthew-ch') {
      const bid = screen === 'matthew-ch' ? 'matthew' : bookId;
      if (!bid || chapterNum == null) return;
      setActiveReadKey(bid, () => setLastReadChapters((prev) => ({ ...prev, [bid]: chapterNum })));
    } else if (screen === 'bible-study-chapter') {
      if (!studyArmKey) return;   // half-populated place, or the studies have not landed yet
      const key = studyArmKey;
      setActiveReadKey(key, () => setLastReadChapters((prev) => ({ ...prev, [key]: studyChapterId })));
    } else {
      const col = COL_BY_LETTER_SC.get(screen);
      if (!col || !letterId) return;
      setActiveReadKey('vol:' + col.volKey, () => setLastReadForVol(col.volKey, letterId));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are the PLACE identity plus studyArmKey (the study's resolved read key, which turns non-null when the lazy studies land) plus lookHere (the look ending on the same place — the reader read it — arms it then). searchLanding and fromSearch are read, not deps: useSearch sets them in the same batch as the place, and a neighbour retiring the landing must not re-run the arm on that neighbour (lookHere stays false there). The setters (setActiveReadKey, setLastReadChapters, setLastReadForVol) are recreated per render but read call-time state via closures/refs — including them would re-arm the dwell timer EVERY render (breaking the streak dwell) for zero behavioral gain.
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, studyArmKey, lookHere, inList, aside]);
  // ── The prophecy cards ──
  // "chapterId:blockIndex:cardType" → boolean, in a ref: changed at once, written by saveProphecyCardStates. Holds the
  // reader function until the first render puts in what it returns.
  const prophecyCardStatesRef = React.useRef(/** @type {any} */ (() => ProphecyCardsStore.getAll()));
  // A map read before the store was loaded is empty, and setAll would write it over the reader's. Such a mount saves
  // nothing.
  const prophecyReadUnloadedRef = React.useRef(false);
  if (typeof prophecyCardStatesRef.current === 'function') {
    const store = /** @type {any} */ (ProphecyCardsStore);
    prophecyReadUnloadedRef.current = typeof store.getState === 'function' && store.getState() !== 'loaded';
    prophecyCardStatesRef.current = prophecyCardStatesRef.current();
  }
  const saveProphecyCardStates = React.useCallback(() => {
    if (prophecyReadUnloadedRef.current) return;
    ProphecyCardsStore.setAll(prophecyCardStatesRef.current);
  }, []);

  // ── setLastReadForVol — the per-volume cursor writer ──────────────────
  const setLastReadForVol = (volKey, id) => {
    setLastReadLetterMap((prev) => ({ ...prev, [volKey]: id }));
  };

  // ── A chapter ──
  const selectMatthewCh = (num) => {
    setChapterNum(num);
    setScreen('matthew-ch');
    setActiveReadKey('matthew', () => setLastReadChapters((prev) => ({ ...prev, matthew: num })));
  };
  const selectBibleCh = (num) => {
    setChapterNum(num);
    setScreen('bible-ch');
    setActiveReadKey(bookId, () => setLastReadChapters((prev) => ({ ...prev, [bookId]: num })));
  };

  // ── A book's tile ──
  // BOOKS is lazy: the tap opens the book at once, and its route says "Loading the Bible…" until it is there. A book of
  // one chapter opens in it, but only when the reader is still on that loading view (placeRef: the place at that
  // moment).
  const placeRef = React.useRef({ screen, bookId });
  placeRef.current = { screen, bookId };
  const selectScriptureBook = (id, clearGenre) => {
    if (clearGenre) setGenreId(null);
    if (id === 'matthew') { setBookId('matthew'); setChapterNum(null); setScreen('matthew-idx'); return; }
    const books = typeof BOOKS !== 'undefined' ? BOOKS : null;
    if (books && books[id]) {
      setBookId(id);
      if (books[id].chapters.length === 1) { setChapterNum(1); setScreen('bible-ch'); } else { setChapterNum(null); setScreen('bible-idx'); }
      return;
    }
    // Loaded and still unknown, not a Bible book, or no loader: nothing to open.
    if (books || !_isBibleBookId(id) || typeof window.__loadBibleCorpus !== 'function') return;
    setBookId(id);
    setChapterNum(null);
    setScreen('bible-idx');
    window.__loadBibleCorpus().then(() => {
      const book = typeof BOOKS !== 'undefined' ? BOOKS[id] : null;
      const here = placeRef.current;
      if (!book || book.chapters.length !== 1 || here.screen !== 'bible-idx' || here.bookId !== id) return;
      setChapterNum(1);
      setScreen('bible-ch');
    }, () => { /* the loading view shows the failure and its retry */ });
  };

  // ── The page read last ──
  // As the tab's fields name it (utils/tabs.js), or null. By activeReadKey:
  //   'vol:<volKey>' → a letter (lastReadLetterMap)
  //   'bible-study-<slug>' → a study's chapter (lastReadChapters)
  //   bare, 'matthew' → a chapter of the Bible or Matthew (lastReadChapters)
  const lastReadPlace = () => {
    if (!activeReadKey) return null;
    if (activeReadKey.startsWith('vol:')) {
      const col = COL_BY_KEY.get(activeReadKey.slice(4));
      const lid = lastReadLetterMap[activeReadKey.slice(4)] || null;
      return lid && col ? { screen: col.letterScreen, letterId: lid } : null;
    }
    if (activeReadKey.startsWith('bible-study-')) {
      const chId = lastReadChapters[activeReadKey];
      return chId ? { screen: 'bible-study-chapter', studyId: activeReadKey.slice('bible-study-'.length), studyChapterId: chId } : null;
    }
    const ch = lastReadChapters[activeReadKey];
    return ch ? { screen: activeReadKey === 'matthew' ? 'matthew-ch' : 'bible-ch', bookId: activeReadKey, chapterNum: ch } : null;
  };

  return {
    prophecyCardStatesRef, saveProphecyCardStates,
    setLastReadForVol,
    selectMatthewCh, selectBibleCh, selectScriptureBook,
    lastReadPlace,
    searchLanding, setSearchLanding, searchLook: lookHere,
  };
}
