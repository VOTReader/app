/**
 * site-sync: a letter's page, as the entry the app keeps (Format A, docs/DATA-FORMATS.md).
 *
 * What the app keeps is what the page shows, in these shapes and no others:
 *   1. a line break inside a paragraph is one line break in its text ("\n"); an empty line starts a new paragraph;
 *   2. white space folds to one space, a no-break space is a space;
 *   3. the header's lines are fields: date, from, spoken, forLine, noteLine, metaAddendum; a line that goes on in the next has a "\n" there;
 *   4. a link with no words ("[1]" on the page) is a footnote, numbered with the others in reading order;
 *   5. words underlined, smaller or larger than the text are segments of their own (`u`, `size`); a poem whose lines are not all
 *      italic is `upright`;
 *   6. the heading over the text is `heading` where it is not the page's name; an "Addendum" section is a heading block and its
 *      paragraphs; a second recording of a kind goes to `recordings`, by the site's own name for it.
 * Anything the page holds that these do not cover is an UnknownShape, never a guess.
 */
import { parsePage, readBlocks, lineText, foldSpace, tidyLine, UnknownShape } from './wikitext.mjs';
import { segmentRenderText } from '../../app/src/main/assets/src/utils/segment-dom-text.js';
import { correctedPassage } from './scripture.mjs';
import { SITE_URL, wikiPath, wikiAnchor } from '../../app/src/main/assets/src/utils/site-link.js';

/** @typedef {import('./wikitext.mjs').Run} Run */
/** @typedef {import('./wikitext.mjs').Block} Block */
/** @typedef {{ t: string, v?: string, [k: string]: any }} Segment */

const OWN_HEADER = /^\d{1,2}\/\d{1,2}\/\d{2} From (?:The Lord|YahuShua)/;
const DATE = /^(\d{1,2}\/\d{1,2}\/\d{2}|(?:19|20)\d\d)(?=\s|$)/;

