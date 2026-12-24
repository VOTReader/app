/* A Bible study's chapter on a journal card has its name from the studies, which load only when something wants them. */
import { loadBibleStudies } from '../data/translations.js';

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
