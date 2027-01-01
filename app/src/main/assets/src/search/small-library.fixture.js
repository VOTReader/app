/* A small library for a test: a few verses and letters put where the app keeps its own, under search's own tables. */
import './search-tables.fixture.js';

const g = /** @type {any} */ (globalThis);
/** What the last library put on the page. @type {string[]} */ let there = [];

/** One entry of a collection: its title, its words, and anything else it carries. @param {any} e @param {number} i @param {boolean} prose */
const entry = ({ title, text, ...more }, i, prose) => ({
  id: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), num: i + 1, title, ...(prose ? { blocks: [{ segments: [{ v: text }] }] } : { paragraphs: [{ text }] }), ...more,
});

/** Verses in order, or by their numbers. @param {string[] | Record<number, string>} v */
const verses = (v) => Object.entries(v).map(([n, text]) => ({ n: +n + (Array.isArray(v) ? 1 : 0), text }));

/**
 * Puts a library on the page in place of the last one.
 * @param {{ bible?: Record<string, Record<number, any>>, [collection: string]: any }} of
 *   `bible`: book, chapter, its verses in order or by their numbers, or under their headings ({ 'The Flood': { 17: ... } }). Any other name is a collection's id in
 *   search-data.js (v1, timothy, wtlb1 ...) or `answers`, and holds its entries: { title, text, date ... }.
 */
export function library({ bible = {}, ...collections }) {
  const D = window.VotSearchData;
  for (const k of there) delete g[k];
  // (the Bibles in other tongues are there, and empty: no line typed in one waits for its file)
  there = ['BOOKS', 'BIBLE_RVR', 'BIBLE_ORIG'];
  for (const k of there) g[k] = {};
  for (const [book, chapters] of Object.entries(bible)) {
    const id = book === 'matthew' ? 'matthew-plain' : book;   // (the Study Bible has the plain name)
    g.BOOKS[id] = { id, title: D.BOOK_DISPLAY[book], chapters: Object.entries(chapters).map(([num, c]) => ({
      num: +num, sections: typeof Object.values(c)[0] === 'string' ? [{ heading: '', verses: verses(c) }] : Object.entries(c).map(([heading, v]) => ({ heading, verses: verses(v) })),
    })) };
  }
  for (const [id, entries] of Object.entries(collections)) {
    const name = id === 'answers' ? 'ANSWERS' : D.VOLUME_COLLECTIONS.find((/** @type {any} */ c) => c.id === id).dataVar;
    g[name] = entries.map((/** @type {any} */ e, /** @type {number} */ i) => entry(e, i, !/^(?:wtlb\d|blessed|holydays|answers)$/.test(id)));
    there.push(name);
  }
}

/** The places a search found, in order: "John 3:16", "Volume One · Letter 2". @param {any} found */
export const refs = (found) => found.results.map((/** @type {any} */ r) => r.doc.ref);
