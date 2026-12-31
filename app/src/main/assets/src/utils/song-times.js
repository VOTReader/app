// @ts-check
/* When a song sings each line of its letter, where the published words do not say it: worked out from the sound
   (tools/song-sort/times.mjs, which writes song-times-table.js). SUNG_LINES holds songs whose words came without times, with
   every line they sing; SUNG_INSIDE those of which one line holds several of the letter's, with the lines that begin inside one.

   A song's piece: four letters that name it, one for how many lines the letter had when it was heard (what is left over of
   64), then one a line, the quarters of a second since the line before it. "_" is 62 more of them, and "-" says that the line
   is not the letter's next but the one whose number follows in two letters. */

import { SIGNS, shortId } from './song-sort.js';
import { SUNG_INSIDE, SUNG_LINES } from './song-times-table.js';

const STEP = 0.25, LINE = 62, MORE = 63;

/** @typedef {{ n: number, inside: boolean, at: { c: number, s: number }[] }} SungTimes the lines in the order they are sung, each
 *    with its second; inside: only those that begin inside a published line, and c says nothing */

/** @type {Map<string, { piece: string, inside: boolean }> | null} */
let _pieces = null;

/** @param {string} body @returns {{ c: number, s: number }[]} */
function read(body) {
  const at = [];
  for (let i = 0, c = -1, t = 0; i < body.length; i++) {
    const v = SIGNS.indexOf(body[i]);
    if (v === LINE) { c = SIGNS.indexOf(body[i + 1]) * 64 + SIGNS.indexOf(body[i + 2]) - 1; i += 2; }
    else if (v === MORE) t += LINE;
    else { t += v; at.push({ c: ++c, s: t * STEP }); }
  }
  return at;
}

/** @param {string} id */
function pieceOf(id) {
  if (!_pieces) _pieces = new Map([SUNG_LINES, SUNG_INSIDE].flatMap((t, i) => t.split(' ').map((p) => [p.slice(0, 4), { piece: p.slice(4), inside: !!i }])));
  return _pieces.get(shortId(id));
}

/** @param {string} id a song's id @returns {SungTimes | null} */
export function sungTimes(id) {
  const got = pieceOf(id);
  return got ? { n: SIGNS.indexOf(got.piece[0]), inside: got.inside, at: read(got.piece.slice(1)) } : null;
}

/** Can the words of this song, published without times, be followed all the same? @param {string} id @returns {boolean} */
export function hasSungLines(id) {
  const got = pieceOf(id);
  return !!got && !got.inside;
}

/** A song's piece of the table. @param {string} id @param {number} lines how many lines its letter has @param {{ c: number, s: number }[]} at @returns {string} */
export function shortTimes(id, lines, at) {
  let out = shortId(id) + SIGNS[lines % 64], c = -1, t = 0;
  for (const x of at) {
    if (x.c !== c + 1) out += SIGNS[LINE] + SIGNS[x.c >> 6] + SIGNS[x.c & 63];
    let v = Math.max(0, Math.round(x.s / STEP) - t);
    for (; v >= LINE; v -= LINE) { out += SIGNS[MORE]; t += LINE; }
    out += SIGNS[v];
    t += v; c = x.c;
  }
  return out;
}
