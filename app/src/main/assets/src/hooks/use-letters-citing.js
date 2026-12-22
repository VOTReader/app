/* ═══════════════════════════════════════════════════════════════════════
   useLettersCiting — the letters that quote a verse, a passage or a chapter
   ═══════════════════════════════════════════════════════════════════════
   One row per letter, from src/data/verse-cites.js: injected the first time
   somebody asks (a Bible reference found in Search, FEAT1; a verse chosen on
   the page, SelectionToolbar), never at boot, and never the Scripture Web's
   graph. */

import { loadBibleStudies } from '../data/translations.js';
import { ensureVerseCites, lettersCiting } from '../utils/scripture-web/verse-cites.js';
import { windowCorpus } from '../utils/scripture-web/vot-citations.js';
import { useStoreVersionByName } from './use-store-version.js';

/** @typedef {{ bookId: string, chapter: number, verse?: number | null, verseEnd?: number | null }} CitedRef */

/**
 * `letters` is null while the file loads and [] when no letter quotes the passage.
 * @param {CitedRef[] | null} refs the passage, a ref for each chapter it is in
 */
export function useLettersCiting(refs) {
  const key = (refs || []).map((r) => [r.bookId, r.chapter, r.verse, r.verseEnd].join('|')).join(';');
  const w = /** @type {any} */ (typeof window !== 'undefined' ? window : {});
  const [data, setData] = React.useState(() => w.VERSE_CITES || null);
  React.useEffect(() => {
    if (!key || data) return undefined;
    let live = true;
    ensureVerseCites().then((d) => { if (live && d) setData(d); });
    return () => { live = false; };
  }, [key, data]);
  /* The citing sentences come from the letters, which load lazily: a list worked out before they landed (a cold
     start straight into Search) read "Paragraph N" on every card until the query changed. It is worked out again
     when the Volumes land (the loader's version) and when the studies do. */
  const votV = useStoreVersionByName('__votCorpus');
  const [studiesV, setStudiesV] = React.useState(0);
  const letters = React.useMemo(() => {
    if (!key || !refs || !data) return null;
    const corpus = windowCorpus();
    const all = refs.flatMap((r) => lettersCiting(data, r, corpus));
    return all.filter((l, i) => all.findIndex((x) => x.letterKey === l.letterKey) === i);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key is refs by value.
  }, [key, data, votV, studiesV]);
  const needStudies = !!letters && typeof w.BIBLE_STUDIES === 'undefined' &&
    letters.some((l) => String(l.letterKey).indexOf('study:') === 0 && !l.first.excerpt);
  React.useEffect(() => {
    if (!needStudies) return undefined;
    let live = true;
    loadBibleStudies().then((ok) => { if (live && ok) setStudiesV((n) => n + 1); });
    return () => { live = false; };
  }, [needStudies]);
  return { key, letters };
}
