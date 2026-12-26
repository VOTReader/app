/**
 * site-sync: a letter as the words a reader reads, whatever it was made from.
 *
 * The app's entry (entryTokens, formatBTokens) and the website's page (pageTokens, over the HTML the site itself
 * renders) both become one flat list of tokens, so the two can be laid side by side (diff.mjs) without either
 * knowing the other's shape. A token is a run of characters with no white space in it:
 *
 *   { w, gap, st, sz, brk, at }
 *                             w    the characters
 *                             gap  white space (or a new line) stands before it
 *                             st   one style letter per character: t plain, i italic, b bold italic (a letter's bold is always that), h bold and
 *                                  upright (the studies'), c small capitals, l a link to a letter;
 *                                  a capital one is underlined
 *                             sz   where a size of type stands in it, one letter per character: s smaller, l larger, - as the rest
 *                             brk  what starts here: 3 a paragraph, 2 a stanza (after an empty line), 1 a line, 0 nothing
 *                             at   where each character sits in the entry (the app's side only)
 *                             brs  the line breaks before a stanza, where they were counted: 2 leave one empty line, 3 two
 *                             align  how the paragraph it begins is set, where that is known: 'center', 'justify'
 *   { fn, gap, brk, at }      a footnote's mark; `fn` is its number as printed
 *
 * The app's text is read through the app's own renderer rule (segmentRenderText), so what is compared is what is drawn.
 */
import { segmentRenderText } from '../../app/src/main/assets/src/utils/segment-dom-text.js';
import { decodeEntities, sizeOf, UnknownShape } from './wikitext.mjs';

/** @typedef {{ w?: string, fn?: string, gap: boolean, st?: string, sz?: string, brk: number, brs?: number, align?: string, at?: any, ats?: any[] }} Token */
export const PARA = 3, STANZA = 2, LINE = 1;

const STYLE = /** @type {Record<string, string>} */ ({ text: 't', italic: 'i', 'bold-italic': 'b', bold: 'h', caps: 'c', closing: 'i' });

/** Collects characters into tokens. */
export function tokenizer() {
  /** @type {Token[]} */ const out = [];
  /** @type {Token | null} */ let cur = null;
  let brk = PARA, gap = false, brs = 0, align = '';
  const counted = () => { const n = brk === STANZA ? brs : 0, set = brk === PARA ? align : ''; brs = 0; return { ...(n ? { brs: n } : {}), ...(set ? { align: set } : {}) }; };
  const close = () => { cur = null; };
  return {
    out,
    /** The next thing starts a paragraph, a stanza or a line. @param {number} n @param {number} [count] the line breaks that stand there @param {string} [set] how the paragraph is set */
    break(n, count = 0, set = '') { close(); brk = Math.max(brk, n); brs = count; if (n === PARA) align = set; gap = true; },
    /** @param {string} text @param {string} style @param {(k: number) => any} [where] place of character k @param {string} [size] 'small', 'large' */
    text(text, style, where, size) {
      for (let k = 0; k < text.length; k++) {
        const c = text[k];
        if (/[\s\u00a0]/.test(c)) { close(); gap = true; continue; }
        if (!cur) { cur = { w: '', st: '', gap: gap || brk > 0, brk, ...counted(), ats: [] }; out.push(cur); brk = 0; gap = false; }
        cur.w += c; cur.st += style;
        if (size || cur.sz) cur.sz = (cur.sz || '').padEnd(/** @type {string} */ (cur.w).length - 1, '-') + (size ? size[0] : '-');
        /** @type {any[]} */ (cur.ats).push(where ? where(k) : null);
      }
    },
    /** @param {string} n @param {any} [at] */
    mark(n, at) { close(); out.push({ fn: n, gap, brk, ...counted(), at }); brk = 0; gap = false; },
  };
}

