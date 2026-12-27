/* use-held-edition: a Bible shown for a while beside the reader's own. A verse the search found in its KJV wording, a place
   typed with its translation ("rev 22:12 kjv"), the words of a recording in the player. */
import { holdTranslation, isTranslationLoaded, loadTranslation } from '../data/translations.js';

/**
 * Asks for an edition's text and holds it for as long as it is shown, or a translation switch frees it underneath (W25,
 * holdTranslation). True once its words are in memory, and draws again then: until that moment translateVerse answers NKJV.
 * @param {string | null | undefined} code none: nothing is asked for
 * @returns {boolean}
 */
export function useHeldEdition(code) {
  const [, landed] = React.useState(0);
  React.useEffect(() => {
    if (!code) return undefined;
    let live = true;
    const letGo = holdTranslation(code);
    if (!isTranslationLoaded(code)) Promise.resolve(loadTranslation(code)).then(() => { if (live) landed((n) => n + 1); }, () => {});
    return () => { live = false; letGo(); };
  }, [code]);
  return !!code && isTranslationLoaded(code);
}
