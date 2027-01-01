/* ═══════════════════════════════════════════════════════════════════════
FindInUnit (bundle-d)
═══════════════════════════════════════════════════════════════════════
A unit opened from search (a letter, a WTLB / Blessed / Holy Days entry, an Answers topic, a study chapter) marks every place
the search words appear and carries a small pill to step between them: "flood  2 of 3 ‹ › ×"; at the unit's top, before a
step, it counts them: "flood  3 places ‹ › ×".

WHAT IT READS. The unit's own reading blocks as rendered: the elements under the host's body (mainRef) keyed with the unit's
annotation prefix (`letter:<id>:` / `wtlb:<id>:`), footnote numbers, controls and hidden text skipped, block elements and line
breaks read as a space. The rest of the body (the footnote list, Related Topics, the songs) is not the text, and the search
never indexed it. The places are the search's own (VotSearchMini.findPlaces over that text, with the terms the result card
marked): the same runs a card lists, the rarer word leading when the words never meet.

HOW IT MARKS. The CSS Custom Highlight API, like ReadAlongHighlight: Ranges over the text nodes, registered as
::highlight(vot-find) (every place) and ::highlight(vot-find-current) (the place being looked at), and what search matched for
a typed word (a form, a synonym, one of His names) apart, as ::highlight(vot-find-related): a place holding only those is
counted apart, "1 of 2 · 4 related" (splitPlaces). No DOM mutation, so annotations, selection and the read detector are
untouched. A browser without the API (iOS before 17.2) still gets the pill and the stepping, unmarked. A DOM change under the
body rebuilds the Ranges, debounced.

HOW IT MOVES. A step is the reader's own tap, so it scrolls as the search landing does: one scrollTo on the `.screen-scroll`
container, the one-shot class of write that the lease in use-autoscroll.js's header leaves with the finger. The place goes 40%
down the view, clear of the pill. The first place is the one the reader tapped; once the host's landing scroll has settled
(and no scroll restore is running) it is brought into view only if the landing left it out. A passage found by its meaning may
hold none of the words: then no place is the one tapped, the page stays where it landed, and the passage's sentence is marked
as a landing is (::highlight(vot-find-passage)) until the first step.

Live pane only (never an inert peek: one registration per highlight name), portaled to <body> like the autoscroll pill, so the
strip of pages does not carry it off.

FIND IN THIS LETTER. The ⋯ menu's (utils/page-menu.js) opens the same pill with a text field where the search words sit. What
the reader types is found by the same findPlaces over the same text and marked with the same highlights (typedFind: the words
typed, a phrase of them, small words dropped among real ones); Enter steps to the next place, Shift+Enter the previous one, ×
or Escape / Android Back (the modal registry) closes it, and "No matches" says so in the count's own place, with Search where
the arrows were. The first place is the first one from where the reader is reading (the top of the view as the field opened).
Closing it, a new unit or a new search landing ends it: nothing of it outlives the unit it was typed in.
═══════════════════════════════════════════════════════════════════════ */

import { scrollBehavior } from '../../utils/reduced-motion.js';
import { usePageMenu } from '../../utils/page-menu.js';
import { markStopWords } from '../screens/search-model.js';
import { IconFrame, UiIcon } from './UiIcon.jsx';
import { canHighlight } from '../../utils/css-highlight.js';
import { foldLower } from '../../utils/fold-accents.js';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';
import { turnCard } from '../../utils/landing-mark.js';
import { focusPlace, pageHeading, focusHeading } from '../../utils/focus-return.js';

const HL_ALL = 'vot-find';
const HL_CURRENT = 'vot-find-current';
/** What search matched for a typed word (a form, a synonym, one of His names): a dotted underline, no wash. */
const HL_REL = 'vot-find-related';
/** The passage a card quoted that holds none of the typed words (it was found by its meaning): marked as a landing is. */
const HL_PASSAGE = 'vot-find-passage';
/** Text in these is not the unit's words: footnote numbers, controls, icons. */
const SKIP = '.fn-ref, sup, button, svg, [aria-hidden="true"], script, style';
/** A study's headings, its cards' names, the passages and letters its notes name: words of the unit, though no highlight can be put on them. */
const NAMES = '.study-heading, .prophecy-group-label, .prophecy-card-sublabel, .scripture-ref-text, .inline-note-cite, .vot-note-letter, .inline-vot-letter';
/** So are a letter's words in a note that opens it. */
const QUOTED = '.vot-note-excerpt, .inline-vot-excerpt';
/** What the reader has folded, a study's card or a topic's section, and a note cut to its first lines: its words are the page's, and a step to them opens it (reveal). */
const FOLDED = '.prophecy-card-body.collapsed, .ans-fold[hidden], .footnote-list-item:not([data-open]) > .footnote-list-words[data-long]';
const PLACE_LEN = 120;
const LETTER = /\p{L}/u;
/** Letters, and Hebrew's vowel points and accents after them: nobody types those, so they are not read. */
const POINTED = /([^\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]+)[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]*/g;
/** @param {string} s */
const unpointed = (s) => s.replace(POINTED, '$1');