/** The words of an entry's blocks (Format A). @param {any[]} blocks @returns {Token[]} */
export function blockTokens(blocks) {
  const t = tokenizer();
  blocks.forEach((b, bi) => {
    t.break(b.tight ? LINE : PARA, 0, b.type === 'heading' ? '' : b.type === 'para' || b.type === 'intro' ? 'justify' : 'center');                              // `tight`: a paragraph of the app that is the last one's next line on the page
    if (b.type === 'closing') {
      let from = 0;
      for (const part of String(b.text).split('\n')) {
        const at = from;
        if (from) t.break(LINE);
        t.text(part, 'i', (k) => ({ b: bi, k: k + at }));
        from += part.length + 1;
      }
      return;
    }
    if (b.type === 'heading') { t.text(String(b.text), 'b', (k) => ({ b: bi, k })); return; }
    const lines = b.lines || [b.segments || []], verse = !!b.lines;
    lines.forEach((/** @type {any[]} */ segs, /** @type {number} */ li) => {
      if (li) t.break(LINE);
      segs.forEach((s, si) => {
        if (s.t === 'stanza-break') { t.break(STANZA); return; }
        if (s.t === 'fn') { t.mark(String(s.v), { b: bi, l: li, s: si }); return; }
        if (s.t === 'letter-link') { t.text(String(s.label), s.u ? 'L' : 'l', () => ({ b: bi, l: li, s: si, link: true }), s.size); return; }
        if (!(s.t in STYLE)) throw new UnknownShape('a segment this tool does not compare', s.t);
        const drawn = segmentRenderText(segs, si), lead = drawn.length - s.v.length;
        const drawnAs = verse && s.t === 'text' && !b.upright ? 'i' : STYLE[s.t];   // a poem's lines are drawn in italics, unless it stands upright
        const style = s.u ? drawnAs.toUpperCase() : drawnAs;
        let from = 0;
        for (const part of drawn.split('\n')) {                  // a line of the paragraph is a line break in its text
          const at = from - lead;
          if (from) t.break(LINE);
          t.text(part, style, (k) => ({ b: bi, l: li, s: si, k: k + at }), s.size);
          from += part.length + 1;
        }
      });
    });
  });
  return t.out;
}

/** The words of a header value: a string, or segments; "\n" where it begins another line. @param {any} v @param {string} [mark] what stands for a note's mark @returns {string} */
export const headerText = (v, mark = '') => (Array.isArray(v) ? v.map((s, i) => (s.t === 'fn' ? mark : s.t === 'letter-link' ? s.label : segmentRenderText(v, i))).join('') : String(v || ''))
  .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').trim();

/** The lines above a letter's text, as LetterView draws them. @param {any} e @param {string} [mark] what stands for a note's mark @returns {string[]} */
export function headerLines(e, mark) {
  return [[e.date, headerText(e.from, mark)].filter(Boolean).join(' '), headerText(e.spoken, mark), headerText(e.forLine, mark), headerText(e.noteLine, mark),
    e.metaAddendum ? 'Addendum to ' + e.metaAddendum : ''].filter(Boolean).flatMap((l) => l.split('\n'));
}

/**
 * The words of a Format B entry's paragraphs: **bold**, _italic_, {{ref:...}} and {{nav:note:...}} read as WtlbEntryView draws them;
 * "\n" ends a line, "\n\n" leaves an empty one, as one <br> and two do on the page.
 * `small`: the paragraph is set smaller than the rest.
 * @param {Array<{ align?: string, small?: true, text: string }>} paragraphs @returns {Token[]}
 */
export function formatBTokens(paragraphs) {
  const t = tokenizer();
  paragraphs.forEach((p, pi) => {
    t.break(PARA, 0, p.align);
    let bold = false, ital = false, blank = 0;
    const s = String(p.text);
    for (let k = 0; k < s.length;) {
      if (s.startsWith('**', k)) { bold = !bold; k += 2; continue; }
      if (s[k] === '_') { ital = !ital; k++; continue; }
      if (s.startsWith('{{ref:', k)) { const e = s.indexOf('}}', k); t.mark(s.slice(k + 6, e).trim(), { p: pi, k, n: e + 2 - k }); k = e + 2; blank = 0; continue; }
      if (s.startsWith('{{nav:note:', k)) { const e = s.indexOf('}}', k); t.mark('note ' + s.slice(k + 11, e), { p: pi, k, n: e + 2 - k }); k = e + 2; blank = 0; continue; }
      if (s[k] === '\n') { blank++; t.break(blank > 1 ? STANZA : LINE, blank); k++; continue; }   // one break ends a line, two leave an empty one
      if (!/\s/.test(s[k])) blank = 0;
      const at = k;
      t.text(s[k], bold ? 'b' : ital ? 'i' : 't', () => ({ p: pi, k: at }), p.small ? 'small' : '');
      k++;
    }
  });
  return t.out;
}

/* ── The website's side: the HTML the site renders. Read here on its own terms, not through wikitext.mjs: this is the
      proof's witness, so a mistake in the converter's reader cannot hide in it. ─────────────────────────────────── */

const HTML = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const attr = (/** @type {string} */ s, /** @type {string} */ k) => { const m = new RegExp('\\b' + k + '\\s*=\\s*"([^"]*)"').exec(s); return m ? decodeEntities(m[1]) : ''; };

