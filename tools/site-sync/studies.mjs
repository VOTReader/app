/**
 * site-sync: the four Bible studies the website has as pages of their own, read into the app's chapters and held to the page.
 *
 *   pageChapters(study, text, link)   the page's wikitext as chapters: { id, title, blocks, notes }
 *   carryChapter(was, page, notes)    a chapter of the app with what the page says carried in, its references kept
 *   proveStudy(study, html)           every chapter as it is drawn against the page as the website renders it
 *   studyOdds(study, html, accepted)  what that finds and accepted.json does not name, in words (sync.mjs prove, and every run that brings one)
 *
 * A study is one page of the website and several of the app: a chapter begins at the heading that is its title and runs to the next
 * one's; a heading between is a `heading` block. Beside a letter's shapes (letter.mjs) a study's page has these:
 *   1. bold is told apart: upright is `bold`, italic is `bold-italic`;
 *   2. a list's row is a paragraph that begins "·  "; a rule across the page is the ornament "❖", a `heading` of level 3;
 *   3. a reference in the words ("(John 20:22 NKJV)") is tapped in the app: `{{ref:John 20:22}}` around the words of the page;
 *   4. the page numbers its notes from 1 to its end, through every chapter, and so does the app.
 * The two books ("More Than a Man", "The Lamb of God") have a PDF and no such page.
 */
import { parsePage, readBlocks, UnknownShape } from './wikitext.mjs';
import { blocksOf, linkRows, numberNotes } from './letter.mjs';
import { carryText } from './carry.mjs';
import { blockTokens, pageSections, pageTokens, STANZA } from './tokens.mjs';
import { align, differences } from './diff.mjs';
import { refOfUrl, unnamed } from './proof.mjs';
import { SHORT_LINKS, SEARCHES } from './study-links.mjs';

/** The studies, each with its page's name on the website. */
export const STUDY_PAGES = {
  'state-of-the-dead': 'The State of the Dead and The Fate of the Wicked: The False Doctrine of Hell and Eternal Torment Exposed',
  'grace-and-the-law': 'Grace AND The Law (Bible/Letter Study)',
  'trinity-exposed': 'The False Doctrine of “The Trinity” Exposed - The Holy Spirit is Not a Person',
  purity: 'Purity - Bible/Letter Study',
};
/** What stands under a study's text: links, recordings and the way to the next. */
const FOOT = /^(?:Additional Links|Audio Recordings|Videos|Navigation)$/;
const ORNAMENT = '❖';

const plain = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
/** Where an address of a link shortener leads. @param {string} url */
export const longOf = (url) => /** @type {Record<string, string>} */ (SHORT_LINKS)[url] || url;

/**
 * The page's sections as the chapters they stand in: each chapter's own, its title's first or, in the first chapter, after what the page
 * begins with.
 * @template {{ title: string }} S @param {any} study @param {S[]} sections @returns {S[][]}
 */
function chapterSections(study, sections) {
  const end = sections.findIndex((s) => FOOT.test(s.title)), all = sections.slice(0, end < 0 ? sections.length : end);
  const at = study.chapters.map((/** @type {any} */ c) => all.findIndex((s) => plain(s.title) === plain(c.title)));
  at.forEach((/** @type {number} */ x, /** @type {number} */ i) => { if (x < 0 || (i && x <= at[i - 1])) throw new UnknownShape('a chapter whose heading is not on the page', study.chapters[i].title); });
  return at.map((/** @type {number} */ x, /** @type {number} */ i) => all.slice(i ? x : 0, i + 1 < at.length ? at[i + 1] : all.length));
}
/** Does the chapter print its own title as a heading over its first words? @param {any} c */
const printsTitle = (c) => !!c.blocks[0] && c.blocks[0].type === 'heading' && plain(c.blocks[0].text) === plain(c.title);
/** The headings of a chapter's sections that are blocks in it: all but its own title over its first words. @param {any} c @param {{ title: string }[]} sections @param {number} k */
const isBlock = (c, sections, k) => !!sections[k].title && (k > 0 || plain(sections[k].title) !== plain(c.title) || printsTitle(c));

/** A study's own tags as the letters' reader knows them. @param {string} body */
const asLetters = (body) => body.replace(/<html5media>[\s\S]*?<\/html5media>/g, '').replace(/<\/?(?:ul|blockquote|sup)>/g, '')
  .replace(/<li>/g, '<p>·  ').replace(/<\/li>/g, '</p>').replace(/^-{4,}[ \t]*$/gm, '<p>' + ORNAMENT + '</p>');
