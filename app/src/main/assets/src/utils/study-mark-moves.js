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
   Nothing is ever dropped.

   Notes go with their marks, a bookmark and a link's end with the first of their words. window.__studyMoved(key, at) says
   where a character of an old passage is now (a reading place: utils/scroll-place.js), window.__studyPlace(endpoint) where
   an old key opens (a shared link, a passage in a journal entry: hooks/use-navigate-to-link.js).
   ═══════════════════════════════════════════════════════════════════════ */

import { blockId } from './hl-keys.js';
import { segmentsDomPieces } from './segment-dom-text.js';
import { navHandoff } from './nav-handoff.js';

/** @typedef {{ key: string, start: number, end: number, text: string }} Range */

/** A range at the end of a bookmark's or a link end's key. */
const RANGE = /:(\d+)-(\d+)$/;
/** The letters alone: quotes, spaces and line ends were kept in more than one way. @param {any} t */
const bare = (t) => String(t || '').replace(/[^\p{L}\p{N}]+/gu, '');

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
    const to = moved[key.slice(7)], own = blocks.get(key), whole = !(end > start);
    if (!to || own && (whole || bare(wordsAt(own, start, end)) === bare(text))) return null;
    if (whole || !to.map) return [{ key: 'letter:' + (to.map ? to.find((/** @type {any} */ t) => !t.map && text && wordsAt(blocks.get('letter:' + t), 0, 1e9).includes(text)) || to[0] : to), start, end, text }];
    let k = ''; /** @type {any[]} */ const all = [];
    for (const t of to) {
      if (!t.map) { k = 'letter:' + t; continue; }
      const [from, long, at, now, gone] = t;
      if (from < end && from + long > start) all.push({ k, gone, a: now ? at : at + Math.max(0, start - from), b: at + (now || Math.min(long, end - from)) });
    }
    const there = all.filter((x) => !x.gone);
    /** @type {Range[]} */ const out = [];
    for (const x of there.length ? there : all.slice(0, 1)) {
      const last = out[out.length - 1];
      if (last && last.key === x.k && Math.abs(x.a - last.end) < 200) { last.start = Math.min(last.start, x.a); last.end = Math.max(last.end, x.b); } else out.push({ key: x.k, start: x.a, end: x.b, text: '' });
    }
    for (const r of out) {
      const b = blocks.get(r.key);
      r.text = wordsAt(b, r.start, r.end);
      // made on a text older than the table: the page finds his words by themselves (renderer/anchor-resolve.js)
      if (!out[1] && bare(r.text) !== bare(text) && text && text.length > 11 && wordsAt(b, 0, 1e9).includes(text)) { if (r.key === key) return null; r.text = text; }
    }
    return out.length ? out : own ? null : [{ key: 'letter:' + to[0], start, end, text }];
  }

  /**
   * An endpoint, a link's end or a bookmark's key, where the first of its words stand now; itself when it stays.
   * @param {any} e { key, start?, end?, text?, label? }
   */
  function endOf(e) {
    const k = String((e && e.key) || ''), r = RANGE.exec(k), own = r ? k.slice(0, r.index) : k;
    // a bookmark has the range in its key, a link's end beside it
    const to = rangesOf(own, e?.text || e?.label, r ? +r[1] : e?.start, r ? +r[2] : e?.end);
    if (!to) return e;
    const { key, ...at } = to[0], id = key.split(':')[1];
    return { ...e, key: key + (r ? ':' + at.start + '-' + at.end : ''), ...(at.end && at), ...(id !== own.split(':')[1] && { letterId: id, studyChapterId: id, label: chapters[id].title }) };
  }
  return { rangesOf, endOf, order: [...blocks.keys()] };
}

/**
 * The four stores' data with every mark of the studies on its words again; only what changed is given (changed copies).
 * @param {ReturnType<typeof studyPlaces>} places @param {any} data annotations, notes, bookmarks, links
 */
