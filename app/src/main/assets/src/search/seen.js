/* ═══════════════════════════════════════════════════════════════════════
   search/seen.js — what the reader has opened or marked comes a little sooner (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   Most searches look for something read before, and this device knows what was opened, highlighted, bookmarked or noted.
   Among a search's results such a text moves up some places: never past the first one, and less the more of the results
   are known (a reader who has read it all is told nothing by that). Read from the reader's own stores when Search
   opens; nothing is counted, kept or sent.

   Measured on the 657 searches for a known text of tools/search-bench/real/refind.json (real.mjs --seen, 2026-12-23): by a
   reader who has opened a twentieth of all the texts, the one wanted among them, it is in the first three for 574
   instead of 559 and in the first five for 610 instead of 596; by one who has opened a fifth, 571 and 608. A text never
   opened loses nothing beside a twentieth, and three and five of the 657 beside a fifth.
   ═══════════════════════════════════════════════════════════════════════ */

import { COL_BY_INDEX_SC } from '../data/scripture-resolution.js';
import { keyIdOf } from '../utils/hl-keys.js';

/** @typedef {{ n: 1 | 2, ts?: number }} Known  1 opened (`ts`: when, last), 2 marked (a highlight, a bookmark, a note) */

const plainBook = (/** @type {string} */ b) => (b === 'matthew-plain' ? 'matthew' : b);

/** A letter's key; an "introduction" with its book, as its marks have it: three are three texts. @param {string} id @param {any} volKey */
const letterKey = (id, volKey) => 'lt:' + keyIdOf(id, volKey);

/**
 * The texts known, each by its key.
 * @param {{ history?: Array<{ key?: string, ts?: number, volumeScreen?: any }>, marks?: string[] }} kept  history rows, newest first
 *   (stores/history-store.js), and the keys of marked places ("letter:<id>", "bible:john:3:16", "study:matthew-5:3")
 * @returns {Map<string, Known>}
 */
export function seenTexts({ history = [], marks = [] }) {
  /** @type {Map<string, Known>} */ const seen = new Map();
  for (const h of history) {
    // a study's chapter by its own id: the index names the study by its slug. An "introduction" opened before its key named its book: by its page
    const key = h && h.key ? h.key.replace('matthew-plain', 'matthew').replace(/^st:.*:/, 'st:').replace(/^lt:(introduction)$/, (_all, id) => letterKey(id, COL_BY_INDEX_SC.get(h.volumeScreen)?.volKey)) : '';
    if (key && !seen.has(key)) seen.set(key, { n: 1, ts: h.ts });
  }
  for (const mark of marks) {
    const [kind, a, b, c] = String(mark || '').split(':');
    const study = kind === 'study' ? /^(.+)-(\d+)$/.exec(a || '') : null;
    if (kind === 'bible' && c) seen.set('v:' + plainBook(a) + ':' + b + ':' + c, { n: 2 });
    else if (study && Number(b) > 0) seen.set('v:' + study[1] + ':' + study[2] + ':' + b, { n: 2 });
    else if (a && /^(?:letter|wtlb|blessed|holy-days)$/.test(kind)) seen.set(letterKey(a, kind), { n: 2 });
  }
  return seen;
}

/** What the reader knows of a result's text, or null. @param {Map<string, Known>} seen @param {any} d @returns {Known|null} */
export function seenOf(seen, d) {
  if (d.kind === 'verse') {
    const ch = plainBook(d.bookId) + ':' + d.chapterNum;
    return seen.get('v:' + ch + ':' + d.verseNum) || seen.get('ch:' + ch) || null;
  }
  return seen.get(d.kind === 'bible-study' ? 'st:' + d.studyChapterId : letterKey(d.letterId, d.volumeId)) || null;
}

/** The results the share of known ones is read from. */
const AMONG = 50;

/**
 * The results with the texts the reader knows a little sooner: one opened at half its place, one marked at a third, as
 * far as few others are known. `known` is told of each such text, for its card, while under half of them are.
 * @template {{ doc: any }} T
 * @param {T[]} results @param {Map<string, Known>|null|undefined} seen @param {(e: T, known: Known) => void} [known] @returns {T[]}
 */
export function liftSeen(results, seen, known) {
  if (!seen || !seen.size || !results.length) return results;
  const of = results.map((e) => seenOf(seen, e.doc));
  const first = of.slice(0, AMONG);
  const share = first.filter(Boolean).length / first.length;
  if (known && (share < 0.5 || first.length < 4)) of.forEach((k, i) => { if (k) known(results[i], k); });
  const place = results.map((_, i) => { const k = of[i]; return i ? Math.max(1.5, (i + 1) / (1 + (k ? k.n * (1 - share) : 0))) : 1; });
  return results.map((_, i) => i).sort((a, b) => place[a] - place[b] || a - b).map((i) => results[i]);
}