/** flat[start, end) is the node's own text from `at`; `to` is where that ends with its last letter's points. @typedef {{ node: Text, start: number, end: number, at: number, to: number }} Seg */

/**
 * The unit's words as the reader sees them, and where each run of them lives:
 * `flat` joins the text nodes in document order (a block element, a line
 * break and a hidden run break it with one space), `segs` maps flat offsets
 * back to text nodes. With `keyPrefix`, only the blocks whose data-hl-key
 * starts with it are read (the outermost ones; a hidden one is skipped, but not one in a folded card), NAMES and QUOTED.
 * @param {Element | null} root
 * @param {string} [keyPrefix]
 * @param {Element | null} [before]  what stands before the unit's blocks and is read with them (a letter's introduction)
 * @returns {{ flat: string, segs: Seg[] }}
 */
export function readUnitText(root, keyPrefix, before) {
  /** @type {Seg[]} */
  const segs = [];
  let flat = '';
  if (!root) return { flat, segs };
  const sep = () => { if (flat && !/\s$/.test(flat)) flat += ' '; };
  const view = root.ownerDocument && root.ownerDocument.defaultView;
  /** @param {Element} el */
  const walk = (el) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) {
        const t = /** @type {Text} */ (c);
        if (!t.data) continue;
        for (const m of t.data.matchAll(POINTED)) {
          segs.push({ node: t, start: flat.length, end: flat.length + m[1].length, at: m.index, to: m.index + m[0].length });
          flat += m[1];
        }
        continue;
      }
      if (c.nodeType !== 1) continue;
      const e = /** @type {Element} */ (c);
      if (e.tagName === 'BR') { sep(); continue; }
      if (e.matches(SKIP)) continue;
      const display = view ? view.getComputedStyle(e).display : 'inline';
      if (display === 'none' && !e.matches(FOLDED)) continue;
      const block = display !== 'contents' && !display.startsWith('inline');
      if (block) sep();
      walk(e);
      if (block) sep();
    }
  };
  if (!keyPrefix) { walk(root); return { flat, segs }; }
  /** @param {Element} el */
  const hidden = (el) => {
    for (let n = /** @type {Element | null} */ (el); n && n !== root; n = n.parentElement) {
      if (view && view.getComputedStyle(n).display === 'none' && !n.matches(FOLDED)) return true;
    }
    return false;
  };
  if (before) { walk(before); sep(); }
  const blocks = [...root.querySelectorAll('[data-hl-key], ' + NAMES + ', ' + QUOTED)];
  // Two Bibles side by side are found in row by row: a verse, then the same one beside it.
  const verse = (/** @type {Element} */ b) => Number((b.getAttribute('data-hl-key') || '').split(':').pop()) || 0;
  if (root.querySelector('.is-beside')) blocks.sort((a, b) => verse(a) - verse(b));
  for (const b of blocks) {
    if (!b.matches(NAMES + ', ' + QUOTED) && !(b.getAttribute('data-hl-key') || '').startsWith(keyPrefix)) continue;
    const outer = b.parentElement && b.parentElement.closest('[data-hl-key]');
    if (outer && root.contains(outer)) continue;
    if (hidden(b)) continue;
    sep();
    walk(b);
    sep();
  }
  return { flat, segs };
}

/**
 * A Range over flat[a, b), or null when either end falls between text nodes.
 * @param {Seg[]} segs
 * @param {number} a
 * @param {number} b
 * @returns {Range | null}
 */
export function rangeFor(segs, a, b) {
  const find = (/** @type {number} */ i) => {
    let lo = 0;
    let hi = segs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (i < segs[mid].start) hi = mid - 1;
      else if (i >= segs[mid].end) lo = mid + 1;
      else return segs[mid];
    }
    return null;
  };
  const sa = find(a);
  const sb = find(b - 1);
  if (!sa || !sb) return null;
  const r = sa.node.ownerDocument.createRange();
  r.setStart(sa.node, sa.at + a - sa.start);
  r.setEnd(sb.node, b === sb.end ? sb.to : sb.at + b - sb.start);
  return r;
}

/**
 * Where the landing excerpt (search-index text, whitespace squashed) starts in
 * `flat`: at the longest head of it that stands there, of 40 characters at most
 * and 12 at least, in a squashed copy of flat mapped back. -1 when absent. A
 * sentence's end counts as a space: the index closes a prophecy's name with a
 * period the page has not, and the head cut off before it, "YahuShua Is a
 * Descendant", opened the first of the four names that begin so.
 * @param {string} flat
 * @param {string} excerpt
 * @returns {number}
 */
export function locate(flat, excerpt) {
  const want = unpointed(String(excerpt || '')).replace(/[\s.?!]+/g, ' ').trim();
  if (!want) return -1;
  let sq = '';
  /** @type {number[]} */
  const map = [];
  let space = true;
  for (let i = 0; i < flat.length; i++) {
    if (/[\s.?!]/.test(flat[i])) {
      if (!space) { sq += ' '; map.push(i); space = true; }
    } else {
      sq += flat[i]; map.push(i); space = false;
    }
  }
  for (let len = Math.min(40, want.length); len >= Math.min(12, want.length); len--) {
    const at = sq.indexOf(want.slice(0, len));
    if (at >= 0) return map[at];
  }
  return -1;
}

