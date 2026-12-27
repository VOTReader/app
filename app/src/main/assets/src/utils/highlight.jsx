/* ═══════════════════════════════════════════════════════════════════════
   highlight — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Highlight-excerpt rendering helpers — used by SearchScreen + cross-volume
   excerpt tap-throughs to highlight matched terms inside the destination DOM.
   Bundled helpers (P5e):
   - normalizeForHighlight
   - splitWithHighlight  (returns JSX)
   - highlightExcerptInDom (finds the paragraphs, marks their place)
   ═══════════════════════════════════════════════════════════════════════ */
import { landingRange, markPlace, scrollLandingIntoView } from './landing-mark.js';

/**
 * Normalize text for highlight-matching: smart quotes → ASCII, en/em dash
 * → hyphen, a line break → space, lowercase. Used by both splitWithHighlight (in-component) and
 * highlightExcerptInDom (post-render). Stringifies any input.
 *
 * @param {unknown} s
 * @returns {string}
 */
export function normalizeForHighlight(s) {
  return String(s || "").
  replace(/[‘’]/g, "'").
  replace(/[“”]/g, '"').
  replace(/[–—]/g, "-").
  replace(/\n/g, " ").
  toLowerCase();
}

/**
 * Split a string at the first normalized occurrence of `needle` and wrap
 * the match in a `<mark class="letter-highlight">`. Returns a React
 * Fragment (or null if no match). Caller is responsible for wrapping the
 * result in any containing element.
 *
 * @param {string | null | undefined} text
 * @param {string | null | undefined} needle  search term (normalized internally)
 * @param {string} keyPrefix                  used to build a stable React key
 * @returns {any}  React fragment | null
 */
export function splitWithHighlight(text, needle, keyPrefix) {
  if (!text || !needle) return null;
  const hay = normalizeForHighlight(text);
  const need = normalizeForHighlight(needle);
  if (!need || need.length > hay.length) return null;
  const idx = hay.indexOf(need);
  if (idx === -1) return null;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + need.length);
  const after = text.slice(idx + need.length);
  return (
    <>
      {before}
      <mark key={`${keyPrefix}-mark`} className="letter-highlight">{match}</mark>
      {after}
    </>
  );
}

/**
 * Imperatively highlight an excerpt inside a rendered letter/body DOM tree.
 * Run AFTER React paints. Tokenizes paragraphs, finds an anchor (longest-
 * prefix match falling back from 24 → 8 → 6 → 4 tokens), walks forward through
 * the excerpt with limited drift tolerance, then stands the landing's line
 * beside the paragraphs it reached (landing-mark.js markPlace).
 * The page goes to the words themselves: a letter's paragraph can be five screens tall.
 *
 * Returns those paragraph elements (for scrollIntoView
 * inspection in callers). Returns [] when the anchor isn't found, and marks
 * nothing when it reached ≥85% of the paragraphs: a line down a whole letter says nothing.
 *
 * @param {HTMLElement | null | undefined} mainEl
 * @param {string | null | undefined} excerpt
 * @returns {HTMLElement[]}
 */
export function highlightExcerptInDom(mainEl, excerpt) {
  if (!mainEl || !excerpt) return [];
  const tokenize = (s) => normalizeForHighlight(s).match(/[a-z0-9']+/g) || [];
  const stripFnRefs = (el) => {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('.fn-ref').forEach((f) => f.replaceWith(document.createTextNode(' ')));
    return clone.textContent;
  };
  const exTokens = tokenize(excerpt);
  if (exTokens.length === 0) return [];

  const paraEls = Array.from(mainEl.querySelectorAll("p, div.letter-poetry, div.letter-closing, div.letter-closing-fn"));
  const stream = [];
  const ranges = []; // [{el, start, end}, ...] — end is exclusive
  paraEls.forEach((el) => {
    const tks = tokenize(stripFnRefs(el));
    if (tks.length === 0) return;
    const start = stream.length;
    for (const t of tks) stream.push(t);
    ranges.push({ el, start, end: stream.length });
  });
  if (stream.length === 0) return [];

  // Find anchor by scanning for the longest consecutive prefix match.
  const findAnchor = (from, anchorLen) => {
    if (from + anchorLen > exTokens.length) anchorLen = exTokens.length - from;
    if (anchorLen < 1) return -1;
    const need = exTokens.slice(from, from + anchorLen);
    const first = need[0];
    outer: for (let i = 0; i <= stream.length - need.length; i++) {
      if (stream[i] !== first) continue;
      for (let j = 1; j < need.length; j++) if (stream[i+j] !== need[j]) continue outer;
      return i;
    }
    return -1;
  };
  // An excerpt can open with words its letter does not have there (an Answers passage's
  // "Thus says The Lord:" line, the S22 seam walk 10-22 F2): with no anchor at its start,
  // try up to 8 words in, always keeping 4 to anchor on.
  const maxSkip = Math.max(0, Math.min(8, exTokens.length - 4));
  let anchor = -1;
  let from = 0;
  for (; from <= maxSkip; from++) {
    anchor = findAnchor(from, 24);   // a letter can open several passages with the same eight words
    if (anchor === -1) anchor = findAnchor(from, 8);
    if (anchor === -1) anchor = findAnchor(from, 6);
    if (anchor === -1) anchor = findAnchor(from, 4);
    if (anchor !== -1) break;
  }
  // An answer can quote several letters as one passage, and this letter's part begins further in: many words in a row say where.
  while (anchor === -1 && from + 24 <= exTokens.length) { anchor = findAnchor(from, 24); if (anchor === -1) from++; }
  if (anchor === -1) return [];

  let exIdx = from;
  let stIdx = anchor;
  let lastMatchedStreamIdx = anchor;
  const maxDrift = Math.max(8, Math.floor(exTokens.length * 0.25));
  let drift = 0;
  while (exIdx < exTokens.length && stIdx < stream.length) {
    const want = exTokens[exIdx];
    if (stream[stIdx] === want) {
      lastMatchedStreamIdx = stIdx;
      exIdx++;
      stIdx++;
      continue;
    }
    let foundAt = -1;
    const lookahead = Math.min(3, stream.length - stIdx);
    for (let k = 1; k < lookahead; k++) {
      if (stream[stIdx + k] === want) { foundAt = stIdx + k; break; }
    }
    if (foundAt !== -1) {
      lastMatchedStreamIdx = foundAt;
      exIdx++;
      stIdx = foundAt + 1;
      continue;
    }
    exIdx++;
    drift++;
    if (drift > maxDrift) break;
  }

  const hits = ranges.filter((r) => r.start <= lastMatchedStreamIdx && r.end > anchor);
  if (hits.length === 0) return [];

  const els = hits.map((r) => r.el);
  const said = stripFnRefs(els[0]);
  const at = [...normalizeForHighlight(said).matchAll(/[a-z0-9']+/g)][Math.max(0, anchor - hits[0].start)].index;
  scrollLandingIntoView(els[0], landingRange(els[0], said.slice(at, at + 60)));
  if (hits.length / ranges.length >= 0.85) return [];
  markPlace(els);
  return els;
}
