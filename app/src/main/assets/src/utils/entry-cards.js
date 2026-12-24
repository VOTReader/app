/* ═══════════════════════════════════════════════════════════════════════
   entry-cards — a journal entry's cards, in words a friend can open
   ═══════════════════════════════════════════════════════════════════════
   Copy as text and Share send an entry as text (JournalHelpers.entryAsText). A card there stood for a letter by its
   bare title and for a note by "[Note]": whoever got an evening of three letters and two chapters had to look each
   one up. A card says here what it holds, and its link opens it (Settings > Sharing decides, as for any passage). */

import { blockId } from './hl-keys.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';
import { passageSourceFor } from './passage-copy.js';
import { namedPassage } from './share-ending.js';

/** @param {string} text the words as a quotation, as the entry's own quotes read */
const quoted = (text) => { const t = normalizeExcerptDisplay(text).replace(/\s+/g, ' ').trim(); return t ? '\u201c' + t + '\u201d' : ''; };

/** The card's words, or '' (what it stood for is gone, or it is no card of these). @param {any} b @param {'copy' | 'share'} action */
export function cardText(b, action) {
  let key = '', title = '';
  /** @type {string[] | null} */ let words = null;
  if (b.type === 'letter-card') {
    const card = JournalHelpers.resolveLetterCard(b.volKey, b.letterId);
    if (!card) return '';
    const kind = b.volKey === 'study' ? 'letter' : COL_BY_KEY.get(b.volKey).kind;
    const entry = findEntryContext(b.letterId, kind).entry;
    key = kind + ':' + b.letterId + ':' + blockId((entry.blocks || entry.paragraphs || [])[0], 0);
    title = card.title;
    words = [quoted(b.excerpt)];
  } else if (b.type === 'chapter-card') {
    key = 'bible:' + b.bookId + ':' + b.chapter;
    title = JournalHelpers.resolveChapterCard(b.bookId, b.chapter)?.title || '';
  } else if (b.type === 'note-card') {
    const note = NoteStore.get(b.noteGroupId);
    if (!note) return '';
    key = (note.keys || [])[0] || '';
    title = JournalHelpers.resolveNoteCard(b.noteGroupId).title;
    words = [quoted(note.fullText), note.body ? 'My note: ' + note.body.trim() : ''];
  } else if (b.type === 'bookmark-card') {
    const mark = BookmarkStore.get(b.bookmarkId);
    if (!mark) return '';
    key = mark.hlKey || '';
    title = JournalHelpers.resolveBookmarkCard(b.bookmarkId).title;
    words = [quoted(mark.text), (mark.thought || '').trim()];
  }
  const src = key ? passageSourceFor([key]) : null;
  words = words && words.filter(Boolean);
  return src ? namedPassage(src, action, words) : [title, ...(words || [])].filter(Boolean).join('\n');
}
