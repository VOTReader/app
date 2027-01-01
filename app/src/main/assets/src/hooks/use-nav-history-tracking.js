/* WHEN a visit goes into the reading history; use-history.js holds the history itself. One entry for each visit: a new
   screen, book, chapter, letter or study is a new one. In bundle-b.

   `aside`: opened by a link in the middle of another page (useFromLetterStack), or a hit of Search not read yet
   (useReadingPositionNav searchLook). It is recorded as such, and Continue reading stays with the page that was left. A
   look that lasts stops being one, and the visit is told again: a link's as `aside: false`, a hit's without a word. */

/**
 * @typedef {import('./use-history.js').HistoryEntry} HistoryEntry
 */

/**
 * See the header, and the note over the effect.
 * @param {{
 * screen: string,
 * bookId: string | null,
 * chapterNum: number | null,
 * letterId: string | null,
 * studyId: string | null,
 * studyChapterId: string | null,
 * addToHistory: (entry: HistoryEntry, again?: boolean) => void,
 * _findLetter: (volKey: string) => any,
 * getStudyById: (id: string) => any,
 * getStudyChapter: (study: any, chId: string) => any,
 * inList?: boolean,
 * aside?: boolean | null
 * }} args
 * @returns {void}
 */
import { COL_BY_LETTER_SC } from '../data/scripture-resolution.js';

export function useNavHistoryTracking({
  screen, bookId, chapterNum, letterId, studyId, studyChapterId,
  addToHistory: add, _findLetter, getStudyById, getStudyChapter, inList = false, aside = null,
}) {
  const addToHistory = (/** @type {HistoryEntry} */ entry) => {
    const visit = aside == null ? entry : { ...entry, aside };
    if (recordedKeyRef.current) add(visit, true); else add(visit);   // true: the same visit, told anew
  };
  /* The place already recorded. Set ONLY when an entry was written, so that one not recorded yet is tried again. */
  const recordedKeyRef = React.useRef(/** @type {string | null} */ (null));
  const recordedAsideRef = React.useRef(/** @type {boolean | null} */ (false));   // it was written as a look; once it is more than that, it is written again
  // A visit ends when its place is left: back to the same study by its index is a new one.
  const lastNavKeyRef = React.useRef(/** @type {string | null} */ (null));

  /* NO DEPENDENCY ARRAY: the texts can arrive after the screen (a cold start in a saved tab, a deep link), and nothing
     among the nav fields changes then. So every render tries until the page's names are there, and recordedKeyRef keeps
     it to one entry. */
  React.useEffect(() => {
    if (inList) return;   // a page read in a list (a plan day) is the list's, not the History's
    const navKey = [screen, bookId, chapterNum, letterId, studyId, studyChapterId].join('|');
    if (lastNavKeyRef.current !== navKey) {
      recordedKeyRef.current = null;
      lastNavKeyRef.current = navKey;
    }
    if (recordedKeyRef.current === navKey && (aside || !recordedAsideRef.current)) return;
    /** Mark this position recorded — called only where an entry was written. */
    const done = () => { recordedKeyRef.current = navKey; recordedAsideRef.current = aside; };

    if (screen === 'matthew-ch' && chapterNum) {
      // Not loaded yet: a later render tries again.
      const _MATTHEW = (typeof window !== 'undefined') ? window.MATTHEW : undefined;
      if (!_MATTHEW) return;
      const ch = _MATTHEW.chapters.find((c) => c.num === chapterNum);
      addToHistory({ type: 'chapter', bookId: 'matthew', bookTitle: 'Matthew', chapterNum, chapterTitle: ch?.title || null });
      done();
    } else if (screen === 'bible-ch' && bookId && chapterNum) {
      // The same. By window, for the bare name throws in the bundle while it is not there.
      const _BOOKS = (typeof window !== 'undefined') ? window.BOOKS : undefined;
      if (!_BOOKS) return;
      const book = _BOOKS[bookId];
      const ch = book?.chapters.find((c) => c.num === chapterNum);
      addToHistory({ type: 'chapter', bookId, bookTitle: book?.title || bookId, chapterNum, chapterTitle: ch?.title || null });
      done();
    } else if (letterId && COL_BY_LETTER_SC.get(screen)) {
      // By the SCREEN and not by letterId, which stays set on a study's page and would hide that branch.
      var _hcol = COL_BY_LETTER_SC.get(screen);
      // The VOT corpus is lazy too: an unresolved letter leaves the position
      // unrecorded so a later render can retry it.
      var _he = _findLetter(_hcol.volKey);
      if (_he) { addToHistory({ type: 'letter', letterId, letterTitle: _he.title, letterNum: _he.num || null, volumeScreen: _hcol.indexScreen }); done(); }
    } else if (screen === 'bible-study-chapter' && studyId && studyChapterId) {
      const study = getStudyById(studyId);
      const ch = getStudyChapter(study, studyChapterId);
      if (study && ch) { addToHistory({ type: 'study-chapter', studyId, studyChapterId, studyTitle: study.title, studySlug: study.slug, chapterTitle: ch.title, chapterNum: ch.num }); done(); }
    }
    // No array: recordedKeyRef guards it (see above).
  });
}