/** @param {any} b */
const asStudys = (b) => {
  const only = b.type === 'para' && b.segments.length === 1 ? b.segments[0].v : '';
  if (only === ORNAMENT) return { type: 'heading', level: 3, text: ORNAMENT };
  if (b.type === 'para' && b.segments[0].t === 'text' && /^· /.test(b.segments[0].v)) return { ...b, segments: [{ ...b.segments[0], v: b.segments[0].v.replace(/^· */, '·  ') }, ...b.segments.slice(1)] };
  return b.type === 'closing' ? { type: 'poetry', lines: [[{ t: 'italic', v: b.text }]] } : b;
};

/**
 * A study's page as the app's chapters. `notes[n]` is where the page's note n leads.
 * @param {any} study the app's @param {string} text the page's wikitext @param {(url: string) => any} link an address, as the letter of the app that has its page
 * @returns {{ chapters: Array<{ id: string, title: string, blocks: any[] }>, notes: Record<string, string>, foot: Record<string, Array<{ url: string, label: string }>> }}
 */
export function pageChapters(study, text, link) {
  const { sections } = parsePage(text), rows = sections.map((s) => ({ title: s.heading, level: s.level, body: s.body }));
  const read = chapterSections(study, rows).map((ss, i) => ss.map((s, k) => {
    const paras = readBlocks(asLetters(s.body), { inline: true }).blocks.filter((p) => p.lines.some((l) => l.length));
    for (const p of paras) for (const l of p.lines) for (const r of l) if (r.b && !r.i) /** @type {any} */ (r).upright = true;
    return { head: isBlock(study.chapters[i], ss, k) ? [{ type: 'heading', level: s.level > 1 ? 2 : 1, text: s.title }] : [], paras };
  }));
  const found = numberNotes(read.flat().flatMap((s) => s.paras), []);
  return {
    chapters: read.map((ss, i) => ({ id: study.chapters[i].id, title: rows.find((s) => plain(s.title) === plain(study.chapters[i].title))?.title || '', blocks: ss.flatMap((s) => [...s.head, ...blocksOf(s.paras, link).map(asStudys)]) })),
    notes: Object.fromEntries(found.map((n, i) => [String(i + 1), longOf(n.href || '')])),
    foot: Object.fromEntries(rows.filter((s) => FOOT.test(s.title)).map((s) => [s.title, linkRows(s.body.replace(/\{\{[\s\S]*?\}\}|<\/?html5media>/g, ''))])),
  };
}

const REF = /\{\{ref:([^}]+)\}\}/g;
/** The links to letters in the blocks: their words, and what they open. @param {any[]} blocks @returns {string[]} */
const linksIn = (blocks) => blocks.flatMap((b) => b.segments || (b.lines || []).flat()).filter((/** @type {any} */ s) => s.t === 'letter-link').map((/** @type {any} */ s) => s.label.trim() + ' > ' + s.link.letterTitle);
/** Every run of a block. @param {any} b @returns {any[]} */
const runsOf = (b) => (b.segments || (b.lines || []).flat()).filter((/** @type {any} */ s) => typeof s.v === 'string');
/** The blocks with each `{{ref:…}}` as its bare words. @param {any[]} blocks @returns {any[]} */
export function withoutRefs(blocks) {
  const out = JSON.parse(JSON.stringify(blocks));
  for (const b of out) { for (const s of runsOf(b)) s.v = s.v.replace(REF, (/** @type {string} */ _m, /** @type {string} */ r) => r.trim()); if (b.type === 'heading') b.text = b.text.replace(REF, (/** @type {string} */ _m, /** @type {string} */ r) => r.trim()); }
  return out;
}
/** Where each reference stands in the blocks without them: its words, and the place of its first character. @param {any[]} blocks */
function refsIn(blocks) {
  /** @type {Array<{ ref: string, b: number, l: number, s: number, k: number }>} */ const out = [];
  blocks.forEach((b, bi) => (b.lines || [b.segments || []]).forEach((/** @type {any[]} */ segs, /** @type {number} */ l) => segs.forEach((s, si) => {
    if (typeof s.v !== 'string') return;
    let gone = 0;
    for (const m of s.v.matchAll(REF)) { const ref = m[1].trim(); out.push({ ref, b: bi, l, s: si, k: m.index - gone }); gone += m[0].length - ref.length; }
  })));
  return out;
}

/**
 * The references of the app's words put around the same words of `now`: each stands where the words it stood on stand now. A heading has none.
 * The edition of a passage stands in brackets in the app ("2 Peter 1:20-21 (CJB)"), whatever the page has around it.
 * @param {any[]} was with its references @param {any[]} now without @returns {any[]}
 */
