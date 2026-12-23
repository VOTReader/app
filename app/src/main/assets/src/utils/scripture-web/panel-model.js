/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/panel-model — what the docked panel lists. Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════

   The panel's modes (connection, verse, group, letter; spec 4.6) as plain
   data, so the lists are pinned without a mount: a verse's full text in the
   reader's translation, the Volumes' citations of it (excerpt and the
   endpoint that opens the letter at the citing paragraph), and the verses
   its threads go to, strongest first.

   EVERYTHING HERE IS READ AT RENDER, never frozen into the described hit:
   the panel opened before the Bible or the Volumes bundle landed fills in
   when they do (digest B5, item 14), because the panel asks again on every
   render and re-renders when a corpus lands (web-panel.jsx). The words
   (plurals, the meta line) come from describe.js.

   Free globals (resolveVerseText, translateVerse) are resolved at call
   time, the free-global pattern the rest of bundle-d uses.
   ═══════════════════════════════════════════════════════════════════════ */

import { refOfVerse, arcsTouching, chapterRange } from './pick.js';
import { clampCamera, fitPPV, verseToX } from './geometry.js';
import { citationsForVerse, letterCiteSites, endpointFor } from './vot-citations.js';
import { verseEndpoint, rangeLabel } from './describe.js';
import { psalmName } from '../chapter-name.js';

/**
 * One verse's text in the reader's translation, or '' until the Bible corpus has landed (the
 * panel re-renders when it does). The NKJV base comes from the app's resolver; translateVerse
 * swaps in the chosen edition when it is loaded and falls back to that base when it is not.
 * @param {{ bookId: string, chapter: number, verse: number }} ref
 * @param {string} [translation]  settings.translation ('nkjv' when absent, and for the Hebrew and Greek)
 * @returns {string}
 */
export function verseText(ref, translation) {
  if (!ref || typeof resolveVerseText !== 'function') return '';
  let base = '';
  try {
    base = resolveVerseText({ type: 'bible', bookId: ref.bookId, chapter: ref.chapter, verse: ref.verse }) || '';
  } catch (_e) { return ''; }
  if (!base || !translation || translation === 'nkjv' || translation === 'orig' || typeof translateVerse !== 'function') return base;
  try {
    return translateVerse(ref.bookId, ref.chapter, { n: ref.verse, text: base }, translation) || base;
  } catch (_e) { return base; }
}

/**
 * A passage in full: a verse's own words, or each verse of a range ("16 For God so loved ... 17 For
 * God did not send ...").
 * @param {any} g @param {number} verse @param {number} [verseEnd] @param {string} [translation]
 */
export function passageText(g, verse, verseEnd, translation) {
  const last = Math.min(g.total - 1, Number(verseEnd) > verse ? Number(verseEnd) : verse);
  if (last === verse) return verseText(refOfVerse(g, verse), translation);
  const parts = [];
  for (let v = verse; v <= last; v++) {
    const r = refOfVerse(g, v), text = verseText(r, translation);
    if (text) parts.push(r.verse + ' ' + text);
  }
  return parts.join(' ');
}

/**
 * A cited passage's label: "John 3:16", "John 3:16-18", "John 3:36-4:2" (ASCII hyphen, always:
 * Permanent Rule 1).
 * @param {any} g @param {number} v @param {number} [ve]
 */
export function passageLabel(g, v, ve) {
  const a = refOfVerse(g, v);
  return ve > v ? rangeLabel(a, refOfVerse(g, ve)) : a.label;
}

/**
 * The Volumes' citations of these verses, the first verse's first, one per (letter, paragraph)
 * and one per (letter, excerpt):
 * each with the passage it cites, the excerpt read from the corpus NOW ('' before it lands) and
 * the endpoint that opens the letter at the citing paragraph (vot-citations endpointFor).
 * @param {any} g
 * @param {number[]} verses  graph verse ids
 * @param {any} corpus  vot-citations' CitationCorpus (windowCorpus(window))
 */
