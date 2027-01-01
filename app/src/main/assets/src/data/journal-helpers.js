/* The Journal's blocks: making, reading and naming them. No React.

   An entry's `blocks`, in order:
   { id, type:'p', text:string }
   { id, type:'h2', text:string }
   { id, type:'quote', text:string, cite?:string }
   { id, type:'divider' }
   { id, type:'letter-card', volKey, letterId }
   { id, type:'chapter-card', bookId, chapter }
   { id, type:'verse-block', ref } (e.g. 'John 3:16')
   { id, type:'bookmark-card', bookmarkId }
   { id, type:'note-card', noteGroupId }
   { id, type:'journal-card', entryId } (a link to another entry)
   { id, type:'image', mediaId, caption?:string }
   { id, type:'audio', mediaId, caption?:string, duration?:number }

   In the `text` of p, h2 and quote: **bold**, _italic_, [[letter:<volKey>/<letterId>]], [[bookmark:<id>]],
   [[journal:<id>]]; in entries from before 2027 also {{ref:Book X:Y}} (fieldText). */

import { cutAtWord } from '../utils/cut-at-word.js';
import { normalizeExcerptDisplay } from '../utils/excerpt-display.js';
import { foldLower } from '../utils/fold-accents.js';
import { foundSpans } from '../utils/list-find.js';
import { BookmarkStore } from '../stores/bookmark-store.js';
import { COL_BY_KEY, findEntryContext, lookupVersesFromBooks } from './scripture-resolution.js';
import { NoteStore } from '../stores/note-store.js';
import { NotebookStore } from '../stores/notebook-store.js';
import { NOT_IN_A_NOTEBOOK } from './notebook-label.js';
import { chapterName, psalmName } from '../utils/chapter-name.js';
import { MONTHS, dateWords } from '../utils/day-words.js';
import { writtenRefs } from '../utils/written-refs.js';
import { JRN_MARKS, blockPlainText } from '../stores/journal-mark-rekey.js';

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

  /* A NEW array; the same one when nothing moves, so that a caller can compare. */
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
     external resource keys (refKeys; utils/journal-here.js reads them). */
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

  /* As the entry shows them (blockPlainText), with the reader's own line breaks. A link gives its title only where the
     text is searched or leaves the app (`linked`): an entry without a title is named by its words, and two that link to
     each other would never end. */
  function plainLines(text, linked) {
    return blockPlainText({ text: text }, linked ? undefined : () => '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').trim();
  }

  /* The same on one line. */
  function plainInline(text, linked) { return plainLines(text, linked).replace(/\n+/g, ' '); }

  /* `t` cut at a word to at most `max` characters, with "…". */
  function cutWithDots(t, max) { var head = cutAtWord(t, max); return head === t ? t : head + '…'; }

  /* For the cards: the first paragraph or quotation without its marks, or the first card's title. */
  function previewText(entry, maxLen) {
    maxLen = maxLen || 180;
    var blocks = (entry && entry.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'p' || b.type === 'quote' || b.type === 'h2') {
        if (b.text && b.text.trim()) {
          return cutWithDots(plainInline(b.text), maxLen);
        }
      }
    }
    // No prose blocks: the first embed's own name, for this is also the title of an entry without one
    for (var j = 0; j < blocks.length; j++) {
      var b2 = blocks[j];
      // By its caption, drawn as typed, or as what it is (intuit-fix #70: photo and voice note, everywhere)
      if (b2.type === 'image' || b2.type === 'audio') return cutWithDots((b2.caption || '').replace(/\s+/g, ' ').trim(), maxLen) || (b2.type === 'image' ? 'Photo' : 'Voice note');
      if (b2.type === 'letter-card') {
        var card = resolveLetterCard(b2.volKey, b2.letterId);
        return (card && card.title) || 'Letter';
      }
      if (b2.type === 'chapter-card') {
        var title = (typeof _bookTitle === 'function') ? _bookTitle(b2.bookId) : b2.bookId;
        return chapterName(title, b2.chapter);
      }
      if (b2.type === 'verse-block') return b2.ref || 'Scripture';
      if (b2.type === 'bookmark-card') return 'Bookmark';
      if (b2.type === 'note-card') return 'Note';
      if (b2.type === 'journal-excerpt') return cutWithDots(plainInline(b2.text), maxLen) || 'Excerpt';
      // Don't recurse into the linked entry — that risks an A→B→A loop and
      // is also visually noisy. A bare label is enough for the card preview.
      if (b2.type === 'journal-card') return 'Journal entry';
      if (b2.type === 'notebook-card') {
        var rnb = resolveNotebookCard(b2.notebookId);
        return rnb ? rnb.title : 'Notebook';
      }
      if (b2.type === 'divider') continue;
    }
    return '';
  }

  /* What a search looks through besides the title, each with where it stands: the reader's words, a passage, a card's
     name and the words on it, an entry it came from, a caption, a tag. */
  var EXCERPT_TYPES = { 'journal-excerpt': 1, 'verse-block': 1, 'letter-card': 1 };
  function searchParts(entry) {
    var parts = [];
    function part(t, where, marked) { t = marked ? plainInline(t, true) : String(t || '').replace(/\s+/g, ' ').trim(); if (t) parts.push({ t: t, where: where }); }
    (entry.blocks || []).forEach(function(b) {
      if (!b) return;
      var where = EXCERPT_TYPES[b.type] ? 'excerpt' : '';
      var card = b.type === 'letter-card' ? resolveLetterCard(b.volKey, b.letterId) : b.type === 'chapter-card' ? resolveChapterCard(b.bookId, b.chapter)
        : b.type === 'note-card' ? resolveNoteCard(b.noteGroupId) : b.type === 'bookmark-card' ? resolveBookmarkCard(b.bookmarkId)
        : b.type === 'notebook-card' ? resolveNotebookCard(b.notebookId) : null;
      if (card && !card.deleted) { part(card.title, ''); part(card.body, ''); }
      var id = b.entryId || b.sourceJournalId, from = id && JournalStore.get(id);
      part(from ? entryDisplayTitle(from) : b.sourceJournalTitle, '');
      part(b.text || b.excerpt, where, true);
      part(b.cite, where);
      part(b.caption, 'caption');
      part(b.type === 'verse-block' && b.ref, where);
    });
    part((entry.tags || []).join(' '), 'tag');
    return parts;
  }

  /* All of it with the title, in small letters. A line for each part, so that nothing is found across two blocks. */
  function searchText(entry) {
    if (!entry) return '';
    // accents off (i18n-text-n4): the hub folds its query the same way
    return foldLower([entryDisplayTitle(entry), plainInline(entry.title)].concat(searchParts(entry).map(function(p) { return p.t; })).join('\n'));
  }

  /* The words around what was found, for the cards: { before, hit, after, where } (where: '' | 'excerpt' | 'caption' |
     'tag'), some `span` characters, cut between words; null when only the title has it. `typed`: the words, or a place
     as the ways it is written. */
  function searchSnippet(entry, typed, span) {
    if (!entry || !typed) return null;
    span = span || 120;
    var parts = searchParts(entry);
    for (var j = 0; j < parts.length; j++) {
      var text = parts[j].t, found = foundSpans(text, typed, true)[0];
      if (!found) continue;
      var at = found[0], end = found[1];
      var room = Math.max(0, span - (end - at));
      var from = Math.max(0, at - Math.floor(room / 3));
      var to = Math.min(text.length, end + room - (at - from));
      if (from > 0) { var sp = text.indexOf(' ', from); if (sp >= 0 && sp < at) from = sp + 1; }
      if (to < text.length) { var sp2 = text.lastIndexOf(' ', to); if (sp2 > end) to = sp2; }
      return {
        before: (from > 0 ? '…' : '') + text.slice(from, at),
        hit: text.slice(at, end),
        after: text.slice(end, to) + (to < text.length ? '…' : ''),
        where: parts[j].where,
      };
    }
    return null;
  }

  /* Short summary of embeds for the attachment chip row on entry cards. */
  function attachmentSummary(entry) {
    var counts = { image: 0, audio: 0, letter: 0, answer: 0, chapter: 0, verse: 0, bookmark: 0, note: 0, journal: 0 };
    var blocks = (entry && entry.blocks) || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.type === 'image') counts.image++;
      else if (b.type === 'audio') counts.audio++;
      else if (b.type === 'letter-card') counts[b.volKey === 'answers' ? 'answer' : 'letter']++;
      else if (b.type === 'chapter-card') counts.chapter++;
      else if (b.type === 'verse-block') counts.verse++;
      else if (b.type === 'bookmark-card') counts.bookmark++;
      else if (b.type === 'note-card') counts.note++;
      else if (b.type === 'journal-card') counts.journal++;
    }
    var out = [];
    if (counts.letter) out.push({ kind: 'letter', label: counts.letter + (counts.letter === 1 ? ' letter' : ' letters') });
    if (counts.answer) out.push({ kind: 'letter', label: counts.answer + (counts.answer === 1 ? ' answer' : ' answers') });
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
    seconds = Math.floor(seconds);   // as every clock counts: 0:13 comes when 13 seconds are over
    var m = Math.floor(seconds / 60);
    var s = String(seconds % 60).padStart(2, '0');
    return m + ':' + s;
  }

  /* { title, eyebrow, body, date, isExcerpt } or null. `excerpt`: the words the reader chose, in place of the body. */
  function resolveLetterCard(volKey, letterId, excerpt) {
    // 'study': a Bible study's chapter, whose study is its collection. An answer has its name before its file is here.
    var col = volKey === 'study' ? null : COL_BY_KEY.get(volKey);
    if (!col && volKey !== 'study') return null;
    var ctx = findEntryContext(letterId, col ? col.kind : 'letter');
    if (!ctx) return null;
    var e = ctx.entry || {}, place = col ? col.label : typeof studyShortTitle === 'function' ? studyShortTitle(ctx.collection) : ctx.collection;
    if (excerpt && typeof excerpt === 'string' && excerpt.trim().length) {
      // Don't truncate here — the viewer renderer handles collapse/expand
      // for long bodies via ExpandableText.
      return {
        title: e.title || ctx.title || letterId,
        eyebrow: place,
        // Display-only normalize — the STORED b.excerpt stays raw (it is
        // also the tap-through DOM-match needle; see use-tap-through).
        body: normalizeExcerptDisplay(excerpt),
        date: e.date || '',
        isExcerpt: true
      };
    }
    // A plain card shows the title only; words of the letter are what "Excerpt" is for.
    return {
      title: e.title || ctx.title || letterId,
      eyebrow: place,
      body: '',
      date: e.date || ''
    };
  }

  /* Resolve a chapter-card to label info. */
  function resolveChapterCard(bookId, chapter) {
    if (typeof _bookTitle !== 'function') return null;
    return { title: chapterName(_bookTitle(bookId), chapter), eyebrow: 'Bible Chapter' };
  }

  /* Resolve a bookmark-card: the record it names (refKeyToEndpoint opens that one), not the page's others too. */
  function resolveBookmarkCard(bookmarkId) {
    var b = BookmarkStore.own(bookmarkId);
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
      eyebrow: 'Note',
      body: n.body || anchor
    };
  }

  /* Resolve a notebook-card. notebookId may be the literal
     'uncategorized' (the system bucket) or a NotebookStore id. */
  function resolveNotebookCard(notebookId) {
    if (notebookId === 'uncategorized') {
      return { title: NOT_IN_A_NOTEBOOK, eyebrow: 'Notebook', deleted: false };
    }
    var nb = NotebookStore.get(notebookId);
    if (!nb) return { title: '(Deleted notebook)', eyebrow: 'Notebook', deleted: true };
    return { title: nb.name || 'Notebook', eyebrow: 'Notebook', deleted: false };
  }

  /* For the block-picker UI: produce a short label describing a block
     ("[Photo]", "[Voice note · 0:42]", first 60 chars of text, etc.). */
  function describeBlock(block) {
    if (!block) return '';
    switch (block.type) {
      case 'image':         return '[Photo]' + (block.caption ? ' — ' + block.caption : '');
      case 'audio':         return '[Voice note' + (block.duration ? ' · ' + formatDuration(block.duration) : '') + ']' + (block.caption ? ' — ' + block.caption : '');
      case 'p':
      case 'h2':
      case 'journal-excerpt': return cutWithDots(plainInline(block.text), 90);
      case 'quote':         return '“' + cutWithDots(plainInline(block.text), 80) + '”';
      case 'divider':       return '— Divider —';
      case 'letter-card':   return '[Letter card]';
      case 'chapter-card':  return '[Chapter card]';
      case 'verse-block':   return '[' + (block.ref || 'Scripture') + ']';
      case 'bookmark-card': return '[Bookmark]';
      case 'note-card':     return '[Note]';
      case 'journal-card': {
        var je = typeof JournalStore === 'undefined' ? null : JournalStore.get(block.entryId);
        return '[Journal entry' + (je ? ': ' + (entryDisplayTitle(je) || 'Untitled') : '') + ']';
      }
      case 'notebook-card': {
        var rb = resolveNotebookCard(block.notebookId);
        return '[Notebook: ' + (rb ? rb.title : 'Notebook') + ']';
      }
    }
    return block.type;
  }

  /* For Copy as text and Share: the title, the date, every block in the words a reader sees; a photo or voice note as a
     label with its caption. `cardText(block)` says a card (utils/entry-cards.js), '' leaves its label. `quoted`: in
     quotation marks, but never twice (utils/share-ending.js inQuotes). */
  function entryAsText(entry, cardText, quoted) {
    if (!entry) return '';
    var parts = [];
    var asTyped = function(s) { return String(s || '').replace(/\s+/g, ' ').trim(); };   // a title or a cite has no marks: the entry shows it as it was typed
    var title = asTyped(entry.title);
    var when = dateWords(entry.created || entry.updated);
    if (title) parts.push(title + (when ? '\n' + when : ''));
    else if (when) parts.push(when);
    var blocks = entry.blocks || [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!b) continue;
      var t = '';
      switch (b.type) {
        case 'p':
        case 'h2':
          t = plainLines(b.text, true);
          break;
        case 'quote':
        case 'journal-excerpt':
          t = plainLines(b.text, true);
          var from = b.sourceJournalId && JournalStore.get(b.sourceJournalId);
          if (t) t = [quoted(t), [b.cite, from ? entryDisplayTitle(from) : b.sourceJournalTitle].map(asTyped).filter(Boolean).join(' \xB7 ')].filter(Boolean).join(' \u2014 ');
          break;
        case 'divider':
          t = '* * *';
          break;
        case 'verse-block': {
          var v = resolveVerseBlock(b.ref, b.text);
          var words = String((v && v.text) || '').replace(/\s+/g, ' ').trim();
          t = (b.ref || 'Scripture') + (words && '\n' + quoted(words));
          break;
        }
        default:
          t = (cardText && cardText(b)) || describeBlock(b);
      }
      if (t) parts.push(t);
    }
    return parts.join('\n\n');
  }

  /* Not a divider, nor a card, which has a way of its own. */
  function isEmbeddableBlock(block) {
    if (!block) return false;
    if (block.type === 'image' || block.type === 'audio') return true;
    return ['p', 'h2', 'quote'].indexOf(block.type) >= 0 && !!(block.text || '').trim();   // an empty one has nothing to give
  }

  /* A new block that names its source and has the SAME mediaId: with `sourceJournalId` set, deleting it leaves the
     source's photo or sound (the editor's deleteBlock). */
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

  /* `overrideText`, the words the reader chose, wins. Else the verses from the Bible, numbered when there are several;
     '' until it is loaded. */
  function resolveVerseBlock(ref, overrideText) {
    if (overrideText && typeof overrideText === 'string' && overrideText.trim().length) {
      return { cite: ref, text: overrideText, isExcerpt: true };
    }
    return { cite: ref, text: lookupVersesFromBooks(ref) || '' };
  }

  /* Convert a refKey (collectRefs) back to the navigation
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
      if (volKey === 'study') {
        var part = findEntryContext(letterId, 'letter');
        return part && part.studyId ? { type: 'study-letter', key: refKey, studyId: part.studyId, studyChapterId: part.studyChapterId } : null;
      }
      var col = COL_BY_KEY.get(volKey);
      return col ? { type: col.kind === 'letter' ? 'letter' : col.kind, key: refKey, letterId: letterId, entryId: letterId, screen: col.letterScreen } : null;
    }
    if (kind === 'chapter') {
      var parts = rest.split(':');
      return { type: 'bible', key: refKey, bookId: parts[0], chapter: parseInt(parts[1] || '0', 10) };
    }
    if (kind === 'bookmark') {
      // the record the card names: one made on a line, before 12-26, opens there
      var b = BookmarkStore.records().find(function(r) { return !!r && r.id === rest; });
      if (!b || typeof _bookmarkSourceEndpoint !== 'function') return null;
      var bkmAt = _bookmarkSourceEndpoint(b.hlKey);
      return bkmAt && b.text ? Object.assign({}, bkmAt, { text: b.text }) : bkmAt;
    }
    if (kind === 'note') {
      var n = NoteStore.get(rest);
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
    var line = first ? plainLines(first.text).split('\n')[0] : '';
    if (line.length > 5) return cutWithDots(line, 50);
    var preview = previewText(entry, 50);
    if (preview.length > 5 || !first) return preview;
    return '';
  }

  /* Date string in a fixed short format (e.g. "May 14"). */
  function shortDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    // An earlier year is named. A date that is none (a backup made elsewhere) must not take the Journal down.
    return (MONTHS[d.getMonth()] || '').slice(0, 3) + ' ' + d.getDate() + (d.getFullYear() === new Date().getFullYear() ? '' : ', ' + d.getFullYear());
  }

  /* "4:53 PM", in capitals, for it stands in lines set in capitals. */
  function shortTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var h = d.getHours();
    var m = d.getMinutes();
    var ap = h < 12 ? 'AM' : 'PM';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + (m < 10 ? '0' + m : m) + ' ' + ap;
  }

  /* A part's text as the editor's field shows it. A place of Scripture needs no signs, written plainly it opens by itself
     (written-refs.js); until 2027 a button put {{ref:John 3:16}} around one. Where the place is known without them they
     are not shown, and the entry loses them when he writes in that part. */
  function fieldText(block) {
    var text = (block && block.text) || '';
    return text.replace(/\{\{ref:\s*([^}]*?)\s*\}\}/g, function(signs, ref, at) {
      var before = text.slice(Math.max(0, at - 20), at), end = at + signs.length;
      return writtenRefs(before + ref + text.slice(end, end + 9)).some((r) => r.at === before.length) ? ref : signs;
    });
  }

  /* For the editor's B / I: marks the chosen [start, end) as **bold** or _italic_, with its outer spaces left out.
     Pressed again it takes the mark off, also through the other's (**_two_**). Italic ends with the line: each gets its
     own. { text, start, end } within the marks, or null. */
  var FORMAT_MARKS = { bold: ['**', '**'], italic: ['_', '_'] };
  function formatSelection(text, start, end, kind) {
    var marks = FORMAT_MARKS[kind];
    if (!marks || typeof text !== 'string') return null;
    var open = marks[0], close = marks[1];
    var s = Math.max(0, Math.min(start, end)), e = Math.min(text.length, Math.max(start, end));
    while (s < e && /\s/.test(text[s])) s++;
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e <= s) return null;
    // Marks taken in with the words ("Select all") stand around them: what counts is the words.
    ['**', '_', '**'].forEach(function(m) {
      var words = text.slice(s + m.length, e - m.length);
      if (words.trim() && words.indexOf(m) < 0 && text.slice(s, e) === m + words + m) { s += m.length; e -= m.length; }
    });
    var inner = text.slice(s, e);
    if (kind === 'italic' && /\n/.test(inner)) {
      var lines = inner.split('\n');
      var italic = function(l) { var m = new RegExp(JRN_MARKS).exec(l.trim()); return (m && m[0] === l.trim() && m[2]) || ''; };   // the words of a line that is italic, all of it
      var all = lines.every(function(l) { return !l.trim() || italic(l); });
      var set = lines.map(function(l) {
        return all ? l.replace(l.trim(), function() { return italic(l); }) : italic(l) ? l : l.replace(/\S(?:.*\S)?/, function(words) { return open + words + close; });
      }).join('\n');
      return { text: text.slice(0, s) + set + text.slice(e), start: s, end: s + set.length };
    }
    // Marked already, the other marks between: **_two_** with B pressed, _**two**_ with I.
    var other = kind === 'bold' ? '_' : '**';
    if (text.slice(s - other.length - open.length, s) === open + other && text.slice(e, e + other.length + close.length) === other + close) {
      return {
        text: text.slice(0, s - other.length - open.length) + other + inner + other + text.slice(e + other.length + close.length),
        start: s - open.length, end: e - open.length
      };
    }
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
    return { text: text.slice(0, s) + open + inner + close + text.slice(e), start: s + open.length, end: e + open.length };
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
    longDate: dateWords,   // the viewer's and the editor's header
    entryAsText: entryAsText,
    // Journal-to-journal block embed helpers
    describeBlock: describeBlock,
    isEmbeddableBlock: isEmbeddableBlock,
    embedBlockFromJournal: embedBlockFromJournal,
    fieldText: fieldText,
    formatSelection: formatSelection
  };
})();
