/* found-in: the Bible a verse of a search was found in, when that is not the reader's own (search200 idea A, 2026-10-22;
   every translation, Corbin 2026-12-31: "displaying that particular search (both in results and after opening) in their
   searched translation").
   Every verse is searched in its KJV wording beside his edition (search/kjv-twin.js, `kjvWording`), and in what each other
   translation of the app says there (search/other-bibles.js, `wording`). Such a verse shows on its card in the words it was
   found by and opens in that Bible for the visit, under "Shown in EBR, as you searched · Read in <his edition>". A KJV
   wording is the plain KJV's for a restored-name reader too: those are the words typed. Pure. */

/**
 * @param {any} entry  a search's result
 * @returns {string | null}  the translation, or null for his own (and for the Matthew Study Bible, which has one text)
 */
export function foundIn(entry) {
  const doc = entry && entry.doc;
  if (!doc || doc.kind !== 'verse' || doc.bookId === 'matthew') return null;
  return entry.wording || (entry.kjvWording && doc.translation !== 'kjv' ? 'kjv' : null);
}
