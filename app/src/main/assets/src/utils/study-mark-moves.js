/* ═══════════════════════════════════════════════════════════════════════
   study-mark-moves — a study's marks stay on their words when its text is set right (r10, 2026-12-25)
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js; data/translations.js calls it as the studies land, before a page of them is drawn.

   Corpus 90 set the Bible studies right by their books. "More Than a Man" had cards run together, passages cut in two,
   passages missing and words that were never the book's. The data says where the old words stand: `moved` on a study, an old
   passage, "<chapter>:<rest of the key>", to
     the passage that has the same text now, or
     its words in their order, passage by passage: ["<passage>", [from, length, at], ...]. `length` characters from `from` of the
     old text stand at `at` of the new one; a fourth number: they were mended, and are that many characters now; a fifth: they
     are gone, and these are the words beside them.
   Both texts are the drawn one (textContent). An old key is never given to a new passage (tools/block-ids.mjs). The search for
   the words is done where the studies are made, not here (docs/DATA-FORMATS.md, Format D).

   A mark on a passage that is in the table goes by its place there, unless its own words stand at that place today: then it was
   made on the text of today. So a second pass moves nothing. It covers the words that took the place of his, in another passage
   or in two or three where the old one was cut or much was put in between (one group, as a selection over paragraphs is).
   A mark most of whose words left the book goes to where they stood and keeps his own words (`gone`; no later pass touches
   it): the page draws a dotted line there (annotation-engine.jsx). Nothing is ever dropped.

   Notes go with their marks, a bookmark and a link's end with the first of their words. window.__studyMoved(key, at) says
   where a character of an old passage is now (a reading place: utils/scroll-place.js), window.__studyPlace(endpoint) where
   an old key opens (a shared link, a passage in a journal entry: hooks/use-navigate-to-link.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { blockId } from './hl-keys.js';
import { excerptBlocks } from './excerpt-pieces.js';
import { segmentsDomPieces } from './segment-dom-text.js';
import { navHandoff } from './nav-handoff.js';

/** @typedef {{ key: string, start: number, end: number, text: string, gone?: 1 }} Range  gone: his words are not in the book; this is where they stood */
/** @typedef {{ rangesOf: (key: string, text?: any, start?: any, end?: any) => Range[] | null, endOf: (e: any) => any, order: string[], linkEndOf?: (e: any) => any }} Places
 *   rangesOf: what a mark covers now, null where it stays; endOf: a link's end or a bookmark, itself where it stays; order: the keys as they are read;
 *   linkEndOf: endOf for a link's end, which can be a whole chapter */

/** A range at the end of a bookmark's or a link end's key. */
export const RANGE = /:(\d+)-(\d+)$/;
/** The letters alone: quotes, spaces and line ends were kept in more than one way. @param {any} t */
export const bare = (t) => String(t || '').replace(/[^\p{L}\p{N}]+/gu, '');

/** Characters start..end of a passage as a mark records them (renderer/anchor-view.js): no numbers of notes, a line's end between lines.
 *  @param {any} b a block @param {number} start @param {number} end */
function wordsAt(b, start, end) {
  let text = '', off = 0, br = false;
  for (const line of b.lines || [b.segments || [{ v: b.text || b.caption }]]) {
    for (const p of segmentsDomPieces(line)) {
      const v = p.fn ? '' : p.text.slice(Math.max(0, start - off), Math.max(0, end - off));
      if (p.seam) br = true;
      if (v) { text += (br && text ? '\n' : '') + v; br = false; }
      off += p.text.length;
    }
    br = true;
  }
  return text;
}

/**
 * Where the marks of these studies stand now.
 * @param {any[]} studies
 */
