/* ═══════════════════════════════════════════════════════════════════════
   useSurprise — discovery domain (P7j)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-b.js.

   Single-helper hook owning handleSurprise — the "random pick across
   everything" entry point. Builds a pool from MATTHEW chapters +
   BIBLE_BOOK_LIST chapters + unlocked study chapters + surprise-tagged
   collection letters, picks one uniformly at random, routes to its
   destination.

   OWNS:
     - handleSurprise()    Random pick + nav.

   DOES NOT OWN:
     - The MATTHEW / BIBLE_BOOK_LIST / _studies / COLLECTIONS data —
       cross-bundle module globals; read directly.
     - setSurpriseAnchor / setLastReadForVol / selectStudyChapter — all
       passed as PARAMS.
     - The Surprise Me button itself — render tree, just wires its
       onClick to the returned handleSurprise.

   PARAMS:
     setSurpriseAnchor    Clears the verse-anchor before the random
                          jump (no stale verse highlight).
     setBookId,           Nav setters.
       setChapterNum,
       setScreen,
       setLetterId,
       setStudyId,
       setStudyChapterId
     setSearchLanding     From useReadingPositionNav. The page picked is a
                          look, as a hit of Search is (utils/search-visit.js):
                          the reader's place moves to it once he reads it.

   RETURNS: { handleSurprise }

   READS FROM GLOBAL SCOPE (cross-bundle):
     MATTHEW, BIBLE_BOOK_LIST, _studies, COLLECTIONS, COL_BY_KEY,
     colLetterArr, colPreface.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Uniform random integer in [0, max). Uses crypto.getRandomValues with
 * rejection sampling to avoid modulo bias regardless of max. Falls back
 * to Math.random when crypto is unavailable. For our pool sizes (~2k)
 * the rejection loop terminates on the first draw essentially always
 * (acceptCeiling ~= 4_294_967_000 of 2^32 — bias zone is microscopic).
 *
 * @param {number} max
 * @returns {number}
 */
import { COLLECTIONS, COL_BY_KEY, _studies, colLetterArr, colPreface } from '../data/scripture-resolution.js';
import { tabActionCount } from './use-navigate-to-link.js';
import { readingPlaceKey } from '../utils/search-visit.js';
import { noteLoading, noteDone, noteGaveUp } from '../utils/wait-notice.js';

