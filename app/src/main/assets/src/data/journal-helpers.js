/* ═══════════════════════════════════════════════════════════════
   JOURNAL HELPERS — block model, parsing, source resolution
   ═══════════════════════════════════════════════════════════════
   Global-scope module. Concatenates with index.html via <script src>.
   Depends on: COLLECTIONS, COL_BY_KEY, findEntryContext, _bookTitle,
     BookmarkStore, NoteStore, parseRefStr (all defined earlier).
   No React usage here — pure data helpers.

   BLOCK MODEL — one entry's `blocks` is an ordered array of these:
     { id, type:'p',           text:string }
     { id, type:'h2',          text:string }
     { id, type:'quote',       text:string, cite?:string }
     { id, type:'divider' }
     { id, type:'letter-card',   volKey, letterId }
     { id, type:'chapter-card',  bookId, chapter }
     { id, type:'verse-block',   ref }                  (e.g. 'John 3:16')
     { id, type:'bookmark-card', bookmarkId }
     { id, type:'note-card',     noteGroupId }
     { id, type:'journal-card',  entryId }              (intra-journal link)
     { id, type:'image',         mediaId, caption?:string }
     { id, type:'audio',         mediaId, caption?:string, duration?:number }

   INLINE marks inside p/h2/quote `text`:
     **bold**           — bold
     _italic_           — italic (single-underscore, matches WTLB syntax)
     {{ref:Book X:Y}}   — gold scripture chip
     [[letter:<volKey>/<letterId>]]   — gold underlined letter-link
     [[bookmark:<id>]]                — gold underlined bookmark link
     [[journal:<id>]]                 — gold underlined journal-link
═══════════════════════════════════════════════════════════════ */

import { normalizeExcerptDisplay } from '../utils/excerpt-display.js';
import { foldLower } from '../utils/fold-accents.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { COL_BY_KEY, findEntryContext } from './scripture-resolution.js';
import { NoteStore } from '../stores/note-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { NOT_IN_A_NOTEBOOK } from './notebook-label.js';
import { chapterName, psalmName } from '../utils/chapter-name.js';

