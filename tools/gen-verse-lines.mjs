// @ts-nocheck
/* ═══════════════════════════════════════════════════════════════════════
   tools/gen-verse-lines.mjs — where the lines of a poetic verse begin, and where paragraphs do, as the publisher prints them
   ═══════════════════════════════════════════════════════════════════════
   The Bible's files hold every verse as one run of words, so the Psalms, the prophets and every song in the history
   books stood as paragraphs. The words stay as they are, byte for byte: this writes app/src/main/assets/lines-<edition>.json,
   the places in each verse's own string where a printed line begins (read by src/ui/components/VerseLines.jsx), and the verses
   that begin a paragraph (read there too, for Settings > Reading > Verses in paragraphs).

   NOTHING IS GUESSED. A line is taken only from a page or file of the edition's own publisher:
     NKJV            the pages of BibleGateway, which print Thomas Nelson's lines and stanzas (that edition has no
                     deeper level: every line starts at the same edge)
     WEB HNV ASV BSB the publishers' own USFM files (\q1 \q2 \q3 \b \d \li)
     LSV             its publisher's file too, where "||" in the verse parts two lines
     NET             the chapters of its publisher's own service, labs.bible.org
   All of these but the NKJV and the ASV have their words from the same files (tools/regen-publishers-text.mjs).
   The restored-name NKJV follows the NKJV, place by place in its own strings. KJV, Geneva, Young and Rotherham
   mark no lines in theirs. The KJV's file holds the 116 titles of its Psalms, which its text here lacks: words beside
   the verses, not in them, so no verse and no mark moves; the Reina-Valera's likewise. A verse whose words are not the source's is listed, not repaired.
   What stands on a row of its own in those four and the Reina-Valera (a Psalm's title in the verse, a letter of Psalm 119, the note at
   the end of a letter) is in tools/bible-rows.tsv, word for word, with where it was read.
   The paragraphs of the NKJV, WEB, HNV, ASV, BSB and NET come out of the same pages and files as their lines; those of the others
   stand in tools/bible-paragraphs.tsv, whose head says where each was read and which are borrowed.

   Usage:  node tools/gen-verse-lines.mjs --fetch DIR [web ...]   (the sources, at the sites' own pace: about an hour for all)
           node tools/gen-verse-lines.mjs --from DIR [web ...]    (write lines-*.json, and DIR/report.json)
           node tools/gen-verse-lines.mjs --rows        (no sources needed: the rows of tools/bible-rows.tsv alone)
           node tools/gen-verse-lines.mjs --check       (no sources needed: exit 1 when a file no longer fits its text)

   A chapter is one string, its verses parted by ';': the verse's number, then a letter for each line and where it
   begins, counted from the line before it. 'T' a Psalm's title, 'P' words that run on as prose, 'A' 'B' 'C' the levels of
   a poem, '+' a stanza's space before it, '<Friends>' who speaks from it on (the HNV's Song of Solomon). Psalm 23:1, "1TA18A29": a title, then lines at 18 and at 47.
   `paras` has a chapter as the verses that do not run on from the one before, parted by spaces: "4 7-9v 10:45" says that 4 begins a
   paragraph, 7, 8 and 9 stand on a line of their own (a poem's verses, a list's rows), and a paragraph begins inside 10, at 45.
   That verse 1 begins one is understood.
   ═══════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadBundles } from './gen-bible-words.mjs';
import { translationLines } from './translation-lines.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'app/src/main/assets');
const { BIBLE_BOOKS } = await import(pathToFileURL(path.join(ASSETS, 'src/data/canon-books.js')).href);

/** The app's books in the canon's order, as ebible.org's files and BibleGateway's verse classes name them. */
export const USFM = 'GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(' ');

/** The editions whose publishers mark lines, and their files: a folder of USFM, or a module. */
const EBIBLE = 'https://ebible.org/Scriptures/';
export const SOURCES = {
  web: { 'eng-web': EBIBLE + 'eng-web_usfm.zip' },
  hnv: { engwmb: EBIBLE + 'engwmb_usfm.zip' },
  asv: { 'eng-asv': EBIBLE + 'eng-asv_usfm.zip' },
  bsb: { 'bsb-usfm': 'https://bereanbible.com/bsb_usfm.zip' },
  lsv: { englsv: EBIBLE + 'englsv_usfm.zip' },
  net: { 'net-labs': 'https://labs.bible.org/api/?type=text&formatting=full&passage=' },   // a chapter at a time
};
/** The KJV marks no lines; its Psalms' titles, which the app's text lacks, are taken from the file its text agrees with. */
const KJV = { 'eng-kjv2006': EBIBLE + 'eng-kjv2006_usfm.zip' };
/** The RVR's verses stand as paragraphs; its text here lacks its Psalms' titles as the KJV's does. */
const RVR = 'rvr1960';
/** Where the page names who speaks in the Song of Solomon: five of the HNV's names stood inside its verses until c86. */
const SAID = ['hnv'];
export const EDITIONS = translationLines().map((o) => o.id);
/** The NKJV's file holds the restored-name NKJV's lines too: `restored`, the verses where they begin elsewhere. The KJV's likewise. */
const RESTORED = Object.fromEntries(translationLines().filter((o) => o.base).map((o) => [o.id, o.base]));
/** Those whose publisher marks no lines: their rows, if they have any, are told by tools/bible-rows.tsv, their paragraphs by tools/bible-paragraphs.tsv. */
const ROWS = EDITIONS.filter((c) => c !== 'nkjv' && !SOURCES[c] && !RESTORED[c]);
export const fileOf = (code) => path.join(ASSETS, `lines-${RESTORED[code] || code}.json`);

/* ── The app's own text ─────────────────────────────────────────────── */

