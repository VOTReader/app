/**
 * site-sync: a letter page's wikitext, read into sections, paragraphs, lines and styled runs.
 *
 * thevolumesoftruth.com is a MediaWiki whose letters are typed as HTML inside wikitext, in a small, steady set of tags
 * (2026-12: 358 letters, 17 tags, 21 attribute spellings). This reader knows exactly those. Anything else is an
 * UnknownShape: the sync stops at that page and hands it over, it never guesses. Nothing here knows the app's data
 * format (letter.mjs turns this into an entry) and nothing touches the network or the disk.
 *
 *   parsePage(wikitext) -> { intro, sections: [{ heading, level, body }] }
 *   readBlocks(body)    -> { blocks: [{ kind: 'p', align, indent, lines: Run[][] }], refs: Ref[] }
 *
 * A Run is { text, i, b, u, size?, href? } (white space folded to single spaces, entities decoded), { ref: n }, or
 * { ref: -1, href } for a link with no words, which the page prints as a bare number.
 * Line breaks: every <br> ends a line; two in a row leave an empty line between them, as the page shows.
 */

/** A page this reader does not know how to read. `where` quotes the place. */
export class UnknownShape extends Error {
  /** @param {string} what @param {string} [where] */
  constructor(what, where) {
    super(what + (where ? ': ' + JSON.stringify(where.length > 160 ? where.slice(0, 160) + '…' : where) : ''));
    this.name = 'UnknownShape';
  }
}

/** @typedef {'' | 'small' | 'large'} Size */
/** @typedef {{ text?: string, i?: boolean, b?: boolean, u?: boolean, size?: Size, href?: string, ref?: number }} Run */
/** @typedef {{ kind: 'p', align: 'justify' | 'center' | 'left' | 'right', indent: boolean, lines: Run[][] }} Block */

const ENTITIES = /** @type {Record<string, string>} */ ({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  ndash: '–', mdash: '—', hellip: '…', dagger: '†', Dagger: '‡', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™',
  eacute: 'é', egrave: 'è', ntilde: 'ñ', iacute: 'í', oacute: 'ó', aacute: 'á', uacute: 'ú', ouml: 'ö', uuml: 'ü', auml: 'ä',
  frac12: '½', frac14: '¼', frac34: '¾', deg: '°', sect: '§', para: '¶', ensp: ' ', emsp: ' ', thinsp: ' ',
  zwnj: '‌', zwj: '‍', shy: '­',
});

/** HTML entities to characters. An entity this table does not hold is an UnknownShape. @param {string} s */
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return String.fromCodePoint(n);
    }
    if (!(e in ENTITIES)) throw new UnknownShape('an entity this tool does not know', m);
    return ENTITIES[e];
  });
}

/** Any run of white space (the no-break space too) to one space. @param {string} s */
export const foldSpace = (s) => s.replace(/[\s ]+/g, ' ');

/**
 * The page cut at its == headings ==. `intro` is what stands above the first one.
 * @param {string} wikitext
 * @returns {{ intro: string, sections: Array<{ heading: string, level: number, body: string }> }}
 */
