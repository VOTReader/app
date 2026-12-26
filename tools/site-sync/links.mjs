/**
 * site-sync: an address on either website, as the place in the app that holds the same page.
 *
 *   makeLinker(corpus).link(url) -> { collection, letterTitle, excerpt? } | null
 *
 * null: the app has no page of its own for it (another website, a picture, an index page), so the row opens the site.
 * An address may quote the words it points at (#:~:text=...): they become the excerpt the reader lands on, taken from
 * the letter itself, so a quotation that is not in the letter is never shipped.
 * Hidden Manna is no target: a link to one of its pages is null here and is never named.
 */
import { buildRegistry } from '../corpus-links.js';
import { SITE_ALIASES, COMPILATION_PAGES, wikiAnchor } from '../../app/src/main/assets/src/utils/site-link.js';
import { blockReadText } from '../../app/src/main/assets/src/utils/segment-dom-text.js';
import { foldSpace } from './wikitext.mjs';

/** Compilation entries whose section the site heads differently. @type {Record<string, string>} */
export const SECTION_ALIASES = { 'Bound by The Word': 'Back Cover: "Bound by The Word"' };

const plain = (/** @type {string} */ s) => foldSpace(s.replace(/_/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...')).trim().toLowerCase();
const SITE = /^(?:https?:)?\/\/(?:www\.)?thevolumesoftruth\.com\/(?:index\.php(?:5)?\?title=)?(.*)$/i;
const decode = (/** @type {string} */ s) => { try { return decodeURIComponent(s); } catch (_e) { return s; } };

/** @param {{ globals: Record<string, any>, hiddenMannaTitles: string[] | null }} corpus @param {Record<string, string>} [redirects] the site's own */
export function makeLinker(corpus, redirects = {}) {
  const { reg } = buildRegistry(corpus.globals);
  const deny = new Set((corpus.hiddenMannaTitles || []).map(plain));
  /** @type {Map<string, any>} page title -> registry row */ const pages = new Map();
  /** @type {Map<string, Map<string, any>>} compilation page -> section anchor -> row */ const sections = new Map();
  const alias = new Map(Object.entries(SITE_ALIASES).map(([app, site]) => [app, site]));
  for (const [key, row] of reg) {
    if (row.former) { if (!pages.has(plain(row.former))) pages.set(plain(row.former), { collection: row.col.registryLabel, letterTitle: row.title, item: row.item }); continue; }
    const collection = key.slice(0, key.lastIndexOf('::' + row.title));
    if (collection === 'null') continue;
    const place = { collection, letterTitle: row.title, item: row.item };
    const comp = row.col && COMPILATION_PAGES[row.col.registryLabel];
    if (comp) {
      if (!sections.has(plain(comp))) sections.set(plain(comp), new Map());
      sections.get(plain(comp))?.set(wikiAnchor(SECTION_ALIASES[row.title] || row.title), place);
      continue;
    }
    if (row.col && row.col.volKey === 'holydays' && pages.has(plain(row.title))) continue;   // a copy: the letter itself is the target
    if (/answers/i.test(row.volKey || '')) continue;
    pages.set(plain(alias.get(row.title) || row.title), place);
  }

  /** The words a text fragment quotes, as they stand in the letter. @param {any} item @param {string} frag */
  const quoted = (item, frag) => {
    const parts = frag.split(',').map(decode);
    if (parts.length > 1 && /-$/.test(parts[0])) parts.shift();
    if (parts.length > 1 && /^-/.test(parts[parts.length - 1])) parts.pop();
    const texts = (item.blocks || []).map((/** @type {any} */ b) => foldSpace(blockReadText(b)).trim());
    const whole = foldSpace(parts[0]).trim();
    const at = texts.map((/** @type {string} */ t) => plain(t).indexOf(plain(whole)));
    const bi = at.findIndex((/** @type {number} */ x) => x >= 0);
    if (bi < 0) return '';
    const t = texts[bi], from = at[bi];
    if (parts.length === 1) return t.slice(from, from + whole.length);
    const end = /[.!?;:](?=[\s”"’]|$)/g;                        // from the first words to the end of their sentence
    end.lastIndex = from + whole.length;
    const m = end.exec(t);
    return t.slice(from, m ? m.index + 1 : t.length);
  };

  return {
    /** @param {string} url */
    link(url) {
      let path;
      if (url.startsWith('wiki:')) path = url.slice(5);
      else { const m = SITE.exec(url); if (!m) return null; path = m[1]; }
      const hash = path.indexOf('#');
      const page = decode((hash < 0 ? path : path.slice(0, hash)).replace(/&.*$/, '')), after = hash < 0 ? '' : path.slice(hash + 1);
      const cut = after.indexOf(':~:text='), anchor = cut < 0 ? after : after.slice(0, cut), frag = cut < 0 ? '' : after.slice(cut + 8).replace(/&text=.*$/, '');
      const title = redirects[page.replace(/_/g, ' ')] || page;
      if (deny.has(plain(title))) return null;
      const place = sections.has(plain(title)) ? sections.get(plain(title))?.get(decode(anchor).replace(/ /g, '_')) || sections.get(plain(title))?.get(anchor)
        : pages.get(plain(title));
      if (!place) return null;
      const excerpt = frag ? quoted(place.item, frag) : '';
      return { collection: place.collection, letterTitle: place.letterTitle, ...(excerpt ? { excerpt } : {}) };
    },
    /** true when the page is one the tool must not touch @param {string} title */
    denied: (title) => deny.has(plain(title)),
  };
}
