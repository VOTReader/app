// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   passage-pick — choosing words of a page without a finger (2026-12-22)
   ═══════════════════════════════════════════════════════════════════════
   A highlight, a note and Copy all begin with selected text, and text was selected by holding a finger on it and
   dragging its handles. A keyboard could not begin at all, and TalkBack's double-tap-and-hold picks one word of the
   verse it stands on and has no handles to drag. Here the unit is what the page is made of: a verse, a paragraph, a
   poem's stanza (a reading block, utils/reading-range.js). The first one on the glass is chosen, then the one after or
   before it, or the next as well. What comes out is an ordinary selection, so everything the selection toolbar does,
   it does for these too.

   Used by the door over the reading pages (ui/components/PassageDoor.jsx) and by ui/sheets/SelectionToolbar.jsx, which
   hands over the function that raises it, and for a finger's tap on a verse (tapPassage).
   ═══════════════════════════════════════════════════════════════════════ */

import { readingBlocksIn, readingRange } from './reading-range.js';
import { isVerseKey, passageLabel } from './passage-copy.js';
import { isShown } from './focus-return.js';

/** The reading column on show (a page beside it, or one drawn for a tab's card, is inert). @returns {Element | null} */
function liveColumn() {
  const all = document.querySelectorAll('.screen-scroll');
  for (let i = 0; i < all.length; i++) if (!all[i].closest('[inert]') && all[i].querySelector('[data-hl-key]')) return all[i];
  return null;
}

/** The reading blocks with words in them, in the order they are read. @param {Element | null} root @returns {Element[]} */
function blocksOf(root) {
  if (!root) return [];
  const r = document.createRange();
  r.selectNodeContents(root);
  return readingBlocksIn(r).filter((el) => (el.textContent || '').trim() !== '' && isShown(/** @type {HTMLElement} */ (el), document.body));
}

/** The first block that begins on the glass, under the bar; else the one that runs through it.
 *  @param {Element[]} blocks @param {Element} col */
function firstOnGlass(blocks, col) {
  const layout = col.closest('.screen-layout');
  const bar = layout && layout.querySelector('.top-nav');
  const top = Math.max(col.getBoundingClientRect().top, bar ? bar.getBoundingClientRect().bottom : 0);
  const seen = blocks.filter((el) => { const b = el.getBoundingClientRect(); return b.bottom > top + 1 && b.top < window.innerHeight; });
  return seen.find((el) => el.getBoundingClientRect().top >= top - 1) || seen[0] || blocks[0];
}

/** @param {Element} first @param {Element} last */
function choose(first, last) {
  const r = document.createRange();
  r.setStart(first, 0);
  r.setEnd(last, last.childNodes.length);
  const sel = window.getSelection();
  if (!sel) return false;
  sel.removeAllRanges();
  sel.addRange(r);
  lastKey = last.getAttribute('data-hl-key') || '';
  return true;
}

/** The blocks the selection is in, and their place on the page. A press on the toolbar can collapse the live selection
 *  before its click runs; then they are the ones the toolbar was raised for. @param {any} info the toolbar's selInfo */
function chosen(info) {
  const sel = window.getSelection();
  const at = sel && sel.rangeCount ? readingRange(sel.getRangeAt(0)) : null;
  const col = at ? at.blocks[0].closest('.screen-scroll') : liveColumn();
  const all = blocksOf(col), keys = keysOf(info);
  const index = (/** @type {string} */ key) => all.findIndex((el) => el.getAttribute('data-hl-key') === key);
  const from = at ? all.indexOf(at.blocks[0]) : index(keys[0]);
  const to = at ? all.indexOf(at.blocks[at.blocks.length - 1]) : index(keys[keys.length - 1]);
  return from < 0 || to < 0 ? null : { all, from, to, range: at && at.range };
}

/** What the toolbar offers from here. `whole`: every word of the blocks it is in is chosen.
 *  @param {any} info @returns {{ whole: boolean, prev: boolean, next: boolean } | null} */
export function passageSteps(info) {
  const at = chosen(info);
  if (!at) return null;
  const all = document.createRange();
  all.setStart(at.all[at.from], 0);
  all.setEnd(at.all[at.to], at.all[at.to].childNodes.length);
  return { whole: !!at.range && at.range.toString().trim() === all.toString().trim(), prev: at.from > 0, next: at.to < at.all.length - 1 };
}

/** Where the last choice was, so that marking goes on from there. */
let lastKey = '';

