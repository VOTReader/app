/* ═══════════════════════════════════════════════════════════════════════
   search/wordings.js — a line in any translation's words (2026-12-31)
   ═══════════════════════════════════════════════════════════════════════
   Corbin (2026-12-31): "Searches should also sprawl across all translations ... if there's a word for word match for a
   different translation, that's okay and expected and should be handled with grace, maybe displaying that particular
   search (both in results and after opening) in their searched translation". He had typed "The lord will keep your life"
   reading the BSB, and Psalm 121:7 stood last on the page.

   The index holds the reader's own Bible (and the KJV's words, kjv-twin.js). This holds every verse as each of the app's
   English translations prints it, in one file (semantic/wordings-<sha8>.bin, written by tools/build-wordings.mjs, 7 MB): the words to
   search and the text a card shows are the same data, so a verse found in another Bible is shown in it at once, with no
   signal too. The search worker reads it (worker-ops.js) and lets it go when nobody searches; node reads it in place.

   THE FILE, unpacked: a line of JSON (what is in it, in which order), the printed words, the old spellings, the verses.
   A verse is its wordings one after the other, each as what it changes in an earlier one of the same verse: a byte naming
   that one (ALONE: none, NONE: the translation lacks the verse), then
     0          the rest of that one, and the end      1          the end
     2..63      n-1 words of that one                  64..79     n-63 of its words left out
     80..207    a word (n-80)                          208..251   a word, two bytes      252..255   a word, three bytes
   ═══════════════════════════════════════════════════════════════════════ */

import { ARCHAIC_NORMALIZE, spelt, NUMBER_FOLD, PRONOUN_BARE } from './tokenize.js';
import { NAMES, isLord, comparedAs, lineAsCompared, bare, asTyped, printsAs } from './compared.js';

export const NONE = 254, ALONE = 255;
/** How long the worker holds them after the last search in them: some 25 MB. */
export const KEPT_MS = 5 * 60 * 1000;
/** The first word a code of two bytes, and of three, stands for. */
export const TWO = 128, THREE = TWO + (252 - 208) * 256;

/** @typedef {{ ids: string[], count: number, words: string[], terms: string[], id: Map<string, number>, fold: Int32Array, old: Map<string, string>, says: number[][], body: Uint8Array, from: Uint32Array,
 *   post: Uint16Array, mask: Uint16Array, pFrom: Uint32Array, books: Array<[string, number[]]>, first: Map<string, number[]> }} Wordings */

const utf8 = (/** @type {Uint8Array} */ b) => new TextDecoder().decode(b);

/** The most words a wording has; the longest verse here has 97. */
const LONGEST = 256;
/** A verse's wordings as they are read: translation by translation, LONGEST places each, and how many words each has (-1: none). */
const ROOM = { words: new Int32Array(LONGEST * 16), size: new Int32Array(16) };

/** Reads a verse into ROOM. @param {Uint8Array} b @param {number} p where it starts @param {number} n translations @returns {number} where the next one does */
function readVerse(b, p, n) {
  const T = ROOM.words, S = ROOM.size;
  for (let e = 0; e < n; e++) {
    const r = b[p++], a = e * LONGEST;
    if (r === NONE) { S[e] = -1; continue; }
    let i = r * LONGEST, o = a;
    for (;;) {
      const c = b[p++];
      if (c === 1) break;
      if (!c) { for (const z = r * LONGEST + S[r]; i < z;) T[o++] = T[i++]; break; }
      if (c < 64) for (let k = c - 1; k > 0; k--) T[o++] = T[i++];
      else if (c < 80) i += c - 63;
      else if (c < 208) T[o++] = c - 80;
      else if (c < 252) T[o++] = TWO + (c - 208) * 256 + b[p++];
      else { T[o++] = THREE + (c - 252) * 65536 + b[p] * 256 + b[p + 1]; p += 2; }
    }
    S[e] = o - a;
  }
  return p;
}

