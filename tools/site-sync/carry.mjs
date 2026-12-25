/**
 * site-sync: what the website says now, carried into the entry the app has, and nothing else about the entry changed.
 *
 * `was` is the app's entry, `page` the same letter read from the website (letter.mjs entryOf). They are laid side by
 * side word by word (diff.mjs). A difference listed in accepted.json is a house choice and stays. Every other one is
 * carried: words inside one run of text are changed in place; anything that touches a style, a mark or a paragraph
 * takes the page's own paragraph. The notes follow their marks. What cannot be carried without guessing is a Conflict,
 * and the sync stops at that letter.
 */
import { blockTokens, headerText, STANZA, PARA } from './tokens.mjs';
import { align, differences, read } from './diff.mjs';
import { equal } from './patch.mjs';

/** @typedef {import('./tokens.mjs').Token} Token */

export class Conflict extends Error { /** @param {string} m */ constructor(m) { super(m); this.name = 'Conflict'; } }

const copy = (/** @type {any} */ v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const plainQuotes = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...');
const sameUrl = (/** @type {string} */ a, /** @type {string} */ b) => { try { return decodeURI(a) === decodeURI(b); } catch (_e) { return a === b; } };

/** The fields around the text, each taken whole. */
const HEADER = ['date', 'from', 'spoken', 'forLine', 'noteLine', 'metaAddendum'];
const AROUND = ['audioUrl', 'soundcloudUrl', 'videoVoiceUrl', 'videoVoiceLabel', 'videoMusicUrl', 'videos', 'relatedTopics', 'bibleStudies', 'addendum'];

/** An address without what does not move the reader: http or https, www, an anchor that is the page's own title. @param {string} u */
const placeOf = (u) => { let s = u; try { s = decodeURIComponent(u); } catch (_e) { /* as it is */ } return s.replace(/^https?:\/\/(www\.)?/, '').replace(/#(?!:~:)[^:]*(?=$|:~:)/, (m, at) => (/^[^/]+\/(.*)$/.exec(s.replace(/^https?:\/\/(www\.)?/, '').slice(0, at))?.[1].slice(0, 12) === m.slice(1, 13) ? '#' : m)).replace(/#$/, ''); };
const bareWords = (/** @type {string} */ s) => plainQuotes(s).replace(/[^\p{L}\p{N}' ]/gu, ' ').replace(/ +/g, ' ').trim();
/** Do two notes say the same thing? @param {any} a the app's @param {any} b the page's @param {boolean} [v2] @param {string} [text] the passage the app prints for `a` */
export function sameNote(a, b, v2, text) {
  if (!a || !b) return a === b;
  // words the page sets beside a reference stand in the app after the passage itself
  if (a.type === 'scripture' && text && b.text && b.text.startsWith(a.ref + ' ') && bareWords(text).includes(bareWords(b.text.slice(a.ref.length)))) return true;
  if (b.bare) return a.type === 'note' && !!a.url && placeOf(a.url) === placeOf(b.url);   // the page prints a number only: the words are the app's
  if (noteText({ ...a, url: '' }) === noteText({ ...b, url: '' }) && (!a.url || !b.url)) return !b.url || !!(a.type === 'scripture');
  if (v2 && a.type === 'note' && b.type === 'note') return plainQuotes(a.text) === plainQuotes(b.text) && sameUrl(placeOf(a.url || ''), placeOf(b.url || ''));
  if (a.type === 'scripture') return b.type === 'scripture' ? a.ref === b.ref : !!a.seeAlso && b.text.startsWith(a.ref + '; Also See');
  return b.type === 'note' && a.text === b.text && (a.url === b.url || (!!a.url && !!b.url && placeOf(a.url) === placeOf(b.url)));
}

/**
 * @param {any} was @param {any} page
 * @param {{ accepted?: Array<{ kind: string, app: string, site: string }>, v2?: boolean, fields?: boolean, textOf?: (ref: string) => string | null }} [opt]
 *   accepted: the house choices of this letter; v2: Volume Two's layout and styles are its own; fields: false for a copy that has no links of its own
 * @returns {{ entry: any, changes: Array<{ kind: string, app: string, site: string }>, kept: Array<{ kind: string, app: string, site: string }> }}
 */
export function carry(was, page, opt = {}) {
  const entry = copy(was);
  /** @type {Array<{ kind: string, app: string, site: string }>} */ const changes = [];
  /** @type {Array<{ kind: string, app: string, site: string }>} */ const kept = [];
  const house = (/** @type {{ kind: string, app: string, site: string }} */ d) => {
    const hit = (opt.accepted || []).some((x) => x.kind === d.kind && x.app === d.app && x.site === d.site);
    (hit ? kept : changes).push({ kind: d.kind, app: d.app, site: d.site });
    return hit;
  };

  // A line for one reader ("For a sister in Messiah, who ...") may stand under the header as a paragraph of its own.
  let noteBlock = 0;
  if (was.noteLine && !page.noteLine && page.blocks.length && alike(headerText(was.noteLine), blockLine(page.blocks[0])) > 0.6) { page = { ...page, noteLine: blockLine(page.blocks[0]) }; noteBlock = 1; }

  // ── the header
  const joined = (/** @type {any} */ v) => headerText(v).replace(/,? and For /gi, ' And For ');
  for (const k of HEADER) {
    if (k === 'metaAddendum' && opt.fields === false && !was[k]) continue;
    const a = joined(was[k]), b = joined(page[k]);
    if (a === b || (opt.v2 && plainQuotes(a) === plainQuotes(b))) continue;
    if (house({ kind: 'header', app: k + ': ' + a, site: k + ': ' + b })) continue;
    if (page[k] === undefined || page[k] === '') { if (k in was && k !== 'noteLine' && k !== 'metaAddendum') entry[k] = ''; else delete entry[k]; } else entry[k] = copy(page[k]);
    if (k === 'metaAddendum') for (const x of ['metaAddendumLink', 'metaAddendumUrl', 'metaAddendumInternal']) { delete entry[x]; if (page[x]) entry[x] = copy(page[x]); }
  }

  // ── the recordings, videos and topics around it
  if (opt.fields !== false) for (const k of AROUND) {
    const a = was[k], b = page[k];
    if (equal(a, b) || (typeof a === 'string' && typeof b === 'string' && a.replace(/^http:/, 'https:') === b.replace(/^http:/, 'https:')) || (!a && !b) || (Array.isArray(a) && !a.length && !b)) continue;
    if (k === 'addendum' && a && b && plainQuotes(a) === plainQuotes(b)) continue;
    if (k === 'bibleStudies' && a && b && equal(a.map((/** @type {any} */ x) => x.link), b.map((/** @type {any} */ x) => x.link))) continue;
    if (house({ kind: 'field', app: k + ': ' + show(a), site: k + ': ' + show(b) })) continue;
    if (b === undefined) delete entry[k]; else entry[k] = copy(b);
    if (k === 'addendum') for (const x of ['addendumLink', 'addendumUrl', 'addendumInternal']) { delete entry[x]; if (page[x]) entry[x] = copy(page[x]); }
  }

  // ── the text
  let skipA = 0, skipB = noteBlock;                                     // blocks one side holds and the other keeps as a field
  if (was.blocks.length && was.date && joined([was.date, headerText(was.from)].join(' ')) && blockLine(was.blocks[0]).startsWith(was.date + ' ')) skipA = 1;
  if (was.preamble && page.blocks.length && blockLine(page.blocks[0]) === headerText(was.preamble)) skipB = 1;
  const A = was.blocks.slice(skipA), B = page.blocks.slice(skipB);
  const a = blockTokens(A), b = blockTokens(B);
  const pairs = align(a, b);
  for (const [x, y] of pairs) {                                 // the house rules proof.mjs names, on the page's side
    const s = a[x], t = b[y], block = A[blockOf(s)];
    if (t.brk === STANZA && !block.lines) t.brk = PARA;
    if (t.brk === PARA && !block.lines && s.brk === STANZA) t.brk = STANZA;
    if (opt.v2) { t.brk = s.brk; if (t.st) t.st = s.st; }
  }
  const diffs = differences(a, b, { pairs }).filter((d) => !(opt.v2 && d.kind === 'words' && plainQuotes(d.app).replace(/\s/g, '') === plainQuotes(d.site).replace(/\s| [/¶] /g, ''))).filter((d) => !house(d));

  // The notes: every mark of the page in reading order, the app's own note kept where it says the same.
  const pairOfB = new Map(pairs.map(([x, y]) => [y, x]));
  /** @type {Map<string, string>} the app's number -> the page's */ const renumber = new Map();
  /** @type {Record<string, any>} */ const notes = {};
  b.forEach((t, y) => {
    if (t.fn === undefined) return;
    const x = pairOfB.get(y), mine = x === undefined ? null : (was.footnotes || {})[/** @type {string} */ (a[x].fn)];
    const theirs = page.footnotes[t.fn];
    if (x !== undefined) renumber.set(/** @type {string} */ (a[x].fn), t.fn);
    const keepMine = mine && (sameNote(mine, theirs, opt.v2, (was.nkjv || {})[mine.ref]) || house({ kind: 'note', app: noteText(mine), site: noteText(theirs) }));
    if (!mine) changes.push({ kind: 'note', app: '(none)', site: noteText(theirs) });
    notes[t.fn] = keepMine ? mine : madeNote(mine, theirs);
    if (keepMine && mine.type === 'note' && theirs.link && !mine.link) { notes[t.fn] = { ...mine, link: theirs.link }; changes.push({ kind: 'note', app: 'opens the website: ' + noteText(mine), site: 'opens in the app' }); }
  });
  for (const v of [entry.from, entry.spoken, entry.forLine, entry.noteLine]) if (Array.isArray(v)) for (const s of v) if (s.t === 'fn' && !(s.v in notes)) notes[s.v] = (was.footnotes || {})[s.v] || page.footnotes[s.v];
  const numbersMoved = [...renumber].some(([x, y]) => x !== y);
  const marksKept = a.every((t) => t.fn === undefined || renumber.has(t.fn));

  if (diffs.length || numbersMoved || !marksKept) {
    if (numbersMoved && !diffs.length) changes.push({ kind: 'mark', app: 'notes ' + [...renumber.keys()].join(', '), site: 'notes ' + [...renumber.values()].join(', ') });
    entry.blocks = [...was.blocks.slice(0, skipA).map(copy), ...carryBlocks(A, B, a, b, pairs, diffs, renumber, opt)];
  }
  const now = JSON.stringify(sorted(notes));
  if (now !== JSON.stringify(sorted(was.footnotes || {}))) entry.footnotes = sorted(notes);

  // ── the texts the notes print
  const used = new Set(Object.values(entry.footnotes || {}).filter((f) => f.type === 'scripture').map((f) => f.ref));
  const before = new Set(Object.values(was.footnotes || {}).filter((/** @type {any} */ f) => f.type === 'scripture').map((/** @type {any} */ f) => f.ref));
  for (const ref of before) if (!used.has(ref) && entry.nkjv && ref in entry.nkjv) delete entry.nkjv[ref];
  for (const ref of used) {
    if (entry.nkjv && ref in entry.nkjv) continue;
    if (before.has(ref)) continue;                              // the app prints it some other way already
    const t = opt.textOf ? opt.textOf(ref) : null;
    if (!t) throw new Conflict('no text in the app for ' + ref);
    entry.nkjv = { ...(entry.nkjv || {}), [ref]: t };
  }
  return { entry, changes, kept };
}

/** The page's note as the app keeps it: the app's own words for a link that prints none stay while the page is the same. @param {any} mine @param {any} theirs */
function madeNote(mine, theirs) {
  const { bare, ...note } = theirs;
  if (bare && mine && mine.type === 'note' && mine.url && placeOf(mine.url).split('#')[0] === placeOf(note.url).split('#')[0]) note.text = mine.text;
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
/** @param {any} block */
const blockLine = (block) => { const t = blockTokens([block]); return read(t, 0, t.length).replace(/ [/¶] /g, ' ').replace(/⟦⟧/g, ''); };
/** @param {Token} t @returns {number} */
const blockOf = (t) => (t.fn !== undefined ? t.at.b : /** @type {any[]} */ (t.ats)[0].b);

/**
 * The app's blocks with the differences carried in.
 * @param {any[]} A @param {any[]} B @param {Token[]} a @param {Token[]} b @param {Array<[number, number]>} pairs
 * @param {import('./diff.mjs').Difference[]} diffs @param {Map<string, string>} renumber @param {{ v2?: boolean }} opt
 */
function carryBlocks(A, B, a, b, pairs, diffs, renumber, opt) {
  // Groups of paragraphs that stand for the same stretch on both sides: a new one starts where both sides start a paragraph.
  /** @type {Array<{ a0: number, a1: number, b0: number, b1: number }>} */ const groups = [];
  let sa = 0, sb = 0;
  for (const [x, y] of pairs) if (x && y && a[x].brk === PARA && b[y].brk === PARA) { groups.push({ a0: sa, a1: x, b0: sb, b1: y }); sa = x; sb = y; }
  groups.push({ a0: sa, a1: a.length, b0: sb, b1: b.length });
  /** @type {any[]} */ const out = [];
  for (const g of groups) {
    const mine = blocksIn(a, g.a0, g.a1).map((k) => A[k]), theirs = blocksIn(b, g.b0, g.b1).map((k) => B[k]);
    const here = diffs.filter((d) => (d.a0 >= g.a0 && d.a1 <= g.a1 && (d.a0 < g.a1 || d.b0 < g.b1 || g.a1 === a.length)) && d.b0 >= g.b0 && d.b1 <= g.b1 && !(d.a0 === g.a1 && d.a1 === g.a1 && d.b0 === g.b1 && d.b1 === g.b1));
    if (!here.length) { out.push(...mine.map((m) => renumbered(m, renumber))); continue; }
    const inPlace = here.every((d) => d.kind === 'words') && wordsInPlace(mine, a, b, here, blocksIn(a, g.a0, g.a1)[0]);
    if (inPlace) { out.push(...inPlace.map((m) => renumbered(m, renumber))); continue; }
    if (opt.v2) throw new Conflict('Volume Two: ' + here.map((d) => d.kind + ' ' + d.app + ' > ' + d.site).join(' | '));
    out.push(...theirs.map((t, k) => {                          // the page's own paragraphs, a mark's id kept where one stands for one
      const m = mine.length === theirs.length ? mine[k] : null, n = copy(t);
      if (!m) return n;
      if (m.type !== n.type && m.type === 'closing' && n.lines) return Number.isInteger(m.bid) ? { bid: m.bid, ...n } : n;
      return Number.isInteger(m.bid) ? { bid: m.bid, ...n } : n;
    }));
  }
  return out;
}
/** The blocks a run of tokens covers. @param {Token[]} t @param {number} from @param {number} to */
const blocksIn = (t, from, to) => [...new Set(t.slice(from, to).map(blockOf))];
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
  const at = (/** @type {any} */ p) => { const bl = out[p.b - first]; return bl.type === 'closing' ? { get: () => bl.text, set: (/** @type {string} */ v) => { bl.text = v; } } : (() => { const s = (bl.lines ? bl.lines[p.l] : bl.segments)[p.s]; return { get: () => s.v, set: (/** @type {string} */ v) => { s.v = v; } }; })(); };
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
    if (after && after.ats && run(after.ats[0]) === run(ats[0]) && !after.brk) { to = after.ats[0].k; if (next && next.gap) text += ' '; } else if (/^\s*$/.test(v.slice(to))) to = v.length;
    cell.set(v.slice(0, from) + text + v.slice(to));
  }
  return out;
}
