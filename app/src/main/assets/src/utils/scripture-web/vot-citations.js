/* The Volumes' own citations of Scripture, for the cards of the Scripture Web. In bundle-d. Pure: the corpus comes as
   an argument, never from a global.

   The web's asset says for each edge where it is cited: the block of the letter, and the footnote's number, the n-th
   inline reference, or the span a study note quotes. Here those become what a reader sees (citationsForVerse,
   letterCiteSites, excerptFor).

   The asset holds places and never words: those are read from the corpus, so no old quotation outlives a correction.
   Before the corpus is here every citation comes back with its title and `excerpt: ''`; ask again once it is.

   THE TEXT DOMAIN. The asset's offsets count in `formatAText` / `formatBText` below, and tools/gen-scripture-web.mjs
   imports these same functions. It is the reader's text (segment-dom-text.js segmentsReadText) without the {{ref:}}
   tokens, a poem's lines joined by '\n'. */

import { COLLECTIONS, READING_CHAIN } from '../../data/scripture-resolution.js';
import { segmentRenderText } from '../segment-dom-text.js';
import { splitFormatBInline } from '../format-b-inline.js';
import { entryHlBase, blockId } from '../hl-keys.js';
import { setQuotes } from '../study-titles.js';

/** The longest excerpt a card is given, in characters (ellipses included). */
export const EXCERPT_MAX = 280;
/** A single short sentence ("Kiss the Son.") borrows the one before it while the pair fits. */
const EXCERPT_MIN = 90;

/** Site kinds, as the asset numbers them (the order is the shipped format). */
export const CITE_KINDS = ['footnote', 'votNote', 'wtlb', 'study'];

/** Every collection the web may name: all of COLLECTIONS but Answers, which it does not cite from. */
const CITED = COLLECTIONS.filter((c) => c.volKey !== 'answers');
/** Collection order for sorting and naming: reading order, then the Bible Studies. */
export const COLLECTION_ORDER = [...READING_CHAIN, 'studies'];
/** What a reader calls each collection. @type {Record<string, string>} */
export const COLLECTION_NAMES = { ...Object.fromEntries(CITED.map((c) => [c.volKey, c.label])), studies: 'Bible Studies' };
/** The reader screen each letter collection opens on. @type {Record<string, string>} */
const LETTER_SCREENS = Object.fromEntries(CITED.map((c) => [c.volKey, c.letterScreen]));

/** The name a reader knows a collection by; '' for an unknown key. */
export function collectionName(volKey) {
  return Object.prototype.hasOwnProperty.call(COLLECTION_NAMES, volKey) ? COLLECTION_NAMES[volKey] : '';
}

/* ── the text domain ───────────────────────────────────────────────────── */

const REF_TOKEN = /\{\{ref:([^}]+)\}\}/g;

/**
 * One run of segments as the reader reads it, without footnote markers and {{ref:}}, and where each of them stood. As
 * segmentsReadText does it: the collision guard runs without the markers, a letter-link gives its label, a stanza break
 * is a space (nothing more after a line break).
 * @param {Array<any>} segments
 * @param {{text:string, fn:Array<[string, number]>, refs:Array<[string, number]>}} acc
 */
function appendRun(segments, acc) {
  const run = [];
  /** @type {Array<[string, number]>} footnote number, index in `run` it precedes */
  const marks = [];
  for (const seg of segments || []) {
    if (!seg) continue;
    if (seg.t === 'fn') marks.push([String(seg.v == null ? '' : seg.v), run.length]);
    else run.push(seg);
  }
  let m = 0;
  for (let i = 0; i < run.length; i++) {
    while (m < marks.length && marks[m][1] === i) acc.fn.push([marks[m++][0], acc.text.length]);
    const seg = run[i];
    if (seg.t === 'stanza-break') { if (!i || !acc.text.endsWith('\n')) acc.text += ' '; continue; }
    if (seg.t === 'letter-link') { acc.text += String(seg.label == null ? '' : seg.label); continue; }
    const piece = String(segmentRenderText(run, i));
    // a space before a mark, then a new line: one gap
    if (piece[0] === '\n' && m && marks[m - 1][1] === i && / $/.test(acc.text)) acc.text = acc.text.slice(0, -1);
    let last = 0;
    for (const hit of piece.matchAll(REF_TOKEN)) {
      acc.text += piece.slice(last, hit.index);
      acc.refs.push([hit[1].trim(), acc.text.length]);
      last = hit.index + hit[0].length;
    }
    acc.text += piece.slice(last);
  }
  while (m < marks.length) acc.fn.push([marks[m++][0], acc.text.length]);
}

