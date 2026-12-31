/* ===================================================================
   Cross-app navigation index — flat list of every navigable destination (Bible chapter, Volume letter, WTLB entry, etc). LinkPicker's Browse and Recent rows, and what a search result becomes when a link is made to it.
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - buildNavIndex
   - contentDocToNavItem, refToNavItem, navItemOf
   - navItemPreview
   - navItemToEndpoint
   - buildSourceEndpoint
   =================================================================== */

/**
 * A navigable item in the index. Discriminated by `kind`; fields vary by
 * kind (bible-chapter has bookId/chapter; letter has letterId/screen/
 * collection; study-chapter has bookId/chapter/verse; etc.). The shape is
 * intentionally loose — typed as `any` here because callers branch on
 * `kind` and access kind-specific fields. Q5+ could tighten this to a
 * proper discriminated union if test coverage exists to verify the
 * narrowing.
 *
 * @typedef {any} NavItem
 */

/**
 * Build (or return cached) the flat nav index. Memoizes on
 * `window.__NAV_INDEX` — subsequent calls return the same array reference.
 * Items: Bible chapters from `_allBooks()`, letters/entries from every
 * COLLECTION, Matthew study chapters, plus Bible Study (non-Matthew)
 * chapters.
 *
 * The memo is SIGNATURE-GUARDED: the corpora are lazy-loaded, so an index
 * built before (say) the Bible bundle landed would otherwise be missing all
 * 1,189 chapters FOREVER (the cache never expired — a picker opened early
 * permanently lost whole corpora until an app reload). When a corpus count
 * changes, the index rebuilds once and re-memoizes.
 *
 * @returns {NavItem[]}
 */
import { bibleHlKey, entryHlBase } from './hl-keys.js';
import { chapterName } from './chapter-name.js';
import { inReadersBible } from '../data/translations.js';
import { resolveVerseText } from '../data/scripture-resolution.js';
import { pageIn } from './collection-pages.js';
import { excerptBlocks } from './excerpt-pieces.js';

export function buildNavIndex() {
  const sig = Object.keys(_allBooks()).length
    // Total LETTERS across every collection, not COLLECTIONS.length (a static
    // 15) — a lazy corpus (e.g. bundle-a-vot) landing more letters into an
    // already-registered collection left that count unchanged, so the memo
    // never rebuilt and the new letters stayed invisible to the picker
    // until an app reload (F19).
    + ':' + (typeof COLLECTIONS !== 'undefined' ? COLLECTIONS.reduce((n, c) => n + colLetterArr(c).length, 0) : 0)
    + ':' + (Array.isArray(window.BIBLE_STUDIES) ? window.BIBLE_STUDIES.length : 0)
    + ':' + (_matthew() ? 1 : 0);
  if (window.__NAV_INDEX && window.__NAV_INDEX_SIG === sig) return window.__NAV_INDEX;
  const items = [];

  /* Bible books → chapters. Each book gets a chapter-level entry. */
  const books = _allBooks();
  Object.values(books).forEach(book => {
    if (!book || !book.chapters) return;
    book.chapters.forEach(ch => {
      items.push({
        kind: 'bible-chapter',
        bookId: book.id,
        chapter: ch.num,
        label: chapterName(book.title, ch.num),
        category: bookCategory(book.id),
        title: book.title
      });
    });
  });

  /* Letters / entries via COLLECTIONS registry. */
  const NAV_KIND = { letter: 'letter', wtlb: 'wtlb-entry', blessed: 'blessed-entry', 'holy-days': 'holy-days-entry' };

  for (const col of COLLECTIONS) {
    const navKind = NAV_KIND[col.kind] || 'letter';
    const isLetter = navKind === 'letter';
    const category = col.volKey === 'holydays' ? 'Holy Days' : col.label;

    const pref = colPreface(col);
    if (pref && pref.id) {
      items.push({
        kind: navKind, collection: col.label, volKey: col.volKey, screen: col.letterScreen,
        letterId: pref.id, letterNum: 0,
        label: pref.title, category: category, title: pref.title
      });
    }

    colLetterArr(col).forEach(entry => {
      const item = {
        kind: navKind, collection: col.label, volKey: col.volKey, screen: col.letterScreen,
        label: entry.title, category: category, title: entry.title
      };
      if (isLetter) { item.letterId = entry.id; item.letterNum = entry.num; }
      else { item.entryId = entry.id; }
      items.push(item);
    });
  }

  /* Bible / Letter Studies (non-Matthew) — More Than a Man, Lamb of God, etc.
     Each chapter is its own target since these can be linked to with verse-
     like granularity (excerpt picker handles text-range selection). */
  if (Array.isArray(window.BIBLE_STUDIES)) {
    window.BIBLE_STUDIES.forEach(study => {
      if (!study || !Array.isArray(study.chapters)) return;
      study.chapters.forEach(ch => {
        if (!ch || !ch.id) return;
        const chTitle = ch.title || ('Chapter ' + (ch.num != null ? ch.num : ch.id));
        items.push({
          kind: 'study-letter-chapter',
          collection: study.title || 'Bible Study',
          screen: 'bible-study-chapter',
          studyId: study.slug || study.id,
          studyChapterId: ch.id,
          letterId: ch.id, // for openLinkPicker compat
          chapterNum: ch.num,
          label: chTitle,
          category: 'Bible Studies',
          title: chTitle
        });
      });
    });
  }

  /* Matthew Study Bible chapters. */
  var _m = _matthew();
  if (_m && Array.isArray(_m.chapters)) {
    _m.chapters.forEach(ch => {
      items.push({
        kind: 'study-chapter',
        bookId: 'matthew', chapter: ch.num,
        screen: 'matthew-ch',
        label: 'Matthew Study Bible — Chapter ' + ch.num + (ch.title ? ': ' + ch.title : ''),
        category: 'Bible Studies', title: ch.title || ('Chapter ' + ch.num)
      });
    });
  }

  window.__NAV_INDEX = items;
  window.__NAV_INDEX_SIG = sig;
  return items;
}

