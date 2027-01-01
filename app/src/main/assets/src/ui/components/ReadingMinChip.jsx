/* ═══════════════════════════════════════════════════════════════════════
   ReadingMinChip — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   THE index-card reading chip, in one place. Two states:

     "7 min"               a cold item, at the reader's own measured pace
     "62% read · 3 min left"    an item the read tracker left a frontier inside
                           ("read" since n359: a bare 62% read like a score)

   It shipped twice — ChapterIndex and VolumeLetterIndex each carried a
   private `minChip` that had drifted into byte-identical copies — and
   History now wants the same chip on its chapter rows ([26]'s named
   remainder). Three copies is where a shared helper stops being optional,
   so both originals were replaced by calls to this one: the chip a card
   shows and the chip a history row shows cannot disagree, because there is
   only one of them.

   Cross-bundle reads stay exactly as they were: countItemWords /
   readingMinutes (word-count.js, bundle-d) and ReadingStatsStore (bundle-b)
   are resolved as free globals at CALL time and every one is guarded — a
   missing counter hides the chip rather than rendering a wrong number.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * The reader's measured words-per-minute, or null when the store hasn't
 * measured one yet (readingMinutes falls back to its 230-wpm default).
 * Hoisted out of the chip so a screen resolves it ONCE per render instead
 * of once per row.
 *
 * @returns {number | null}
 */
export function readingChipWpm() {
  return (typeof ReadingStatsStore !== 'undefined' && typeof ReadingStatsStore.measuredWpm === 'function')
    ? ReadingStatsStore.measuredWpm()
    : null;
}

/**
 * How far the reader is inside a place, from the read tracker's own record: no text file has to be loaded for it (Home's
 * Continue). null where nothing is recorded. `left` is minutes, null when the record holds no word counts and none are given.
 *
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
 * The time nearly every item of a list takes, for the list to say once: "1 min" stood on each of the 149 rows of Words To
 * Live By. 0 where fewer than nine in ten agree: there each row's own time says something.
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
 * The chip for one item, or null when there is nothing honest to show.
 *
 * @param {any} item        corpus item (chapter / letter / entry) to count
 * @param {string | null} [progressKey]  the tracker's `v1:<bookId>:<cid>` key;
 *                          omit (or pass null) for the cold chip only
 * @param {number | null} [wpm]  from {@link readingChipWpm}
 * @param {number} [usual]  the list's own time ({@link usualMinutes}): an unread item that takes it says nothing
 * @returns {any} a JSX <span> or null
 */
export function readingMinChip(item, progressKey = null, wpm = null, usual = 0) {
  if (typeof countItemWords !== 'function' || typeof readingMinutes !== 'function') return null;
  const words = countItemWords(item);
  if (words <= 0) return null;
  const at = readingProgress(progressKey, wpm, words);
  if (at && !at.done) return <span className="idx-min-chip in-progress">{at.pct}% read · {at.left} min left</span>;
  const m = readingMinutes(words, wpm);
  return m > 0 && m !== usual ? <span className="idx-min-chip">{m}{'\u00a0'}min read</span> : null;
}
