/* A Bible study's chapter has its name, on a journal card and in the lists of what the reader has marked, from the
   studies, which load only when something wants them. */
import { useStudies } from './use-lazy-corpus.js';
import { useCorporaVersion } from './use-store-version.js';

/** Loads the studies when one of these entries holds such a card, and draws again when they are there. @param {any[]} entries */
export function useJournalStudies(entries) {
  useStudies(typeof BIBLE_STUDIES === 'undefined' && entries.some((e) => !!e && (e.blocks || []).some((/** @type {any} */ b) => b.volKey === 'study')));
}

/** useCorporaVersion for the lists of what the reader has marked. A study's chapter has a letter's key: one that the
 *  letters, once in, do not know asks for the studies, and what this gives changes when they are there. (Where the app
 *  opened on such a list, a mark in a study was named "More Than A Man Ch2".) @returns {string} */
export function useMarkedCorpora() {
  const corpora = useCorporaVersion();
  const here = typeof BIBLE_STUDIES !== 'undefined';
  useStudies(React.useMemo(() => {
    if (here || !(/** @type {any} */ (window).__votCorpus || {}).loaded) return '';
    const keys = Object.keys(AnnotationStore.all()).concat(BookmarkStore.all().map((/** @type {any} */ b) => String(b.hlKey)));
    return keys.some((k) => k.startsWith('letter:') && !findEntryContext(k.split(':')[1], 'letter')) && corpora;
  }, [here, corpora]));
  return corpora + here;
}
