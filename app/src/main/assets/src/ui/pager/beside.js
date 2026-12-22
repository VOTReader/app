/* beside — the pages next to the one being read: what they are drawn from, and the text they need.

   A neighbour is drawn by the app's own routes (buildScreenRoutes), from the app's own deps turned to its place: every value a
   reader can see is the one it will have as the page being read, and every action is a no-op until it is (TabStage's
   bgRouteDeps, which draws other tabs the same way). */
import { bgRouteDeps } from '../components/TabStage.jsx';
import { tabNavOf, readingOf } from '../../utils/reading-list.js';
import { textOfPlace } from '../../utils/reading-order.js';

/** @param {any} deps the app's route deps @param {any} tab the tab on screen @param {import('../../utils/reading-list.js').Page} page */
export function besideDeps(deps, tab, page) {
  const nav = tabNavOf(page.place);
  const out = bgRouteDeps(deps, { ...tab, ...nav, surpriseAnchor: null, searchLanding: null });
  // The "Back to" row is the page's own: a turn leaves it behind, and brings it back; on a side trip from a list it comes along.
  const b = readingOf(tab).sideTrip || !deps.backAt ? deps : deps.backAt(nav);
  out.backHint = b.backHint; out.backActive = b.backActive;
  out.backAt = deps.backAt;
  return out;
}

const g = /** @type {any} */ (typeof window !== 'undefined' ? window : globalThis);
const has = (/** @type {string} */ name) => !!(g[name] && g[name].loaded);
const READY = {
  bible: () => has('__bibleCorpus'),
  letters: () => has('__votCorpus'),
  answers: () => has('__answersCorpus') && has('__votCorpus'),
  studies: () => typeof BIBLE_STUDIES !== 'undefined' && has('__votCorpus'),   // its Listen button is in the letters' file
  matthew: () => typeof MATTHEW !== 'undefined' && has('__votCorpus'),
};
/** Is the text this page is written in here? @param {any} place */
export function textReady(place) { const t = textOfPlace(place); return !t || READY[t](); }

/** Fetch the text file a page is written in, if it is not here. The loaders answer a second ask with nothing. @param {any} place @param {any} deps */
export function needText(place, deps) {
  if (!place || textReady(place)) return;
  const t = textOfPlace(place);
  const load = (/** @type {string} */ name) => { if (typeof g[name] === 'function') g[name](); };
  if (t === 'bible') { load('__loadBibleCorpus'); return; }
  load('__loadVotCorpus');
  if (t === 'answers') load('__loadAnswersCorpus');
  if (t === 'matthew') load('__loadMatthewCorpus');
  if (t === 'studies' && typeof BIBLE_STUDIES === 'undefined' && deps && !deps.studiesLoading && !deps.studiesError && typeof deps.retryStudies === 'function') deps.retryStudies();
}
