/* ═══════════════════════════════════════════════════════════════════════
useSearch: opening Search, leaving it, and where a result goes (bundle-b)
═══════════════════════════════════════════════════════════════════════
Search's four per-tab fields (searchOrigin, searchScope, searchContext, searchQuery; kept in vot-state) live here. The
engine is search/'s, the screen ui/screens/SearchScreen.jsx.

goSearch()              opens Search with the place the reader was at (searchContext, its tab's name), and with the words
                        another screen handed over (navHandoff 'pendingSearchQuery': the toolbar's Search).
                        window.__goSearch is always the latest one.
goSearchOrigin()        Back out of Search: the place it was opened from (searchOrigin, per tab), else Home.
handleSearchSelect()    a result opens: a reference, a passage, a book, or a text on the words that were found.
handleSearchCommand()   a command typed (settings, volumes, random ...).
fromSearchIndex         the reading place was picked from the chapter list a book's result opened: its Back goes to that
                        list, whose Back goes to the results.

A hit does not move the reading cursor: it names its place through setSearchLanding (useReadingPositionNav) and the routes
switch the read tracker off, so a look records no progress. It starts a new trail: the older paths' breadcrumbs (setFromWtlb,
setFromMatthewCh, setGenreId) outrank fromSearch in the reader's Back, and are let go.
═══════════════════════════════════════════════════════════════════════ */

import { useRefMirror } from './use-ref-mirror.js';
import { reopenFrom } from './use-from-letter-stack.js';
import { COL_BY_INDEX_SC, COL_BY_LETTER_SC, COL_BY_SEARCH_ID, colLetterArr, colPreface } from '../data/scripture-resolution.js';
import { readingPlaceKey } from '../utils/search-visit.js';
import { formsToMark } from '../utils/marked-forms.js';
import { foundPlace } from '../utils/found-place.js';
import { foundIn } from '../utils/found-in.js';
import { warmSearchAtLaunch } from '../search/warm-at-launch.js';
import { noteGaveUp } from '../utils/wait-notice.js';
import { openRouteFresh } from './use-route-focus.js';

/* A result whose letter, volume or kind the app cannot find says so. */
const cannotOpen = () => noteGaveUp('Couldn’t open that result.');

/**
* The book's name for Search's tab. BOOKS ships in the lazy bundle-a-bible, and the book's page opens before it lands: until
* then the name comes from index.html's SCRIPTURE_GENRES.
* @param {string} bookId
* @returns {string}
*/
function scopeBookTitle(bookId) {
  const bk = typeof BOOKS !== 'undefined' && BOOKS ? BOOKS[bookId] : null;
  if (bk) return bk.title;
  if (typeof SCRIPTURE_GENRES !== 'undefined' && SCRIPTURE_GENRES) {
    for (const g of [...SCRIPTURE_GENRES.ot, ...SCRIPTURE_GENRES.nt]) {
      const b = g.books.find((x) => x.id === bookId);
      if (b) return b.title;
    }
  }
  return bookId;
}

/**
 * Search domain hook. Owns search state (4 tabFields), the
 * searchOriginRef, the search-internal helpers (srchVolLookup,
 * SRCH_VOL_MAP, srchResolveLetterId), the 2 nav helpers (goSearch +
 * goSearchOrigin), the 2 dispatcher handlers (handleSearchSelect +
 * handleSearchCommand), and the window.__goSearch bridge effect.
 *
 * Cross-domain handoff: handleSearchCommand's 'random' action calls the
 * passed-in handleSurprise (discovery domain — useSurprise is the
 * planned extraction destination). handleSearchCommand's 'settings'
 * action calls goSettings (useNav). goSearchOrigin's no-origin fallback
 * calls goHome (useNav).
 *
 * @param {{
 *   tabField: (key: string) => any[],
 *   screen: string,
 *   bookId: string | null,
 *   chapterNum: number | null,
 *   letterId: string | null,
 *   studyId: string | null,
 *   studyChapterId: string | null,
 *   translation?: string,
 *   setScreen: (v: any) => void,
 *   setBookId: (v: any) => void,
 *   setChapterNum: (v: any) => void,
 *   setLetterId: (v: any) => void,
 *   setStudyId: (v: any) => void,
 *   setStudyChapterId: (v: any) => void,
 *   setSurpriseAnchor: (v: any) => void,
 *   setFromSearch: (v: any) => void,
 *   setFromSurprise?: (v: boolean) => void,
 *   setGenreId: (v: any) => void,
 *   setSearchLanding?: (v: string | null) => void,
 *   setFromWtlb?: (v: string | null) => void,
 *   setFromMatthewCh?: (v: any) => void,
 *   handleSurprise: () => void,
 *   goSettings: () => void,
 *   goHome: () => void
 * }} args
 * @returns {{
 *   searchQuery: string,
 *   setSearchQuery: (v: any) => void,
 *   searchScope: any,
 *   setSearchScope: (v: any) => void,
 *   searchContext: any,
 *   fromSearchIndex: boolean,
 *   setFromSearchIndex: (v: boolean) => void,
 *   goSearch: () => void,
 *   goSearchOrigin: () => void,
 *   searchOrigin: any,
 *   handleSearchSelect: (entry: any, terms?: string[]) => void,
 *   handleSearchCommand: (action: string) => void
 * }}
 */
