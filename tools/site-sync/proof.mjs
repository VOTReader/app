/**
 * site-sync: the proof. A letter as the app draws it against the page as the website renders it, character for character.
 *
 * The witness is the site's own rendered HTML (tokens.mjs pageTokens), never the wikitext the converter read, so a
 * mistake in the converter shows here. Every difference is reported unless one of the house rules below names it, or it
 * stands in accepted.json with its reason. The house rules, all of them:
 *
 *   one-line     a single line break inside a paragraph is a space in the app; an empty line starts a new paragraph
 *   mark-gap     a footnote's mark carries no space before it (the pill's margin is the gap)
 *   verse-italic a poem's lines are drawn in italics
 *   closing      the last line ("Says The Lord, / The One who sees") may stand on one line
 *   header       the header's lines are fields; "And For ..." joins the line before it as ", and For ..."
 *   volume-two   Volume Two keeps its own older layout: a line of the page may start a paragraph, a paragraph after a poem may be
 *                its next stanza, and quotes may be straight or curly. Every other break is held to the page, and every style
 */
import { blockTokens, formatBTokens, headerLines, pageSections, pageTokens, PARA, STANZA, LINE } from './tokens.mjs';
import { align, differences, read } from './diff.mjs';
import { sameNote } from './carry.mjs';
import { decodeEntities, foldSpace } from './wikitext.mjs';
import { SITE_URL } from '../../app/src/main/assets/src/utils/site-link.js';

/** @typedef {import('./tokens.mjs').Token} Token */

const plainQuotes = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...');
const fold = (/** @type {string} */ s) => foldSpace(s).trim();
const sameTitle = (/** @type {string} */ a, /** @type {string} */ b) => plainQuotes(fold(a)).toLowerCase() === plainQuotes(fold(b)).toLowerCase();

/** The page's letter: its section's HTML, an "Addendum" section after it. @param {string} html @param {string} title */
export function letterHtml(html, title) {
  const s = pageSections(html), at = s.findIndex((x) => sameTitle(x.title, title));
  // (a heading may end in a mark the page's name cannot hold: "Shout His Name!"; one page has no heading at all)
  const bare = s[0].html.replace(/<[^>]*>/g, '').trim();
  const main = at >= 0 ? s[at] : bare ? s[0] : s[1];
  const add = s.find((x) => x.title === 'Addendum');
  return main.html + (add ? '<p></p>' + add.html : '');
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

const joinHeader = (/** @type {string} */ s) => fold(s.replace(/,? and For /gi, ' And For ').replace(/, And For /g, ' And For '));

/**
 * @param {any} e the app's entry @param {string} html the rendered page
 * @param {{ v2?: boolean }} [opt]
 * @returns {{ kind: string, app: string, site: string }[]}
 */
export function proveLetter(e, html, opt = {}) {
  /** @type {{ kind: string, app: string, site: string }[]} */ const out = [];
  let page = pageTokens(letterHtml(html, e.title));
  let mine = blockTokens(e.blocks);
  // One letter (Recompense) opens with a dream and its own header; the app keeps them as the letter's introduction.
  if (e.sectionIntro) {
    const at = page.findIndex((t, i) => i > 0 && t.brk === PARA && t.w === e.date);
    const dream = page.slice(0, at), told = blockTokens(e.sectionIntro.filter((/** @type {any} */ b) => b.type !== 'heading'));
    const from = dream.findIndex((t, i) => i > 0 && t.brk === PARA);
    for (const d of differences(told, dream.slice(from), { breaks: false, styles: false })) out.push({ kind: d.kind, app: d.app, site: d.site });
    page = page.slice(at);
  }
  // ── the header
  const lines = headerLines(e);
  if (e.date) {
    let end = page.findIndex((t, i) => i > 0 && t.brk >= STANZA);
    if (end < 0) end = page.length;
    let app = joinHeader(lines.join(' '));
    // Volume Two's question ("This question was asked of The Lord: ...") is a paragraph of its own on the page
    if (e.preamble) { const q = fold(e.preamble).split(' ').length; end += q; }
    const upTo = (/** @type {number} */ n) => joinHeader(read(page, 0, n).replace(/ [/¶] /g, ' ').replace(/⟦⟧/g, ''));
    let site = upTo(end);
    if (site !== app && e.noteLine) {                           // a line for one reader may stand under the header by itself
      const next = page.findIndex((t, i) => i > end && t.brk >= STANZA);
      if (next > 0 && upTo(next) === app) { end = next; site = app; }
    }
    const same = opt.v2 ? plainQuotes(app) === plainQuotes(site) : app === site;
    if (!same) out.push({ kind: 'header', app, site });
    page = page.slice(end);
    // a letter from Timothy carries its header as its first paragraph too
    const first = fold(read(mine, 0, mine.findIndex((t, i) => i > 0 && t.brk === PARA)).replace(/ [/¶] /g, ' ').replace(/⟦⟧/g, ''));
    if (first && joinHeader(first) === site) mine = mine.slice(mine.findIndex((t, i) => i > 0 && t.brk === PARA));
  }
  // ── the house rules, applied to the page's side
  const verse = new Set();
  e.blocks.forEach((/** @type {any} */ b, /** @type {number} */ bi) => { if (b.lines || b.type === 'closing' || b.type === 'closing-fn') verse.add(bi); });
  const pairs = align(mine, page);
  for (const [x, y] of pairs) {
    const s = mine[x], t = page[y], bi = s.fn !== undefined ? s.at.b : /** @type {any[]} */ (s.ats)[0].b, b = e.blocks[bi];
    if (opt.v2 && ((t.brk === LINE && s.brk === PARA) || (t.brk === PARA && s.brk === STANZA))) t.brk = s.brk;   // volume-two
    if (t.brk === LINE && !b.lines) t.brk = 0;                                      // one-line
    if (t.brk === STANZA && !b.lines) t.brk = PARA;
    if (b.type === 'closing' && t.brk === LINE) t.brk = 0;
    if (t.st && verse.has(bi)) t.st = t.st.replace(/t/g, 'i');                      // verse-italic, closing
  }
  for (const d of differences(mine, page, { pairs })) {
    if (opt.v2 && d.kind === 'words' && plainQuotes(d.app).replace(/\s/g, '') === plainQuotes(d.site).replace(/[\s]| [/¶] /g, '')) continue;
    out.push({ kind: d.kind, app: d.app, site: d.site });
  }
  // ── the notes, each mark's own
  const foot = pageNotes(html);
  for (const [x, y] of pairs) {
    if (mine[x].fn === undefined) continue;
    const f = (e.footnotes || {})[/** @type {string} */ (mine[x].fn)], n = /** @type {string} */ (page[y].fn);
    const site = /^r\d+$/.test(n) ? foot[+n.slice(1) - 1] : { text: '', url: n };
    if (site && site.url.startsWith('/')) site.url = SITE_URL.replace(/\/$/, '') + site.url;
    if (site) site.text = site.text.replace(/^(.* \d+:[\d-]+) ([A-Z]{3,4})$/, '$1 ($2)');
    const want = !site ? '(none)' : site.text;
    const ok = !!f && !!site && (f.type === 'scripture'
      ? (site.text ? site.text === f.ref || (f.ref.startsWith(site.text + ' (') && !/\)$/.test(site.text)) : refOfUrl(site.url) === f.ref)
      : sameNote(f, { type: 'note', text: site.text, url: site.url, bare: !site.text }, opt.v2));
    if (!ok && f && site && f.type === 'scripture' && sameNote(f, { type: 'note', text: site.text }, opt.v2, (e.nkjv || {})[f.ref])) continue;
    if (!ok) out.push({ kind: 'note', app: mine[x].fn + ' ' + noteLine(f), site: want + (site && site.url ? ' > ' + site.url : '') });
  }
  return out;
}

