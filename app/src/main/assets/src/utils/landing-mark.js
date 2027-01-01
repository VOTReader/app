/* ═══════════════════════════════════════════════════════════════════════
   landing-mark — the landed sentence: where it is on screen, and its mark
   ═══════════════════════════════════════════════════════════════════════
   Scripture Web's "Open letter" lands on the citation's own block with its
   citing sentence (vot-citations endpointFor). The hub's seam walk (F1,
   2026-10-22) found it landing a screen early and unmarked: the block was
   centred, and in a long paragraph a sentence near its end sat under the
   bottom edge. The landing views (LetterView, WtlbEntryView) now find the
   sentence in the block's DOM text, centre a tall block on it, and paint it
   as ::highlight(vot-landing) until the landing fades. No DOM mutation, as
   with read-along's and find's marks (ReadAlongHighlight, FindInUnit).

   The sentence is in the search index's domain (whitespace squashed, no footnote numbers) or a link's (a line break a
   newline; the page's own line breaks are no text at all), so the walk skips `.fn-ref` text and compares the letters
   alone, each mapped back to its text node.
   ═══════════════════════════════════════════════════════════════════════ */

import { canHighlight } from './css-highlight.js';
import { announceLanding } from './scroll-place.js';
import { focusPlace, pageHeading } from './focus-return.js';
import { whenOpened } from './opening.js';
import { wordsNow } from './passage-link.js';

const HIGHLIGHT = 'vot-landing';
/** Kept free under a landing shown with its page's head. */
const FOOT = 24;

/** Heads tried when the whole sentence is not in the block's text, longest first (excerpt-landing's ladder). */
const HEADS = [40, 24, 12];

const bare = (/** @type {string | null | undefined} */ text) => String(text || '').replace(/\s+/g, '');

/**
 * The Range over `text` inside `el`, or null when it is not there (nor its
 * first 40, 24 or 12 characters).
 * @param {Element | null | undefined} el
 * @param {string | null | undefined} text  no footnote numbers
 * @param {number} [near]  where in the block's textContent it stood: of words said twice, the ones meant
 * @returns {Range | null}
 */