/** An edition's verses as the app holds them: book -> chapter -> verse -> string. */
export function appText(code) {
  const out = {};
  const put = (b, c, n, t) => { if (typeof t === 'string' && t.trim()) ((out[b] ||= {})[c] ||= {})[n] = t; };
  if (code === 'nkjv') {
    const { BOOKS, MATTHEW } = appText.bundles ||= loadBundles();
    for (const [b] of BIBLE_BOOKS) {
      const book = b === 'matthew-plain' ? MATTHEW : BOOKS[b];
      for (const ch of book.chapters) for (const s of ch.sections) for (const v of s.verses) put(b, ch.num, v.n, v.text);
    }
    return out;
  }
  const src = fs.readFileSync(path.join(ASSETS, `src/data/bible-${code}.js`), 'utf8');
  const data = new Function(src + ';return BIBLE_' + code.toUpperCase())();
  for (const [b, chs] of Object.entries(data)) for (const [c, vs] of Object.entries(chs)) for (const v of vs) put(b, c, v.n, v.text);
  return out;
}

/* ── The sources: each gives, for a verse, its pieces in order ({ kind, gap, text }) ── */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'", '#8217': '’' };
const plain = (s) => s.replace(/&(#?\w+);/g, (m, e) => ENTITIES[e] ?? (e[0] === '#' ? String.fromCodePoint(Number(e[1] === 'x' ? '0' + e.slice(1) : e.slice(1))) : m));

/** Collects a verse's words line by line. A new line of the page is a new piece of the verse on it. */
function collector() {
  const verses = {};
  let kind = 'P', gap = false, fresh = true, list = false, who = '';
  return {
    verses,
    kind: () => kind,
    line(k, g = false, l = false) { gap = g || (fresh && gap); kind = k; list = l; fresh = true; },
    space() { if (fresh) gap = true; else { gap = true; fresh = true; } },
    says(name) { who = name; },
    words(c, n, text) {
      const v = ((verses[c] ||= {})[n] ||= []);
      const last = v[v.length - 1];
      if (!text.trim()) { if (last && !fresh) last.text += text; return; }
      if (fresh || !last) { v.push({ kind, gap: gap && fresh, start: fresh, text, list, ...(who ? { who } : null) }); gap = false; fresh = false; who = ''; }
      else last.text += text;
    },
  };
}

/** A page of BibleGateway (its print view, `passage-text`): chapters of the NKJV. @param {string} html */
export function readGateway(html) {
  const out = collector();
  const end = html.search(/<div class="footnotes/);
  const body = (end > 0 ? html.slice(0, end) : html).replace(/<sup[^>]*class=['"](?:crossreference|footnote)['"][\s\S]*?<\/sup>/g, '');
  let at = null;       // the verse the words belong to
  let skip = 0;        // inside a heading of the page's, or a number
  let poem = false;
  const open = [];
  for (const m of body.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
    if (m[4] !== undefined) { if (!skip && at) out.words(at[0], at[1], plain(m[4])); continue; }
    const [, close, tag, attrs] = m;
    const cls = (/class=["']([^"']*)/.exec(attrs) || ['', ''])[1];
    if (tag === 'br') { if (poem) out.line('A'); continue; }
    if (!/^(?:div|p|h\d|span|sup)$/.test(tag)) continue;
    if (close) { const was = open.pop(); if (was) was(); continue; }
    if (/^h\d$/.test(tag) && !/psalm-title/.test(cls)) { skip++; open.push(() => { skip--; }); out.line(poem ? 'A' : 'P', true); continue; }
    if (/versenum|chapternum/.test(cls)) { skip++; open.push(() => { skip--; }); continue; }
    if (/psalm-title/.test(cls)) { out.line('T'); open.push(() => out.line('P')); continue; }
    if (tag === 'div' && /\bpoetry\b/.test(cls)) { poem = true; out.line('A', /\btop-1\b/.test(cls)); open.push(() => { poem = false; out.line('P'); }); continue; }
    if (tag === 'p' && !poem) { out.line(/\bcenter\b/.test(cls) ? 'A' : 'P', /\btop-1\b/.test(cls)); open.push(() => out.line('P')); continue; }
    if (cls === 'indent-1') { out.line('B'); open.push(null); continue; }   // a line parted by a verse's number goes on, set in
    const v = /\btext [0-9A-Za-z]+-(\d+)-(\d+)\b/.exec(cls);
    if (v) { const was = at; at = [v[1], v[2]]; open.push(() => { at = was; }); continue; }
    open.push(null);
  }
  return out.verses;
}

const LEVEL = { q: 'A', q1: 'A', q2: 'B', q3: 'C', q4: 'C', qr: 'B', qm: 'A', qm1: 'A', qm2: 'B', li: 'A', li1: 'A', li2: 'B', li3: 'C' };
const LIST = /^li/;   // a list's lines (the families of Ezra 2): lines where a verse holds two or more

/**
 * A book in USFM. @param {string} usfm
 * @param {boolean} [named] keep the letters of Psalm 119 (\qc), which the app's text holds. Who speaks (\sp) is `who` on his first line
 */
export function readUsfm(usfm, named = false) {
  const out = collector();
  let c = null, n = null, skip = false, name = null;
  const body = usfm.replace(/\r/g, '').replace(/\\(f|x|fe)\s[\s\S]*?\\\1\*/g, '')
    .replace(/\\\+?w\s+([^|\\]*)(?:\|[^\\]*)?\\\+?w\*/g, '$1').replace(/\\\+?(?:wj|nd|add|qs|qt|it|bd|sc|bk|k|tl|em)(?:\*|(?=\W)) ?/g, (m) => (m.endsWith('* ') ? ' ' : ''));
  for (const raw of body.split('\n')) {
    let rest = raw;
    const m = /^\\([a-z]+\d*)\s*/.exec(rest);
    if (m && m[1] !== 'v') {
      const mark = m[1];
      rest = rest.slice(m[0].length);
      if (mark === 'c') { c = String(parseInt(rest, 10)); n = null; out.line('P'); skip = true; continue; }
      if (mark === 'b') { out.space(); continue; }
      if (LEVEL[mark]) { out.line(LEVEL[mark], false, LIST.test(mark)); skip = false; }
      else if (mark === 'd' && n !== null && /^[A-Z ]+$/.test(rest.trim())) { name = ['qc', rest]; out.space(); skip = true; continue; }   // a letter of Psalm 119, above the verse after it
      else if (mark === 'd' && /^Psalms \d/.test(rest)) { out.space(); skip = true; continue; }   // the name of a book of Psalms: "\\d Psalms 1–41"
      else if (mark === 'd') { out.line('T'); skip = false; if (n === null) n = '1'; }   // the BSB's row has its number in it: "\\d \\v 1 A Psalm of David."
      else if (/^(?:p|m|mi|nb|pi\d*|pmo|pm|pmc|pc|po|cls|lf)$/.test(mark)) { out.line('P'); skip = false; }
      else { skip = true; if (/^(?:s\d?|ms\d?|qa|qc|sp)$/.test(mark)) out.space(); if (mark === 'sp') out.says(rest.trim()); if (named && mark === 'qc') name = [mark, rest.replace(/\p{Script=Hebrew}/gu, '')]; continue; }   // a heading or a letter of Psalm 119: a space, no words
    }
    if (skip && !/^\\v /.test(rest)) continue;
    skip = false;
    for (const part of rest.split(/(?=\\v )/)) {
      const v = /^\\v (\d+)\S*\s*/.exec(part);
      if (v) n = v[1];
      const words = v ? part.slice(v[0].length) : part;
      if (name && c && n && words.trim()) { const go = out.kind(); out.line('T'); out.words(c, n, name[1]); out.line(go); name = null; }
      if (c && n) out.words(c, n, plain(words) + ' ');
    }
  }
  return out.verses;
}

/** The rows of labs.bible.org's chapters by their class; the others are prose. */
const NET_ROW = { poetry: 'A', otpoetry: 'A', poetrybreak: 'A', psasuper: 'T', lamhebrew: 'T' };
/**
 * A chapter of the NET as its publisher's service sends it (`formatting=full`). Its small capitals are capitals here ("the LORD");
 * its headings, the names over the Song of Solomon's speeches and the Hebrew Bible's own numbers "(63:19b)" are no words of a verse.
 * Where a note stood the service runs two words together, five times, or leaves a space before the comma, eight times: not so here, as in
 * biblegateway.com's copy. The bracket that opens a verse stands before its number there (Luke 22:43, John 9:38).
 * @param {string} html @returns chapter -> verse -> pieces
 */
export function readLabs(html) {
  const out = collector();
  let c = null, n = null, skip = false, name = false, caps = false, number = '';
  html = html.replace(/(\p{L}(?:<\/\w+>)*<n id="\d+" ?\/>)(?=(?:<\w+[^>]*>)*\p{L})/gu, '$1 ').replace(/\[ (<span class="vref">(?:<\w[^>]*>)*\d+(?:<\/\w+>)*) /g, '$1 [');
  for (const m of html.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)) {
    const [, close, tag, attrs = '', words] = m, cls = (/class="+([\w-]+)/.exec(attrs) || [])[1];
    if (words !== undefined) {
      if (number) { if (number === 'verse') n = words.trim(); else if (/^\d+:$/.test(words)) c = words.slice(0, -1); } else if (!skip && !name) out.words(c, n, plain(caps ? words.toUpperCase() : words).replace(/\(\d+:\d+[a-z]?\)/g, ' ').replace(/ +(?=[,.!]( |$))/g, ''));
    } else if (tag === 'p' && !close) {
      const title = cls === 'paragraphtitle';
      if (title) out.space(); else out.line(NET_ROW[cls] || 'P', cls === 'poetrybreak');
      skip = title;
      name = cls === 'sosspeaker';
    } else if (tag === 'br') out.words(c, n, ' ');
    else if (cls === 'vref') number = 'chapter';
    else if (cls === 'verseNumber') number = 'verse';
    else if (tag === 'b' && close && number) number = '';
    else if (cls === 'smcaps') caps = true;
    else if (tag === 'span' && close) caps = false;
  }
  return out.verses;
}

/* ── From a source's pieces to places in the app's string ───────────── */

const LETTER = /[\p{L}\p{N}]/u;
/** The words of a string: their letters only, and where each begins with the marks that open it (“ ‘ ( [), one that stands apart too ("“ ‘Blessed"). */
function wordsOf(s) {
  const out = [];
  let open = -1;
  for (const m of s.matchAll(/[^\s—–]+/g)) {
    const key = [...m[0].normalize('NFC').toLowerCase()].filter((x) => LETTER.test(x)).join('');
    const at = open < 0 ? m.index : open;
    if (key) out.push({ key, at });
    open = !key && /^[“‘([]+$/.test(m[0]) ? at : -1;
  }
  return out;
}

/** For each word of `a`, its place in `b` (-1 when b does not have it): the longest run they share. */
function match(a, b) {
  if (a.length === b.length && a.every((x, i) => x.key === b[i].key)) return a.map((_, i) => i);
  const w = b.length + 1;
  const len = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) len[i * w + j] = a[i].key === b[j].key ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  const to = new Array(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i].key === b[j].key) { to[i] = j; i++; j++; } else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) i++; else j++;
  }
  return to;
}

/** May a line begin here: at the verse's first word, after a space or after a dash. */
export const mayStart = (text, i) => i === 0 || (i > 0 && i < text.length && /[\s—–]/.test(text[i - 1]) && !/\s/.test(text[i]));

/**
 * A verse's lines as places in the app's text, or null when it has none (prose).
 * Where the app's words are not the source's, a line is placed only between the two words that stand on both sides of it
 * there; when the change touches one of them, only at the one stop or comma between the words around it. Else it is lost.
 * @returns {{ lines: { kind: string, gap: boolean, at: number }[], lost: string[] } | null}
 */
export function place(pieces, text) {
  if (!pieces.some((p) => p.kind !== 'P' && !(p.list && pieces.length === 1))) return null;
  const { at, lost } = lay(pieces, text);
  return { lines: pieces.flatMap(({ kind, gap, who }, i) => (at[i] < 0 ? [] : [{ kind, gap, at: at[i], ...(who ? { who } : null) }])), lost };
}

/** The place of each piece in the app's text, -1 for one that is lost. */
function lay(pieces, text) {
  const places = [0], lost = [];
  if (pieces.length === 1) return { at: places, lost };
  const app = wordsOf(text);
  const own = [], starts = [];
  for (const p of pieces) { starts.push(own.length); own.push(...wordsOf(p.text)); }
  const to = match(own, app);
  let last = 0;
  pieces.forEach((p, i) => {
    if (i === 0) return;
    places[i] = -1;
    let k = starts[i] - 1, j = starts[i];
    if (j >= own.length) { lost.push(p.text.trim()); return; }
    while (k >= 0 && to[k] < 0) k--;
    while (j < own.length && to[j] < 0) j++;
    const from = k >= 0 ? to[k] + 1 : 0, till = j < own.length ? to[j] : app.length - 1;
    let at = -1;
    if (from === till) at = app[from].at;
    else {
      const stops = [];
      for (let w = Math.max(from, 1); w <= till; w++) if (/[,;:.!?…)—–][”’"')\]]*\s*$/.test(text.slice(app[w - 1].at, app[w].at))) stops.push(app[w].at);
      if (stops.length === 1) at = stops[0];
    }
    if (at <= last || !mayStart(text, at)) { lost.push(p.text.trim()); return; }
    places[i] = last = at;
  });
  return { at: places, lost };
}

/**
 * How a verse begins, and where in it a paragraph does, prose after prose: '' a paragraph, 'v' a line of its own, a number the place. None: it runs on.
 * @returns {(string | number)[]}
 */
export function startsOf(pieces, text) {
  const [first] = pieces, { kind } = pieces.find((p) => p.kind !== 'T') || first, { at } = lay(pieces, text);
  const begins = first.kind === 'T' || (kind === 'P' ? first.start : first.gap) ? [''] : kind === 'P' ? [] : ['v'];
  return [...begins, ...pieces.flatMap((p, i) => (i && p.start && p.kind === 'P' && pieces[i - 1].kind === 'P' && at[i] > 0 ? [at[i]] : []))];
}

/** Are the source's words the app's, all of them, in order? */
export const sameWords = (pieces, text) => wordsOf(pieces.map((p) => p.text).join(' ')).map((w) => w.key).join('') === wordsOf(text).map((w) => w.key).join('');

/* ── The file ───────────────────────────────────────────────────────── */

/** @param {{ kind: string, gap: boolean, at: number }[]} lines */
export function encode(lines) {
  let was = 0;
  return lines.map((l, i) => { const d = l.at - was; was = l.at; return (l.gap ? '+' : '') + (l.who ? `<${l.who}>` : '') + l.kind + (i ? d : ''); }).join('');
}
/** @param {string} code a verse's lines without its number */
export function decode(code) {
  let at = 0;
  return [...code.matchAll(/(\+?)(?:<([^>]+)>)?([TPABC])(\d*)/g)].map((m) => ({ gap: !!m[1], kind: m[3], at: (at += Number(m[4] || 0)), ...(m[2] ? { who: m[2] } : null) }));
}
export function parseChapter(s) {
  const out = {};
  for (const v of s ? s.split(';') : []) { const n = parseInt(v, 10); out[n] = decode(v.slice(String(n).length)); }
  return out;
}

/** A chapter's starts, verse -> startsOf, as the file holds them: "4 7-9v 10:45". */
export function encodeStarts(verses) {
  const out = [];
  for (const [n, starts] of Object.entries(verses)) for (const s of starts) {
    const last = out[out.length - 1];
    if (typeof s === 'number') out.push({ said: `${n}:${s}` });
    else if (+n > 1 && last && last.kind === s && last.to === n - 1) last.to = +n;
    else if (+n > 1) out.push({ kind: s, from: +n, to: +n });
  }
  return out.map((o) => o.said || o.from + (o.to > o.from ? '-' + o.to : '') + o.kind).join(' ');
}
export function parseStarts(s) {
  const out = {};
  for (const [, from, to, line, at] of (s || '').matchAll(/(\d+)(?:-(\d+))?(v?)(?::(\d+))?(?= |$)/g)) for (let n = +from; n <= +(to || from); n++) (out[n] ||= []).push(at ? +at : line);
  return out;
}

/** What the places were counted in: a hash of the strings of every verse that has one. */
export function textHash(books, text, paras = {}) {
  const h = crypto.createHash('sha256');
  const all = (/** @type {any} */ of, /** @type {(s: string) => string[]} */ verses) => { for (const [b, chs] of Object.entries(of)) chs.forEach((s, i) => { for (const n of verses(s)) h.update(`${b}:${i + 1}:${n}:${text[b]?.[i + 1]?.[n]}\n`); }); };
  all(books, (s) => Object.keys(parseChapter(s)));
  all(paras, (s) => Object.entries(parseStarts(s)).filter(([, starts]) => starts.some(Number)).map(([n]) => n));
  return h.digest('hex').slice(0, 16);
}

/** The verses as a file holds them: book -> its chapters. */
function booksOf(verses, chapter = (/** @type {any} */ vs) => Object.entries(vs).map(([n, lines]) => n + encode(lines)).join(';')) {
  const books = {};
  for (const [b, , chapters] of BIBLE_BOOKS) {
    const chs = [];
    for (let c = 1; c <= chapters; c++) chs.push(chapter(verses[b]?.[c] || {}));
    while (chs.length && !chs[chs.length - 1]) chs.pop();
    if (chs.length) books[b] = chs;
  }
  return books;
}

function write(code, { verses, starts, text }, source, restored = null) {
  const books = booksOf(verses), paras = listed(code) || booksOf(starts, encodeStarts);
  const body = JSON.stringify({ about: 'GENERATED by tools/gen-verse-lines.mjs: do not edit. Where the lines of a poetic verse begin in its own string, and the paragraphs, as ' + source + '.', text: textHash(books, text, paras), books, paras, ...restored }, null, 0)
    .replace(/"(\w[\w-]*)":\[/g, '\n"$1":[') + '\n';
  fs.writeFileSync(fileOf(code), body);
  return body.length;
}

/** An edition's paragraphs from tools/bible-paragraphs.tsv (a borrowed one has a star there), or null when it has none in it. */
export function listed(code, list = fs.readFileSync(path.join(ROOT, 'tools/bible-paragraphs.tsv'), 'utf8')) {
  const rows = list.split(/\r?\n/).map((l) => l.split('\t')).filter(([of]) => of === code);
  return rows.length ? Object.fromEntries(rows.map(([, b, chapters]) => [b, chapters.replace(/\*/g, '').split(';')])) : null;
}

/** The paragraphs of a restored-name Bible's own verses, as the page finds them: a chapter of `restoredParas`, else the other's. */
function restoredStarts(file, text) {
  const out = {};
  for (const [b, chs] of Object.entries(text)) for (const [c, vs] of Object.entries(chs)) {
    const starts = parseStarts(file.restoredParas?.[b]?.[c - 1] || file.paras?.[b]?.[c - 1]);
    for (const n of Object.keys(vs)) if (starts[n]) ((out[b] ||= {})[c] ||= {})[n] = starts[n];
  }
  return booksOf(out, encodeStarts);
}

/** A restored-name Bible's own verses, as the page finds their lines: `restored`, else the other's. */
function restoredLines(file, text) {
  const out = {};
  for (const [b, chs] of Object.entries(text)) for (const [c, vs] of Object.entries(chs)) {
    const lines = { ...parseChapter(file.books[b]?.[c - 1]), ...parseChapter(file.restored[b]?.[c - 1]) };
    for (const n of Object.keys(vs)) if (lines[n]) ((out[b] ||= {})[c] ||= {})[n] = lines[n];
  }
  return out;
}

/** Every way a file can be wrong about the text it stands beside. @returns {string[]} */
export function problems(code, file = JSON.parse(fs.readFileSync(fileOf(code), 'utf8')), text = appText(code)) {
  const out = [], json = RESTORED[code] ? { books: booksOf(restoredLines(file, text)), paras: restoredStarts(file, text), text: file.restoredText } : file;
  for (const [b, chs] of Object.entries(json.books)) chs.forEach((s, i) => {
    for (const [n, lines] of Object.entries(parseChapter(s))) {
      const ref = `${code} ${b} ${i + 1}:${n}`, t = text[b]?.[i + 1]?.[n];
      if (!t) { out.push(ref + ' is not in the text'); continue; }
      if (!lines.length || lines[0].at !== 0) out.push(ref + ' does not begin at its first word');
      lines.forEach((l, k) => { if (!mayStart(t, l.at) || (k && l.at <= lines[k - 1].at)) out.push(`${ref} has a line inside a word at ${l.at}`); });
    }
  });
  for (const [b, chs] of Object.entries(json.paras || {})) chs.forEach((s, i) => {
    let was = 0;
    for (const [n, starts] of Object.entries(parseStarts(s))) {
      const t = text[b]?.[i + 1]?.[n];
      if (!t || starts.some((at, k) => Number(at) && (!mayStart(t, at) || at <= Number(starts[k - 1] || 0)))) out.push(`${code} ${b} ${i + 1}:${n} has a paragraph where none can begin`);
      was++;
    }
    if (s.split(' ').filter(Boolean).length && !was) out.push(`${code} ${b} ${i + 1}: "${s}" says nothing`);
  });
  if (json.text !== textHash(json.books, text, json.paras)) out.push(`${code}: a verse's words changed since its lines were taken; run node tools/gen-verse-lines.mjs --from DIR`);
  return out;
}

/* ── Fetching ───────────────────────────────────────────────────────── */

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** The files of the editions named, those not there yet. @param {string} dir @param {string[]} codes */
export async function fetchSources(dir, codes = ['nkjv', 'kjv', 'rvr', ...Object.keys(SOURCES)]) {
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, url] of codes.flatMap((c) => Object.entries(c === 'kjv' ? KJV : SOURCES[c] || {}))) {
    if (url.endsWith('passage=')) { await fetchChapters(path.join(dir, name), url); continue; }
    if (fs.existsSync(path.join(dir, name))) continue;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(name + ' ' + r.status);
    fs.writeFileSync(path.join(dir, name + '.zip'), Buffer.from(await r.arrayBuffer()));
    fs.mkdirSync(path.join(dir, name));
    // GNU tar reads no zip; the tar of Windows and of a Mac does
    if (process.platform === 'linux') execFileSync('unzip', ['-q', name + '.zip', '-d', name], { cwd: dir });
    else execFileSync('tar', ['-xf', name + '.zip', '-C', name], { cwd: dir });
  }
  for (const [folder, version] of [['nkjv', 'NKJV'], [RVR, 'RVR1960']].filter(([, v]) => codes.includes(v.slice(0, v === 'NKJV' ? 4 : 3).toLowerCase()))) for (let i = 0; i < BIBLE_BOOKS.length; i++) {
    const [, title, count] = BIBLE_BOOKS[i];
    if (folder === RVR && i !== 18) continue;   // its Psalms
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    for (let c = 1; c <= count; c += 10) {
      const file = path.join(dir, folder, `${String(i + 1).padStart(2, '0')}-${String(c).padStart(3, '0')}.html`);
      if (fs.existsSync(file)) continue;
      const q = encodeURIComponent(`${title} ${c}${count > 1 ? '-' + Math.min(count, c + 9) : ''}`);
      const r = await fetch(`https://www.biblegateway.com/passage/?search=${q}&version=${version}&interface=print`);
      const html = r.ok ? await r.text() : '';
      const from = html.indexOf('class="passage-text"');
      if (from < 0) throw new Error(`${title} ${c}: ${r.status}`);
      fs.writeFileSync(file, html.slice(from, html.indexOf('publisher-info-bottom')));
      console.log(title, c);
      await sleep(15000);   // the site's robots.txt: Crawl-delay 15
    }
  }
}

/** The NET as its publisher's service sends it, five chapters at a time, one request a second. */
async function fetchChapters(at, url) {
  fs.mkdirSync(at, { recursive: true });
  for (let i = 0; i < BIBLE_BOOKS.length; i++) {
    const [, title, count] = BIBLE_BOOKS[i];
    for (let c = 1; c <= count; c += 5) {
      const file = path.join(at, `${String(i + 1).padStart(2, '0')}-${String(c).padStart(3, '0')}.html`);
      if (fs.existsSync(file)) continue;
      const r = await fetch(url + encodeURIComponent(`${title} ${c}${count > c ? '-' + Math.min(count, c + 4) : ''}`)), html = await r.text();
      if (!r.ok || !html.includes(`<b>${c}:<span class="verseNumber">1<`)) throw new Error(`${title} ${c}: ${r.status}`);
      fs.writeFileSync(file, html);
      await sleep(1000);
    }
  }
}

/* ── Building ───────────────────────────────────────────────────────── */

/** The sources of an edition, best first: each book -> chapter -> verse -> pieces. */
export function sourcesOf(code, dir) {
  if (code === 'nkjv') {
    const out = {};
    for (const f of fs.readdirSync(path.join(dir, 'nkjv')).filter((x) => /^\d\d-\d{3}\.html$/.test(x)).sort()) {
      Object.assign(out[BIBLE_BOOKS[Number(f.slice(0, 2)) - 1][0]] ||= {}, readGateway(fs.readFileSync(path.join(dir, 'nkjv', f), 'utf8')));
    }
    return [out];
  }
  return Object.keys(SOURCES[code]).flatMap((name) => {
    const at = path.join(dir, name), files = fs.readdirSync(at).sort();
    const out = {}, named = {};
    for (const f of files.filter((x) => /^\d\d-\d{3}\.html$/.test(x))) Object.assign(out[BIBLE_BOOKS[Number(f.slice(0, 2)) - 1][0]] ||= {}, readLabs(fs.readFileSync(path.join(at, f), 'utf8')));
    if (code === 'net') return [layNet(out)];
    for (const f of files.filter((x) => x.endsWith('.usfm'))) {
      const usfm = fs.readFileSync(path.join(at, f), 'utf8'), i = USFM.indexOf((/\\id ([0-9A-Z]{3})/.exec(usfm) || [])[1]);
      if (i < 0) continue;
      out[BIBLE_BOOKS[i][0]] = readUsfm(usfm);
      if (/\\qc\b/.test(usfm)) named[BIBLE_BOOKS[i][0]] = readUsfm(usfm, true);
    }
    return code === 'lsv' ? [layLsv(out)] : [out, named];
  });
}

/** The NET divides three chapters otherwise than the KJV, whose numbers the app's verses have. */
function layNet(books) {
  const c2 = books['2corinthians'][13], greet = c2[12][0].text.indexOf('All the saints greet you.');
  c2[14] = c2[13];
  c2[13] = [{ ...c2[12][0], start: false, text: c2[12][0].text.slice(greet) }];
  c2[12][0].text = c2[12][0].text.slice(0, greet);
  const { 12: r12, 13: r13 } = books.revelation, stood = r12[17][0].text.indexOf('And the dragon stood on the sand');
  r13[1][0].text = r12[17][0].text.slice(stood).trim() + ' ' + r13[1][0].text;
  r12[17][0].text = r12[17][0].text.slice(0, stood);
  if (greet < 0 || stood < 0 || [c2[12], c2[13], r12[17], r13[1]].some((v) => v.length !== 1)) throw new Error('NET: a chapter is divided otherwise than it was');
  return books;
}

/**
 * The LSV has one mark for a poem, "||" where a line ends without a stop, and no row for a title: those are its first words, in capitals,
 * and so are "[BETH]" and "[ALEPH-BET]". The mark is its own and stays in the verse. A verse numbered in it without words has none here.
 */
function layLsv(books) {
  for (const [b, chapters] of Object.entries(books)) for (const verses of Object.values(chapters)) for (const [n, pieces] of Object.entries(verses)) {
    const text = pieces.map((p) => p.text).join(' ').replace(/\s+/g, ' ').trim();
    if (!/\p{L}/u.test(text)) { delete verses[n]; continue; }
    const [head] = (b === 'psalms' ? /^(?:[^a-z]*(?:[.:!?]”?|\]) )?/ : /^(?:\[ALEPH-BET\] )?/).exec(text), lines = text.slice(head.length).split(/(?<=\|\|) /);
    const kind = b === 'psalms' || lines.length > 1 ? 'A' : 'P';
    verses[n] = [...(head ? [{ kind: 'T', gap: false, text: head }] : []), ...lines.map((line) => ({ kind, gap: false, text: line }))];
  }
  return books;
}

export function build(code, dir) {
  const text = appText(code), sources = sourcesOf(code, dir);
  const verses = {}, starts = {}, rep = { code, checked: 0, inLines: 0, lines: 0, differ: [], lost: [], absent: [] };
  for (const [b, , chapters] of BIBLE_BOOKS) for (let c = 1; c <= chapters; c++) for (const [n, t] of Object.entries(text[b]?.[c] || {})) {
    const ref = `${b} ${c}:${n}`, found = sources.map((s) => s[b]?.[c]?.[n]).filter(Boolean);
    if (!found.length) { rep.absent.push(ref); continue; }
    rep.checked++;
    const tried = found.map((pieces) => ({ ...place(pieces, t), same: sameWords(pieces, t), pieces }));
    const p = tried.find((x) => x.same) || tried.find((x) => x.lost && !x.lost.length) || tried.find((x) => x.lines) || tried[0];
    ((starts[b] ||= {})[c] ||= {})[n] = startsOf(p.pieces, t);
    if (!p.lines) continue;
    if (!SAID.includes(code)) for (const l of p.lines) delete l.who;
    if (!p.same) rep.differ.push(ref);
    rep.inLines++;
    rep.lines += p.lines.length;
    if (p.lost.length) rep.lost.push(ref + ' ' + p.lost.join(' / '));
    ((verses[b] ||= {})[c] ||= {})[n] = p.lines;
  }
  return { verses, starts, text, rep };
}

/** The restored-name NKJV: the NKJV's lines and the paragraphs that begin inside its verses, found again in its own strings. */
export function follow(base, baseText, own, baseStarts = {}) {
  const verses = {}, starts = structuredClone(baseStarts), rep = { code: 'rnkjv', checked: 0, inLines: 0, lines: 0, differ: [], lost: [], absent: [] };
  for (const [b, chs] of Object.entries(own)) for (const [c, vs] of Object.entries(chs)) for (const [n, t] of Object.entries(vs)) {
    const lines = base[b]?.[c]?.[n], was = baseText[b]?.[c]?.[n], inside = (starts[b]?.[c]?.[n] || []).filter(Number);
    if (inside.length) starts[b][c][n] = startsOf([0, ...inside].map((at, i) => ({ kind: 'P', start: !!i, text: was.slice(at, inside[i]) })), t).concat(starts[b][c][n].filter((s) => !Number(s))).sort((x, y) => Number(!!Number(x)) - Number(!!Number(y)) || x - y);
    if (!lines) continue;
    rep.checked++;
    const p = place(lines.map((l, i) => ({ kind: l.kind, gap: l.gap, text: was.slice(l.at, lines[i + 1] ? lines[i + 1].at : undefined) })), t);
    rep.inLines++;
    rep.lines += p.lines.length;
    if (p.lost.length) rep.lost.push(`${b} ${c}:${n} ${p.lost.join(' / ')}`);
    ((verses[b] ||= {})[c] ||= {})[n] = p.lines;
  }
  return { verses, starts, rep };
}

/** The titles of the KJV's Psalms, 1 to 150, '' for none: only from a file whose Psalms are the app's, word for word. */
function kjvTitles(dir) {
  const at = path.join(dir, Object.keys(KJV)[0]), text = appText('kjv').psalms;
  const psalms = readUsfm(fs.readFileSync(path.join(at, fs.readdirSync(at).find((f) => /PSA.*\.usfm$/.test(f))), 'utf8'));
  return Array.from({ length: 150 }, (_, i) => {
    const parts = (/** @type {string} */ n) => psalms[i + 1]?.[n] || [];
    for (const [n, t] of Object.entries(text[i + 1])) if (!sameWords(parts(n).filter((p) => p.kind !== 'T'), t)) throw new Error(`KJV Psalm ${i + 1}:${n} has other words in ${at}`);
    return parts('1').filter((p) => p.kind === 'T').map((p) => p.text.trim()).join(' ');
  });
}

/** The titles of the RVR's Psalms from BibleGateway's pages, whose verses are the app's, word for word. */
function rvrTitles(dir) {
  const at = path.join(dir, RVR), text = appText('rvr').psalms, out = Array(150).fill('');
  for (const f of fs.readdirSync(at).filter((x) => x.startsWith('19-'))) for (const [c, vs] of Object.entries(readGateway(fs.readFileSync(path.join(at, f), 'utf8')))) {
    if (c === '119') continue;   // its letters stand in the text
    const theirs = Object.values(vs).flat().filter((p) => p.kind !== 'T');   // a whole Psalm: 47:9 is numbered otherwise there
    if (!sameWords(theirs, Object.values(text[c]).join(' '))) throw new Error(`RVR Psalm ${c} has other words in ${f}`);
    out[c - 1] = vs[1].filter((p) => p.kind === 'T').map((p) => p.text.trim()).join(' ').replace(/\s+/g, ' ');
  }
  return out;
}

function writeTitles(code, titles, source) {
  fs.writeFileSync(fileOf(code), JSON.stringify({ about: `GENERATED by tools/gen-verse-lines.mjs: do not edit. The titles of the ${code.toUpperCase()}'s Psalms, from ${source}.`, books: {}, titles: { psalms: titles } }).replace(/"(titles|psalms)":/g, '\n"$1":').replace(/","/g, '",\n"') + '\n');
  console.log(`${code}: ${titles.filter(Boolean).length} titles`);
}

/** The rows of tools/bible-rows.tsv, or of one like it, as an edition's verses. A row that is not its verse's first or last words is an error. */
export function rowsOf(code, text, list = fs.readFileSync(path.join(ROOT, 'tools/bible-rows.tsv'), 'utf8')) {
  const verses = {};
  for (const [of, ref, words] of list.split(/\r?\n/).map((l) => l.split('\t'))) {
    if (of !== code) continue;
    const [, b, c, n] = /^(\S+) (\d+):(\d+)$/.exec(ref), t = text[b]?.[c]?.[n] || '', at = t.trimEnd().length - words.length;
    if (t.startsWith(words + ' ')) ((verses[b] ||= {})[c] ||= {})[n] = [{ kind: 'T', at: 0 }, { kind: 'P', at: words.length + /^\s+/.exec(t.slice(words.length))[0].length }];
    else if (at > 0 && t.trimEnd().endsWith(words)) ((verses[b] ||= {})[c] ||= {})[n] = [{ kind: 'P', at: 0 }, { kind: 'T', at }];
    else throw new Error(`${code} ${ref} neither begins nor ends with "${words}"`);
  }
  return verses;
}

/** Writes them; the titles the KJV's and the RVR's files hold stay as they are. */
function writeRows() {
  for (const code of ROWS) {
    const text = appText(code), books = booksOf(rowsOf(code, text)), paras = listed(code) || undefined, had = fs.existsSync(fileOf(code)) ? JSON.parse(fs.readFileSync(fileOf(code), 'utf8')) : {};
    const own = Object.keys(RESTORED).find((r) => RESTORED[r] === code), its = own && appText(own), restored = own && booksOf(rowsOf(own, its));
    const file = { about: (had.titles ? had.about.replace(/ What stands on.*/, '') : 'GENERATED by tools/gen-verse-lines.mjs: do not edit.') + ' What stands on a row of its own in a verse, from tools/bible-rows.tsv, and the paragraphs, from tools/bible-paragraphs.tsv.', text: textHash(books, text, paras), books, paras };
    if (own) Object.assign(file, { restoredText: textHash(booksOf(restoredLines({ books, restored }, its)), its, restoredStarts({ paras }, its)), restored });
    if (had.titles) file.titles = had.titles;
    fs.writeFileSync(fileOf(code), JSON.stringify(file).replace(/"(\w[\w-]*)":(?=[[{])/g, '\n"$1":').replace(/(\n"titles":.*)$/s, (t) => t.replace(/","/g, '",\n"')) + '\n');
    console.log(`${code}: ${Object.values(books).flat().join(';').split(';').filter(Boolean).length} rows, ${fs.statSync(fileOf(code)).size} bytes`);
  }
}

/** How many Psalms have a title of their own, in the two editions whose text lacks them. */
const TITLED = Object.fromEntries(Object.entries({ kjv: 116, rvr: 124 }).filter(([c]) => EDITIONS.includes(c)));
/** Every way a title can be wrong about the text it stands above. @returns {string[]} */
export function titleProblems(code = 'kjv', titles = JSON.parse(fs.readFileSync(fileOf(code), 'utf8')).titles.psalms, text = appText(code).psalms) {
  const out = titles.length === 150 && titles.filter(Boolean).length === TITLED[code] ? [] : [`${code}: ${TITLED[code]} of the 150 Psalms have a title`];
  titles.forEach((t, i) => { if (t && text[i + 1][1].startsWith(t.slice(0, 12))) out.push(`${code}: Psalm ${i + 1}:1 holds its title already`); });
  return out;
}

function main(dir, only) {
  const reports = [];
  const say = (rep, size) => { reports.push(rep); console.log(`${rep.code}: ${rep.inLines} verses in ${rep.lines} lines, ${rep.checked} compared, ${rep.differ.length} with other words, ${rep.lost.length} with a line not placed, ${rep.absent.length} not in the source, ${size} bytes`); };
  for (const code of Object.keys(SOURCES).filter((c) => EDITIONS.includes(c) && (!only.length || only.includes(c)))) {
    const e = build(code, dir);
    say(e.rep, write(code, e, `${Object.keys(SOURCES[code]).join(', ')} (${new URL(Object.values(SOURCES[code]).at(-1)).host}) marks them`));
  }
  if (!only.length) theRest(dir, say);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(reports, null, 1));
}

function theRest(dir, say) {
  const nkjv = build('nkjv', dir), own = RESTORED.rnkjv ? appText('rnkjv') : {}, r = follow(nkjv.verses, nkjv.text, own, nkjv.starts), moved = {};
  for (const [b, chs] of Object.entries(r.verses)) for (const [c, vs] of Object.entries(chs)) for (const [n, lines] of Object.entries(vs)) {
    if (encode(lines) !== encode(nkjv.verses[b][c][n])) ((moved[b] ||= {})[c] ||= {})[n] = lines;
  }
  const paras = booksOf(nkjv.starts, encodeStarts);
  const its = Object.fromEntries(Object.entries(booksOf(r.starts, encodeStarts)).map(([b, chs]) => [b, chs.map((s, i) => (s === paras[b][i] ? '' : s))]).filter(([, chs]) => chs.some(Boolean)));
  const size = write('nkjv', nkjv, 'BibleGateway prints the New King James Version', { restoredText: textHash(booksOf(r.verses), own, restoredStarts({ paras, restoredParas: its }, own)), restored: booksOf(moved), restoredParas: its });
  say(nkjv.rep, size);
  say(r.rep, size);
  if (TITLED.kjv) writeTitles('kjv', kjvTitles(dir), Object.keys(KJV)[0] + ' (ebible.org)');
  if (TITLED.rvr) writeTitles('rvr', rvrTitles(dir), 'BibleGateway (RVR1960)');
  writeRows();
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const argv = process.argv.slice(2), [, dir, ...only] = argv;
  if (argv[0] === '--fetch') await fetchSources(dir, only.length ? only : undefined);
  else if (argv[0] === '--from') main(dir, only);
  else if (argv.includes('--rows')) writeRows();
  else if (argv.includes('--check')) {
    const bad = [...EDITIONS.flatMap((code) => problems(code)), ...Object.keys(TITLED).flatMap((code) => titleProblems(code))];
    if (bad.length) { console.error('[verse-lines] ' + bad.slice(0, 20).join('\n[verse-lines] ') + (bad.length > 20 ? `\n[verse-lines] and ${bad.length - 20} more` : '')); process.exit(1); }
    console.log('[verse-lines] every line stands at a word of its verse');
  } else { console.error('--fetch DIR | --from DIR | --rows | --check'); process.exit(2); }
}