export function parsePage(wikitext) {
  const src = String(wikitext).replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  const re = /^(={1,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/gm;
  /** @type {Array<{ heading: string, level: number, body: string }>} */ const sections = [];
  let intro = '', at = 0, m;
  /** @type {{ heading: string, level: number } | null} */ let open = null;
  const close = (/** @type {number} */ end) => {
    const body = src.slice(at, end);
    if (open) sections.push({ ...open, body }); else intro = body;
  };
  while ((m = re.exec(src))) {
    close(m.index);
    open = { heading: decodeEntities(m[2]).trim(), level: m[1].length };
    at = m.index + m[0].length;
  }
  close(src.length);
  return { intro, sections };
}

const ATTR = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
/** @param {string} s */
function attrsOf(s) {
  /** @type {Record<string, string>} */ const out = {};
  const rest = s.replace(ATTR, (_m, k, a, b, c) => { out[k.toLowerCase()] = a ?? b ?? c ?? ''; return ''; }).replace(/\/\s*$/, '').trim();
  if (rest) throw new UnknownShape('an attribute this tool cannot read', rest);
  return out;
}
/** A style attribute as { property: value }, lower case. @param {string} s */
function styleOf(s) {
  /** @type {Record<string, string>} */ const out = {};
  for (const part of s.split(';')) {
    if (!part.trim()) continue;
    const i = part.indexOf(':');
    if (i < 0) throw new UnknownShape('a style this tool cannot read', s);
    out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim().toLowerCase();
  }
  return out;
}

const NEAR_WHITE = /^(#f2f2f2|#fff(fff)?|white|hsl\(0, ?0%, ?95%\)|rgb\(242, ?242, ?242\))$/;
const PX = /** @type {Record<string, number>} */ ({ 'xx-small': 9, 'x-small': 10, smaller: 11, small: 13, medium: 16, larger: 17, large: 18, 'x-large': 24, 'xx-large': 32,
  0: 10, 1: 10, 2: 13, 3: 16, 4: 18, 5: 24, 6: 32, 7: 48 });
/** A size of type beside the site's own text, which is 14 px: smaller, larger, or '' for about the same. @param {string} v a font-size, or a <font>'s number @returns {Size} */
export function sizeOf(v) {
  const s = v.trim().toLowerCase(), px = s in PX ? PX[s] : /^[\d.]+px$/.test(s) ? parseFloat(s) : NaN;
  if (!(px > 0)) throw new UnknownShape('a size of type this tool does not know', v);
  return px < 12 ? 'small' : px >= 16 ? 'large' : '';
}

/** What a <span> or <font> says of its words: their size (undefined: nothing), an underline. @param {string} tag @param {Record<string, string>} attrs @returns {{ size?: Size, u?: boolean }} */
function checkSpan(tag, attrs) {
  /** @type {Size | undefined} */ let size;
  let u = false;
  for (const [k, v] of Object.entries(attrs)) {
    if (tag === 'font' && k === 'size') { size = sizeOf(v); continue; }
    if (tag === 'span' && k === 'style') {
      for (const [p, val] of Object.entries(styleOf(v))) {
        if (p === 'color' && NEAR_WHITE.test(val)) continue;
        if (p === 'font-size') { size = sizeOf(val); continue; }
        if (p === 'text-decoration' && val === 'underline') { u = true; continue; }
        if (p === 'font-family') continue;                       // (one line of a study, in the site's own face but for its name)
        throw new UnknownShape('a span style this tool does not know', p + ': ' + val);
      }
      continue;
    }
    throw new UnknownShape('an attribute this tool does not know on <' + tag + '>', k + '="' + v + '"');
  }
  return { ...(size === undefined ? {} : { size }), ...(u ? { u } : {}) };
}

/** @param {Record<string, string>} attrs */
function paragraphOf(attrs) {
  /** @type {Block['align']} */ let align = 'left';
  let indent = false;
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class' && /^p\d+$/.test(v)) continue;            // a word processor's paragraph number, no style of its own
    if (k !== 'style') throw new UnknownShape('an attribute this tool does not know on <p>', k + '="' + v + '"');
    for (const [p, val] of Object.entries(styleOf(v))) {
      if (p === 'text-align' && /^(justify|center|left|right)$/.test(val)) align = /** @type {Block['align']} */ (val);
      else if ((p === 'margin-left' || p === 'padding-left') && /^\d+px$/.test(val)) indent = true;
      else throw new UnknownShape('a paragraph style this tool does not know', p + ': ' + val);
    }
  }
  return { align, indent };
}

const TOKEN = /<ref\b([^>]*?)\/>|<ref\b([^>]*)>([\s\S]*?)<\/ref\s*>|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|\[\[([^\]]*)\]\]|\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]*))?\]|'{2,5}|__[A-Z]+__/g;
const VOID = new Set(['br', 'references', 'hr']);

