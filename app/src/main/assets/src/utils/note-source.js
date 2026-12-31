/* ===================================================================
   Note source-label + source-nav resolution for the Notes index — converts an annotation hlKey into a human label and a navigation endpoint
   ===================================================================
   Bundled into bundle-b via _entry-b.js.
   Bundled helpers (P5e):
   - _verseRangeLabel
   - noteSourceLabel
   - markSourceLabel
   - noteSourceInFull
   - noteSourceNav
   - noteSourceSegments
   =================================================================== */
import { chapterName } from './chapter-name.js';
import { gatheredFrom } from './reading-order.js';
import { _bookTitle, _bookmarkSourceEndpoint, _bookmarkSourceLabel, studyTag } from './bookmark-source.js';

/**
 * A multi-key note record from NoteStore. Only the fields these helpers
 * touch are described here; the full shape includes color/body/created/
 * updated/notebookIds and lives in note-store.js (typed in Q4.3).
 *
 * @typedef {{ keys?: string[] }} NoteShape
 */

/**
 * Compact verse-range label — collapses contiguous runs ([1,2,3,5] → "1-3, 5").
 * Dedups via Set + sorts numerically.
 *
 * @param {number[]} nums
 * @returns {string}
 */
export function _verseRangeLabel(nums) {
  if (!nums.length) return '';
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const parts = [];
  let s = sorted[0], p = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === p + 1) { p = sorted[i]; continue; }
    parts.push(s === p ? String(s) : (s + '-' + p));
    s = p = sorted[i];
  }
  parts.push(s === p ? String(s) : (s + '-' + p));
  return parts.join(', ');
}

/**
 * Group a bible/study note's hlKeys by chapter — the ONE grouping both
 * noteSourceLabel (→ display string) and noteSourceSegments (→ per-chapter
 * tap targets) are built on, so a row's label and its tap targets can never
 * drift apart. Insertion order = key order, which is what makes the joined
 * label read in the order the note was made.
 *
 * Key shapes differ:
 *   bible:bookId:chapter:verse   (4 parts)
 *   study:bookId-chapter:verse   (3 parts — chapter is FUSED into p[1])
 *
 * @param {string[]} keys
 * @param {string} kind
 * @returns {{ book: string, chap: string, title: string, key: string, verses: number[], tag: string }[]}
 */
function _chapterGroups(keys, kind) {
  const byChap = new Map();
  keys.forEach(k => {
    const p = k.split(':');
    let book, chap, verse;
    if (kind === 'study') {
      // p[1] = "matthew-22" (book + chap fused); p[2] = verse
      book = p[1];
      chap = (p[1].match(/-(\d+)$/) || [])[1] || '';
      verse = parseInt(p[2] || '0', 10);
    } else {
      book = p[1];
      chap = p[2];
      verse = parseInt(p[3] || '0', 10);
    }
    const ck = book + ':' + chap;
    let g = byChap.get(ck);
    if (!g) {
      const title = kind === 'bible' ? _bookTitle(book) :
        // study key shape e.g. "matthew-22"; strip off the chapter half
        (function() {
          const m = book.match(/^(.+)-(\d+)$/);
          return m ? (m[1].charAt(0).toUpperCase() + m[1].slice(1)) : book;
        })();
      g = { book, chap, title, key: k, verses: [], tag: kind === 'study' ? ' (Study Bible)' : '' };
      byChap.set(ck, g);
    }
    g.verses.push(verse);
  });
  return [...byChap.values()];
}

/**
 * Label for one chapter group: "Matthew 22:37-38", or the bare chapter
 * "Matthew 22" when the group has no real verse. A whole-chapter key parses
 * to verse 0 and a study chapter-panel key ("panel-s0") to NaN; both are
 * dropped here, and an empty range must not leave a dangling ":" (sweep v087).
 * Shared by noteSourceLabel and noteSourceSegments so the two never drift.
 *
 * @param {{ title: string, chap: string, verses: number[], tag: string }} g
 * @returns {string}
 */
function _chapterGroupLabel(g) {
  const range = _verseRangeLabel(g.verses.filter(Boolean));
  return chapterName(g.title, g.chap + (range ? ':' + range : '')) + g.tag;
}

/**
 * Human-readable label for a note's source — e.g. "Genesis 1:1-3, 5" for a
 * Bible annotation, "The Wide Path" for a Letter, "Journal · Title" for a
 * journal-block annotation. Multi-key notes spanning multiple chapters
 * join with " · ". Falls through to the bare first key on unknown kinds.
 *
 * @param {NoteShape} note
 * @returns {string}
 */
export function noteSourceLabel(note) {
  const keys = note.keys || [];
  if (!keys.length) return 'Note';
  // Group by (kind, primary id, chapter where applicable)
  const first = keys[0];
  const parts0 = first.split(':');
  const kind = parts0[0];
  if (kind === 'bible' || kind === 'study') {
    return _chapterGroups(keys, kind)
      .map(_chapterGroupLabel)
      .join(' · ');
  }
  // The same letter spans multiple block indices: its title is enough
  return _bookmarkSourceLabel(first);
}