/** A verse's wordings as the numbers of their printed words, null for a translation without it. @param {Wordings} W @param {number} v @returns {Array<Int32Array|null>} */
export function wordingsAt(W, v) {
  readVerse(W.body, W.from[v], W.ids.length);
  return W.ids.map((_, e) => (ROOM.size[e] < 0 ? null : ROOM.words.slice(e * LONGEST, e * LONGEST + ROOM.size[e])));
}

/** Verses read before the worker looks for other work. */
const TURN = 1500;
/** Letters with marks round them. */
const PLAIN = /^[^A-Za-z0-9\u00C0-\uFFFF]*([A-Za-z]+)[^A-Za-z0-9\u00C0-\uFFFF]*$/;

/**
 * The file, unpacked, made ready to search: every word's verses, each with the translations that say it there.
 * @param {ArrayBuffer} buf
 * @returns {Generator<void, Wordings>} in steps (shares.js atOnce, or a turn between each)
 */
export function* openWordings(buf) {
  const all = new Uint8Array(buf), nl = all.indexOf(10);
  const head = JSON.parse(utf8(all.subarray(0, nl)));
  let at = nl + 1;
  const take = (/** @type {number} */ n) => all.subarray(at, (at += n));
  const words = utf8(take(head.words)).split('\n');
  const old = new Map(utf8(take(head.old)).split('\n').map((l) => /** @type {[string, string]} */ (l.split('\t'))));
  const body = take(head.body).slice();
  yield;
  // each printed word as the words it says ("house," house; "LORD’s" lords; "—" none; "Beth-el" two, and found as one as well; "for ever",
  // which the file has as one with a no-break space in it, one, and found as two as well)
  /** @type {Map<string, number>} */ const id = new Map();
  /** @type {string[]} */ const terms = [];
  const idOf = (/** @type {string} */ w) => { let n = id.get(w); if (n === undefined) { n = terms.push(w) - 1; id.set(w, n); } return n; };
  /** @type {number[][]} */ const says = [], many = [];
  const fold = new Int32Array(words.length), today = (/** @type {string} */ w) => comparedAs(old.get(bare(w)) || w);
  for (let i = 0; i < words.length; i++) {
    const m = PLAIN.exec(words[i]), w = m ? m[1].toLowerCase() : '';
    // (a word nothing is made of stands for itself: most of them, and a tenth of the time)
    if (w && !old.has(w) && !ARCHAIC_NORMALIZE[w] && !NUMBER_FOLD[w] && !PRONOUN_BARE[w] && !NAMES[w] && !w.endsWith('nt')) { fold[i] = idOf(spelt(w)); continue; }
    const said = today(words[i]).map(idOf), two = words[i].split('\u00a0');
    fold[i] = said.length === 1 && !two[1] ? said[0] : -says.push(said);
    if (fold[i] < 0) many.push(said.concat(two[1] ? two.flatMap(today).map(idOf) : said[0] === undefined ? [] : idOf(said.map((x) => terms[x]).join(''))));
    if (i % 20000 === 19999) yield;
  }
  yield;
  const count = head.books.reduce((/** @type {number} */ n, /** @type {any} */ b) => b[1].reduce((/** @type {number} */ x, /** @type {number} */ y) => x + y, n), 0);
  const from = new Uint32Array(count), first = new Map();
  let v0 = 0;
  for (const [b, chapters] of head.books) first.set(b, chapters.map((/** @type {number} */ n) => { const v = v0; v0 += n; return v; }));
  // the words of each verse, once each, with who says them; then turned round
  const E = head.ids.length, size = new Uint32Array(terms.length + 1), here = new Uint16Array(terms.length), seen = new Uint16Array(4096), end = new Uint32Array(count);
  const T = ROOM.words, S = ROOM.size;
  /** @type {number[]} */ const said = [], who = [];
  for (let v = 0, p = 0; v < count; v++) {
    from[v] = p;
    p = readVerse(body, p, E);
    let k = 0;
    for (let e = 0; e < E; e++) {
      const bit = 1 << e;
      for (let i = e * LONGEST, z = i + S[e]; i < z; i++) {
        const f = fold[T[i]];
        if (f >= 0) { if (!here[f]) seen[k++] = f; here[f] |= bit; } else for (const t of many[-f - 1]) { if (!here[t]) seen[k++] = t; here[t] |= bit; }
      }
    }
    for (let i = 0; i < k; i++) { const t = seen[i]; said.push(t); who.push(here[t]); size[t + 1]++; here[t] = 0; }
    end[v] = said.length;
    if (v % TURN === TURN - 1) yield;
  }
  for (let t = 0; t < terms.length; t++) size[t + 1] += size[t];
  const post = new Uint16Array(said.length), mask = new Uint16Array(said.length), put = size.slice();
  for (let v = 0, i = 0; v < count; v++) for (; i < end[v]; i++) { const k = put[said[i]]++; post[k] = v; mask[k] = who[i]; }
  return { ids: head.ids, count, words, terms, id, fold, old, says, body, from, books: head.books, first, post, mask, pFrom: size };
}

