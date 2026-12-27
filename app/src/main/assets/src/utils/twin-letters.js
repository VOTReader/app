/* twin-letters: the letters of The Holy Days that have another id in their volume.

   Sixteen entries of The Holy Days stand in another collection too. Thirteen have one id in both places, and so one key for what a
   reader keeps on them. Three letters have two, and a highlight, a note, a bookmark or a link made in one copy was not to be seen
   in the other. What is kept stays where it is, under the name it was made with, as an older version reads it; it is looked for
   under both names: marks and links through renderer/mark-keys.js, the bookmark in ui/components/ChapterBookmarkBtn.jsx.

   The two copies have the same words, but not everywhere the same paragraphs. So a place is carried over by how many characters
   stand before it in the whole letter, white space and the numbers of footnotes left out (twin-letters.test.jsx holds the
   words of the copies to each other). */

import { COL_BY_KEY, colLetterArr } from '../data/scripture-resolution.js';
import { resolveAnchor } from '../renderer/anchor-resolve.js';
import { viewIndexOf } from '../renderer/anchor-view.js';
import { letterBlockPieces } from './excerpt-pieces.js';
import { blockId, letterHlKey } from './hl-keys.js';
import { placeOfKey, twinKeys } from './reading-order.js';

/**
 * A letter's block as the page draws it.
 *   text, at  its words, and where each character stands in its textContent (renderer/anchor-view.js reads them off a page so)
 *   ink       where each character stands that is no white space
 *   before    how many of those the blocks before it have
 * @typedef {{ key: string, text: string, at: number[], ink: number[], before: number }} Block
 */

/** Each of these letters by its id: its page in the reading order, and the id of its other copy. @type {Map<string, { page: string, twin: string }> | null} */
let _names = null;
const names = () => {
  const id = (/** @type {string} */ page) => page.slice(page.indexOf(':') + 1);
  return _names || (_names = new Map([...twinKeys()].filter(([a, b]) => id(a) !== id(b)).map(([a, b]) => [id(a), { page: a, twin: id(b) }])));
};

/** The id in a letter's key; '' in any other key. @param {string | null} key */
const letterId = (key) => { const [kind, id] = String(key).split(':'); return kind === 'letter' ? id : ''; };

/** The page of a letter's other copy, 'letter:<id>'; '' for a letter with one name. @param {string} key */
export function page(key) { const it = names().get(letterId(key)); return it ? 'letter:' + it.twin : ''; }

/** @param {import('./excerpt-pieces.js').Piece[]} pieces @returns {Pick<Block, 'text' | 'at' | 'ink'>} */
function drawn(pieces) {
  let text = '', off = 0, line = false;
  /** @type {number[]} */ const at = [], ink = [];
  for (const p of pieces) {
    if (p.seam) line = !!text;
    else if (!p.fn && p.text) {
      if (line) { text += '\n'; at.push(off); line = false; }
      for (let i = 0; i < p.text.length; i++) { at.push(off + i); if (p.text[i].trim()) ink.push(off + i); }
      text += p.text;
    }
    off += p.text.length;
  }
  return { text, at, ink };
}

/** @type {WeakMap<any, Block[]>} */
const _blocks = new WeakMap();
/** The blocks of one of these letters; none for any other, and none while its text is on the way. @param {string} id @returns {Block[]} */
function blocksOf(id) {
  const it = names().get(id), at = it && placeOfKey(it.page);
  const letter = at && at.kind === 'letter' && colLetterArr(COL_BY_KEY.get(at.col)).find((/** @type {any} */ l) => l && l.id === id);
  if (!letter || !letter.blocks) return [];
  let had = _blocks.get(letter), before = 0;
  if (!had) {
    had = /** @type {Block[]} */ (letter.blocks.map((/** @type {any} */ b, /** @type {number} */ i) => {
      const own = { key: letterHlKey(id, blockId(b, i)), ...drawn(letterBlockPieces(b)), before };
      before += own.ink.length;
      return own;
    }));
    _blocks.set(letter, had);
  }
  return had;
}

/** @param {string | null} key @returns {Block | undefined} */
const blockOf = (key) => blocksOf(letterId(key)).find((b) => b.key === key);

/** The keys of the other copy's blocks that have words of this one. @param {string | null} key @returns {string[]} */
export function blocks(key) {
  const b = blockOf(key), it = names().get(letterId(key));
  if (!b || !it) return [];
  return blocksOf(it.twin).filter((o) => o.before < b.before + b.ink.length && b.before < o.before + o.ink.length).map((o) => o.key);
}

/**
 * Where a stretch of one copy's block stands in a block of the other, or null when none of it is there.
 *   part  some of it stands in the paragraph before or after
 *   last  its last word is in this one
 *   text  '' where the place is sure; else the words that were marked, which an edit changed: they are looked for as on their own page
 * @param {Block} from @param {Block} to @param {number} start @param {number} end @param {any} words the ones that were marked
 */
function across(from, to, start, end, words) {
  const now = words ? resolveAnchor(from.text, { start: viewIndexOf(from.at, start), end: viewIndexOf(from.at, end), text: words }) : null;
  const a = from.before + viewIndexOf(from.ink, now ? from.at[now.start] : start) - to.before;
  const b = from.before + viewIndexOf(from.ink, now ? from.at[now.end - 1] + 1 : end) - to.before;
  const s = Math.max(a, 0), e = Math.min(b, to.ink.length);
  return s < e ? { start: to.ink[s], end: to.ink[e - 1] + 1, part: s > a || e < b, last: e === b, text: now ? '' : words } : null;
}

/**
 * A mark kept on a block, as it stands on another: on the letter's other copy as far as its words are in that block. Between any
 * other two blocks it is the mark as it is (a study note's copies).
 * @param {any} kept @param {string} from the key it is kept under @param {string} to @returns {any[]}
 */
export function mark(kept, from, to) {
  const a = from === to ? undefined : blockOf(from), b = a && blockOf(to);
  if (!a || !b) return [kept];
  const is = across(a, b, kept.start, kept.end, kept.text);
  return is ? [{ ...kept, ...is }] : [];
}

/**
 * The links on a block's words under either name of its letter, an end in the other copy as if it stood here. Null for a letter
 * with one name.
 * @param {string} key @returns {any[] | null}
 */
export function links(key) {
  const here = blockOf(key);
  if (!here) return null;
  const theirs = /** @type {Block[]} */ (blocks(key).map(blockOf)), all = new Map(LinkStore.getForKeyPrefix(key).map((/** @type {any} */ l) => [l.id, l]));
  /** An end's words are told by its key or by its own fields (renderer/dom-links.js). With neither it is the whole block, and so is
   *  one over several paragraphs, kept as 0 to 0. @param {any} end */
  const moved = (end) => {
    const from = theirs.find((b) => end.key === b.key || end.key.startsWith(b.key + ':'));
    if (!from) return end;
    const m = /:(\d+)-(\d+)$/.exec(end.key), s = Number(m ? m[1] : end.start) || 0, e = Number(m ? m[2] : end.end) || 0;
    const is = across(from, here, e > s ? s : 0, e > s ? e : Infinity, end.text);
    return is && is.last ? { ...end, key, start: is.start, end: is.end } : end;
  };
  for (const b of theirs) for (const l of LinkStore.getForKeyPrefix(b.key)) {
    const source = moved(l.source), target = moved(l.target);
    if (source !== l.source || target !== l.target) all.set(l.id, { ...l, source, target });
  }
  return [...all.values()];
}