export function citedRows(g, verses, corpus) {
  const seen = new Set();
  const out = [];
  for (const v of verses) {
    if (!(v >= 0)) continue;
    for (const c of citationsForVerse(g, v, corpus)) {
      const key = c.letterKey + '#' + c.paragraph + (c.sub ? ':' + c.sub.join(':') : '');
      // one entry per place, and one per letter for the same words: a Bible Study quotes the
      // verse in each of its sections' scripture blocks, and the panel would show it twice
      const words = c.excerpt ? c.letterKey + '|' + c.excerpt : '';
      if (seen.has(key) || (words && seen.has(words))) continue;
      seen.add(key);
      if (words) seen.add(words);
      out.push(Object.assign({}, c, { key, cites: passageLabel(g, c.verse, c.verseEnd), endpoint: endpointFor(c) }));
    }
  }
  return out;
}

/**
 * @typedef {{ index: number, here: ReturnType<typeof refOfVerse>, hereVerse: number,
 *   other: ReturnType<typeof refOfVerse>, otherVerse: number, votes: number }} ThreadRow
 */

/**
 * The threads touching a verse range at the reader's density, each as the verse it goes to,
 * strongest first (readers' votes; then the nearer, then canon order). A thread with both ends inside
 * the range is listed from its lower end. The ids are every row's arc, for the lit set.
 * @param {any} g @param {number} lo @param {number} hi  inclusive verse ids
 * @param {any} density  'famous' | 'essential'
 * @returns {{ rows: ThreadRow[], ids: number[] }}
 */
export function threadsFrom(g, lo, hi, density) {
  return threadRows(g, Array.from(arcsTouching(g, lo, hi, density, 0)), (a, b) => {
    const aIn = a >= lo && a <= hi;
    return aIn && (!(b >= lo && b <= hi) || a <= b) ? a : b;
  });
}

/**
 * Arcs as rows, strongest first: the shape threadsFrom and exitsModel share.
 * @param {any} g @param {number[]} arcs  valid arc ids
 * @param {(a: number, b: number) => number} hereOf  which foot (from a, to b) is the near end
 * @returns {{ rows: ThreadRow[], ids: number[] }}
 */
function threadRows(g, arcs, hereOf) {
  const rows = arcs.map((i) => {
    const a = g.from[i], b = g.to[i];
    const here = hereOf(a, b), other = here === a ? b : a;
    return { index: i, here: refOfVerse(g, here), hereVerse: here, other: refOfVerse(g, other), otherVerse: other, votes: g.votes[i] };
  });
  const span = (/** @type {ThreadRow} */ r) => Math.abs(r.otherVerse - r.hereVerse);
  rows.sort((x, y) => y.votes - x.votes || span(x) - span(y) || x.otherVerse - y.otherVerse);
  return { rows, ids: arcs };
}

/**
 * The chapter a group's "Zoom to <chapter>" row flies to: the chapter most of its threads' feet
 * stand in, or -1 with no threads. A tie goes to the chapter nearer `near` (a chapter index: the
 * tap's; middles compared in verses), then to the lower chapter.
 * @param {any} g @param {ArrayLike<number>} ids
 * @param {number} [near]  a chapter to break ties toward, -1 or absent for none
 */
export function zoomChapterOf(g, ids, near = -1) {
  /** @type {Map<number, number>} */
  const count = new Map();
  for (const i of Array.from(ids || [])) {
    if (!(i >= 0 && i < g.count)) continue;
    for (const v of [g.from[i], g.to[i]]) {
      const ci = g.chapterOfVerse[v];
      count.set(ci, (count.get(ci) || 0) + 1);
    }
  }
  const mid = (/** @type {number} */ ci) => { const [lo, hi] = chapterRange(g, ci); return (lo + hi + 1) / 2; };
  const at = near >= 0 && g.chapters[near] ? mid(near) : null;
  let best = -1, bestN = 0, bestD = Infinity;
  for (const [ci, n] of count) {
    const d = at === null ? 0 : Math.abs(mid(ci) - at);
    if (n > bestN || (n === bestN && (d < bestD || (d === bestD && ci < best)))) { best = ci; bestN = n; bestD = d; }
  }
  return best;
}