/**
 * What a proof found that accepted.json does not name. A note's number is left out of the comparing: an edit moves it.
 * @param {{ kind: string, app: string, site: string }[]} found @param {{ same?: Array<{ kind: string, app: string, site: string }> } | undefined} accepted
 */
export const unnamed = (found, accepted) => found.filter((d) => !((accepted && accepted.same) || []).some((x) => x.kind === d.kind && x.app === (x.kind === 'note' ? d.app.replace(/^\d+ /, '') : d.app)));

/**
 * An entry of a compilation (Words To Live By, The Blessed) against its section of the page. A reference is a mark in the
 * app ({{ref:Matthew 4:4}}, drawn "(Matthew 4:4)"; {{nav:note:*}}, drawn as a footnote's star) and a numbered link, a named
 * link or bracketed words on the page. A line, a stanza and the empty lines before it stand where the page has them.
 * @param {any} e @param {string} html its section @returns {{ kind: string, app: string, site: string }[]}
 */
export function proveCompilationEntry(e, html) {
  const mine = formatBTokens(e.paragraphs), page = pageTokens(html), pairs = align(mine, page);
  const out = differences(mine, page, { pairs }).map((d) => ({ kind: d.kind, app: d.app, site: d.site }));
  for (const [x, y] of pairs) {
    const a = mine[x].brs, b = page[y].brs;                     // a stanza on both sides: with as many empty lines
    if (a && b && a !== b) out.push({ kind: 'break', app: a - 1 + ' empty before: ' + read(mine, x, x + 5), site: b - 1 + ' empty before: ' + read(page, y, y + 5) });
    const mark = mine[x].fn, to = page[y].fn;
    if (mark === undefined || !to || /^r/.test(to)) continue;
    if (mark.startsWith('note ')) {                             // a note of the entry's own: the letter or topic the page's number opens
      const f = (e.footnotes || {})[mark.slice(5)];
      if (!f || f.url !== to) out.push({ kind: 'note', app: f ? f.url : mark, site: to });
      continue;
    }
    const want = refOfUrl(to);
    if (want && plainRef(want) !== plainRef(mark)) out.push({ kind: 'note', app: mark, site: want });
  }
  return out;
}

/** Where an entry's lines part and its section's do not, or the other way, but for what accepted.json names. @param {any} e @param {string} html @param {any} accepted */
export const provedLines = (e, html, accepted) => unnamed(proveCompilationEntry(e, html).filter((d) => d.kind === 'break'), accepted);

const plainRef = (/** @type {string} */ s) => s.replace(/^Psalms /, 'Psalm ').replace(/\s+/g, ' ').toLowerCase();

/** "…/passage/?search=Matthew+4%3A4&version=NKJV" as "Matthew 4:4". @param {string} url */
export function refOfUrl(url) {
  const m = /[?&]search=([^&]+)/.exec(url);
  if (!m) return '';
  const v = /[?&;]version=([A-Za-z0-9-]+)/.exec(url);
  return fold(decodeURIComponent(m[1].replace(/\+/g, ' '))) + (v && !/^NKJV$/i.test(v[1]) ? ' (' + v[1].toUpperCase() + ')' : '');
}
