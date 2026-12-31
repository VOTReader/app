// How much of its text a song sings, and where in it it begins: what tells a version of the whole letter from one of a part.
import { lay } from './proof.mjs';

const SLIP = 6;              // fewer of the text's words than this, left out in a row, are a slip or another translation's
const PIECE = 25;            // with one piece this long left out it is not the whole text
const SOME = 0.1;            // nor with a tenth of it gone in shorter ones
const INSTEAD = 12;          // a song that says up to this many other words between two places says them for the text's own
const CHANCE = 5;            // fewer words than this, far from the rest, stand there by chance

/** The places of a song's words, without the few that stand alone: [the song's word, its place] in runs that go on through the text. */
function* solid(/** @type {number[]} */ laid) {
  /** @type {[number, number][]} */
  let run = [];
  for (let k = 0; k <= laid.length; k++) {
    if (k < laid.length && laid[k] < 0) continue;
    const last = run[run.length - 1];
    if (last && (k === laid.length || laid[k] <= last[1] || laid[k] - last[1] > INSTEAD || k - last[0] > INSTEAD)) { if (run.length >= CHANCE) yield run; run = []; }
    if (k < laid.length) run.push([k, laid[k]]);
  }
}

/**
 * The page's head (title, date, who spoke), a heading and a question put to The Lord are not counted: hardly any song sings them.
 * @param {{ w: string[], start: boolean[] }} song its words (proof.mjs songWords) @param {import('./texts.mjs').Text} text
 * @returns {{ n: number, pt: [number, number] | null, left: [number, number][] }} n how many of the text's words it sings; pt
 *   null for the whole text, else how much of it and where it begins, in hundredths; left the pieces it leaves out, [from, how many]
 */
export function partOf({ w, start }, text) {
  const from = text.head + (text.lead || 0), size = text.w.length - from;
  const sung = new Uint8Array(size + 1);
  let k = -1, p = -1, n = 0;                        // the last word laid down, and its place
  for (const run of solid(lay(w, start, [text.w]))) {
    for (const [at, place] of run) {
      const q = place - from, other = at - k - 1;
      if (q > p && other <= INSTEAD) for (let i = q - 1, left = other; i > p && i >= 0 && left > 0; i--, left--) sung[i] = 1;
      if (q >= 0) sung[q] = 1;
      k = at; p = q;
    }
  }
  /** @type {[number, number][]} */
  const left = [];
  let run = 0, first = -1;
  for (let i = 0; i <= size; i++) {
    if (i < size && !sung[i]) { run++; continue; }
    if (run >= SLIP) left.push([i - run, run]);
    run = 0;
    if (i < size) { n++; if (first < 0) first = i; }
  }
  const whole = !left.some((x) => x[1] >= PIECE) && left.reduce((a, x) => a + x[1], 0) <= SOME * size;
  const share = (/** @type {number} */ x) => Math.min(99, Math.round((100 * x) / Math.max(1, size)));
  return { n, pt: whole || !n ? null : [Math.max(1, share(n)), share(first)], left };
}

/**
 * The same, of the text a key names; a chapter in the translation the song follows most closely.
 * @param {{ w: string[], start: boolean[] }} song @param {import('./texts.mjs').Text[]} texts @param {string} key
 * @returns {ReturnType<typeof partOf> | null} null when no text has that key, or the song says none of it
 */
export function partIn(song, texts, key) {
  /** @type {ReturnType<typeof partOf> | null} */
  let best = null;
  for (const t of texts) { if (t.key !== key) continue; const p = partOf(song, t); if (p.n && (!best || p.n > best.n)) best = p; }
  return best;
}