export function putRefs(was, now) {
  const bare = withoutRefs(was), a = blockTokens(bare), c = blockTokens(now), to = new Map(align(a, c)), out = JSON.parse(JSON.stringify(now));
  /** @type {Map<string, number>} a run's place -> the character its last reference ended at */ const done = new Map();
  /** @type {Array<{ seg: any, k: number, ref: string, said: string }>} */ const puts = [];
  let after = 0;
  const at = (/** @type {any} */ p, /** @type {any} */ q) => p && p.b === q.b && p.l === q.l && p.s === q.s;
  for (const r of refsIn(was)) {
    const x = a.findIndex((t, i) => i >= 0 && !!t.ats && t.ats.some((p) => at(p, r) && p.k === r.k)), i = /** @type {any[]} */ (a[x].ats).findIndex((p) => at(p, r) && p.k === r.k);
    const y = to.get(x);
    /** @type {any} */ let place = y === undefined ? null : /** @type {any[]} */ (c[y].ats)[i];
    let said = r.ref;
    const holds = (/** @type {any} */ p) => { const v = (out[p.b].segments || out[p.b].lines[p.l])[p.s].v; said = [r.ref, r.ref.replace(/ \(([A-Z]+)\)$/, ' $1')].find((w) => typeof v === 'string' && v.startsWith(w, p.k)) || ''; return !!said; };
    if (!place || !holds(place)) {                              // the word it began was changed ("( Genesis 15:2 )"): the next place that holds its words
      place = null;
      for (let j = after; j < c.length && !place; j++) for (const p of c[j].ats || []) if (!p.link && p.s !== undefined && holds(p) && (done.get(p.b + ':' + p.l + ':' + p.s) || 0) <= p.k) { place = p; after = j; break; }
      if (!place) throw new UnknownShape('a reference of the app that is not on the page', r.ref);
    } else after = /** @type {number} */ (y);
    done.set(place.b + ':' + place.l + ':' + place.s, place.k + said.length);
    puts.push({ seg: (out[place.b].segments || out[place.b].lines[place.l])[place.s], k: place.k, ref: r.ref, said });
  }
  for (const p of puts.reverse()) p.seg.v = p.seg.v.slice(0, p.k) + '{{ref:' + p.ref + '}}' + p.seg.v.slice(p.k + p.said.length);
  return out;
}

/**
 * A chapter with the page's words, emphasis, breaks and marks. A note the app has goes with its mark under the page's number; `fresh` gives
 * the notes it lacks, by that number.
 * @param {any} was @param {any[]} page the page's blocks of it @param {Record<string, any>} [fresh]
 */
export function carryChapter(was, page, fresh = {}) {
  /** @type {Array<{ kind: string, app: string, site: string }>} */ const changes = [];
  const { blocks, marks } = carryText(withoutRefs(was.blocks), page, (d) => { changes.push({ kind: d.kind, app: d.app, site: d.site }); return false; }, true);
  const entry = { ...was, blocks: putRefs(was.blocks, blocks || withoutRefs(was.blocks)) }, has = linksIn(entry.blocks);
  for (const l of linksIn(page)) if (!has.includes(l)) throw new UnknownShape('a link of the page that is only words in the app', l + ' in ' + was.id);
  /** @type {Record<string, any>} */ const notes = {};
  for (const m of marks) {
    const note = fresh[m.theirs] || (m.mine === undefined ? null : was.footnotes[m.mine]);
    if (!note) throw new UnknownShape('a note the app does not have', 'note ' + m.theirs + ' of ' + was.id);
    notes[m.theirs] = note;
  }
  entry.footnotes = notes;
  return { entry, changes };
}

/* ── The proof ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** A study's rendered page as its words are read: a list item's dot, a rule as the ornament, no player. @param {string} html */
export const listed = (html) => html.replace(/<li>/g, '<li>· ').replace(/<hr\s*\/?>/g, '<p>' + ORNAMENT + '</p>').replace(/<audio[\s\S]*?<\/audio>|<video[\s\S]*?<\/video>|<script[\s\S]*?<\/script>/g, '');
const bookOf = (/** @type {string} */ s) => s.trim().split(/[-\s]+/).map((w) => (w[0] || '').toUpperCase() + w.slice(1)).join(' ');
/** A verse that follows a passage after a comma, written in full as the app writes it: "Ezekiel 18:4, 20" > "Ezekiel 18:4, Ezekiel 18:20". @param {string} refs */
const whole = (refs) => {
  const [, list, edition] = /^(.*?)((?: \([A-Z0-9-]+\))?)$/.exec(refs) || ['', refs, ''];
  let chapter = '';
  return list.split(', ').map((r) => { const c = /^(.+ \d+:)\d/.exec(r); if (c) { chapter = c[1]; return r; } return chapter && /^\d+(?:-\d+)?$/.test(r) ? chapter + r : r; }).join(', ') + edition;
};
/** The passages an address opens, as the app writes them, whatever site it is on; '' when it opens none. @param {string} url */
export function passageOf(url) {
  if (url in SEARCHES) return /** @type {Record<string, string>} */ (SEARCHES)[url];
  const long = longOf(url), m = /biblestudytools\.com\/(?:([a-z]{2,4})\/)?(?:(?:[a-z0-9-]+\/)?passage\/\?q=([^&]+)|([a-z0-9-]+)\/(\d+)-([\d-]+?)(?:-compare)?\.html)/i.exec(long);
  if (!m) return whole(refOfUrl(long).replace(/;/g, ','));
  const edition = !m[1] || /^nkjv$/i.test(m[1]) ? '' : ' (' + m[1].toUpperCase().replace(/^NAS$/, 'NASB') + ')';
  const refs = m[2] ? decodeURIComponent(m[2].replace(/\+/g, ' ')).split(';').map((r) => { const k = r.lastIndexOf(' '); return bookOf(r.slice(0, k)) + ' ' + r.slice(k + 1); }) : [bookOf(m[3]) + ' ' + m[4] + ':' + m[5]];
  return refs.join(', ') + edition;
}