/**
 * A Format A block (a letter's, a Bible Study's) in the text domain.
 * @param {any} block
 * @returns {{text:string, fn:Array<[string, number]>, refs:Array<[string, number]>}}
 * fn: [footnote number, offset]; refs: [reference, offset], in document order
 */
export function formatAText(block) {
  const acc = { text: '', fn: [], refs: [] };
  if (!block) return acc;
  if (Array.isArray(block.segments)) appendRun(block.segments, acc);
  else if (Array.isArray(block.lines)) {
    block.lines.forEach((line, li) => {
      if (li > 0) acc.text += '\n';
      if (Array.isArray(line)) appendRun(line, acc);
    });
  } else if (typeof block.text === 'string') acc.text = block.text;
  else if (typeof block.caption === 'string') acc.text = block.caption;
  return acc;
}

/**
 * A Format B paragraph in the text domain: without emphasis markers, {{ref:}}, {{nav:}} and the source line ("[From “…”
 * ~ Volume 7]"); line breaks stay.
 * @param {string} raw paragraph text
 * @returns {{text:string, fn:Array<[string, number]>, refs:Array<[string, number]>}}
 */
export function formatBText(raw) {
  const acc = { text: '', fn: [], refs: [] };
  const emit = (src) => {
    for (const seg of splitFormatBInline(src)) {
      if (!seg) continue;
      if (seg.startsWith('**') && seg.endsWith('**') && seg.length >= 4) { emit(seg.slice(2, -2)); continue; }
      if (seg.startsWith('_') && seg.endsWith('_') && seg.length >= 2) { emit(seg.slice(1, -1)); continue; }
      const ref = /^\{\{ref:(.+)\}\}$/.exec(seg);
      if (ref) { acc.refs.push([ref[1].trim(), acc.text.length]); continue; }
      if (/^\{\{nav:[^}]+\}\}$/.test(seg) || /^\[From [^\]]+\]$/.test(seg)) continue;
      acc.text += seg;
    }
  };
  if (typeof raw === 'string') emit(raw);
  return acc;
}

/* ── addressing a block ────────────────────────────────────────────────── */

/**
 * The block a citation stands in: `p` is its place in `blocks` or `paragraphs`; `sub` reaches into a study's prophecy
 * group: [part, index], the part one of intro / ot / nt / vot.
 * @param {any} entry @param {number} p @param {[string, number]|null|undefined} [sub]
 * @returns {{text:string, fn:Array<[string, number]>, refs:Array<[string, number]>}|null}
 */
export function blockTextAt(entry, p, sub) {
  if (!entry || !(p >= 0)) return null;
  if (Array.isArray(entry.paragraphs)) {
    const para = entry.paragraphs[p];
    return para ? formatBText(para.text) : null;
  }
  if (!Array.isArray(entry.blocks)) return null;
  let block = entry.blocks[p];
  if (block && sub) {
    const part = sub[0] === 'intro' ? block.intro : block[sub[0]] && block[sub[0]].blocks;
    block = Array.isArray(part) ? part[sub[1]] : null;
  }
  return block ? formatAText(block) : null;
}

/**
 * The end of the reader's key for that block: its id (utils/hl-keys.js blockId); in a prophecy group the group's id,
 * the part and the inner block's id. The graph goes by place, the key by id. Without the entry the places stand in, for
 * an id is its place until an edit reshapes the entry.
 * @param {any} entry @param {number} p @param {[string, number]|null|undefined} [sub]
 * @returns {string}
 */
export function blockKeyTail(entry, p, sub) {
  const list = entry ? (Array.isArray(entry.paragraphs) ? entry.paragraphs : entry.blocks) : null;
  const b = Array.isArray(list) ? list[p] : null;
  const g = blockId(b, p);
  if (!sub) return String(g);
  const part = b ? (sub[0] === 'intro' ? b.intro : b[sub[0]] && b[sub[0]].blocks) : null;
  return g + ':' + sub[0] + ':' + blockId(Array.isArray(part) ? part[sub[1]] : null, sub[1]);
}

