/* ═══════════════════════════════════════════════════════════════════════
   useGoToRef: open a Bible passage the app may still be loading
   ═══════════════════════════════════════════════════════════════════════
   A tapped passage ("Read chapter" on the note card) becomes the
   {type:'bible'} endpoint navigateToLink takes, which owns the verse's
   flash, the "Back to …" pill and Android Back. findBook needs the lazy
   Bible corpus: opening a card warms it (warmBible), so it is usually there
   by the tap; a tap that comes first says "Loading the Bible…" and tries
   again until it lands, or says it could not (s14.3); of two tapped
   meanwhile the later opens. A reader who turns the page meanwhile has
   moved on: nothing opens.
   ═══════════════════════════════════════════════════════════════════════ */

import { noteLoading, noteDone, noteGaveUp } from '../utils/wait-notice.js';
import { usePageActive } from '../ui/pager/page-context.js';

/** Start the Bible corpus; safe to call again. @returns {Promise<any> | null} */
export function warmBible() {
  const load = /** @type {any} */ (window).__loadBibleCorpus;
  return typeof load === 'function' ? Promise.resolve(load()) : null;
}

const RETRY_MS = 250;
const TRIES = 40;

/**
 * @param {((endpoint: any) => void) | null | undefined} onGo
 * @returns {(part: { ref: string, parsed: any }) => void}  a part as splitCompoundRef gives it
 */
export function useGoToRef(onGo) {
  const retryRef = React.useRef(/** @type {any} */ (null));
  const wantRef = React.useRef(/** @type {any} */ (null));
  // Closed, or its page turned away from (which keeps its place on the strip): the reader has moved on, and so has the wait.
  const here = usePageActive();
  React.useEffect(() => () => { if (retryRef.current) { clearInterval(retryRef.current); retryRef.current = null; noteDone(); } }, [here]);
  return ({ ref, parsed }) => {
    if (!onGo) return;
    const go = () => {
      const bookId = typeof findBook === 'function' ? findBook(parsed.rawBook) : null;
      if (!bookId) return false;
      /** @type {any} */
      const endpoint = { type: 'bible', bookId, chapter: parsed.chapter };
      if (parsed.verse != null) endpoint.verse = parsed.verse;
      if (parsed.verseEnd != null) endpoint.verseEnd = parsed.verseEnd;
      onGo(endpoint);
      return true;
    };
    wantRef.current = { ref, go };
    if (retryRef.current || go()) return;   // the wait that is on goes to this one
    warmBible();
    noteLoading('Loading the Bible…');
    let tries = 0;
    retryRef.current = setInterval(() => {
      const want = wantRef.current, went = want.go();
      if (!went && ++tries < TRIES) return;
      clearInterval(retryRef.current); retryRef.current = null;
      if (went) noteDone(); else noteGaveUp('Couldn’t open ' + want.ref + '. Tap again.');
    }, RETRY_MS);
  };
}
