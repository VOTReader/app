// @ts-check
/* collection-pages: what stands in a collection (a Volume's letters, the entries of Words To Live By), asked for by
   its record or by its key: its opening page (the preface) first, then its letters, as its contents list them.

   The registry and its readers (data/scripture-resolution.js) are read from window at every call: the letters are a
   lazy file, so [] here can mean "not loaded yet", and a test puts a small registry of its own there. */

/** A collection's record by its key, or null. @param {string | null | undefined} volKey @returns {any} */
export const collectionOf = (volKey) => (typeof COL_BY_KEY !== 'undefined' && COL_BY_KEY && volKey && COL_BY_KEY.get(volKey)) || null;

/** A collection's opening page, or null. @param {any} col @returns {any} */
export const openingOf = (col) => (col && typeof colPreface === 'function' ? colPreface(col) : null);

/** A collection's letters alone, by its key; null for a key that is no collection's. @param {string} volKey @returns {any[] | null} */
export const lettersOfKey = (volKey) => {
  const col = collectionOf(volKey);
  return col && typeof colLetterArr === 'function' ? colLetterArr(col) : null;
};

/** Every page of a collection, the opening one first. @param {any} col @returns {any[]} */
export const pagesIn = (col) => {
  const pre = openingOf(col), letters = (col && typeof colLetterArr === 'function' && colLetterArr(col)) || [];
  return pre ? [pre, ...letters] : letters;
};

/** One page of a collection by its id, or null. @param {any} col @param {string | null | undefined} id @returns {any} */
export const pageIn = (col, id) => pagesIn(col).find((p) => p && p.id === id) || null;
