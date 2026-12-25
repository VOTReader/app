/**
 * site-sync: the proof. A letter as the app draws it against the page as the website renders it, character for character.
 *
 * The witness is the site's own rendered HTML (tokens.mjs pageTokens), never the wikitext the converter read, so a
 * mistake in the converter shows here. Every difference is reported unless it stands in accepted.json with its reason.
 * One thing counts as the same, because it is drawn the same: an empty line inside a paragraph or a poem of the app, and a new
 * paragraph or poem (a paragraph more would take the readers' marks behind it off their words).
 */
import { correctedPassage } from './scripture.mjs';
import { blockTokens, formatBTokens, headerLines, pageSections, pageTokens, PARA, STANZA } from './tokens.mjs';
import { align, differences, read } from './diff.mjs';
import { plainQuotes, sameNote } from './carry.mjs';
import { decodeEntities, foldSpace } from './wikitext.mjs';
import { SITE_URL } from '../../app/src/main/assets/src/utils/site-link.js';

/** @typedef {import('./tokens.mjs').Token} Token */

const fold = (/** @type {string} */ s) => foldSpace(s).trim();
const sameTitle = (/** @type {string} */ a, /** @type {string} */ b) => plainQuotes(fold(a)).toLowerCase() === plainQuotes(fold(b)).toLowerCase();

/** The page's letter: its section's HTML, an "Addendum" section after it. @param {string} html @param {string} title */
export function letterHtml(html, title) {
  const s = pageSections(html), at = s.findIndex((x) => sameTitle(x.title, title));
  // (a heading may end in a mark the page's name cannot hold: "Shout His Name!"; one page has no heading at all)
  const bare = s[0].html.replace(/<[^>]*>/g, '').trim();
  const main = at >= 0 ? s[at] : bare ? s[0] : s[1];
  const add = s.find((x) => x.title === 'Addendum');
  return main.html + (add ? '<p><strong>Addendum</strong></p>' + add.html : '');
}

/** The heading over the letter's text, by the page's own mark ("Who Is First?"); '' for the page that has none. @param {string} html @param {string} title */
export function headingOf(html, title) {
  const s = pageSections(html), at = s.findIndex((x) => sameTitle(x.title, title)), bare = s[0].html.replace(/<[^>]*>/g, '').trim();
  return at >= 0 ? s[at].title : bare || !s[1] ? '' : s[1].title;
}

/** The notes at the foot of the page, by number: words and first link. @param {string} html */
export function pageNotes(html) {
  /** @type {Array<{ text: string, url: string }>} */ const out = [];
  const li = /<li id="cite_note-[^"]*">([\s\S]*?)<\/li>/g;
  let m;
  while ((m = li.exec(html))) {
    const body = m[1].replace(/<span class="mw-cite-backlink">[\s\S]*?<\/span>(?=\s*<span class="reference-text")/, '').replace(/^\s*<a href="#cite_ref[\s\S]*?<\/a>/, '');
    const href = /<a [^>]*href="([^"]+)"/.exec(body.replace(/<a href="#cite_ref[^>]*>/g, ''));
    out.push({ text: fold(decodeEntities(body.replace(/<span class="mw-cite-backlink">[\s\S]*?<\/span>/, '').replace(/<[^>]*>/g, '')).replace(/^↑\s*/, '')), url: href ? decodeEntities(href[1]) : '' });
  }
  return out;
}

/** What a note says, in one line, for comparing. @param {any} f */
const noteLine = (f) => (!f ? '(none)' : f.type === 'scripture' ? f.ref : f.text + (f.url ? ' > ' + f.url : ''));

/** The lines a run of tokens stands in. @param {Token[]} toks @param {number} end */
const linesOf = (toks, end) => read(toks, 0, end).split(/ [/¶] /).map(fold);
/** A heading block's words have no style of their own in the app: the page's counts for them. @param {any[]} blocks @param {Token[]} mine @param {Token[]} page @param {Array<[number, number]>} pairs */
const headingsAs = (blocks, mine, page, pairs) => { for (const [x, y] of pairs) if (mine[x].ats && blocks[/** @type {any[]} */ (mine[x].ats)[0].b].type === 'heading') { mine[x].st = page[y].st; mine[x].sz = page[y].sz; } };

/** Paragraphs centred on one side and set full on the other. @param {Token[]} mine @param {Token[]} page @param {Array<[number, number]>} pairs */
const setOtherwise = (mine, page, pairs) => pairs.filter(([x, y]) => mine[x].align && page[y].align && mine[x].align !== page[y].align)
  .map(([x, y]) => ({ kind: 'set', app: mine[x].align + ': ' + read(mine, x, x + 5), site: page[y].align + ': ' + read(page, y, y + 5) }));

/**
 * @param {any} e the app's entry @param {string} html the rendered page
 * @returns {{ kind: string, app: string, site: string }[]}
 */
