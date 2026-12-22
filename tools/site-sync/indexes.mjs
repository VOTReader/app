/**
 * site-sync: the website's contents pages, and how they differ from the app's own lists.
 *
 *   indexRows(title, wikitext)  [{ title, preface }] in the page's order
 *   compareIndex(shelf, rows, letters, siteOf)  { added, renamed, odd }
 *
 * A contents page is the only way in: what no contents page names is never fetched, listed or named. The rows are read
 * strictly (a numbered list under "Table of Contents", the letters before it under a heading of their own); a row of
 * another shape is an UnknownShape.
 */
import { foldSpace, UnknownShape } from './wikitext.mjs';

/** A title however its quotes and dots were typed. @param {string} s */
export const plain = (s) => foldSpace(s.replace(/_/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...')).trim().toLowerCase();

/** The headings that list letters: the contents, and the one letter before them. */
const LISTS = /^(Table of Contents|Preface|A Word of Warning|A Warning)$/;
/** The headings that list something else. */
const OTHER = /^(Audio Recordings|Videos|Navigation|Distribution|Share|Conclusion|Related Topics|Bible Studies|Bible\/Letter Studies)$/;

/** @param {string} title the index page @param {string} wikitext @returns {Array<{ title: string, preface: boolean }>} */
export function indexRows(title, wikitext) {
  /** @type {Array<{ title: string, preface: boolean }>} */ const out = [];
  let section = '';
  for (const raw of wikitext.split('\n')) {
    const line = raw.replace(/<!--.*?-->/g, '').trim();
    const h = /^(=+)\s*(.+?)\s*\1$/.exec(line);
    if (h) {
      section = h[2].replace(/<[^>]*>|'{2,}/g, '').trim();
      if (!LISTS.test(section) && !OTHER.test(section)) throw new UnknownShape('a heading on the contents page ' + title, section);
      continue;
    }
    if (!LISTS.test(section) || !/^[#*]/.test(line)) {
      if (LISTS.test(section) && line && !/^\[\[category:/i.test(line) && /\[\[(?!category:|file:|image:)/i.test(line)) throw new UnknownShape('a row on the contents page ' + title, line);
      continue;
    }
    const m = /^[#*]+\s*\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]\s*(?:<br\s*\/?>)?$/.exec(line);
    if (!m) throw new UnknownShape('a row on the contents page ' + title, line);
    out.push({ title: foldSpace(m[1].replace(/_/g, ' ')).trim(), preface: section !== 'Table of Contents' });
  }
  if (!out.length) throw new UnknownShape('a contents page with no letters', title);
  return out;
}

/**
 * One shelf against its contents page.
 * @param {{ index: string, preface?: string }} shelf
 * @param {Array<{ title: string, preface: boolean }>} rows
 * @param {Map<string, { title: string, pageid: number } | null>} pages what the wiki says of each row: its page (a redirect followed), null when it has none
 * @param {Array<{ id: string, title: string, preface: boolean }>} letters the app's, in its order
 * @param {{ siteTitle: (appTitle: string) => string, pageid: (siteTitle: string) => number | undefined, redirect: (title: string) => string | undefined, unlisted?: (appTitle: string) => boolean }} known
 *   what the app and the record say; unlisted: a letter the site has a page for and no contents name (accepted.json)
 */
export function compareIndex(shelf, rows, pages, letters, known) {
  /** @type {string[]} */ const odd = [];
  /** @type {string[]} named by the contents, not written yet */ const waiting = [];
  /** @type {Array<{ title: string, after: string | null }>} the page, and the id of the letter it follows */ const added = [];
  /** @type {Array<{ id: string, from: string, to: string }>} */ const renamed = [];
  const say = (/** @type {string} */ s) => odd.push(shelf.index + ': ' + s);
  const free = new Map(letters.map((l) => [l.id, l]));
  const take = (/** @type {(l: { id: string, title: string, preface: boolean }) => boolean} */ is) => { for (const l of free.values()) if (is(l)) { free.delete(l.id); return l; } return null; };
  const seen = new Set();
  const placed = rows.map((row) => {
    const page = pages.get(row.title);
    if (!page) { if (take((l) => plain(l.title) === plain(row.title))) say('the contents still name “' + row.title + '” but its page is gone'); else waiting.push(row.title); return null; }
    if (seen.has(page.title)) { say('the contents name “' + page.title + '” twice'); return null; }
    seen.add(page.title);
    const same = take((l) => plain(known.siteTitle(l.title)) === plain(page.title));
    return { row, page, letter: same };
  }).filter((x) => x !== null);
  for (const p of placed) {                                     // a page the app has under another name: moved on the site
    if (p.letter) continue;
    p.letter = take((l) => known.pageid(known.siteTitle(l.title)) === p.page.pageid || known.redirect(known.siteTitle(l.title)) === p.page.title);
    if (p.letter) renamed.push({ id: p.letter.id, from: p.letter.title, to: p.page.title });
  }
  for (const l of free.values()) if (!(known.unlisted && known.unlisted(l.title)) && !odd.some((o) => o.includes('“' + known.siteTitle(l.title) + '”') || o.includes('“' + l.title + '”'))) say('“' + l.title + '” is no longer in the contents');
  let last = /** @type {string | null} */ (null);
  const order = letters.map((l) => l.id);
  for (const p of placed) {
    if (p.letter) {
      if (last !== null && order.indexOf(p.letter.id) < order.indexOf(last)) say('“' + p.page.title + '” stands at another place in the contents than in the app');
      if (p.letter.preface !== p.row.preface) say('“' + p.page.title + '” moved between the preface and the letters');
      last = p.letter.id;
      continue;
    }
    if (p.row.preface) { say('a new letter before the contents, “' + p.page.title + '”'); continue; }
    added.push({ title: p.page.title, after: last });
  }
  return { added, renamed, waiting, odd };
}