/**
 * What was read lately, newest first, as the picker's rows: a page this index does not hold is left out.
 * @param {any[]} history @returns {any[]}
 */
export function readLately(history) {
  const items = buildNavIndex(), out = new Set();
  for (const h of history.slice(0, 40)) {
    const col = COLLECTIONS.find((c) => c.indexScreen === h.volumeScreen);
    const it = items.find((x) => (h.type === 'chapter' ? x.bookId === h.bookId && x.chapter === h.chapterNum
      : h.type === 'letter' ? col && x.volKey === col.volKey && (x.letterId || x.entryId) === h.letterId : h.studyChapterId && x.studyChapterId === h.studyChapterId));
    if (it) out.add(it);
  }
  return [...out].slice(0, 8);
}

/** @param {any} it a chapter's nav item @returns {any} its chapter; none while its book is not loaded */
function chapterOf(it) {
  const book = it.kind === 'study-chapter' ? _matthew() : _allBooks()[it.bookId];
  return book && book.chapters && book.chapters.find((/** @type {any} */ c) => c.num === it.chapter);
}

/** @param {any} it a chapter's nav item @returns {any[]} its verses */
function versesOf(it) {
  const ch = chapterOf(it);
  return ch ? ch.verses || (ch.sections || []).flatMap((/** @type {any} */ s) => s.verses) : [];
}

/**
 * A place in the Bible as a nav item: a verse, a run of verses, or a chapter. A run that goes on into another chapter
 * (`on`) keeps its whole name and is lit to the end of the chapter it opens in, as a search result is.
 * @param {string} bookId  'matthew' is the Study Bible's, 'matthew-plain' the Bible's own
 * @param {number} chapter @param {number | null | undefined} verse @param {number | null | undefined} verseEnd
 * @param {string} label @param {string} [title] @param {boolean} [on]
 * @returns {NavItem}
 */
function bibleItem(bookId, chapter, verse, verseEnd, label, title = label, on = false) {
  /** @type {any} */
  const it = bookId === 'matthew'
    ? { kind: 'study-chapter', bookId, chapter, screen: 'matthew-ch', label, category: 'Study Bible', title: 'Matthew' }
    : { kind: 'bible-chapter', bookId, chapter, label, category: bookCategory(bookId), title };
  if (verse) it.verse = verse;
  const end = on ? (versesOf(it).slice(-1)[0] || {}).n : verseEnd;
  if (verse && end > verse) it.verseEnd = end;
  return it;
}