export function proveLetter(e, html) {
  /** @type {{ kind: string, app: string, site: string }[]} */ const out = [];
  let page = pageTokens(letterHtml(html, e.title));
  const mine = blockTokens(e.blocks), heading = headingOf(html, e.title), paraAt = (/** @type {number} */ from) => { const i = page.findIndex((t, k) => k > from && t.brk >= STANZA); return i < 0 ? page.length : i; };
  if (heading && heading !== (e.heading || e.title)) out.push({ kind: 'heading', app: e.heading || e.title, site: heading });
  // One letter (Recompense) opens with a dream and its own header; the app keeps them as the letter's introduction.
  if (e.sectionIntro) {
    const at = page.findIndex((t, i) => i > 0 && t.brk === PARA && t.w === e.date);
    const told = blockTokens(e.sectionIntro), dream = page.slice(0, at), pairs = align(told, dream);
    headingsAs(e.sectionIntro, told, dream, pairs);
    for (const d of differences(told, dream, { pairs })) out.push({ kind: d.kind, app: d.app, site: d.site });
    page = page.slice(at);
  }
  // ── the header, line by line; a line for one reader and a question stand under it, each a paragraph of its own
  /** Each mark's number in the app and on the page. @type {Array<[string, string]>} */ const marks = [];
  if (e.date) {
    const app = headerLines(e, '⟦⟧').concat(e.preamble ? [fold(e.preamble)] : []);
    let end = paraAt(0);
    while (end < page.length && linesOf(page, end).length < app.length) end = paraAt(end);
    const site = linesOf(page, end);
    if (app.join('\n') !== site.join('\n')) out.push({ kind: 'header', app: app.join(' / '), site: site.join(' / ') });
    const numbers = ['from', 'spoken', 'forLine', 'noteLine'].flatMap((k) => (Array.isArray(e[k]) ? e[k] : [])).filter((/** @type {any} */ s) => s.t === 'fn');
    page.slice(0, end).filter((t) => t.fn !== undefined).forEach((t, i) => { if (numbers[i]) marks.push([String(numbers[i].v), /** @type {string} */ (t.fn)]); });
    page = page.slice(end);
  }
  // ── the text
  const pairs = align(mine, page);
  headingsAs(e.blocks, mine, page, pairs);
  for (const [x, y] of pairs) if (mine[x].fn !== undefined) marks.push([/** @type {string} */ (mine[x].fn), /** @type {string} */ (page[y].fn)]);
  for (const [x, y] of pairs) if (mine[x].brk >= STANZA && page[y].brk >= STANZA) page[y].brk = mine[x].brk;
  for (const d of differences(mine, page, { pairs })) out.push({ kind: d.kind, app: d.app, site: d.site });
  out.push(...setOtherwise(mine, page, pairs));
  // ── the notes, each mark's own
  const foot = pageNotes(html);
  for (const [number, n] of marks) {
    const f = (e.footnotes || {})[number];
    const site = /^r\d+$/.test(n) ? foot[+n.slice(1) - 1] : { text: '', url: n };
    if (site && site.url.startsWith('/')) site.url = SITE_URL.replace(/\/$/, '') + site.url;
    const want = !site ? '(none)' : site.text, own = correctedPassage(want), words = f && (e.nkjv || {})[f.ref];
    // (an edition stands in brackets in the app: "Amos 3:7 CJB"; or the link's address names it)
    const told = want.replace(/^(.* \d+:[\d-]+) ([A-Z]{3,4})$/, '$1 ($2)'), linked = site ? editionOf(site.url) : '', ref = !want && site ? refOfUrl(site.url) : told + (linked && !/\)$/.test(told) ? ' (' + linked + ')' : '');
    const ok = !!f && !!site && (f.type === 'scripture'
      ? f.ref === ref || (!!own && own.ref === f.ref && own.words === words) || sameNote(f, { type: 'note', text: want && ref }, words)
      : sameNote(f, { type: 'note', text: site.text, url: site.url, bare: !site.text }));
    if (!ok) out.push({ kind: 'note', app: number + ' ' + noteLine(f), site: want + (site && site.url ? ' > ' + site.url : '') });
  }
  return out;
}

/**
 * What a proof found that accepted.json does not name. A note's number is left out of the comparing: an edit moves it.
 * @param {{ kind: string, app: string, site: string }[]} found @param {{ same?: Array<{ kind: string, app: string, site: string }> } | undefined} accepted
 */
export const unnamed = (found, accepted) => found.filter((d) => !((accepted && accepted.same) || []).some((x) => x.kind === d.kind && x.app === (x.kind === 'note' ? d.app.replace(/^\d+ /, '') : d.app)));

/**
 * An entry of a compilation (Words To Live By, The Blessed) against its section of the page: its words, its lines, its marks and the
 * edition each opens. A reference is a mark in the app ({{ref:Matthew 4:4}}, drawn "(Matthew 4:4)" a space after the words;
 * {{nav:note:*}}, drawn as a footnote's star) and a numbered link on the page, set against the word before it. A number that opens two
 * passages is two marks in the app, a dot between them; a reference the page writes in words ("[Matthew 4:4]") is read as the mark it is here.
 * @param {any} e @param {string} html its section @returns {{ kind: string, app: string, site: string }[]}
 */