/**
 * The chapter id of study `studyId` at chapter number `num`, from the loaded
 * BIBLE_STUDIES (lazy — null until a Studies screen or the index has pulled
 * it in; a study hit exists only when it had). Null when nothing resolves.
 * @param {string} studyId  the study's slug (=== id for every shipped study)
 * @param {number} num
 * @returns {string | null}
 */
export function studyChapterIdByNum(studyId, num) {
  const all = /** @type {any} */ (globalThis).BIBLE_STUDIES;
  if (!Array.isArray(all) || !studyId) return null;
  const study = all.find((s) => s && (s.slug === studyId || s.id === studyId));
  const ch = study && Array.isArray(study.chapters) ? study.chapters.find((c) => c && c.num === num) : null;
  return ch && ch.id ? ch.id : null;
}

/**
* The verses a range lights in its first chapter. Across chapters ("John 14:20-15:3") the end verse is in the end
* chapter, so the first lights from the start verse to its end: 176 verses is the longest chapter (Psalm
* 119), and a number past the last verse lights nothing.
* @param {number} from @param {number|null|undefined} to @param {boolean} across @returns {number[]}
*/
function versesFrom(from, to, across) {
  const vs = [];
  for (let v = from; v <= (across ? from + 175 : to || from); v++) vs.push(v);
  return vs;
}