export function studyPlaces(studies) {
  /** @type {Record<string, any>} */ const moved = {}, chapters = {};
  /** @type {Map<string, any>} */ const blocks = new Map();
  const add = (/** @type {any[]} */ list, /** @type {string} */ under) => (list || []).forEach((b, i) => {
    const key = under + blockId(b, i);
    if (b.type === 'prophecy-group') {
      add(b.intro, key + ':intro:');
      for (const side of ['ot', 'nt', 'vot']) add(b[side]?.blocks, key + ':' + side + ':');
    } else if (b.type !== 'heading') blocks.set(key, b);
  });
  for (const s of studies) {
    Object.assign(moved, s.moved);
    for (const c of s.chapters) { chapters[c.id] = c; add(c.blocks, 'letter:' + c.id + ':'); }
  }

  /**
   * What a mark covers now, in the order of its words, or null: it stays as it is.
   * @param {string} key without a range @param {any} [text] @param {any} [start] @param {any} [end] none: the whole passage
   * @returns {Range[] | null}
   */
  function rangesOf(key, text, start, end) {
    const to = moved[key.slice(7)], own = blocks.get(key), whole = !(end > start), his = bare(text);
    const hasHis = (/** @type {string} */ k) => his && bare(wordsAt(blocks.get(k), 0, 1e9)).includes(his);
    if (!to || own && !whole && bare(wordsAt(own, start, end)) === his) return null;
    if (whole || !to.map) {
      // the passage with his words, his own first; words mended since are in none: his own, else the first
      const all = [to].flat().filter((/** @type {any} */ t) => !t.map).map((/** @type {string} */ t) => 'letter:' + t);
      if (own) all.unshift(key);
      const at = all.find(hasHis) || all[0];
      return at === key ? null : [{ key: at, start, end, text }];
    }
    let k = '', long = 0, kept = 0, held = 0; /** @type {any[]} */ const all = [];
    for (const t of to) {
      if (!t.map) { k = 'letter:' + t; continue; }
      const [from, n, at, now, gone] = t, a = Math.max(start, from), z = Math.min(end, from + n);
      long = from + n;
      if (!now) kept += n;
      if (a >= z) continue;
      all.push({ k, gone, a: now ? at : at + a - from, b: at + (now || z - from) });
      if (!gone) held += z - a;
    }
    // Most of his words are not in the book, or hardly one of the passage (the table then lays its words on others in turn).
    const gone = held * 2 < end - start || kept * 4 < long;
    /** @type {Range[]} */ const out = [];
    for (const x of gone ? all.slice(0, 1) : all.filter((y) => !y.gone)) {
      const last = out[out.length - 1];
      if (last?.key === x.k && Math.abs(x.a - last.end) < 200) { last.start = Math.min(last.start, x.a); last.end = Math.max(last.end, x.b); } else out.push({ key: x.k, start: x.a, end: x.b, text });
    }
    for (const r of out) {
      const here = wordsAt(blocks.get(r.key), r.start, r.end);
      // made on a text older than the table: the page finds his words by themselves (renderer/anchor-resolve.js)
      if (!out[1] && bare(here) !== his && his.length > 9 && hasHis(r.key)) { if (r.key === key) return null; } else if (gone && text) r.gone = 1;
      else r.text = here;
    }
    return out[0] ? out : own ? null : [{ key: 'letter:' + to[0], start, end, text }];
  }

  /**
   * An endpoint, a link's end or a bookmark's key, where the first of its words stand now; itself when it stays.
   * @param {any} e { key, start?, end?, text?, label? }
   */
  function endOf(e) {
    if (!e?.key || e.gone) return e;
    const k = String(e.key), r = RANGE.exec(k), own = r ? k.slice(0, r.index) : k;
    // a bookmark has the range in its key, a link's end beside it
    const to = rangesOf(own, e.text || e.label, r ? +r[1] : e.start, r ? +r[2] : e.end);
    if (!to) return e;
    const { key, ...at } = to[0], id = key.split(':')[1];
    return { ...e, key: key + (r ? ':' + at.start + '-' + at.end : ''), ...(at.end && at), ...(id !== own.split(':')[1] && { letterId: id, studyChapterId: id, label: chapters[id].title }) };
  }
  /**
   * A whole chapter linked before 12-27 is kept by its first block. In 49 of the 72 that is a heading, a picture or a prophecy, which has no
   * place for the link's icon: it goes to the chapter's first words, by which one is kept today (nav-index.js topBlockIdOf).
   * @param {any} e
   */
  function linkEndOf(e) {
    const [, id, at, more] = String(e?.key).split(':'), c = chapters[id];
    // a first block that is gone (the heading over section 1) is no passage and in no table
    const top = at === String(blockId(c?.blocks[0], 0)) || !blocks.has(e?.key) && !moved[id + ':' + at];
    if (!c || !top || more || e.text || e.end || e.gone) return endOf(e);
    const key = 'letter:' + id + ':' + excerptBlocks(c).find((b) => !b.head)?.key;
    return key === e.key ? e : { ...e, key };
  }
  return { rangesOf, endOf, linkEndOf, order: [...blocks.keys()] };
}

/**
 * The four stores' data with every mark of the studies on its words again; only what changed is given (changed copies).
 * @param {Places} places @param {any} data annotations, notes, bookmarks, links
 */
