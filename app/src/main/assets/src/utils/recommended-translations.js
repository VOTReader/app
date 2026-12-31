/* The translations a new reader begins with, and what "Recommended" takes in the sheet "Bible translation": the lines of index.html's
   list that say so, and of one in another language only where the phone speaks it. */

/** @returns {string[]} their ids, in the list's order */
export const recommendedTranslations = () => (typeof TRANSLATION_OPTIONS === 'undefined' ? [] : TRANSLATION_OPTIONS)
  .filter((o) => o.recommended && (!o.lang || navigator.languages.some((l) => l.split('-')[0] === o.lang))).map((o) => o.id);
