/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/focus-state — what is chosen, hovered and lit. Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════

   The focus is the per-frame state every stream shares (CONTRACTS.md §2):
   use-web-camera.js holds it in focusRef, use-web-selection.js writes it,
   web-frame.js webViewArgs hands it to the GL renderer each frame, and the
   overlay reads the same split values. One shape, built here, so a writer
   that sets one field can never drop the others:

     arc       the chosen thread, -1 for none. With prophecy false it indexes
               the OpenBible arcs (g.from / g.to / g.votes, 0..g.count-1); on
               My Web it is the chosen link's index (the rail renderer's).
               With prophecy true it indexes g.prophecy (0..length-1): 107 of
               the asset's 132 prophecy pairs are not OpenBible arcs, so the
               class is its own list, not a flag on an arc.
     prophecy  which list `arc` indexes (above).
     underlay  My Web's other list: with it true `arc` indexes Timothy's
               notes (the rail renderer's underlay), false the reader's
               links. Always false on the canon web (fix-review #4: a
               tapped Timothy thread had no spotlight).
     range     a verse range kept lit, [lo, hi] inclusive verse ids, or null
               (a verse, a run of them, a chapter)
     shelf     what is open on one of My Web's two shelves, { rail, lo, hi } (shelves.js), its
               threads lit; null on the canon web
     hover     the thread under a resting pointer, -1 for none. Hover dims
               nothing (C3). Written IN PLACE (the hover rAF, dropHover): it
               changes per pointer move.
     hoverProphecy  the prophecy pair under a resting pointer when no
               OpenBible arc is (hover -1): its index in g.prophecy, or -1.
               107 of the asset's pairs are no arc, so `hover` cannot name
               them (GL review 2026-10-18). Written in place with `hover`.
     hoverUnderlay  which My Web list `hover` indexes, as `underlay` for
               `arc`; written in place with hover.
     lit       Int32Array of OpenBible arc ids drawn in the lit ink in the
               top pass (go-to, verse mode, a List row under hover or
               focus), or null. Never mutate it: replace it with withLit().
     scene     what the picture is about: 'verse' while the reader stands on one, or a chapter is open (`range`, its
               threads in `lit`), 'path' while they look at their path, '' otherwise. The rest
               of the web recedes further for each (restOf, sw-ink VERSE_REST, PATH_REST).
     bright    where a verse has many lines, the ones of `lit` in full gold (brightOf); the rest of
               them are thin and faint. Null: all of them are in full gold
     litKey    a content key of `lit` and `bright` ('' for none), so the renderer uploads
               a new id set only when the key changes.

   Every other field's write replaces focusRef.current with focusState(...) or
   withLit(...). */

import { TAP_CONTEXT, VERSE_REST, PATH_REST } from './sw-ink.js';

/**
 * @typedef {{ arc: number, prophecy: boolean, underlay: boolean, range: [number, number] | null, shelf: { rail: number, lo: number, hi: number } | null,
 *   hover: number, hoverProphecy: number, hoverUnderlay: boolean,
 *   lit: Int32Array | null, bright: Int32Array | null, scene: '' | 'verse' | 'path',
 *   litKey: string }} Focus
 */
/**
 * A whole focus: the defaults (nothing chosen, hovered or lit) with `patch` over them.
 * @param {Partial<Omit<Focus, 'lit'>> & { lit?: ArrayLike<number> | null }} [patch]  `lit` may be any
 *   array of arc ids (it is copied into an Int32Array); `litKey` is always recomputed from it
 * @returns {Focus}
 */
export function focusState(patch) {
  /** @type {Focus} */
  const f = { arc: -1, prophecy: false, range: null, shelf: null, hover: -1, hoverProphecy: -1,
    underlay: false, hoverUnderlay: false, scene: '', lit: null, bright: null, litKey: '' };
  if (patch) Object.assign(f, patch);
  if (f.arc == null) f.arc = -1;
  if (f.hover == null) f.hover = -1;
  if (f.hoverProphecy == null) f.hoverProphecy = -1;
  if (!f.range) f.range = null;
  if (!f.shelf) f.shelf = null;
  if (!f.scene) f.scene = '';
  f.prophecy = !!f.prophecy;
  f.underlay = !!f.underlay;
  f.hoverUnderlay = !!f.hoverUnderlay;
  // the key always follows the set, so no writer can hand the renderer a stale one
  const ids = f.lit;
  f.lit = ids && ids.length ? (ids instanceof Int32Array ? ids : Int32Array.from(ids)) : null;
  if (!f.lit || !f.bright || !f.bright.length) f.bright = null;
  f.litKey = litKeyOf(f.lit) + (f.bright ? '/' + litKeyOf(f.bright) : '');
  return f;
}

/**
 * The content key of a lit set: its length and an FNV-1a hash of its ids, so two sets with the
 * same ids in the same order share a key and the renderer skips the upload.
 * @param {ArrayLike<number> | null | undefined} ids
 * @returns {string}  '' for none
 */
export function litKeyOf(ids) {
  if (!ids || !ids.length) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < ids.length; i++) {
    let v = ids[i] | 0;
    for (let k = 0; k < 4; k++) { h ^= v & 0xff; h = Math.imul(h, 0x01000193); v >>>= 8; }
  }
  return ids.length + ':' + (h >>> 0).toString(36);
}

