/* useNavigateToLink: the one way to jump to any place in the app: the link sheet, every row of the Library, a
   bookmark's "Open". It turns an endpoint into a screen, records the way back (pushFromLetter) and leaves the mark to
   scroll to in navHandoff's 'pendingScrollHlKey', which use-dom-annotation-sync takes. In bundle-b.

   DO NOT COLLAPSE the three parts:
   1. `_navToLinkRef`, a ref;
   2. `navigateToLink = useCallback(shell, [])`, which only calls what the ref holds, so its identity never changes;
   3. the body, put into the ref at EVERY render, so that it sees this render's values.
   With the body in a useCallback its identity would change at every render, and every consumer's effects would run
   again.

   The footnotes' and Matthew's own links (openInAppLetter, goToLetterFromMatthew) do not come here.

   The place now (screen … journalEntryId) goes into the way back; with activeTabIdx and tabCount it also tells whether
   the reader has moved on while a jump waited for its corpus: then the jump is dropped. use-tab-actions.js calls
   noteTabAction for the same. */

import { StateStore } from '../stores/state-store.js';
import { showToast } from '../utils/toast.js';
import { noteLoading, noteDone, noteGaveUp } from '../utils/wait-notice.js';
import { COL_BY_LETTER_SC, findEntryContext } from '../data/scripture-resolution.js';
import { pageKeyOf } from '../utils/hl-keys.js';

/* sweep v059: what a Bible jump says when its corpus cannot load. */
const BIBLE_LOAD_FAILED_MSG = 'Couldn’t load the Bible. Check your connection, then tap again.';

/**
 * The verses a Bible or Matthew endpoint lands on: every one of a range lights, and the page scrolls to the first. At
 * most 176, the longest chapter. The words somebody picked and sent come along, and the Bible they are of, in which the
 * chapter is then shown (use-shared-passage-link.js).
 * @param {{ verse?: number|null, verseEnd?: number|null, sent?: any }} endpoint
 * @returns {{ type: 'verse', verses: number[], sent?: any, edition?: string, over?: string } | null}
 */
export function verseAnchorFor(endpoint) {
  if (!endpoint || endpoint.verse == null) return null;
  const start = endpoint.verse;
  const end = (typeof endpoint.verseEnd === 'number' && endpoint.verseEnd > start)
    ? Math.min(endpoint.verseEnd, start + 175)
    : start;
  const verses = [];
  for (let v = start; v <= end; v++) verses.push(v);
  if (!endpoint.sent) return { type: 'verse', verses };
  const { settings } = StateStore.get() || {};
  return { type: 'verse', verses, sent: endpoint.sent, edition: endpoint.sent.ed, over: (settings && settings.translation) || 'nkjv' };
}

/* These need the `screen` that findEntryContext gives. */
const _NEEDS_SCREEN = { letter: 1, wtlb: 1, blessed: 1, 'holy-days': 1 };

/* Tabs have no id, and closing the only one puts a fresh Home in its place: so a jump that waits runs only when no tab
   action ran since the tap. */
let _navLinkTabActions = 0;
export function noteTabAction() { _navLinkTabActions++; }
/** @returns {number} */
export function tabActionCount() { return _navLinkTabActions; }

/**
 * The stable function (see above).
 * @param {{
 * closeLinkSidebar: () => void,
 * pushFromLetter: (entry: any) => void,
 * screen: string,
 * bookId: string | null,
 * chapterNum: number | null,
 * letterId: string | null,
 * studyId: string | null,
 * studyChapterId: string | null,
 * journalEntryId: string | null,
 * setScreen: (val: any) => void,
 * setBookId: (val: any) => void,
 * setChapterNum: (val: any) => void,
 * setLetterId: (val: any) => void,
 * setStudyId: (val: any) => void,
 * setStudyChapterId: (val: any) => void,
 * setSurpriseAnchor: (val: any) => void,
 * setJournalEntryId: (val: any) => void,
 * setShowStudy: (val: any) => void,
 * activeTabIdx?: number,
 * tabCount?: number,
 * isAside?: () => boolean
 * }} args isAside: the click is one for a new tab (use-new-tab-click)
 * @returns {{ navigateToLink: (endpoint: any, meta?: any) => void }}
 */
