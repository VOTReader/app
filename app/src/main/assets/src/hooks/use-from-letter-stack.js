/* ═══════════════════════════════════════════════════════════════════════
   useFromLetterStack — multi-level tap-through back-stack + "Back to …" pill
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   OWNS:
     - fromLetterStack state    Array<{ sourceScreen, sourceBookId,
                                  sourceChapterNum, sourceLetterId,
                                  sourceStudyId, sourceStudyChapterId,
                                  sourceJournalEntryId,
                                  sourceLetterTitle, sourceVolumeLabel,
                                  destSnapshot, silent }>  — a per-tab
                                  tabField, capped at 50 entries. `silent`
                                  suppresses the PILL only (History pushes
                                  it); back still pops and restores.
     - fromLetterRef            useRefMirror of fromLetterStack — gives
                                  call-time (event-handler) reads of the
                                  current stack without a stale closure
     - pushFromLetter(entry)    append a source-context entry
     - tapThroughBack()         the "Back to …" pill handler — pops the
                                  top and restores its captured screen/IDs
     - the prune useEffect      a CONSISTENCY-ENFORCEMENT effect: when the
                                  user navigates away from a recorded
                                  destination, it evicts the now-stale top
                                  entry. Its only side effect is
                                  setFromLetterStack; it reads nav state
                                  purely to decide whether to mutate its
                                  OWN state. It guards an invariant
                                  intrinsic to what fromLetterStack means
                                  ("the top entry's destSnapshot must match
                                  the current location") — so it belongs
                                  with fromLetterStack, not in App(). It is
                                  NOT a composition-level sink (which would
                                  write to many subsystems); it writes to
                                  exactly one — its own state.
     - backHint                 the computed { title, volumeLabel } the
                                  pill renders, or null
     - backActive               true when a live (destSnapshot-matching)
                                  top entry exists — INCLUDING a `silent`
                                  one. Hardware back keys off THIS, not
                                  backHint, so a History-entered chapter
                                  still unwinds to History with no pill.
     (A page turn that carries the way back along writes the top entry's
      destSnapshot itself, in its one patch: utils/reading-list.js turnPatch.)

   DOES NOT OWN:
     - _navToLinkRef / navigateToLink / the deferred `_navToLinkRef.current
       = …` assignment — those stay in App() (P6j). The dependency runs the
       OTHER way: that deferred body CALLS this hook's pushFromLetter.
     - openInAppLetter / goToLetterFromMatthew — App()-local tap-through
       builders; they call pushFromLetter but are not part of this cluster.
     - handleAndroidBack — reads fromLetterRef + calls setFromLetterStack,
       but stays in App() (P6l). setFromLetterStack is returned for it.
     - the __goHome window bridge — clears the stack via setFromLetterStack;
       stays in App(). setFromLetterStack is returned for it too.
     - the 6 navigation tabFields (screen/bookId/chapterNum/letterId/
       studyId/studyChapterId) — owned by the tabs block (P6k); received
       here as params (values for reads, setters for tapThroughBack's
       source-restore).
     - journalEntryId — a tabField too since W40 (it was an App()-wide
       useState), the 7th tracked position; same param treatment.

   PARAMS:
     tabField — the per-tab field accessor from App()'s tabs block; called
       as tabField('fromLetterStack') to get [state, setter] (the setter is
       identity-stable, cached per-key by App()), and read-only as
       tabField('searchOrigin') (useSearch's) and tabField('navOrigin')
       (App's), so a detour from the top entry's destination does not
       evict it.
     screen, bookId, chapterNum, letterId, studyId, studyChapterId,
       journalEntryId — current navigation position; read by _destMatches /
       the prune effect deps / backHint.
     setScreen, setBookId, setChapterNum, setLetterId, setStudyId,
       setStudyChapterId, setJournalEntryId — navigation setters;
       tapThroughBack calls them to restore the popped entry's captured
       source position.

   RETURNS: { fromLetterStack, setFromLetterStack, pushFromLetter,
              tapThroughBack, fromLetterRef, backHint, backActive, backAt, aside, inPage }

   STORAGE: none directly. fromLetterStack is a tabField, so it rides along
            in the vot-state tab persistence (usePersistedState, P6k+1).

   NAV HAND-OFF: the only touch is `navHandoff.clear('pendingHighlight')`
     inside tapThroughBack — clearing the one-shot slot consumed by
     LetterView, not a handler bridge. See utils/nav-handoff.js.
   ═══════════════════════════════════════════════════════════════════════ */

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
 * share-fn: the note a tap-through left from (a footnote, or a passage's card), handed back to the page it
 * lives on (navHandoff 'reopenFootnote', which useNoteReopen matches against that page's id), or null.
 * A Bible study's chapter is a LetterView page whose letter.id is the CHAPTER's id
 * (BibleStudyChapterView's shim); the entry's sourceLetterId there is only the letter the
 * app had open before, so naming it missed the chapter's own footnote and left the hand-off
 * for that earlier letter, whose footnote of the same number opened the next time it was
 * read (reading-flow hunt, 2026-11-04).
 * @param {any} entry  a fromLetterStack entry
 * @returns {{ page: string, note: import('../ui/components/NoteCard.jsx').NoteItem } | null}
 */
export function reopenFootnoteOf(entry) {
  // sourceFootnote: the number alone, in a tab kept from an earlier version
  const note = entry && (entry.sourceNote || (entry.sourceFootnote != null ? { num: entry.sourceFootnote } : null));
  if (!note) return null;
  const page = entry.sourceScreen === 'bible-study-chapter' ? entry.sourceStudyChapterId
    : entry.sourceScreen === 'matthew-ch' ? 'matthew-' + entry.sourceChapterNum : entry.sourceLetterId;
  return page ? { page, note } : null;
}

/**
 * What stood open over the page an entry left from, open again on Back: the footnote, or the verse's sheet
 * (VerseSheet: its list, as far down as it was; SelectionToolbar hears 'vot:verse-sheet' once the page is there).
 * A link inside one page changed no page, so Back restores none (use-scroll-memory), and once he has read on to another
 * page it restores where he left this one: the place it was followed from is put back here, once (the scroll-restore
 * writer of the scrollTop lease, use-autoscroll.js), and a restore under way gives way to it. So is `leftAt` (use-scroll-memory)
 * where he has turned the pages back onto the one the link stands in: it is the page on screen already.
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
 * Multi-level tap-through back-stack + "Back to …" pill handler. Pushes
 * source contexts onto a per-tab stack (via tabField); the pill on the
 * destination screen pops the top and restores its captured nav state.
 * The prune effect enforces "top entry's destSnapshot matches current
 * location" as an invariant intrinsic to fromLetterStack's meaning.
 *
 * @param {{
 *   tabField: (key: string) => any[],
 *   screen: string,
 *   bookId: string | null,
 *   chapterNum: number | null,
 *   letterId: string | null,
 *   studyId: string | null,
 *   studyChapterId: string | null,
 *   journalEntryId: string | null,
 *   setScreen: (val: any) => void,
 *   setBookId: (val: any) => void,
 *   setChapterNum: (val: any) => void,
 *   setLetterId: (val: any) => void,
 *   setStudyId: (val: any) => void,
 *   setStudyChapterId: (val: any) => void,
 *   setJournalEntryId: (val: any) => void
 * }} args
 * @returns {{
 *   fromLetterStack: any[],
 *   setFromLetterStack: (val: any) => void,
 *   pushFromLetter: (entry: any) => void,
 *   tapThroughBack: () => void,
 *   fromLetterRef: { current: any[] },
 *   backHint: any,
 *   backActive: boolean,
 *   inPage: number,
 *   backAt: (place: any, top?: any) => { backHint: any, backActive: boolean },
 *   aside: boolean | null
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
  // Mirror so call-time reads (tapThroughBack, App()'s handleAndroidBack)
  // always see the current stack — tabField setters run their updater fns
  // async, so a stale closure would pop the wrong entry.
  const fromLetterRef = useRefMirror(fromLetterStack);

  // midway: he left the page in the middle of reading it, or it was only looked at itself (aside, below) and he followed a
  // link in it. A chapter he picked himself at its end (its title's list) is his next to read.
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

  // Tap-through "Back to …" pill handler: pops the top of the from-letter
  // stack and restores the captured screen + IDs. tabField setters run
  // their updater fns ASYNC, so we read the current stack from its ref
  // (fromLetterRef) and call setFromLetterStack with a plain value.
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

  // destSnapshot uses BOTH null (push paths explicitly null out unused
  // fields) and undefined (legacy entries without a recorded field), and
  // both should mean "don't care about this field". Loose-equal nullish
  // check (`!= null`) catches both — strict `=== undefined` missed the
  // null case and matched against stale state, so the single-shot back
  // pill was being silently pruned in the primary cross-screen flow
  // (Notes index → Bible/Study → expected "Back to My Notes" pill).
  // (Old persisted tabs have no journalEntryId: the same don't-care covers them.)
  const here = { screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId };
  const _matchesAt = (dest, at) => !dest || dest.screen === at.screen && Object.keys(here).every((k) => dest[k] == null || dest[k] === at[k]);
  const _destMatches = (dest) => _matchesAt(dest, here);

  // A detour opened FROM the top entry's destination keeps the entry (the
  // hub's seam walk, F5, 2026-10-22). Scripture Web's "Open in reader" landed
  // Genesis 3:19; Search from there evicted the web's entry the moment Search
  // opened, the entries under it went the same way render by render, and Back
  // from Genesis 3 climbed the chapter list to Home. The letter's own entry
  // (Answers > Punishment) had already gone when its footnote opened the web.
  // A detour holds its own way back: Search's searchOrigin (use-search.js),
  // and navOrigin with its returnOrigin chain for the web, the audio library
  // and the rest (goNavOrigin). While one of them names the destination the
  // reader is still on the way back there, so the prune waits, and the return
  // makes the entry live again (pill and Back both). It is not live meanwhile:
  // Back inside the detour is the detour's own.
  const [searchOrigin] = tabField('searchOrigin');
  const [navOrigin] = tabField('navOrigin');
  // Does Back lead from this place to dest? It is dest itself, dest being written in (Save and Back both return to the entry),
  // or a letter, study or part under dest, a contents page opened from Search or by a link.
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

  // (See JSDoc above the export for hook contract.)
  // Prune stale tap-through entries. When the user leaves a recorded
  // destination by another door (an index, Home, a chapter picked from the
  // grid), pop the entry so the pill doesn't reappear if they happen to land
  // back on the dest later, and so Android-back doesn't trigger a confusing
  // jump. A page turn is no such door: it moves the entry itself.
  React.useEffect(() => {
    if (fromLetterStack.length === 0) return;
    const top = fromLetterStack[fromLetterStack.length - 1];
    if (!top.destSnapshot) return;
    if (!_destMatches(top.destSnapshot) && !_detourFrom(top.destSnapshot)) {
      setFromLetterStack((prev) => prev.slice(0, -1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- _destMatches and _detourFrom are local helpers that close over screen/bookId/chapterNum/letterId/studyId/studyChapterId/journalEntryId and searchOrigin — all already in deps — so each re-fire gets fresh helpers. setFromLetterStack is a useState setter from useTabs (identity-stable). Adding either would either re-fire the effect on every render or no-op.
  }, [screen, bookId, chapterNum, letterId, studyId, studyChapterId, journalEntryId, searchOrigin, navOrigin, fromLetterStack]);

  // Top-of-stack back-hint — shows above the hero on tap-through destinations
  // so the user knows where Android back will return.
  // If the entry has a destSnapshot (recorded at push time), the pill is
  // suppressed when the current state has diverged from that destination —
  // the pill goes with the reader's page turns and nowhere else. Legacy entries without a
  // destSnapshot show the pill unconditionally (preserves the existing
  // letter→letter tap-through multi-level back behavior).
  const _top = fromLetterStack[fromLetterStack.length - 1];
  // A result Search opened after it (searched, use-search.js) goes back to the results first, also where it is on this very page.
  const _liveTop = _top && !(fromSearch && _top.searched) && (!_top.destSnapshot || _destMatches(_top.destSnapshot)) ? _top : null;
  // A `silent` entry (History pushes them — the owner does NOT want a pill on
  // links tapped there) is still a live back target: back must return to
  // History. So the PILL is suppressed here while backActive stays true, and
  // hardware back keys off backActive.
  /** What the pill says for a live entry (turned: on a page turned to since, utils/reading-list.js wayAfterTurn). @param {any} e */
  const _hintOf = (e) => (e && !e.silent ? { title: e.sourceLetterTitle || "previous", volumeLabel: e.sourceVolumeLabel || null, ...(e.turned ? { turned: true } : null) } : null);
  const backHint = _hintOf(_liveTop);
  const backActive = !!_liveTop;
  // A link to another place of the same page opens none, yet it has a Back, and the browser's needs an entry for it
  // (use-history-sync): how deep it stands in the stack, so that one after another counts too; 0 where a page was opened.
  const to = _liveTop && _liveTop.destSnapshot;
  const inPage = to && Object.keys(to).every((k) => to[k] == null || to[k] === _liveTop['source' + k[0].toUpperCase() + k.slice(1)]) ? fromLetterStack.length : 0;
  // A page a link opened from the middle of another, not turned from since: a look at something in the page he is reading.
  // Turned from (landed: also back on it), it is the page he reads: Continue went on with the one he had glanced at.
  const look = _liveTop && _liveTop.midway && !_liveTop.landed ? _liveTop : null;
  // A look that lasts is reading: after three minutes on it, the app on the screen, it is the page he is on, and
  // Continue goes on with it, not with the page he left (back on that page, with that one again).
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
