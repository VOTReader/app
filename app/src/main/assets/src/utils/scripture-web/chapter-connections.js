/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/chapter-connections — the Scripture Web as a list (A7)
   Cluster F (bundle-d since lz1). Pure.

   A device that cannot draw the web (no WebGL2, or a GPU reset Chrome never
   restores) used to get a dead end: "The web can't be drawn right now", Try
   again, Go back. This is what it gets instead (2026-09-22): the threads the
   Famous view would draw at one chapter, grouped by the verse IN the chapter,
   strongest first inside each group. Each row names the other end and its
   tier (Essential = the strongest cut, the rest Famous). Same data, same
   ranking (pick.js nearbyThreads), just read instead of drawn.
   ═══════════════════════════════════════════════════════════════════════ */

import { arcsTouching, nearbyThreads, chapterRange, refOfVerse, nearbyChapter } from './pick.js';
import { threadEnds } from './focus-state.js';
import { endRef } from './panel-model.js';

/**
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {number} chapterIndex
 * @returns {{ total:number, groups:Array<{ verse:ReturnType<typeof refOfVerse>,
 *   rows:Array<{ index:number, other:ReturnType<typeof endRef>, tier:'essential'|'famous' }> }> }}
 */
export function chapterConnections(g, chapterIndex) {
  if (!g || !g.chapters || !g.chapters[chapterIndex]) return { total: 0, groups: [] };
  const [lo, hi] = chapterRange(g, chapterIndex);
  const essential = new Set(arcsTouching(g, lo, hi, 'essential', 0));
  /** @type {Map<number, any[]>} */
  const byVerse = new Map();
  let total = 0;
  for (const i of nearbyThreads(g, lo, hi, 'famous', null)) {
    const [a, b] = threadEnds(g, i);
    const here = a >= lo && a <= hi ? a : b;
    const there = here === a ? b : a;
    if (!byVerse.has(here)) byVerse.set(here, []);
    /** @type {any[]} */ (byVerse.get(here)).push({ index: i, other: endRef(g, there, here), tier: essential.has(i) ? 'essential' : 'famous' });
    total++;
  }
  const groups = [...byVerse.keys()].sort((x, y) => x - y)
    .map((v) => ({ verse: refOfVerse(g, v), rows: /** @type {any[]} */ (byVerse.get(v)) }));
  return { total, groups };
}

/**
 * The chapter a live web was on, for the list that replaces it when its context is lost for good
 * (w4: a reader at Romans 8:28 with its panel open was dropped at John 3): the open card's verse
 * (a verse, a chapter, a connection's near end), else the chapter at the camera's lens.
 * -1 when it knows none.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {any} detail  the open card (describe.js), or null
 * @param {any} cam  the canon camera, or null
 * @param {number} width  the canvas width, device px
 * @returns {number} chapter index, or -1
 */
export function webChapter(g, detail, cam, width) {
  if (!g || !g.chapterOfVerse || !(g.total > 0)) return -1;
  const d = detail;
  const v = !d ? -1 : d.kind === 'verse' ? d.verse : d.kind === 'chapter' ? d.lo
    : d.kind === 'arc' ? (d.far === 'to' ? d.from : d.to) : -1;
  if (v >= 0 && v < g.total) return g.chapterOfVerse[v];
  return cam && width > 0 ? nearbyChapter(g, cam, width) : -1;
}

/**
 * Where the list opens: the reader's last Bible chapter when the web knows it,
 * else John 3, else the first chapter.
 * @param {import('./decode.js').ScriptureGraph} g
 * @param {string | null | undefined} bookId
 * @param {number | null | undefined} chapterNum
 * @returns {number} chapter index
 */
export function startChapter(g, bookId, chapterNum) {
  const find = (/** @type {any} */ id, /** @type {any} */ num) => {
    const bi = g.books.findIndex((b) => b.id === id);
    return bi < 0 ? -1 : g.chapters.findIndex((ch) => ch[0] === bi && ch[1] === num);
  };
  const mine = bookId ? find(bookId, Number(chapterNum)) : -1;
  if (mine >= 0) return mine;
  const john3 = find('john', 3);
  return john3 >= 0 ? john3 : 0;
}
