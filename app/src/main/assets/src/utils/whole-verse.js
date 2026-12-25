// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   whole-verse — whether a mark was made on a whole verse (2026-12-24)
   ═══════════════════════════════════════════════════════════════════════
   A mark is kept by its words, and another Bible has other words: a verse marked in the NKJV was bare in the KJV. A mark on the
   whole verse is on that verse in every Bible, so the page draws it there too (annotation-engine.jsx); one on some of its
   words is a dotted line under it.

   A mark made since says so itself, with the Bible it was made in (`whole: 'ylt'`, SelectionToolbar.jsx; 1 where the page names
   none). An older one is held against the verse in the NKJV, which is
   always at hand: it is whole when it has the same words, the names as they are or restored. Nothing nearer than that will do:
   "about as long, with the same end" took a mark that stopped a few words early for the whole in one of 200, and painted words
   nobody had marked (measured on every verse of thirteen Bibles). In doubt it is not whole, and gets the dotted line.
   ═══════════════════════════════════════════════════════════════════════ */

import { resolveVerseText } from '../data/scripture-resolution.js';
import { wordsIn } from '../renderer/word-char.js';
import { verseWas } from './verse-was.js';

/** Where a verse holds a neighbor's words in some Bibles: two change places, or about half of one stands under the next number.
 *  The Bibles of a row divide its verses alike; the others have the NKJV's words there, or nearly. Found by laying each chapter
 *  of ten Bibles beside the NKJV word by word, then read. @type {[string, string][]} */
const MOVED = [
  ['ylt lsv', 'genesis:8:15 genesis:8:16 genesis:8:17 judges:2:1 judges:2:2 1chronicles:2:38 1chronicles:27:22 ezra:5:7 job:1:10 '
    + 'job:1:11 psalms:73:2 psalms:73:3 psalms:73:4 psalms:109:3 psalms:115:7 psalms:115:8 proverbs:23:4 proverbs:23:5 '
    + 'songofsolomon:1:17 songofsolomon:2:1 songofsolomon:2:2 songofsolomon:4:7 songofsolomon:8:13 songofsolomon:8:14 isaiah:38:19 jeremiah:35:12 '
    + 'ezekiel:1:28 ezekiel:2:1 ezekiel:7:1 ezekiel:9:3 zechariah:7:5 zechariah:7:6 john:7:53 john:8:1 romans:2:21 '
    + 'ephesians:6:2 ephesians:6:3 hebrews:2:13'],
  ['ylt', 'genesis:18:11 genesis:18:12 genesis:18:13 genesis:18:14 1chronicles:16:30 hosea:13:9 romans:9:12'],
  ['gnv', 'jeremiah:4:3 2corinthians:5:14 ephesians:3:17 hebrews:1:1 hebrews:1:2 hebrews:13:6 hebrews:13:7 hebrews:13:8'],
  ['ebr', 'leviticus:24:10 1kings:18:30 1kings:18:31 1kings:22:4 1kings:22:5 isaiah:14:19 isaiah:14:20 luke:17:32 '
    + 'luke:17:33 acts:24:17 acts:24:18'],
  ['asv', '1john:5:7'],
  ['bsb', 'romans:9:12'],
  ['net', 'luke:7:18'],
  ['asv web hnv', '1chronicles:27:31'],
  ['web hnv', 'matthew-plain:23:13 matthew-plain:23:14'],
  ['bsb net', 'acts:3:19 acts:3:20'],
  ['bsb gnv', '1kings:18:33 1kings:18:34'],
  ['bsb lsv', 'luke:6:18'],
  ['net gnv', 'revelation:2:27 revelation:2:28'],
  ['gnv ebr', '2corinthians:8:13 2corinthians:8:14'],
  ['ylt lsv ebr', 'mark:6:27'],
  ['bsb net ebr', 'acts:9:28 acts:9:29'],
  ['asv web hnv ebr', 'acts:13:19 acts:13:20'],
  ['asv bsb net ebr', 'philippians:1:16 philippians:1:17'],
  ['bsb net ylt gnv', 'hebrews:7:20'],
  ['bsb ylt lsv gnv', '1kings:20:2 1kings:20:3'],
];
/** @param {string} verse 'hosea:13:9' @param {any} edition @returns {[string, string] | undefined} */
const movedIn = (verse, edition) => MOVED.find(([editions, verses]) => editions.split(' ').includes(edition) && verses.split(' ').includes(verse));
/** @param {string} text */
const words = (text) => wordsIn(text.toLowerCase().replace(/[’']/g, '')).join(' ').replace(/(the )?(jesus|christ|yahushua|(ha)?mashiach)/g, '*');

/** @param {string} key a verse's @param {{ start: number, text?: string, whole?: number | string }} ann a mark on it
 *  @param {string} [edition] the Bible on the page @returns {boolean} */
export function marksWholeVerse(key, ann, edition) {
  // Made where the number holds other words than it does here: the dotted line.
  if (movedIn(key.slice(6), edition) !== movedIn(key.slice(6), ann.whole)) return false;
  if (ann.whole) return true;
  const [type, bookId, chapter, verse] = key.split(':');
  const now = type === 'bible' && ann.start < 3 && resolveVerseText({ type, bookId, chapter: +chapter, verse: +verse });
  if (!now) return false;
  // Or made before the NKJV's verse was mended (utils/verse-was.js): on all of it then, on all of it now.
  return [now, verseWas('NKJV', key, now)?.then].some((t) => t && words(t) === words(ann.text || ''));
}