/** A title's id, as the letters' ids were made. @param {string} title */
export function slugOf(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** A letter's bold is always bold italic; a study's page tells the two apart (`upright`, studies.mjs). @param {Run & { upright?: boolean }} r */
const styleOf = (r) => (r.b ? (r.upright ? 'bold' : 'bold-italic') : r.i ? 'italic' : 'text');

/**
 * One run of lines as segments: style changes and footnote marks cut it, a line break is "\n" in the text it stands in,
 * and at a seam in front of the words that begin the line.
 * The text is trimmed at a seam, because the reader's own rule (segmentRenderText) puts one space between two styles;
 * where that rule would leave out a space the page has, the earlier segment keeps it. So does the one before a footnote's mark.
 * A link to another letter keeps being one (`letter-link`, drawn as its label).
 * @param {Run[][]} lines @param {(url: string) => any} [link] @returns {Segment[]}
 */
export function segmentsOf(lines, link) {
  /** @type {Array<{ t: string, v: string, gap: '' | ' ' | '\n', link?: any, u?: true, size?: string }>} gap: what stood before it, nothing, white space or a line's end */ const out = [];
  /** @type {'' | ' ' | '\n'} */ let space = '';
  lines.forEach((l, k) => {
    if (k) space = '\n';
    for (const r of l) {
      if (r.ref) {
        if (space === ' ' && out.length && out[out.length - 1].t === 'fn') out.push({ t: 'text', v: ' ', gap: '' });      // "[1] [2]"
        out.push({ t: 'fn', v: String(r.ref), gap: space });
        space = '';
        continue;
      }
      const text = foldSpace(r.text || '');
      if (!text.trim()) { space = space || (text ? ' ' : ''); continue; }
      const t = styleOf(r), last = out[out.length - 1], how = { ...(r.u ? { u: /** @type {true} */ (true) } : {}), ...(r.size ? { size: r.size } : {}) };
      const gap = space || (/^ /.test(text) ? ' ' : ''), to = r.href && link ? link(r.href) : null;
      if (to) out.push({ t: 'letter-link', v: text.trim(), gap, link: to, ...how });
      else if (last && last.t === t && last.u === how.u && last.size === how.size) last.v += gap + text.trim();
      else out.push({ t, v: text.trim(), gap, ...how });
      space = / $/.test(text) ? ' ' : '';
    }
  });
  /** @type {Segment[]} */ const segs = out.map(({ t, v, link: to, gap: _gap, ...how }) => (to ? { t, label: v, link: to, ...how } : { t, v, ...how }));
  for (let i = 1; i < out.length; i++) {
    if (out[i].gap === '\n') {                                   // the line's own words begin it; a mark's or a link's line, the words before it end
      if (out[i].t !== 'fn' && !out[i].link) segs[i].v = '\n' + segs[i].v;
      else if (out[i - 1].t !== 'fn' && !out[i - 1].link) segs[i - 1].v += '\n';
      else throw new UnknownShape('a line break between two marks or links', out[i].v);
      continue;
    }
    if (out[i].t === 'fn') { if (out[i].gap && out[i - 1].t !== 'fn' && out[i - 1].v !== ' ') { if (out[i - 1].link) segs[i - 1].label += ' '; else segs[i - 1].v += ' '; } continue; }
    // after a mark the renderer spaces a word; anything else ("there[1] - darkness") keeps the page's own space
    if (out[i - 1].t === 'fn') { if (out[i].gap && !out[i].link && !segmentRenderText(segs, i).startsWith(' ')) segs[i].v = ' ' + segs[i].v; continue; }
    if (out[i].link) { if (out[i].gap) segs[i - 1].v += ' '; continue; }            // a link is drawn as it is: the words beside it keep the space
    if (out[i - 1].link) { if (out[i].gap) segs[i].v = ' ' + segs[i].v; continue; }
    const drawn = segmentRenderText(segs, i).startsWith(' ');
    if (out[i].gap && !drawn) segs[i - 1].v += ' ';
    else if (!out[i].gap && drawn) throw new UnknownShape('a word cut in two by a style', out[i - 1].v.slice(-20) + '|' + out[i].v.slice(0, 20));
  }
  return segs;
}

/** The printed words of a run of segments, marks out. @param {Segment[]} segs */
const segText = (segs) => foldSpace(segs.filter((s) => s.t !== 'fn').map((_s, i, run) => segmentRenderText(run, i)).join('')).trim();

/** Lines cut into groups at empty ones. @param {Run[][]} lines */
function groupsOf(lines) {
  /** @type {Run[][][]} */ const out = [];
  let open = false;
  for (const l of lines) {
    if (!l.length) { open = false; continue; }
    if (!open) { out.push([]); open = true; }
    out[out.length - 1].push(l);
  }
  return out;
}

/** Not all of a poem's words are italic on the page. @param {Segment[][]} lines */
export const isUpright = (lines) => lines.some((l) => l.some((s) => s.t === 'text' && !!s.v && s.v.trim() !== ''));

/** "Says The Lord." standing alone, in italics, is the letter's closing line. */
const CLOSING = /^(Thus )?[Ss]ays (The|YahuShua|YAHUWAH)\b/;

/**
 * The body's paragraphs as blocks.
 * @param {Block[]} paras @param {(url: string) => any} [link]
 */
export function blocksOf(paras, link) {
  /** @type {any[]} */ const out = [];
  for (const p of paras) {
    const groups = groupsOf(p.lines);
    if (!groups.length) continue;
    if (p.align === 'center') {
      const segs = groups.length === 1 && groups[0].length === 1 && CLOSING.test(lineText(groups[0][0])) ? segmentsOf(groups[0], link) : [];
      if (segs.length && segs.every((s) => s.t === 'fn' || (s.t === 'italic' && !s.u && !s.size))) {
        if (segs.some((s) => s.t === 'fn')) out.push({ type: 'closing-fn', segments: segs });
        else out.push({ type: 'closing', text: segText(segs) });
        continue;
      }
      /** @type {Segment[][]} */ const lines = [];
      groups.forEach((g, gi) => {
        if (gi) lines.push([{ t: 'stanza-break' }]);
        g.forEach((l) => lines.push(segmentsOf([l], link)));
      });
      out.push({ type: 'poetry', ...(isUpright(lines) ? { upright: true } : {}), lines });
      continue;
    }
    for (const g of groups) out.push({ type: 'para', segments: segmentsOf(g, link) });
  }
  return out;
}

/** A header line as the app keeps it: plain words, or segments when a note's mark or a letter's link stands in it.
 * @param {Run[]} runs @param {{ link: (url: string) => any }} ctx */
function headerValue(runs, ctx) {
  if (!runs.some((r) => r.ref || r.href)) return lineText(runs);
  /** @type {Segment[]} */ const out = [];
  for (const r of runs) {
    if (r.ref) { out.push({ t: 'fn', v: String(r.ref) }); continue; }
    const link = r.href ? ctx.link(r.href) : null, last = out[out.length - 1];
    if (link) out.push({ t: 'letter-link', label: r.text, link });
    else if (last && last.t === 'text') last.v += r.text || '';
    else out.push({ t: 'text', v: r.text || '' });
  }
  return out;
}

/** A header value and the line it goes on in. @param {any} a @param {any} b */
function nextLine(a, b) {
  if (typeof a === 'string' && typeof b === 'string') return a + '\n' + b;
  const segs = (/** @type {any} */ v) => (typeof v === 'string' ? [{ t: 'text', v }] : v), [first, ...rest] = segs(b);
  return [...segs(a), ...(first.t === 'text' ? [{ ...first, v: '\n' + first.v }] : [{ t: 'text', v: '\n' }, first]), ...rest];
}

/**
 * The header paragraph's lines as fields.
 * @param {Block} p @param {{ link: (url: string) => any }} ctx
 */
export function headerOf(p, ctx) {
  const lines = p.lines.filter((l) => l.length).map((l) => ({ text: lineText(l), runs: l }));
  /** @type {Record<string, any>} */ const h = { date: '', from: '', spoken: '', forLine: '' };
  if (!lines.length) throw new UnknownShape('an empty header');
  const m = DATE.exec(lines[0].text);
  if (!m) throw new UnknownShape('a header with no date', lines[0].text);
  h.date = m[1];
  const mark = lines[0].runs.filter((r) => r.ref).map((r) => ({ t: 'fn', v: String(r.ref) }));
  const from = lines[0].text.slice(m[0].length).trim();
  h.from = mark.length ? [{ t: 'text', v: from }, ...mark] : from;
  /** Which field the last line went to: a line that carries on is its next. @type {string} */ let last = from ? 'from' : 'date';
  for (const { text, runs } of lines.slice(1)) {
    const put = (/** @type {string} */ k, /** @type {any} */ v) => {
      if (h[k]) throw new UnknownShape('a second "' + k + '" line in the header', text);
      h[k] = v; last = k;
    };
    const on = (/** @type {string} */ k) => { h[k] = nextLine(h[k], headerValue(runs, ctx)); };
    const addendum = /^Addendum to (?=[“"])/.exec(text);
    if (/^From /.test(text) && !h.from) put('from', headerValue(runs, ctx));
    else if (/^The Word of The Lord /.test(text) || /^(?:A Parable Given to|The Interpretation of) /.test(text)) put('spoken', headerValue(runs, ctx));
    else if (/^And [Ff]or /.test(text) && h.forLine) { on('forLine'); last = 'forLine'; }
    else if (last === 'noteOpen') { on('noteLine'); last = /\)$/.test(text) ? 'noteLine' : 'noteOpen'; }
    else if (addendum) {
      put('metaAddendum', text.slice(addendum[0].length));
      const l = runs.find((r) => r.href), link = l && ctx.link(/** @type {string} */ (l.href));
      if (link) h.metaAddendumLink = link; else if (l) h.metaAddendumUrl = l.href;
    } else if (/^\(/.test(text) || /^An addendum to /.test(text)) { put('noteLine', headerValue(runs, ctx)); if (/^\(/.test(text) && !/\)$/.test(text)) last = 'noteOpen'; }
    else if (/^For /.test(text) && !h.forLine) put('forLine', headerValue(runs, ctx));
    else if (/^For /.test(text) && h.forLine) put('noteLine', headerValue(runs, ctx));
    else if (last === 'forLine') on('forLine');
    else throw new UnknownShape('a header line this tool does not know', text);
  }
  return h;
}

/** A header typed in one paragraph with the body: cut at its first empty line. One line alone under it, saying who the
 * letter is for, is still the header's. @param {Block} p @returns {Block[]} */
function cutHeader(p) {
  const at = p.lines.findIndex((l) => l.length), end = p.lines.findIndex((l, i) => i > at && !l.length);
  const rest = end < 0 ? [] : p.lines.slice(end).filter((l) => l.length);
  if (!rest.length || (rest.length === 1 && /^(?:For |\()/.test(lineText(rest[0])))) return [p];
  return [{ ...p, lines: p.lines.slice(0, end) }, { ...p, lines: p.lines.slice(end) }];
}

/** The label-less links of a section, turned into marks, and every mark renumbered in reading order.
 * @param {Block[]} blocks @param {Array<{ body: string, name: string | null }>} refs */
export function numberNotes(blocks, refs) {
  /** @type {Array<{ body?: string, href?: string }>} */ const notes = [];
  /** @type {Map<number, number>} */ const seen = new Map();
  for (const b of blocks) for (const l of b.lines) for (const r of l) {
    if (!r.ref) continue;
    if (r.href) { notes.push({ href: r.href }); r.ref = notes.length; delete r.href; continue; }
    if (!seen.has(r.ref)) { notes.push({ body: refs[r.ref - 1].body }); seen.set(r.ref, notes.length); }
    r.ref = /** @type {number} */ (seen.get(r.ref));
  }
  return notes;
}

/** `* [url label]` rows of a section. @param {string | undefined} body @returns {Array<{ url: string, label: string }>} */
export function linkRows(body) {
  if (!body) return [];
  const { blocks } = readBlocks(body.replace(/^\s*\*+/gm, '<br />'), { inline: true });
  /** @type {Array<{ url: string, label: string }>} */ const out = [];
  for (const b of blocks) for (const l of b.lines) {
    for (const r of tidyLine(l)) if (r.href) out.push({ url: r.href, label: (r.text || '').trim() });
  }
  return out;
}

/** The parts of a letter's page; `heading` is '' on a page that has none. @param {string} title @param {string} wikitext */
export function readLetterPage(title, wikitext) {
  const { intro, sections } = parsePage(wikitext);
  const above = intro.replace(/<br\s*\/?>|__[A-Z]+__/g, '').trim();
  /** @type {Record<string, string>} */ const named = {};
  const take = (/** @type {typeof sections} */ rest) => {
    for (const s of rest) {
      if (s.level !== 2 || s.heading in named) throw new UnknownShape('a heading this tool does not expect', s.heading);
      named[s.heading] = s.body;
    }
  };
  if (above) {                                                  // one page was typed without its title heading
    if (!/^<p/.test(above)) throw new UnknownShape('words above the title', above);
    take(sections);
    return { heading: '', body: intro, named };
  }
  if (!sections.length) throw new UnknownShape('a page with no title heading', wikitext.slice(0, 120));
  take(sections.slice(1));
  return { heading: sections[0].heading, body: sections[0].body, named };
}

const KNOWN_SECTIONS = new Set(['Addendum', 'Also Read', 'Related Topics', 'More Related Topics', 'Bible Studies', 'Bible/Letter Study',
  'Audio', 'Videos', 'Navigation']);
const CHANNEL = /youtube\.com\/(user|channel|c)\//i;
const SEARCH = /google\.com\/search\?q=site%3Athevolumesoftruth\.com\+%22(.+?)%22/i;
const VERSION = /[?&;]version=([A-Za-z0-9-]+)/;
const BOOK = '(?:[1-3] )?[A-Z][a-z]+(?: of [A-Z][a-z]+)?', VERSES = '\\d+:\\d+(?:-\\d+)?(?:, ?\\d+(?:-\\d+)?(?!\\d*:))*';
/** "Luke 12:48", "1 John 4:7-8, 16", "Joel 2:28, Acts 2:17", "Psalm 113:7 (ASV)" */
const REF = new RegExp('^' + BOOK + ' ' + VERSES + '(?:[,;] ?(?:' + BOOK + ' )?' + VERSES + ')*(?: \\([A-Za-z0-9 &]+\\))?$');

/** An address as the site's own links write it: a [[Page]] link is a page of the site. @param {string} url */
const addressOf = (url) => {
  if (!url.startsWith('wiki:')) return url;
  const [page, anchor] = url.slice(5).split('#');
  return SITE_URL + wikiPath(page) + (anchor ? '#' + wikiAnchor(anchor) : '');
};

/**
 * One of the page's notes as the app keeps it: a scripture reference, or words with a link. Not kept, for the caller: `bare`, the page
 * prints only a number and the words are ours; `words`, the page gives the passage itself.
 * @param {{ body?: string, href?: string }} note
 * @param {{ link: (url: string) => any }} ctx
 */
export function noteOf(note, ctx) {
  if (note.href) {
    const m = /biblegateway\.com\/passage\/?\?search=([^&]+)/i.exec(note.href);
    if (!m) {                                                   // the page prints only a number: the app names the page it opens
      const link = ctx.link(note.href), title = link ? link.letterTitle : pageNameOf(note.href), asked = SEARCH.exec(note.href);
      return { type: 'note', text: asked ? 'Search The Volumes of Truth for "' + decodeURIComponent(asked[1].replace(/\+/g, ' ')) + '"' : 'See: "' + title + '"', bare: true, url: note.href, ...(link ? { link } : {}) };
    }
    const v = VERSION.exec(note.href);
    return { type: 'scripture', ref: decodeURIComponent(m[1].replace(/\+/g, ' ')).trim() + (v && !/^NKJV$/i.test(v[1]) ? ' (' + v[1].toUpperCase() + ')' : '') };
  }
  const runs = readBlocks(note.body || '', { inline: true }).blocks.flatMap((b) => b.lines).flatMap((l, k) => (k ? [{ text: ' ' }, ...l] : l));
  // ("Amos 3:7 CJB": the translation stands in brackets in the app)
  const text = foldSpace(runs.map((r) => r.text || '').join('')).trim().replace(/^(.* \d+:[\d-]+) ([A-Z]{3,4})$/, '$1 ($2)');
  const own = correctedPassage(text);
  if (own) return { type: 'scripture', ref: own.ref, words: own.words };
  const url = (runs.find((r) => r.href) || {}).href;
  // (a whole chapter is no passage to print: it stays a note that opens the site's link)
  const v = url && VERSION.exec(url);
  if (REF.test(text) && v && !/^NKJV$/i.test(v[1]) && !/\)$/.test(text)) return { type: 'scripture', ref: text + ' (' + v[1].toUpperCase() + ')' };
  if (REF.test(text) && text.includes(':') && (!url || /biblegateway|biblehub|biblestudytools/i.test(url))) return { type: 'scripture', ref: text };
  const link = url ? ctx.link(url) : null;
  return { type: 'note', text, ...(url ? { url: addressOf(url) } : {}), ...(link ? { link } : {}) };
}

/** The page's name in its address. @param {string} url */
function pageNameOf(url) {
  const m = /^(?:https?:)?\/\/[^/]+\/(?:index\.php5?\?title=)?([^#?&]*)/.exec(url);
  try { return decodeURIComponent(m ? m[1] : url).replace(/_/g, ' '); } catch (_e) { return url; }
}

/** An address the pages still name that is gone, and where its recordings stand now (tools/fetch-answers.py MOVED_HOST too). */
const MOVED_HOST = ['//trumpetcallofgodonline.bandcamp.com/', '//thevolumesoftruth.bandcamp.com/'];

/** The recordings and videos a page lists, as the entry's fields; their three sites all have https. @param {Record<string, string>} named */
export function mediaOf(named) {
  const rowsOf = (/** @type {string} */ body) => linkRows(body).map((r) => ({ ...r, url: r.url.replace(/^http:/, 'https:').replace(MOVED_HOST[0], MOVED_HOST[1]) }));
  /** @type {Record<string, any>} */ const out = {};
  /** @type {Array<{ url: string, label: string }>} */ const recordings = [];
  for (const r of rowsOf(named.Audio)) {
    const k = /bandcamp\.com/i.test(r.url) ? 'audioUrl' : /soundcloud\.com/i.test(r.url) ? 'soundcloudUrl' : '';
    if (!k) throw new UnknownShape('a recording this tool does not know', r.url);
    if (!out[k]) out[k] = r.url; else if (out[k] !== r.url) recordings.push({ url: r.url, label: foldSpace(r.label) });
  }
  if (recordings.length) out.recordings = recordings;
  /** @type {Array<{ label: string, url: string }>} */ const more = [];
  let channel = false;
  for (const r of rowsOf(named.Videos)) {
    if (CHANNEL.test(r.url)) { channel = true; continue; }
    // The two the app has its own words for; any other film keeps the site's ("Music Video1" with its space).
    const label = foldSpace(r.label).replace(/([a-z])(\d)/, '$1 $2'), voice = /voice ?over/i.test(label) || /Part Video Series$/.test(label);
    if (voice && !/music/i.test(label) && !out.videoVoiceUrl) { out.videoVoiceUrl = r.url; if (!/^Video \(with voice ?over\)$/i.test(label)) out.videoVoiceLabel = label; }
    else if (/^Video \((with|set to) music\)$/i.test(label) && !out.videoMusicUrl) out.videoMusicUrl = r.url;
    else more.push({ label, url: r.url });
  }
  if (more.length) out.videos = more;
  // A page with a film of the letter links the author's channel too, and a page with none does not. Only a page that is not so says it.
  if (channel !== !!(out.videoVoiceUrl || out.videoMusicUrl || out.videos)) out.channel = channel;
  return out;
}

/** What stands around the words of a page, as the entry's fields: its recordings and films, its topics, its studies.
 * @param {Record<string, string>} named its sections @param {{ link: (url: string) => any }} ctx */
export function aroundOf(named, ctx) {
  const out = mediaOf(named), topics = [...linkRows((named['Related Topics'] || '').replace(/<strong>[\s\S]*?<\/strong>/g, '')), ...linkRows(named['More Related Topics'])];
  if (topics.length) out.relatedTopics = topics.map((r) => ({ label: r.label, url: r.url }));
  const studies = [...linkRows(named['Bible Studies']), ...linkRows(named['Bible/Letter Study'])];
  if (studies.length) out.bibleStudies = studies.map((r) => rowOf(r, ctx));
  return out;
}
/** @param {{ url: string, label: string }} r @param {{ link: (url: string) => any }} ctx */
const rowOf = (r, ctx) => { const link = ctx.link(r.url); return { label: r.label, url: addressOf(r.url), ...(link ? { link } : {}) }; };
/** Every field aroundOf can give, in the files' order. */
export const AROUND_FIELDS = ['audioUrl', 'soundcloudUrl', 'videoVoiceUrl', 'videoVoiceLabel', 'videoMusicUrl', 'videos', 'channel', 'recordings', 'bibleStudies', 'relatedTopics'];

/** A page's sections by their headings. @param {string} wikitext @returns {Record<string, string>} */
export const sectionsBy = (wikitext) => Object.fromEntries(parsePage(wikitext).sections.map((s) => [s.heading, s.body]));

/** The recordings and films of a whole collection by where they are, in the app's words: the page's own can name another ("Audio for Volume Three", twice, on Volume Four). */
const COLLECTION_ROWS = /** @type {const} */ ([['recordings', 'Audio on SoundCloud', /^https:\/\/soundcloud\.com\//], ['recordings', 'Audio on Bandcamp', /^https:\/\/[a-z]+\.bandcamp\.com\//],
  ['videos', 'Videos on YouTube', /^https:\/\/www\.youtube\.com\/playlist\?/]]);
/**
 * What stands under the contents of a collection, in the fields a letter keeps the same things in (contents-links.js).
 * @param {string} title @param {string} wikitext @param {{ link: (url: string) => any }} ctx
 */
export function contentsLinksOf(title, wikitext, ctx) {
  const { 'Audio Recordings': audio, Videos: videos, ...rest } = sectionsBy(wikitext), out = aroundOf(rest, ctx);
  for (const { url } of [...linkRows(audio), ...linkRows(videos)]) {
    const row = COLLECTION_ROWS.find(([, , at]) => at.test(url));
    if (!row || (out[row[0]] || []).some((/** @type {any} */ r) => r.label === row[1])) throw new UnknownShape('a recording under the contents of ' + title, url);
    (out[row[0]] ||= []).push({ label: row[1], url });
  }
  if (out.videos) out.channel = false;                          // the films are a list of the collection's own; the page names no channel
  return Object.fromEntries(AROUND_FIELDS.filter((k) => k in out).map((k) => [k, out[k]]));
}

/**
 * A letter's page as the entry the app keeps, its scripture texts left to the caller (`nkjv` is empty here).
 * `title` is the page's name; `heading` stands only where the page's own differs from it.
 * @param {string} title @param {string} wikitext @param {{ link: (url: string) => any, timothy?: boolean }} ctx
 */
export function entryOf(title, wikitext, ctx) {
  const pg = readLetterPage(title, wikitext);
  for (const h of Object.keys(pg.named)) if (!KNOWN_SECTIONS.has(h)) throw new UnknownShape('a section this tool does not know', h);
  const { blocks: paras, refs } = readBlocks(pg.body.replace(/^\s*\*\s+/gm, '<p>').replace(/<references\s*\/>/g, ''), { inline: true });
  const full = (/** @type {Block} */ p) => p.lines.some((l) => l.length), body = paras.filter(full);
  const added = pg.named.Addendum ? readBlocks(pg.named.Addendum, { refs }).blocks.filter(full) : [];
  if (!body.length) throw new UnknownShape('a letter with no words', title);
  body.splice(0, 1, ...cutHeader(body[0]));
  const notes = numberNotes([...body, ...added], refs);
  /** @type {Record<string, any>} */ const e = { id: slugOf(title), title, ...(pg.heading && pg.heading !== title ? { heading: pg.heading } : {}) };
  const first = lineText(body[0].lines.find((l) => l.length) || []);
  let rest = body;
  // One letter (Recompense) opens with a dream, dated and told, and its own header comes after.
  const own = / From /.test(first) ? 0 : body.findIndex((p, i) => i > 0 && OWN_HEADER.test(lineText(p.lines.find((l) => l.length) || [])));
  if (DATE.test(first) && own > 0) { e.sectionIntro = [{ type: 'heading', text: body[0].lines.filter((l) => l.length).map(lineText).join('\n') }, ...blocksOf(body.slice(1, own), ctx.link)]; rest = body.slice(own); }
  if (DATE.test(first)) { Object.assign(e, headerOf(rest[0], ctx)); rest = rest.slice(1); } else Object.assign(e, { date: '', from: '', spoken: '', forLine: '' });
  e.blocks = [...blocksOf(rest, ctx.link), ...(added.length ? [{ type: 'heading', text: 'Addendum' }, ...blocksOf(added, ctx.link)] : [])];
  e.footnotes = {};
  notes.forEach((n, i) => { e.footnotes[String(i + 1)] = noteOf(n, ctx); });
  e.nkjv = {};
  Object.assign(e, aroundOf(pg.named, ctx));
  const also = linkRows(pg.named['Also Read']);
  if (also.length > 1) throw new UnknownShape('more than one "Also Read"', also.map((r) => r.label).join(' | '));
  if (also.length) { const r = rowOf(also[0], ctx); e.addendum = '“' + r.label.replace(/^["“”]+|["“”]+$/g, '') + '”'; if (r.link) e.addendumLink = r.link; else e.addendumUrl = r.url; }
  return e;
}
