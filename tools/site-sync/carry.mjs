/**
 * site-sync: what the website says now, carried into the entry the app has, and nothing else about the entry changed.
 *
 * `was` is the app's entry, `page` the same letter read from the website (letter.mjs entryOf). They are laid side by
 * side word by word (diff.mjs). A difference listed in accepted.json is a house choice and stays. Every other one is
 * carried: words inside one run of text are changed in place; anything that touches a style, a mark or a paragraph
 * takes the page's own paragraph. The notes follow their marks. What cannot be carried without guessing is a Conflict,
 * and the sync stops at that letter.
 *
 * The app's paragraphs stay the ones they are, for readers' marks count by them: where one begins in the middle of a paragraph
 * of the page, the page's is cut there, and the second is `tight` when it was only the next line (cutLikeApp).
 */
import { blockTokens, headerText, STANZA, LINE } from './tokens.mjs';
import { align, differences, read } from './diff.mjs';
import { equal } from './patch.mjs';
import { isUpright, AROUND_FIELDS } from './letter.mjs';

/** @typedef {import('./tokens.mjs').Token} Token */
/** @typedef {{ kind: string, app: string, site: string }} Named a difference as accepted.json names it */

export class Conflict extends Error { /** @param {string} m */ constructor(m) { super(m); this.name = 'Conflict'; } }

