/* ═══════════════════════════════════════════════════════════════════════
   entry-cards — a journal entry's cards, in words a friend can open
   ═══════════════════════════════════════════════════════════════════════
   Copy as text and Share send an entry as text (JournalHelpers.entryAsText). A card there stood for a letter by its
   bare title and for a note by "[Note]": whoever got an evening of three letters and two chapters had to look each
   one up. A card says here what it holds, and its link opens it (Settings > Sharing decides, as for any passage). */

import { _bookmarkSourceLabel, bookmarkSaid } from './bookmark-source.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';
import { markedWords, markSource } from './passage-copy.js';
import { inQuotes, namedPassage } from './share-ending.js';

/** The card's words, or '' (what it stood for is gone, or it is no card of these). @param {any} b @param {'copy' | 'share'} action */
export function cardText(b, action) {
  let title = '';
  /** @type {string[]} */ let keys = [];   // a page's own key, so it is the page that is named, not whom its first words are quoted from
  /** @type {(string | undefined)[] | null} */ let words = null;   // what it quotes, then the reader's own
  let made = '';   // the words a note was made on: his Bible may be another by now
  /** @type {any[]} */ let segs = [];   // its marks: where the words stand, which the link carries
  if (b.type === 'letter-card') {
    const card = JournalHelpers.resolveLetterCard(b.volKey, b.letterId);
    if (!card) return '';
    keys = [(b.volKey === 'study' ? 'letter' : COL_BY_KEY.get(b.volKey).kind) + ':' + b.letterId];
    title = card.title;
    words = [b.excerpt];
  } else if (b.type === 'chapter-card') {
    keys = [(b.isStudy ? 'study:' + b.bookId + '-' : 'bible:' + b.bookId + ':') + b.chapter];
    title = JournalHelpers.resolveChapterCard(b.bookId, b.chapter)?.title || '';
  } else if (b.type === 'note-card') {
    const note = NoteStore.get(b.noteGroupId);
    if (!note) return '';
    keys = note.keys || [];
    made = normalizeExcerptDisplay(note.fullText || '');
    title = JournalHelpers.resolveNoteCard(b.noteGroupId).title;
    words = [markedWords(b.noteGroupId, made), note.body ? 'My note: ' + note.body.trim() : ''];
    if (made) segs = AnnotationStore.getByGroup(b.noteGroupId);
  } else if (b.type === 'bookmark-card') {
    const mark = BookmarkStore.own(b.bookmarkId);
    if (!mark) return '';
    keys = [mark.hlKey || ''];
    title = _bookmarkSourceLabel(mark.hlKey);
    words = [mark.text, bookmarkSaid(mark)];
    const [, start, end] = /:(\d+)-(\d+)$/.exec(keys[0]) || [];
    if (start) segs = [{ key: keys[0], ann: { start: +start, end: +end, text: mark.text } }];
  }
  const src = markSource(keys, made, segs);
  const said = words && [inQuotes(normalizeExcerptDisplay(words[0]), src?.excerpts).replace(/\s+/g, ' '), words[1] || ''].filter(Boolean);
  return src ? namedPassage(src, action, said) : [title, ...(said || [])].filter(Boolean).join('\n');
}
