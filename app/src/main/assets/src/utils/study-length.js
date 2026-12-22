/* ═══════════════════════════════════════════════════════════════════════
   study-length — how long a study is, in words a row can show (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Most of "More Than a Man" is prophecy cards: 132 prophecies, ten hours of
   reading that its contents page gave no sign of. The cards are not counted
   as reading progress (word-count.js), so a row's length adds them here.
   ═══════════════════════════════════════════════════════════════════════ */

import { countItemWords, countCards, readingMinutes } from './word-count.js';
import { countOf, formatLength } from './download-tree.js';

/** A number and its unit never part at a line's end. @param {string} s */
const whole = (s) => s.split(' ').join('\u00a0');

/**
 * How long these chapters take to read, all their text and cards: "~36 min", "~2 h 39 min", "~11 h"; '' for none.
 * @param {any[]} chapters
 * @param {number | null} [wpm]  the reader's own pace (readingChipWpm)
 * @returns {string}
 */
export function studyTime(chapters, wpm = null) {
  const words = chapters.reduce((n, ch) => n + countItemWords(ch) + countCards(ch).words, 0);
  const min = readingMinutes(words, wpm || undefined);
  if (!min) return '';
  return whole('~' + formatLength((min < 180 ? min : Math.round(min / 60) * 60) * 60));   // past three hours the minutes say nothing
}

/**
 * The length of a chapter that holds prophecy cards: "25 prophecies · ~1 h 49 min"; '' for a chapter without them.
 * @param {any} ch
 * @param {number | null} [wpm]
 * @returns {string}
 */
export function cardChapterLength(ch, wpm = null) {
  const { groups } = countCards(ch);
  return groups ? [whole(countOf(groups, 'prophecy')), studyTime([ch], wpm)].filter(Boolean).join(' · ') : '';
}
