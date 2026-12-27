/* ═══════════════════════════════════════════════════════════════════════
   latest-made — the newest thing in each of the reader's own lists. Cluster D
   ═══════════════════════════════════════════════════════════════════════
   The Library's rows say it ("John 3:16 · today"), so what a reader
   just made is seen to be there and is one tap away: each list opens newest
   first. The words are the place's own name, as the lists themselves say it.
   A letter's title comes from the lazy letter files; until they land the
   resolvers make a name of its id, and a row then says nothing.
   ═══════════════════════════════════════════════════════════════════════ */

import { keyOrder } from './made-place.js';
import { markSourceLabel, noteSourceLabel } from './note-source.js';
import { isCountedMark } from './mark-kinds.js';
import { psalmName } from './chapter-name.js';

/** The label, or '' for a letter whose title has not loaded. @param {any} label @param {any} key */
const named = (label, key) => {
  const [kind, id] = String(key || '').split(':'), text = String(label || '').trim(), find = /** @type {any} */ (globalThis).findEntryContext;
  if (/^(letter|wtlb|blessed|holy-days)$/.test(kind) && !(typeof find === 'function' && find(id, kind)?.title)) return '';
  return /^[a-z-]+:/.test(text) ? '' : text;
};
/** @param {any} x */
const stamp = (x) => (x ? x.updated || x.created || 0 : 0);
/** A highlight and a journal page stand by the day they were made: a new color, or a word mended, does not make one the newest. @param {any} x */
const made = (x) => (x ? x.created || x.updated || 0 : 0);
/** @param {any[]} list */
const newest = (list, at = stamp) => list.reduce((best, x) => (at(x) > at(best) ? x : best), null);

/**
 * @returns {Record<'notes' | 'highlights' | 'bookmarks' | 'journal' | 'links', { name: string, ts: number } | null>}
 */
export function latestMade() {
  const g = /** @type {any} */ (globalThis);
  /** @param {string} name @param {any} ts */
  const said = (name, ts) => (name ? { name, ts } : null);
  const all = (/** @type {string} */ store) => (g[store] && typeof g[store].all === 'function' ? g[store].all() || {} : {});
  /** The newest in a store, whether it keeps a list or a map. @param {string} store @param {typeof stamp} [at] */
  const newestIn = (store, at) => newest(Object.values(all(store)), at);

  const note = newestIn('NoteStore');
  const marks = Object.entries(all('AnnotationStore')).flatMap(([key, list]) => (list || []).filter(isCountedMark).map((/** @type {any} */ a) => ({ key, a })));
  const mark = newest(marks.map((m) => m.a), made);
  // All of it, from where it begins: a mark over several verses is one segment for each.
  const markKeys = !mark ? [] : marks.filter((m) => m.a === mark || (mark.groupId && m.a.groupId === mark.groupId)).map((m) => m.key).sort(keyOrder);
  const bkm = newestIn('BookmarkStore'), entry = newestIn('JournalStore', made), link = newestIn('LinkStore');
  const ends = link ? [link.source, link.target].map((e) => psalmName(e && e.label).trim()) : [];
  const entryTitle = entry && g.JournalHelpers && typeof g.JournalHelpers.entryDisplayTitle === 'function' ? g.JournalHelpers.entryDisplayTitle(entry) : entry && entry.title;

  return {
    notes: note ? said(named(noteSourceLabel(note), (note.keys || [])[0]), stamp(note)) : null,
    highlights: mark ? said(named(markSourceLabel(markKeys), markKeys[0]), made(mark)) : null,
    bookmarks: bkm ? said(psalmName(bkm.label), stamp(bkm)) : null,
    journal: entry ? said(entryTitle || 'Untitled', made(entry)) : null,
    links: link && ends[0] && ends[1] ? said(ends.join(' and '), stamp(link)) : null,
  };
}