export function useNavigateToLink({
  closeLinkSidebar, pushFromLetter,
  screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
  setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId,
  setSurpriseAnchor, setJournalEntryId, setShowStudy, activeTabIdx, tabCount, isAside,
}) {
  // Counts moves and not where they end: a switch away and back is a move. In the render, as useRefMirror does it.
  const _place = [activeTabIdx, tabCount, screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId];
  const _movesRef = React.useRef({ last: _place, count: 0 });
  const _mv = _movesRef.current;
  if (_place.some((v, i) => v !== _mv.last[i])) { _mv.last = _place; _mv.count++; }
  // Part 1 + 2 of the pattern (see header). The shell has [] deps — stable
  // for the component's lifetime.
  const _navToLinkRef = React.useRef(null);
  const navigateToLink = React.useCallback((endpoint, meta) => {
    if (_navToLinkRef.current) _navToLinkRef.current(endpoint, meta);
  }, []);

  // Part 3. `meta` may name the title for the way back. destSnapshot says where this jump goes, so that the "Back to …"
  // can go once the reader has moved on.
  _navToLinkRef.current = (endpoint, meta) => {
    // Without the letters there is no screen for it, and no branch would match: load them, say so, and finish the jump
    // when they are here, if the reader has not moved. A screen the app no longer has counts as none.
    if (endpoint && _NEEDS_SCREEN[endpoint.type] && !COL_BY_LETTER_SC.has(endpoint.screen)) {
      const id = endpoint.letterId || endpoint.entryId;
      const load = typeof window.__loadVotCorpus === 'function' ? window.__loadVotCorpus : null;
      if (!load || !id) { noteGaveUp('Couldn’t open that link.'); return; }
      let what = 'the letters';
      noteLoading('Loading the letters…');
      const movesAtTap = _movesRef.current.count;
      const tabActionsAtTap = _navLinkTabActions;
      Promise.resolve(load()).then(function () {
        // a chapter of a Bible study has a letter's key and is no letter: its studies too
        if (endpoint.type !== 'letter' || !window.loadBibleStudies || findEntryContext(id, 'letter')) return;
        what = 'the study';
        noteLoading('Loading the study…');
        return window.loadBibleStudies().then(function (/** @type {any} */ ok) { if (!ok) throw ok; });
      }).then(function () {
        if (_movesRef.current.count !== movesAtTap || _navLinkTabActions !== tabActionsAtTap) { noteDone(); return; }
        const ctx = findEntryContext(id, endpoint.type);
        if (!ctx || !ctx.screen) { noteGaveUp('That place is no longer in the app.'); return; }
        noteDone();
        navigateToLink(Object.assign({}, endpoint, { screen: ctx.screen, letterId: ctx.id }, ctx.studyId && { type: ctx.kind, studyId: ctx.studyId, studyChapterId: ctx.studyChapterId }), meta);
      }).catch(function () {
        noteGaveUp('Couldn’t load ' + what + '. Check your connection, then tap again.');
      });
      return;
    }
    if (window.__studyPlace) endpoint = window.__studyPlace(endpoint);   // a study's passage that has another key now
    closeLinkSidebar();
    // The mark a Library row stands for, without its ":<start>-<end>": the page opens at it. A page's own key names no
    // place in it: that opens as any page does.
    const markKey = endpoint && endpoint.key ? String(endpoint.key).replace(/:\d+-\d+$/, '') : null;
    const scrollKey = markKey === pageKeyOf(markKey || '') ? null : markKey;
    // Where this goes, for the way back's hint and its pruning (useFromLetterStack). BOOKS is lazy, and naming it bare
    // would throw.
    const _BOOKS = (typeof BOOKS !== 'undefined') ? BOOKS : null;
    const kind = endpoint.type;
    const toMatthew = kind === 'study' || (kind === 'bible' && endpoint.bookId === 'matthew');
    const toBible = kind === 'bible' && endpoint.bookId && !toMatthew;
    const toStudy = kind === 'study-letter' && endpoint.studyId && endpoint.studyChapterId;
    const toJournal = kind === 'journal' && endpoint.entryId;
    let destSnapshot = null;
    const destAt = (/** @type {any} */ place) => ({ bookId: null, chapterNum: null, letterId: null, studyId: null, studyChapterId: null, ...place });
    // From the endpoint alone: the corpus is not needed for it. matthew-ch has its own branch.
    if (toBible) {
      destSnapshot = destAt({ screen: 'bible-ch', bookId: endpoint.bookId, chapterNum: endpoint.chapter });
    } else if (toMatthew) {
      destSnapshot = destAt({ screen: 'matthew-ch', bookId: 'matthew', chapterNum: endpoint.chapter });
    } else if (toStudy) {
      destSnapshot = destAt({ screen: 'bible-study-chapter', studyId: endpoint.studyId, studyChapterId: endpoint.studyChapterId });
    } else if (toJournal) {
      // An entry is named by journalEntryId, and the jump below sets letterId to null: taken for a letter, the way back
      // would be pruned at once.
      destSnapshot = destAt({ screen: 'journal-viewer', journalEntryId: endpoint.entryId });
    } else if (endpoint.screen) {
      destSnapshot = destAt({ screen: endpoint.screen, letterId: endpoint.letterId || endpoint.entryId || null, studyId: endpoint.studyId || null });
    }
    const backEntry = {
      sourceScreen: screen, sourceLetterId: letterId,
      sourceBookId: bookId, sourceChapterNum: chapterNum,
      sourceStudyId: studyId, sourceStudyChapterId: studyChapterId,
      sourceJournalEntryId: journalEntryId,
      sourceLetterTitle: (meta && meta.sourceLetterTitle) || null,
      sourceVolumeLabel: (meta && meta.sourceVolumeLabel) || null,
      sourceNote: (meta && meta.sourceNote) || null,   // the note its "Read chapter" was tapped in: Back opens it again
      // `silent` suppresses the pill but not the back target — History links
      // are the one pill-less path (agent design; see useFromLetterStack).
      silent: !!(meta && meta.silent),
      ...(meta && meta.midway ? { midway: true } : null),   // a look, wherever it was opened (use-from-letter-stack, aside)
      ...(meta && meta.picked ? { picked: true } : null),   // a chapter picked in the title's list
      ...(meta && meta.resume ? { resume: true } : null),   // a page he comes back to (use-scroll-memory.js)
      sourceSheet: (meta && meta.sourceSheet) || null,   // the verse's sheet it was opened from: Back opens it again
      destSnapshot: destSnapshot
    };
    if (toBible) {
      // The corpus may not be here yet, straight after a cold start: go now, or as soon as it is.
      const goBible = () => {
        window.navHandoff.set('pendingScrollHlKey', scrollKey);
        window.navHandoff.set('pendingScrollText', endpoint.text || null);
        pushFromLetter(backEntry);
        setBookId(endpoint.bookId);
        setChapterNum(endpoint.chapter);
        setScreen('bible-ch');
        setSurpriseAnchor(verseAnchorFor(endpoint));
      };
      // A new tab's page asks for the Bible itself once it is seen: to wait here would open it in this tab after all.
      if (_BOOKS ? _BOOKS[endpoint.bookId] : isAside && isAside()) {
        goBible();
      } else if (typeof window.__loadBibleCorpus === 'function') {
        // The way back, the mark and the jump all wait: pushed at the tap, the way back would be pruned before the page
        // opens. And the setters write into the tab that is active then, so only when nothing moved.
        const movesAtTap = _movesRef.current.count;
        const tabActionsAtTap = _navLinkTabActions;
        window.__loadBibleCorpus().then(function () {
          // Re-check post-load: a real endpoint resolves; a stale/bogus bookId
          // no-ops with a trace rather than opening an empty chapter.
          if (!(typeof BOOKS !== 'undefined' && BOOKS && BOOKS[endpoint.bookId])) {
            console.warn('navigateToLink: no such book', endpoint.bookId);
          } else if (_movesRef.current.count !== movesAtTap || _navLinkTabActions !== tabActionsAtTap) {
            console.info('navigateToLink: the reader moved on while the Bible loaded; jump dropped', endpoint.bookId);
          } else {
            goBible();
          }
        }).catch(function (e) {
          // The sheet closed at the tap, and nothing opens: say why.
          console.warn('navigateToLink: bible corpus load failed', e);
          showToast({ id: 'vot-toast-bible-load', className: 'vot-toast', text: BIBLE_LOAD_FAILED_MSG, durationMs: 5000, ariaLive: 'assertive' });
        });
      }
      return;
    }
    window.navHandoff.set('pendingScrollHlKey', scrollKey);
    window.navHandoff.set('pendingScrollText', endpoint.text || null);
    if (meta && meta.lit) {   // a link's end: its words are shown (a verse has its own mark)
      window.navHandoff.set('pendingScrollFlash', scrollKey);
      window.navHandoff.set('pendingScrollAt', endpoint.text || endpoint.verse ? endpoint.start : -1);
    }
    pushFromLetter(backEntry);
    if (toMatthew) {
      // MATTHEW is lazy too; the route draws itself once it is here.
      if (typeof window.__loadMatthewCorpus === 'function') window.__loadMatthewCorpus();
      setBookId('matthew');
      setChapterNum(endpoint.chapter);
      setScreen('matthew-ch');
      setSurpriseAnchor(verseAnchorFor(endpoint));
      if (/-[sv]\d+$/.test(scrollKey || '')) setShowStudy(true);   // a mark on a study note: its words may be off the page
    } else if (toStudy) {
      setBookId(null); setChapterNum(null); setLetterId(null);
      setStudyId(endpoint.studyId);
      setStudyChapterId(endpoint.studyChapterId);
      setScreen('bible-study-chapter');
    } else if (toJournal) {
      // Journal entries live on a separate journalEntryId state, not on
      // letterId — route through the dedicated setter so the viewer can
      // resolve the entry.
      setBookId(null); setChapterNum(null);
      setStudyId(null); setStudyChapterId(null);
      setLetterId(null);
      setJournalEntryId(endpoint.entryId);
      setScreen('journal-viewer');
    } else if (endpoint.screen) {
      setBookId(null); setChapterNum(null);
      setStudyId(endpoint.studyId || null); setStudyChapterId(null);   // a study's own contents page (utils/study-links.js)
      if (endpoint.letterId) setLetterId(endpoint.letterId);
      else if (endpoint.entryId) setLetterId(endpoint.entryId);
      // An endpoint that names its landing sets it, null too, so that an earlier one does not land again. One without
      // the field leaves the tab's.
      if ('surpriseAnchor' in endpoint) setSurpriseAnchor(endpoint.surpriseAnchor);
      setScreen(endpoint.screen);
    }
  };

  return { navigateToLink };
}