/**
 * A section's body as paragraphs. Refs are numbered as the page numbers them, by first use; a named ref used
 * again keeps its number.
 * @param {string} body
 * @param {{ refs?: Array<{ body: string, name: string | null }>, inline?: boolean }} [opt]
 *   refs: the page's refs so far (a second section goes on counting); inline: text may stand outside a <p> (a ref's own words)
 */
export function readBlocks(body, opt = {}) {
  const refs = opt.refs || [];
  /** @type {Block[]} */ const blocks = [];
  /** @type {Block | null} */ let cur = null;
  /** @type {Array<{ tag: string, size?: Size, u?: boolean }>} */ const open = [];
  /** The size the words stand in: the innermost tag's that names one. @returns {{ size?: Size }} */
  const sized = () => { const o = open.filter((x) => x.size !== undefined).pop(); return o && o.size ? { size: o.size } : {}; };
  let i = 0, b = 0, u = 0, wikiI = false, wikiB = false;
  /** @type {string | null} */ let href = null;
  let at = 0;

  const start = (/** @type {Block['align']} */ align, /** @type {boolean} */ indent) => {
    cur = { kind: 'p', align, indent, lines: [[]] };
    blocks.push(cur);
  };
  const put = (/** @type {Run} */ run) => {
    if (!cur) {
      if (!opt.inline) throw new UnknownShape('words outside a paragraph', run.text || '[ref ' + run.ref + ']');
      start('left', false);
    }
    /** @type {Block} */ (cur).lines[/** @type {Block} */ (cur).lines.length - 1].push(run);
  };
  const words = (/** @type {string} */ raw) => {
    if (!raw) return;
    const text = foldSpace(decodeEntities(raw));
    if (!text.trim() && !cur) return;
    /** @type {Run} */ const run = { text, i: i > 0 || wikiI, b: b > 0 || wikiB, u: u > 0, ...sized() };
    if (href) run.href = href;
    put(run);
  };

  const src = body.replace(/\[\[\s*[Cc]ategory\s*:[^\]]*\]\]/g, '');
  const re = new RegExp(TOKEN.source, 'g');
  let m;
  while ((m = re.exec(src))) {
    words(src.slice(at, m.index));
    at = m.index + m[0].length;
    if (/^<ref\b/.test(m[0])) {
      const attrs = attrsOf(m[1] ?? m[2] ?? '');
      const name = attrs.name || null;
      let n = name ? refs.findIndex((r) => r.name === name) + 1 : 0;
      if (!n) { refs.push({ body: m[3] || '', name }); n = refs.length; }
      else if (m[3]) refs[n - 1].body = refs[n - 1].body || m[3];
      put({ ref: n });
      continue;
    }
    if (m[7] !== undefined) {                                   // [[Page|label]]
      const [page, label] = m[7].split('|');
      if (/^\s*(File|Image)\s*:/i.test(page)) throw new UnknownShape('a picture in the text', m[0]);
      const was = href; href = 'wiki:' + page.trim(); words(label === undefined ? page : label); href = was;
      continue;
    }
    if (m[8] !== undefined) {                                   // [https://… label], whose label may carry tags
      const label = m[9] === undefined ? '' : m[9];
      const inner = readBlocks(label, { refs, inline: true }).blocks.flatMap((x) => x.lines.flat());
      if (!inner.length) { put({ ref: -1, href: m[8] }); continue; }   // "[1]": a note the page numbers by itself
      for (const r of inner) put({ ...sized(), ...r, i: r.i || i > 0 || wikiI, b: r.b || b > 0 || wikiB, u: r.u || u > 0, href: m[8] });
      continue;
    }
    if (m[0][0] === "'") {                                      // ''italic'' '''bold'''
      if (m[0].length === 2) wikiI = !wikiI;
      else if (m[0].length === 3) wikiB = !wikiB;
      else if (m[0].length === 5) { wikiI = !wikiI; wikiB = !wikiB; } else throw new UnknownShape('a run of quote marks', m[0]);
      continue;
    }
    if (m[0][0] === '_') continue;                              // __TOC__ and the like draw nothing here
    const closing = m[4] === '/', tag = m[5].toLowerCase();
    if (VOID.has(tag)) {
      if (tag === 'br') { if (cur) /** @type {Block} */ (cur).lines.push([]); }
      else if (tag === 'hr') throw new UnknownShape('a rule across the page', m[0]);
      continue;
    }
    if (closing) {
      if (tag === 'p') { cur = null; continue; }
      const k = open.map((o) => o.tag).lastIndexOf(tag);
      if (k < 0) continue;                                      // a stray closing tag: the site's own typo, it draws nothing
      if (open.splice(k, 1)[0].u) u--;
      if (tag === 'em' || tag === 'i') i--;
      else if (tag === 'strong' || tag === 'b') b--;
      else if (tag === 'u') u--;
      continue;
    }
    const attrs = attrsOf(m[6] || '');
    switch (tag) {
      case 'p': { const p = paragraphOf(attrs); start(p.align, p.indent); break; }
      case 'em': case 'i': i++; open.push({ tag }); break;
      case 'strong': case 'b': b++; open.push({ tag }); break;
      case 'u': u++; open.push({ tag }); break;
      case 'span': case 'font': { const said = checkSpan(tag, attrs); if (said.u) u++; open.push({ tag, ...said }); break; }
      default: throw new UnknownShape('a tag this tool does not know', m[0]);
    }
    if (tag !== 'p' && tag !== 'span' && tag !== 'font' && Object.keys(attrs).length) throw new UnknownShape('an attribute this tool does not know', m[0]);
  }
  words(src.slice(at));
  return { blocks: blocks.map(tidyBlock), refs };
}

