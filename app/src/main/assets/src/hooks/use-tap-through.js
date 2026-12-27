/* ═══════════════════════════════════════════════════════════════════════
   useTapThrough: a text opened from inside another text
   ═══════════════════════════════════════════════════════════════════════
     goToLetterFromMatthew(vol, letter, excerpt)
                 the Matthew study's letter cards. The chapter is marked
                 (setFromMatthewCh), and Back returns to it.
     openInAppLetter(target, meta)
                 a link in a letter's note. The place it was tapped goes on the
                 tap-through stack (pushFromLetter), so A > B > C unwinds.

   Both find the text through resolveVotLetter, hand the words to light up to
   the page that opens (navHandoff 'pendingHighlight'), and go to a study's
   chapter or to a letter. Where Continue reading stands is not theirs:
   useReadingPositionNav keeps it.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Inbound tap-through openers. Two entry points; same downstream shape.
 * The source context is captured into pushFromLetter so multi-level
 * tap-throughs unwind correctly (A → B → C → back → B → back → A).
 *
 * @param {{
 *   screen: string,
 *   bookId: string | null,
 *   chapterNum: number | null,
 *   letterId: string | null,
 *   studyId: string | null,
 *   studyChapterId: string | null,
 *   pushFromLetter: (entry: any) => void,
 *   setScreen: (v: any) => void,
 *   setLetterId: (v: any) => void,
 *   setStudyId: (v: any) => void,
 *   setStudyChapterId: (v: any) => void,
 *   setFromMatthewCh: (v: any) => void,
 *   fromMatthewCh?: { chapterNum: number | null } | null
 * }} args
 * @returns {{
 *   goToLetterFromMatthew: (vol: string, letter: string, excerpt?: string) => void,
 *   openInAppLetter: (target: any, meta?: any) => void
 * }}
 */
import { resolveVotLetter } from '../data/letter-linking.js';

/** Where a tap-through lands, as the prune effect and _destMatches compare it. @param {any} dest */
function destSnapshotOf(dest) {
  return dest.isStudy
    ? { screen: 'bible-study-chapter', bookId: null, chapterNum: null, letterId: null, studyId: dest.studyId, studyChapterId: dest.studyChapterId }
    : { screen: dest.screen, bookId: null, chapterNum: null, letterId: dest.id, studyId: null, studyChapterId: null };
}

export function useTapThrough({
  screen, bookId, chapterNum, letterId, studyId, studyChapterId,
  pushFromLetter,
  setScreen, setLetterId, setStudyId, setStudyChapterId,
  setFromMatthewCh,
  fromMatthewCh = null,
}) {
  // The breadcrumb a Matthew card leaves (fromMatthewCh) says "this letter was
  // opened from Matthew N", and Back from a letter honours it before Studies,
  // Search and the index. Once the reader is on Matthew again it is spent: Back
  // from the card's letter (the pill or hardware Back) returned there and left it
  // set, so a later Back from an unrelated letter went to Matthew (reading-flow
  // hunt, 2026-11-04). The jumps that set it leave Matthew in the same tick.
  React.useEffect(() => {
    if (screen === 'matthew-ch' && fromMatthewCh) setFromMatthewCh(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setFromMatthewCh is a tabField setter (identity-stable)
  }, [screen, fromMatthewCh]);

  /* The jump itself. NAV2: only a LetterView / WtlbEntryView destination consumes pendingHighlight. A study chapter
     (bible-study-chapter) has no reader, so the slot would LINGER there and a later letter with a colliding id would
     pulse a stale highlight: it is cleared instead. */
  const openText = (/** @type {any} */ dest, /** @type {string | null | undefined} */ excerpt) => {
    if (excerpt && !dest.isStudy) {
      window.navHandoff.set('pendingHighlight', { excerpt: excerpt, letterId: dest.id });
    } else {
      window.navHandoff.clear('pendingHighlight');
    }
    if (dest.isStudy) {
      setStudyId(dest.studyId);
      setStudyChapterId(dest.studyChapterId);
    } else {
      setLetterId(dest.id);
    }
    setScreen(dest.screen);
  };

  const goToLetterFromMatthew = (vol, letter, excerpt) => {
    const dest = resolveVotLetter(vol, letter);
    if (!dest) return; // defensive: unknown letter → no-op (no blackscreen)
    // destSnapshot: the "‹ Back to Matthew N" pill is single-shot like every other
    // (openInAppLetter below). Without one the entry was never pruned: the pill
    // followed the reader onto every later letter.
    pushFromLetter({
      sourceScreen: 'matthew-ch',
      sourceBookId: 'matthew',
      sourceChapterNum: chapterNum,
      sourceLetterId: null,
      sourceStudyId: null,
      sourceStudyChapterId: null,
      sourceLetterTitle: `Matthew ${chapterNum}`,
      sourceVolumeLabel: null,
      destSnapshot: destSnapshotOf(dest),
    });
    setFromMatthewCh({ chapterNum });
    openText(dest, excerpt);
  };

  /* In-app letter tap-through from a footnote (link / seeAlso).
     Records the source letter + screen so Android back returns here.
     Sets the navHandoff 'pendingHighlight' slot so the destination LetterView, on its
     next mount/letter-change, wraps the excerpt with <mark.letter-highlight>. */
  const openInAppLetter = (target, meta) => {
    if (!target || !target.letterTitle) return;
    let dest = resolveVotLetter(target.collection, target.letterTitle);
    if (!dest) return;
    // reader-behaviour-n1: a link that names one part of a Bible study (inAppLinkForTitle's
    // studyChapterId, from the url's #section) lands on that part, not the study's first chapter.
    if (dest.isStudy && typeof target.studyChapterId === 'string' && target.studyChapterId && target.studyChapterId !== dest.studyChapterId) {
      dest = { ...dest, id: target.studyChapterId, studyChapterId: target.studyChapterId };
    }
    // Push source onto the back-nav stack so multi-level tap-throughs
    // unwind correctly (A → B → C → back → B → back → A). Source title +
    // volume label (from meta) populate the back-hint pill on the dest.
    //
    // Also compute a destSnapshot — used by the prune effect + _destMatches
    // to hide the back-pill the moment the user navigates away from the
    // destination (next/prev chapter or letter, different book, etc.).
    // ALL back pills in the app are now single-shot per user direction:
    // the pill is a contextual breadcrumb for THIS landing, not a
    // permanent fixture that survives onward navigation.
    const destSnapshot = destSnapshotOf(dest);
    pushFromLetter({
      sourceScreen: screen, sourceLetterId: letterId,
      sourceBookId: bookId, sourceChapterNum: chapterNum,
      sourceStudyId: studyId, sourceStudyChapterId: studyChapterId,
      sourceLetterTitle: meta && meta.sourceLetterTitle ? meta.sourceLetterTitle : null,
      sourceVolumeLabel: meta && meta.sourceVolumeLabel ? meta.sourceVolumeLabel : null,
      // share-fn: the note the link was tapped in, reopened on Back (navHandoff 'reopenFootnote').
      sourceNote: (meta && meta.sourceNote) || null,
      destSnapshot: destSnapshot,
    });
    openText(dest, target.excerpt);
  };

  return { goToLetterFromMatthew, openInAppLetter };
}