/** A page of the index by its collection and its id, or by its study's. @param {string | null | undefined} volKey @param {string} id @returns {NavItem | null} */
export function navItemOf(volKey, id) {
  return buildNavIndex().find((i) => (volKey ? i.volKey === volKey && (i.letterId || i.entryId) === id : i.studyChapterId === id)) || null;
}

/**
 * What a reference typed whole becomes, from the parse its card holds (search/ref-parser.js): "john 3:16", "love chapter",
 * "v2 l5". Null for a letter that is not there, for a book, which has no one place, and for a whole chapter not loaded yet.
 * @param {any} r @param {boolean} [whole]  a chapter is linked by its verses, first to last, so the link shows in it
 * @returns {NavItem | null}
 */
export function refToNavItem(r, whole = false) {
  if (r.kind === 'ref-letter') {
    const col = COLLECTIONS.find((c) => c.searchVolId === r.volumeId);
    return col && r.letterId ? navItemOf(col.volKey, r.letterId) : null;
  }
  if (!r.chapter) return null;
  const on = r.chapterEnd > r.chapter;
  const label = chapterName(r.bookTitle, r.chapter + (r.verseStart ? ':' + r.verseStart : '')
    + (on ? '-' + r.chapterEnd + (r.verseEnd ? ':' + r.verseEnd : '') : r.verseEnd ? '-' + r.verseEnd : ''));
  const chapterOnly = whole && !r.verseStart;
  const it = bibleItem(/^matthew/.test(r.bookId) ? (r.study ? 'matthew' : 'matthew-plain') : r.bookId, r.chapter,
    chapterOnly ? 1 : r.verseStart, r.verseEnd, label, r.bookTitle, on || chapterOnly);
  return chapterOnly && !it.verseEnd ? null : it;
}

/**
 * Map a MiniSearch content doc (VotSearchMini.search result `.doc`) to a
 * NavItem the LinkPicker can convert via navItemToEndpoint — what a tapped
 * search result becomes.
 *
 *   verse docs        → synthesized chapter+verse item (Matthew study verses
 *                       route to the study edition)
 *   passage docs      → the same with its last verse: a Bible story found whole
 *   letter/entry docs → the REAL nav item looked up by id (heading
 *                       disambiguates id collisions across collections);
 *                       null for a letter that has none
 *   bible-study docs  → the study-chapter item (studyId + chapterNum)
 *
 * @param {any} doc
 * @returns {NavItem | null}
 */
export function contentDocToNavItem(doc) {
  if (!doc) return null;
  if (doc.kind === 'verse' || doc.kind === 'passage') {
    const study = doc.volumeId === 'matthew-study';
    return bibleItem(study ? 'matthew' : doc.bookId, doc.chapterNum, doc.verseNum, doc.verseEnd,
      study ? 'Matthew ' + doc.chapterNum + ':' + doc.verseNum : doc.ref, undefined, doc.chapterEnd > doc.chapterNum);
  }
  const items = buildNavIndex();
  const kind = { letter: 'letter', wtlb: 'wtlb-entry', blessed: 'blessed-entry', 'holy-day': 'holy-days-entry', answers: 'wtlb-entry' }[/** @type {'letter'} */ (doc.kind)];
  if (kind) {
    const matches = items.filter((i) => i.kind === kind && (i.letterId || i.entryId) === doc.letterId);
    return matches.find((i) => i.collection === doc.heading) || matches[0] || null;
  }
  if (doc.kind === 'bible-study') {
    return items.find((i) => i.kind === 'study-letter-chapter' && i.studyId === doc.letterId && i.chapterNum === doc.chapterNum) || null;
  }
  return null;
}

/**
 * bookId -> position in BIBLE_BOOK_LIST, the canonical Bible order built by
 * index.html's __finishBibleInit. Empty until the Bible bundle has landed.
 * @returns {Map<string, number>}
 */