export function proveCompilationEntry(e, html) {
  const page = pageTokens(html), mine = citesAs(page, formatBTokens(e.paragraphs)), pairs = align(mine, page);
  // (a cite stands a space after its word, where the page's number has none)
  for (const [x, y] of pairs) if (mine[x].fn !== undefined && !/^note /.test(/** @type {string} */ (mine[x].fn)) && !page[y].brk) page[y].gap = true;
  /** @type {{ kind: string, app: string, site: string }[]} */ const out = [...differences(mine, page, { pairs }).map((d) => ({ kind: d.kind, app: d.app, site: d.site })), ...setOtherwise(mine, page, pairs)];
  for (const [x, y] of pairs) {
    const a = mine[x].brs, b = page[y].brs;                     // a stanza on both sides: with as many empty lines
    if (a && b && a !== b) out.push({ kind: 'break', app: a - 1 + ' empty before: ' + read(mine, x, x + 5), site: b - 1 + ' empty before: ' + read(page, y, y + 5) });
    const mark = mine[x].fn, to = page[y].fn;
    if (mark === undefined || !to || /^r/.test(to)) continue;
    if (mark.startsWith('note ')) {                             // a note of the entry's own: the letter or topic the page's number opens
      const f = (e.footnotes || {})[mark.slice(5)];
      if (!f || !sameNote(f, { type: 'note', url: to, bare: true })) out.push({ kind: 'note', app: f ? f.url : mark, site: to });
      continue;
    }
    const opens = mark.split('; ').map((r) => r + (e.versions && e.versions[r] ? ' (' + e.versions[r] + ')' : '')).join('; '), want = refsOfUrl(to);
    if (want !== plainRef(opens)) out.push({ kind: 'note', app: opens, site: want || to });
  }
  return out;
}

/**
 * The app's marks as the page has them: two with a dot between are one ("Psalm 40:7-8; Hebrews 10:7"), and one whose words stand on
 * the page is words. @param {Token[]} page @param {Token[]} mine @returns {Token[]}
 */
function citesAs(page, mine) {
  /** @type {Token[]} */ const out = [];
  const isCite = (/** @type {Token | undefined} */ t) => !!t && t.fn !== undefined && !t.fn.startsWith('note ');
  const written = new Set(page.map((t) => t.w).filter(Boolean));
  for (let i = 0; i < mine.length; i++) {
    const t = mine[i], last = out[out.length - 1];
    if (t.w === '·' && isCite(last) && isCite(mine[i + 1])) { last.fn += '; ' + mine[++i].fn; continue; }
    const words = isCite(t) ? /** @type {string} */ (t.fn).split(' ') : [], end = words[words.length - 1];
    const how = ['[' + words[0], words[0]].find((w) => written.has(w)), close = [end + ']', end + ':', end].find((w) => written.has(w));
    if (words.length && how && close) {
      const at = page.findIndex((p, k) => p.w === how && page[k + words.length - 1] && page[k + words.length - 1].w === close), on = page.slice(at, at + words.length);
      if (at >= 0) { on.forEach((p, k) => out.push({ ...p, gap: k ? p.gap : t.gap, brk: k ? p.brk : t.brk })); const colon = mine[i + 1]; if (close.endsWith(':') && colon && colon.w === ':') i++; continue; }
    }
    out.push({ ...t });
  }
  return out;
}

/** What proveCompilationEntry finds and accepted.json does not name. @param {any} e @param {string} html @param {any} accepted */
export const provedEntry = (e, html, accepted) => unnamed(proveCompilationEntry(e, html), accepted);

const plainRef = (/** @type {string} */ s) => s.replace(/^Psalms /, 'Psalm ').replace(/\s+/g, ' ').toLowerCase();

/** The edition an address on Bible Gateway names; '' for the NKJV or none. @param {string} url */
const editionOf = (url) => { const v = /[?&;]version=([A-Za-z0-9-]+)/.exec(url); return v && !/^NKJV$/i.test(v[1]) ? v[1].toUpperCase() : ''; };
/** "…/passage/?search=Matthew+4%3A4&version=NKJV" as "Matthew 4:4". @param {string} url */
export function refOfUrl(url) {
  const m = /[?&]search=([^&]+)/.exec(url) || /biblegateway\.com\/verse\/en\/([^?#]+)/.exec(url), v = editionOf(url);
  return m ? fold(decodeURIComponent(m[1].replace(/\+/g, ' '))) + (v ? ' (' + v + ')' : '') : '';
}
/** The passages an address opens, each with the edition, in one line for comparing. (One of the site's has a "#" typed before its name.) @param {string} url */
const refsOfUrl = (url) => { const v = editionOf(url); return refOfUrl(url).replace(/ \([A-Z0-9-]+\)$/, '').replace(/^#/, '').split(/; ?/).filter(Boolean).map((r) => plainRef(r + (v ? ' (' + v + ')' : ''))).join('; '); };