/* ── excerpts ──────────────────────────────────────────────────────────── */

/** Sentence ends: terminal punctuation, any closing quotes or brackets, then space. */
const SENTENCE_END = /[.!?…]+["'”’)\]]*(?=\s|$)/g;

/** Has letters or digits: a piece without (a lone "()" a removed reference leaves) is no sentence. */
const WORDY = /[\p{L}\p{N}]/u;

/** [start, end) of every sentence of `text`, whitespace between them excluded;
 *  a wordless piece joins the sentence before it. */
function sentences(text) {
  /** @type {Array<[number, number]>} */
  const out = [];
  let start = 0;
  const add = (end) => {
    const piece = text.slice(start, end);
    if (!piece.trim()) return;
    if (!WORDY.test(piece) && out.length) out[out.length - 1][1] = end;
    else out.push([start, end]);
  };
  for (const m of text.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    add(end);
    start = end;
  }
  add(text.length);
  return out.map(([s, e]) => {
    while (s < e && /\s/.test(text[s])) s++;
    return [s, e];
  });
}

/**
 * A slice made fit for a card: a line break becomes `line` (tools/link-pages.mjs keeps them), else a space after a
 * sentence and " / " within one; what a removed reference leaves behind goes (" - ", "()", "(Also see )", "~ ( NKJV)").
 * @param {string} s @param {string} [line]
 */
export function cleanExcerpt(s, line) {
  return String(s)
    .replace(/ ?~? ?\( [A-Z]{3,4}\)/g, '')   // "~ (John 20:22 NKJV)" without its reference
    .replace(/([,;])(?:\s*[,;])+/g, (m) => (m.includes(';') ? ';' : ','))
    .replace(/\((?:\s|[,;]|also|see|quotes|i\.e\.)*\)/gi, '')   // brackets with only the words that led to one
    .replace(/[,;\s]+\)/g, ')').replace(/\(\s+/g, '(')
    // Only a dash with nothing after it but punctuation or the line's end: one between two words stays.
    .replace(/\s+[-–—·~][ \t]*(?=[,.;:!?)\]]|\n|$)/g, '')
    .replace(/\s*\n[\s\n]*/g, (m, off, all) => line || (/[.!?:;…,”’"]$/.test(all.slice(0, off)) ? ' ' : ' / '))
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^[\s/·–—-]+|[\s/]+$/g, '');
}

/** Cut `s` to at most `max` characters on a word boundary, keeping the side `keep` names. */
function clip(s, max, keep) {
  if (s.length <= max) return s;
  if (keep === 'end') {
    let cut = s.slice(s.length - (max - 1));
    const sp = cut.search(/\s/);
    if (sp >= 0 && sp < 40) cut = cut.slice(sp + 1);
    return '…' + cut.replace(/^[\s,;:.-]+/, '');
  }
  let cut = s.slice(0, max - 1);
  const sp = cut.search(/\s\S*$/);
  if (sp > max - 60) cut = cut.slice(0, sp);
  return cut.replace(/[\s,;:-]+$/, '') + '…';
}

/**
 * The sentence a footnote or reference closes, with the one before it when that is short and both fit; cut at a word to
 * EXCERPT_MAX, with an ellipsis where it was cut.
 * @param {string} text @param {number} at offset of the cite in `text`
 */
export function excerptAround(text, at) {
  const t = String(text || '');
  if (!t.trim()) return '';
  let p = Math.max(0, Math.min(at, t.length));
  while (p > 0 && /\s/.test(t[p - 1])) p--;
  const ss = sentences(t);
  if (!ss.length) return '';
  let k = ss.findIndex(([s, e]) => p > s && p <= e);
  if (k < 0) k = ss.findIndex(([s]) => s >= p);
  if (k < 0) k = ss.length - 1;
  let [s, e] = ss[k];
  // a cite in the middle of a sentence quotes the words before it: the
  // sentence still ends where it ends, but the clip keeps the cite's side
  const mid = p < e - 1;
  let out = cleanExcerpt(t.slice(s, e));
  while (k > 0 && out.length < EXCERPT_MIN) {
    const [ps] = ss[k - 1];
    const wider = cleanExcerpt(t.slice(ps, e));
    if (wider.length > EXCERPT_MAX) break;
    out = wider; s = ps; k--;
  }
  if (out.length <= EXCERPT_MAX) return out;
  if (mid) {
    // keep a window that ends shortly after the cite
    const head = cleanExcerpt(t.slice(s, p));
    if (head.length > EXCERPT_MAX - 1) return clip(head, EXCERPT_MAX, 'end');
    return clip(out, EXCERPT_MAX, 'start');
  }
  return clip(out, EXCERPT_MAX, 'end');
}

/**
 * The letter's own words that a study note quotes, cut to EXCERPT_MAX.
 * @param {string} text @param {number} at @param {number} len
 */
export function excerptSpan(text, at, len) {
  const t = String(text || '');
  if (!(at >= 0) || !(len > 0) || at >= t.length) return '';
  const lead = at > 0 && !/[.!?…”’"]\s*$/.test(t.slice(0, at)) ? '…' : '';
  const raw = t.slice(at, at + len);
  const end = at + len >= t.length || /[.!?…]["'”’)\]]*$/.test(raw) ? '' : '…';
  const out = cleanExcerpt(raw);
  if (!out) return '';
  if ((lead + out + end).length <= EXCERPT_MAX) return lead + out + end;
  return lead ? clip(lead + out, EXCERPT_MAX, 'start') : clip(out, EXCERPT_MAX, 'start');
}

/* ── the corpus ────────────────────────────────────────────────────────── */

/**
 * @typedef {{
 * letter?: (volKey:string, id:string) => any,
 * studyChapter?: (studyId:string, chapterId:string) => any,
 * }} CitationCorpus
 * Two lookups, both optional, both returning null until their corpus lands:
 * `letter` finds an entry (a letter, a preface, a WTLB / Blessed / Holy Days
 * entry) by collection and id; `studyChapter` a Bible Study's chapter.
 * windowCorpus() builds one from the reader's globals.
 */

/**
 * "two/the-wide-path", "wtlb1/devotion", "study:more-than-a-man/mtm-ch5": what the edges go by.
 * @param {string} key
 * @returns {{volKey?:string, id?:string, studyId?:string, chapterId?:string}|null}
 */
export function parseLetterKey(key) {
  const s = String(key || '');
  const study = /^study:([^/]+)\/(.+)$/.exec(s);
  if (study) return { studyId: study[1], chapterId: study[2] };
  const at = s.indexOf('/');
  if (at <= 0 || at === s.length - 1) return null;
  return { volKey: s.slice(0, at), id: s.slice(at + 1) };
}

/** The letter key of an edge (or a votLink / prophecy pair's study chapter). */
export function letterKeyOf(edge) {
  if (!edge) return '';
  if (edge.studyId) return 'study:' + edge.studyId + '/' + edge.chapterId;
  const id = edge.letterId || edge.entryId;
  return edge.volKey && id ? edge.volKey + '/' + id : '';
}

/** @param {CitationCorpus|null|undefined} corpus @param {string} key */
function entryFor(corpus, key) {
  const k = parseLetterKey(key);
  if (!corpus || !k) return null;
  try {
    if (k.studyId) return typeof corpus.studyChapter === 'function' ? corpus.studyChapter(k.studyId, k.chapterId) || null : null;
    return typeof corpus.letter === 'function' ? corpus.letter(k.volKey, k.id) || null : null;
  } catch (_e) { return null; }
}

/**
 * '' when the corpus is not here, or the place no longer fits: the reader then has a newer letter than the asset.
 * @param {CitationCorpus|null|undefined} corpus
 * @param {string} letterKey  as letterKeyOf builds it
 * @param {number} paragraph  the block (Format A) or paragraph (Format B) index
 * @param {{fn?:string, r?:number, o?:number, n?:number, sub?:[string, number]}} [cite]
 * which citation in that block: a footnote number, the r-th inline
 * reference, or a quoted span [o, o+n); none means the block's opening
 * @returns {string}
 */
export function excerptFor(corpus, letterKey, paragraph, cite) {
  const entry = entryFor(corpus, letterKey);
  const c = cite || {};
  const bt = entry ? blockTextAt(entry, paragraph, c.sub) : null;
  if (!bt) return '';
  if (!WORDY.test(bt.text)) {
    // a block of no words (a letter's closing footnote line) marks the words
    // of the block before it: quote that block's end
    for (let back = 1; back <= 2; back++) {
      const prev = c.sub
        ? (c.sub[1] - back >= 0 ? blockTextAt(entry, paragraph, [c.sub[0], c.sub[1] - back]) : null)
        : (paragraph - back >= 0 ? blockTextAt(entry, paragraph - back) : null);
      if (prev && WORDY.test(prev.text)) return excerptAround(prev.text, prev.text.length);
    }
    return '';
  }
  if (c.n > 0 && c.o >= 0) return excerptSpan(bt.text, c.o, c.n);
  if (c.fn != null) {
    const hit = bt.fn.find(([num]) => num === String(c.fn));
    return hit ? excerptAround(bt.text, hit[1]) : '';
  }
  if (c.r >= 0) {
    const hit = bt.refs[c.r];
    return hit ? excerptAround(bt.text, hit[1]) : '';
  }
  return excerptSpan(bt.text, 0, EXCERPT_MAX + 1);
}

/* ── the shipped citations ─────────────────────────────────────────────── */

/** Collections whose entries are addressed by `entryId` (Format B and the Holy Days album). */
export const ENTRY_COLLECTIONS = new Set(['wtlb1', 'wtlb2', 'blessed', 'holydays']);

/**
 * One site of the asset, `[v, k, p, extra?, sub?, ve?]` (tools/scripture-web-cites.mjs encodeCites), as excerptFor
 * takes it: extra is a footnote's number (string), an inline reference's place (number) or a quoted span [o, n].
 * @param {Array<any>} site
 * @returns {{fn?:string, r?:number, o?:number, n?:number, sub?:[string, number]}}
 */
export function siteCite(site) {
  /** @type {{fn?:string, r?:number, o?:number, n?:number, sub?:[string, number]}} */
  const cite = {};
  const extra = site ? site[3] : null;
  if (typeof extra === 'string') cite.fn = extra;
  else if (typeof extra === 'number') cite.r = extra;
  else if (Array.isArray(extra) && extra.length === 2) { cite.o = extra[0]; cite.n = extra[1]; }
  if (site && Array.isArray(site[4]) && site[4].length === 2) cite.sub = [String(site[4][0]), Number(site[4][1])];
  return cite;
}

/**
 * @typedef {{ kind:string, p:number, ve:number, fn?:string, r?:number,
 * o?:number, n?:number, sub?:[string, number] }} CiteSite
 * one place a verse is cited: kind, block / paragraph, the last verse the
 * cite covers, and which citation in the block
 * @typedef {{ v:number, ve:number, kind:string, key:string, title:string,
 * ord:number, volKey?:string, letterId?:string, entryId?:string,
 * studyId?:string, chapterId?:string, studyTitle?:string,
 * at:CiteSite[] }} CuratedEdge
 * one edge per (verse, letter), the shape graph.votEdges has carried since
 * 2026-08 (v, kind, volKey + letterId / entryId, or studyId + chapterId)
 * plus its anchors; `kind` is the first of its sites' kinds in CITE_KINDS
 * order, `ord` the letter's place in reading order
 */

/**
 * The asset's votCites as one edge for each verse and letter, in reading order. What it cannot read it skips.
 * @param {Array<any>|null|undefined} rows
 * @returns {CuratedEdge[]}
 */
export function expandCites(rows) {
  /** @type {CuratedEdge[]} */
  const out = [];
  (Array.isArray(rows) ? rows : []).forEach((row, ord) => {
    if (!row || !Array.isArray(row.s) || !row.c || !row.id) return;
    /** @type {any} */
    const base = row.c === 'studies' ? { studyId: String(row.sid || ''), chapterId: String(row.id) }
      : ENTRY_COLLECTIONS.has(row.c) ? { volKey: row.c, entryId: String(row.id) }
        : { volKey: row.c, letterId: String(row.id) };
    if (row.c === 'studies' && !base.studyId) return;
    const say = row.c === 'studies' ? setQuotes : String;   // a study's names as its own pages set them
    const key = letterKeyOf(base);
    /** @type {Map<number, any>} */
    const byV = new Map();
    for (const site of row.s) {
      if (!Array.isArray(site) || !(site[0] >= 0)) continue;
      const v = site[0];
      const kind = CITE_KINDS[site[1]] || CITE_KINDS[0];
      const ve = site[5] > v ? site[5] : v;
      /** @type {CiteSite} */
      const at = { kind, p: site[2] >= 0 ? site[2] : 0, ve, ...siteCite(site) };
      let e = byV.get(v);
      if (!e) {
        e = { v, ve, kind, ...base, key, title: say(row.t || ''), ord, at: [] };
        if (row.st) e.studyTitle = say(row.st);
        byV.set(v, e);
        out.push(e);
      } else {
        if (CITE_KINDS.indexOf(kind) < CITE_KINDS.indexOf(e.kind)) e.kind = kind;
        if (ve > e.ve) e.ve = ve;
      }
      e.at.push(at);
    }
  });
  return out;
}

/** The edges of a graph, or [] (a graph decoded from a pre-2026-10 asset or a test fixture still works). */
function edgesOf(graph) {
  return graph && Array.isArray(graph.votEdges) ? graph.votEdges : [];
}

/** An edge's sites; an edge with none (a pre-anchor fixture) opens its letter at the top. */
function sitesOf(e) {
  return Array.isArray(e.at) && e.at.length ? e.at : [{ kind: e.kind, p: 0, ve: e.v }];
}

/** @type {WeakMap<object, Map<number, Array<[any, any]>>>} */
const VERSE_INDEX = new WeakMap();
/** verse id -> [edge, site] for every verse each site covers, built once per edge list. */
function verseIndex(edges) {
  let idx = VERSE_INDEX.get(edges);
  if (idx) return idx;
  idx = new Map();
  for (const e of edges) {
    if (!e || !(e.v >= 0)) continue;
    for (const at of sitesOf(e)) {
      const end = Math.max(e.v, at.ve >= 0 ? at.ve : e.v);
      for (let v = e.v; v <= end; v++) {
        let list = idx.get(v);
        if (!list) idx.set(v, (list = []));
        list.push([e, at]);
      }
    }
  }
  VERSE_INDEX.set(edges, idx);
  return idx;
}

/** @type {Record<string, number>} */
const SUB_RANK = { intro: 0, ot: 1, nt: 2, vot: 3 };
/** @param {[string, number]|null|undefined} sub */
const subRank = (sub) => (sub ? ((SUB_RANK[sub[0]] || 0) + 1) * 10000 + sub[1] : 0);
/** @param {string} c */
const collectionRank = (c) => {
  const i = COLLECTION_ORDER.indexOf(c);
  return i < 0 ? COLLECTION_ORDER.length : i;
};

/**
 * @typedef {{
 * letterKey:string, title:string, collection:string, collectionName:string,
 * paragraph:number, sub:[string, number]|null, kind:string, kinds:string[],
 * verse:number, verseEnd:number, excerpt:string, keyTail?:string,
 * volKey?:string, letterId?:string, entryId?:string, studyId?:string, chapterId?:string,
 * cite:{fn?:string, r?:number, o?:number, n?:number, sub?:[string, number]},
 * }} VotCitation
 * collection: a volKey, or 'studies' (collectionName is then the study's
 * title); kinds: every kind of citation at that paragraph (a footnote and a
 * Study Bible note on the same words are one citation); verse..verseEnd:
 * the passage the citation names, which contains the asked verse
 */

/**
 * The words that cite one verse, one for each letter and paragraph, in reading order (READING_CHAIN, then the Bible
 * Studies). A cited range or chapter counts for each of its verses. A Holy Days entry whose letter is listed already is
 * left out: the same words.
 * @param {any} graph  decodeGraph output
 * @param {number} verseId
 * @param {CitationCorpus|null} [corpus]
 * @returns {VotCitation[]}
 */
export function citationsForVerse(graph, verseId, corpus) {
  const edges = edgesOf(graph);
  if (!edges.length || !(verseId >= 0)) return [];
  const hits = verseIndex(edges).get(verseId) || [];
  /** @type {Map<string, any>} */
  const byPlace = new Map();
  /** @type {any[]} */
  const out = [];
  for (const [e, at] of hits) {
    const key = e.key || letterKeyOf(e);
    if (!key) continue;
    const place = key + '#' + at.p + (at.sub ? ':' + at.sub.join(':') : '');
    const seen = byPlace.get(place);
    if (seen) {
      if (!seen.kinds.includes(at.kind)) seen.kinds.push(at.kind);
      continue;
    }
    const collection = e.studyId ? 'studies' : String(e.volKey || '');
    /** @type {any} */
    const cite = {};
    for (const f of ['fn', 'r', 'o', 'n']) if (at[f] != null) cite[f] = at[f];
    if (at.sub) cite.sub = at.sub;
    /** @type {any} */
    const c = {
      letterKey: key,
      title: String(e.title || ''),
      collection,
      collectionName: e.studyId ? String(e.studyTitle || COLLECTION_NAMES.studies) : collectionName(collection),
      paragraph: at.p,
      sub: at.sub || null,
      kind: at.kind,
      kinds: [at.kind],
      verse: e.v,
      verseEnd: Math.max(e.v, at.ve >= 0 ? at.ve : e.v),
      excerpt: excerptFor(corpus, key, at.p, cite),
      keyTail: blockKeyTail(entryFor(corpus, key), at.p, at.sub),
      cite,
      _ord: e.ord >= 0 ? e.ord : Infinity,
    };
    for (const f of ['volKey', 'letterId', 'entryId', 'studyId', 'chapterId']) if (e[f]) c[f] = e[f];
    byPlace.set(place, c);
    out.push(c);
  }
  const mirrors = (graph && graph.mirrors) || {};
  const listed = new Set(out.map((c) => c.letterKey));
  const kept = out.filter((c) => !(Object.prototype.hasOwnProperty.call(mirrors, c.letterKey) && listed.has(mirrors[c.letterKey])));
  kept.sort((a, b) => collectionRank(a.collection) - collectionRank(b.collection)
    || a._ord - b._ord || (a.letterKey < b.letterKey ? -1 : a.letterKey > b.letterKey ? 1 : 0)
    || a.paragraph - b.paragraph || subRank(a.sub) - subRank(b.sub));
  return kept.map(({ _ord, ...c }) => /** @type {VotCitation} */ (c));
}

/** @type {WeakMap<object, Map<string, any[]>>} */
const LETTER_INDEX = new WeakMap();
/** letter key -> its edges, built once per edge list. */
function letterIndex(edges) {
  let idx = LETTER_INDEX.get(edges);
  if (idx) return idx;
  idx = new Map();
  for (const e of edges) {
    const key = e && (e.key || letterKeyOf(e));
    if (!key) continue;
    let list = idx.get(key);
    if (!list) idx.set(key, (list = []));
    list.push(e);
  }
  LETTER_INDEX.set(edges, idx);
  return idx;
}

/**
 * Every place one letter cites a verse, in reading order; each can open the letter there.
 * @param {any} graph @param {string} letterKey
 * @returns {Array<{verse:number, verseEnd:number, paragraph:number, sub:[string, number]|null, kind:string}>}
 */
export function letterCiteSites(graph, letterKey) {
  const edges = edgesOf(graph);
  if (!edges.length) return [];
  const rows = [];
  for (const e of letterIndex(edges).get(String(letterKey || '')) || []) {
    for (const at of sitesOf(e)) {
      rows.push({ verse: e.v, verseEnd: Math.max(e.v, at.ve >= 0 ? at.ve : e.v), paragraph: at.p, sub: at.sub || null, kind: at.kind });
    }
  }
  return rows.sort((a, b) => a.paragraph - b.paragraph || subRank(a.sub) - subRank(b.sub) || a.verse - b.verse);
}

/* ── opening a citation ────────────────────────────────────────────────── */

/**
 * The navigateToLink endpoint that opens the letter at that paragraph, by the reader's key for the block
 * (letter:<id>:<block>, wtlb:<id>:<paragraph>, in a prophecy group letter:<chapterId>:<group>:<part>:<index>).
 * `collection` is the name a reader knows, never the raw volKey.
 * @param {any} c  a VotCitation (or any object with its address fields)
 * @returns {any}
 */
export function endpointFor(c) {
  if (!c) return null;
  const p = c.paragraph >= 0 ? c.paragraph : 0;
  const label = c.title || '';
  // The key names the block's id (citationsForVerse's keyTail, read with the corpus); the landing, its place.
  const tail = typeof c.keyTail === 'string' && c.keyTail ? c.keyTail : c.sub ? p + ':' + c.sub[0] + ':' + c.sub[1] : String(p);
  if (c.studyId && c.chapterId) {
    return {
      type: 'study-letter', key: 'letter:' + c.chapterId + ':' + tail,
      studyId: c.studyId, studyChapterId: c.chapterId, screen: 'bible-study-chapter',
      label, collection: c.collectionName || COLLECTION_NAMES.studies,
    };
  }
  const volKey = c.volKey || c.collection;
  const collection = c.collectionName || collectionName(volKey);
  // As a search hit lands: the block pulses, and the citing sentence places the words in it. By the key alone a
  // sentence at a long paragraph's end stood below the edge.
  const landing = (unit) => ({
    type: 'excerpt', text: String(c.excerpt || '').replace(/^…|…$/g, ''), letterId: unit, para: p,
  });
  if (c.entryId) {
    const type = volKey === 'blessed' ? 'blessed' : volKey === 'holydays' ? 'holy-days' : 'wtlb';
    return {
      type, key: entryHlBase(type, c.entryId, volKey) + ':' + tail, entryId: c.entryId,
      screen: LETTER_SCREENS[volKey] || 'wtlb-one-entry', volKey, collection, label,
      surpriseAnchor: landing(c.entryId),
    };
  }
  if (c.letterId) {
    return {
      type: 'letter', key: 'letter:' + c.letterId + ':' + tail, letterId: c.letterId,
      screen: LETTER_SCREENS[volKey] || 'vot-letter', volKey, collection, label,
      surpriseAnchor: landing(c.letterId),
    };
  }
  return null;
}

/* ── the reader's corpus ───────────────────────────────────────────────── */

/**
 * Each public collection's globals: [letters, preface].
 * @type {Record<string, [string, string|null]>}
 */
export const CORPUS_GLOBALS = Object.fromEntries(CITED.map((c) => [c.volKey, [c.globalName, c.prefaceGlobal]]));

/** @type {WeakMap<object, Map<string, any>>} */
const BY_ID = new WeakMap();
/** @param {any} list @param {string} id */
function findById(list, id) {
  if (!Array.isArray(list)) return null;
  let m = BY_ID.get(list);
  if (!m) {
    m = new Map();
    for (const x of list) if (x && x.id != null && !m.has(String(x.id))) m.set(String(x.id), x);
    BY_ID.set(list, m);
  }
  return m.get(String(id)) || null;
}

/**
 * The corpus read from the page's globals at the moment of asking, so one object keeps working as bundles land.
 * @param {any} [win] the global object (window); defaults to globalThis
 * @returns {CitationCorpus}
 */
export function windowCorpus(win) {
  const w = win || globalThis;
  return {
    letter(volKey, id) {
      const g = Object.prototype.hasOwnProperty.call(CORPUS_GLOBALS, volKey) ? CORPUS_GLOBALS[volKey] : null;
      if (!g) return null;
      const hit = findById(w[g[0]], id);
      if (hit) return hit;
      const pre = g[1] ? w[g[1]] : null;
      return pre && String(pre.id) === String(id) ? pre : null;
    },
    studyChapter(studyId, chapterId) {
      const study = findById(w.BIBLE_STUDIES, studyId);
      return study ? findById(study.chapters, chapterId) : null;
    },
  };
}

/**
 * The asset's studyLinks (encodeStudyLinks) as the graph's prophecy pairs and study links.
 * @param {Array<any>|null|undefined} rows
 * @returns {{ prophecy: Array<{a:number, b:number, studyId:string, chapterId:string, p:number}>,
 * votLinks: Array<{kind:'studyLetter', studyId:string, chapterId:string, volKey:string,
 * letterId:string, p:number, sub?:[string, number]}> }}
 */
export function expandStudyLinks(rows) {
  /** @type {any[]} */
  const prophecy = [];
  /** @type {any[]} */
  const votLinks = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !row.sid || !row.id) continue;
    const studyId = String(row.sid), chapterId = String(row.id);
    for (const t of Array.isArray(row.pr) ? row.pr : []) {
      if (Array.isArray(t) && t[1] >= 0 && t[2] >= 0) prophecy.push({ a: t[1], b: t[2], studyId, chapterId, p: t[0] });
    }
    for (const t of Array.isArray(row.l) ? row.l : []) {
      if (!Array.isArray(t) || !t[1] || !t[2]) continue;
      /** @type {any} */
      const link = { kind: 'studyLetter', studyId, chapterId, volKey: String(t[1]), letterId: String(t[2]), p: t[0] };
      if (Array.isArray(t[3]) && t[3].length === 2) link.sub = [String(t[3][0]), Number(t[3][1])];
      votLinks.push(link);
    }
  }
  return { prophecy, votLinks };
}
