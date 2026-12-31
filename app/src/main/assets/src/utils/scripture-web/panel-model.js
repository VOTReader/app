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

   resolveVerseText is a free global, resolved at call time, the pattern
   the rest of bundle-d uses.
   ═══════════════════════════════════════════════════════════════════════ */

import { refOfVerse, threadsTouching, chapterRange } from './pick.js';
import { threadEnds, strengthOf, prophecyIndexOf } from './focus-state.js';
import { clampCamera, fitPPV, verseToX } from './geometry.js';
import { citationsForVerse, letterCiteSites, letterKeyOf, endpointFor } from './vot-citations.js';
import { verseEndpoint, rangeLabel, endpointLabel } from './places.js';
import { psalmName } from '../chapter-name.js';
import { bibleFor, gapWords, translateVerse, translationLabel, whoseWords } from '../../data/translations.js';

/**
 * One verse's text in the reader's translation, or '' until the Bible corpus has landed (the
 * panel re-renders when it does). The NKJV base comes from the app's resolver; translateVerse
 * swaps in the chosen edition when it is loaded and falls back to that base when it is not. '' too
 * where the words are nobody's (the Septuagint lacks the verse): passageText says that.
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
  return !base || translation === 'orig' ? base : translateVerse(ref.bookId, ref.chapter, { n: ref.verse, text: base }, translation);
}

/**
 * A passage in full, as the web shows it: a verse's own words, or each verse of a range ("16 For God so loved ... 17 For
 * God did not send ..."); one his Bible leaves out says whose they are ("44 (NKJV) where Their worm ..."), and so does all of a
 * New Testament passage beside the Septuagint ("(KJV) For God so loved ..."). One that is nobody's there: "Not in the Septuagint".
 * @param {any} g @param {number} verse @param {number} [verseEnd] @param {string} [translation]
 * @param {boolean} [bare]  without that, for what names them itself
 */
export function passageText(g, verse, verseEnd, translation = 'nkjv', bare) {
  const last = Math.min(g.total - 1, Number(verseEnd) > verse ? Number(verseEnd) : verse);
  const first = refOfVerse(g, verse), read = bibleFor(translation, first.bookId);
  const whose = (/** @type {any} */ r) => whoseWords(r.bookId, r.chapter, r.verse, translation);
  const parts = [];
  for (let v = verse; v <= last; v++) {
    const r = refOfVerse(g, v), text = verseText(r, translation);
    if (text) parts.push((last > verse ? r.verse + ' ' : '') + (!bare && read !== 'nkjv' && whose(r) === 'nkjv' ? '(NKJV) ' : '') + text);
  }
  if (!parts.length) return whose(first) === null ? gapWords(first.bookId, first.chapter, first.verse, translation) : '';
  return (!bare && read !== translation ? '(' + translationLabel(read) + ') ' : '') + parts.join(' ');
}

/**
 * A cited passage's label: "John 3:16", "John 3:16-18", "John 3:36-4:2" (ASCII hyphen, always:
 * Permanent Rule 1).
 * @param {any} g @param {number} v @param {number} [ve]
 */
export function passageLabel(g, v, ve) {
  const a = refOfVerse(g, v);
  return ve > v ? rangeLabel(a, refOfVerse(g, ve), g) : a.label;
}

/**
 * A verse as it is named, or the passage that runs from it to `end` ("Matthew 1:22-23", `end` its last verse).
 * @param {any} g @param {number} verse @param {number} [end]
 * @returns {ReturnType<typeof refOfVerse> & { end?: number }}
 */
export function refTo(g, verse, end) {
  const ref = refOfVerse(g, verse);
  return Number(end) > verse ? { ...ref, label: passageLabel(g, verse, end), end } : ref;
}

/**
 * One end of a thread as it is named and read: its verse, and in a prophecy the whole passage its study cites there,
 * for the data joins the passages' first verses alone.
 * @param {any} g @param {number} verse @param {number} other  the thread's other end
 */