/** Join neighbours of one style, fold white space across runs, drop it at a line's ends. @param {Block} block */
function tidyBlock(block) {
  return { ...block, lines: block.lines.map(tidyLine) };
}
/** @param {Run[]} line */
export function tidyLine(line) {
  /** @type {Run[]} */ const out = [];
  for (const r of line) {
    if (r.ref) { out.push(r); continue; }
    const last = out[out.length - 1];
    if (last && !last.ref && last.i === r.i && last.b === r.b && last.u === r.u && last.href === r.href && last.size === r.size) last.text = foldSpace(/** @type {string} */ (last.text) + r.text);
    else out.push({ ...r });
  }
  // One space at a seam: the later run gives it up (a style change never doubles it).
  for (let k = 1; k < out.length; k++) {
    if (out[k].ref || out[k - 1].ref) continue;
    if (/ $/.test(/** @type {string} */ (out[k - 1].text)) && /^ /.test(/** @type {string} */ (out[k].text))) out[k].text = /** @type {string} */ (out[k].text).slice(1);
  }
  const kept = out.filter((r) => r.ref || r.text);
  while (kept.length && !kept[0].ref && !/** @type {string} */ (kept[0].text).trim()) kept.shift();
  while (kept.length && !kept[kept.length - 1].ref && !/** @type {string} */ (kept[kept.length - 1].text).trim()) kept.pop();
  if (kept.length && !kept[0].ref) kept[0].text = /** @type {string} */ (kept[0].text).replace(/^ /, '');
  if (kept.length && !kept[kept.length - 1].ref) kept[kept.length - 1].text = /** @type {string} */ (kept[kept.length - 1].text).replace(/ $/, '');
  return kept;
}

/** A line's words, its ref marks left out. @param {Run[]} line */
export const lineText = (line) => foldSpace(line.map((r) => (r.ref ? '' : r.text)).join('')).trim();
