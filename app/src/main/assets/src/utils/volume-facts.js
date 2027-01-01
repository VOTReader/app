/* The years a collection of letters spans, its first letter's to its last's by their own dates, as the Volumes page and its
   contents page both say them. */
import { letterDate } from './dates.js';

/** No-break spaces round the dash: at text size 2 a row broke as "2004 –" over "2006". @param {number} a @param {number} b */
const span = (a, b) => (a === b ? String(a) : a + '\u00a0–\u00a0' + b);

/** The seven Volumes' are written out, to stand there before the letters are in. */
const VOLUME_YEARS = Object.freeze({
  one: span(2004, 2005), two: span(2005, 2006), three: span(2006, 2007), four: span(2007, 2010),
  five: span(2010, 2011), six: span(2011, 2013), seven: span(2007, 2010),
});

/**
 * Another collection's come from its letters, so a new letter moves them by itself. '' where a page has no date (Words To
 * Live By, The Holy Days), and before the letters are in.
 * @param {string} volKey @param {any[]} letters @returns {string}
 */
export function yearsOf(volKey, letters) {
  if (VOLUME_YEARS[volKey]) return VOLUME_YEARS[volKey];
  const years = letters.map((l) => Number(letterDate(l.date).slice(-4)) || 0);
  return years.length && Math.min(...years) ? span(Math.min(...years), Math.max(...years)) : '';
}