/**
 * The same focus with a new lit set (null or empty clears it). A copy, never a mutation.
 * @param {Focus} focus
 * @param {ArrayLike<number> | null | undefined} ids  OpenBible arc ids
 * @param {Int32Array | null} [bright]  the ones in full gold (brightOf); null: all of them
 * @returns {Focus}
 */
export function withLit(focus, ids, bright = null) {
  return focusState(Object.assign({}, focus, { lit: ids || null, bright }));
}

/** How many of a verse's lines stand in full gold where it has more, and how many more it takes: a
 * verse with a few over the dozen shows them all. */
export const BRIGHT_MOST = 12;
const BRIGHT_SPARE = 4;

/**
 * The lines of a verse that stand in full gold: the strongest dozen, which head its list, and those
 * whose rows the reader has in view (`seen`), so what is read beside the web is what is bright on it.
 * Null where the verse has few enough to show them all.
 * @param {any} g  the decoded graph
 * @param {ArrayLike<number> | null | undefined} ids  the verse's lines (focus.lit)
 * @param {ArrayLike<number> | null} [seen]  arc ids
 * @returns {Int32Array | null}
 */
export function brightOf(g, ids, seen) {
  if (!g || !ids || ids.length <= BRIGHT_MOST + BRIGHT_SPARE) return null;
  const all = Array.from(ids);
  const span = (/** @type {number} */ i) => { const [a, b] = threadEnds(g, i); return b > a ? b - a : a - b; };
  const bright = new Set([...all].sort((i, j) => strengthOf(g, j) - strengthOf(g, i) || span(i) - span(j) || i - j).slice(0, BRIGHT_MOST));
  if (seen && seen.length) {
    const own = new Set(all);
    for (const i of Array.from(seen)) if (own.has(i)) bright.add(i);
  }
  return Int32Array.from(bright).sort();
}

/**
 * The share of its ink the rest of the web keeps under this focus: the tap's own, further back while
 * the reader stands on a verse, and furthest while they look at their path.
 * @param {{ scene?: string } | null | undefined} focus
 */
export function restOf(focus) {
  const scene = focus ? focus.scene : '';
  return scene === 'path' ? PATH_REST : scene === 'verse' ? VERSE_REST : TAP_CONTEXT;
}

/**
 * The two verses a thread joins. A thread is its arc's id; a prophecy pair the OpenBible data does not
 * hold comes after the last arc, at g.count + its index in g.prophecy (lit, bright, a list's rows).
 * @param {any} g @param {number} id
 * @returns {[number, number]}
 */
export function threadEnds(g, id) {
  const p = id >= g.count ? g.prophecy[id - g.count] : null;
  return p ? [Math.min(p.a, p.b), Math.max(p.a, p.b)] : [g.from[id], g.to[id]];
}

/** A thread's focus: its arc, or its pair. @param {any} g @param {number} id  -1 for none */
export function threadFocus(g, id) {
  return id >= g.count ? { arc: id - g.count, prophecy: true } : { arc: id, prophecy: false };
}

/** What a prophecy pair that is no arc counts for where the strongest come first: readers have not
 * voted on it, so it stands among a verse's strong ones and never before the best known. */
export const PAIR_STRENGTH = 50;
/** A thread's strength: its readers' votes. @param {any} g @param {number} id */
export function strengthOf(g, id) { return id < g.count ? g.votes[id] : PAIR_STRENGTH; }

const PROPHECY_INDEX = new WeakMap();
/**
 * The index in g.prophecy of the pair joining verses a and b (either order), or -1. Built once
 * per graph. The panel's "Prophecy fulfilled" and the GL's prophecy class both ask this.
 * @param {{ prophecy?: Array<{ a: number, b: number }> }} g
 * @param {number} a @param {number} b  verse ids
 */
export function prophecyIndexOf(g, a, b) {
  if (!g || !g.prophecy || !g.prophecy.length) return -1;
  let map = PROPHECY_INDEX.get(g);
  if (!map) {
    map = new Map();
    g.prophecy.forEach((p, k) => {
      const key = p.a < p.b ? p.a + ':' + p.b : p.b + ':' + p.a;
      if (!map.has(key)) map.set(key, k);
    });
    PROPHECY_INDEX.set(g, map);
  }
  const k = map.get(a < b ? a + ':' + b : b + ':' + a);
  return k === undefined ? -1 : k;
}