/**
 * A highlight's place, by the keys its words stand under in reading order: every verse of it, as a note on it says
 * ("John 3:14-18"), a study note it runs through among them; a letter, a study's note, a journal page by its first key's own name.
 *
 * @param {string[]} keys
 * @param {(key: string) => string} [name] what names one key
 * @returns {string}
 */
export function markSourceLabel(keys, name = _bookmarkSourceLabel) {
  if (keys.length > 1 && keys.every(k => /^(bible:[^:]+:|study:[^:]+-)\d+:(\d+|panel)(-[sv]\d+)?$/.test(k)) && keys.some(k => /:\d+$/.test(k))) return noteSourceLabel({ keys });
  return (name(keys[0]) || '') + studyTag(keys[0]);
}

/**
 * The same for notes that leave the app: a letter's name with its collection, "The Wide Path (Volume Two)", since 25 names
 * stand for 52 texts; a letter The Holy Days gathers with its own Volume, as a copy names it.
 *
 * @param {NoteShape} note
 * @returns {string}
 */
export function noteSourceInFull(note) {
  const [kind, id] = ((note.keys || [])[0] || '').split(':'), ctx = findEntryContext(id, kind);
  return noteSourceLabel(note) + (ctx ? ' (' + (ctx.studyId ? studyShortTitle(ctx.collection) : gatheredFrom(ctx.screen === 'holy-days-entry' && id).collection || ctx.collection) + ')' : '');
}

/**
 * Resolve a note's first key into a nav endpoint object that the router
 * can consume. Shape varies by kind (`type` discriminator). Returns null
 * when the note has no keys or the kind is unrecognized.
 *
 * @param {NoteShape} note
 * @returns {{
 *   type: 'bible' | 'study' | 'letter' | 'wtlb' | 'blessed' | 'holy-days' | 'journal',
 *   key: string,
 *   bookId?: string,
 *   chapter?: number,
 *   verse?: number,
 *   letterId?: string,
 *   entryId?: string,
 *   screen?: string | null
 * } | null}
 */
export function noteSourceNav(note) {
  const keys = note.keys || [];
  if (!keys.length) return null;
  const k = keys[0];
  const p = k.split(':');
  const kind = p[0];
  if (kind === 'bible') {
    return { type: 'bible', key: k, bookId: p[1], chapter: parseInt(p[2], 10), verse: parseInt(p[3], 10) };
  }
  if (kind === 'study') {
    const m = (p[1] || '').match(/^(.+)-(\d+)$/);
    if (m) return { type: 'study', key: k, bookId: m[1], chapter: parseInt(m[2], 10), verse: parseInt(p[2] || '0', 10) };
  }
  return /** @type {any} */ (_bookmarkSourceEndpoint(k));
}

/**
 * Per-source-segment labels + nav endpoints for a note row. noteSourceLabel
 * flattens a multi-chapter note into ONE string ("John 3:16 · John 4:1-2") and
 * noteSourceNav only ever resolves keys[0] — so every segment after the first
 * was dead text. This returns one entry per chapter-group (the SAME grouping
 * the label is built from, via _chapterGroups), each independently tappable.
 *
 * Two deliberate differences from noteSourceNav, which keeps its exact
 * signature and shape because 25 tests pin it:
 *   - `verseEnd` is populated for a multi-verse group, so verseAnchorFor
 *     flash-highlights the WHOLE span instead of just the first verse.
 *   - `verse` is omitted (not NaN) for a whole-chapter key, so the arrival
 *     simply opens the chapter.
 * Non-scripture kinds (letter / wtlb / blessed / holy-days / journal) have one
 * source, so they yield a single segment reusing noteSourceLabel/-Nav verbatim.
 * Unknown kinds yield [] — noteSourceNav's null semantics.
 *
 * @param {NoteShape} note
 * @returns {{ label: string, nav: any }[]}
 */
export function noteSourceSegments(note) {
  const keys = (note && note.keys) || [];
  if (!keys.length) return [];
  const kind = keys[0].split(':')[0];
  if (kind === 'bible' || kind === 'study') {
    const segs = [];
    _chapterGroups(keys, kind).forEach(g => {
      const chapter = parseInt(g.chap, 10);
      // A malformed fused study key ("study:matthew:37") has no chapter to
      // split out — drop it rather than invent one (noteSourceNav returns null).
      if (!chapter) return;
      const verses = g.verses.filter(Boolean).sort((a, b) => a - b);
      const nav = {
        type: kind,
        key: g.key,
        bookId: kind === 'study' ? g.book.replace(/-\d+$/, '') : g.book,
        chapter,
      };
      if (verses.length) {
        nav.verse = verses[0];
        if (verses[verses.length - 1] > verses[0]) nav.verseEnd = verses[verses.length - 1];
      }
      segs.push({ label: _chapterGroupLabel(g), nav });
    });
    return segs;
  }
  const nav = noteSourceNav(note);
  return nav ? [{ label: noteSourceLabel(note), nav }] : [];
}