export var JournalHelpers = (function() {

  function blockId() {
    return 'b_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function newBlock(type, extra) {
    return Object.assign({ id: blockId(), type: type }, extra || {});
  }

  function defaultBlocks() {
    return [ newBlock('p', { text: '' }) ];
  }

  /* Move the block at `from` to index `to` (drag-to-reorder). Returns a
     NEW array; the original is untouched. Out-of-range or no-op moves
     return the input array unchanged so callers can identity-check. */
  function moveBlock(blocks, from, to) {
    if (!Array.isArray(blocks)) return blocks;
    if (from === to) return blocks;
    if (from < 0 || to < 0 || from >= blocks.length || to >= blocks.length) return blocks;
    var next = blocks.slice();
    var moved = next.splice(from, 1)[0];
    next.splice(to, 0, moved);
    return next;
  }

  /* Walk every block + every inline mark, return a deduped list of
     external resource keys (refKeys for JournalIndexStore). */
  function collectRefs(entry) {
    var seen = {};
    var out = [];
    function push(key) {
      if (key && !seen[key]) { seen[key] = true; out.push(key); }
    }
    var blocks = (entry && entry.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      switch (b.type) {
        case 'letter-card':
          if (b.volKey && b.letterId) push('letter:' + b.volKey + '/' + b.letterId);
          break;
        case 'chapter-card':
          if (b.bookId && b.chapter != null) push('chapter:' + b.bookId + ':' + b.chapter);
          break;
        case 'verse-block':
          if (b.ref) push('scripture:' + b.ref);
          break;
        case 'bookmark-card':
          if (b.bookmarkId) push('bookmark:' + b.bookmarkId);
          break;
        case 'note-card':
          if (b.noteGroupId) push('note:' + b.noteGroupId);
          break;
        case 'journal-card':
          if (b.entryId) push('journal:' + b.entryId);
          break;
        case 'notebook-card':
          if (b.notebookId) push('notebook:' + b.notebookId);
          break;
        case 'p':
        case 'h2':
        case 'quote': {
          // Inline marks
          var text = b.text || '';
          // Scripture refs
          var refRe = /\{\{ref:([^}]+)\}\}/g;
          var m;
          while ((m = refRe.exec(text)) !== null) push('scripture:' + m[1].trim());
          // [[letter:vol/id]], [[bookmark:id]], [[journal:id]]
          var lnkRe = /\[\[(letter|bookmark|journal):([^\]]+)\]\]/g;
          while ((m = lnkRe.exec(text)) !== null) {
            var kind = m[1];
            var ref = m[2].trim();
            if (kind === 'letter') push('letter:' + ref);
            else if (kind === 'bookmark') push('bookmark:' + ref);
            else if (kind === 'journal') push('journal:' + ref);
          }
          break;
        }
      }
    }
    return out;
  }

  /* Inline marks stripped to the words a reader sees: a scripture chip keeps
     its reference, link tokens drop, bold/italic keep their text. */
  function plainInline(text) {
    return String(text || '')
      .replace(/\{\{ref:([^}]+)\}\}/g, '$1')
      .replace(/\[\[(letter|bookmark|journal):[^\]]+\]\]/g, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/_(.+?)_/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* The same, line by line: the lines the reader began with Enter stay lines (copied and shared text). */
  function plainLines(text) {
    return String(text || '').split('\n').map(plainInline).join('\n').trim();
  }

  /* `t` cut to at most `max` characters with "…", after a whole word where one ends in its last third. */
  function cutAtWord(t, max) {
    if (t.length <= max) return t;
    // Never between the two halves of an emoji (a surrogate pair): the cut steps back a code unit instead.
    var end = max, c = t.charCodeAt(end - 1);
    if (c >= 0xD800 && c <= 0xDBFF) end--;
    var sp = /\s/.test(t.charAt(end)) ? end : t.lastIndexOf(' ', end);
    if (sp > max * 2 / 3) end = sp;
    return t.substring(0, end).trim() + '…';
  }

  /* Plain-text preview of an entry — for card previews in the hub.
     Picks the first paragraph or quote block, returns up to ~180 chars
     with markdown stripped. Falls back to the first embed's title. */
  function previewText(entry, maxLen) {
    maxLen = maxLen || 180;
    var blocks = (entry && entry.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'p' || b.type === 'quote' || b.type === 'h2') {
        if (b.text && b.text.trim()) {
          var t = plainInline(b.text);
          if (t.length > maxLen) {
            t = cutAtWord(t, maxLen);
          }
          return t;
        }
      }
    }
    // No prose blocks — describe embeds
    for (var j = 0; j < blocks.length; j++) {
      var b2 = blocks[j];
      if (b2.type === 'image') return '[Photo]';   // intuit-fix #70: photo and voice note, everywhere
      if (b2.type === 'audio') return '[Voice note]';
      if (b2.type === 'letter-card') {
        var ctx = (typeof findEntryContext === 'function') ? findEntryContext(b2.letterId, 'letter') : null;
        return ctx && ctx.title ? '[Letter: ' + ctx.title + ']' : '[Letter]';
      }
      if (b2.type === 'chapter-card') {
        var title = (typeof _bookTitle === 'function') ? _bookTitle(b2.bookId) : b2.bookId;
        return '[' + chapterName(title, b2.chapter) + ']';
      }
      if (b2.type === 'verse-block') return '[' + (b2.ref || 'Scripture') + ']';
      if (b2.type === 'bookmark-card') return '[Bookmark]';
      if (b2.type === 'note-card') return '[Note]';
      if (b2.type === 'journal-excerpt') {
        var ex = (b2.text || '').replace(/\s+/g, ' ').trim();
        if (ex) return ex.length > maxLen ? ex.substring(0, maxLen).trim() + '…' : ex;
        return '[Linked excerpt]';
      }
      // Don't recurse into the linked entry — that risks an A→B→A loop and
      // is also visually noisy. A bare label is enough for the card preview.
      if (b2.type === 'journal-card') return '[Linked journal entry]';
      if (b2.type === 'notebook-card') {
        var rnb = resolveNotebookCard(b2.notebookId);
        return rnb ? '[Notebook: ' + rnb.title + ']' : '[Notebook]';
      }
      if (b2.type === 'divider') continue;
    }
    return '';
  }

  /* Everything typed into an entry, lowercased, for the hub's search (W36):
     title, every prose and excerpt block (marks stripped as in previewText),
     quote cites, photo/recording captions, verse refs and tags. One line per
     part, so a query never matches across two blocks. The hub used to search
     previewText(e, 400), the first prose block only. */
  function searchText(entry) {
    if (!entry) return '';
    var parts = [plainInline(entry.title)];
    var blocks = entry.blocks || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b) continue;
      if (typeof b.text === 'string') parts.push(plainInline(b.text));
      if (typeof b.cite === 'string') parts.push(plainInline(b.cite));
      if (typeof b.caption === 'string') parts.push(plainInline(b.caption));
      if (b.type === 'verse-block' && typeof b.ref === 'string') parts.push(plainInline(b.ref));
    }
    if (entry.tags && entry.tags.length) parts.push(plainInline(entry.tags.join(' ')));
    // accents off (i18n-text-n4): the hub folds its query the same way
    return foldLower(parts.join('\n'));
  }

  /* id-datasafe 121: the text around a search hit, for the hub's cards. `q` is the
     lowercased, space-collapsed query the hub filters with. Looks where searchText
     looks, title aside (the card shows the title anyway). Returns
     { before, hit, after, where } (where: '' | 'excerpt' | 'caption' | 'tag'), or null
     when only the title matches. About `span` characters, cut at word edges. */
  var EXCERPT_TYPES = { 'journal-excerpt': 1, 'verse-block': 1, 'letter-card': 1 };
  function searchSnippet(entry, q, span) {
    if (!entry || !q) return null;
    span = span || 120;
    var parts = [];
    var blocks = entry.blocks || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b) continue;
      var where = EXCERPT_TYPES[b.type] ? 'excerpt' : '';
      if (typeof b.text === 'string') parts.push({ t: plainInline(b.text), where: where });
      if (typeof b.cite === 'string') parts.push({ t: plainInline(b.cite), where: where });
      if (typeof b.caption === 'string') parts.push({ t: plainInline(b.caption), where: 'caption' });
      if (b.type === 'verse-block' && typeof b.ref === 'string') parts.push({ t: plainInline(b.ref), where: 'excerpt' });
    }
    if (entry.tags && entry.tags.length) parts.push({ t: plainInline(entry.tags.join(' ')), where: 'tag' });
    for (var j = 0; j < parts.length; j++) {
      var text = parts[j].t;
      var at = foldLower(text).indexOf(foldLower(q));
      if (at < 0) continue;
      var room = Math.max(0, span - q.length);
      var from = Math.max(0, at - Math.floor(room / 3));
      var to = Math.min(text.length, at + q.length + room - (at - from));
      if (from > 0) { var sp = text.indexOf(' ', from); if (sp >= 0 && sp < at) from = sp + 1; }
      if (to < text.length) { var sp2 = text.lastIndexOf(' ', to); if (sp2 > at + q.length) to = sp2; }
      return {
        before: (from > 0 ? '…' : '') + text.slice(from, at),
        hit: text.slice(at, at + q.length),
        after: text.slice(at + q.length, to) + (to < text.length ? '…' : ''),
        where: parts[j].where,
      };
    }
    return null;
  }

  /* Short summary of embeds for the attachment chip row on entry cards. */
  function attachmentSummary(entry) {
    var counts = { image: 0, audio: 0, letter: 0, chapter: 0, verse: 0, bookmark: 0, note: 0, journal: 0 };
    var blocks = (entry && entry.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'image') counts.image++;
      else if (b.type === 'audio') counts.audio++;
      else if (b.type === 'letter-card') counts.letter++;
      else if (b.type === 'chapter-card') counts.chapter++;
      else if (b.type === 'verse-block') counts.verse++;
      else if (b.type === 'bookmark-card') counts.bookmark++;
      else if (b.type === 'note-card') counts.note++;
      else if (b.type === 'journal-card') counts.journal++;
    }
    var out = [];
    if (counts.letter) out.push({ kind: 'letter', label: counts.letter + (counts.letter === 1 ? ' letter' : ' letters') });
    if (counts.chapter) out.push({ kind: 'chapter', label: counts.chapter + (counts.chapter === 1 ? ' chapter' : ' chapters') });
    if (counts.verse) out.push({ kind: 'verse', label: counts.verse + (counts.verse === 1 ? ' scripture' : ' scriptures') });
    if (counts.bookmark) out.push({ kind: 'bookmark', label: counts.bookmark + (counts.bookmark === 1 ? ' bookmark' : ' bookmarks') });
    if (counts.note) out.push({ kind: 'note', label: counts.note + (counts.note === 1 ? ' note' : ' notes') });
    if (counts.image) out.push({ kind: 'image', label: counts.image + (counts.image === 1 ? ' photo' : ' photos') });
    if (counts.audio) { var a1 = blocks.find(function(b){return b.type==='audio';}); out.push({ kind: 'audio', label: counts.audio > 1 ? counts.audio + ' voice notes' : 'Voice note' + (a1 && a1.duration ? ' · ' + formatDuration(a1.duration) : '') }); }
    if (counts.journal) out.push({ kind: 'journal', label: counts.journal + (counts.journal === 1 ? ' link' : ' links') });
    return out;
  }

  function formatDuration(seconds) {
    if (!seconds && seconds !== 0) return '';
    seconds = Math.round(seconds);
    var m = Math.floor(seconds / 60);
    var s = String(seconds % 60).padStart(2, '0');
    return m + ':' + s;
  }

  /* Resolve a letter-card refKey into a human label + body preview.
     `excerpt` (optional) overrides the default derived body — used by the
     "+ → Excerpt" flow so the card displays the user-selected text.
     Returns { title, eyebrow, body, date, isExcerpt } or null. */
  function resolveLetterCard(volKey, letterId, excerpt) {
    if (typeof COL_BY_KEY === 'undefined' || typeof findEntryContext !== 'function') return null;
    var col = COL_BY_KEY.get(volKey);
    if (!col) return null;
    var ctx = findEntryContext(letterId, col.kind === 'letter' ? 'letter' : col.kind);
    if (!ctx || !ctx.entry) return null;
    var e = ctx.entry;
    if (excerpt && typeof excerpt === 'string' && excerpt.trim().length) {
      // Don't truncate here — the viewer renderer handles collapse/expand
      // for long bodies via JrnExpandable.
      return {
        title: e.title || ctx.title || letterId,
        eyebrow: col.label,
        // Display-only normalize — the STORED b.excerpt stays raw (it is
        // also the tap-through DOM-match needle; see use-tap-through).
        body: normalizeExcerptDisplay(excerpt),
        date: e.date || '',
        isExcerpt: true
      };
    }
    // A plain Card embeds the letter/entry TITLE only — no opening-paragraph
    // preview. The derived preview was truncated at the source, so the
    // viewer's "Show more" button revealed nothing (it re-showed the same
    // clipped text). Embedding body text is the "Excerpt" flow's job.
    return {
      title: e.title || ctx.title || letterId,
      eyebrow: col.label,
      body: '',
      date: e.date || ''
    };
  }

  /* Resolve a chapter-card to label info. */
  function resolveChapterCard(bookId, chapter) {
    if (typeof _bookTitle !== 'function') return null;
    return { title: chapterName(_bookTitle(bookId), chapter), eyebrow: 'Bible Chapter' };
  }

  /* Resolve a bookmark-card. */
  function resolveBookmarkCard(bookmarkId) {
    if (typeof BookmarkStore === 'undefined') return null;
    var b = BookmarkStore.get(bookmarkId);
    if (!b) return null;
    var label = psalmName(b.label) || 'Bookmark';
    return {
      title: label,
      eyebrow: 'Bookmark',
      body: b.thought || ''
    };
  }

  /* Resolve a note-card. */
  function resolveNoteCard(noteGroupId) {
    if (typeof NoteStore === 'undefined') return null;
    var n = NoteStore.get(noteGroupId);
    if (!n) return null;
    var anchor = normalizeExcerptDisplay(n.fullText).substring(0, 100);
    // Title = where the note is anchored (e.g. "Genesis 1:1", "The Wide
    // Path") so the card names its source instead of a generic "Note".
    var title = 'Note';
    if (typeof noteSourceLabel === 'function') {
      try { title = noteSourceLabel(n) || 'Note'; } catch (_e) { title = 'Note'; }
    }
    return {
      title: title,
      eyebrow: 'My Note',
      body: n.body || anchor
    };
  }

  /* Resolve a notebook-card. notebookId may be the literal
     'uncategorized' (the system bucket) or a NotebookStore id. */
  function resolveNotebookCard(notebookId) {
    if (notebookId === 'uncategorized') {
      return { title: NOT_IN_A_NOTEBOOK, eyebrow: 'Notebook', deleted: false };
    }
    if (typeof NotebookStore === 'undefined') return null;
    var nb = NotebookStore.get(notebookId);
    if (!nb) return { title: '(Deleted notebook)', eyebrow: 'Notebook', deleted: true };
    return { title: nb.name || 'Notebook', eyebrow: 'Notebook', deleted: false };
  }

  /* Look up a single block by its (entryId, blockId) — used by the
     journal-to-journal embed flow to read the source block's data
     (image mediaId, audio mediaId, text content). */
  function getBlockFromEntry(entryId, blockId) {
    if (typeof JournalStore === 'undefined') return null;
    var e = JournalStore.get(entryId);
    if (!e) return null;
    var blocks = e.blocks || [];
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].id === blockId) return blocks[i];
    }
    return null;
  }

  /* For the block-picker UI: produce a short label describing a block
     ("[Photo]", "[Voice note · 0:42]", first 60 chars of text, etc.). */
  function describeBlock(block) {
    if (!block) return '';
    switch (block.type) {
      case 'image':         return '[Photo]' + (block.caption ? ' — ' + block.caption : '');
      case 'audio':         return '[Voice note' + (block.duration ? ' · ' + formatDuration(block.duration) : '') + ']' + (block.caption ? ' — ' + block.caption : '');
      case 'p':
      case 'h2':            {
        var t = (block.text || '').replace(/\{\{ref:([^}]+)\}\}/g, '$1').replace(/\[\[(letter|bookmark|journal):[^\]]+\]\]/g, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/_(.+?)_/g, '$1').replace(/\s+/g, ' ').trim();
        return t.length > 90 ? t.substring(0, 90) + '…' : t;
      }
      case 'quote':         {
        var q = (block.text || '').replace(/\s+/g, ' ').trim();
        return '“' + (q.length > 80 ? q.substring(0, 80) + '…' : q) + '”';
      }
      case 'divider':       return '— Divider —';
      case 'letter-card':   return '[Letter card]';
      case 'chapter-card':  return '[Chapter card]';
      case 'verse-block':   return '[' + (block.ref || 'Scripture') + ']';
      case 'bookmark-card': return '[Bookmark]';
      case 'note-card':     return '[Note]';
      case 'journal-card':  return '[Linked journal entry]';
      case 'notebook-card': {
        var rb = resolveNotebookCard(block.notebookId);
        return '[Notebook: ' + (rb ? rb.title : 'Notebook') + ']';
      }
      case 'journal-excerpt': {
        var qe = (block.text || '').replace(/\s+/g, ' ').trim();
        return qe.length > 80 ? qe.substring(0, 80) + '…' : qe;
      }
    }
    return block.type;
  }

  /* lw-data-3 (feature list #6): an entry as plain text, for its menu's Copy as text and Share. The title, the date
     it was written, every block in order in the words a reader sees (marks stripped as in previewText), then the
     passages and letters it cites. Text only: a photo or voice note is a label with its caption. */
  function entryAsText(entry) {
    if (!entry) return '';
    var parts = [];
    var title = plainInline(entry.title);
    var when = longDate(entry.created || entry.updated);
    if (title) parts.push(title + (when ? '\n' + when : ''));
    else if (when) parts.push(when);
    var refs = [];
    var seen = {};
    function cite(r) { r = String(r || '').trim(); if (r && !seen[r]) { seen[r] = true; refs.push(r); } }
    var blocks = entry.blocks || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b) continue;
      var t = '';
      switch (b.type) {
        case 'p':
        case 'h2':
          t = plainLines(b.text);
          break;
        case 'quote':
          t = plainLines(b.text);
          if (t) t = '\u201c' + t + '\u201d' + (b.cite ? ' \u2014 ' + plainInline(b.cite) : '');
          break;
        case 'divider':
          t = '* * *';
          break;
        case 'verse-block': {
          var v = resolveVerseBlock(b.ref, b.text);
          var words = String((v && v.text) || '').replace(/\s+/g, ' ').trim();
          t = (b.ref || 'Scripture') + (words ? '\n\u201c' + words + '\u201d' : '');
          cite(b.ref);
          break;
        }
        case 'letter-card': {
          var rl = resolveLetterCard(b.volKey, b.letterId, b.excerpt);
          var body = rl && rl.body ? String(rl.body).replace(/\s+/g, ' ').trim() : '';
          t = rl ? rl.title + (body ? '\n\u201c' + body + '\u201d' : '') : '[Letter]';
          if (rl) cite(rl.title);
          break;
        }
        case 'chapter-card': {
          var rc = resolveChapterCard(b.bookId, b.chapter);
          t = rc ? rc.title : '[Chapter]';
          if (rc) cite(rc.title);
          break;
        }
        case 'journal-excerpt': {
          var ex = String(b.text || '').replace(/\s+/g, ' ').trim();
          t = ex ? '\u201c' + ex + '\u201d' + (b.sourceJournalTitle ? ' \u2014 ' + b.sourceJournalTitle : '') : '';
          break;
        }
        default:
          t = describeBlock(b);
      }
      if (b.type === 'p' || b.type === 'h2' || b.type === 'quote') {
        var m; var refRe = /\{\{ref:([^}]+)\}\}/g;
        while ((m = refRe.exec(String(b.text || ''))) !== null) cite(m[1]);
      }
      if (t) parts.push(t);
    }
    if (refs.length) parts.push((refs.length === 1 ? 'Reference: ' : 'References: ') + refs.join('; '));
    return parts.join('\n\n');
  }

  /* Whether a block can be embedded into another journal as a standalone
     excerpt. Excludes structural pieces (dividers) and externally-resolved
     cards that have their own embed flow (Card / Excerpt buttons). */
  function isEmbeddableBlock(block) {
    if (!block) return false;
    return ['p', 'h2', 'quote', 'image', 'audio'].indexOf(block.type) >= 0;
  }

  /* Build the inserted-block shape for a journal-block embed. `source`
     is the source entry; `block` is the source block. Returns a new
     block (with its own id) that carries source attribution + shares
     the same mediaId for image/audio. The editor's deleteBlock checks
     for `sourceJournalId` and skips JournalMediaStore.delete so the
     source's media isn't wiped from IDB when the embed is removed. */
  function embedBlockFromJournal(source, block) {
    if (!source || !block) return null;
    var meta = {
      sourceJournalId: source.id,
      sourceBlockId: block.id,
      sourceJournalTitle: entryDisplayTitle(source) || 'Untitled'
    };
    if (block.type === 'image') {
      return newBlock('image', Object.assign({}, meta, {
        mediaId: block.mediaId,
        caption: block.caption || ''
      }));
    }
    if (block.type === 'audio') {
      return newBlock('audio', Object.assign({}, meta, {
        mediaId: block.mediaId,
        duration: block.duration,
        caption: block.caption || '',
        samples: block.samples || null
      }));
    }
    if (block.type === 'p' || block.type === 'h2' || block.type === 'quote') {
      return newBlock('journal-excerpt', Object.assign({}, meta, {
        text: block.text || '',
        originType: block.type,
        cite: block.cite || ''
      }));
    }
    return null;
  }

  /* Resolve a verse-block ref to verse text. When `overrideText` is
     provided (Excerpt picker captured a user-selected span), it wins —
     the verse-block renders the exact text the user picked even if it
     starts mid-verse or spans multiple verses. Otherwise we fall back
     to the centralized resolveVerseText lookup. */
  function resolveVerseBlock(ref, overrideText) {
    if (overrideText && typeof overrideText === 'string' && overrideText.trim().length) {
      return { cite: ref, text: overrideText, isExcerpt: true };
    }
    var text = '';
    if (typeof window.resolveVerseText === 'function') {
      try { text = window.resolveVerseText(ref) || ''; } catch (e) {}
    }
    return { cite: ref, text: text };
  }

  /* Convert a refKey from JournalIndexStore back to the navigation
     endpoint expected by navigateToLink. Returns null if the kind
     isn't externally navigable (image/audio etc). */
  function refKeyToEndpoint(refKey) {
    if (!refKey) return null;
    var sep = refKey.indexOf(':');
    if (sep < 0) return null;
    var kind = refKey.substring(0, sep);
    var rest = refKey.substring(sep + 1);
    if (kind === 'letter') {
      var slash = rest.indexOf('/');
      if (slash < 0) return null;
      var volKey = rest.substring(0, slash);
      var letterId = rest.substring(slash + 1);
      var col = (typeof COL_BY_KEY !== 'undefined') ? COL_BY_KEY.get(volKey) : null;
      return col ? { type: col.kind === 'letter' ? 'letter' : col.kind, key: refKey, letterId: letterId, entryId: letterId, screen: col.letterScreen } : null;
    }
    if (kind === 'chapter') {
      var parts = rest.split(':');
      return { type: 'bible', key: refKey, bookId: parts[0], chapter: parseInt(parts[1] || '0', 10) };
    }
    if (kind === 'bookmark') {
      var b = (typeof BookmarkStore !== 'undefined') ? BookmarkStore.get(rest) : null;
      if (!b || typeof _bookmarkSourceEndpoint !== 'function') return null;
      var bkmAt = _bookmarkSourceEndpoint(b.hlKey);
      return bkmAt && b.text ? Object.assign({}, bkmAt, { text: b.text }) : bkmAt;
    }
    if (kind === 'note') {
      var n = (typeof NoteStore !== 'undefined') ? NoteStore.get(rest) : null;
      if (!n || typeof noteSourceNav !== 'function') return null;
      var noteAt = noteSourceNav(n);
      return noteAt && n.fullText ? Object.assign({}, noteAt, { text: n.fullText }) : noteAt;
    }
    if (kind === 'scripture') {
      // No clean nav for an arbitrary scripture ref — caller can show the
      // scripture sheet inline instead. Return null to signal "no nav".
      return null;
    }
    return null;
  }

  /* Title of an entry for display — uses entry.title; blank, the first line the reader wrote (its first words when
     that is long), which is how he will know it again. */
  function entryDisplayTitle(entry) {
    if (entry.title && entry.title.trim()) return entry.title;
    var first = (entry.blocks || []).find(function(b) { return (b.type === 'p' || b.type === 'quote' || b.type === 'h2') && b.text && b.text.trim(); });
    var line = first ? plainInline(first.text.trim().split('\n')[0]) : '';
    if (line.length > 5) return cutAtWord(line, 50);
    var preview = previewText(entry, 50);
    if (preview && preview.length > 5) return preview;
    return '';
  }

  /* Date string in a fixed short format (e.g. "May 14"). */
  function shortDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    // an earlier year is named, or it reads as this spring (relativeDate's own rule)
    return months[d.getMonth()] + ' ' + d.getDate() + (d.getFullYear() === new Date().getFullYear() ? '' : ', ' + d.getFullYear());
  }

  /* Long date — for the viewer/editor header (e.g. "May 14, 2026"). */
  function longDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  /* Concise 12-hour time, e.g. "4:53 PM" / "11:08 AM" — shown subtly next to
     the date. The meridiem is spelled out uppercase because every render site
     sits inside a text-transform:uppercase parent (.jrn-card-date /
     .jrn-editor-date / .jrn-viewer-date): the old terse 'p'/'a' rendered as a
     lone 'P'/'A' glued to the digits ("4:53P"), which read as a typo.
     Entries already store millisecond `created`/`updated`, so this is purely
     a display concern (the sort always had the precision). */
  function shortTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var h = d.getHours();
    var m = d.getMinutes();
    var ap = h < 12 ? 'AM' : 'PM';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + (m < 10 ? '0' + m : m) + ' ' + ap;
  }

  /* id-datasafe2 161: the editor's B / I / Scripture row. Marks the selection
     [start, end) of a text block in the markup the viewer already renders
     (jrnRenderInline): **bold**, _italic_, {{ref:John 3:16}}. Spaces the
     selection caught stay outside the marks (a "**word **" reads as a typo in
     the raw text). Pressing the same button on marked words takes the marks
     off. Italic and Scripture never cross a line (the viewer's patterns stop
     at one), so a multi-line italic marks each line; a multi-line Scripture
     selection is refused. Returns { text, start, end } with start/end over
     the words (inside the marks), or null when there is nothing to mark. */
  var FORMAT_MARKS = { bold: ['**', '**'], italic: ['_', '_'], ref: ['{{ref:', '}}'] };
  function formatSelection(text, start, end, kind) {
    var marks = FORMAT_MARKS[kind];
    if (!marks || typeof text !== 'string') return null;
    var open = marks[0], close = marks[1];
    var s = Math.max(0, Math.min(start, end)), e = Math.min(text.length, Math.max(start, end));
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e <= s) return null;
    var inner = text.slice(s, e);
    // Marked already: the selection sits just inside the marks, or takes them in.
    if (text.slice(s - open.length, s) === open && text.slice(e, e + close.length) === close) {
      return {
        text: text.slice(0, s - open.length) + inner + text.slice(e + close.length),
        start: s - open.length, end: e - open.length
      };
    }
    if (inner.length > open.length + close.length && inner.slice(0, open.length) === open && inner.slice(-close.length) === close) {
      var bare = inner.slice(open.length, inner.length - close.length);
      return { text: text.slice(0, s) + bare + text.slice(e), start: s, end: s + bare.length };
    }
    var marked;
    if (/\n/.test(inner)) {
      if (kind === 'ref') return null;
      if (kind === 'italic') {
        marked = inner.split('\n').map(function(line) {
          var body = line.trim();
          if (!body) return line;
          var at = line.indexOf(body);
          return line.slice(0, at) + open + body + close + line.slice(at + body.length);
        }).join('\n');
        return { text: text.slice(0, s) + marked + text.slice(e), start: s, end: s + marked.length };
      }
    }
    marked = open + inner + close;
    return { text: text.slice(0, s) + marked + text.slice(e), start: s + open.length, end: e + open.length };
  }

  return {
    blockId: blockId,
    newBlock: newBlock,
    defaultBlocks: defaultBlocks,
    moveBlock: moveBlock,
    collectRefs: collectRefs,
    previewText: previewText,
    searchText: searchText,
    searchSnippet: searchSnippet,
    attachmentSummary: attachmentSummary,
    formatDuration: formatDuration,
    resolveLetterCard: resolveLetterCard,
    resolveChapterCard: resolveChapterCard,
    resolveBookmarkCard: resolveBookmarkCard,
    resolveNoteCard: resolveNoteCard,
    resolveNotebookCard: resolveNotebookCard,
    resolveVerseBlock: resolveVerseBlock,
    refKeyToEndpoint: refKeyToEndpoint,
    entryDisplayTitle: entryDisplayTitle,
    shortDate: shortDate,
    shortTime: shortTime,
    longDate: longDate,
    entryAsText: entryAsText,
    // Journal-to-journal block embed helpers
    getBlockFromEntry: getBlockFromEntry,
    describeBlock: describeBlock,
    isEmbeddableBlock: isEmbeddableBlock,
    embedBlockFromJournal: embedBlockFromJournal,
    formatSelection: formatSelection
  };
})();