/**
 * The rendered page cut at its headings. @param {string} html
 * @returns {Array<{ title: string, id: string, html: string }>} the first has no title: what stands above the first heading
 */
export function pageSections(html) {
  const src = html.replace(/<div id="toc"[\s\S]*?<\/ul>\s*<\/div>/g, '').replace(/<ol class="references">[\s\S]*?<\/ol>/g, '');
  /** @type {Array<{ title: string, id: string, html: string }>} */ const out = [{ title: '', id: '', html: '' }];
  const re = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g;
  let at = 0, m;
  while ((m = re.exec(src))) {
    out[out.length - 1].html = src.slice(at, m.index);
    out.push({ title: decodeEntities(m[2].replace(/<[^>]*>/g, '')).trim(), id: attr(m[2], 'id'), html: '' });
    at = m.index + m[0].length;
  }
  out[out.length - 1].html = src.slice(at);
  return out;
}

/**
 * The words of a piece of rendered HTML.
 * @param {string} html
 * @param {{ upright?: boolean }} [opt] upright: bold that is not italic is told apart ('h'), as a study's page is read
 * @returns {Token[]}
 */
export function pageTokens(html, opt = {}) {
  const t = tokenizer();
  let i = 0, b = 0, u = 0, at = 0, brs = 0, m;
  /** the open tags that may name a size of type, or underline @type {Array<{ tag: string, size?: string, u?: boolean }>} */ const sizes = [];
  /** the sup or link being skipped, whose words are the site's number for a note */ let skip = '';
  const lines = () => { if (brs) t.break(brs > 1 ? STANZA : LINE, brs); brs = 0; };
  const words = (/** @type {string} */ s) => {
    if (!s || skip) return;
    const text = decodeEntities(s);
    if (text.trim()) lines();
    const style = b ? (opt.upright && !i ? 'h' : 'b') : i ? 'i' : 't', sized = sizes.filter((x) => x.size !== undefined).pop();
    t.text(text, u ? style.toUpperCase() : style, undefined, sized && sized.size);
  };
  const re = new RegExp(HTML.source, 'g');
  while ((m = re.exec(html))) {
    words(html.slice(at, m.index));
    at = m.index + m[0].length;
    if (m[2] === undefined) continue;
    const close = m[1] === '/', tag = m[2].toLowerCase(), a = m[3] || '';
    if (skip) { if (close && tag === skip) skip = ''; continue; }
    if (tag === 'br') { brs++; continue; }
    if (tag === 'p' || tag === 'li' || tag === 'dd' || tag === 'div' || tag === 'ul' || tag === 'ol' || tag === 'center') { t.break(PARA, 0, close ? '' : (/text-align\s*:\s*(center|justify)/.exec(attr(a, 'style')) || [])[1]); brs = 0; continue; }
    if (tag === 'em' || tag === 'i') { i += close ? -1 : 1; if (i < 0) i = 0; continue; }
    if (tag === 'strong' || tag === 'b') { b += close ? -1 : 1; if (b < 0) b = 0; continue; }
    if (tag === 'u') { u += close ? -1 : 1; if (u < 0) u = 0; continue; }
    if (tag === 'sup' && !close && /\breference\b/.test(attr(a, 'class'))) {
      const n = /\[(\d+)\]/.exec(decodeEntities(html.slice(at, html.indexOf('</sup>', at)).replace(/<[^>]*>/g, '')));
      lines();
      t.mark('r' + (n ? n[1] : '?')); skip = 'sup'; continue;
    }
    if (tag === 'a' && !close && /\bautonumber\b/.test(attr(a, 'class'))) { lines(); t.mark(attr(a, 'href')); skip = 'a'; continue; }
    if (['span', 'font', 'a', 'small', 'big', 'sup', 'sub', 'blockquote'].includes(tag)) {
      if (close) { const k = sizes.map((x) => x.tag).lastIndexOf(tag); if (k >= 0 && sizes.splice(k, 1)[0].u) u--; continue; }
      const css = /font-size\s*:\s*([^;]+)/i.exec(attr(a, 'style')), said = tag === 'small' ? 'smaller' : tag === 'big' ? 'larger' : tag === 'font' ? attr(a, 'size') : css ? css[1] : '';
      const under = /text-decoration\s*:\s*underline/i.test(attr(a, 'style'));
      if (under) u++;
      sizes.push({ tag, ...(said ? { size: sizeOf(said) } : {}), ...(under ? { u: true } : {}) });
      continue;
    }
    throw new UnknownShape('a tag this tool does not know on the rendered page', m[0]);
  }
  words(html.slice(at));
  return t.out;
}
