/* ═══════════════════════════════════════════════════════════════════════
   title-slug — a letter's id as the data files make it from its title
   ═══════════════════════════════════════════════════════════════════════
   "A Spectacle For My Name’s Sake" is a-spectacle-for-my-name-s-sake. All but
   a couple of dozen of the ids in src/data follow this, so the reading index
   (tools/gen-reading-index.mjs) stores a title once and spells out an id only
   where the two part. One function for the generator and the app, or they
   could disagree. Never used to invent an id for new text: a letter's id is
   whatever its data file says.

   Pure.
   ═══════════════════════════════════════════════════════════════════════ */

/** @param {string} title @returns {string} */
export function titleSlug(title) {
  return String(title || '').normalize('NFD').replace(/[\u0300-\u036f\u201c\u201d"]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