function canonicalBookRanks() {
  const list = (typeof BIBLE_BOOK_LIST !== 'undefined' && Array.isArray(BIBLE_BOOK_LIST)) ? BIBLE_BOOK_LIST : [];
  const ranks = new Map();
  list.forEach((book, i) => { if (book && book.id && !ranks.has(book.id)) ranks.set(book.id, i); });
  return ranks;
}

/**
 * Group the nav index into the Browse drill-down tree the LinkPicker's
 * Browse mode renders — the same top-down hierarchy the app's own menus
 * use, so finding a link target works exactly like navigating the app.
 *
 * @returns {{
 *   bibleBooks: Array<{bookId:string,title:string,category:string,chapters:NavItem[]}>,
 *   matthewChapters: NavItem[],
 *   collections: Array<{label:string,entries:NavItem[]}>,
 *   studies: Array<{label:string,chapters:NavItem[]}>
 * }}
 */
export function buildNavTree() {
  const items = buildNavIndex();
  const bibleBooks = [];
  const bookMap = new Map();
  const colMap = new Map();   // insertion order == COLLECTIONS registry order
  const studyMap = new Map();
  const matthewChapters = [];
  for (const it of items) {
    if (it.kind === 'bible-chapter') {
      // bookId 'matthew' is the STUDY edition (it lives in _allBooks so refs
      // resolve); in the tree it has its own "Matthew Study Bible" root —
      // listing it under The Holy Bible would show two identical "Matthew"
      // rows ('matthew-plain' is the plain-Bible one).
      if (it.bookId === 'matthew') continue;
      let b = bookMap.get(it.bookId);
      if (!b) {
        b = { bookId: it.bookId, title: it.title, category: it.category, chapters: [] };
        bookMap.set(it.bookId, b);
        bibleBooks.push(b); // encounter order; sorted canonically below
      }
      b.chapters.push(it);
    } else if (it.kind === 'study-chapter') {
      matthewChapters.push(it);
    } else if (it.kind === 'study-letter-chapter') {
      if (!studyMap.has(it.collection)) studyMap.set(it.collection, []);
      studyMap.get(it.collection).push(it);
    } else {
      if (!colMap.has(it.category)) colMap.set(it.category, []);
      colMap.get(it.category).push(it);
    }
  }
  // The encounter order above is NOT canonical: _allBooks() is
  // { matthew, ...BOOKS }, and BOOKS iterates in books.js declaration order
  // (Ephesians first, Genesis 27th) with 'matthew-plain' appended LAST by
  // __finishBibleInit. BIBLE_BOOK_LIST (index.html) is the canonical order,
  // OT then NT with 'matthew-plain' in Matthew's place. A book it doesn't list
  // keeps its encounter order after the listed ones (Array#sort is stable);
  // before the Bible bundle lands the list is empty and nothing moves.
  const ranks = canonicalBookRanks();
  if (ranks.size) {
    const rankOf = (id) => (ranks.has(id) ? ranks.get(id) : Number.MAX_SAFE_INTEGER);
    bibleBooks.sort((a, b) => rankOf(a.bookId) - rankOf(b.bookId));
  }
  return {
    bibleBooks,
    matthewChapters,
    collections: Array.from(colMap, ([label, entries]) => ({ label, entries })),
    studies: Array.from(studyMap, ([label, chapters]) => ({ label, chapters })),
  };
}

/**
 * Resolve the preview text for a nav item — used by LinkPicker rows, and kept with the link.
 * Bible/study chapter items return the verse text (if `it.verse` set; the Bible's
 * in the reader's own Bible) OR the chapter title/first heading. Other kinds return ''.
 *
 * @param {NavItem} it
 * @returns {string}
 */
export function navItemPreview(it) {
  if (it.verse) {   // all the words of a range
    const say = it.kind === 'study-chapter' ? (/** @type {any} */ v) => v.text : inReadersBible(it.bookId, it.chapter);
    return versesOf(it).filter((/** @type {any} */ v) => v.n === it.verse || (v.n > it.verse && v.n <= it.verseEnd)).map(say).filter(Boolean).join(' ');
  }
  const ch = chapterOf(it);
  return (ch && (it.kind === 'study-chapter' ? ch.title : ch.sections && ch.sections[0] && ch.sections[0].heading)) || '';
}

