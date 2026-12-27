/* ===================================================================
   Date formatters — relative-date and time-ago
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - relativeDate
   - timeAgo
   =================================================================== */


/* One Month-Day formatter for every row: toLocaleDateString with options builds a fresh ICU
   formatter per call, and the Library lists format thousands of rows per search keystroke (sweep
   W69). Built on first use, so a page that never shows an old date never pays for it. */
/** @type {Intl.DateTimeFormat | null} */
let _monthDay = null;
let _monthDayYear = null;

/**
 * Whole calendar days from `ts`'s local date to `now`'s (0 = the same date). Elapsed hours / 24 called a visit
 * at 23:00 the day before yesterday "1 day ago" at 08:00 (33 hours), under History's day header naming that day;
 * this counts the midnights between, so it reads "2 days ago". Local midnights with Math.round, so a 23- or
 * 25-hour DST day still counts as one.
 * @param {number} ts @param {number} now
 * @returns {number}
 */
export function calendarDaysAgo(ts, now) {
  const a = new Date(ts); a.setHours(0, 0, 0, 0);
  const b = new Date(now); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/**
 * When something was made, in the words that follow a place ("Volume Two · yesterday"): "just now", "5 min ago",
 * "yesterday", "3 days ago", "Jan 14" from about a month on.
 *
 * @param {number | null | undefined} ts  epoch ms; falsy → '' (no anchor)
 * @param {number} [now]
 * @returns {string}
 */
export function relativeDate(ts, now = Date.now()) {
  if (!ts) return '';
  const diff = now - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  // Whole words (UX sweep U07.8): "1m ago" in a spaced-capital label read as "1 MONTH ago".
  if (min < 60) return min + ' min ago';
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + (hr === 1 ? ' hour ago' : ' hours ago');
  // A day or more: counted in calendar days, as the reader's own dates are.
  const d = Math.max(1, calendarDaysAgo(ts, now));
  if (d < 7) return d === 1 ? 'yesterday' : d + ' days ago';
  const w = Math.floor(d / 7);
  if (d < 30) return w + (w === 1 ? ' week ago' : ' weeks ago');
  // s34.4: a date from an earlier calendar year names the year ("Mar 3, 2025"), or it reads as this spring.
  if (new Date(ts).getFullYear() < new Date(now).getFullYear()) {
    if (!_monthDayYear) _monthDayYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    return _monthDayYear.format(ts);
  }
  if (!_monthDay) _monthDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  return _monthDay.format(ts);
}

/**
 * relativeDate, but older than a month in months ("2 months ago"), not by its date.
 *
 * @param {number} ts  epoch ms
 * @returns {string}
 */
export function timeAgo(ts) {
  const now = Date.now();
  const diff = now - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  // Whole words, as relativeDate (U07.8).
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs === 1 ? '1 hour ago' : `${hrs} hours ago`;
  // In calendar days, as relativeDate: History shows this under the day's own header.
  const days = Math.max(1, calendarDaysAgo(ts, now));
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month ago' : `${months} months ago`;
}


/** Full month names, in English whatever the phone's language is. */
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/**
 * A letter's own date ("4/18/05", as the volumes print it) in words: "April 18, 2005", never broken over two lines
 * ("Letter 9 · March / 7, 2010"). Anything that is not M/D/YY or M/D/YYYY comes back as it is (The Blessed's source
 * labels, an empty date).
 * @param {string | null | undefined} s @returns {string}
 */
export function letterDate(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(String(s || '').trim());
  if (!m || +m[1] < 1 || +m[1] > 12) return String(s || '');
  const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  return MONTHS[+m[1] - 1] + '\u00a0' + +m[2] + ',\u00a0' + y;
}
