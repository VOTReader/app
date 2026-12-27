/* ═══════════════════════════════════════════════════════════════════════
   useLazyCorpus / useStudies — a screen asks for a lazy file as it opens,
   and draws again when it lands. Stateless; any bundle may import it.
   ═══════════════════════════════════════════════════════════════════════
   The loaders are index.html's (__makeLazyLoader) and data/translations.js's.
   Asking twice costs nothing. A load that failed is in the loader's own log
   and in the corpus's `error`, which the screens read, so it ends here.
   A screen that puts one of these above an early return does so on purpose
   (rules of hooks).
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersionByName } from './use-store-version.js';

const CORPORA = {
  bible: ['__loadBibleCorpus', '__bibleCorpus'],
  vot: ['__loadVotCorpus', '__votCorpus'],   // the letters, and the list of every recording but the Bibles'
  matthew: ['__loadMatthewCorpus', '__matthewCorpus'],
  answers: ['__loadAnswersCorpus', '__answersCorpus'],
};

/**
 * @param {keyof typeof CORPORA} name
 * @param {boolean} [wanted]
 * @returns {number} its version: moves as it lands or fails
 */
export function useLazyCorpus(name, wanted = true) {
  const [loader, corpus] = CORPORA[name];
  React.useEffect(() => {
    const load = /** @type {any} */ (window)[loader];
    if (wanted && typeof load === 'function') Promise.resolve(load()).catch(() => {});
  }, [loader, wanted]);
  return useStoreVersionByName(corpus);
}

/**
 * The studies, a lazy file of their own.
 * @param {unknown} [wanted] another truthy value asks again where the load failed
 * @returns {{ here: boolean, failed: boolean, retry: () => void }} `here`: the key for what is made of them. (Not a count
 *   of the times they landed: a redraw between their landing and this hook's own would have lost it.)
 */
export function useStudies(wanted = true) {
  const here = typeof BIBLE_STUDIES !== 'undefined';
  const [{ failed, tries }, set] = React.useState({ failed: false, tries: 0 });
  React.useEffect(() => {
    const load = /** @type {any} */ (window).loadBibleStudies;
    if (!wanted || here || typeof load !== 'function') return undefined;
    let live = true;
    const said = (/** @type {any} */ ok) => { if (live) set({ failed: ok === false, tries }); };
    Promise.resolve(load()).then(said, () => said(false));
    return () => { live = false; };
  }, [wanted, here, tries]);
  return { here, failed, retry: () => set({ failed: false, tries: tries + 1 }) };
}
