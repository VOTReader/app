/* A Bible study's chapter has its name, on a journal card and in the lists of what the reader has marked, from the
   studies, which load only when something wants them. */
import { loadBibleStudies } from '../data/translations.js';
import { useCorporaVersion } from './use-store-version.js';

/** Loads the studies when one of these entries holds such a card, and draws again when they are there. @param {any[]} entries */
export function useJournalStudies(entries) {
  const [, draw] = React.useState(0);
  const wanted = typeof BIBLE_STUDIES === 'undefined' && entries.some((e) => !!e && (e.blocks || []).some((/** @type {any} */ b) => b.volKey === 'study'));
  React.useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    loadBibleStudies().then((ok) => { if (live && ok) draw((n) => n + 1); });
    return () => { live = false; };
  }, [wanted]);
}

/** useCorporaVersion for the lists of what the reader has marked. A study's chapter has a letter's key: one that the
 *  letters, once in, do not know asks for the studies, and what this gives changes when they are there. (Where the app
 *  opened on such a list, a mark in a study was named "More Than A Man Ch2".) @returns {string} */
export function useMarkedCorpora() {
  const corpora = useCorporaVersion();
  const here = typeof BIBLE_STUDIES !== 'undefined';
  const [, draw] = React.useState(0);
  React.useEffect(() => {
    if (here || !(/** @type {any} */ (window).__votCorpus || {}).loaded) return undefined;
    const keys = Object.keys(AnnotationStore.all()).concat(BookmarkStore.all().map((/** @type {any} */ b) => String(b.hlKey)));
    if (!keys.some((k) => k.startsWith('letter:') && !findEntryContext(k.split(':')[1], 'letter'))) return undefined;
    let live = true;
    loadBibleStudies().then((ok) => { if (live && ok) draw((n) => n + 1); });
    return () => { live = false; };
  }, [here, corpora]);
  return corpora + here;
}
