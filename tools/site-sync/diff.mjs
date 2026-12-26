/**
 * site-sync: two token lists laid side by side (tokens.mjs), and what differs between them.
 *
 *   align(a, b)            the pairs of tokens that are the same words, in order (Myers)
 *   differences(a, b, opt) [{ kind, a0, a1, b0, b1, app, site }]
 *     words   the characters differ (or a gap between them: "am - the" / "am—the", "“ Letter ”" / "“Letter”")
 *     style   the same characters, drawn in another style, underlined, or in another size
 *     mark    a footnote's mark is missing, added or stands elsewhere
 *     break   the same words, but a paragraph, stanza or line starts at another place
 * `app` and `site` quote the place with a few words around it, so a line can be read, listed (accepted.json) and compared.
 */
/** @typedef {import('./tokens.mjs').Token} Token */
/** @typedef {{ kind: 'words' | 'style' | 'mark' | 'break', a0: number, a1: number, b0: number, b1: number, app: string, site: string }} Difference */

const key = (/** @type {Token} */ t) => (t.fn !== undefined ? '\u0001' : /** @type {string} */ (t.w));

/** Myers' O(ND) over the tokens' characters. @param {Token[]} a @param {Token[]} b @returns {Array<[number, number]>} */
export function align(a, b) {
  const A = a.map(key), B = b.map(key), n = A.length, m = B.length;
  /** @type {Array<[number, number]>} */ const pairs = [];
  let lo = 0, hi = 0;
  while (lo < n && lo < m && A[lo] === B[lo]) { pairs.push([lo, lo]); lo++; }
  while (hi < n - lo && hi < m - lo && A[n - 1 - hi] === B[m - 1 - hi]) hi++;
  const N = n - lo - hi, M = m - lo - hi, max = N + M, off = max + 1;
  let V = new Int32Array(2 * max + 3);
  /** @type {Int32Array[]} */ const trace = [];
  let found = -1;
  for (let d = 0; d <= max && found < 0; d++) {
    trace.push(V.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[lo + x] === B[lo + y]) { x++; y++; }
      V[off + k] = x;
      if (x >= N && y >= M) { found = d; break; }
    }
  }
  /** @type {Array<[number, number]>} */ const mid = [];
  let x = N, y = M;
  for (let d = found; d > 0; d--) {
    const v = trace[d], k = x - y;
    const pk = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? k + 1 : k - 1;
    const px = v[off + pk], py = px - pk;
    while (x > px && y > py && x > 0 && y > 0 && A[lo + x - 1] === B[lo + y - 1]) { x--; y--; mid.push([lo + x, lo + y]); }
    x = px; y = py;
  }
  while (x > 0 && y > 0) { x--; y--; mid.push([lo + x, lo + y]); }
  mid.reverse();
  pairs.push(...mid);
  for (let h = hi; h > 0; h--) pairs.push([n - h, m - h]);
  return pairs;
}

/** The tokens as they read, for a person. @param {Token[]} toks @param {number} from @param {number} to */
export function read(toks, from, to) {
  let s = '';
  for (let i = Math.max(0, from); i < Math.min(toks.length, to); i++) {
    const t = toks[i];
    s += (i > from && t.brk === 3 ? ' ¶ ' : i > from && t.brk ? ' / ' : t.gap && i > from ? ' ' : '') + (t.fn !== undefined ? '⟦⟧' : t.w);
  }
  return s;
}
const names = /** @type {Record<string, string>} */ ({ t: 'plain', i: 'italic', b: 'bold', h: 'upright bold', c: 'small capitals', l: 'a link', T: 'underlined', I: 'italic, underlined', B: 'bold, underlined', H: 'upright bold, underlined', C: 'small capitals, underlined', L: 'a link, underlined' });
const sizes = /** @type {Record<string, string>} */ ({ s: ', small', l: ', large' });
/** How a character of a word is drawn. @param {Token} t @param {number} k */
const drawn = (t, k) => names[/** @type {string} */ (t.st)[k]] + (sizes[(t.sz || '')[k]] || '');
/** The first character of a word drawn another way there; -1: none. (The page does not say which of its links open a letter.) @param {Token} s @param {Token} t */
const redrawn = (s, t) => (s.st === t.st && s.sz === t.sz ? -1 : /** @type {string} */ (s.st).split('').findIndex((c, k) => {
  const d = /** @type {string} */ (t.st)[k], link = /l/i.test(c + d);
  return (link ? (c < 'a') !== (d < 'a') : c !== d) || (sizes[(s.sz || '')[k]] || '') !== (sizes[(t.sz || '')[k]] || '');
}));
const words = ['', 'line', 'stanza', 'paragraph'];

/**
 * @param {Token[]} a the app's @param {Token[]} b the site's
 * @param {{ breaks?: boolean, styles?: boolean, pairs?: Array<[number, number]> }} [opt] what to look at besides the words and the marks
 * @returns {Difference[]}
 */
export function differences(a, b, opt = {}) {
  const pairs = opt.pairs || align(a, b);
  /** @type {Difference[]} */ const out = [];
  const add = (/** @type {Difference['kind']} */ kind, /** @type {number} */ a0, /** @type {number} */ a1, /** @type {number} */ b0, /** @type {number} */ b1, /** @type {string} */ app, /** @type {string} */ site) => out.push({ kind, a0, a1, b0, b1, app, site });
  const hunk = (/** @type {number} */ a0, /** @type {number} */ a1, /** @type {number} */ b0, /** @type {number} */ b1) => {
    const onlyMarks = a.slice(a0, a1).every((t) => t.fn !== undefined) && b.slice(b0, b1).every((t) => t.fn !== undefined);
    add(onlyMarks ? 'mark' : 'words', a0, a1, b0, b1, read(a, a0 - 2, a1 + 2), read(b, b0 - 2, b1 + 2));
  };
  let i = 0, j = 0;
  for (const [x, y] of [...pairs, /** @type {[number, number]} */ ([a.length, b.length])]) {
    if (x > i || y > j) hunk(i, x, j, y);
    i = x + 1; j = y + 1;
    if (x >= a.length || y >= b.length) break;
    const s = a[x], t = b[y];
    if (s.brk !== t.brk && x && y) { if (opt.breaks !== false) add('break', x, x + 1, y, y + 1, (words[s.brk] || 'no break') + ' before: ' + read(a, x, x + 5), (words[t.brk] || 'no break') + ' before: ' + read(b, y, y + 5)); }
    if (!!s.gap !== !!t.gap && x && y && !s.brk && !t.brk) add('words', x, x + 1, y, y + 1, read(a, x - 2, x + 2), read(b, y - 2, y + 2));
    const at = opt.styles === false || s.fn !== undefined ? -1 : redrawn(s, t);
    if (at >= 0) {
      const last = out[out.length - 1];
      const how = drawn(s, at) + '>' + drawn(t, at);
      if (last && last.kind === 'style' && last.a1 === x && last.b1 === y && last.app.startsWith(how + ': ')) { last.a1 = x + 1; last.b1 = y + 1; last.app = how + ': ' + read(a, last.a0, x + 1); last.site = how + ': ' + read(b, last.b0, y + 1); } else add('style', x, x + 1, y, y + 1, how + ': ' + read(a, x, x + 1), how + ': ' + read(b, y, y + 1));
    }
  }
  return out;
}
