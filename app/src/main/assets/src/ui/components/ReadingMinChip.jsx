/* The reading chip of every index card and History row: "7 min" at the reader's own pace, or "62% read · 3 min left".
   The word counter and ReadingStatsStore are read as globals at call time; without one there is no chip, never a wrong
   number. */
import { dotted } from './UiParts.jsx';

/**
 * His measured words a minute, or null (then readingMinutes' default). Asked once per render, not per row.
 * @returns {number | null}
 */
export function readingChipWpm() {
  return (typeof ReadingStatsStore !== 'undefined' && typeof ReadingStatsStore.measuredWpm === 'function')
    ? ReadingStatsStore.measuredWpm()
    : null;
}

/**
 * How far he is in a place, from the tracker's record alone, with no text loaded. null where nothing is recorded;
 * `left` is minutes, null without word counts.
 * @param {string | null} progressKey  the tracker's `v1:<bookId>:<cid>` key
 * @param {number | null} [wpm]  from {@link readingChipWpm}
 * @param {number} [words]  the item's words, where the caller has them
 * @returns {{ pct: number, left: number | null, done: boolean } | null}
 */
export function readingProgress(progressKey, wpm = null, words = 0) {
  if (!progressKey || typeof ReadingStatsStore === 'undefined' || typeof ReadingStatsStore.getProgress !== 'function') return null;
  let p = null;
  try { p = ReadingStatsStore.getProgress(progressKey); } catch (_e) { /* stats optional */ }
  if (!(p && p.b > 0 && p.c && p.c.length > 0)) return null;
  if (p.c.length >= p.b) return { pct: 100, left: 0, done: true };
  const weighted = p.tw > 0 && p.w >= 0 && p.w < p.tw;
  const fraction = weighted ? p.w / p.tw : p.c.length / p.b;
  const leftWords = weighted ? p.tw - p.w : Math.round(words * (1 - fraction));
  return { pct: Math.min(99, Math.round(fraction * 100)), left: leftWords > 0 && typeof readingMinutes === 'function' ? readingMinutes(leftWords, wpm) : null, done: false };
}

/** The minutes an item takes at the reader's pace, 0 where nothing can be counted. @param {any} item @param {number | null} [wpm] */
export function minutesOf(item, wpm = null) {
  if (typeof countItemWords !== 'function' || typeof readingMinutes !== 'function') return 0;
  const words = countItemWords(item);
  return words > 0 ? readingMinutes(words, wpm) : 0;
}

/**
 * The time nearly every item of a list takes, for the list to say once; 0 where fewer than nine in ten agree.
 * @param {any[]} items @param {number | null} [wpm] @returns {number}
 */
export function usualMinutes(items, wpm = null) {
  /** @type {Map<number, number>} */
  const n = new Map();
  for (const it of items) { const m = minutesOf(it, wpm); n.set(m, (n.get(m) || 0) + 1); }
  for (const [m, k] of n) if (m > 0 && k >= items.length * 0.9) return m;
  return 0;
}

/**
 * null when there is nothing true to show.
 * @param {any} item        corpus item (chapter / letter / entry) to count
 * @param {string | null} [progressKey]  the tracker's `v1:<bookId>:<cid>` key;
 * omit (or pass null) for the cold chip only
 * @param {number | null} [wpm]  from {@link readingChipWpm}
 * @param {number} [usual]  the list's own time ({@link usualMinutes}): an unread item that takes it says nothing
 * @returns {any} a JSX <span> or null
 */
export function readingMinChip(item, progressKey = null, wpm = null, usual = 0) {
  if (typeof countItemWords !== 'function' || typeof readingMinutes !== 'function') return null;
  const words = countItemWords(item);
  if (words <= 0) return null;
  const at = readingProgress(progressKey, wpm, words);
  if (at && !at.done) return <span className="idx-min-chip in-progress">{dotted([at.pct + '% read', at.left + ' min left'])}</span>;
  const m = readingMinutes(words, wpm);
  return m > 0 && m !== usual ? <span className="idx-min-chip">{m}{'\u00a0'}min read</span> : null;
}
