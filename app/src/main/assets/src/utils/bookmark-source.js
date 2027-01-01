/* ===================================================================
   Bookmark source-label + source-endpoint resolution — converts a bookmark
   hlKey into a human label and a navigation endpoint
   ===================================================================
   Bundled into bundle-d via _entry-d.js.

   The app shell (AppShellSheets), SelectionToolbar, JournalInsertSheet,
   journal-helpers, BookmarksScreen and HighlightsScreen all read them as free
   globals. They are the bookmark twin of utils/note-source.js.

   Bundled helpers:
   - _bookTitle
   - isTextKind
   - _bookmarkSourceLabel
   - _bookmarkSourceEndpoint
   - bookmarkEndpoint (where a page's bookmark opens)
   - _bookmarkWords (the name and the words of a page's bookmark, for BookmarkStore)
   - bookmarkPlace (where on its page it opens)
   - _bookmarkSourcePlace (W2, the UI pass: where it is, for a row's meta line)
   =================================================================== */

import { itemNumber } from './item-noun.js';
import { chapterName } from './chapter-name.js';
import { placeName } from './reading-order.js';
import { pageKeyOf, sharedIdOf } from './hl-keys.js';
import { foldLower } from './fold-accents.js';
import { findInList, typedWords } from './list-find.js';
import { placeNamed } from './made-place.js';
import { BIBLE_BOOKS } from '../data/canon-books.js';

/**
 * Display title for a Bible book id ('1corinthians' → '1 Corinthians'), from
 * the fixed table: the notes and bookmarks are listed before the Bible is in.
 * An id that is not in it (the study's 'matthew') is title-cased.
 *
 * @param {string} bookId
 * @returns {string}
 */
export function _bookTitle(bookId) {
  const book = BIBLE_BOOKS.find((b) => b[0] === bookId);
  return book ? book[1] : _named(bookId);
}

/** Whether a key's or an endpoint's kind is one a letter or an entry has (a study's chapter has a letter's). @param {string} kind */
export const isTextKind = (kind) => /^(letter|wtlb|blessed|holy-days)$/.test(kind);

/** 'the-wide-path' → 'The Wide Path': an id of no book or letter the app holds, for a reader. @param {string} id */
const _named = (id) => id.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');

/** What the reader's own lists put behind a verse or a chapter of the study Bible, whose words are not the Bible page's: "Matthew 5:8
 *  (Study Bible)". No part of the label below: Copy and Share add the edition themselves (passage-copy.js). @param {string} hlKey */
export const studyTag = (hlKey) => (/^study:[^:]+(:\d+)?$/.test(hlKey) ? ' (Study Bible)' : '');

/* ── Source label for a bookmark ─────────────────────────────── */
export function _bookmarkSourceLabel(hlKey) {
  if (!hlKey) return 'Bookmark';
  var parts = hlKey.split(':');
  var kind = parts[0];

  if (kind === 'bible') {
    var bookId = parts[1];
    var chap = parts[2];
    var verse = parts[3];
    let title = _bookTitle(bookId);
    return chapterName(title, verse ? chap + ':' + verse : chap);
  }

  if (kind === 'study') {
    var raw = parts[1] || '';
    var m = raw.match(/^(.+)-(\d+)$/);
    var bookName = m ? (m[1].charAt(0).toUpperCase() + m[1].slice(1)) : raw;
    var chapNum = m ? m[2] : '';
    var vs = parts[2] || '';
    if (!vs) return m ? chapterName(bookName, chapNum) : bookName;
    // n6-11: a study note's key carries a suffix ("12-s0", "panel-s0");
    // the label names the verse (or the chapter) and says what it is.
    return chapterName(bookName, chapNum + ':' + vs);
  }

  if (isTextKind(kind)) {
    var id = parts[1];
    if (typeof findEntryContext === 'function') {
      var ctx = findEntryContext(id, kind);
      if (ctx && ctx.title) return ctx.title;
    }
    return _named((sharedIdOf(id) || [])[2] || id || '');   // a letter that left the app, or the letters are still loading: a reader is never shown an id
  }
  if (kind === 'journal') {
    var eid = parts[1];
    var je = (typeof JournalStore !== 'undefined') ? JournalStore.get(eid) : null;
    if (je) {
      let title = (typeof JournalHelpers !== 'undefined' && JournalHelpers.entryDisplayTitle)
        ? (JournalHelpers.entryDisplayTitle(je) || 'Untitled')
        : (je.title || 'Untitled');
      return 'Journal · ' + title;
    }
    return 'Journal Entry';
  }

  return hlKey;
}

/** @param {any} s */
const _line = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * What a record's label says beyond its page: a name, or words that may be the text's own. The app wrote a label itself:
 * the page's title, or the words of the line the bookmark was made on (117 of them and '...' at most), and the reader
 * could change it. Its words are no name and are left out. Where it cannot be told (the line was not kept before
 * 2026-10-13, and one or two words brought their sentence along) they are shown, beneath the title. One marked `named` is
 * the reader's own, whatever it looks like.
 * @param {any} b @param {string} title
 * @returns {{ name?: string, words?: string, line?: string }} line: the app's own words, for finding the bookmark only
 */