const copy = (/** @type {any} */ v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
export const plainQuotes = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...');

/** The lines over the text, and the fields around it, each taken whole. */
const HEADER = ['date', 'from', 'spoken', 'forLine', 'noteLine', 'metaAddendum'];
const AROUND = [...AROUND_FIELDS, 'addendum'];
/** What stands for a note's mark in a line of the header. */
const MARK = '⟦⟧';

/** An address without what does not move the reader: http or https (but for the one site that has only http), www, an anchor that is the page's own title. @param {string} u */
const placeOf = (u) => { let s = u; try { s = decodeURIComponent(u); } catch (_e) { /* as it is */ } return s.replace(/^https?:\/\/(www\.)?(?!trumpetcallofgodonline\.com)/, '').replace(/#(?!:~:)[^:]*(?=$|:~:)/, (m, at) => (/^[^/]+\/(.*)$/.exec(s.replace(/^https?:\/\/(www\.)?/, '').slice(0, at))?.[1].slice(0, 12) === m.slice(1, 13) ? '#' : m)).replace(/#$/, ''); };
const bareWords = (/** @type {string} */ s) => plainQuotes(s).replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/ +/g, ' ').trim();
/** The passage an address on Bible Gateway opens. @param {string} [url] */
const passageAt = (url) => { const m = /biblegateway\.com\/passage\/?\?search=([^&]+)/i.exec(url || ''); return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; };
/** Do two notes say the same thing? Quote marks may be straight or curly: the app draws a title in its own. @param {any} a the app's @param {any} b the page's @param {string} [text] the passage the app prints for `a` */
export function sameNote(a, b, text) {
  if (!a || !b) return a === b;
  // words the page sets beside a reference stand in the app after the passage itself
  if (a.type === 'scripture' && text && b.text && b.text.startsWith(a.ref + ' ') && bareWords(text).includes(bareWords(b.text.slice(a.ref.length)))) return true;
  if (b.bare) return a.type === 'note' && !!a.url && placeOf(a.url) === placeOf(b.url);   // the page prints a number only: the words are the app's
  if (a.type === 'scripture') return b.type === 'scripture' ? a.ref === b.ref && (!b.words || b.words === text) : (a.ref === b.text && !b.url) || (!!a.seeAlso && b.text.startsWith(a.ref + '; Also See'));
  // (a passage the page only names, "Revelation 17", the app opens too)
  return b.type === 'note' && plainQuotes(a.text) === plainQuotes(b.text) && (placeOf(a.url || '') === placeOf(b.url || '') || (!b.url && !!passageAt(a.url) && a.text.endsWith(passageAt(a.url))));
}

/**
 * @param {any} was @param {any} page
 * @param {{ accepted?: Named[], textOf?: (ref: string) => string | null }} [opt] accepted: the house choices of this letter
 * @returns {{ entry: any, changes: Named[], kept: Named[] }}
 */
export function carry(was, page, opt = {}) {
  const entry = copy(was);
  /** @type {Named[]} */ const changes = [];
  /** @type {Named[]} */ const kept = [];
  const house = (/** @type {Named} */ d) => {
    const hit = (opt.accepted || []).some((x) => x.kind === d.kind && x.app === d.app && x.site === d.site);
    (hit ? kept : changes).push({ kind: d.kind, app: d.app, site: d.site });
    return hit;
  };
  const put = (/** @type {string} */ k, /** @type {any} */ v) => { if (v === undefined || v === '') { if (k in was && HEADER.slice(0, 4).includes(k)) entry[k] = ''; else delete entry[k]; } else entry[k] = copy(v); };
  /** Every note's mark of the page, with the app's own that stands there. @type {Array<{ mine?: string, theirs: string }>} */ const marks = [];

  // A line for one reader ("For a sister in Messiah, who ...") and Volume Two's question stand under the header as a paragraph of their own.
  let blocks = page.blocks;
  if (was.noteLine && !page.noteLine && blocks.length && alike(headerText(was.noteLine), blockLine(blocks[0])) > 0.6) { page = { ...page, noteLine: blockLine(blocks[0]) }; blocks = blocks.slice(1); }
  if (was.preamble && blocks.length && alike(was.preamble, blockLine(blocks[0])) > 0.6) {
    if (blockTokens([blocks[0]]).some((t) => t.fn !== undefined)) throw new Conflict('a note in the question under the header');
    page = { ...page, preamble: blockLine(blocks[0]) };
    blocks = blocks.slice(1);
  }

  // ── the heading and the header
  const over = page.heading || page.title;
  if (over !== (was.heading || was.title) && !house({ kind: 'heading', app: was.heading || was.title, site: over })) put('heading', over === was.title ? undefined : over);
  for (const k of [...HEADER, 'preamble']) {
    const a = headerText(was[k], MARK), b = headerText(page[k], MARK), links = (/** @type {any} */ e) => [...linksIn(e[k]), ...(k === 'metaAddendum' ? [e.metaAddendumLink || e.metaAddendumUrl] : [])];
    const mine = marksIn(was[k]), theirs = marksIn(page[k]);
    if ((a === b && equal(links(was), links(page))) || house({ kind: 'header', app: k + ': ' + a, site: k + ': ' + b })) {
      if (mine.length !== theirs.length) throw new Conflict('the header\'s notes: ' + a + ' > ' + b);
      if (mine.length) entry[k] = was[k].map((/** @type {any} */ s) => (s.t === 'fn' ? { ...s, v: theirs[mine.indexOf(String(s.v))] } : copy(s)));
    } else {
      put(k, page[k]);
      if (k === 'metaAddendum') for (const x of ['metaAddendumLink', 'metaAddendumUrl', 'metaAddendumInternal']) { delete entry[x]; if (page[x]) entry[x] = copy(page[x]); }
    }
    theirs.forEach((n, i) => marks.push({ mine: mine[i], theirs: n }));
  }

  // ── the recordings, videos and topics around it
  for (const k of AROUND) {
    const a = was[k], b = page[k];
    if ((equal(a, b) && (k !== 'addendum' || opensOf(was) === opensOf(page))) || (!a && !b && k !== 'channel') || (Array.isArray(a) && !a.length && !b)) continue;
    if (k === 'addendum' && a && b && plainQuotes(a) === plainQuotes(b) && opensOf(was) === opensOf(page)) continue;      // (a title, in the app's own marks)
    if (k === 'bibleStudies' && a && b && equal(a.map(studyOf), b.map(studyOf))) continue;
    if (house({ kind: 'field', app: k + ': ' + show(a), site: k + ': ' + show(b) })) continue;
    put(k, b);
    if (k === 'addendum') for (const x of ['addendumLink', 'addendumUrl', 'addendumInternal']) { delete entry[x]; if (page[x]) entry[x] = copy(page[x]); }
  }

  // ── the text, and what stands before its header (one letter opens with a dream)
  if (was.sectionIntro || page.sectionIntro) {
    const r = carryText(was.sectionIntro || [], page.sectionIntro || [], house);
    marks.push(...r.marks);
    if (r.blocks) put('sectionIntro', r.blocks.length ? r.blocks : undefined);
  }
  const text = carryText(was.blocks, blocks, house);
  marks.push(...text.marks);
  if (text.blocks) entry.blocks = text.blocks;

  // ── the notes: every mark of the page in reading order, the app's own note kept where it says the same
  /** @type {Record<string, any>} */ const notes = {};
  /** @type {Record<string, string>} */ const given = {};         // the passages the page gives itself
  for (const m of marks) {
    const mine = m.mine === undefined ? null : (was.footnotes || {})[m.mine], theirs = page.footnotes[m.theirs];
    if (theirs.words) given[theirs.ref] = theirs.words;
    const keepMine = mine && (sameNote(mine, theirs, (was.nkjv || {})[mine.ref]) || house({ kind: 'note', app: noteText(mine), site: noteText(theirs) }));
    if (!mine) changes.push({ kind: 'note', app: '(none)', site: noteText(theirs) });
    notes[m.theirs] = keepMine ? mine : madeNote(mine, theirs);
    if (keepMine) { if (theirs.words) delete given[theirs.ref]; }
    if (keepMine && mine.type === 'note' && theirs.link && !mine.link) { notes[m.theirs] = { ...mine, link: theirs.link }; changes.push({ kind: 'note', app: 'opens the website: ' + noteText(mine), site: 'opens in the app' }); }
  }
  const moved = marks.filter((m) => m.mine !== undefined && m.mine !== m.theirs);
  if (moved.length && !changes.length) changes.push({ kind: 'mark', app: 'notes ' + moved.map((m) => m.mine).join(', '), site: 'notes ' + moved.map((m) => m.theirs).join(', ') });
  if (JSON.stringify(sorted(notes)) !== JSON.stringify(sorted(was.footnotes || {}))) entry.footnotes = sorted(notes);

  // ── the texts the notes print
  const refsOf = (/** @type {any} */ e) => new Set(Object.values(e.footnotes || {}).filter((/** @type {any} */ f) => f.type === 'scripture').map((/** @type {any} */ f) => f.ref));
  const used = refsOf(entry), before = refsOf(was);
  for (const ref of before) if (!used.has(ref) && entry.nkjv && ref in entry.nkjv) delete entry.nkjv[ref];
  for (const ref of used) {
    if (!given[ref] && ((entry.nkjv && ref in entry.nkjv) || before.has(ref))) continue;     // there, or printed some other way already
    const t = given[ref] || (opt.textOf ? opt.textOf(ref) : null);
    if (!t) throw new Conflict('no text in the app for ' + ref);
    entry.nkjv = { ...(entry.nkjv || {}), [ref]: t };
  }
  return { entry, changes, kept };
}

/** The numbers of the notes in a header value. @param {any} v @returns {string[]} */
const marksIn = (v) => (Array.isArray(v) ? v.filter((s) => s.t === 'fn').map((s) => String(s.v)) : []);
/** The letters a header value opens. @param {any} v */
const linksIn = (v) => (Array.isArray(v) ? v.filter((s) => s.t === 'letter-link').map((s) => s.link) : []);
/** What a letter's "Also read" opens. @param {any} e */
const opensOf = (e) => (e.addendumLink ? JSON.stringify(e.addendumLink) : placeOf(e.addendumUrl || ''));
/** A study's row: its name, and what it opens. @param {any} r */
const studyOf = (r) => [plainQuotes(r.label), r.link || placeOf(r.url || '')];
/** The page's note as the app keeps it: the app's own words for a link that prints none stay while the page is the same, and so
 *  does its link to a page no letter has (a collection's own list). @param {any} mine @param {any} theirs */
function madeNote(mine, theirs) {
  const { bare, words: _words, ...note } = theirs;
  const same = mine && mine.type === 'note' && ((mine.link && note.link && mine.link.letterTitle === note.link.letterTitle) || (mine.url && placeOf(mine.url).split('#')[0] === placeOf(note.url).split('#')[0]));
  if (bare && same) note.text = mine.text;
  if (same && mine.link && !mine.link.letterTitle && !note.link) note.link = mine.link;
  return note;
}
const show = (/** @type {any} */ v) => (v === undefined ? '(none)' : typeof v === 'string' ? v : JSON.stringify(v));
/** The share of words two lines have in common. @param {string} a @param {string} b */
function alike(a, b) {
  const x = new Set(a.toLowerCase().match(/[a-z']+/g) || []), y = new Set(b.toLowerCase().match(/[a-z']+/g) || []);
  return [...x].filter((w) => y.has(w)).length / Math.max(1, new Set([...x, ...y]).size);
}
/** @param {any} f */
export const noteText = (f) => (!f ? '(none)' : f.type === 'scripture' ? f.ref : f.text + (f.url ? ' > ' + f.url : ''));
/** @param {Record<string, any>} o numbered keys in number order */
const sorted = (o) => Object.fromEntries(Object.keys(o).sort((x, y) => +x - +y).map((k) => [k, o[k]]));
/** A block's words, its lines parted by "\n". @param {any} block */
const blockLine = (block) => { const t = blockTokens([block]); return read(t, 0, t.length).replace(/ [/¶] /g, '\n').replace(/⟦⟧/g, ''); };
/** Where a token begins. @param {Token} t @returns {{ b: number, l?: number, s?: number, k?: number, link?: boolean }} */
const placeIn = (t) => (t.fn !== undefined ? t.at : /** @type {any[]} */ (t.ats)[0]);
const blockOf = (/** @type {Token} */ t) => placeIn(t).b;
/** Does a block begin with this token? @param {Token[]} t @param {number} i */
const begins = (t, i) => !i || blockOf(t[i]) !== blockOf(t[i - 1]);

/**
 * The page's blocks, cut and joined to be the app's paragraphs where both have the same words: a paragraph of the app that begins
 * at a line of a page's paragraph is one of its own (`tight`, no gap above it), or at an empty line of a poem; two paragraphs of the
 * page that are one in the app stand in it with an empty line between; so do those the app ran together, with `whole` (the studies: no
 * reader's mark in one changes its key).
 * @param {any[]} A @param {any[]} B @param {boolean} whole @returns {any[]}
 */
function cutLikeApp(A, B, whole) {
  const a = blockTokens(A), b = blockTokens(B), pairs = align(a, b), to = new Map(pairs), back = new Map(pairs.map(([x, y]) => [y, x]));
  /** @type {Map<number, Array<{ p: any, tight: boolean }>>} */ const cuts = new Map();
  /** @type {Set<number>} */ const joined = new Set();
  const cut = (/** @type {number} */ y) => { const p = placeIn(b[y]); cuts.set(p.b, [...(cuts.get(p.b) || []), { p, tight: b[y].brk === LINE }]); };
  a.forEach((_t, x) => {
    if (!x || !begins(a, x)) return;
    const y = sameLine(a, b, to, x);
    if (y > 0 && !begins(b, y) && b[y].brk >= LINE) cut(y);
  });
  b.forEach((t, y) => {
    if (!y || !begins(b, y)) return;
    if (whole) {                                                 // the words before it and its own stand in one paragraph of the app
      let p = y - 1, n = y;
      while (p >= 0 && !back.has(p)) p--;
      while (n < b.length && !back.has(n)) n++;
      if (p >= 0 && n < b.length && blockOf(b[n]) === blockOf(t) && blockOf(b[p]) === blockOf(b[y - 1]) && blockOf(a[/** @type {number} */ (back.get(p))]) === blockOf(a[/** @type {number} */ (back.get(n))])) joined.add(blockOf(t));
      return;
    }
    const x = sameLine(b, a, back, y);
    if (x > 0 && !begins(a, x) && a[x].brk === STANZA) joined.add(blockOf(t));
  });
  /** @type {any[]} */ const out = [];
  B.forEach((block, bi) => {
    /** @type {any[]} */ const pieces = [];
    let rest = block;
    for (const c of (cuts.get(bi) || []).reverse()) { const [first, second] = cutBlock(rest, c.p); rest = first; pieces.unshift(c.tight ? { ...second, tight: true } : second); }
    pieces.unshift(rest);
    const last = out[out.length - 1];
    if (joined.has(bi) && last && last.type === pieces[0].type && (last.segments || last.lines) && !!last.upright === !!pieces[0].upright) {
      const first = pieces.shift();
      if (last.lines) last.lines = [...last.lines, [{ t: 'stanza-break' }], ...first.lines]; else last.segments = [...endLine(last.segments), { t: 'stanza-break' }, ...first.segments];
    }
    out.push(...pieces.map((p) => ({ ...p })));
  });
  return out;
}

/** A paragraph's words with the line break behind them that, with the `stanza-break` after it, leaves an empty line. @param {any[]} segs @returns {any[]} */
function endLine(segs) {
  const last = segs[segs.length - 1];
  return last.t === 'fn' || last.t === 'letter-link' ? [...segs, { t: 'text', v: '\n' }] : [...segs.slice(0, -1), { ...last, v: last.v.trimEnd() + '\n' }];
}

/**
 * Where the line that token `i` of `t` begins stands in the other list: at its partner; when its first word was changed, at the one line
 * that begins there between the words around it that were not. -1: nowhere, or not to be told.
 * @param {Token[]} t @param {Token[]} other @param {Map<number, number>} to @param {number} i
 */
function sameLine(t, other, to, i) {
  const at = to.get(i);
  if (at !== undefined) return at;
  let before = i - 1, after = i + 1;
  while (before >= 0 && !to.has(before)) before--;
  while (after < t.length && !to.has(after)) after++;
  const from = before < 0 ? 0 : /** @type {number} */ (to.get(before)) + 1, end = after < t.length ? /** @type {number} */ (to.get(after)) - (t[after].brk ? 1 : 0) : other.length - 1, lines = [];
  for (let k = Math.max(from, 1); k <= end; k++) if (other[k].brk) lines.push(k);
  return lines.length === 1 ? lines[0] : -1;
}

/** A block of the page in two, at the word that begins a line; the line's own break goes. @param {any} block @param {any} p that word's place @returns {[any, any]} */
function cutBlock(block, p) {
  if (block.lines) {
    const { upright: _u, ...rest } = block, first = block.lines.slice(0, p.l), second = block.lines.slice(p.l);
    while (first.length && first[first.length - 1].every((/** @type {any} */ s) => s.t === 'stanza-break')) first.pop();
    const poem = (/** @type {any[]} */ lines) => ({ ...rest, ...(isUpright(lines) ? { upright: true } : {}), lines });
    return [poem(first), poem(second)];
  }
  if (!block.segments) return [{ ...block, text: block.text.slice(0, p.k).trimEnd() }, { ...block, text: block.text.slice(p.k) }];
  const s = block.segments[p.s], first = block.segments.slice(0, p.s), second = block.segments.slice(p.s);
  if (p.k > 0) { first.push({ ...s, v: s.v.slice(0, p.k) }); second[0] = { ...s, v: s.v.slice(p.k) }; }
  const end = first[first.length - 1];
  if (end && end.v && end.t !== 'fn') { first.pop(); if (end.v.trim()) first.push({ ...end, v: end.v.trimEnd() }); }
  return [{ ...block, segments: first }, { ...block, segments: second }];
}

/**
 * A text of the app with the page's differences carried in.
 * @param {any[]} A the app's blocks @param {any[]} page the page's @param {(d: Named) => boolean} house whether a difference is a house choice, noted either way
 * @param {boolean} [whole] whether paragraphs the app ran together stay in one, with an empty line between (cutLikeApp)
 * @returns {{ blocks: any[] | null, marks: Array<{ mine?: string, theirs: string }> }} null: nothing about the blocks differs
 */
export function carryText(A, page, house, whole = false) {
  const B = cutLikeApp(A, page, whole), a = blockTokens(A), b = blockTokens(B), pairs = align(a, b);
  for (const [x, y] of pairs) if (a[x].brk >= STANZA && b[y].brk >= STANZA) b[y].brk = a[x].brk;      // drawn the same (proof.mjs)
  /** @type {import('./diff.mjs').Difference[]} */ const held = [], diffs = differences(a, b, { pairs }).filter((d) => { if (!house(d)) return true; held.push(d); return false; });
  // a paragraph centred on one side and set full on the other (a house choice stays as it is, and holds nothing else back)
  for (const [x, y] of pairs) {
    if (!begins(a, x) || !begins(b, y) || !a[x].align || !b[y].align || a[x].align === b[y].align) continue;
    const d = { kind: 'set', a0: x, a1: x + 1, b0: y, b1: y + 1, app: a[x].align + ': ' + read(a, x, x + 5), site: b[y].align + ': ' + read(b, y, y + 5) };
    if (!house(d)) diffs.push(/** @type {any} */ (d));
  }
  const pairOfB = new Map(pairs.map(([x, y]) => [y, x]));
  /** @type {Map<string, string>} the app's number -> the page's */ const renumber = new Map();
  const marks = b.flatMap((t, y) => {
    if (t.fn === undefined) return [];
    const x = pairOfB.get(y), mine = x === undefined ? undefined : /** @type {string} */ (a[x].fn);
    if (mine !== undefined) renumber.set(mine, t.fn);
    return [{ mine, theirs: t.fn }];
  });
  if (!diffs.length && ![...renumber].some(([x, y]) => x !== y)) return { blocks: null, marks };
  if (!A.length || !B.length) return { blocks: copy(B), marks };

  // Groups of paragraphs that stand for the same stretch on both sides: a new one starts where both sides start a paragraph.
  /** @type {Array<{ a0: number, a1: number, b0: number, b1: number }>} */ const groups = [];
  let sa = 0, sb = 0;
  for (const [x, y] of pairs) if (x && y && begins(a, x) && begins(b, y)) { groups.push({ a0: sa, a1: x, b0: sb, b1: y }); sa = x; sb = y; }
  groups.push({ a0: sa, a1: a.length, b0: sb, b1: b.length });
  /** @type {any[]} */ const out = [];
  for (const g of groups) {
    const ai = blocksIn(a, g.a0, g.a1), mine = ai.map((k) => A[k]), theirs = blocksIn(b, g.b0, g.b1).map((k) => B[k]);
    const here = diffs.filter((d) => (d.kind === 'style' ? d.a0 < g.a1 && d.a1 > g.a0 : d.a0 >= g.a0 && d.a1 <= g.a1 && d.b0 >= g.b0 && d.b1 <= g.b1));      // (a style may run through several)
    if (!here.length) { out.push(...mine.map((m) => renumbered(m, renumber))); continue; }
    const inPlace = here.every((d) => d.kind === 'words') && wordsInPlace(mine, a, b, here, ai[0]);
    if (inPlace) { out.push(...inPlace.map((m) => renumbered(m, renumber))); continue; }
    let next = 0;
    theirs.forEach((t, k) => {                                  // the page's own paragraphs, each with the app's that it stands for: its id stays, and it whole where they are drawn the same
      let i = mine.length === theirs.length ? k : -1;
      for (let j = next; i < 0 && j < mine.length; j++) if (alike(blockLine(mine[j]), blockLine(t)) > 0.5) i = j;
      if (i < 0) { out.push(copy(t)); return; }
      next = i + 1;
      const m = mine[i], ma = blockTokens([m]), tb = blockTokens([t]);
      if (tb[0].brk >= STANZA && ma[0].brk >= STANZA) tb[0].brk = ma[0].brk;
      if (!!m.tight === !!t.tight && !(ma[0].align && tb[0].align && ma[0].align !== tb[0].align && here.some((d) => /** @type {string} */ (d.kind) === 'set')) && !differences(ma, tb).length) { out.push(renumbered(m, renumber)); return; }
      const lost = held.find((d) => a.slice(d.a0, d.a1).some((x) => blockOf(x) === ai[i]));
      if (lost) throw new Conflict('the page changed a paragraph that holds a house choice: ' + lost.app + ' > ' + lost.site);
      out.push(inShapeOf(m, copy(t)));
    });
  }
  return { blocks: out, marks };
}
/** The blocks a run of tokens covers. @param {Token[]} t @param {number} from @param {number} to */
const blocksIn = (t, from, to) => [...new Set(t.slice(from, to).map(blockOf))];
/** A paragraph of the page under the id of the app's, a question ('intro') or a closing line still one. @param {any} m the app's @param {any} t */
function inShapeOf(m, t) {
  if (m.type === 'intro' && t.type === 'para') t.type = 'intro';
  const line = m.type === 'closing' && t.type === 'poetry' && t.lines.length === 1 ? t.lines[0] : [];
  if (line.length && line.every((/** @type {any} */ s) => s.t === 'italic' && !s.u && !s.size)) t = { type: 'closing', ...(t.tight ? { tight: true } : {}), text: line.map((/** @type {any} */ s) => s.v).join('') };
  return Number.isInteger(m.bid) ? { bid: m.bid, ...t } : t;
}
/** @param {any} block @param {Map<string, string>} renumber */
function renumbered(block, renumber) {
  const n = copy(block);
  const each = (/** @type {any[]} */ segs) => segs.forEach((s) => { if (s.t === 'fn' && renumber.has(String(s.v))) s.v = renumber.get(String(s.v)); });
  if (n.segments) each(n.segments);
  if (n.lines) n.lines.forEach(each);
  return n;
}

/**
 * Words changed inside the runs of text they stand in; null when one is not inside a single run.
 * @param {any[]} blocks @param {Token[]} a @param {Token[]} b @param {import('./diff.mjs').Difference[]} here @param {number} first the first block's index
 */
function wordsInPlace(blocks, a, b, here, first) {
  const out = blocks.map(copy);
  const at = (/** @type {any} */ p) => { const bl = out[p.b - first]; return typeof bl.text === 'string' ? { get: () => bl.text, set: (/** @type {string} */ v) => { bl.text = v; } } : (() => { const s = (bl.lines ? bl.lines[p.l] : bl.segments)[p.s]; return { get: () => s.v, set: (/** @type {string} */ v) => { s.v = v; } }; })(); };
  const run = (/** @type {any} */ p) => p.b + ':' + p.l + ':' + p.s;
  for (const d of [...here].reverse()) {                        // last first: the places before it do not move
    const old = a.slice(d.a0, d.a1), now = b.slice(d.b0, d.b1);
    if ([...old, ...now].some((t) => t.fn !== undefined)) return null;
    if (old.some((t, i) => i && t.brk) || now.some((t, i) => i && t.brk) || (old[0] || { brk: 0 }).brk !== (now[0] || { brk: 0 }).brk) return null;
    const before = a[d.a0 - 1], after = a[d.a1], next = b[d.b1];
    if (!old.length || !now.length) {                           // words put in or taken out: between two that stay, in one run
      if (!before || !before.ats || !after || !after.ats || after.brk || !next || next.brk) return null;
      const from = before.ats[before.ats.length - 1], to = after.ats[0], st = /** @type {string} */ (after.st)[0];
      if (from.link || run(from) !== run(to) || now.some((t) => /** @type {string} */ (t.st).split('').some((c) => c !== st))) return null;
      const cell = at(from), v = cell.get();
      cell.set(v.slice(0, from.k + 1) + now.map((t) => (t.gap ? ' ' : '') + t.w).join('') + (next.gap ? ' ' : '') + v.slice(to.k));
      continue;
    }
    const ats = old.flatMap((t) => /** @type {any[]} */ (t.ats));
    if (ats.some((p) => p.link || run(p) !== run(ats[0]))) return null;
    if (new Set(old.map((t) => t.st).join('')).size !== 1 || new Set(now.map((t) => t.st).join('')).size !== 1 || old[0].st?.[0] !== now[0].st?.[0]) return null;
    const cell = at(ats[0]), v = cell.get();
    let from = ats[0].k, to = ats[ats.length - 1].k + 1;
    let text = now.map((t, i) => (i && t.gap ? ' ' : '') + t.w).join('');
    if (before && before.ats && run(before.ats[before.ats.length - 1]) === run(ats[0])) { from = before.ats[before.ats.length - 1].k + 1; if (now[0].gap) text = (now[0].brk ? '\n' : ' ') + text; } else {
      // the first words of a run: the space the file wrote there stays; one the renderer would not draw ("there[1] - darkness") is written
      if (now[0].gap) text = (/^\s/.test(v) ? v.slice(0, from) : now[0].brk || /^[\w([{"“‘]/.test(text) ? '' : ' ') + text;
      from = 0;
    }
    if (after && after.ats && run(after.ats[0]) === run(ats[0]) && !after.brk) { to = after.ats[0].k; if (next && next.gap) text += ' '; } else if (/^\s*$/.test(v.slice(to)) && !(next && next.gap)) to = v.length;      // (a space or a line's end before a link or another style stays)
    else if (to === v.length && next && next.gap && !next.brk && after && after.ats && /[—–-]$/.test(text)) text += ' ';      // (behind a dash the renderer draws none by itself)
    cell.set(v.slice(0, from) + text + v.slice(to));
  }
  return out;
}
