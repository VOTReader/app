/* ═══════════════════════════════════════════════════════════════════════
   read-item-facts — everything this phone keeps about one item's reading
   ═══════════════════════════════════════════════════════════════════════
   Settings > Reading progress drills from a section to a book to each of
   its chapters or letters (Corbin 2026-11-29: the "×13" moved off the index
   screens, and the settings go all the way down to the finest facts kept).
   One item's facts come from three local records, all keyed alike:

     - readItems (vot-state)        `v1:<bookId>:<item>` → times read
                                     (a full read or a full listen adds 1;
                                     a manual mark sets 1; legacy `true` = 1)
     - ReadingStatsStore.progress   the same key → the part-read frontier
                                     { b, c, t, w?, tw? }: how much of an
                                     unfinished read the tracker credited
     - HistoryStore entries         one row per visit (absent while
                                     History is off)

   Pure: callers pass the three records in, so this reads no globals except
   COL_BY_READ_KEY (to find a letter collection's index screen, the one
   field a letter's History row names its collection by).
   ═══════════════════════════════════════════════════════════════════════ */

/** The read-mark key prefix (useMarkAsRead's VERSION_ID). */
const V = 'v1';

/** @param {string} bookId @param {string | number} key */
export const readItemKey = (bookId, key) => `${V}:${bookId}:${key}`;

/**
 * Times read, as readItems holds it: a count, or legacy `true` (one read).
 * @param {Record<string, any> | null | undefined} readItems @param {string} rk
 * @returns {number}
 */
export function timesRead(readItems, rk) {
  const v = readItems ? readItems[rk] : undefined;
  if (!v) return 0;
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * The part-read frontier as plain numbers, or null when there is none worth
 * saying (no blocks credited, or every block credited: a finished read).
 * Same arithmetic as the index chip (ReadingMinChip) and History's row.
 * @param {any} p a ReadingStatsStore progress entry
 * @returns {{ pct: number, words: number | null, totalWords: number | null, at: number } | null}
 */
export function partRead(p) {
  if (!(p && p.b > 0 && Array.isArray(p.c) && p.c.length > 0 && p.c.length < p.b)) return null;
  const weighted = p.tw > 0 && p.w >= 0 && p.w < p.tw;
  const fraction = weighted ? p.w / p.tw : p.c.length / p.b;
  return {
    pct: Math.max(1, Math.min(99, Math.round(fraction * 100))),
    words: weighted ? Math.round(p.w) : null,
    totalWords: weighted ? Math.round(p.tw) : null,
    at: Number(p.t) || 0,
  };
}

/**
 * Does this History entry record a visit to `bookId`'s item `key`? Mirrors
 * how use-nav-history-tracking writes each type. A letter row from before
 * `volumeScreen` was recorded names no collection, so it matches none
 * (letter ids are not unique across collections; History's own chip makes
 * the same call).
 * @param {any} e @param {string} bookId @param {string | number} key
 * @returns {boolean}
 */
export function historyMatches(e, bookId, key) {
  if (!e || typeof e !== 'object') return false;
  const k = String(key);
  if (e.type === 'chapter') return e.bookId === bookId && String(e.chapterNum) === k;
  if (e.type === 'study-chapter') {
    if (bookId.indexOf('bible-study-') !== 0) return false;
    const slug = bookId.slice('bible-study-'.length);
    return (e.studySlug === slug || e.studyId === slug) && String(e.studyChapterId) === k;
  }
  if (e.type === 'letter') {
    const col = (typeof COL_BY_READ_KEY !== 'undefined' && COL_BY_READ_KEY) ? COL_BY_READ_KEY.get(bookId) : null;
    return !!(col && col.indexScreen && e.volumeScreen === col.indexScreen && String(e.letterId) === k);
  }
  return false;
}

/**
 * Every day one book's items were opened, by item key, newest first: each day once with its number of visits, as
 * History draws them (the store keeps every visit).
 * One pass over the history list for a whole book (not one per item).
 * @param {any[] | null | undefined} history @param {string} bookId @param {Array<string | number>} keys
 * @returns {Map<string, Array<{ ts: number, visits: number }>>}
 */
export function visitsByItem(history, bookId, keys) {
  /** @type {Map<string, Array<{ ts: number, visits: number }>>} */
  const out = new Map();
  if (!Array.isArray(history) || !history.length) return out;
  const want = new Set(keys.map(String));
  for (const e of history) {
    if (!e || typeof e !== 'object') continue;
    const k = e.type === 'chapter' ? e.chapterNum : e.type === 'letter' ? e.letterId : e.type === 'study-chapter' ? e.studyChapterId : null;
    if (k == null || !want.has(String(k)) || !historyMatches(e, bookId, k)) continue;
    const list = out.get(String(k)) || [];
    list.push({ ts: Number(e.ts) || 0, visits: Math.max(1, Math.floor(Number(e.visits) || 1)) });
    out.set(String(k), list);
  }
  for (const [k, list] of out) {
    const days = new Map();
    for (const v of list.sort((a, b) => b.ts - a.ts)) {
      const day = new Date(v.ts).toDateString(), seen = days.get(day);
      if (seen) seen.visits += v.visits; else days.set(day, v);
    }
    out.set(k, [...days.values()]);
  }
  return out;
}

/**
 * All the facts for one item.
 * @param {{ count: number, frontier: any, days: Array<{ ts: number, visits: number }> }} o
 * @returns {{ count: number, part: ReturnType<typeof partRead>, days: Array<{ ts: number, visits: number }>,
 *   visits: number, lastAt: number, firstAt: number }}
 */
export function itemFacts({ count, frontier, days }) {
  const list = Array.isArray(days) ? days : [];
  return {
    count,
    part: partRead(frontier),
    days: list,
    visits: list.reduce((n, d) => n + d.visits, 0),
    lastAt: list.length ? list[0].ts : 0,
    firstAt: list.length ? list[list.length - 1].ts : 0,
  };
}

/** "once", "twice", "13 times". @param {number} n */
export const timesWord = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : n.toLocaleString('en-US') + ' times');

/**
 * A row's one status line: "Read 13 times", "Read once · 40% into another read", "62% read", "Not read yet".
 * @param {{ count: number, part: { pct: number } | null }} f
 * @returns {string}
 */
export function itemStatus(f) {
  if (f.count > 0) return 'Read ' + timesWord(f.count) + (f.part ? ' · ' + f.part.pct + '% into another read' : '');
  if (f.part) return f.part.pct + '% read';
  return 'Not read yet';
}

/**
 * A calendar date for a fact line: "Nov 26" this year, "Nov 26, 2025" before it.
 * @param {number} ts @param {number} [now]
 * @returns {string}
 */
export function factDate(ts, now) {
  const d = new Date(ts);
  const thisYear = new Date(now == null ? Date.now() : now).getFullYear();
  return d.toLocaleDateString('en-US', d.getFullYear() === thisYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "3:14 PM". @param {number} ts */
export const factTime = (ts) => new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
