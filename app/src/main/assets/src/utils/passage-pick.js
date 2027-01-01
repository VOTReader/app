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

import { fromFirstWord, readingBlocksIn, readingRange } from './reading-range.js';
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

/** Where the glass begins: under the bar. @param {Element} col */
function topOf(col) {
  const layout = col.closest('.screen-layout');
  const bar = layout && layout.querySelector('.top-nav');
  return Math.max(col.getBoundingClientRect().top, bar ? bar.getBoundingClientRect().bottom : 0);
}

/** A block off the glass, or partly, comes to the middle (a paragraph longer than the glass, to its top). @param {Element} el */
function toGlass(el) {
  const col = el.closest('.screen-scroll'), c = col && col.getBoundingClientRect(), b = el.getBoundingClientRect();
  if (col && c && el.scrollIntoView && (b.top < topOf(col) || b.bottom > c.bottom)) el.scrollIntoView({ block: b.height > c.height * 0.6 ? 'start' : 'center' });
}

/** The first block that begins on the glass; else the one that runs through it; else, at the foot of a letter, among its
 *  footnotes, the last one above. @param {Element[]} blocks @param {Element} col */
function firstOnGlass(blocks, col) {
  const top = topOf(col);
  const seen = blocks.filter((el) => { const b = el.getBoundingClientRect(); return b.bottom > top + 1 && b.top < window.innerHeight; });
  return seen.find((el) => el.getBoundingClientRect().top >= top - 1) || seen[0]
    || blocks.filter((el) => el.getBoundingClientRect().bottom < top).pop() || blocks[0];
}

/** @param {Element} first @param {Element} last */
function choose(first, last) {
  const r = document.createRange();
  fromFirstWord(r, first);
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
  const col = at ? at.blocks[0].closest('.is-beside, .screen-scroll') : liveColumn();
  const all = blocksOf(col), keys = keysOf(info);
  const index = (/** @type {string} */ key) => all.findIndex((el) => el.getAttribute('data-hl-key') === key);
  const from = at ? all.indexOf(at.blocks[0]) : index(keys[0]);
  const to = at ? all.indexOf(at.blocks[at.blocks.length - 1]) : index(keys[keys.length - 1]);
  return from < 0 || to < 0 ? null : { all, from, to, range: at && at.range };
}

/** @param {Element} el */
const isVerse = (el) => isVerseKey(el.getAttribute('data-hl-key') || '');

/** Where "the next as well" goes to: the block after; after a verse the next verse, past a study note between the two, and
 *  never a note at the chapter's end. @param {{ all: Element[], to: number }} at @returns {number} all.length: there is none */
function nextToAdd({ all, to }) {
  let i = to + 1;
  if (isVerse(all[to])) while (i < all.length && !isVerse(all[i])) i++;
  return i;
}

/** The verse the choice ends in once its last one is let go. @param {{ all: Element[], from: number, to: number }} at
 *  @returns {number} -1: there is one verse, or none */
function lastToKeep({ all, from, to }) { return all.indexOf(/** @type {Element} */ (all.slice(from, to + 1).filter(isVerse).at(-2))); }

/** What the toolbar offers from here. `whole`: every word of the blocks it is in is chosen.
 *  @param {any} info @returns {{ whole: boolean, prev: boolean, next: boolean, more: boolean, less: boolean } | null} */
export function passageSteps(info) {
  const at = chosen(info);
  if (!at) return null;
  const all = document.createRange();
  fromFirstWord(all, at.all[at.from]);
  all.setEnd(at.all[at.to], at.all[at.to].childNodes.length);
  return { whole: !!at.range && at.range.toString().trim() === all.toString().trim(), prev: at.from > 0, next: at.to < at.all.length - 1, more: nextToAdd(at) < at.all.length, less: lastToKeep(at) >= 0 };
}

/** Where the last choice was, so that marking goes on from there. */
let lastKey = '';

/** Choose `own`, else the last choice while it is on the glass, else the first block there; one that does not begin there comes back.
 *  @param {Element | null} [own] @returns {boolean} whether the page has words to choose */
export function choosePassage(own = null) {
  const col = liveColumn();
  const blocks = blocksOf(col);
  if (!col || !blocks.length) return false;
  const last = blocks.find((el) => el.getAttribute('data-hl-key') === lastKey);
  const b = last && last.getBoundingClientRect();
  const el = own && blocks.includes(own) ? own : last && b && b.bottom > col.getBoundingClientRect().top && b.top < window.innerHeight ? last : firstOnGlass(blocks, col);
  const at = el.getBoundingClientRect().top;
  if (el !== own && (at < topOf(col) - 1 || at >= window.innerHeight)) toGlass(el);
  return choose(el, el);
}

