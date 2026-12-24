/* ═══════════════════════════════════════════════════════════════════════
   journal-here: what the reader wrote in his journal about a page
   ═══════════════════════════════════════════════════════════════════════
   An entry is about a letter or a chapter when it holds a card or a passage of
   it, a note or a bookmark made there, or names it in his own words ("John 15
   again this morning": written-refs.js). The end of that page lists it
   (ui/components/JournalHere.jsx).

   Read from the entries themselves and kept nowhere: an entry written years
   ago is found as one written today is. */

import { writtenRefs } from './written-refs.js';

/** The Matthew Study Bible's chapter and the Bible's are one chapter. @param {any} id */
const book = (id) => String(id).replace(/-plain$/, '');
const chapter = (/** @type {any} */ id, /** @type {any} */ n) => 'chapter:' + book(id) + ':' + n;

/** The page a card stands for: "letter:one/chosen-by-god", "chapter:john:15". @param {any} card a letter-card or chapter-card @returns {string} */
export const pageOfCard = (card) => (card.type === 'letter-card' ? 'letter:' + card.volKey + '/' + card.letterId : chapter(card.bookId, card.chapter));

/** The entry begun on a page earlier today, which "Write in your journal" goes on with: the first card in it is that page's. The newest,
 * where "New entry" began a second. @param {any} card @returns {string | undefined} its id */
export function begunToday(card) {
  const page = pageOfCard(card), day = (/** @type {any} */ t) => new Date(t).toDateString(), today = day(Date.now());
  const his = JournalStore.all().filter((/** @type {any} */ e) => {
    const first = day(e.created) === today && (e.blocks || []).find((/** @type {any} */ b) => /^(letter|chapter)-card$/.test(b.type));
    return first && pageOfCard(first) === page;
  }).sort((/** @type {any} */ a, /** @type {any} */ b) => b.created - a.created);
  return his[0] && his[0].id;
}

/** An entry is a new object whenever it changes, so what was read from it holds as long as it does.
 * @type {WeakMap<object, { pages: Set<string>, made: string[] }>} */
const read = new WeakMap();
let begun = false;

/** The pages an entry names, and the notes and bookmarks it holds (where those were made is asked each time). @param {any} entry */
function pagesOf(entry) {
  const had = read.get(entry);
  if (had) return had;
  const pages = new Set(), made = /** @type {string[]} */ ([]);
  const named = (/** @type {any} */ text) => { for (const { go } of writtenRefs(String(text || ''))) pages.add(chapter(go.bookId, go.chapter)); };
  for (const key of JournalHelpers.collectRefs(entry)) {
    if (key.startsWith('scripture:')) named(key.slice(10));
    else if (key.startsWith('chapter:')) pages.add(chapter(...(/** @type {[string, string]} */ (key.slice(8).split(':')))));
    else if (key.startsWith('letter:')) pages.add(key);
    else if (/^(note|bookmark):/.test(key)) made.push(key);
  }
  named(entry.title);
  for (const b of entry.blocks || []) {
    if (b.type === 'verse-block' && b.bookId && b.chapter != null) pages.add(chapter(b.bookId, b.chapter));
    else if (b.type !== 'verse-block') { named(b.text); named(b.caption); }
  }
  const out = { pages, made };
  read.set(entry, out);
  return out;
}

/** The page a note or a bookmark was made on, or ''. @param {string} key */
function madeOn(key) {
  const at = /** @type {any} */ (JournalHelpers.refKeyToEndpoint(key));
  if (!at) return '';
  if (at.bookId && at.chapter != null) return chapter(at.bookId, at.chapter);
  if (at.type === 'study-letter') return 'letter:study/' + at.studyChapterId;
  const col = COL_BY_LETTER_SC.get(at.screen);
  return col ? 'letter:' + col.volKey + '/' + (at.letterId || at.entryId) : '';
}

/** Has the journal been read through once? Years of it take a moment, so the first time is not while a page is drawn. */
export const journalRead = () => begun;
export function readJournal() {
  if (typeof JournalStore === 'undefined' || !JournalStore.isReady()) return;
  JournalStore.all().forEach(pagesOf);
  begun = true;
}

/** His entries about a page, newest first. @param {string} page @returns {any[]} */
export function entriesAt(page) {
  return JournalStore.all().filter((/** @type {any} */ e) => { const { pages, made } = pagesOf(e); return pages.has(page) || made.some((k) => madeOn(k) === page); })
    .sort((/** @type {any} */ a, /** @type {any} */ b) => (b.created || b.updated || 0) - (a.created || a.updated || 0));
}
