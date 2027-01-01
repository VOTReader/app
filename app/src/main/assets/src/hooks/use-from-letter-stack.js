/* useFromLetterStack: the way back from a link, and the "Back to …" pill. In bundle-b.

   - fromLetterStack: a tab field (so it is saved with the tab), at most 50 entries: { sourceScreen, sourceBookId,
   sourceChapterNum, sourceLetterId, sourceStudyId, sourceStudyChapterId, sourceJournalEntryId, sourceLetterTitle,
   sourceVolumeLabel, destSnapshot, silent }. `silent` hides the pill only; Back still returns (the History pushes
   those).
   - pushFromLetter(entry) adds one; tapThroughBack(), the pill, takes the top one and goes back to its place.
   - the prune effect: the top entry's destSnapshot must be where the reader is. Once they have gone elsewhere, the
   entry goes. Its only write is this stack.
   - backHint { title, volumeLabel } for the pill, or null. backActive: is there a live entry, a silent one too? The
   phone's Back goes by this.
   A page turn that takes the way back along writes the entry's destSnapshot itself (utils/reading-list.js turnPatch).

   App's own handlers (handleAndroidBack, __goHome, openInAppLetter, goToLetterFromMatthew) use pushFromLetter,
   fromLetterRef and setFromLetterStack from here. */

import { useRefMirror } from './use-ref-mirror.js';
import { noteOwnBack } from './use-history-sync.js';
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';
import { anchorAfterBack, getScrollKey, scrollKeyForTabWith, sheetOfPage } from '../utils/scroll-key.js';
import { announceLanding, announcePlaced, atTextEnd, captureAnchor, placeTarget } from '../utils/scroll-place.js';
import { readingPlaceKey } from '../utils/search-visit.js';
import { openingUp } from '../utils/opening.js';
import { markedWordsDrawn } from '../renderer/mark-keys.js';

/** How long a page a link opened is only looked at (the app on the screen). */
const LOOK_MS = 180000;

const column = () => (typeof __scrollEl === 'undefined' ? null : /** @type {any} */ (__scrollEl));

/** Is the page on the screen a page being read whose last line he has not come to? Asked as a link in it is followed. @param {any} place */
function midPage(place) {
  const col = column();
  return !!col && !!readingPlaceKey(place) && !atTextEnd(col, col.scrollTop);
}

/**
 * The note a link left from (a footnote, or a passage's card), for the page it is on (navHandoff 'reopenFootnote',
 * useNoteReopen), or null. In a Bible study the page's id is the CHAPTER's: sourceLetterId there is only the letter the
 * app had open before.
 * @param {any} entry  a fromLetterStack entry
 * @returns {{ page: string, note: import('../ui/components/NoteCard.jsx').NoteItem } | null}
 */
export function reopenFootnoteOf(entry) {
  // sourceFootnote: the number alone, in a tab kept from an earlier version
  const note = entry && (entry.sourceNote || (entry.sourceFootnote != null ? { num: entry.sourceFootnote } : null));
  if (!note) return null;
  const page = entry.sourceScreen === 'bible-study-chapter' ? entry.sourceStudyChapterId
    : entry.sourceScreen === 'matthew-ch' ? 'matthew-' + entry.sourceChapterNum
      : entry.sourceScreen === 'bible-ch' ? entry.sourceBookId + '-' + entry.sourceChapterNum : entry.sourceLetterId;
  return page ? { page, note } : null;
}

/**
 * What stood open over the page is open again on Back: the footnote, or the verse's sheet with its list where it was
 * ('vot:verse-sheet'). A link within one page changes no page, and once the reader has read on, a restore would go
 * elsewhere: so the place it was followed from is put back here, once (the scroll-restore writer of the scrollTop
 * lease, use-autoscroll.js). So is `leftAt`, where the page is on the screen already.
 * @param {any} entry  the fromLetterStack entry Back takes
 */
export function reopenFrom(entry) {
  const note = reopenFootnoteOf(entry);
  if (note) window.navHandoff.set('reopenFootnote', note);
  if (entry.sourceSheet) setTimeout(() => window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: entry.sourceSheet })), 0);
  const [key, left] = entry.turned && entry.leftAt || [];
  const place = entry.sourcePlace || (key && key === scrollKeyForTabWith(entry.destSnapshot, COL_BY_LETTER_SC) ? left : null);
  if (place) setTimeout(() => {
    const el = column();
    if (!el) return;
    announceLanding(el);
    el.scrollTop = placeTarget(el, place).y;
    announcePlaced(el);
  }, 0);
  if (note) setTimeout(() => window.dispatchEvent(new Event('vot:note-back')), 0);
}