export function studyMarksMoved({ rangesOf, endOf, order, linkEndOf = endOf }, data) {
  /** @type {any} */ const out = { moved: 0 };
  // Half a millisecond past its own stamp: the move wins over the same record in another window, his next edit over the move.
  const now = (/** @type {any} */ was, /** @type {any} */ changes) => { out.moved++; return { ...was, ...changes, updated: (was.updated || was.created || 0) + 0.5 }; };

  const ann = data.annotations || {};
  /** @type {Record<string, any[]>} */ const next = { ...ann };
  /** @type {Record<string, string[]>} */ const held = {};
  for (const key in ann) for (const a of [...(ann[key] || [])]) {
    const to = a && !a.gone && rangesOf(key, a.text, a.start, a.end);
    if (!to) continue;
    next[key] = next[key].filter((x) => x !== a);
    if (!next[key][0]) delete next[key];
    to.forEach(({ key: k, ...at }, i) => {
      const id = a.id + (i ? '-' + (i + 1) : ''), list = next[k] || [], twin = list.find((x) => x.id === id && x.groupId === a.groupId), mark = now(a, { ...at, id });
      if (!(twin?.updated >= mark.updated)) next[k] = [...list.filter((x) => x !== twin), mark];   // one that came in twice (a backup): the newer stays
    });
    out.annotations = next;
  }

  for (const key of order) for (const a of next[key] || []) if (a?.groupId) (held[a.groupId] ||= []).push(key);
  for (const gid in data.notes) {
    /** @type {string[]} */ const keys = data.notes[gid]?.keys || [];
    // by its marks, in the order of the page; what is no passage of a study stays
    const mine = [...new Set([...keys.map((k) => rangesOf(k)?.[0].key || k).filter((k) => !held[gid] || !order.includes(k)), ...(held[gid] || [])])];
    if (mine.length !== keys.length || mine.some((k) => !keys.includes(k))) (out.notes ||= { ...data.notes })[gid] = now(data.notes[gid], { keys: mine });
  }

  /** @param {'bookmarks' | 'links'} name @param {(x: any) => any} change what is new on it, or a falsy word */
  const each = (name, change) => (data[name] || []).forEach((/** @type {any} */ x, /** @type {number} */ i) => {
    const to = x && change(x);
    if (to) (out[name] ||= [...data[name]])[i] = now(x, to);
  });
  each('bookmarks', (b) => { const { key, text, gone } = endOf({ ...b, key: b.hlKey }); return key !== b.hlKey && { hlKey: key, text, gone }; });
  each('links', (l) => { const source = linkEndOf(l.source), target = linkEndOf(l.target); return (source !== l.source || target !== l.target) && { source, target }; });
  return out;
}

/**
 * Put the marks right in the four stores as they stand (the studies', and the Introductions': introduction-marks.js).
 * @param {any} g @param {string} name for the log @param {() => Places} placesOf
 */
export function moveMarks(g, name, placesOf) {
  try {
    /** @type {Record<string, any>} */ const stores = { annotations: g.AnnotationStore, notes: g.NoteStore, bookmarks: g.BookmarkStore, links: g.LinkStore }, data = {};
    const late = Object.values(stores).find((s) => s?.isReady && !s.isReady());
    // A store that is still loading: once it is there, all four again (a note goes with its marks).
    if (late) { const off = late.subscribe(() => { if (late.isReady()) { off(); queueMicrotask(() => moveMarks(g, name, placesOf)); } }); }
    const places = placesOf();
    if (late) return;
    for (const n in stores) data[n] = n === 'bookmarks' ? stores[n]?.records() : stores[n]?.all();   // every record, not one for a page
    const next = studyMarksMoved(places, data);
    for (const n in stores) if (next[n]) stores[n].replaceAll(next[n]);
    if (next.moved) g.DiagnosticLog?.note(name, 'moved ' + next.moved);
  } catch (e) { console.error(name + ' failed', e); }   // the marks stay under their old keys; the next load tries again
}

/** Called when the studies' data has landed. @param {any} [g] */
export function moveStudyMarks(g = globalThis) {
  if (Array.isArray(g.BIBLE_STUDIES)) moveMarks(g, 'study-marks', () => {
    const places = studyPlaces(g.BIBLE_STUDIES);
    /** The passage a page is about to open at. @param {'pendingScrollHlKey' | 'pendingScrollFlash'} name */
    const slot = (name) => { const key = navHandoff.peek(name), to = places.endOf({ key }); if (to.key !== key) navHandoff.set(name, to.key.replace(RANGE, '')); };
    g.__studyMoved = (/** @type {string} */ key, /** @type {number} */ at) => { const to = places.rangesOf(key, '', at, at + 9); return to ? [to[0].key, to[0].start] : [key, at]; };
    /** An endpoint whose passage has another key now, as it opens today; any other as it is. @param {any} e */
    g.__studyPlace = (e) => { slot('pendingScrollFlash'); return places.endOf(e); };
    slot('pendingScrollHlKey'); slot('pendingScrollFlash');
    return places;
  });
}