/** A chapter's name for the zoom row: "Isaiah 7". @param {any} g @param {number} ci */
export function chapterName(g, ci) {
  const ch = g.chapters[ci];
  return ch ? psalmName(g.books[ch[0]].title + ' ' + ch[1]) : '';
}

/**
 * One verse as the panel shows it: its reference, its full text now, and its reader endpoint.
 * @param {any} g @param {number} verse @param {string} [translation]
 */
export function verseBlock(g, verse, translation) {
  const ref = refOfVerse(g, verse);
  return { verse, ref, text: verseText(ref, translation), endpoint: verseEndpoint(ref) };
}

/**
 * Connection mode (spec 4.6): both ends in canon order with their full text, and the Volumes'
 * citations of either (the first end's first).
 * @param {any} g
 * @param {any} info  describe.js's arc (from, to, index, votes, span, prophecy)
 * @param {{ density: any, translation?: string, corpus?: any }} opts
 */
export function connectionModel(g, info, { translation, corpus }) {
  const lo = Math.min(info.from, info.to), hi = Math.max(info.from, info.to);
  const ends = [verseBlock(g, lo, translation), verseBlock(g, hi, translation)];
  return {
    ends,
    cited: citedRows(g, [lo, hi], corpus),
  };
}

/**
 * Verse mode: the verse in full, its citations, and every verse its threads go to. The ids are its
 * lit set (verse mode lights its threads, CONTRACTS section 6).
 * @param {any} g @param {number} verse
 * @param {{ density: any, translation?: string, corpus?: any, verseEnd?: number }} opts
 *   verseEnd: a range's last verse (the go-to's range)
 */
export function verseModel(g, verse, { density, translation, corpus, verseEnd }) {
  // a range (the go-to's "John 3:16-18"): the range's text, its citations and its threads
  const end = verseEnd > verse && verseEnd < g.total ? verseEnd : verse;
  const block = Object.assign(verseBlock(g, verse, translation), end > verse ? { text: passageText(g, verse, end, translation) } : null);
  const verses = [];
  for (let v = verse; v <= end; v++) verses.push(v);
  const threads = threadsFrom(g, verse, end, density);
  return Object.assign(block, { cited: citedRows(g, verses, corpus), threads });
}

/**
 * Group mode over a verse range (a chapter, a bundle): where its threads go, and the chapter its
 * zoom row flies to.
 * @param {any} g @param {number} lo @param {number} hi @param {any} density
 */
export function rangeModel(g, lo, hi, density) {
  const threads = threadsFrom(g, lo, hi, density);
  return { threads, zoom: g.chapterOfVerse[lo] };
}

/**
 * Exits mode (a chip of a "+n" pill's fan, exits.js): the lines it counts, by the verse at their FAR
 * end, strongest first. Its lines stand on the pill's cell: the near end is the one in the cell (both in:
 * the lower); without a cell, the side says it (on the 'left' the far end is the lower, g.from). The
 * zoom row flies to the cell's chapter (-1: none).
 * @param {any} g
 * @param {{ ids: ArrayLike<number>, side?: 'left'|'right'|null, cell?: {lo:number, hi:number}|null }} detail
 * @returns {{ threads: { rows: ThreadRow[], ids: number[] }, zoom: number }}
 */
export function exitsModel(g, detail) {
  const cell = detail.cell || null;
  const arcs = Array.from(detail.ids || []).filter((i) => i >= 0 && i < g.count);
  const threads = threadRows(g, arcs,
    (a, b) => (cell ? (a >= cell.lo && a <= cell.hi ? a : b) : detail.side === 'left' ? b : a));
  return { threads, zoom: cell ? g.chapterOfVerse[cell.lo] : -1 };
}

/**
 * The verses a letter cites, one row per cited passage in the order it cites them (its first
 * citation of each), each with its text now. A passage is a verse-to-verseEnd pair, the same key
 * describe.js letterOf counts as `passages`, so the list's header and the live region agree.
 * @param {any} g @param {string} letterKey @param {string} [translation]
 */