/* W51: a picked range ("John 3:16-18") keeps its last verse, so the link
   opens on the whole span (use-navigate-to-link verseAnchorFor reads it). A
   single verse or a chapter gets no verseEnd at all. */
function verseEndOf(/** @type {any} */ it) {
  return (it.verse != null && typeof it.verseEnd === 'number' && it.verseEnd > it.verse) ? { verseEnd: it.verseEnd } : {};
}

/* The collection's volKey on a Volumes endpoint (w3, item 25). 23 letter ids
   are shared between collections (Holy Days repeats letters from the Volumes;
   WTLB and The Blessed share entry ids) and the label is display text, so the
   saved link names its collection by key; My Web's top rail places it by that
   scope before a bare id. Spread in only when known: an endpoint never
   carries `volKey: undefined`. */
function volKeyOf(volKey) { return volKey ? { volKey } : {}; }

/** A collection label -> its volKey through the registry; null when the registry does not know it. */
function volKeyOfLabel(label) {
  if (!label || typeof COLLECTIONS === 'undefined' || !Array.isArray(COLLECTIONS)) return null;
  const col = COLLECTIONS.find((c) => c && c.label === label);
  return col && col.volKey ? col.volKey : null;
}

/**
 * The corpus entry a letter / entry / Bible Study chapter NavItem names, from the corpora on the
 * page (its own collection first: 'introduction' is in WTLB One, Two and The Blessed), or null
 * when that corpus has not landed. A Recent item (RecentNavStore) can outlive the page it was
 * made on, so this is read at pick time, never kept on the item.
 *
 * @param {NavItem} it
 * @returns {any}
 */
export function entryOfNavItem(it) {
  if (!it) return null;
  if (it.kind === 'study-letter-chapter') {
    const studies = Array.isArray(window.BIBLE_STUDIES) ? window.BIBLE_STUDIES : [];
    const study = studies.find((s) => s && (s.slug || s.id) === it.studyId);
    const chapters = study && Array.isArray(study.chapters) ? study.chapters : [];
    return chapters.find((c) => c && c.id === it.studyChapterId) || null;
  }
  const id = it.letterId || it.entryId;
  if (!id || typeof COLLECTIONS === 'undefined' || !Array.isArray(COLLECTIONS)) return null;
  const own = COLLECTIONS.filter((c) => c && (it.volKey ? c.volKey === it.volKey : c.label === it.collection));
  for (const col of own.length ? own : COLLECTIONS) {
    const hit = pageIn(col, id);
    if (hit) return hit;
  }
  return null;
}

/**
 * The key's end of an entry's first words (utils/hl-keys.js blockId), or null when the entry is not at
 * hand. A whole-entry endpoint's key ends in it (address stage): after a block went in at the
 * top, ':0' would name the old first block, now the second. The link's icon stands on those words: 49 of the 72
 * study chapters begin with a heading, a picture or a prophecy, which hold none (or 29).
 * @param {NavItem} it @param {(it: NavItem) => any} entryOf
 * @returns {string | null}
 */
function topBlockIdOf(it, entryOf) {
  let e = null;
  try { e = entryOf(it); } catch (_e) { e = null; }
  const top = excerptBlocks(e).find((b) => !b.head);
  return top ? top.key : null;
}

/**
 * Convert a NavItem into a link-endpoint object — shape varies by kind
 * (bible / letter / wtlb / blessed / holy-days / study / study-letter).
 * Returns null on unknown kind. Used when the user picks a target in
 * LinkPicker; the endpoint is what gets persisted to LinkStore.
 * A letter, entry or Bible Study chapter target is keyed at its first block's id, so it needs
 * the entry: null while its corpus has not landed (never a key guessed from a place; the picker
 * loads the corpora and picks again).
 *
 * @param {NavItem} it
 * @param {(it: NavItem) => any} [entryOf]  the entry an item names (default entryOfNavItem)
 * @returns {any}  endpoint object | null
 */