export function landingRange(el, text, near = 0) {
  const all = bare(text);
  if (!el || !all || typeof document === 'undefined') return null;
  /** @type {Array<[Text, number, number]>} */
  const at = [];
  let flat = '', from = 0;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = /** @type {Text | null} */ (walker.nextNode()); n; n = /** @type {Text | null} */ (walker.nextNode())) {
    const v = n.data;
    if (!n.parentElement || !n.parentElement.closest('.fn-ref')) for (let i = 0; i < v.length; i++) {
      if (/\s/.test(v[i])) continue;
      flat += v[i];
      at.push([n, i, from + i]);
    }
    from += v.length;
  }
  for (const want of [all, ...HEADS.map((k) => (String(text).trim().length > k ? bare(String(text).trim().slice(0, k)) : ''))]) {
    let start = -1;
    if (want) for (let i = flat.indexOf(want); i >= 0; i = flat.indexOf(want, i + 1)) if (start < 0 || Math.abs(at[i][2] - near) < Math.abs(at[start][2] - near)) start = i;
    if (start < 0) continue;
    let end = start + want.length - 1;
    // a head cut mid-word marks to the end of that word, never half of it
    if (want !== all) while (/[\p{L}\p{N}'’]/u.test(at[end][0].data[at[end][1] + 1] || '')) end++;
    const r = document.createRange();
    r.setStart(at[start][0], at[start][1]);
    r.setEnd(at[end][0], at[end][1] + 1);
    return r;
  }
  return null;
}

/** The Range over characters [start, end) of a block's own text, clamped to the block, or null where they name nothing in
 *  it. Every text node counts, in order, as for the selection that made them (passage-copy.js clipOffset).
 *  @param {Element} el @param {number} start @param {number} end
 *  @returns {Range | null} */
export function offsetRange(el, start, end) {
  if (!(end > start) || start < 0) return null;
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let at = 0, from = null, to = null;
  for (let n = /** @type {Text | null} */ (walker.nextNode()); n; n = /** @type {Text | null} */ (walker.nextNode())) {
    if (!from && start < at + n.data.length) from = [n, start - at];
    if (from && end <= at + n.data.length) { to = [n, end - at]; break; }
    at += n.data.length;
  }
  if (!from) return null;
  const r = document.createRange();
  r.setStart(from[0], from[1]);
  if (to) r.setEnd(to[0], to[1]); else r.setEndAfter(el.lastChild || el);
  return r.toString() ? r : null;
}

/** The blocks from one to another further down the same page; the first alone where the other is not there.
 *  @param {Element} first @param {Element | null} [last] @returns {Element[]} */
export function blocksTo(first, last) {
  const all = last ? Array.from((first.closest('.screen-scroll') || document).querySelectorAll('[data-hl-key]')) : [];
  const from = all.indexOf(first), to = all.indexOf(/** @type {Element} */ (last));
  return from >= 0 && to > from ? all.slice(from, to + 1) : [first];
}

/** The words a shared link was made of (utils/passage-link.js), a Range for each block they stand in: what is between the
 *  blocks, a chapter's headings and a verse's number, is not of them. A block whose words are others by now is left out, and
 *  with both ends the whole of it.
 *  @param {Element[]} blocks  blocksTo's @param {import('./passage-link.js').SentWords} at @returns {Range[]} */
export function sentWords(blocks, { start, letters, sums, endKey }) {
  const last = blocks.length - 1, now = blocks.map((el, i) => (i && i < last ? /** @type {[number, number]} */ ([0, Infinity])
    : wordsNow(el.textContent || '', sums[i && 1], i ? null : start, i === last && (last || !endKey) ? letters : null)));
  if (!now[0] && !now[last]) return [];
  return /** @type {Range[]} */ (blocks.map((el, i) => { const at = now[i]; return at && offsetRange(el, ...at); }).filter(Boolean));
}

/** One Range from the first of some words to the last. @param {Range[]} words @returns {Range | null} */
export function spanOf(words) {
  if (!words.length) return null;
  const r = words[0].cloneRange(), end = words[words.length - 1];
  r.setEnd(end.endContainer, end.endOffset);
  return r;
}

/** A block taller than the page it stands on: a mark on it says nothing, and its middle is no place to begin. @param {Element} el */
export function fillsPage(el) {
  const sc = el.closest('.screen-scroll');
  return !!sc && sc.clientHeight > 0 && el.getBoundingClientRect().height > sc.clientHeight;
}

/**
 * The voice and the keyboard land where the eye does (2026-12-22, TalkBack on the S22): a search result opened at its
 * sentence, and the voice began at the title, screens above it. Only focus that is nowhere, on the page's heading as
 * route focus leaves it, or on a link's icon (he followed it to another place of the page, and its sheet gave the focus
 * back) is moved: never a field, a sheet, or a place the reader went to since. An entry that is one
 * block many screens tall gives it to the line that holds the words; opened whole, it leaves it on the title. Under the
 * page a shared link opens with, the app takes no focus: it is given when that page has gone (12-23).
 * @param {Element} el @param {Range | null} range
 */
function focusLanding(el, range) {
  const on = document.activeElement;
  if (on && on !== document.body && on.isConnected && on !== pageHeading() && !on.matches('.verse-link-icon, .inline-link-icon')) return;
  if (!range && fillsPage(el)) return;
  const words = range && range.startContainer.parentElement;
  const line = words && words.closest('p, div, li, blockquote');
  focusPlace(/** @type {HTMLElement} */ (line && el.contains(line) ? line : el), true);
}

/**
 * Words in a prophecy card the reader has folded (ProphecyCard.jsx) are not drawn, so they can be neither scrolled to
 * nor seen: the card opens for them, as by a tap on its name.
 * @param {Element | null | undefined} at
 * @returns {Element | false} the card's words, where it was folded
 */
export function openCardOf(at) {
  const shut = at && at.closest('.prophecy-card-body.collapsed');
  return !!shut && turnCard(shut);
}
/** Fold a card, or open it. @param {Element} words */
export function turnCard(words) {
  words.classList.toggle('collapsed');   // now: who asks measures it next, and React draws a moment later
  /** @type {HTMLElement} */ (words.previousElementSibling).click();
  return words;
}

/**
 * Bring a landed block into view: a block taller than most of the screen is
 * centred on the landed words, any other block on itself. The one-shot landing
 * scroll the views always made, aimed at the words. Words that show whole with the
 * page at its top are shown there, under the page's own title (newcomer, 12-22: a link
 * to a letter's first words opened just past the title and "From The Lord").
 * @param {Element} el @param {Range | null} range @param {ScrollBehavior} [behavior]
 * @param {boolean} [whole] a link to a whole letter, kept by its first passage: at its title
 */
export function scrollLandingIntoView(el, range, behavior, whole) {
  // In a section of an Answers topic he keeps folded: it opens, as for the browser's own find (AnswersTopic.jsx).
  const shut = el.closest('[hidden="until-found"]');
  if (shut) { shut.removeAttribute('hidden'); shut.dispatchEvent(new Event('beforematch')); }
  openCardOf(el);
  const sc = el.closest('.screen-scroll');
  announceLanding(el);
  whenOpened(() => focusLanding(el, range));
  const box = el.getBoundingClientRect();
  const tall = !!(sc && range) && (box.height > 0.6 * sc.clientHeight || !el.contains(range.endContainer));   // or they go on in the blocks after it
  const r = tall && range ? range.getBoundingClientRect() : null;
  const words = r && r.height ? r : box;
  const first = whole && sc && el === sc.querySelector('[data-hl-key]:not(.letter-meta)');
  if (sc && typeof sc.scrollTo === 'function'
    && (first || words.height && sc.scrollTop + words.bottom - sc.getBoundingClientRect().top <= sc.clientHeight - FOOT)) { sc.scrollTo({ top: 0, behavior }); return; }
  // What stands over the first lines: the "Back to" row and the title band (an Answers topic's running head, where it hangs
  // under the bar, covers as much: a landed paragraph began behind it).
  const tallOf = (/** @type {any} */ over) => (over ? over.offsetHeight : 0);
  const hid = sc ? tallOf(sc.querySelector('.back-hint-row:not(.at-head)')) + tallOf(sc.querySelector('.mini-title') || document.querySelector('.ans-runhead.is-under')) : 0;
  // Centred, words all but as tall as the page have their first line under them.
  if (sc && words.height > sc.clientHeight - 2 * hid) {
    // A whole Blessed entry is one block, many screens tall: a link to it opened in its middle, and so did a highlight over
    // a long paragraph. Its beginning, under the page's title, or the page itself where it begins on the first screen.
    const from = sc.scrollTop + words.top - sc.getBoundingClientRect().top;
    sc.scrollTo({ top: from < sc.clientHeight / 2 ? 0 : from - hid - 16, behavior });
    return;
  }
  if (!sc || !r || !r.height) { el.scrollIntoView({ behavior, block: 'center' }); return; }
  // The words in the middle, their first line clear of what stands over it.
  const from = sc.scrollTop + r.top - sc.getBoundingClientRect().top;
  sc.scrollTo({ top: Math.max(0, Math.min(from + (r.height - sc.clientHeight) / 2, from - hid - 16)), behavior });
}

/** @returns {any} the highlight registry, or null on an engine without one */
const registry = () => (canHighlight() ? CSS.highlights : null);

/** Paint the landed words (a later landing replaces an earlier one's). @param {Array<Range | null>} ranges */
export function markLanding(...ranges) {
  const reg = registry(), words = /** @type {Range[]} */ (ranges.filter(Boolean));
  if (reg && words.length) reg.set(HIGHLIGHT, new Highlight(...words));
}

/**
 * The words somebody sent stay lit until he taps (Corbin 12-29: "so the shared to person gets the app and the highlighted
 * portion"), where a landing of the app's own fades: he may look up late, or read on to their end two screens below. They
 * are found again when the page is drawn anew under them (a poem's lines that came late, a mark, another Bible's words).
 * @param {() => Range[]} find @param {Element} on  what they stand in
 * @returns {() => void} takes them down now
 */
export function keepLanding(find, on) {
  const reg = registry();
  /** @type {any} */ let mine = null;
  const others = () => reg.has(HIGHLIGHT) && reg.get(HIGHLIGHT) !== mine;   // a later landing's words
  const light = () => {
    if (others()) { end(); return; }
    const words = find();
    mine = words.length ? new Highlight(...words) : null;
    if (mine) reg.set(HIGHLIGHT, mine); else reg.delete(HIGHLIGHT);
  };
  const anew = new MutationObserver(light);
  const end = () => {
    anew.disconnect();
    document.removeEventListener('click', end, true);
    if (reg && !others()) reg.delete(HIGHLIGHT);
  };
  if (!reg) return end;
  reg.delete(HIGHLIGHT);
  light();
  anew.observe(on, { childList: true, characterData: true, subtree: true });
  document.addEventListener('click', end, true);
  return end;
}

const PLACE = 'data-led-to';
/** A verse that runs on in its paragraph begins in the middle of a row: how far from the paragraph's side, where its line stands. @param {HTMLElement} el */
function fromSide(el) {
  const para = el.closest('.verse-para'), box = para && para.getBoundingClientRect(), row = el.getClientRects()[0];
  if (box && row) el.style.setProperty('--led-x', Math.max(0, getComputedStyle(el).direction === 'rtl' ? box.right - row.right : row.left - box.left) + 'px');
}
/**
 * The place a link, a search or a letter led to: a thin gold line down the margin beside it (app.css [data-led-to]).
 * It stays while the place is on the screen, so a reader who looks up late still sees which words were meant, and goes
 * once it has left (read past, or the page turned). An attribute, not a class or a <mark>: React rewrites a class, and
 * a mark taken out again takes the words he has chosen with it. The words themselves are never touched.
 * @param {Iterable<Element>} els @param {'' | 'still'} [how]  still: it stood there already: not drawn from the top down, and over if it is not on the screen now
 * @returns {() => void} takes it down now (the same nodes may show another chapter next)
 */
export function markPlace(els, how = '') {
  const on = /** @type {Set<HTMLElement>} */ (new Set(Array.from(els, (el) => el.closest('.verse') || el)));
  /** @type {Set<Element>} */ const seen = new Set(how ? on : []);
  const wide = typeof ResizeObserver === 'function' ? new ResizeObserver(() => on.forEach(fromSide)) : null;   // another text size, or the phone turned
  /** @param {HTMLElement} el */
  const drop = (el) => { el.removeAttribute(PLACE); el.style.removeProperty('--led-x'); on.delete(el); if (io) io.unobserve(el); if (wide && !on.size) wide.disconnect(); };
  const io = typeof IntersectionObserver !== 'function' ? null : new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) seen.add(e.target); else if (seen.has(e.target)) drop(/** @type {HTMLElement} */ (e.target));
  });
  on.forEach((el) => {
    const para = el.closest('.verse-para');
    if (para) { fromSide(el); if (wide) wide.observe(para); }
    el.setAttribute(PLACE, how);
    if (io) io.observe(el);
  });
  return () => { on.forEach(drop); if (io) io.disconnect(); };
}

/** The page was drawn anew, and `el` holds the words `was` held: its line stands beside it again, if it still stood.
 *  @param {Element} was @param {Element | null} el */
export function markAgain(was, el) { if (el && el !== was && was.hasAttribute(PLACE)) markPlace([el], 'still'); }

/** Take the mark down: the landing has faded, or the view has gone. @param {Range} [only] this one's, not a later landing's */
export function clearLanding(only) {
  const reg = registry();
  if (reg && (!only || reg.get(HIGHLIGHT)?.has(only))) reg.delete(HIGHLIGHT);
}
