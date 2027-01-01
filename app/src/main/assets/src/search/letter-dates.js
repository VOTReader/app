/* ═══════════════════════════════════════════════════════════════════════
   search/letter-dates.js — the letters of a day, a month or a year (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   Every letter opens with its date ("8/31/04"), and that is how its readers name one ("the one from 10/11/10"). The date is
   no word of the text, so typed in the box it found topics holding "31" and "04", and not the letter. A search that is a
   date and nothing else, however it is written, lists the letters of it, in their order; a day or month no letter is from
   lists the nearest, and the page says so. A day with no year ("march 28") is the letters given on it in any year. "newest
   letter" and "first letters" are the letters by date, from that end.
   ═══════════════════════════════════════════════════════════════════════ */

import { MONTHS } from '../utils/day-words.js';

/** "letters from", "the letter dated", "letters written in", "from the year": what may stand before a date, and "letters" after one. */
const AROUND = /^(?:the )?(?:letters?|volumes?|words?|ones?) (?:(?:was|were) )?(?:(?:written|given|spoken|dated|received) )?(?:(?:from|of|in|on|for) )?(?:the year )?| (?:letters?|volumes?)$/g;
/** "newest letter", "the latest letters", "most recent letter"; "oldest letter", "the first letters". */
const ENDS = /^(?:(?:what|whats|which) (?:is |was |are )?|show (?:me )?)?(?:the )?(?:(newest|latest|most recent|last|recent|new)|oldest|earliest|first) letters?$/;

/** @typedef {{ y: number, m: number, d: number, label: string, end?: number }} LetterDate  a year, month or day not said is 0; `end`: all by date, -1 the newest first */

/**
 * The date a query is, or null: "8/31/04", "8-31-2004", "2004-08-31", "august 31 2004", "31 aug 2004", "august 2004", "8/2004",
 * "2010", "march 28", "3/28", each with "letters from" before it or not. A verse ("3:16") is none.
 * @param {string} query @returns {LetterDate|null}
 */
export function readDate(query) {
  const typed = String(query || '').toLowerCase().replace(/[?!.,]+(?=\s|$)/g, ' ').replace(/['’]/g, '').replace(/\s+/g, ' ').trim(), q = typed.replace(AROUND, ''), end = ENDS.exec(typed);
  if (end) return { y: 0, m: 0, d: 0, label: end[1] ? 'newest' : 'first', end: end[1] ? -1 : 1 };
  /** @type {any[]|null} */ let x;
  /** @type {any} */ let y = 0, /** @type {any} */ m = 0, /** @type {any} */ d = 0;
  if ((x = /^(?:(\d\d?)([/.-])(\d\d?)\2((?:20)?\d\d)|(\d\d?)\/(20\d\d))$/.exec(q))) [y, m, d] = [x[4] || x[6], x[1] || x[5], x[3] || 0];
  else if ((x = /^(20\d\d)(?:-(\d\d?)(?:-(\d\d?))?)?$/.exec(q))) [, y, m = 0, d = 0] = x;
  else if ((x = /^(\d\d?)\/(\d\d?)$/.exec(q))) [, m, d] = x;
  else if ((x = /^(?:(\d\d?)(?:st|nd|rd|th)? (?:of )?)?([a-z]{3,9})(?: (\d\d?)(?:st|nd|rd|th)?)?(?: (?:of )?'?((?:20)?\d\d))?$/.exec(q)) && ((x[4] || '').length > 2 || x[1] || x[3])) {
    const name = x[2] === 'sept' ? 'sep' : x[2];
    [y, m, d] = [x[4] || 0, MONTHS.findIndex((n) => n.toLowerCase() === name || n.slice(0, 3).toLowerCase() === name) + 1 || 13, x[1] || x[3] || 0];
  }
  [m, d] = [+m, +d];
  if (!(y || (m && d)) || m > 12 || d > 31 || (x && x[1] && x[3] && x[2].length > 2)) return null;
  y = y && +y % 2000 + 2000;
  return { y, m, d, label: [m && MONTHS[m - 1] + (d ? ' ' + d + (y ? ',' : '') : ''), y].filter(Boolean).join(' ') };
}

/** A letter's own date, as a number that sorts (20040831; the year alone 20100000), or 0. @param {any} s */
export function dateNumber(s) {
  const x = /^(?:(\d\d?)\/(\d\d?)\/(\d\d)\b|20(\d\d)$)/.exec(String(s || '').trim());
  return x ? (2000 + +(x[3] || x[4])) * 1e4 + +(x[1] || 0) * 100 + +(x[2] || 0) : 0;
}
/** How many letters are listed from an end: pages enough of ten. */
const FROM_AN_END = 50;
/** A date's number as a count of days. @param {number} n */
const days = (n) => Date.UTC(n / 1e4 | 0, Math.max(1, (n / 100 | 0) % 100) - 1, n % 100 || 1) / 864e5;

/**
 * The letters of a date, in the order they were given, or the three nearest where none is (`exact` false); none for a year without.
 * @param {LetterDate} when @param {any} D  VotSearchData: the collections  @param {any} win  where their letters live (window)
 * @returns {{ letters: Array<{ unit: string, date: string }>, exact: boolean }}
 */
export function lettersOf(when, D, win) {
  /** @type {Array<{ unit: string, date: string, n: number }>} */ const all = [];
  for (const vc of (D && D.VOLUME_COLLECTIONS) || []) {
    if (vc.id === 'holydays') continue;   // (its entries reprint the letters)
    for (const L of [win[vc.prefaceVar]].concat(win[vc.dataVar] || [])) { const n = L && L.id ? dateNumber(L.date) : 0; if (n) all.push({ unit: vc.id + '/' + L.id, date: L.date, n }); }
  }
  const byDate = (/** @type {any} */ a, /** @type {any} */ b) => a.n - b.n, end = when.end || 0;
  if (end) return { letters: all.sort((a, b) => byDate(a, b) * end).slice(0, FROM_AN_END), exact: true };
  if (!when.y) return { letters: all.filter((l) => l.n % 1e4 === when.m * 100 + when.d).sort(byDate), exact: true };
  const at = when.y * 1e4 + when.m * 100 + when.d;
  const own = all.filter((l) => l.n >= at && l.n < at + (when.d ? 1 : when.m ? 100 : 1e4)).sort(byDate);
  if (own.length || !when.m) return { letters: own, exact: true };
  const off = (/** @type {any} */ l) => Math.abs(days(l.n) - days(at));
  return { letters: all.sort((a, b) => off(a) - off(b)).slice(0, 3).sort(byDate), exact: false };
}
