/* The "go to screen X" callbacks that Home, the side menu and the tiles call. In bundle-b.

   - Those that open a screen over the page (Settings, History, About, Library, Progress, Reading plans, Journal, the
   lists of notes, links, bookmarks and highlights) first keep the reader's place for Back (_captureOrigin).
   - The rest only set the screen, and a field or two with it.
   - goHome clears every way back, and the 'pendingHighlight' and 'pendingScrollHlKey' slots (utils/nav-handoff.js): who
   goes Home has left the chain.

   App() keeps what reaches further: goTabs, goNavOrigin, goSearch, goSearchOrigin, next and previous book, and the
   handlers of what was picked. It hands in where the reader is and the setters; nothing is stored here. */

/**
 * See the header.
 * @param {{
 * screen: string,
 * bookId: string | null,
 * chapterNum: number | null,
 * letterId: string | null,
 * studyId: string | null,
 * studyChapterId: string | null,
 * setScreen: (v: any) => void,
 * setBookId: (v: any) => void,
 * setChapterNum: (v: any) => void,
 * setGenreId: (v: any) => void,
 * setNavOrigin: (v: any) => void,
 * setFromSearch: (v: any) => void,
 * setFromWtlb: (v: any) => void,
 * setFromLetterStack: (v: any) => void,
 * setFromSurprise?: (v: boolean) => void,
 * setFromStudies?: (v: boolean) => void,
 * setFromMatthewCh?: (v: { chapterNum: number | null } | null) => void,
 * setJournalEntryId: (v: any) => void
 * }} args
 * @returns {{
 * goHome: () => void,
 * goScripturesHome: () => void,
 * goVolumesHome: () => void,
 * goSettings: () => void,
 * goHistory: () => void,
 * goAbout: () => void,
 * goLibrary: () => void,
 * goProgress: () => void,
 * goReadingPlans: () => void,
 * goJournalHub: () => void,
 * goJournalViewer: (eid: string | null) => void,
 * goJournalEditor: (eid: string | null) => void,
 * goNotesIndex: () => void,
 * goLinksIndex: () => void,
 * goBookmarksIndex: () => void,
 * goHighlightsIndex: () => void,
 * goColIdx: (volKey: string) => void,
 * goMatthewIdx: () => void,
 * goStudiesHome: () => void,
 * goBibleIdx: () => void,
 * }}
 */
import { COL_BY_KEY } from '../data/scripture-resolution.js';

/** How many pages of the way back are kept: as many as anything looks back through (use-from-letter-stack.js, reading-list.js, tab-view.js). */
const WAY_KEPT = 8;
/** @param {any} o @param {number} n @returns {any} the way back from there, at most n pages of it */
const wayFrom = (o, n) => (o && n > 0 ? { ...o, returnOrigin: wayFrom(o.returnOrigin, n - 1) } : null);

export function useNav({
  screen, bookId, chapterNum, letterId, studyId, studyChapterId,
  setScreen, setBookId, setChapterNum, setGenreId,
  setNavOrigin, setFromSearch, setFromWtlb, setFromLetterStack, setFromSurprise,
  setFromStudies, setFromMatthewCh,
  setJournalEntryId,
}) {
  // The place Back returns to, taken at the tap. The way back that was there goes under it (returnOrigin), or Back from
  // the second such screen would go Home. Nothing is behind Home.
  const _captureOrigin = () => setNavOrigin((/** @type {any} */ was) => ({
    screen, bookId, chapterNum, letterId, studyId, studyChapterId,
    returnOrigin: screen === 'home' ? null : wayFrom(was, WAY_KEPT - 1),
  }));

  // ── Core navigation ──────────────────────────────────────────────────
  const goHome = () => {
    setFromSearch(false);
    setFromWtlb(null);
    setFromLetterStack([]);
    setNavOrigin(null);
    // v01-04: and the Surprise breadcrumb, or a letter reached later (Library, an
    // index) still sent Back Home - it outranks every other branch in that Back.
    if (typeof setFromSurprise === 'function') setFromSurprise(false);
    // These two come before the index in Back, and would lead a later page to an old place.
    if (typeof setFromStudies === 'function') setFromStudies(false);
    if (typeof setFromMatthewCh === 'function') setFromMatthewCh(null);
    window.navHandoff.clear('pendingHighlight');
    window.navHandoff.clear('pendingScrollHlKey');
    window.navHandoff.clear('pendingScrollText');
    window.navHandoff.clear('pendingScrollRange');
    setScreen('home');
    setBookId(null);
    setChapterNum(null);
  };
  const goScripturesHome = () => { setScreen('scriptures-home'); setBookId(null); setChapterNum(null); setGenreId(null); };
  const goVolumesHome = () => { setScreen('volumes-home'); };

  // ── Over the page: the place is kept for Back ──
  const goSettings        = () => { _captureOrigin(); setScreen('settings'); };
  const goHistory         = () => { _captureOrigin(); setScreen('history'); };
  const goAbout           = () => { _captureOrigin(); setScreen('about'); };
  const goLibrary         = () => { _captureOrigin(); setScreen('library'); };
  const goProgress        = () => { _captureOrigin(); setScreen('my-progress'); };
  const goReadingPlans    = () => { _captureOrigin(); setScreen('reading-plans'); };
  const goJournalHub      = () => { _captureOrigin(); setScreen('journal-home'); };
  const goNotesIndex      = () => { _captureOrigin(); setScreen('notes-index'); };
  const goLinksIndex      = () => { _captureOrigin(); setScreen('links-index'); };
  const goBookmarksIndex  = () => { _captureOrigin(); setScreen('bookmarks-index'); };
  const goHighlightsIndex = () => { _captureOrigin(); setScreen('highlights-index'); };

  // ── Journal nav (no navOrigin — the journal viewer/editor is its own
  // back-stack, returning via Android-back or the journal header). ─────
  const goJournalViewer = (eid) => { if (eid) { setJournalEntryId(eid); setScreen('journal-viewer'); } };
  const goJournalEditor = (eid) => { if (eid) { setJournalEntryId(eid); setScreen('journal-editor'); } };

  // ── Only the screen ──
  // Nothing happens for a volKey unknown by now, as an old saved state may hold.
  const goColIdx = (volKey) => {
    const c = COL_BY_KEY.get(volKey);
    if (c && c.indexScreen) setScreen(c.indexScreen);
  };
  const goMatthewIdx    = () => { setChapterNum(null); setScreen('matthew-idx'); };
  const goStudiesHome   = () => { setScreen('studies-home'); };
  const goBibleIdx      = () => { setChapterNum(null); setScreen('bible-idx'); };

  return {
    goHome, goScripturesHome, goVolumesHome,
    goSettings, goHistory, goAbout, goLibrary, goProgress, goReadingPlans,
    goJournalHub, goJournalViewer, goJournalEditor,
    goNotesIndex, goLinksIndex, goBookmarksIndex, goHighlightsIndex,
    goColIdx, goMatthewIdx, goStudiesHome, goBibleIdx,
  };
}