/** Choose `own`, else the last choice while it is on the glass, else the first block there.
 *  @param {Element | null} [own] @returns {boolean} whether the page has words to choose */
export function choosePassage(own = null) {
  const col = liveColumn();
  const blocks = blocksOf(col);
  if (!col || !blocks.length) return false;
  const last = blocks.find((el) => el.getAttribute('data-hl-key') === lastKey);
  const b = last && last.getBoundingClientRect();
  const el = own && blocks.includes(own) ? own : last && b && b.bottom > col.getBoundingClientRect().top && b.top < window.innerHeight ? last : firstOnGlass(blocks, col);
  return choose(el, el);
}

/** A tap on the verse `own` (ui/sheets/verse-tap.js): chosen whole. With verses already chosen by a tap (`info`, the
 *  toolbar's selInfo) it is taken in with them, and all between: a passage without handles to drag. A tap on a chosen
 *  verse lets it go, and what follows it; the first of several goes alone.
 *  @param {Element} own @param {any} [info] @returns {boolean} false: no verse is chosen any more */
export function tapPassage(own, info = null) {
  const all = blocksOf(own.closest('.screen-scroll')), keys = keysOf(info);
  const index = (/** @type {string} */ key) => all.findIndex((el) => el.getAttribute('data-hl-key') === key);
  const at = all.indexOf(own), from = index(keys[0]), to = index(keys[keys.length - 1]);
  if (at < 0) return false;
  if (from < 0 || to < 0) return choose(own, own);
  if (at < from) return choose(own, all[to]);
  if (at > to) return choose(all[from], own);
  if (from === to) return false;
  return at === from ? choose(all[from + 1], all[to]) : choose(all[from], all[at - 1]);
}

/** The verses of a mark that covers them whole, chosen together. @param {Element[]} verses */
export function choosePassages(verses) { return choose(verses[0], verses[verses.length - 1]); }

/** All of the block(s) the selection is in, the one after or before instead, or the next one too.
 *  @param {'whole' | 'next' | 'prev' | 'more'} step @param {any} info @returns {boolean} */
export function stepPassage(step, info) {
  const at = chosen(info);
  if (!at) return false;
  const from = step === 'next' ? at.to + 1 : step === 'prev' ? at.from - 1 : at.from;
  const to = step === 'more' ? at.to + 1 : step === 'whole' ? at.to : from;
  if (from < 0 || to >= at.all.length) return false;
  if (!choose(at.all[from], at.all[to])) return false;
  const el = at.all[step === 'more' ? to : from], b = el.getBoundingClientRect();
  const col = el.closest('.screen-scroll'), c = col && col.getBoundingClientRect();
  // Off the glass, or partly: it comes to the middle (a paragraph longer than the glass, to its top).
  if (c && el.scrollIntoView && (b.top < c.top || b.bottom > c.bottom)) el.scrollIntoView({ block: b.height > c.height * 0.6 ? 'start' : 'center' });
  return true;
}

/** "verse" for scripture, "paragraph" for the rest. @param {any} info the toolbar's selInfo */
export function passageUnit(info) { return isVerseKey(keysOf(info)[0] || '') ? 'verse' : 'paragraph'; }

/** @param {any} info @returns {string[]} */
function keysOf(info) { return !info ? [] : info.hlKey ? [info.hlKey] : (info.multiSpans || []).map((/** @type {any} */ s) => s.key); }

/** The chosen words as the voice says them: "John 3:9: Nicodemus answered and said to Him…". A long passage is said by
 *  its beginning. @param {any} info the toolbar's selInfo */
export function passageWords(info) {
  const keys = keysOf(info);
  // the share's body, not `text`: a poem's lines are one after another in it, not glued
  const text = String((info && ((info.share && info.share.body) || info.text)) || '').replace(/\s+/g, ' ').trim();
  const cut = text.length > 220 ? text.slice(0, text.lastIndexOf(' ', 200)) + '…' : text;
  return (isVerseKey(keys[0] || '') ? passageLabel(keys[0], keys[keys.length - 1]) + ': ' : '') + cut;
}

/** @type {(() => void) | null} */
let raise = null;
/** The toolbar's way in. @param {(() => void) | null} fn */
export function onPassageChosen(fn) { raise = fn; }
/** The door's press, or Enter on the verse focus came back to (`own`): chosen, and the toolbar over it.
 *  @param {Element | null} [own] @returns {boolean} */
export function openPassage(own = null) {
  if (!raise || !choosePassage(own)) return false;
  raise();
  return true;
}