export function endRef(g, verse, other) {
  const k = prophecyIndexOf(g, verse, other), p = k < 0 ? null : g.prophecy[k];
  const at = p && letterCiteSites(g, letterKeyOf(p)).find((s) => s.verse === verse && s.paragraph === p.p && s.sub);
  return refTo(g, verse, at ? at.verseEnd : -1);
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
 * @typedef {{ index: number, here: ReturnType<typeof endRef>, hereVerse: number,
 *   other: ReturnType<typeof endRef>, otherVerse: number, votes: number, prophecy: boolean }} ThreadRow
 */

/**
 * The threads touching a verse range, each as the verse it goes to,
 * strongest first (focus-state.strengthOf; then the nearer, then canon order). A thread with both ends inside
 * the range is listed from its lower end. The ids are every row's thread, for the lit set.
 * @param {any} g @param {number} lo @param {number} hi  inclusive verse ids
 * @param {any} [density]  every thread of the web, unless 'essential'
 * @returns {{ rows: ThreadRow[], ids: number[] }}
 */
export function threadsFrom(g, lo, hi, density = 'famous') {
  const ids = threadsTouching(g, lo, hi, density);
  const rows = ids.map((i) => {
    const [a, b] = threadEnds(g, i), aIn = a >= lo && a <= hi;
    const here = aIn && (!(b >= lo && b <= hi) || a <= b) ? a : b, other = here === a ? b : a;
    return { index: i, here: endRef(g, here, other), hereVerse: here, other: endRef(g, other, here), otherVerse: other, votes: strengthOf(g, i), prophecy: prophecyIndexOf(g, a, b) >= 0 };
  });
  const span = (/** @type {ThreadRow} */ r) => Math.abs(r.otherVerse - r.hereVerse);
  rows.sort((x, y) => y.votes - x.votes || span(x) - span(y) || x.otherVerse - y.otherVerse);
  return { rows, ids };
}

/** A chapter's name for the zoom row: "Isaiah 7". @param {any} g @param {number} ci */
export function chapterName(g, ci) {
  const ch = g.chapters[ci];
  return ch ? psalmName(g.books[ch[0]].title + ' ' + ch[1]) : '';
}

/**
 * One verse as the panel shows it, or the passage from it on: its reference, its full text now, and its reader endpoint.
 * @param {any} g @param {number} verse @param {ReturnType<typeof refTo>} ref  the verse's own, or the passage's (endRef, refTo)
 * @param {string} [translation]
 */
export function verseBlock(g, verse, ref, translation) {
  return { verse, verseEnd: ref.end, ref, text: passageText(g, verse, ref.end, translation), endpoint: verseEndpoint(ref, ref.end - verse) };
}

/**
 * Connection mode (spec 4.6): both ends in canon order with their full text, and the Volumes'
 * citations of either (the first end's first).
 * @param {any} g
 * @param {any} info  describe.js's arc (from, to, index, votes, span, prophecy)
 * @param {{ translation?: string, corpus?: any }} opts
 */
export function connectionModel(g, info, { translation, corpus }) {
  const lo = Math.min(info.from, info.to), hi = Math.max(info.from, info.to);
  const ends = [verseBlock(g, lo, endRef(g, lo, hi), translation), verseBlock(g, hi, endRef(g, hi, lo), translation)];
  return { ends, cited: citedRows(g, ends.flatMap((e) => versesOf({ lo: e.verse, hi: e.ref.end || e.verse })), corpus) };
}

/**
 * My Web's thread. One of Timothy's notes: the passage whole, then where the Volumes cite it, the
 * letter this thread goes to first. A link the reader made: its two ends, a Bible one with its words
 * now, one in the Volumes with the words kept with it; an end's own endpoint opens it, so the whole
 * passage they chose is marked.
 * @param {any} g @param {any} d  describe.js's underlay or link
 * @param {{ translation?: string, corpus?: any }} opts
 */
export function myThreadModel(g, d, { translation, corpus }) {
  if (d.kind === 'underlay') {
    const ref = refTo(g, d.verse, d.source.end), own = (/** @type {any} */ c) => c.letterKey === d.cite.letterKey || c.title === d.cite.title;
    const cited = citedRows(g, versesOf({ lo: d.verse, hi: ref.end || d.verse }), corpus);
    return { ends: [verseBlock(g, d.verse, ref, translation)], cited: cited.filter(own).concat(cited.filter((c) => !own(c))) };
  }
  return { cited: [], ends: [d.source, d.target].map((ep, i) => {
    const verse = d.verses[i], kept = ep.preview || ep.text || '';
    const verseEnd = ep.verseEnd > ep.verse ? verse + ep.verseEnd - ep.verse : verse;
    return { verse, verseEnd, ref: { label: endpointLabel(ep) }, endpoint: ep, from: verse < 0 ? ep.collection || '' : '',
      text: ep.type === 'bible' && verse >= 0 ? passageText(g, verse, verseEnd, translation) || kept : kept };
  }) };
}

/** The verses of a stretch of the Bible shelf, as citedRows reads them. @param {{ lo: number, hi: number }} s */
const versesOf = (s) => Array.from({ length: s.hi - s.lo + 1 }, (_, i) => s.lo + i);

/** A chapter on My Web: every place in the Volumes that cites it. @param {any} g @param {any} shelf @param {any} corpus */
export const chapterCited = (g, shelf, corpus) => citedRows(g, versesOf(shelf), corpus);

/**
 * Verse mode: the verse in full, its citations, and every verse its threads go to. The ids are its
 * lit set (verse mode lights its threads, CONTRACTS section 6), less what the filters hide (pick.threadsKept).
 * @param {any} g @param {number} verse
 * @param {{ translation?: string, corpus?: any, verseEnd?: number }} opts
 *   verseEnd: a range's last verse (the go-to's range)
 */
export function verseModel(g, verse, { translation, corpus, verseEnd }) {
  // a range (the go-to's "John 3:16-18"): the range's text, its citations and its threads
  const end = verseEnd > verse && verseEnd < g.total ? verseEnd : verse;
  const ref = refOfVerse(g, verse), endpoint = verseEndpoint(ref, end - verse), text = passageText(g, verse, end, translation);
  const verses = [];
  for (let v = verse; v <= end; v++) verses.push(v);
  const threads = threadsFrom(g, verse, end);
  return { verse, ref, text, endpoint, cited: citedRows(g, verses, corpus), threads };
}

/**
 * The passages a letter cites, once each, in the order it cites them. A passage is a verse-to-verseEnd
 * pair, the same key describe.js letterOf counts as `passages`, so the list's header and the live
 * region agree; its place in this list is its id, in the panel and on the web. `note`: the letter does
 * not cite it; the Matthew study set the letter beside that verse.
 * @param {any} g @param {string} letterKey
 * @returns {{ verse: number, verseEnd: number, note: boolean }[]}
 */
export function letterPassages(g, letterKey) {
  const seen = new Map();
  for (const { verse, verseEnd, kind } of letterCiteSites(g, letterKey)) {
    const key = verse + '-' + verseEnd, was = seen.get(key), note = kind === 'votNote';
    if (was) was.note = was.note && note;
    else seen.set(key, { verse, verseEnd, note });
  }
  return [...seen.values()];
}

/** Those passages as the panel lists them, each whole, in its text now.
 * @param {any} g @param {string} letterKey @param {string} [translation] */
export function letterRows(g, letterKey, translation) {
  return letterPassages(g, letterKey).map(({ verse, verseEnd, note }) => ({ verse, verseEnd, note,
    label: passageLabel(g, verse, verseEnd), text: passageText(g, verse, verseEnd, translation),
    endpoint: verseEndpoint(refOfVerse(g, verse), verseEnd - verse) }));
}

/** And as the web marks them while the letter is open: a bead where each stands, no thread of its own
 * @param {any} g @param {string} letterKey
 * @returns {import('../../ui/scripture-web/use-journey.js').PathPicture} */
export function letterPicture(g, letterKey) {
  return { ids: null, side: null, key: '',
    stops: letterPassages(g, letterKey).map((p, id) => ({ id, n: 0, kind: /** @type {'cite'} */ ('cite'), verse: p.verse, verseEnd: p.verseEnd })) };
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