/** The place of a verse: [book, chapter, verse]. @param {Wordings} W @param {number} v @returns {[string, number, number]} */
export function placeOf(W, v) {
  for (const [b, chapters] of W.books) {
    const first = /** @type {number[]} */ (W.first.get(b)), last = chapters.length - 1;
    if (v >= first[last] + chapters[last]) continue;
    let c = 0;
    while (c < last && first[c + 1] <= v) c++;
    return [b, c + 1, v - first[c] + 1];
  }
  return ['', 0, 0];
}

/** A wording's words as they are compared, and the printed word each is of. @param {Wordings} W @param {Int32Array} t */
function compared(W, t) {
  /** @type {number[]} */ const toks = [], at = [];
  const the = W.id.get('the');
  const put = (/** @type {number} */ x, /** @type {number} */ i) => {
    if (toks[toks.length - 1] === the && isLord(W.terms[x])) { toks.pop(); at.pop(); }
    toks.push(x); at.push(i);
  };
  t.forEach((w, i) => { const f = W.fold[w]; if (f >= 0) put(f, i); else for (const x of W.says[-f - 1]) put(x, i); });
  return { toks, at };
}

const NOTHING = new Int32Array(0);
/** Typed words, at least, for a line to be looked for word for word. */
const RUN_MIN = 3;
/** ...or two that each say something ("loving kindness"), the second typed this far at least. */
const PAIR_LAST = 4;
/** Verses read for the line as typed, and the most given back: of the line and the words, and of the near ones. */
const READ = 600, MOST = 200, NEAR_MOST = 24;
/** A longer line than this is looked for as a line, not as its words in any order. */
const WORDS_LONGEST = 4;
/** The translation in its own old spelling, whose words stand in the others as they are typed today. */
const OLD = 'gnv';

/**
 * @typedef {[string, string, number, number]} Say  a translation, a verse in it, and where in its words the typed ones stand (from, to)
 * @typedef {{ place: [string, number, number], says: Say[] }} Found  a verse some translations word as typed, the best known first
 * @typedef {{ place: [string, number, number], mass: number, says: Say[] }} Near
 *   a verse holding most of the typed words' weight: `mass` of it, and what every translation says there
 * @typedef {{ typed: string, own: string, ownNew: string, small: string[], forms?: string[][], book?: string, chapters?: [number, number] }} Ask
 *   `own`: the Bible he reads, whose verses the search has read itself (`ownNew`: in the New Testament, beside the Septuagint);
 *   `small`: words that say nothing by themselves; `forms`: each typed word's other forms (align.js), for the near ones
 * @typedef {{ line: Found[], words: Found[], near: Near[], weight: number[] }} Answer
 *   nothing, when his own Bible prints the line as typed; `weight`: what each typed word weighs, for the near ones
 */