/**
 * Every chapter of a study against the page: words, emphasis, breaks, marks, and where each note leads.
 * @param {any} study the app's @param {string} html the page as the website renders it
 * @returns {Array<{ id: string, kind: string, app: string, site: string }>}
 */
export function proveStudy(study, html) {
  /** @type {Array<{ id: string, kind: string, app: string, site: string }>} */ const out = [];
  const sections = pageSections(html).filter((s, i) => i > 0);
  let number = 0;
  chapterSections(study, sections).forEach((ss, i) => {
    const c = study.chapters[i], own = ss.find((s) => plain(s.title) === plain(c.title));
    if (!own || own.title !== c.title) out.push({ id: c.id, kind: 'heading', app: c.title, site: own ? own.title : '(none)' });
    const page = ss.flatMap((s, k) => [...(isBlock(c, ss, k) ? pageTokens('<p>' + s.title.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>') : []), ...pageTokens(listed(s.html), { upright: true })]);
    const blocks = withoutRefs(c.blocks), mine = blockTokens(blocks), pairs = align(mine, page);
    for (const t of page) if (t.w === ORNAMENT) t.st = 'b';
    for (const [x, y] of pairs) {
      if (mine[x].ats && blocks[/** @type {any[]} */ (mine[x].ats)[0].b].type === 'heading') { mine[x].st = page[y].st; mine[x].sz = page[y].sz; }
      if (mine[x].brk >= STANZA && page[y].brk >= STANZA) page[y].brk = mine[x].brk;                                         // drawn the same (proof.mjs)
    }
    for (const d of differences(mine, page, { pairs })) out.push({ id: c.id, kind: d.kind, app: d.app, site: d.site });
    const order = new Map(page.filter((t) => t.fn !== undefined).map((t) => [t, ++number]));
    const used = new Set();
    for (const [x, y] of pairs) {
      const n = mine[x].fn, to = page[y].fn;
      if (n === undefined || to === undefined) continue;
      used.add(n);
      if (n !== String(order.get(page[y]))) out.push({ id: c.id, kind: 'mark', app: 'note ' + n, site: 'note ' + order.get(page[y]) });
      const f = (c.footnotes || {})[n], want = passageOf(to), long = longOf(to);
      const ok = !!f && (f.type === 'scripture' ? f.ref.replace(/^Psalms /, 'Psalm ') === want.replace(/^Psalms /, 'Psalm ') : (f.url || '').replace(/^https?:/, '') === long.replace(/^https?:/, ''));
      if (!ok) out.push({ id: c.id, kind: 'note', app: n + ' ' + (f ? f.ref || f.text + ' > ' + f.url : '(none)'), site: want || long });
    }
    for (const n of Object.keys(c.footnotes || {})) if (!used.has(n)) out.push({ id: c.id, kind: 'note', app: n + ' has no mark', site: '(none)' });
  });
  return out;
}

/**
 * What a study says that its page does not, a line for each, but for what accepted.json names (under the page's name); nothing for a study
 * that is no page of words.
 * @param {any} study the app's @param {string} html its page as rendered @param {Record<string, any>} accepted @returns {string[]}
 */
export function studyOdds(study, html, accepted) {
  const page = /** @type {Record<string, string>} */ (STUDY_PAGES)[study.id];
  if (!page) return [];
  return unnamed(proveStudy(study, html), accepted[page]).map((/** @type {any} */ d) => '“' + study.title + '” (' + d.id + ') does not agree with its page, ' + d.kind + ': the app has [' + d.app + '], the site [' + d.site + ']');
}