export function letterRows(g, letterKey, translation) {
  const seen = new Set();
  const rows = [];
  for (const site of letterCiteSites(g, letterKey)) {
    const key = site.verse + '-' + site.verseEnd;
    if (seen.has(key)) continue;
    seen.add(key);
    const ref = refOfVerse(g, site.verse);
    rows.push({ verse: site.verse, verseEnd: site.verseEnd, ref, label: passageLabel(g, site.verse, site.verseEnd),
      text: verseText(ref, translation), endpoint: verseEndpoint(ref), paragraph: site.paragraph });
  }
  return rows;
}

/**
 * A chapter's verse range, padded for the zoom row so the chapter fills about 70 % of the canvas
 * area (CONTRACTS section 3: the caller pads).
 * @param {any} g @param {number} ci
 * @returns {{ x0: number, x1: number } | null}
 */
export function chapterFrame(g, ci) {
  if (!g || !g.chapters[ci]) return null;
  const [lo, hi] = chapterRange(g, ci);
  const w = hi + 1 - lo;
  const pad = w * (1 / 0.7 - 1) / 2;
  return { x0: lo - pad, x1: hi + 1 + pad };
}

/**
 * A connection's frame (spec section 3, A3): both feet inside the view with 10 % side
 * margins, so the feet span 80 % of it. Never narrower than MIN_FRAME verses, so a thread between
 * neighbouring verses keeps its chapter's context in view instead of driving the camera to the
 * zoom ceiling.
 * @param {number} from @param {number} to
 */
export function connectionFrame(from, to) {
  const lo = Math.min(from, to), hi = Math.max(from, to) + 1;
  const w = Math.max(hi - lo, MIN_FRAME);
  const mid = (lo + hi) / 2;
  const half = (w / 0.8) / 2;
  return { x0: mid - half, x1: mid + half };
}

/** The narrowest connection frame, in verses (connectionFrame). */
export const MIN_FRAME = 24;

/**
 * Where flyTo leaves the camera for a target (CONTRACTS.md section 3, its pinned maths): the zoom
 * clamped to [fit, fit x cap], the target at the view's centre, then the camera's own clamp
 * (geometry.js clampCamera). A copy; the camera is not touched.
 * @param {{ x: number, ppv: number, total: number }} cam  ppv in device px a verse
 * @param {number} W  the width of the view it lands in, device px: the one the open panel leaves
 * @param {{ x0: number, x1: number } | { x: number, zoom?: number }} target  a FlyTarget
 * @param {number} cap  the zoom ceiling, a multiple of fit (web-frame.js maxZoomOf)
 * @returns {{ x: number, ppv: number, total: number, y?: number }}
 */
export function landingOf(cam, W, target, cap) {
  const fit = fitPPV(cam, W);
  const t = /** @type {any} */ (target);
  let ppv = cam.ppv, cx = t.x;
  if ('x0' in t && t.x1 > t.x0) { ppv = W / (t.x1 - t.x0); cx = (t.x0 + t.x1) / 2; }
  else if (t.zoom > 0) ppv = fit * t.zoom;
  ppv = Math.min(Math.max(ppv, fit), fit * cap);
  return clampCamera({ x: cx, ppv, total: cam.total, y: 0 }, W, cap);
}

/**
 * Whether a connection's frame holds both its feet in the view once flyTo and the clamp have had
 * their say. At fit the view holds the whole canon, so it does for every thread the zoom can reach.
 * @param {{ x: number, ppv: number, total: number }} cam
 * @param {number} W  the view's width, device px
 * @param {{ x0: number, x1: number }} frame  connectionFrame's
 * @param {number} from @param {number} to  the thread's verses
 * @param {number} cap
 */
export function frameHolds(cam, W, frame, from, to, cap) {
  const c = landingOf(cam, W, frame, cap);
  const a = verseToX(c, W, Math.min(from, to) + 0.5), b = verseToX(c, W, Math.max(from, to) + 0.5);
  return a >= 0 && b <= W;
}
