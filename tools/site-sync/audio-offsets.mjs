/**
 * site-sync: read-along follows an edited letter.
 *
 * A recording's timeline (audio-sync.js, audio-sync-sections.js) addresses the words it lights by place: the block's
 * index and the character offsets into the text the block draws. An edit moves both, and the recording has not changed,
 * so the rows are carried: each block to the block it became, each offset to where its character stands now. A row
 * whose words are gone is dropped. Only the lines of letters whose drawn text changed are written.
 *
 *   carryTimelines(src, changed)   changed: Map<letter key, { was: string[], now: string[] }>, the blocks' drawn text
 */
import { alignBlocks } from '../block-ids.mjs';

const ROW = /\[([\d.]+), (-?\d+), (-?\d+), (-?\d+), (\d+)\]/g;

/** For each character of `a`, its place in `b`, or -1; a space is where a line's end stands now, and a capital where its small letter does. @param {string} a0 @param {string} b0 @returns {Int32Array} */
export function charMap(a0, b0) {
  const plain = (/** @type {string} */ t) => t.replace(/\s/g, ' ').replace(/[A-Z]/g, (c) => c.toLowerCase()), a = plain(a0), b = plain(b0);
  const out = new Int32Array(a.length).fill(-1);
  let lo = 0, hi = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) { out[lo] = lo; lo++; }
  while (hi < a.length - lo && hi < b.length - lo && a[a.length - 1 - hi] === b[b.length - 1 - hi]) { out[a.length - 1 - hi] = b.length - 1 - hi; hi++; }
  const A = a.slice(lo, a.length - hi), B = b.slice(lo, b.length - hi), n = A.length, m = B.length;
  if (!n || !m) return out;
  if (n * m > 4e7) throw new Error('too much of the paragraph changed to follow (' + n + ' and ' + m + ' characters)');
  const w = m + 1, L = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) { if (A[i] === B[j]) { out[lo + i] = lo + j; i++; j++; } else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++; else j++; }
  return out;
}

/** @param {string} rows the row text of one letter @param {{ was: string[], now: string[] }} t @returns {string} */
export function carryRows(rows, t) {
  const to = new Map();                                         // old block -> new block
  alignBlocks(t.was.map((x) => JSON.stringify({ v: x })), t.now.map((x) => JSON.stringify({ v: x }))).forEach((o, k) => { if (o != null) to.set(o, k); });
  /** @type {Map<number, { map: Int32Array, from: Int32Array, now: string, ends: number[] }>} old place -> new, and back */ const maps = new Map();
  const kept = new Set(to.values());
  /** A paragraph and those after it that were cut from it: its text with them, when that is nearer to what it was. @param {number} b @param {number} nb */
  const pieces = (b, nb) => {
    let n = nb + 1, joined = t.now[nb];
    while (n < t.now.length && !kept.has(n)) joined += '\n' + t.now[n++];
    return Math.abs(joined.length - t.was[b].length) < Math.abs(t.now[nb].length - t.was[b].length) ? t.now.slice(nb, n) : [t.now[nb]];
  };
  /** @type {string[]} */ const out = [];
  for (const m of rows.matchAll(ROW)) {
    const b = +m[2];
    let nb = to.get(b);
    if (nb === undefined) continue;
    let s = +m[3], e = +m[4];
    if (s >= 0) {
      if (!maps.has(b)) {
        const parts = pieces(b, nb), text = parts.join('\n'), map = charMap(t.was[b], text), from = new Int32Array(text.length).fill(-1);
        map.forEach((n, o) => { if (n >= 0) from[n] = o; });
        let end = -1;
        maps.set(b, { map, from, now: text, ends: parts.map((p) => (end += p.length + 1)) });
      }
      const { map, from, now, ends } = /** @type {{ map: Int32Array, from: Int32Array, now: string, ends: number[] }} */ (maps.get(b));
      let i = s, j = e - 1;
      while (i < e && map[i] < 0) i++;
      while (j >= i && map[j] < 0) j--;
      if (i > j) continue;
      const at = map[i];
      s = at; e = map[j] + 1;
      // What the edit put against the row's first or last word is the row's too: a curly quote for a straight one,
      // a note's new number, the dash that closes "who I really am—" (the word after a dash starts the next row).
      // A mark of Words To Live By ({{nav:note:*}}) is no word: nothing of it is lit.
      while (s > 0 && from[s - 1] < 0 && !/[\s—}]/.test(now[s - 1])) s--;
      if (s < at && s > 0 && /\s/.test(now[at]) && !/[\s—}]/.test(now[s - 1])) s = at;      // (dots put against the word before the space are that word's: "pieces!... Until")
      while (e < now.length && from[e] < 0 && !/\s/.test(now[e]) && !now.startsWith('{{', e)) e++;
      while (s < e - 1 && /\s/.test(now[s])) s++;
      const part = ends.findIndex((x) => s < x), start = part ? ends[part - 1] + 1 : 0;      // the piece of the paragraph it begins in
      nb += part; e = Math.min(e, ends[part]) - start; s -= start;
    }
    out.push('[' + m[1] + ', ' + nb + ', ' + s + ', ' + e + ', ' + m[5] + ']');
  }
  return '[' + out.join(', ') + ']';
}

/**
 * A timelines file with the changed letters' rows carried. A line is `"key":[[...], ...],`; an alternate reading's line
 * is keyed by its recording, so `owner` says whose letter it reads.
 * @param {string} src @param {Map<string, { was: string[], now: string[] }>} changed @param {(key: string) => string | undefined} [owner]
 * @returns {{ src: string, letters: string[] }}
 */
export function carryTimelines(src, changed, owner = () => undefined) {
  /** @type {string[]} */ const letters = [];
  const lines = src.split('\n').map((line) => {
    const m = /^("([^"]+)":)(\[\[.*\]\])(,?\r?)$/.exec(line);
    if (!m) return line;
    const key = changed.has(m[2]) ? m[2] : owner(m[2]), t = key && changed.get(key);
    if (!t) return line;
    const rows = carryRows(m[3], t);
    if (rows !== m[3]) letters.push(m[2]);
    return m[1] + rows + m[4];
  });
  return { src: lines.join('\n'), letters };
}
