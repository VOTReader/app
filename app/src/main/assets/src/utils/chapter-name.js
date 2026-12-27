/* A chapter by its name: "John 3", and one of the Psalms as a reader says it, "Psalm 23". The book is still "Psalms", and so
   are several of them together ("Psalms 1-4"). A name kept before this (a bookmark's, a link's end) is said right where it is
   shown, by psalmName; what is stored stays as it was. So is a link's from Matthew's study notes, which kept a block's id. */

/** "Psalms 23:1-6" → "Psalm 23:1-6"; "Psalms 1-4" and "Psalms 1, 3" stay. "Matthew 5:22-s1" → "Matthew 5:22 (study note)".
 *  @param {any} said @returns {string} */
export const psalmName = (said) => String(said == null ? '' : said).replace(/\bPsalms(?=[ \u00a0]\d+(?!\d|\s?[-,]\s?\d))/g, 'Psalm')
  .replace(/(:\d+)-[sv]\d+/, '$1 (study note)').replace(/:panel\S*/, ' (study notes)');

/** @param {string} book the book's title @param {string | number} rest the chapter, with its verses or its last chapter: 3, "3:16", "1-4" @returns {string} */
export const chapterName = (book, rest) => psalmName(book + ' ' + rest);
