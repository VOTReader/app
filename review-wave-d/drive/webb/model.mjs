// the web's own modules over its real data, without a browser: what is counted, named, sent and read back
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
globalThis.window = globalThis; globalThis.location = { search: '', href: 'http://x/' };
const A = '/home/user/app/app/src/main/assets/src/';
export const S = A + 'utils/scripture-web/';
export const { decodeGraph } = await import(S + 'decode.js');
export const g = decodeGraph(runInNewContext(readFileSync(A + 'data/scripture-web-data.js', 'utf8') + ';SCRIPTURE_WEB_DATA', {}));
export const pick = await import(S + 'pick.js');
export const ds = await import(S + 'describe.js');
export const pm = await import(S + 'panel-model.js');
export const wl = await import(S + 'web-link.js');
export const rp = await import(S + 'ref-parse.js');
export const places = await import(S + 'places.js');
export const filters = await import(S + 'filters.js');
export const fs = await import(S + 'focus-state.js');
export const vc = await import(S + 'vot-citations.js');
await import(A + '../search-data.js');
const { takeReaderWords } = await import(A + 'search/search-data.js');
takeReaderWords(JSON.parse(readFileSync(A + '../search-words.json', 'utf8')));
export const { parseReference } = await import(A + 'search/ref-parser.js');
export const vid = (book, ch, v) => { const bi = rp.bookIndexOf(g, book); const row = g.chapters.find((c) => c[0] === bi && c[1] === ch); return row[2] + v - 1; };
export const ref = (v) => pick.refOfVerse(g, v).label;
/** the hook's own reading of an address (use-shared-passage-link.js) */
export function readLink(url) {
  const u = new URL(url), s = u.search;
  const web = /[?&]web=(verse|chapter)(?:s:(\d+))?(?:&|$)/.exec(s) || [];
  const [, bookId, chapter, verse] = decodeURIComponent(/[?&]p=([^&]+)/.exec(s)[1]).split(':');
  if (web[1] === 'verse') return { verse: { bookId, chapter: +chapter, verse: +verse, verseEnd: web[2] && +verse + +web[2] - 1 } };
  if (web[1] === 'chapter') return { book: bookId, chapter: +chapter };
  return null;
}
