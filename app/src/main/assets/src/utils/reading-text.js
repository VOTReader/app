/* ═══════════════════════════════════════════════════════════════════════
   reading-text — the text files behind the pages, asked for before they are needed
   ═══════════════════════════════════════════════════════════════════════
   The words live in five files that load on demand (textOfPlace). A page turned to before its file is here can only say
   "Loading", so each page asks for the files of the pages ahead of it while it is being read.

   The loaders belong to index.html and utils/sync-loaders.js. Each is idempotent (asking again while it loads, or once it
   has, does nothing) and tells the app later, never in the call, so asking from a render is safe.
   ═══════════════════════════════════════════════════════════════════════ */
import { nextPlace, prevPlace, textOfPlace } from './reading-order.js';

/** @typedef {import('./reading-order.js').Place} Place */

/** @type {Record<string, string>} the window loader of each text */
const LOADER = { bible: '__loadBibleCorpus', letters: '__loadVotCorpus', matthew: '__loadMatthewCorpus', answers: '__loadAnswersCorpus', studies: 'loadBibleStudies' };

/** Ask for the file a page is written in. @param {Place | null} place */
export function loadTextOf(place) {
  const load = /** @type {any} */ (window)[LOADER[textOfPlace(place) || ''] || ''];
  if (typeof load !== 'function') return;
  try { Promise.resolve(load()).catch(() => {}); } catch (_e) { /* the page itself says a file did not load, and offers it again */ }
}

/** Ask for the files of the two pages after this one and the one before it. @param {Place | null} place */
export function warmAhead(place) {
  const next = nextPlace(place);
  const here = textOfPlace(place);
  for (const p of [next, nextPlace(next), prevPlace(place)]) if (p && textOfPlace(p) !== here) loadTextOf(p);
}