/**
 * The way back (see above).
 * @param {{
 * tabField: (key: string) => any[],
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
 * setJournalEntryId: (val: any) => void
 * }} args
 * @returns {{
 * fromLetterStack: any[],
 * setFromLetterStack: (val: any) => void,
 * pushFromLetter: (entry: any) => void,
 * tapThroughBack: () => void,
 * fromLetterRef: { current: any[] },
 * backHint: any,
 * backActive: boolean,
 * inPage: number,
 * backAt: (place: any, top?: any) => { backHint: any, backActive: boolean },
 * aside: boolean | null
 * }}  aside: null for a page he opened himself, true while the page a link opened is only looked at, false once that has lasted
 */
export function useFromLetterStack({
  tabField,
  screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId,
  setScreen, setBookId, setChapterNum, setLetterId, setStudyId, setStudyChapterId, setJournalEntryId,
}) {
  // Multi-level tap-through back-stack — a per-tab tabField so each tab
  // unwinds its own A → B → C tap-through chain independently.
  const [fromLetterStack, setFromLetterStack] = tabField('fromLetterStack');
  const [, setSurpriseAnchor] = tabField('surpriseAnchor');
  const [places] = tabField('scrollPositions');
  const [fromSearch] = tabField('fromSearch');
  // For handlers, which would otherwise take the wrong entry from an old closure.
  const fromLetterRef = useRefMirror(fromLetterStack);

  // midway: the page was left in the middle of reading, or was itself only a look (aside, below). A chapter picked at
  // its end is the next to read.
  const pushFromLetter = ({ picked, ...pushed }) => {
    const entry = aside && !picked || midPage(here) ? { ...pushed, midway: true } : pushed;
    // A link to a passage of the page he is on opens nothing, and only an opened page scrolls to its mark: asked for here.
    if (pushed.destSnapshot && _matchesAt(pushed.destSnapshot, here)) {
      const el = column();
      // The app opened by a link to the page he had open: that page is not back at his line yet, which the tab has kept.
      if (openingUp()) entry.sourcePlace = places && places[getScrollKey(screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, null, COL_BY_LETTER_SC)];
      else if (el && !(pushed.destSnapshot.chapterNum && sheetOfPage(pushed))) entry.sourcePlace = { y: el.scrollTop, ...captureAnchor(el) };
      markedWordsDrawn();
    }
    setFromLetterStack((prev) => { var next = [...prev, entry]; return next.length > 50 ? next.slice(-50) : next; });
  };

  // The stack from its ref, and the new one as a plain value: a tabField setter runs its function later.
  const tapThroughBack = () => {
    const stack = fromLetterRef.current;
    if (!stack || stack.length === 0) return;
    noteOwnBack();
    const popped = stack[stack.length - 1];
    setFromLetterStack(stack.slice(0, -1));
    window.navHandoff.clear('pendingHighlight');
    setSurpriseAnchor((a) => anchorAfterBack(a, popped));
    if (popped.sourceBookId !== undefined) setBookId(popped.sourceBookId);
    if (popped.sourceChapterNum !== undefined) setChapterNum(popped.sourceChapterNum);
    if (popped.sourceLetterId !== undefined) setLetterId(popped.sourceLetterId);
    if (popped.sourceStudyId !== undefined) setStudyId(popped.sourceStudyId);
    if (popped.sourceStudyChapterId !== undefined) setStudyChapterId(popped.sourceStudyChapterId);
    if (popped.sourceJournalEntryId !== undefined) setJournalEntryId(popped.sourceJournalEntryId);
    reopenFrom(popped);
    if (popped.sourceScreen) setScreen(popped.sourceScreen);
  };

  // In a destSnapshot null and undefined both mean "any", hence `!= null`.
  const here = { screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId };
  const _matchesAt = (dest, at) => !dest || dest.screen === at.screen && Object.keys(here).every((k) => dest[k] == null || dest[k] === at[k]);
  const _destMatches = (dest) => _matchesAt(dest, here);

  // A detour from the destination keeps the entry: Search (searchOrigin), and the web, the audio library and the rest
  // (navOrigin with its returnOrigin), each of which has its own way back. Meanwhile the entry is not live; the return
  // makes it so again.
  const [searchOrigin] = tabField('searchOrigin');
  const [navOrigin] = tabField('navOrigin');
  // Does Back lead from here to dest? It is dest, or dest being written in, or something under it, or a contents page
  // opened from Search or by a link.
  const _leadsTo = (dest, at) => {
    if (_matchesAt(dest, at.screen === 'journal-editor' ? { ...at, screen: 'journal-viewer' } : at)) return true;
    const col = COL_BY_LETTER_SC.get(at.screen);
    return col ? col.indexScreen === dest.screen
      : dest.screen === 'answers-home' ? /^answers-/.test(at.screen)   // a group, Saved answers, Charts and videos
      : /^bible-study-/.test(at.screen) && (dest.screen === 'studies-home' || dest.screen === 'bible-study-index' && dest.studyId === at.studyId);
  };
  const _detourFrom = (dest) => {
    if (_leadsTo(dest, { screen, studyId, journalEntryId }) || searchOrigin && _leadsTo(dest, searchOrigin)) return true;
    for (let o = navOrigin, n = 0; o && n < 8; o = o.returnOrigin, n++) if (_leadsTo(dest, o)) return true;
    return false;
  };

  // Gone by another door (an index, Home, a chapter's tile): the entry goes, or Back would jump there later. A page
  // turn is none.
  React.useEffect(() => {
    if (fromLetterStack.length === 0) return;
    const top = fromLetterStack[fromLetterStack.length - 1];
    if (!top.destSnapshot) return;
    if (!_destMatches(top.destSnapshot) && !_detourFrom(top.destSnapshot)) {
      setFromLetterStack((prev) => prev.slice(0, -1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- _destMatches and _detourFrom are local helpers that close over screen/bookId/chapterNum/letterId/studyId/studyChapterId/journalEntryId and searchOrigin — all already in deps — so each re-fire gets fresh helpers. setFromLetterStack is a useState setter from useTabs (identity-stable). Adding either would either re-fire the effect on every render or no-op.
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, searchOrigin, navOrigin, fromLetterStack]);

  // The pill only while the reader is where the entry led. An old entry without a destSnapshot always shows it.
  const _top = fromLetterStack[fromLetterStack.length - 1];
  // A result Search opened after it (searched, use-search.js) goes back to the results first, also where it is on this very page.
  const _liveTop = _top && !(fromSearch && _top.searched) && (!_top.destSnapshot || _destMatches(_top.destSnapshot)) ? _top : null;
  // A `silent` one shows no pill and is still live.
  /** What the pill says for a live entry (turned: on a page turned to since, utils/reading-list.js wayAfterTurn). @param {any} e */
  const _hintOf = (e) => (e && !e.silent ? { title: e.sourceLetterTitle || "previous", volumeLabel: e.sourceVolumeLabel || null, ...(e.turned ? { turned: true } : null) } : null);
  const backHint = _hintOf(_liveTop);
  const backActive = !!_liveTop;
  // A link within the page opens none, yet has a Back, and the browser's needs an entry for it (use-history-sync): how
  // deep it stands, 0 where a page was opened.
  const to = _liveTop && _liveTop.destSnapshot;
  const inPage = to && Object.keys(to).every((k) => to[k] == null || to[k] === _liveTop['source' + k[0].toUpperCase() + k.slice(1)]) ? fromLetterStack.length : 0;
  // A page opened by a link from the middle of another, and not turned from: a look. Turned from (landed), it is the
  // page being read.
  const look = _liveTop && _liveTop.midway && !_liveTop.landed ? _liveTop : null;
  // A look that lasts three minutes is reading: Continue goes on with it.
  const [readOn, setReadOn] = React.useState(/** @type {any[]} */ ([]));   // one for each of the app's tabs that has such a page, and more
  React.useEffect(() => {
    if (!look || readOn.includes(look)) return undefined;
    let left = LOOK_MS / 5000;
    const clock = setInterval(() => { if (document.visibilityState !== 'hidden' && --left <= 0) { clearInterval(clock); setReadOn((was) => [...was, look]); } }, 5000);
    return () => clearInterval(clock);
  }, [look, readOn]);
  const aside = look && !readOn.includes(look);
  // TABS3: the same two for ANOTHER place of this tab (a swipe neighbour, drawn as it will be): top is the entry as
  // the turn there would hand it on.
  /** @param {any} place @param {any} [top] @returns {{ backHint: any, backActive: boolean }} */
  const backAt = (place, top = fromLetterStack[fromLetterStack.length - 1] || null) => {
    const live = top && _matchesAt(top.destSnapshot, { ...here, ...place }) ? top : null;
    return { backHint: _hintOf(live), backActive: !!live };
  };

  return {
    fromLetterStack, setFromLetterStack, pushFromLetter,
    tapThroughBack, fromLetterRef, backHint, backActive, backAt, aside, inPage,
  };
}
