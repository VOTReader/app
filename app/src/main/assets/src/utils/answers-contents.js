/* ═══════════════════════════════════════════════════════════════════════
   answers-contents — an Answers topic's table of contents
   ═══════════════════════════════════════════════════════════════════════
   A topic page is a run of PASSAGES (excerpts from the letters), each ending
   in its "~ [From “Title” ~ Collection]" source line, grouped under the
   site's bold centred section headings. A topic runs to 54 passages (median
   10), and a UX walk (2026-09-25) found a reader could not tell how long one
   was, where they were in it, or jump anywhere. This turns the paragraphs
   into what the contents navigator shows: sections, their passages, and the
   paragraph index each one starts at (the page's data-hl-key is
   `wtlb:<id>:<index>`, so an index is a place to scroll to).

   Pure data: no DOM, no React. The page's own renderer is untouched.
   ═══════════════════════════════════════════════════════════════════════ */

import { isAttribution, afterDateHead } from './answers-shelves.js';

const HEADING_RE = /^\*\*([^*]+)\*\*$/;
const ALL_ITALIC_RE = /^_[\s\S]*_$/;
const SOURCE_RE = /^~ \[From ["“”](.+?)["“”]\s*~\s*(.+?)\]$/;

/**
 * The heading a paragraph is, or null: a centred line that is bold from end to end, unless its words are
 * italic too. The site never italicises a heading; the corpus's bold-italic centred lines (three) close
 * poems ("**_YAHUSHUA-YAHUWAH._**"), and reading one as a heading split a passage from its own title, so
 * the sheet showed "The Only Truth 0" over a row named "_YAHUSHUA-YAHUWAH._" (Corbin, 2026-10-21).
 * @param {{ text?: string, align?: string } | null | undefined} p
 * @param {string} text the paragraph's text, trimmed
 * @returns {string | null} the heading's words
 */
function headingOf(p, text) {
  if (!p || p.align !== 'center') return null;
  const h = HEADING_RE.exec(text);
  return h && !ALL_ITALIC_RE.test(h[1]) ? h[1] : null;
}

/** A line that parts two passages: the ✦ between them, or a section heading. @param {any} p @param {string} text */
const parts = (p, text) => text === '✦' || !!headingOf(p, text);

/**
 * Does the source line at `src` close the passage paragraph `from` stands in? Not with a ✦ or a heading between them:
 * such words are the site's own, or a verse it quotes (Romans 12:4-8 in Regarding Spiritual Gifts), and no letter's.
 * @param {any[]} paragraphs @param {number} from @param {number} src @returns {boolean}
 */
export function sourceCloses(paragraphs, from, src) {
  return !paragraphs.slice(from + 1, src).some((p) => p && typeof p.text === 'string' && parts(p, p.text.trim()));
}

/**
 * @typedef {{ index: number, title: string, collection: string }} ContentsPassage
 *   index: the paragraph the passage starts at; title / collection: its source line's parts.
 * @typedef {{ title: string, index: number, passages: ContentsPassage[] }} ContentsSection
 *   title: '' for the passages before the first heading; index: where the section starts.
 * @typedef {{ sections: ContentsSection[], passages: number }} Contents
 */

/**
 * @param {{ paragraphs?: Array<{ text?: string, align?: string }> } | null | undefined} entry
 * @returns {Contents}
 */
