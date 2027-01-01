/* ═══════════════════════════════════════════════════════════════════════
   open-history-entry — the page of a History row, opened
   ═══════════════════════════════════════════════════════════════════════
   The one opener of History's rows and of every Continue: Home's, the ones in
   Volumes, the Bible, Studies and Yours (ui/screen-routes.jsx), and the button
   in the top bar (app.jsx). It goes through navigateToLink, so Back returns to
   the page it was pressed on (P1-12), and does the last-read bookkeeping that
   navigateToLink leaves to its callers.
   ═══════════════════════════════════════════════════════════════════════ */

import { COL_BY_INDEX_SC, COL_BY_KEY, colLetterArr } from '../data/scripture-resolution.js';
import { navOriginLabel } from './tabs.js';
import { resumeRoute } from '../hooks/use-route-focus.js';

/**
 * What App() hands its routes, as far as a row needs it.
 * @typedef {Pick<import('../ui/screen-routes.jsx').ScreenRouteDeps, 'screen' | 'bookId' | 'letterId' | 'studyId' | 'navigateToLink' | 'setSurpriseAnchor' | 'setGenreId'
 *   | 'setActiveReadKey' | 'setLastReadForVol' | 'setLastReadChapters' | 'getStudyById' | 'studyReadKey'>} RowDeps
 */

/**
 * @param {RowDeps} deps  this render's
 * @param {any} entry  a History row, or what a Continue goes on with (HomeScreen continueEntry)
 * @param {boolean} [afterLoad]  the letters were loaded for it
 */
export function openHistoryEntry(deps, entry, afterLoad = false) {
  const { screen, bookId, letterId, studyId, navigateToLink, setSurpriseAnchor, setGenreId, setActiveReadKey, setLastReadForVol, setLastReadChapters, getStudyById, studyReadKey } = deps;
  /** @param {any} endpoint @param {string} readKey @param {() => void} keep */
  const open = (endpoint, readKey, keep) => {
    // Neither a group of the Bible's books visited before (Wave 0) nor an old search's find (search200 U08.2) is his way here.
    setGenreId(null);
    setActiveReadKey(readKey, keep);
    setSurpriseAnchor(null);
    resumeRoute();
    // The way back: that page, by its own name; silent, no pill says it (agent design: he knows where he came from). He comes
    // back to a page he was in, exactly where he left it; the page after one he has finished (next) he opens to read.
    navigateToLink(endpoint, { sourceLetterTitle: navOriginLabel({ screen, bookId, letterId, studyId }), silent: true, ...(entry.next ? null : { resume: true }) });
  };
  if (entry.type === 'study-chapter') {
    // The lazy studies may not be in: the page opens at once, and its route loads them.
    const study = getStudyById(entry.studyId);
    const key = studyReadKey((study && study.slug) || entry.studySlug || entry.studyId);
    open({ type: 'study-letter', studyId: entry.studyId, studyChapterId: entry.studyChapterId }, key,
      () => setLastReadChapters((/** @type {any} */ prev) => ({ ...prev, [key]: entry.studyChapterId })));
    return;
  }
  if (entry.type !== 'letter') {
    open({ type: 'bible', bookId: entry.bookId, chapter: entry.chapterNum }, entry.bookId,
      () => setLastReadChapters((/** @type {any} */ prev) => ({ ...prev, [entry.bookId]: entry.chapterNum })));
    return;
  }
  /* s17.8: a letter's row opens its own letter. An old row has no volumeScreen: it opens the collection whose letters hold
     its letterId (loading the letters first when they have not landed), not Volume Two. A letter no collection holds goes to
     its volume number's letter route, which holds no such id either, so that route shows the dead-letter view. */
  let col = entry.volumeScreen ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
  if (!col && entry.letterId) {
    const vc = window.__votCorpus;
    if (!afterLoad && vc && !vc.loaded && window.__loadVotCorpus) {
      const again = () => openHistoryEntry(deps, entry, true);
      Promise.resolve(window.__loadVotCorpus()).then(again, again);
      return;
    }
    for (const c of COL_BY_KEY.values()) {
      if (c && c.letterScreen && colLetterArr(c).some((/** @type {any} */ x) => x && x.id === entry.letterId)) { col = c; break; }
    }
  }
  const { volKey, letterScreen } = col || COL_BY_KEY.get(entry.volume === 1 ? 'one' : 'two');
  open({ screen: letterScreen, letterId: entry.letterId }, 'vol:' + volKey, () => setLastReadForVol(volKey, entry.letterId));
}