/** A tap on the verse `own` (ui/sheets/verse-tap.js): chosen whole, and it alone. One verse, one sheet: with the sheet up
 *  (`info`, the toolbar's selInfo) the sheet goes to the verse tapped and the one before it is let go (Corbin 12-23; it used to
 *  be taken in with it, and two lit verses under one sheet read as two sheets open). A tap on the verse that is chosen
 *  lets it go. Several verses are taken with the + beside the sheet's name (Corbin 12-27; stepPassage 'more', and the - lets the last one go), or a hold and its handles.
 *  @param {Element} own @param {any} [info] @returns {boolean} false: no verse is chosen any more */
export function tapPassage(own, info = null) {
  const keys = keysOf(info);
  if (!blocksOf(own.closest('.is-beside, .screen-scroll')).includes(own) || (keys.length === 1 && keys[0] === own.getAttribute('data-hl-key'))) return false;
  return choose(own, own);
}

/** The verses of a mark that covers them whole, chosen together. @param {Element[]} verses */
export function choosePassages(verses) { return choose(verses[0], verses[verses.length - 1]); }

/** All of the block(s) the selection is in, the one after or before instead, the next one too, or all but the last verse.
 *  @param {'whole' | 'next' | 'prev' | 'more' | 'less'} step @param {any} info
 *  @param {boolean} [show] false: the sheet brings it in sight itself, and takes the page back after (SelectionToolbar clearWords)
 *  @returns {boolean} */
export function stepPassage(step, info, show = true) {
  const at = chosen(info);
  if (!at) return false;
  const from = step === 'next' ? at.to + 1 : step === 'prev' ? at.from - 1 : at.from;
  const to = step === 'more' ? nextToAdd(at) : step === 'less' ? lastToKeep(at) : step === 'whole' ? at.to : from;
  if (from < 0 || to < 0 || to >= at.all.length) return false;
  if (!choose(at.all[from], at.all[to])) return false;
  if (show) toGlass(at.all[step === 'more' || step === 'less' ? to : from]);
  return true;
}

/** "verse" for scripture, "paragraph" for the rest. @param {any} info the toolbar's selInfo */
export function passageUnit(info) { return isVerseKey(keysOf(info)[0] || '') ? 'verse' : 'paragraph'; }

/** @param {any} info @returns {string[]} */
function keysOf(info) { return !info ? [] : info.hlKey ? [info.hlKey] : (info.multiSpans || []).map((/** @type {any} */ s) => s.key); }

/** The first choice made on each page that is no Scripture, which says the page's name. @type {WeakMap<Element, string>} */
const entered = new WeakMap();

/** Where a choice is: "John 3:9", "Matthew 5:12 (study note)"; in a letter "Paragraph 4 of 9", and its title with the first one chosen there: before
 *  every paragraph it wears. @param {any} info @param {string[]} keys */
function placeSaid(info, keys) {
  if (/^(bible|study):/.test(keys[0] || '')) return passageLabel(keys[0], keys[keys.length - 1]);
  const at = keys.length ? chosen(info) : null;
  if (!at) return '';
  const { all, from, to } = at, page = /** @type {Element} */ (all[from].closest('.screen-scroll')), title = passageLabel(keys[0]) + '\n', here = title + keys, was = entered.get(page) || '';
  entered.set(page, was !== here && was.startsWith(title) ? title : here);   // another one of the same letter: said already
  return [all.length > 1 && 'Paragraph' + (to > from ? 's ' + (from + 1) + ' to ' : ' ') + (to + 1) + ' of ' + all.length, entered.get(page) === here && title.trim()].filter(Boolean).join(', ');
}

/** The chosen words as the voice says them: "John 3:9: Nicodemus answered and said to Him…". A long passage is said by
 *  its beginning. @param {any} info the toolbar's selInfo */
export function passageWords(info) {
  const keys = keysOf(info);
  // the share's body, not `text`: a poem's lines are one after another in it, not glued
  const text = String((info && ((info.share && info.share.body) || info.text)) || '').replace(/\s+/g, ' ').trim();
  const cut = text.length > 220 ? text.slice(0, text.lastIndexOf(' ', 200)) + '…' : text;
  const place = placeSaid(info, keys);
  return (place && place + ': ') + cut;
}

/** @type {((tapped: boolean) => void) | null} */
let raise = null;
/** The toolbar's way in; `tapped`: as a tap on the verses raises it. @param {((tapped: boolean) => void) | null} fn */
export function onPassageChosen(fn) { raise = fn; }
/** The door's press, or Enter on the verse focus came back to (`own`): chosen, and the toolbar over it.
 *  @param {Element | null} [own] @returns {boolean} */
export function openPassage(own = null) {
  if (!raise || !choosePassage(own)) return false;
  raise(false);
  return true;
}

/** The verses of a note, from its card (NoteSheet.jsx): chosen together, and the toolbar over them.
 *  @param {Element[]} verses @param {boolean} tapped */
export function openVerses(verses, tapped) { if (raise && choosePassages(verses)) raise(tapped); }

/** The verses of these keys that stand on the page being read, first to last. @param {string[]} keys @returns {Element[]} */
export function versesHere(keys) {
  return blocksOf(liveColumn()).filter((el) => isVerse(el) && keys.includes(el.getAttribute('data-hl-key') || ''));
}