export function useSearch({
  tabField,
  screen, bookId, chapterNum, letterId, studyId, studyChapterId, translation = 'nkjv',
  setScreen, setBookId, setChapterNum, setLetterId,
  setStudyId, setStudyChapterId, setSurpriseAnchor, setFromSearch, setFromSurprise, setGenreId,
  setSearchLanding, setFromWtlb, setFromMatthewCh,
  handleSurprise, goSettings, goHome,
  searchEnabled = true,   // product-3: Settings' Search switch; off leaves no window.__goSearch (the keys, the selection)
}) {
  // The search index is built at launch, in idle time after the first chapter has the page (search/warm-at-launch.js), for the
  // edition read when it starts.
  const searchEditionRef = useRefMirror(translation);
  React.useEffect(() => warmSearchAtLaunch({ engine: () => window.VotSearchMini, translation: () => searchEditionRef.current }), [searchEditionRef]);   // a stable ref: once, on mount
  // ── Search tabFields (per-tab state) ────────────────────────────────────
  const [searchQuery, setSearchQuery] = tabField('searchQuery');
  const [searchOrigin, setSearchOrigin] = tabField('searchOrigin'), [fromSearch] = tabField('fromSearch');
  const [searchScope, setSearchScope] = tabField('searchScope');
  const [searchContext, setSearchContext] = tabField('searchContext');
  const [fromSearchIndex, setFromSearchIndex] = tabField('fromSearchIndex');
  const [journalEntryId, setJournalEntryId] = tabField('journalEntryId');
  const [, setShowStudy] = tabField('showStudy');
  const [, setFromLetterStack] = tabField('fromLetterStack');

  // searchOriginRef so goSearchOrigin's closure reads the latest origin
  // without recreating the function each render (same pattern as the
  // other ref-mirrored origin handlers).
  const searchOriginRef = useRefMirror(searchOrigin);

  // ── goSearch ────────────────────────────────────────────────────────────
  // Opens the search screen with a computed context snapshot. Takes the
  // navHandoff 'pendingSearchQuery' one-shot to pre-fill from SelectionToolbar.
  const goSearch = () => {
    openRouteFresh('search'); // a new open, even from a result opened from Search
  // The study's fields ride along: a study's hit overwrites them, and Back would open the hit's study. So does the journal
  // entry, as one of its words is searched for.
  // Searched from a result: where the first search was opened stays its way back, and what was asked there what its results are of.
    const before = fromSearch && searchOrigin ? { before: { ...searchOrigin, before: null }, asked: { query: searchQuery, scope: searchScope, context: searchContext } } : null;
    const sourceSheet = window.navHandoff.take('pendingSearchSheet');
    setSearchOrigin({ screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, ...(sourceSheet && { sourceSheet }), ...before });
    // Compute the reading-position context so SearchScreen can offer an
    // optional "In {Book/Volume}" scope chip. null = opened outside a
    // reading screen (home/indexes/settings) → no chip shown.
    // searchScope always starts null (global); user taps chip to apply.
    let ctx = null;
    if (screen === 'matthew-ch' || screen === 'matthew-idx') {
      // [9] index screens offer the same scope chip as their reading
      // screens — browsing a book's chapter list (or a volume's letter
      // list) is just as clear a "search HERE" context as reading it.
      ctx = { kind: 'book', bookId: 'matthew', label: 'Matthew' };
    } else if ((screen === 'bible-ch' || screen === 'bible-idx') && bookId) {
      ctx = { kind: 'book', bookId, label: scopeBookTitle(bookId) };
    } else {
      const _scCol = COL_BY_LETTER_SC.get(screen) || COL_BY_INDEX_SC.get(screen);
      // A collection search does not index gives no tab: kept to it, every search would find nothing.
      if (_scCol) ctx = { kind: 'volume', volumeId: _scCol.searchVolId, label: _scCol.label };
    }
    // Where the reader was (WA3, s-inpage): a letter or a chapter, for Search's "Find … in this letter" row.
    // Only from a reading screen: an index keeps the tab's last letter or chapter, which he is not reading.
    // A chapter carries only the chapter and a letter only the letter: the tab keeps the last of each, and on John 3
    // the last letter opened was named as "the letter you were reading" (search walk item 3).
    const inChapter = screen === 'matthew-ch' || screen === 'bible-ch';
    const at = inChapter ? (chapterNum ? { letterId: null, bookId: bookId || null, chapterNum } : null)
      : COL_BY_LETTER_SC.has(screen) && letterId ? { letterId, bookId: null, chapterNum: null } : null;
    if (ctx && at) ctx = { ...ctx, at };
    setSearchContext(ctx);
    setSearchScope(null);
    // If a pending query was stashed by the SelectionToolbar's Search
    // action, pre-fill the search input.
    const pendingQuery = window.navHandoff.take('pendingSearchQuery');
    if (pendingQuery) {
      setSearchQuery(pendingQuery);
    }
    setScreen('search');
  };

  // ── window.__goSearch bridge effect ─────────────────────────────────────
  // No deps array — re-binds every render to expose the current goSearch
  // closure to SelectionToolbar: each render's goSearch closure captures
  // the latest nav state, so SelectionToolbar's Search action always
  // opens search with up-to-date context.
  React.useEffect(() => {
    window.__goSearch = searchEnabled === false ? null : goSearch;
    window.__searchOff = searchEnabled === false;   // the selection toolbar drops its Search tile on this
    return () => { window.__goSearch = null; window.__searchOff = false; };
  });

  // ── goSearchOrigin (back from search) ───────────────────────────────────
  const goSearchOrigin = () => {
    // UX2: clear the search verse-anchor so the restored reading screen gets no
    // stray highlight pulse and useScrollMemory's scroll-restore isn't blocked
    // (its Effect 3 early-returns while a surpriseAnchor is set).
    setSurpriseAnchor(null);
    const o = searchOriginRef.current;
    if (o) {
      setSearchOrigin(o.before || null);
      if (o.before) {   // that place is a result itself: its Back is the results it was opened from
        setFromSearch(true);
        if (o.asked) { setSearchQuery(o.asked.query); setSearchScope(o.asked.scope); setSearchContext(o.asked.context); }
      }
      setScreen(o.screen);
      if (o.bookId !== undefined) setBookId(o.bookId);
      if (o.chapterNum !== undefined) setChapterNum(o.chapterNum);
      if (o.letterId !== undefined) setLetterId(o.letterId);
      // An origin kept by an older version has no study keys: leave the study alone.
      if (o.studyId !== undefined) setStudyId(o.studyId);
      if (o.studyChapterId !== undefined) setStudyChapterId(o.studyChapterId);
      if (o.journalEntryId) setJournalEntryId(o.journalEntryId);
      reopenFrom(o);
    } else {
      goHome();
    }
  };

  // ── Search-internal helpers (volume + letter resolution) ────────────────
  // Derive search-volume map from COLLECTIONS registry.
  const srchVolLookup = (searchVolId) => {
    const col = COL_BY_SEARCH_ID.get(searchVolId);
    if (!col) return null;
    return { screen: col.letterScreen };
  };
  // Compat alias — same shape as the old inline Proxy so call-site
  // semantics in handleSearchSelect / handleSearchCommand are identical.
  const SRCH_VOL_MAP = new Proxy({}, { get: (_, key) => srchVolLookup(key) });

  const srchResolveLetterId = (volumeId, letterNum, lid) => {
    if (lid) return lid;
    if (letterNum == null) return null;
    const col = COL_BY_SEARCH_ID.get(volumeId);
    if (!col) return null;
    const arr = colLetterArr(col);
    for (let i = 0; i < arr.length; i++) if (arr[i] && arr[i].num === letterNum) return arr[i].id;
    const pref = colPreface(col);
    if (pref && (letterNum === 0 || arr.length === 0)) return pref.id;
    return null;
  };

  // handleSearchSelect: entry.__direct is a reference the engine read (ref-bible, named-passage, ref-letter, ref-book); else
  // entry.doc is a text found, by its kind (verse, letter, wtlb, blessed, holy-day, bible-study ...).
  //
  // A text opens on the words found: the matched excerpt rides the same `{type:'excerpt'}` anchor "Surprise me" uses.
  // LetterView / WtlbEntryView resolve it to a block, scroll and flash it, and when that unit is the loaded recording hand the
  // block to ReadAlongHighlight as `seekTo`, so the voice goes where the eye went. `terms` are the query's; `entry.terms` the
  // engine's matched words for this hit (a corrected one too), merged the way SrchCard merges them for <mark>. Without the
  // engine (bundle-d) the letter opens at its top.
  // `letterId` names the unit the excerpt was cut from, and it lands only there: an anchor that outlives the landing cannot land
  // again on another letter. For a study that is the chapter's id, not doc.letterId (the study).
  // The anchor also carries what the host's FindInUnit pill finds ("flood  2 of 3"): the words the card marked, by the card's own
  // rule (`stopTyped`, the small words typed, keeps the engine's forms of them out: formsToMark).
  const excerptAnchor = (doc, terms, entry, letterId, query, stopTyped) => {
    const own = Array.isArray(terms) ? terms : [];
    const hit = (entry && Array.isArray(entry.terms)) ? entry.terms.filter((t) => own.indexOf(t) < 0) : [];
    const marked = own.concat(formsToMark(hit, own, Array.isArray(stopTyped) ? stopTyped : []));
    // `typed`: the words the reader typed (and their synonyms), so the pill tells them from the rest
    const find = marked.length ? { terms: marked, label: String(query || '').trim() || marked[0], typed: own } : null;
    const found = foundPlace(doc, own, entry);
    return found && { type: 'excerpt', ...found, letterId: letterId || null, find };
  };

  /** @param {any} entry @param {string[]} [terms] the query terms (SearchScreen state.terms) @param {string} [query] the query as typed
   *  @param {string[]} [stopTyped] the small words typed (SearchScreen state.stopTyped) */
  const handleSearchSelect = (entry, terms, query, stopTyped) => {
    setFromSearch(true);
    setFromLetterStack((/** @type {any[]} */ way) => (way && way.length ? [...way.slice(0, -1), { ...way[way.length - 1], searched: true }] : way));   // the way back it was opened over waits (use-from-letter-stack.js); this unit came from search, so its Back returns to search,
  // not to an earlier Surprise's Home
    if (typeof setFromSurprise === 'function') setFromSurprise(false);
    // a group's page, in a tab kept from an older version, is not where a result came from
    setGenreId(null);
    // a new trail: these outrank fromSearch in the reader's Back
    if (typeof setFromWtlb === 'function') setFromWtlb(null);
    if (typeof setFromMatthewCh === 'function') setFromMatthewCh(null);
    // Track D: a chapter picked from the index a book-level hit opens backs to that index;
    // every hit starts that trail over (the index routes set it on a pick).
    setFromSearchIndex(false);
    // ...and the place the hit opens is a look, not a read (set per branch below).
    const over = searchEditionRef.current;   // the Bible he reads, which one found in another stands in for (BibleChapterView)
    const land = (place) => { if (typeof setSearchLanding === 'function') setSearchLanding(place ? readingPlaceKey(place) : null); };
    // Direct parsed reference (from __direct entries)
    if (entry && entry.__direct && entry.ref) {
      const r = entry.ref;
      // The card quotes the Bible's Matthew, so it opens that; its row "Matthew Study Bible" (SrchCard) says `study`.
      const useStudyMatthew = !!r.study;
      if (r.kind === 'ref-bible' || r.kind === 'named-passage') {
        const matthewHit = r.bookId === 'matthew' || r.bookId === 'matthew-plain';
        const effectiveBookId = matthewHit ?
        useStudyMatthew ? 'matthew' : 'matthew-plain' :
        r.bookId;
        setBookId(effectiveBookId);
        setChapterNum(r.chapter);
        if (r.verseStart) {
          setSurpriseAnchor({ type: 'verse', verses: versesFrom(r.verseStart, r.verseEnd, r.chapterEnd > r.chapter), ...(r.edition && { edition: r.edition, over }) });
        } else {
          setSurpriseAnchor(r.edition ? { type: 'verse', verses: [1], edition: r.edition, over, landed: true } : null);   // (the chapter from its top)
        }
        land({ screen: effectiveBookId === 'matthew' ? 'matthew-ch' : 'bible-ch', bookId: effectiveBookId, chapterNum: r.chapter });
        setScreen(effectiveBookId === 'matthew' ? 'matthew-ch' : 'bible-ch');
        return;
      }
      if (r.kind === 'ref-letter') {
        const vm = SRCH_VOL_MAP[r.volumeId];
        if (!vm) { cannotOpen(); return; }
        const lid = srchResolveLetterId(r.volumeId, r.letterNum, r.letterId);
        if (!lid) { cannotOpen(); return; }
        setLetterId(lid);
        setSurpriseAnchor(null);   // a reference names the letter, not a place in it
        land({ screen: vm.screen, letterId: lid });   // no cursor move: the arm skips the landing
        setScreen(vm.screen);
        return;
      }
      if (r.kind === 'ref-book') {
        const matthewHit = r.bookId === 'matthew' || r.bookId === 'matthew-plain';
        const effectiveBookId = matthewHit ?
        useStudyMatthew ? 'matthew' : 'matthew-plain' :
        r.bookId;
        setBookId(effectiveBookId);
        setChapterNum(null);
        land(null);   // an index is no reading place; a chapter picked from it is a read
        setScreen(effectiveBookId === 'matthew' ? 'matthew-idx' : 'bible-idx');
        return;
      }
      cannotOpen();
      return;
    }
    // Result doc from Orama
    const doc = entry && entry.doc;
    if (!doc) return;
    const k = doc.kind;
    if (k === 'verse' || k === 'chapter-title' || k === 'heading' || k === 'study-note' || k === 'cross-ref' || k === 'passage') {
      // doc.bookId is 'matthew' only in the Volumes engine (Study Bible);
      // Scriptures engine emits 'matthew-plain'. Route accordingly.
      setBookId(doc.bookId);
      setChapterNum(doc.chapterNum);
      const note = k === 'study-note' && { note: (doc.text || '').slice(0, 48) };   // what was found is the note at the verse, not the verse: ChapterView goes to it
      if (note) setShowStudy(true);
      if (doc.verseNum) {
        // `edition`: a verse found in another Bible's words opens in that Bible for this visit (BibleChapterView)
        const edition = foundIn(entry);
        // a Bible story found whole (search/passages.js) lights as a range does
        const verses = k === 'passage' ? versesFrom(doc.verseNum, doc.verseEnd, doc.chapterEnd > doc.chapterNum) : [doc.verseNum];
        setSurpriseAnchor({ type: 'verse', verses, ...(edition && { edition, over }), ...note });
      } else {
        setSurpriseAnchor(null);
      }
      land({ screen: doc.bookId === 'matthew' ? 'matthew-ch' : 'bible-ch', bookId: doc.bookId, chapterNum: doc.chapterNum });
      setScreen(doc.bookId === 'matthew' ? 'matthew-ch' : 'bible-ch');
      return;
    }
    if (k === 'letter' || k === 'letter-title' || k === 'footnote' || k === 'wtlb' || k === 'wtlb-title' || k === 'blessed' || k === 'blessed-title' || k === 'holy-day' || k === 'holy-day-title' || k === 'answers' || k === 'answers-title') {
      const vm = SRCH_VOL_MAP[doc.volumeId];
      if (!vm || !doc.letterId) { cannotOpen(); return; }
      setLetterId(doc.letterId);
      setSurpriseAnchor(excerptAnchor(doc, terms, entry, doc.letterId, query, stopTyped));
      land({ screen: vm.screen, letterId: doc.letterId });   // no cursor move: the arm skips the landing
      setScreen(vm.screen);
      return;
    }
    if (k === 'bible-study') {
      // Open the study at the given chapter — by the chapter's ID, which is what
      // BibleStudyChapterView (getStudyChapter) and LetterView's excerpt anchor
      // key on. The doc carries it since index m4; an older cached doc has only
      // chapterNum (a NUMBER — dispatching that as the id opened nothing), so it
      // is resolved through the loaded studies by number.
      const chId = doc.studyChapterId || studyChapterIdByNum(doc.letterId, doc.chapterNum);
      setStudyId(doc.letterId || null);
      setStudyChapterId(chId || null);
      setSurpriseAnchor(excerptAnchor(doc, terms, entry, chId, query, stopTyped));
      land({ screen: 'bible-study-chapter', studyId: doc.letterId || null, studyChapterId: chId || null });
      setScreen('bible-study-chapter');
      return;
    }
  };

  // ── handleSearchCommand (commands from SearchScreen's list) ─────────────
  const handleSearchCommand = (action) => {
    if (action === 'home') { setScreen('home'); return; }
    if (action === 'settings') { goSettings(); return; }
    if (action === 'scriptures') { setScreen('scriptures-home'); return; }
    if (action === 'volumes') { setScreen('volumes-home'); return; }
    if (action === 'clear-history') {
      // Wires the long-dormant "/clear history" command to the recent-searches
      // store (window-exposed by bundle-d, which loads at cold boot). Guarded
      // anyway (the command is typed in SearchScreen, in the same bundle).
      if (typeof window.clearRecentSearches === 'function') window.clearRecentSearches();
      return;
    }
    if (action === 'clear-query') { setSearchQuery(''); return; }
    if (action === 'rebuild-index') {
      // Guarded: the engine lives in bundle-d (cold boot since lz1), with
      // SearchScreen, where the command is typed.
      if (window.VotSearchMini) window.VotSearchMini.rebuild().catch(() => {});
      return;
    }
    if (action === 'random') {
      // "random" is the app's Surprise me
      handleSurprise();
      return;
    }
  };

  return {
    searchQuery, setSearchQuery,
    fromSearchIndex: !!fromSearchIndex, setFromSearchIndex,
    searchScope, setSearchScope,
    searchContext,
    goSearch, goSearchOrigin, searchOrigin,
    handleSearchSelect, handleSearchCommand,
  };
}
