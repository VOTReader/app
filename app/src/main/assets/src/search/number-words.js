/* search/number-words.js — the number words, once: a word's place in its list is its number (place 0 is no word).
   tokenize.js keeps its own: it is part of what an index is built from (tools/check-search-index-version.js), and a
   change to it makes every device build its index again. */
export const CARDINALS = ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
export const ORDINALS = ' first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth'.split(' ');
/** "twenty" to "ninety": ten times its place. */
export const TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** The words of a list from place `a` up to `b`, each with its number. @param {string[]} list @param {number} a @param {number} b @param {number} [times] */
export const numbered = (list, a, b, times = 1) => list.slice(a, b).map((w, i) => /** @type {[string, number]} */ ([w, (a + i) * times]));
