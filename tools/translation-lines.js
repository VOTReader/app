// @ts-nocheck: node's own modules
/* translation-lines: the app's translations as its one list has them (TRANSLATION_OPTIONS in index.html), for every tool
   and test that has to know which there are. A line more or less there is one more or less here. How it is done:
   docs/DATA-FORMATS.md, "One translation more, or one less"; what a line still lacks: translation-lines.test.js. */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BIBLE_BOOKS } from '../app/src/main/assets/src/data/canon-books.js';

const INDEX = resolve(dirname(fileURLToPath(import.meta.url)), '../app/src/main/assets/index.html');

/**
 * @typedef {{ id: string, label: string, desc: string, mb?: number, base?: string, ot?: boolean, lang?: string, recommended?: boolean,
 *   credit?: string }} TranslationLine
 */

/** The lines, in the list's order. @param {string} [html] index.html's text @returns {TranslationLine[]} */
export function translationLines(html = readFileSync(INDEX, 'utf8')) {
  const list = /^const TRANSLATION_OPTIONS = (\[[\s\S]*?\n\]);\r?$/m.exec(html);
  if (!list) throw new Error('index.html has no "const TRANSLATION_OPTIONS = [" … "];", each on a line of its own');
  return new Function('return ' + list[1])();
}

/** Whether all of these are in the list: a test of one translation's words stands down with its line. @param {...string} ids */
export const inTheApp = (...ids) => ids.every((id) => translationLines().some((o) => o.id === id));

/** The books a line's Bible has: all 66, or the Old Testament's 39 where it says `ot`. @param {{ ot?: boolean }} line @returns {string[]} */
export const booksOf = (line) => BIBLE_BOOKS.map(([id]) => id).slice(0, line.ot ? 39 : 66);

/** Those that are a Bible in a file of their own: every line but the NKJV, which is built into the app, and the
 *  ones that only hold what differs from another (`base`). @param {TranslationLine[]} [lines] */
export const wholeBibles = (lines = translationLines()) => lines.filter((o) => o.id !== 'nkjv' && !o.base).map((o) => o.id);
