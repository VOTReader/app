/* ═══════════════════════════════════════════════════════════════
   kept-step — the one switch of the journal's photos and voice notes (2026-12-27)
   ═══════════════════════════════════════════════════════════════
   They get a place that Chrome leaves alone when it clears a nearly full phone (stores/journal-media-store.js, TWO PLACES).
   That goes out in two updates, so that the second can be taken back:

     false  The first update. Every page reads, lists, deletes, replaces and undoes in both places; new ones still go to the
            site's own database and nothing is moved. Until the second has been there, the kept place is not even asked.
     true   The second, once the first has been out for a day or two: new ones go to the kept place, and the old ones are
            moved over (utils/media-move.js).

   Taken back, the second leaves readers with the first, which shows every photo. The build before the first would call
   each one missing, with a delete beside it. So true never goes out to somebody who may not have had false.
   ═══════════════════════════════════════════════════════════════ */
export const NEW_ONES_KEPT = false;

/** localStorage, which a clearing spares: since when something may stand in the kept place (ms). It is written before anything is. */
export const KEPT_SINCE_KEY = 'vot-media-kept';
/** Chrome writes localStorage to the disk late: with a page that writes there often, a minute later. Killed before, it has forgotten
 *  the mark, and the first update would not look where the photo stands. So nothing goes there until the mark is this old. */
export const KEPT_AFTER_MS = 3600000;