function _said(b, title) {
  const label = _line(b.label), text = _line(b.text), range = /:(\d+)-(\d+)$/.exec(b.hlKey), size = label.length;
  if (!label || (!b.named && ((size === 120 && label.endsWith('...')) || (range && label === text)))) return { line: label };
  const own = title.toLowerCase();
  if ([own, own.replace('psalm ', 'psalms '), own + ' (study)', 'bookmark', 'chapter bookmark', 'letter bookmark', 'bookmark in ' + own].includes(label.toLowerCase())) return {};
  const spare = range ? Number(range[2]) - Number(range[1]) - size : 0;
  const quoted = !b.named && size < 121 && (text ? range && text.split(' ').length < 3 && label.includes(text)
    : range ? size > 20 && spare >= 0 && spare < 8 : size > 60 && b.hlKey !== pageKeyOf(b.hlKey));
  return quoted ? { words: label } : { name: label };
}

/** @param {any[]} a @param {string} [sep] each of them once, the empty ones left out */
const _once = (a, sep = '\n') => [...new Set(a.map((s) => String(s || '').trim()).filter(Boolean))].join(sep);

/** What the reader wrote on one record, its name first, and none of the app's own words. @param {any} b @param {{ name?: string, words?: string }} [said] */
export const bookmarkSaid = (b, said = _said(b, _bookmarkSourceLabel(pageKeyOf(b.hlKey)))) => _once([said.name, said.words, b.thought]);

/**
 * A page's bookmark in words, from every record an older version may have kept on the page (stores/bookmark-store.js): the
 * names the reader gave them, or the page's title; what he wrote on them; and the lines and paragraphs they were made on,
 * for opening the page there, with what finds each (`said`) and what of that is his own (`his`). Two on one verse are one
 * place. `whole`: what he said of the whole page.
 * @param {any[]} recs newest first @param {string} hlKey the page's
 * @returns {{ label: string, thought: string, whole: string, places: { key: string, text: string, name: string, said: string, his: string }[] }}
 */
export function _bookmarkWords(recs, hlKey) {
  const title = _bookmarkSourceLabel(hlKey), said = recs.map((b) => _said(b, title));
  /** @type {Map<string, any>} */ const places = new Map();
  let whole = '';
  recs.forEach((b, i) => {
    const parts = b.hlKey.replace(/:\d+-\d+$/, '').split(':'), verse = /^(bible|study)$/.test(parts[0]) && parseInt(parts[parts[0] === 'bible' ? 3 : 2], 10), at = verse ? parts.join(':') : b.hlKey;
    const his = bookmarkSaid(b, said[i]), all = _once([said[i].line, his]), here = places.get(at);
    if (parts.length < (parts[0] === 'bible' ? 4 : 3)) { whole = _once([whole, his]); return; }
    if (here) { here.said = _once([here.said, all]); here.his = _once([here.his, his]); return; }
    const words = _line(b.text || said[i].words || said[i].name).split(' ').slice(0, 8).join(' '), name = verse ? 'verse ' + verse : words && '“' + words + '”';
    places.set(at, { key: b.hlKey, text: b.text || '', said: all, his, name: name && ![...places.values()].some((p) => p.name === name) ? name : 'place ' + (places.size + 1) });
  });
  return { label: _once(said.map((s) => s.name), '\u00a0· ') || title, thought: _once(said.map((s) => s.words).concat(recs.map((b) => b.thought))), whole, places: [...places.values()] };
}

/**
 * Where on its page a bookmark opens: at the newest line it was made on, or where the one searched for was made, a line or
 * the whole page: the one called what was typed, else the one made there, else the first that says it (the lists' rule), his
 * own words before the app's. None for one made on the whole page alone.
 * @param {any} bkm @param {string} typed @returns {any}
 */
export function bookmarkPlace(bkm, typed) {
  const places = /** @type {any[]} */ (bkm.places || []), all = [...places, { key: bkm.hlKey, his: bkm.whole }], q = typedWords(typed), place = placeNamed(typed);
  const his = (/** @type {any} */ p) => foldLower(p.his || ''), said = /\d$/.test(q) ? { words: () => '', said: q } : undefined;   // "john 3:3" is not John 3:36
  return (q && (all.find((p) => typedWords(his(p).split('\n')[0]) === q)
    || (place && !place.is(bkm.hlKey) && places.find((p) => place.is(p.key)))
    || findInList(all, typed, his)[0] || findInList(places, typed, (p) => foldLower(saidAt(p)), said)[0])) || places[0];
}

/** What finds a place an older version's bookmark was made on: what was said of it, the words it had there, and its verse. @param {any} p */
export const saidAt = (p) => p.said + '\n' + _bookmarkSourceLabel(p.key);

/* ── Where a bookmark (or any hlKey) is, beyond its own name ─────────
   "Volume One" for a letter, the book's testament for a chapter ("New Testament"), "Studies", "Journal": the
   second half of "Chosen by God · Volume One" (mock v2 l-book, l-links). '' when nothing more is known. */