function _randomIndex(max) {
  if (!Number.isInteger(max) || max <= 0) return 0;
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const RANGE = 0x100000000; // 2^32
    const acceptCeiling = RANGE - (RANGE % max);
    const buf = new Uint32Array(1);
    // Loops < 1-in-a-million for our pool sizes.
    for (let i = 0; i < 16; i++) {
      crypto.getRandomValues(buf);
      if (buf[0] < acceptCeiling) return buf[0] % max;
    }
    // Pathological fallback (should be statistically impossible).
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * @param {{
 *   setSurpriseAnchor: (v: any) => void,
 *   setFromSurprise: (v: boolean) => void,
 *   setBookId: (v: any) => void,
 *   setChapterNum: (v: any) => void,
 *   setScreen: (v: any) => void,
 *   setLetterId: (v: any) => void,
 *   setStudyId: (v: any) => void,
 *   setStudyChapterId: (v: any) => void,
 *   setSearchLanding: ((v: string | null) => void) | null
 * }} args
 * @returns {{ handleSurprise: () => void }}
 */
export function useSurprise({
  setSurpriseAnchor, setFromSurprise,
  setBookId, setChapterNum, setScreen, setLetterId, setStudyId, setStudyChapterId, setSearchLanding,
}) {
  /** Open the page, as a look. @param {Parameters<typeof readingPlaceKey>[0]} place */
  const open = (place) => { if (setSearchLanding) setSearchLanding(readingPlaceKey(place)); setScreen(place.screen); };
  const handleSurprise = () => {
    // Q8 lazy-load made MATTHEW / BIBLE_BOOK_LIST undefined until their loaders
    // resolve. Guard each source so the pool builds cleanly during the load
    // window; if everything is empty, kick off the loaders and bail (user
    // sees no-op for the brief race; subsequent tap works).
    const _MATTHEW = (typeof MATTHEW !== 'undefined' && MATTHEW) ? MATTHEW : null;
    const _BBL = (typeof BIBLE_BOOK_LIST !== 'undefined' && BIBLE_BOOK_LIST) ? BIBLE_BOOK_LIST : [];
    const pool = [
      ...(_MATTHEW ? _MATTHEW.chapters.map((ch) => ({ _k: 'matthew', num: ch.num })) : []),
      ..._BBL.flatMap((b) => b.chapters.map((ch) => ({ _k: 'bible', bookId: b.id, num: ch.num }))),
      ..._studies().filter((s) => !s.locked && s.chapters && s.chapters.length > 0).flatMap((s) => s.chapters.map((ch) => ({ _k: 'study', studyId: s.id, chId: ch.id }))),
    ];
    // Every COLLECTION whose surpriseType is set contributes its preface (if
    // any) + all its letters/entries to the pool. Holy Days IS now included
    // (surpriseType: 'holydays'). "Return to the Garden" is a separate garden-view screen, not in
    // COLLECTIONS at all, so it's naturally excluded.
    for (const col of COLLECTIONS) {
      if (!col.surpriseType) continue;
      const pref = colPreface(col);
      if (pref && pref.id) pool.push({ _k: 'col', volKey: col.volKey, id: pref.id });
      for (const l of colLetterArr(col)) pool.push({ _k: 'col', volKey: col.volKey, id: l.id });
    }
    if (pool.length === 0) {
      // s05.3: the tap did nothing while the readings loaded, and only a second tap picked. It says it is loading,
      // then makes the pick once they land: within 8 s, and only if no tab action ran meanwhile.
      noteLoading('Loading the readings…');
      const loads = [window.__loadBibleCorpus, window.__loadMatthewCorpus, window.__loadVotCorpus]
        .filter((f) => typeof f === 'function')
        .map((f) => { try { return Promise.resolve(f()).catch(() => null); } catch (_e) { return null; } });
      const tabsAtTap = tabActionCount();
      const t0 = Date.now();
      Promise.all(loads).then(() => {
        const ready = typeof BIBLE_BOOK_LIST !== 'undefined' && !!BIBLE_BOOK_LIST && BIBLE_BOOK_LIST.length > 0;
        if (!ready) { noteGaveUp('Couldn’t load the readings. Check your connection, then tap again.'); return; }
        noteDone();
        if (tabActionCount() === tabsAtTap && Date.now() - t0 < 8000) handleSurprise();
      });
      return;
    }
    const pick = pool[_randomIndex(pool.length)];
    setSurpriseAnchor(null);
    // UX1: flag the jump so Android-back returns Home, not the chapter index of
    // a book the user never chose. The back router consumes + clears the flag.
    setFromSurprise(true);
    if (pick._k === 'matthew') {
      setBookId('matthew'); setChapterNum(pick.num); open({ screen: 'matthew-ch', chapterNum: pick.num });
    } else if (pick._k === 'bible') {
      setBookId(pick.bookId); setChapterNum(pick.num); open({ screen: 'bible-ch', bookId: pick.bookId, chapterNum: pick.num });
    } else if (pick._k === 'study') {
      setStudyId(pick.studyId); setStudyChapterId(pick.chId); open({ screen: 'bible-study-chapter', studyId: pick.studyId, studyChapterId: pick.chId });
    } else {
      const col = COL_BY_KEY.get(pick.volKey);
      if (!col) return;
      setLetterId(pick.id);
      open({ screen: col.letterScreen, letterId: pick.id });
    }
  };

  return { handleSurprise };
}