export function answersContents(entry) {
  const paras = (entry && Array.isArray(entry.paragraphs)) ? entry.paragraphs : [];
  /** @type {ContentsSection[]} */
  const sections = [];
  /** @type {ContentsSection | null} */
  let current = null;
  let start = -1;                 // the first paragraph of the passage being read
  let passages = 0;
  const section = () => {
    if (!current) { current = { title: '', index: 0, passages: [] }; sections.push(current); }
    return current;
  };
  paras.forEach((p, i) => {
    const text = p && typeof p.text === 'string' ? p.text.trim() : '';
    if (!text) return;
    const h = headingOf(p, text);
    if (h) {
      current = { title: h.replace(/‗/g, '_').trim(), index: i, passages: [] };
      sections.push(current);
      start = -1;
      return;
    }
    if (isAttribution(text)) {
      const m = SOURCE_RE.exec(text);
      section().passages.push({
        index: start >= 0 ? start : i,
        title: m ? m[1] : (text.split(':**')[1] || '').trim(),   // "**Excerpt from:** Poured Out"
        collection: m ? m[2].trim() : '',
      });
      passages++;
      start = -1;
      return;
    }
    if (text === '✦') return;           // the excerpt divider belongs to no passage
    if (start < 0) start = i;
  });
  // A section that never reached a source line (prose only) keeps its place; an empty
  // untitled lead section (no paragraphs before the first heading) is dropped.
  return {
    sections: sections.filter((s) => s.title || s.passages.length),
    passages,
  };
}

/**
 * A source line's parts: "~ [From “Pentecost” ~ Volume 6]" → { title: 'Pentecost',
 * collection: 'Volume 6' }; null for any other paragraph.
 * @param {unknown} text
 * @returns {{ title: string, collection: string } | null}
 */
export function answersSource(text) {
  const m = typeof text === 'string' ? SOURCE_RE.exec(text.trim()) : null;
  return m ? { title: m[1], collection: m[2].trim() } : null;
}

/**
 * The letter paragraphs `from`..`to` of a topic quote (cp2: a copy names it and
 * links to it): the source line closing their passage, the first at or after
 * `from`. null when they run past it (they span passages, each from its own
 * letter) or a ✦ or a section heading comes first (words no source line claims),
 * or the site credits a whole page of which the named entry holds only a part.
 * @param {Array<{ text?: string, align?: string, site?: string }> | null | undefined} paragraphs
 * @param {number} from
 * @param {number} to
 * @returns {{ title: string, collection: string, site?: string } | null}
 */
export function passageSource(paragraphs, from, to) {
  const paras = Array.isArray(paragraphs) ? paragraphs : [];
  for (let i = Math.max(0, from); i < paras.length; i++) {
    const p = paras[i];
    const text = p && typeof p.text === 'string' ? p.text.trim() : '';
    if (!text) continue;
    if (isAttribution(text)) {
      const src = i >= to ? answersSource(text) : null;
      return src && p.site ? (p.site.includes(src.title) ? { ...src, site: p.site } : null) : src;
    }
    if (i > from && parts(p, text)) return null;
  }
  return null;
}

/**
 * Is this paragraph the quoted letter's own words, not the topic's frame (a
 * source line, the ✦ divider between passages, a section heading)? cp2: a
 * copy's link quotes only words the letter's page has.
 * @param {{ text?: string, align?: string } | null | undefined} p
 */
export function isQuotedWords(p) {
  const text = p && typeof p.text === 'string' ? p.text.trim() : '';
  return !!text && !isAttribution(text) && !parts(p, text);
}


/**
 * The words of the passage a source line closes: the body paragraphs between the previous
 * source line / heading / divider and `sourceIndex`, dated header lines left out, markers and
 * **bold** / _italic_ marks stripped, joined with spaces. The letter it came from lands on and
 * flashes these words when the reader taps the source (improvement sweep n5-01: the tap used to
 * open the letter at its top). '' when there is nothing to quote.
 * @param {Array<{ text?: string, align?: string }> | null | undefined} paragraphs
 * @param {number} sourceIndex the index of the "~ [From …]" paragraph
 * @returns {string}
 */
export function passageTextBefore(paragraphs, sourceIndex) {
  const paras = Array.isArray(paragraphs) ? paragraphs : [];
  const out = [];
  for (let i = sourceIndex - 1; i >= 0; i--) {
    const p = paras[i];
    const text = p && typeof p.text === 'string' ? p.text.trim() : '';
    if (!text) continue;
    if (isAttribution(text) || parts(p, text)) break;
    const words = afterDateHead(text);
    if (words) out.unshift(words);
  }
  return out.join(' ')
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/\*\*/g, '')
    .replace(/(^|[\s([“"'])_|_(?=[\s)\].,;:!?”"']|$)/g, '$1')
    .replace(/‗/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
}