export function _bookmarkSourcePlace(hlKey) {
  if (!hlKey) return '';
  var parts = hlKey.split(':');
  var kind = parts[0];
  if (isTextKind(kind)) {
    var ctx = (typeof findEntryContext === 'function') ? findEntryContext(parts[1], kind) : null;
    if (!ctx || !ctx.collection) return '';
    // The Odds Chart is one page: its name stands above.
    return !ctx.studyId ? ctx.collection : ctx.collection === ctx.title ? 'Studies' : studyShortTitle(ctx.collection);
  }
  if (kind === 'bible') {
    return (typeof bookCategory === 'function') ? bookCategory(parts[1]) : '';
  }
  if (kind === 'study') return 'Study Bible';
  if (kind === 'journal') return 'Journal';
  return '';
}

/** A study's page as it names itself and History does ({ title, sub, collection }); null for any other key. @param {string} hlKey */
export function studyPageOf(hlKey) {
  const p = String(hlKey || '').split(':'), ctx = isTextKind(p[0]) && typeof findEntryContext === 'function' ? findEntryContext(p[1], p[0]) : null;
  return ctx && ctx.studyId ? placeName({ kind: 'study', studyId: ctx.studyId, chapterId: ctx.studyChapterId }) : null;
}

/* POL5: a piece's number for that line, in its collection's words as History says it ("Volume One · Letter 1",
   "Words To Live By: Part Two · Entry 31", mock v2 l-book); '' where it has none (a preface, a Holy Days or Blessed
   entry, a chapter, which already says its number in its name, or an Answers topic, which is keyed wtlb: too). */
export function _bookmarkSourceNumber(hlKey) {
  var parts = String(hlKey || '').split(':');
  if (parts[0] !== 'letter' && parts[0] !== 'wtlb') return '';
  var ctx = (typeof findEntryContext === 'function') ? findEntryContext(parts[1], parts[0]) : null;
  // A study's page by the word it wears itself ("Part 8", "Chapter 13"), unless its name says it ("Section Six: ...").
  if (ctx && ctx.studyId) { const sub = placeName({ kind: 'study', studyId: ctx.studyId, chapterId: ctx.studyChapterId }).sub; return ctx.title.includes(sub) ? '' : sub; }
  var num = ctx && ctx.entry ? ctx.entry.num : null;
  if (!num) return '';
  var cols = typeof COL_BY_KEY !== 'undefined' && COL_BY_KEY && typeof COL_BY_KEY.values === 'function' ? Array.from(COL_BY_KEY.values()) : [];
  var col = cols.find(function(c) { return c && ctx.collection && c.label === ctx.collection; }) || { kind: ctx.kind || parts[0] };
  return itemNumber(col, num) || '';
}

export function _bookmarkSourceEndpoint(hlKey) {
  if (!hlKey) return null;
  var parts = hlKey.split(':');
  var kind = parts[0];

  if (kind === 'bible') {
    return { type: 'bible', key: hlKey, bookId: parts[1], chapter: parseInt(parts[2] || '0', 10), verse: parts[3] ? parseInt(parts[3], 10) : null };
  }
  if (kind === 'study') {
    var m = (parts[1] || '').match(/^(.+)-(\d+)$/);
    // A chapter panel's key ("panel-s0") has no verse: it opens the chapter
    // (verse null), never verse NaN — same call as buildSourceEndpoint (n6-11).
    var vn = parseInt(parts[2] || '0', 10);
    if (m) return { type: 'study', key: hlKey, bookId: m[1], chapter: parseInt(m[2], 10), verse: vn > 0 ? vn : null };
  }
  if (isTextKind(kind)) {
    var ctx = (typeof findEntryContext === 'function') ? findEntryContext(parts[1], kind) : null;
    // a chapter of a Bible study opens by its study (its marks have a letter's keys)
    const id = (ctx && ctx.id) || parts[1];   // the entry's own: a key's can name its collection too (hl-keys.js keyIdOf)
    if (ctx && ctx.studyId) return { type: ctx.kind, key: hlKey, letterId: id, studyId: ctx.studyId, studyChapterId: ctx.studyChapterId, screen: ctx.screen };
    return { type: kind, key: hlKey, letterId: id, entryId: id, screen: ctx ? ctx.screen : null };
  }
  if (kind === 'journal') {
    return { type: 'journal', key: hlKey, entryId: parts[1], screen: 'journal-viewer' };
  }
  return null;
}

/**
 * Where a page's bookmark opens, from the list as from Search: at the line or paragraph it was made on (one from before 2026-12-26), with
 * the words there; else as the page opens from anywhere.
 * @param {any} bkm  from BookmarkStore @param {any} [place]  one of its places
 * @returns {any} null when nothing is there any more
 */
export function bookmarkEndpoint(bkm, place) {
  const at = place || (bkm.places || [])[0], to = _bookmarkSourceEndpoint(at ? at.key : bkm.hlKey);
  return to && at ? { ...to, text: at.text } : to;
}
