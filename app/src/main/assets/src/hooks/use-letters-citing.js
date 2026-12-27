/* ═══════════════════════════════════════════════════════════════════════
   useLettersCiting — the letters that quote a verse, a passage or a chapter
   ═══════════════════════════════════════════════════════════════════════
   One row per letter, from src/data/verse-cites.js: injected the first time
   somebody asks (a Bible reference found in Search, FEAT1; a verse chosen on
   the page, SelectionToolbar), never at boot, and never the Scripture Web's
   graph. */

import { loadBibleStudies } from '../data/translations.js';
import { ensureVerseCites, lettersOf } from '../utils/scripture-web/verse-cites.js';
import { windowCorpus } from '../utils/scripture-web/vot-citations.js';
import { useStoreVersionByName } from './use-store-version.js';

/** @typedef {{ bookId: string, chapter: number, verse?: number | null, verseEnd?: number | null }} CitedRef */

/**
 * `letters` is null while the file loads and [] when no letter quotes the passage. `failed`: it did not come; `retry` asks again.
 * @param {CitedRef[] | null} refs the passage, a ref for each chapter it is in
 * @param {string} [but] a letter to leave out (lettersOf)
 */
export function useLettersCiting(refs, but) {
  const key = (refs || []).map((r) => [r.bookId, r.chapter, r.verse, r.verseEnd].join('|')).join(';');
  const w = /** @type {any} */ (typeof window !== 'undefined' ? window : {});
  const [data, setData] = React.useState(() => w.VERSE_CITES || null);
  const [failed, setFailed] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  React.useEffect(() => {
    if (!key || data) return undefined;
    let live = true;
    setFailed(false);
    ensureVerseCites().then((d) => { if (live && d) setData(d); else if (live) setFailed(true); });
    return () => { live = false; };
  }, [key, data, tries]);
  /* The citing sentences come from the letters, which load lazily: a list worked out before they landed (a cold
     start straight into Search) read "Paragraph N" on every card until the query changed. It is worked out again
     when the Volumes land (the loader's version) and when the studies do. */
  const votV = useStoreVersionByName('__votCorpus');
  const [studiesV, setStudiesV] = React.useState(0);
  const letters = React.useMemo(() => {
    return key && refs && data ? lettersOf(data, refs, but, windowCorpus()) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key is refs by value.
  }, [key, but, data, votV, studiesV]);
  const needStudies = !!letters && typeof w.BIBLE_STUDIES === 'undefined' &&
    letters.some((l) => String(l.letterKey).indexOf('study:') === 0 && !l.first.excerpt);
  React.useEffect(() => {
    if (!needStudies) return undefined;
    let live = true;
    loadBibleStudies().then((ok) => { if (live && ok) setStudiesV((n) => n + 1); });
    return () => { live = false; };
  }, [needStudies]);
  return { key, letters, failed, retry: () => setTries((n) => n + 1) };
}