export function studyMarksMoved({ rangesOf, endOf, order }, data) {
  /** @type {any} */ const out = { moved: 0 };
  // Half a millisecond past its own stamp: the move wins over the same record in another window, his next edit over the move.
  const now = (/** @type {any} */ was, /** @type {any} */ changes) => { out.moved++; return { ...was, ...changes, updated: (was.updated || was.created || 0) + 0.5 }; };

  const ann = data.annotations || {};
  /** @type {Record<string, any[]>} */ const next = { ...ann };
  /** @type {Record<string, string[]>} */ const held = {};
  for (const key in ann) for (const a of [...(ann[key] || [])]) {
    const to = a && rangesOf(key, a.text, a.start, a.end);
    if (!to) continue;
    next[key] = next[key].filter((x) => x !== a);
    if (!next[key][0]) delete next[key];
    to.forEach(({ key: k, ...at }, i) => {
      const id = a.id + (i ? '-' + (i + 1) : ''), list = next[k] || [], twin = list.find((x) => x.id === id && x.groupId === a.groupId), mark = now(a, { ...at, id });
      if (!(twin?.updated >= mark.updated)) next[k] = [...list.filter((x) => x !== twin), mark];   // one that came in twice (a backup): the newer stays
    });
    out.annotations = next;
  }

  for (const key of order) for (const a of next[key] || []) if (a && a.groupId) (held[a.groupId] ||= []).push(key);
  for (const gid in data.notes) {
    /** @type {string[]} */ const keys = data.notes[gid]?.keys || [], gone = keys.map((k) => rangesOf(k)?.[0].key);
    // by its marks, in the order of the page; what is no passage of a study stays
    const mine = [...new Set([...keys.map((k, i) => gone[i] || k).filter((k) => !held[gid] || !order.includes(k)), ...(held[gid] || [])])];
    if (mine.length !== keys.length || mine.some((k) => !keys.includes(k))) (out.notes ||= { ...data.notes })[gid] = now(data.notes[gid], { keys: mine });
  }

  /** @param {'bookmarks' | 'links'} name @param {(x: any) => any} change what is new on it, or a falsy word */
  const each = (name, change) => (data[name] || []).forEach((/** @type {any} */ x, /** @type {number} */ i) => {
    const to = x && change(x);
    if (to) (out[name] ||= [...data[name]])[i] = now(x, to);
  });
  each('bookmarks', (b) => { const to = endOf({ key: b.hlKey, text: b.text, label: b.label }); return to.key !== b.hlKey && { hlKey: to.key, ...(to.text && { text: to.text }) }; });
  each('links', (l) => { const source = endOf(l.source), target = endOf(l.target); return (source !== l.source || target !== l.target) && { source, target }; });
  return out;
}

/** Put the marks right in the stores as they stand. Called when the studies' data has landed. @param {any} [g] */
export function moveStudyMarks(g = globalThis) {
  if (!Array.isArray(g.BIBLE_STUDIES)) return;
  try {
    /** @type {Record<string, any>} */ const stores = { annotations: g.AnnotationStore, notes: g.NoteStore, bookmarks: g.BookmarkStore, links: g.LinkStore }, data = {};
    const late = Object.values(stores).find((s) => s && s.isReady && !s.isReady());
    // A store that is still loading: once it is there, all four again (a note goes with its marks).
    if (late) { const off = late.subscribe(() => { if (late.isReady()) { off(); queueMicrotask(() => moveStudyMarks(g)); } }); }
    const places = studyPlaces(g.BIBLE_STUDIES);
    /** The passage a page is about to open at. @param {'pendingScrollHlKey' | 'pendingScrollFlash'} name */
    const slot = (name) => { const key = navHandoff.peek(name), to = places.endOf({ key }); if (to.key !== key) navHandoff.set(name, to.key.replace(RANGE, '')); };
    g.__studyMoved = (/** @type {string} */ key, /** @type {number} */ at) => { const to = places.rangesOf(key, '', at, at + 9); return to ? [to[0].key, to[0].start] : [key, at]; };
    /** An endpoint whose passage has another key now, as it opens today; any other as it is. @param {any} e */
    g.__studyPlace = (e) => { slot('pendingScrollFlash'); return places.endOf(e); };
    slot('pendingScrollHlKey'); slot('pendingScrollFlash');
    if (late) return;
    for (const n in stores) data[n] = stores[n] && stores[n].all();
    const next = studyMarksMoved(places, data);
    for (const n in stores) if (next[n]) stores[n].replaceAll(next[n]);
    if (next.moved && g.DiagnosticLog) g.DiagnosticLog.note('study-marks', 'moved ' + next.moved);
  } catch (e) { console.error('moveStudyMarks failed', e); }   // the marks stay under their old keys; the next load tries again
}