export function navItemToEndpoint(it, entryOf = entryOfNavItem) {
  if (it.kind === 'bible-chapter') {
    const hasVerse = it.verse != null;
    const key = hasVerse ? bibleHlKey(it.bookId, it.chapter, it.verse) : ('bible:' + it.bookId + ':' + it.chapter);
    return {
      type: 'bible', key,
      bookId: it.bookId, chapter: it.chapter, verse: hasVerse ? it.verse : null,
      ...verseEndOf(it),
      label: it.label, preview: navItemPreview(it)
    };
  }
  if (it.kind === 'letter') {
    const top = topBlockIdOf(it, entryOf);
    if (top == null) return null;
    return {
      type: 'letter', key: 'letter:' + it.letterId + ':' + top,
      letterId: it.letterId, screen: it.screen, collection: it.collection,
      ...volKeyOf(it.volKey),
      label: it.label, preview: ''
    };
  }
  if (it.kind === 'wtlb-entry' || it.kind === 'blessed-entry' || it.kind === 'holy-days-entry') {
    const _type = it.kind === 'holy-days-entry' ? 'holy-days' : it.kind === 'blessed-entry' ? 'blessed' : 'wtlb';
    const top = topBlockIdOf(it, entryOf);
    if (top == null) return null;
    return {
      type: _type, key: entryHlBase(_type, it.entryId, it.volKey || volKeyOfLabel(it.collection)) + ':' + top,
      entryId: it.entryId, screen: it.screen, collection: it.collection,
      ...volKeyOf(it.volKey),
      label: it.label, preview: ''
    };
  }
  if (it.kind === 'study-chapter') {
    const v = it.verse || null;
    const key = v ? ('study:' + it.bookId + '-' + it.chapter + ':' + v) : ('study:' + it.bookId + '-' + it.chapter + ':0');
    return {
      type: 'study', key: key,
      bookId: it.bookId, chapter: it.chapter, verse: v,
      ...verseEndOf(it),
      screen: it.screen || 'matthew-ch',
      label: it.label, preview: navItemPreview(it)
    };
  }
  if (it.kind === 'study-letter-chapter') {
    // Bible-study chapter (non-Matthew). The hlKey shape mirrors letters
    // (`letter:{chapterId}:{first block id}`) so per-block link icons work in LetterView,
    // which is what renders these chapters via the letterShim.
    const top = topBlockIdOf(it, entryOf);
    if (top == null) return null;
    return {
      type: 'study-letter', key: 'letter:' + it.studyChapterId + ':' + top,
      letterId: it.studyChapterId,
      studyId: it.studyId, studyChapterId: it.studyChapterId,
      screen: it.screen || 'bible-study-chapter',
      collection: it.collection,
      label: it.label, preview: ''
    };
  }
  return null;
}

/** The last verse of a key's "16-18", kept beside the first as the verse picker keeps it. @param {string | undefined} part */
function verseEndIn(part) {
  const m = /^\d+-(\d+)$/.exec(part || '');
  return m ? { verseEnd: Number(m[1]) } : {};
}

/**
 * Build a SOURCE endpoint object from an hlKey + optional excerpt selection.
 * Parses the kind from the key prefix (bible/study/letter/wtlb/blessed/
 * holy-days/journal) and resolves the right screen/collection via
 * findEntryContext when applicable. Excerpt fields are spread in iff
 * sourceStart is provided.
 *
 * @param {string} sourceKey
 * @param {string | null | undefined} sourceLabel
 * @param {number | null | undefined} sourceStart
 * @param {number | null | undefined} sourceEnd
 * @param {string | null | undefined} sourceText
 * @returns {any}  source-endpoint object
 */
