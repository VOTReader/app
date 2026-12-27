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
 * @param {boolean} [wanted]
 * @returns {number} moves as they land
 */
export function useStudies(wanted = true) {
  const [landed, setLanded] = React.useState(0);
  React.useEffect(() => {
    const load = /** @type {any} */ (window).loadBibleStudies;
    if (!wanted || typeof load !== 'function') return undefined;
    let live = true;
    Promise.resolve(load()).then(() => { if (live) setLanded((n) => n + 1); }, () => {});
    return () => { live = false; };
  }, [wanted]);
  return landed;
}