/** The verses other translations word as typed. @param {Wordings} W @param {Ask} ask @returns {Answer} */
export function findWordings(W, { typed, own, ownNew, small, forms, book, chapters }) {
  // (a line of the Geneva's, spelled as it is there, is its words of today)
  const q = lineAsCompared(typed.split(/\s+/).map((w) => W.old.get(bare(w)) || w).join(' ')), m = q.length, last = q[m - 1], V = W.count, no = new Set(small);
  /** @type {Answer} */ const out = { line: [], words: [], near: [], weight: [] };
  const ids = q.map((w) => W.id.get(w) ?? -1), half = (/** @type {number} */ t) => W.terms[t].startsWith(last);
  let lo = 0, hi = V;
  if (book) {
    const at = W.first.get(book), b = W.books.find((x) => x[0] === book);
    if (!at || !b) return out;
    const [c0, c1] = chapters || [1, at.length], z = Math.min(c1, at.length) - 1;
    lo = at[c0 - 1]; hi = at[z] + b[1][z];
  }
  const newFrom = /** @type {number[]} */ (W.first.get('matthew'))[0];
  const his = (/** @type {number} */ v) => (v < newFrom ? own : ownNew), mine = (/** @type {number} */ v) => 1 << W.ids.indexOf(his(v));
  /** The verses saying each of `which`, with the translations that say them all. @param {number[]} which @returns {Array<[number, number]>} */
  const saying = (which) => {
    /** @type {Map<number, number>|null} */ let at = null;
    for (const t of [...new Set(which)].sort((a, b) => W.pFrom[a + 1] - W.pFrom[a] - W.pFrom[b + 1] + W.pFrom[b])) {
      /** @type {Map<number, number>} */ const now = new Map();
      for (let i = W.pFrom[t]; i < W.pFrom[t + 1]; i++) {
        const v = W.post[i], e = (at ? at.get(v) || 0 : -1) & W.mask[i];
        if (e && v >= lo && v < hi) now.set(v, e);
      }
      at = now;
    }
    return [...(at || [])].sort((a, b) => a[0] - b[0]);
  };
  /** What the translations in `who` say at a verse: `where` in it the typed words stand, by its words as they are compared. */
  const read = (/** @type {number} */ v, /** @type {number} */ who, /** @type {(c: { toks: number[], at: number[] }, e: number) => number[]|null} */ where) => wordingsAt(W, v).flatMap((t, e) => {
    const c = t && who & (1 << e) ? compared(W, t) : null, at = c && where(c, e);
    return c && at ? [/** @type {Say} */ ([W.ids[e], Array.from(/** @type {Int32Array} */ (t), (w) => W.words[w]).join(' '), c.at[at[0]], c.at[at[1] - 1] + 1])] : [];
  });

  // THE LINE AS TYPED, the last word as far as it goes, by its letters from the start of a word on: "Beth-el" is "Bethel" and "for
  // ever" is "forever". A verse said to its end goes on in the next one. When his own Bible prints it so, nobody else is needed.
  if (m >= RUN_MIN || (m === 2 && last.length >= PAIR_LAST && !q.some((w) => no.has(w)))) {
    const start = ids.slice(0, m - 1).slice(0, 5), line = q.join(''), raw = asTyped(typed), letters = (/** @type {number[]} */ ts) => ts.map((t) => W.terms[t]).join('');
    let of = saying(start);   // (none, when a word of it is in no Bible)
    if (of.length > READ) {
      // (a line of small words, "do not be afraid": of the thousands of verses that have them, those that have the last one too)
      const ends = new Int32Array(V);
      W.terms.forEach((_, t) => { for (let i = W.pFrom[t]; half(t) && i < W.pFrom[t + 1]; i++) ends[W.post[i]] |= W.mask[i]; });
      of = of.filter(([v, who]) => who & ends[v]);
    }
    for (const [v, who] of of.slice(0, READ)) {
      const says = read(v, who | mine(v), ({ toks }, e) => {
        const said = letters(toks);
        for (let i = 0, from = 0; i < toks.length; from += W.terms[toks[i++]].length) {
          let on = said.slice(from), z = i;
          if (i < toks.length - 1 && line.startsWith(on) && v + 1 < V) on += letters(compared(W, wordingsAt(W, v + 1)[e] || NOTHING).toks);
          if (!on.startsWith(line)) continue;
          for (let n = line.length; n > 0 && z < toks.length;) n -= W.terms[toks[z++]].length;
          return [i, z];
        }
        return null;
      });
      if (says.some(([e, text, a, z]) => e === his(v) && printsAs(raw, text.split(' ').slice(a, z), true) === raw.length)) return { ...out, line: [] };
      if (says.length && out.line.length < MOST) out.line.push({ place: placeOf(W, v), says });
    }
  }
  if (out.line.length) return out;

  // THE LINE WITH ITS SLIPS, as a Bible not here has it: the verses holding most of its weight, for the page to line up
  // with it word by word (other-bibles.js).
  if (forms && forms.length === m) {
    const w = ids.map((t) => { const d = t < 0 ? 0 : W.pFrom[t + 1] - W.pFrom[t]; return d ? Math.log(1 + (V - d + 0.5) / (d + 0.5)) : 0; }), sum = () => w.reduce((a, b) => a + b, 0);
    // a word no Bible has weighs what the others do; the last one, half typed, nothing
    const mean = sum() / (w.filter(Boolean).length || 1);
    w.forEach((x, i) => { if (!x && (i < m - 1 || !W.terms.some((_, t) => half(t)))) w[i] = mean; });
    // how much of it each translation has of a verse, a word once
    const E = W.ids.length, mass = new Float32Array(V * E), by = new Int8Array(V * E).fill(-1), all = sum(), old = W.ids.indexOf(OLD);
    forms.forEach((f, i) => {
      for (const x of f) {
        const t = W.id.get(x);
        if (t !== undefined) for (let k = W.pFrom[t]; k < W.pFrom[t + 1]; k++) for (let e = 0, m = W.mask[k]; m; e++, m >>= 1) {
          const a = W.post[k] * E + e;
          if (m & 1 && by[a] !== i) { by[a] = i; mass[a] += w[i] / all; }
        }
      }
    });
    /** @type {Array<[number, number, number]>} */ const most = [];
    for (let v = lo; v < hi; v++) {
      let top = 0, who = 0;
      for (let e = 0; e < E; e++) if (e !== old) top = Math.max(top, mass[v * E + e]);
      if (!(top >= 0.6)) continue;   // (no number: the typed words are in no Bible, only others like them)
      for (let e = 0; e < E; e++) if (e !== old && mass[v * E + e] > top - 0.1) who |= 1 << e;
      most.push([v, top, who]);
    }
    // (of two that have as much, the shorter)
    const size = (/** @type {number} */ v) => (v + 1 < V ? W.from[v + 1] : W.body.length) - W.from[v];
    out.near = most.sort((a, b) => b[1] - a[1] || size(a[0]) - size(b[0])).slice(0, NEAR_MOST).map(([v, top, who]) => ({ place: placeOf(W, v), mass: top, says: read(v, who | mine(v), (c) => [0, c.toks.length]) }));
    out.weight = w;
  }

  // ALL ITS WORDS, in any order, where his own Bible has not all of them. (Those it says over and over need no other's.)
  const said = q.some((w) => !no.has(w)) ? ids.filter((_, i) => !no.has(q[i])) : ids;
  if (m && m <= WORDS_LONGEST) {
    const where = saying(said), others = where.filter(([v, who]) => !(who & mine(v))), need = new Set(said);
    if (where.length - others.length < MOST) {
      out.words = others.slice(0, MOST).map(([v, who]) => ({ place: placeOf(W, v), says: read(v, who, ({ toks }) => {
        // the fewest words they all stand in
        let best = [0, toks.length];
        /** @type {Map<number, number>} */ const lastAt = new Map();
        toks.forEach((x, i) => { if (!need.has(x)) return; lastAt.set(x, i); const a = Math.min(...lastAt.values()); if (lastAt.size === need.size && i + 1 - a < best[1] - best[0]) best = [a, i + 1]; });
        return best;
      }) }));
    }
  }
  return out;
}