export function buildSourceEndpoint(sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText) {
  const parts = sourceKey.split(':');
  const excerpt = sourceStart != null ? { start: sourceStart, end: sourceEnd, text: sourceText } : {};
  if (parts[0] === 'bible') {
    const at = { type: 'bible', key: sourceKey, bookId: parts[1], chapter: parseInt(parts[2], 10), verse: parseInt(parts[3], 10), ...verseEndIn(parts[3]), label: sourceLabel || sourceKey };
    // All its verses say in the Bible he reads: whole verses, not words chosen in them, so it follows him into another Bible (link-end.js).
    const bare = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, '');
    return bare(sourceText) && bare(sourceText) === bare(resolveVerseText(at, inReadersBible(parts[1], parts[2]))) ? { ...at, text: sourceText } : { ...at, ...excerpt };
  }
  if (parts[0] === 'study') {
    // Matthew Study Bible verse. parts[1] is "matthew-N", parts[2] is verse
    const m = parts[1].match(/^(.+)-(\d+)$/);
    const bookId = m ? m[1] : 'matthew';
    const chapter = m ? parseInt(m[2], 10) : null;
    // a study note's suffix ("12-s0") parses to its verse; a chapter panel's
    // ("panel-s0") has none and opens the chapter (n6-11)
    const vn = parts[2] ? parseInt(parts[2], 10) : NaN;
    const verse = vn > 0 ? vn : null;
    return { type: 'study', key: sourceKey, bookId, chapter, verse, ...verseEndIn(parts[2]), screen: 'matthew-ch', label: sourceLabel || sourceKey, ...excerpt };
  }
  // letter / wtlb / blessed / holy-days — look up so the source endpoint
  // carries the right screen + studyId so it can be navigated back to.
  // Pass parts[0] as a kind-hint so id collisions across collections (e.g.
  // "devotion" is a Letter to the Little Flock and an entry of WTLB One)
  // resolve to the collection that matches the source key's prefix.
  if (parts[0] === 'letter' || parts[0] === 'wtlb' || parts[0] === 'blessed' || parts[0] === 'holy-days') {
    const ctx = findEntryContext(parts[1], parts[0]);
    const id = (ctx && ctx.id) || parts[1];   // the entry's own: a key's can name its collection too (hl-keys.js keyIdOf)
    if (ctx && ctx.kind === 'study-letter') {
      return {
        type: 'study-letter', key: sourceKey,
        letterId: id, studyId: ctx.studyId, studyChapterId: ctx.studyChapterId,
        screen: ctx.screen, collection: ctx.collection,
        label: sourceLabel || ctx.title, ...excerpt
      };
    }
    if (ctx) {
      // `base` carries either letterId OR entryId based on ctx.kind; the
      // /** @type {any} */ cast keeps TS from rejecting the conditional
      // field assignment (would otherwise infer a strict literal shape).
      /** @type {any} */
      const base = {
        type: ctx.kind, key: sourceKey, screen: ctx.screen,
        collection: ctx.collection, ...volKeyOf(volKeyOfLabel(ctx.collection)),
        label: sourceLabel || ctx.title, ...excerpt
      };
      if (ctx.kind === 'letter') base.letterId = id;
      else base.entryId = id;
      return base;
    }
    // Fallback: keep prior shape so we degrade gracefully on unknown ids
    if (parts[0] === 'letter') return { type: 'letter', key: sourceKey, letterId: id, label: sourceLabel || sourceKey, ...excerpt };
    if (parts[0] === 'wtlb')   return { type: 'wtlb',   key: sourceKey, entryId: id,  label: sourceLabel || sourceKey, ...excerpt };
    return { type: parts[0], key: sourceKey, label: sourceLabel || sourceKey, ...excerpt };
  }
  if (parts[0] === 'journal') {
    // journal:<entryId>:<blockIdx>  — the user's own journal entry can be
    // a link source. The endpoint navigates back to the entry viewer.
    const eid = parts[1];
    let label = sourceLabel;
    if (!label && typeof JournalStore !== 'undefined') {
      const je = JournalStore.get(eid);
      if (je && typeof JournalHelpers !== 'undefined') {
        label = 'Journal · ' + (JournalHelpers.entryDisplayTitle(je) || 'Untitled');
      }
    }
    return { type: 'journal', key: sourceKey, entryId: eid, screen: 'journal-viewer', label: label || sourceKey, ...excerpt };
  }
  return { type: parts[0], key: sourceKey, label: sourceLabel || sourceKey, ...excerpt };
}