/** @param {string} flat @param {number} i  the end of the word a hit starts */
function wordEnd(flat, i) {
  while (i < flat.length && LETTER.test(flat[i])) i++;
  return i;
}

/**
* The place the landing's own words hold: the one its excerpt overlaps, the one holding its start first (a few characters
* of slack for the index-vs-page drift; a card groups its places around what its snippet already shows, so a tapped place
* can start inside one of these rather than at its start). -1 when it holds none of the words found: a passage found by its
* meaning, which no place stands for, not even the nearest.
* @param {Array<{ start: number, span: number }>} places
* @param {number} at   where the excerpt starts
* @param {number} len  its length
* @returns {number}
*/
export function placeIn(places, at, len) {
  if (at < 0) return -1;
  const holds = (/** @type {number} */ a, /** @type {number} */ b) => places.findIndex((p) => a <= p.start + p.span + 3 && b >= p.start - 3);
  const own = holds(at, at);
  return own >= 0 ? own : holds(at, at + Math.max(0, len));
}

/** The longest stretch marked as the passage landed on. */
const PASSAGE_MAX = 240;
/** The sentence at `at`, or a heading or a card's name whole, as a range: what a landing that holds none of the words found is marked by. */
function passageAt(/** @type {string} */ flat, /** @type {Seg[]} */ segs, /** @type {number} */ at) {
  const on = segs.find((g) => at < g.end);
  if (on && on.node.parentElement && on.node.parentElement.closest(NAMES)) return rangeFor(segs, at, on.end);
  const stop = Math.min(flat.length, at + PASSAGE_MAX);
  let end = at;
  while (end < stop && !/[.!?…]/.test(flat[end])) end++;
  while (end < stop && /[.!?…"”’)\]]/.test(flat[end])) end++;
  if (end === stop && stop < flat.length) end = Math.max(at + 1, flat.lastIndexOf(' ', stop));
  return rangeFor(segs, at, end);
}

/**
 * What the reader typed into the find field, as the pill's find: the words, and the
 * words as one phrase when there are several (a run of them leads its place). A small
 * word typed among real ones ("the flood") is glue, as the search card treats it
 * (expandSnippetTerms): only the real words count. Every word is one the reader typed,
 * so nothing is counted apart as related. null until a word of two letters is typed.
 * @param {string} q
 * @param {Set<string> | null} [stop]  the words a card does not mark (markStopWords)
 * @returns {{ terms: string[], label: string, typed: string[] } | null}
 */
export function typedFind(q, stop) {
  const label = unpointed(String(q || '')).replace(/\s+/g, ' ').trim();
  const words = (label.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'’]*/gu) || []).filter((w) => w.length >= 2);
  if (!words.length) return null;
  const real = stop ? words.filter((w) => !stop.has(w)) : words;
  const own = real.length ? real : words;
  const terms = words.length > 1 ? [words.join(' ')].concat(own.filter((w) => w !== words.join(' '))) : own;
  return { terms, label, typed: own };
}

/**
 * Where the reader is reading: the flat offset of the first text that ends below the
 * top of the view (the top 8% is under the bar's edge). 0 without a scroller or layout.
 * @param {Element} root
 * @param {Seg[]} segs
 * @returns {number}
 */
function readingAt(root, segs) {
  const sc = root.closest('.screen-scroll');
  if (!sc) return 0;
  const sr = sc.getBoundingClientRect();
  const edge = sr.top + sr.height * 0.08;
  for (const s of segs) {
    const el = s.node.parentElement;
    if (!el || el.closest(FOLDED)) continue;   // a closed section's words have boxes as if they stood there
    const r = el.getBoundingClientRect();
    if (r.bottom > edge && (r.top !== 0 || r.bottom !== 0)) return s.start;
  }
  return 0;
}

/** A line as its bare words, a space about each. @param {string} s */
const wordsOf = (s) => ' ' + foldLower(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';

/**
 * A place's words as they are marked: where the text says them as they were typed they are one run, the small words between them
 * with them ("holidays of men"), and about them where it says the whole line ("I do not change"); else each stands alone. The
 * related ones always do.
 * @param {string} flat
 * @param {Array<{ idx: number, len: number, rel?: boolean }>} hits  in text order
 * @param {string} label  what was typed
 * @returns {Array<{ from: number, to: number, rel: boolean }>}
 */
export function runsOf(flat, hits, label) {
  const said = wordsOf(label);
  /** @type {Array<{ from: number, to: number, rel: boolean }>} */ const runs = [];
  let own = /** @type {{ from: number, to: number, rel: boolean } | null} */ (null);
  for (const h of hits) {
    const to = wordEnd(flat, h.idx + h.len);
    if (own && !h.rel && (to <= own.to || said.includes(wordsOf(flat.slice(own.from, to))))) { own.to = Math.max(own.to, to); continue; }
    const run = { from: h.idx, to, rel: !!h.rel };
    runs.push(run);
    if (!h.rel) own = run;
  }
  for (const r of runs) {
    if (r.rel) continue;
    let { from, to } = r;
    for (let m; (m = /[\p{L}\p{N}'’]+[^\p{L}\p{N}]*$/u.exec(flat.slice(Math.max(0, from - 40), from))) && said.includes(wordsOf(flat.slice(from - m[0].length, to)));) from -= m[0].length;
    for (let m; (m = /^[^\p{L}\p{N}]*[\p{L}\p{N}'’]+/u.exec(flat.slice(to, to + 40))) && said.includes(wordsOf(flat.slice(from, to + m[0].length)));) to += m[0].length;
    if (wordsOf(flat.slice(from, to)) === said) { r.from = from; r.to = to; }
  }
  return runs;
}

/**
 * The steps of what was typed into the field. Where the page says it as typed, each time is one, as in a browser's find ("God" in
 * four verses in a row is four, "God said" is not every "God"); where it does not, a single word's runs are, or the places several meet.
 * @param {string} flat
 * @param {Array<{ start: number, span: number, hits: Array<{ idx: number, len: number, rel?: boolean }> }>} places  findPlaces' own
 * @param {{ label: string, typed: string[] }} find  typedFind's
 */
export function typedSteps(flat, places, find) {
  const met = places.map((p) => ({ start: p.start, span: p.span, runs: runsOf(flat, p.hits, find.label) }));
  const each = met.flatMap((p) => p.runs.map((w) => ({ start: w.from, span: w.to - w.from, runs: [w] })));
  const label = wordsOf(find.label).trimEnd();
  const said = label.lastIndexOf(' ') > 0 ? each.filter((s) => wordsOf(flat.slice(s.start, s.start + s.span)).startsWith(label)) : [];
  return said.length ? said : new Set(find.typed).size < 2 ? each : met;
}

/** The API is there (chrome 105+, Safari 17.2+). */
function canMark() {
  return canHighlight();
}

function unmark() {
  if (!canMark()) return;
  /** @type {any} */ (CSS).highlights.delete(HL_ALL);
  /** @type {any} */ (CSS).highlights.delete(HL_CURRENT);
  /** @type {any} */ (CSS).highlights.delete(HL_REL);
  /** @type {any} */ (CSS).highlights.delete(HL_PASSAGE);
}

/**
 * @param {Array<{ ranges: Range[], rel: Range[], near?: boolean }>} places  the places the pill steps through
 * @param {number} cur
 * @param {Range[]} [related]  the related words of the places it does not step through
 * @param {Range | null} [passage]  the passage landed on, while no place is current
 */
function mark(places, cur, related = [], passage = null) {
  if (!canMark()) return;
  const H = /** @type {any} */ (window).Highlight;
  const rest = [];
  const rel = related.slice();
  for (let i = 0; i < places.length; i++) {
    // a related place stepped to (no place holds a word typed) is marked as the current one, else as related
    if (i !== cur) (places[i].near ? rel : rest).push(...places[i].ranges);
    rel.push(...places[i].rel);
  }
  const all = new H(...rest);
  all.priority = 1;
  const now = new H(...(places[cur] ? places[cur].ranges : []));
  now.priority = 2;
  const near = new H(...rel);
  near.priority = 1;
  /** @type {any} */ (CSS).highlights.set(HL_ALL, all);
  /** @type {any} */ (CSS).highlights.set(HL_CURRENT, now);
  /** @type {any} */ (CSS).highlights.set(HL_REL, near);
  if (passage) /** @type {any} */ (CSS).highlights.set(HL_PASSAGE, new H(passage));
  else /** @type {any} */ (CSS).highlights.delete(HL_PASSAGE);
}

/**
* Exact places and related ones. The places holding a word the reader typed are the places the pill counts and steps through; a
* place holding only what search matched for one (a word form, a synonym, one of His names: a hit's `rel`) is counted apart and
* marked apart. With no place of a typed word, the related places are the ones it steps through. Pure.
* @template {{ ranges: Range[], rel: Range[] }} P
* @param {P[]} places  every place, in text order
* @returns {{ steps: Array<P & { near?: boolean }>, aside: Range[], related: number, relOnly: boolean }}
*/
export function splitPlaces(places) {
  const exact = places.filter((p) => p.ranges.length);
  const near = places.filter((p) => !p.ranges.length);
  if (!exact.length) return { steps: near.map((p) => ({ ...p, ranges: p.rel, rel: [], near: true })), aside: [], related: 0, relOnly: near.length > 0 };
  /** @type {Range[]} */
  const aside = [];
  for (const p of near) aside.push(...p.rel);
  return { steps: exact, aside, related: near.length, relOnly: false };
}

/** Where a range is on screen; its text's element where a Range cannot say. */
function rectOf(/** @type {Range} */ range) {
  if (typeof range.getBoundingClientRect === 'function') return range.getBoundingClientRect();
  const el = range.startContainer && range.startContainer.parentElement;
  return el ? el.getBoundingClientRect() : null;
}

/**
* The part of the scroller the reader can see the unit's text in. Its top is where the page stops being covered (the sticky back
* row and its title band), found by asking the page what is under the column's centre; without that answer, 8% down. Its bottom
* is above the soft keyboard (Chrome and the PWA shrink the visual viewport for it) and above the find pill (lifted over the
* keyboard in the APK).
* @param {Element} root  the unit's body
* @param {Element} sc  its scroller
* @returns {{ sr: DOMRect, top: number, bottom: number }}
*/
function viewOf(root, sc) {
  const sr = sc.getBoundingClientRect();
  let bottom = sr.bottom;
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (vv && vv.height > 0) bottom = Math.min(bottom, vv.offsetTop + vv.height);
  const pill = document.querySelector('.find-pill');
  if (pill) {
    const p = pill.getBoundingClientRect();
    if (p.height > 0 && p.top > sr.top) bottom = Math.min(bottom, p.top - 8);
  }
  let top = sr.top + sr.height * 0.08;
  if (typeof document.elementFromPoint === 'function' && sr.height > 0) {
    const rr = root.getBoundingClientRect();
    const x = rr.left + rr.width / 2;
    // covered: under something pinned over the page (sticky or fixed), not just page content above the text
    const pinned = (/** @type {Element} */ el) => {
      for (let n = /** @type {Element | null} */ (el); n && n !== sc; n = n.parentElement) {
        const pos = getComputedStyle(n).position;
        if (pos === 'sticky' || pos === 'fixed') return true;
      }
      return false;
    };
    // (the row of "Back to results" and the title under it let a tap through beside their words, so they are asked for by name)
    const bars = [...sc.querySelectorAll('.back-hint-row, .mini-title.shown')].map((b) => b.getBoundingClientRect()).filter((b) => b.height > 0);
    for (let y = Math.max(sr.top + 2, ...bars.map((b) => b.bottom)); y < bottom; y += 6) {
      const el = document.elementFromPoint(x, y);
      if (el && (root.contains(el) || !pinned(el))) { top = y; break; }
    }
  }
  return { sr, top, bottom: Math.max(top, bottom) };
}

/** The folded card, section or note opened for the place before: folded again when the find goes on from it ("beth" on the way to
 *  "bethlehem"), so the reader's folds stay as he left them but for the one he ends at. */
let lent = /** @type {Element | false} */ (false);
/** Open it, or fold it: now, since it is measured next, and by the button before it, for the page to know. @param {Element} words */
function turn(words) {
  if (words.matches('.footnote-list-words')) {
    const row = /** @type {HTMLElement} */ (words.parentElement);
    row.toggleAttribute('data-open');
    ReactDOM.flushSync(() => { /** @type {HTMLElement} */ (row.querySelector('.footnote-list-fold')).click(); });   // drawn a moment later, it stopped Safari's scroll to the place
    return words;
  }
  if (!words.matches('.ans-fold')) return turnCard(words);
  words.toggleAttribute('hidden');
  /** @type {HTMLElement} */ (words.previousElementSibling).click();
  return words;
}

/**
 * Scroll a place 40% down the reading view (one reader-initiated write).
 * @param {Element} root
 * @param {{ ranges: Range[] }} place  none: the words typed are not here
 * @param {boolean} [far]  only when it is out of the comfortable view
 */
function reveal(root, place, far) {
  const sc = root.closest('.screen-scroll'), el = place && place.ranges.length ? place.ranges[0].startContainer.parentElement : null;
  if (lent && !lent.contains(el)) { if (lent.isConnected && !lent.matches(FOLDED)) turn(lent); lent = false; }
  const shut = el && el.closest(FOLDED);
  if (shut) lent = turn(shut);
  if (sc && el) sc.dispatchEvent(new Event('vot:found'));   // a voice reading here leaves the page to him (ReadAlongHighlight.jsx)
  if (!sc || !el || (far && inView(root, place))) return;
  const r = rectOf(place.ranges[0]);
  if (!r || (r.top === 0 && r.bottom === 0)) return;
  const v = viewOf(root, sc);
  const sr = v.sr;
  // jsdom and a scroller with no layout keep the plain 40% of its height
  const at = sr.height > 0 ? (v.top - sr.top) + (v.bottom - v.top) * 0.4 : sr.height * 0.4;
  const top = sc.scrollTop + (r.top - sr.top) - at;
  sc.scrollTo({ top: Math.max(0, top), behavior: /** @type {ScrollBehavior} */ (scrollBehavior()) });
}

/**
 * Is the place in the comfortable part of the view (not under the top edge,
 * not under the pill or the keyboard)?
 * @param {Element} root
 * @param {{ ranges: Range[] }} place
 */
function inView(root, place) {
  const sc = root.closest('.screen-scroll');
  if (!sc || !place || !place.ranges.length) return true;
  const r = rectOf(place.ranges[0]);
  if (!r) return true;
  const v = viewOf(root, sc);
  const sr = v.sr;
  return r.top >= v.top && r.bottom <= Math.min(sr.bottom - sr.height * 0.22, v.bottom);
}

/**
 * @param {Object} props
 * @param {any} props.anchor  the host's surpriseAnchor; a search landing carries `find: { terms, label }`
 * @param {string} props.unitId  the unit on screen (the anchor names the one it was made for)
 * @param {{ current: Element | null }} props.mainRef  the unit's body
 * @param {string} [props.noun]  "letter", "entry", "topic", "chapter": the pill's accessible name
 * @param {{ current: Element | null }} [props.beforeRef]  what stands before it and is read with it
 * @param {string} [props.keyPrefix]  the unit's block keys ('letter:<id>:'): only those blocks are read
 */
export function FindInUnit({ anchor, unitId, mainRef, beforeRef, noun = 'letter', keyPrefix = '' }) {
  const searchFind = (anchor && anchor.type === 'excerpt' && !anchor.found && anchor.find && Array.isArray(anchor.find.terms) && anchor.find.terms.length
    && (!anchor.letterId || anchor.letterId === unitId)) ? anchor.find : null;
  const [closed, setClosed] = React.useState(false);
  const [count, setCount] = React.useState(0);
  const [cur, setCur] = React.useState(0);
  const [related, setRelated] = React.useState({ n: 0, only: false });
  // Find in this letter (idea 160): the field is open (`asking`), what it holds (`q`), and the find it makes (`typed`).
  const [asking, setAsking] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [typed, setTyped] = React.useState(/** @type {{ terms: string[], label: string, typed: string[] } | null} */ (null));
  /** @type {{ current: Array<{ start: number, span: number, ranges: Range[], rel: Range[], near?: boolean }> }} */
  const placesRef = React.useRef([]);
  /** @type {{ current: Range[] }} the related words of the places the pill does not step through */
  const asideRef = React.useRef([]);
  const curRef = React.useRef(0);
  /** the landing's passage, where it holds none of the words found; null once a place is stepped to */
  const passageRef = React.useRef(/** @type {Range | null} */ (null));
  /** the reader has stepped to a place since the landing */
  const steppedRef = React.useRef(false);
  /** where the reader was reading as the field opened (a flat offset): a typed find starts there */
  const fromRef = React.useRef(0);
  const inputRef = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  const find = asking ? typed : (closed ? null : searchFind);
  const fromSearch = !asking;
  const active = !!find;

  // A new landing (or a new unit under the same anchor) opens a fresh find, and a new search's words replace typed ones.
  React.useEffect(() => {
    setClosed(false);
    if (searchFind) { setAsking(false); setQ(''); setTyped(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- searchFind is anchor.find: the anchor is its identity.
  }, [anchor, unitId]);
  // ...and a typed find belongs to the unit it was typed in.
  React.useEffect(() => { setAsking(false); setQ(''); setTyped(null); }, [unitId]);

  // The field's words, a beat after the last key, as the pill's find (the same terms object while they mean the same).
  React.useEffect(() => {
    if (!asking) return undefined;
    const t = setTimeout(() => {
      const next = typedFind(q, markStopWords(/** @type {any} */ (window).VotSearchData));
      setTyped((o) => (o && next && o.terms.join('\u0001') === next.terms.join('\u0001') ? o : next));
    }, 150);
    return () => clearTimeout(t);
  }, [q, asking]);

  /** The field opens empty from the ⋯ menu; a tap on the words of a search opens it with them, marked to be typed over. */
  const openAsk = (words = '') => {
    const root = mainRef.current;
    fromRef.current = root ? readingAt(root, readUnitText(root, keyPrefix, beforeRef && beforeRef.current).segs) : 0;
    setQ(words);
    setTyped(null);
    setAsking(true);
    lent = false;
  };
  const openAskRef = React.useRef(openAsk);
  openAskRef.current = openAsk;
  // lw-check-7 #11 (TalkBack): Done goes with the pill, and focus fell to <body> ("Webview"). Focus that was in the
  // pill goes to the block of the place it was at, else the page's heading.
  const landFocus = () => {
    const a = document.activeElement;
    if (!(a instanceof Element) || !a.closest('.find-pill')) return;
    const p = placesRef.current[curRef.current];
    const r = p && p.ranges && p.ranges[0];
    const n = r && r.startContainer;
    const el = n && (n.nodeType === 1 ? /** @type {Element} */ (n) : n.parentElement);
    const block = /** @type {HTMLElement | null} */ (el && el.closest('[data-hl-key]'));
    setTimeout(() => {
      const now = document.activeElement;
      if (now && now !== document.body) return;
      if (!(block && focusPlace(block))) focusHeading(pageHeading());
    }, 0);
  };
  // Done with the words he searched for: kept on the landing itself, so that Back from a link opened since does not bring them again.
  const done = () => { landFocus(); if (anchor) anchor.found = true; setClosed(true); };
  const closeAsk = () => { done(); setAsking(false); setQ(''); setTyped(null); };

  // The ⋯ menu's "Find in this letter", while this unit is the one on screen.
  const menuItems = React.useMemo(() => [{ key: 'find-in-unit', label: 'Find in this ' + noun, icon: /** @type {'find'} */ ('find'), onSelect: () => openAskRef.current() }], [noun]);
  usePageMenu(menuItems);
  // Escape and Android Back close the field through the registry (the single dispatcher), never a listener here.
  useModalRegistry({ id: 'find-in-unit', dismiss: closeAsk, active: asking });
  // The field takes the focus as it opens (the menu that opened it has closed).
  React.useEffect(() => {
    if (asking && inputRef.current) { inputRef.current.focus(); inputRef.current.select(); }
  }, [asking]);

  /** The place he is on, kept on the landing itself: Back finds it among those in view. @param {number} i -1: on none */
  const standAt = (i) => {
    curRef.current = i;
    if (fromSearch && anchor && placesRef.current[i]) anchor.on = placesRef.current[i].start;
  };

  React.useEffect(() => {
    if (!active) return undefined;
    const root = mainRef.current;
    const sm = /** @type {any} */ (window).VotSearchMini;
    if (!root || !sm || typeof sm.findPlaces !== 'function') return undefined;
    let first = true;
    if (fromSearch) lent = false;
    steppedRef.current = false;
    // a landing whose excerpt this text does not hold: where the page came to rest says which place it is on (below)
    let unplaced = false;
    // a page come back to stands where it was read to, not at the place it was once opened at (utils/scroll-key.js landingMade)
    let back = false;
    const build = () => {
      const { flat, segs } = readUnitText(root, keyPrefix, beforeRef && beforeRef.current);
      /** @type {Array<{ start: number, span: number, ranges: Range[], rel: Range[] }>} */
      const found = [];
      // `typed`: the words the reader typed, so a hit says whether it is one of them (findPlaces' `rel`)
      const hit = sm.findPlaces(flat, find.terms, PLACE_LEN, Array.isArray(find.typed) ? find.typed : undefined);
      for (const p of fromSearch ? hit.map((/** @type {any} */ a) => ({ ...a, runs: runsOf(flat, a.hits, find.label || '') })) : typedSteps(flat, hit, find)) {
        /** @type {Range[]} */ const ranges = [];
        /** @type {Range[]} */ const rel = [];
        for (const w of p.runs) {
          const r = rangeFor(segs, w.from, w.to);
          if (r) (w.rel ? rel : ranges).push(r);
        }
        if (ranges.length || rel.length) found.push({ start: p.start, span: p.span, ranges, rel });
      }
      const split = splitPlaces(found);
      const places = split.steps;
      placesRef.current = places;
      asideRef.current = split.aside;
      setRelated((o) => (o.n === split.related && o.only === split.relOnly ? o : { n: split.related, only: split.relOnly }));
      let show = false;
      if (first && !fromSearch) {
        // A typed find starts at the first place from where the reader is reading (the last one wraps to the first).
        first = false;
        const at = places.findIndex((p) => p.start + p.span >= fromRef.current);
        curRef.current = places.length ? Math.max(0, at) : 0;
        show = true;
      } else if (first) {
        // A landing at the unit's top (a title named) is on no place: none is current until a step.
        // Nor is one on a passage holding none of the words: it was found by its meaning, and the page stays on it.
        first = false;
        const at = anchor.top ? -1 : locate(flat, anchor.text);
        const on = placeIn(places, at, String(anchor.text || '').length);
        back = !!anchor.landed && (on >= 0 || anchor.on >= 0);
        unplaced = back || (!anchor.top && at < 0);
        standAt(back ? -1 : on);
      } else if (curRef.current >= places.length) curRef.current = Math.max(0, places.length - 1);
      setCount(places.length);
      setCur(curRef.current);
      const passage = fromSearch && !anchor.top && !back && !steppedRef.current && curRef.current < 0 ? locate(flat, anchor.text) : -1;
      passageRef.current = passage >= 0 ? passageAt(flat, segs, passage) : null;
      mark(places, curRef.current, asideRef.current, passageRef.current);
      // the reader's own typing: one write, and only when the place is out of the comfortable view
      if (show) reveal(root, places[curRef.current], true);
    };
    build();

    // Bring the tapped place into view once the landing has settled, and only
    // then: never while another writer holds the page (a scroll restore, the
    // autoscroll transport), never without the page having come to rest, and not
    // at all once the reader has touched anything (the page, the autoscroll pill,
    // a key): then the page is theirs (review of b3841d3e).
    let tries = 0;
    let from = -1;
    let last = -1;
    let still = 0;
    let settle = /** @type {any} */ (null);
    const scroller = root.closest('.screen-scroll');
    // A landing at the top has no place to bring into view: the page stays at the title. A typed find has no landing to wait for.
    const landing = fromSearch && (back || !(anchor.top || anchor.landed));
    const noHand = landing ? hearAll(document, HAND_DOWN, () => clearInterval(settle)) : null;
    if (landing) settle = setInterval(() => {
      tries++;
      const busy = document.body.classList.contains('scroll-restoring') || document.body.classList.contains('autoscroll-running');
      const top = scroller ? scroller.scrollTop : 0;
      // The host's landing scroll starts 150 ms in: judge nothing before it has. (Where the page stood until then: `from`.)
      if (tries === 1) from = top;
      if (tries <= 5) { last = top; return; }
      still = (!busy && top === last) ? still + 1 : 0;
      last = top;
      if (still >= 2) {
        clearInterval(settle);
        if (unplaced && curRef.current < 0 && placesRef.current.length) {
          // The place in view, else none on a page that landed somewhere; on one nothing moved (at its top, or where it
          // was last left), the first.
          const inSight = placesRef.current.map((p, i) => (inView(root, p) ? i : -1)).filter((i) => i >= 0);
          const seen = inSight.find((i) => placesRef.current[i].start === anchor.on) ?? inSight[0];
          standAt(seen ?? (back || top !== from ? -1 : 0));
          setCur(curRef.current);
          mark(placesRef.current, curRef.current, asideRef.current, passageRef.current);
        }
        // (or the passage it was found by, where the page has not landed on it itself: a card of a study)
        const place = placesRef.current[curRef.current] || (passageRef.current && { ranges: [passageRef.current] });
        if (!back && place) reveal(root, place, true);
      } else if (tries > 40) {
        clearInterval(settle);   // it never came to rest: leave it where it is
      }
    }, 60);

    let timer = /** @type {any} */ (null);
    const mo = typeof MutationObserver === 'function'
      ? new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(build, 120); })
      : null;
    if (mo) mo.observe(root, { childList: true, characterData: true, subtree: true });
    return () => {
      clearInterval(settle);
      if (noHand) noHand();
      clearTimeout(timer);
      if (mo) mo.disconnect();
      placesRef.current = [];
      unmark();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `find` is anchor.find (the anchor is its identity) or the typed find; mainRef is a stable ref.
  }, [find, anchor, unitId]);

  const go = (/** @type {number} */ delta) => {
    const places = placesRef.current;
    if (!places.length || !mainRef.current) return;
    let from = curRef.current;
    if (from < 0) {   // no place current: the one after what he is reading, or before it (at a page's top the first, or the last)
      const here = readingAt(mainRef.current, readUnitText(mainRef.current, keyPrefix, beforeRef && beforeRef.current).segs);
      const next = places.findIndex((p) => p.start + p.span >= here);
      from = (next < 0 ? places.length : next) - (delta > 0 ? 1 : 0);
    }
    standAt((from + delta + places.length) % places.length);
    steppedRef.current = true;
    passageRef.current = null;
    setCur(curRef.current);
    mark(places, curRef.current, asideRef.current);
    reveal(mainRef.current, places[curRef.current]);
  };

  if (typeof document === 'undefined' || !document.body) return null;
  if (asking) {
    // The field with its count, then up, down and Done in words: "[faith  2 of 7]  ^ v  Done".
    const where = 'Find in this ' + noun;
    const status = !typed ? '' : !count ? 'No matches' : (Math.max(0, cur) + 1) + ' of ' + count;
    const searchIt = () => {
      window.navHandoff.set('pendingSearchQuery', q.trim());
      closeAsk();
      window.__goSearch();
    };
    const onKey = (/** @type {any} */ e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      // Enter before the beat has passed finds what the field holds now; after it, steps on.
      const now = typedFind(q, markStopWords(/** @type {any} */ (window).VotSearchData));
      if (!typed || !now || now.terms.join('\u0001') !== typed.terms.join('\u0001')) { setTyped(now); return; }
      go(e.shiftKey ? -1 : 1);
    };
    return ReactDOM.createPortal(
      <div className="find-pill find-pill-ask" role="search" aria-label={where}>
        <div className="find-pill-field">
        <IconFrame className="find-pill-glyph" w="1.8" cap>
          <circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" />
        </IconFrame>
        <input
          ref={inputRef}
          className="find-pill-input"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKey}
          placeholder={where}
          aria-label={where}
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <span className={'find-pill-count' + (typed && !count ? ' find-pill-none' : '')} role="status" aria-live="polite">{status}</span>
        </div>
        {typed && !count && window.__goSearch ? <button type="button" className="find-pill-done" onClick={searchIt}>Search</button> : <>
        <button type="button" className="find-pill-btn" aria-label="Previous place" disabled={!typed || !count} onClick={() => go(-1)}><UiIcon name="up" /></button>
        <button type="button" className="find-pill-btn" aria-label="Next place" disabled={!typed || !count} onClick={() => go(1)}><UiIcon name="down" /></button></>}
        <button type="button" className="find-pill-done" onClick={closeAsk}>Done</button>
      </div>,
      document.body
    );
  }
  if (!active || !count) return null;
  // At the top (no place current) the pill counts the places. The related places come after ("1 of 2 · 4 related"), or are the
  // count when no place holds a word typed.
  const counted = related.only ? (cur < 0 ? count + ' related' : (cur + 1) + ' of ' + count + ' related')
    : cur < 0 ? count + (count === 1 ? ' place' : ' places') : (cur + 1) + ' of ' + count;
  const aside = !related.only && related.n ? related.n + ' related' : '';
  const words = find.label || find.terms[0];
  return ReactDOM.createPortal(
    <div className="find-pill" role="toolbar" aria-label={'Search words in this ' + noun}>
      <div className="find-pill-field">
        <button type="button" className="find-pill-word" aria-label={words + ', change the words'} onClick={() => openAsk(words)}>{words}</button>
        <span className="find-pill-count" role="status" aria-live="polite">{counted}{aside ? <span className="find-pill-related"><span> · </span>{aside}</span> : null}</span>
      </div>
      <button type="button" className="find-pill-btn" aria-label="Previous place" onClick={() => go(-1)}><UiIcon name="up" /></button>
      <button type="button" className="find-pill-btn" aria-label="Next place" onClick={() => go(1)}><UiIcon name="down" /></button>
      <button type="button" className="find-pill-done" onClick={done}>Done</button>
    </div>,
    document.body
  );
}
