/* A Bible study's part has its name, on a journal card and in the lists of what the reader has marked, from the
   studies, which load only when something wants them. */
import { loadBibleStudies } from '../data/translations.js';
import { useCorporaVersion } from './use-store-version.js';

/** useCorporaVersion for what names marked places, and the studies where they are wanted: `sure`, or a key that the
 *  letters, once in, do not know (a study's part has a letter's key). What this gives changes when they are there. (Where
 *  the app opened on such a list or entry, a mark in a study was named "More Than A Man Ch2".)
 *  @param {() => string[]} keys @param {string} [now]  the keys are others when this is @param {boolean} [sure] @returns {string} */
function useNames(keys, now, sure) {
  const corpora = useCorporaVersion();
  const here = typeof BIBLE_STUDIES !== 'undefined';
  const [, draw] = React.useState(0);
  React.useEffect(() => {
    if (here || !(sure || ((/** @type {any} */ (window).__votCorpus || {}).loaded
      && keys().some((k) => k.startsWith('letter:') && !findEntryContext(k.split(':')[1], 'letter'))))) return undefined;
    let live = true;
    loadBibleStudies().then((ok) => { if (live && ok) draw((n) => n + 1); });
    return () => { live = false; };
  }, [here, corpora, now, sure]);   // eslint-disable-line react-hooks/exhaustive-deps -- keys is a new function each time; `now` stands for them
  return corpora + here;
}

/** For journal entries: a card of a study's part, or of a note or a bookmark made in one. @param {any[]} entries */
export function useJournalStudies(entries) {
  const cards = typeof BIBLE_STUDIES !== 'undefined' ? [] : entries.flatMap((e) => e?.blocks || []);
  const keys = cards.map((b) => (b.type === 'note-card' ? (NoteStore.get(b.noteGroupId)?.keys || [])[0] : b.type === 'bookmark-card' && BookmarkStore.get(b.bookmarkId)?.hlKey)).filter(Boolean);
  useNames(() => keys, keys.join(' '), cards.some((b) => b.volKey === 'study'));
}

/** For the lists of what the reader has marked. @returns {string} */
export const useMarkedCorpora = () => useNames(() => Object.keys(AnnotationStore.all()).concat(BookmarkStore.all().map((/** @type {any} */ b) => String(b.hlKey))));
