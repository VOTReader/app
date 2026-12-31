/* ═══════════════════════════════════════════════════════════════════════
   search/index-builder.js — produce the NARROW document set to index
   ═══════════════════════════════════════════════════════════════════════
   USER DIRECTIVE — index ONLY "pure target material":
     • Bible verse     → verse text (chapter/verse stored for routing). The
                         verse's `title` is left EMPTY so a search never matches
                         a verse on its book name / reference (the ref-parser
                         already navigates "John 3:16"; indexing the ref buries
                         verses — the old SRCH-1 bug).
     • Letter / entry  → ONE doc per letter/WTLB/Blessed/Holy-Days entry, with
                         the NAME in `title` (indexed, field-boosted) and the
                         BODY in `text`. (Folded — no separate *-title doc.)
     • Bible Study     → one doc per study chapter (title + body).
   NOT emitted (so never matchable): footnote refs, chapter titles/summaries,
   section headings (inline topic breaks), study notes, cross-references, and
   the Hidden Manna collection (owner policy — Matthew study chain only).

   Each doc carries a `corpus` ('scriptures' | 'volumes') discriminator so the
   single MiniSearch index can be scoped with a filter. Verse text comes from
   the ACTIVE translation only — no cross-translation blob (synonyms + archaic
   folding cover translation-wording differences), so a cacheless open never
   pulls the ~31 MB of alternate Bibles.
   ═══════════════════════════════════════════════════════════════════════ */

import { searchData } from './search-data.js';
import { blockReadText, segmentsReadText } from '../utils/segment-dom-text.js';
import { splitFormatBInline } from '../utils/format-b-inline.js';

/** @param {string} bookId */
function bookTestament(bookId) {
  const D = searchData();
  return D.OT_BOOK_IDS.indexOf(bookId) >= 0 ? 'ot' : D.NT_BOOK_IDS.indexOf(bookId) >= 0 ? 'nt' : '';
}

/** @param {string} bookId */
function bookGenre(bookId) {
  const D = searchData();
  for (const g in D.GENRE_GROUPS) {
    if (D.GENRE_GROUPS[g].indexOf(bookId) >= 0) return g;
  }
  return '';
}

/** Flatten a letter's blocks (prose segments, poetry lines) into one body
    string, in the reader's text (utils/segment-dom-text.js): no footnote
    numbers, a letter-link's label, the renderer's spacing. LetterView lands a
    search excerpt in this same domain. What stands before a letter (its
    sectionIntro: the dream before "Recompense"; the question it answers, preamble) is found with it, after its own words.
    A study's is not in the index: it quotes letters, found there, and names them. */
function letterText(letter) {
  if (!letter || !letter.blocks) return '';
  const before = (letter.sectionIntro || []).map((/** @type {any} */ b) => (b.type === 'heading' ? b.text + '.' : blockReadText(b)));
  return letter.blocks.map(blockReadText).concat(before, letter.preamble || []).join(' ').replace(/\s+/g, ' ').trim();
}

/** A Format B paragraph (WTLB, The Blessed, Holy Days, Answers) in the words
    its reader sees. The index used to strip only the {{…}} markers, so every
    emphasis marker stayed in the body and the snippet showed it: Answers
    carries about 16,000 `_italic_` runs and 3,800 `**bold**` ones. Split with
    the renderer's own splitter, down WtlbEntryView.renderLine's branches, so a
    marker that closes after a soft break pairs as it does on screen. The
    {{ref:}}/{{nav:}} markers stay out of the body, as before. */
function formatBReadText(text) {
  return splitFormatBInline(text).map((seg) => {
    if (!seg) return '';
    if (seg.startsWith('**') && seg.endsWith('**')) return formatBReadText(seg.slice(2, -2));
    if (seg.startsWith('_') && seg.endsWith('_')) return formatBReadText(seg.slice(1, -1));
    return seg.startsWith('{{nav:note:') ? '' : seg.replace(/\{\{[^}]+\}\}/g, ' ');   // a footnote's star stands against its word
  }).join('');
}

/** What each card of a prophecy is called (utils/prophecy-cards.js CARD_TAGS), when it has no name of its own. */
const CARD_TAG = /^(?:Old Testament Prophecy|Fulfilled in the New Testament|Fulfillment in the Volumes of Truth)$/;

/** Recursively collect text from a Bible-study chapter's nested content tree. */
function collectStudyText(node, out) {
  if (!node) return;
  if (typeof node === 'string') { out.push(node); return; }
  if (Array.isArray(node)) { for (let i = 0; i < node.length; i++) collectStudyText(node[i], out); return; }
  if (typeof node === 'object') {
    // A prophecy by its name and its cards' own (132 were on screen and in no search); what the cards quote is the
    // Bible's and the letters', found there.
    if (node.type === 'prophecy-group') {
      const names = [node, node.ot, node.nt, node.vot].map((part) => part && part.label).filter((name) => name && !CARD_TAG.test(name));
      out.push([...new Set(names)].map((name) => (/[.?!]$/.test(name) ? name : name + '.')).join(' '));
      return;
    }
    // A heading shows a scripture ref as the bare reference ("The Sign of Jonah (Matthew 12:39-40)").
    if (node.text) out.push(String(node.text).replace(/\{\{ref:([^}]+)\}\}/g, (_m, ref) => ref.trim()));
    if (node.content) collectStudyText(node.content, out);
    if (node.paragraphs) collectStudyText(node.paragraphs, out);
    // A run of segments reads as the reader reads it: walking into each
    // segment's `v` put footnote numbers in the body and left out every
    // letter-link's label (109 in study paragraphs).
    if (node.segments) out.push(segmentsReadText(node.segments));
    // A poetry block reads line by line, as a letter's does: 71 study poems were on screen and
    // unsearchable, since nothing walked their `lines` (sweep W30).
    if (node.lines) out.push(blockReadText({ lines: node.lines }));
    if (node.v && node.t !== 'fn') out.push(node.v);
  }
}

/**
 * Build the full document set (both corpora) for one translation.
 * @param {{translation?: string}} [options]
 * @returns {Array<Object>}
 */
export function buildDocs(options) {
  options = options || {};
  const translation = options.translation || 'nkjv';
  const D = searchData();
  const docs = [];
  let idCounter = 0;
  const nextId = () => 'd' + (idCounter++);

  /** Emit a verse doc — text-only (title intentionally empty). */
  function pushVerse(corpus, bookId, bookTitle, chNum, verseNum, text, heading) {
    if (!text) return;
    docs.push({
      id: nextId(),
      kind: 'verse',
      corpus,
      bookId,
      chapterNum: chNum,
      verseNum,
      letterId: '',
      letterNum: 0,
      volumeId: bookId === 'matthew' ? 'matthew-study' : 'bible',
      translation,
      testament: bookTestament(bookId),
      genre: bookGenre(bookId),
      title: '', // NOT indexed for verses — pure text only (SRCH-1 lesson)
      heading: heading || '', // stored for display context, NOT indexed
      text,
      ref: bookTitle + ' ' + chNum + ':' + verseNum,
    });
  }

  /** Emit ONE folded doc per letter (name in title + body in text). */
  function pushLetterCollection(letters, volumeId, volumeLabel, preface) {
    if (!Array.isArray(letters)) return;
    for (let i = 0; i < letters.length; i++) {
      const L = letters[i];
      if (!L) continue;
      docs.push({
        id: nextId(),
        kind: 'letter',
        corpus: 'volumes',
        bookId: '',
        chapterNum: 0,
        verseNum: 0,
        letterId: L.id || '',
        letterNum: L.num || 0,
        volumeId,
        translation: 'nkjv',
        testament: '',
        genre: 'volume',
        title: L.title || '', // indexed — the letter NAME
        heading: volumeLabel || '',
        text: letterText(L), // indexed — the body
        // A collection's opening letter (its prefaceVar, which carries no num) LetterView
        // calls "Preface"; the index printed it "Letter ?" (five: V1/V7/Timothy/Flock/Rebuke).
        ref: volumeLabel + ' · ' + (L === preface || L.num === 0 ? 'Preface' : 'Letter ' + (L.num || '?')),
      });
    }
  }

  /* AN ANSWERS TOPIC'S CROSS-REFERENCES ARE NOT ITS WORDS (search audit 2026-09-27).
     The False Doctrines page links every topic by its name ("The Truth: Regarding the
     Churches of Men", 302 such lines), and a dozen topics close a section with "Also
     See:" links. Indexed as text, the links made that page match every topic's own
     title, and it outranked "Regarding the Churches of Men" for its title typed
     whole. Cross-references stay out of the index (INDEX SCOPE, search-config.js);
     the page still shows them. */
  const CROSS_REF_LINE = /^\s*(?:(?:\u2022|\u{1F4D6})\s*)?(?:[*_]+\s*)*(?:The Truth:|Also See\b)/iu;
  /** @param {string} text */
  function withoutCrossRefs(text) {
    if (!/The Truth:|Also See/i.test(text)) return text;
    return text.split('\n').filter((line) => !CROSS_REF_LINE.test(line)).join('\n');
  }

  /** Emit ONE folded doc per paragraph-entry (WTLB / Blessed / Holy Days). */
  function pushEntryCollection(arr, kind, volumeId, volumeLabel) {
    if (!Array.isArray(arr)) return;
    for (let e = 0; e < arr.length; e++) {
      const en = arr[e];
      if (!en) continue;
      let body = '';
      const paragraphs = en.paragraphs || [];
      for (let p = 0; p < paragraphs.length; p++) {
        const ptxt = paragraphs[p] && paragraphs[p].text ? paragraphs[p].text : '';
        body += ' ' + formatBReadText(kind === 'answers' ? withoutCrossRefs(ptxt) : ptxt);
      }
      // Holy Days mixes shapes: 11 of its 16 entries are block-shaped letters with no
      // paragraphs, and indexed only their titles (v07-09).
      if (!paragraphs.length && en.blocks) body = letterText(en);
      body = body.replace(/\s+/g, ' ').trim();
      docs.push({
        id: nextId(),
        kind,
        corpus: 'volumes',
        bookId: '',
        chapterNum: 0,
        verseNum: 0,
        letterId: en.id || '',
        letterNum: en.num || 0,
        volumeId,
        translation: 'nkjv',
        testament: '',
        genre: 'volume',
        title: en.title || '',
        heading: volumeLabel || '',
        text: body,
        // An Answers topic's num is only its place in the site's page list.
        ref: kind === 'answers' ? volumeLabel : volumeLabel + ' ' + (en.num || ''),
      });
    }
  }

  /** @param {string|null} prefaceVar @param {string} arrayVar (typed, or window[name] reads as a numbered frame) */
  function collectLetters(prefaceVar, arrayVar) {
    const pref = (prefaceVar && typeof window[prefaceVar] !== 'undefined') ? window[prefaceVar] : null;
    const arr = (typeof window[arrayVar] !== 'undefined') ? window[arrayVar] : null;
    if (!arr) return null;
    return pref ? [pref].concat(arr) : arr.slice();
  }

  // ─── Matthew Study Bible — VOLUMES (restored verses only; notes/cross-refs OUT) ───
  if (typeof MATTHEW !== 'undefined' && MATTHEW.chapters) {
    for (let ci = 0; ci < MATTHEW.chapters.length; ci++) {
      const mCh = MATTHEW.chapters[ci];
      // matthew.js chapters expose `verses` DIRECTLY — the file has no
      // `sections` key anywhere (28 chapters, 0 sections, 1,071 verses in the
      // shipped corpus). Until 2026-08-04 this loop read `mCh.sections || []`
      // and therefore contributed ZERO documents: the Matthew Study Bible was
      // entirely unsearchable, and the unit fixture hid it by carrying a
      // `sections` wrapper production never had. The sections branch is kept
      // as a fallback for the Format-C nested shape, but verses-first is the
      // real path.
      if (Array.isArray(mCh.verses) && mCh.verses.length) {
        for (let vi = 0; vi < mCh.verses.length; vi++) {
          pushVerse('volumes', 'matthew', 'Matthew', mCh.num, mCh.verses[vi].n, mCh.verses[vi].text, mCh.title || '');
        }
        continue;
      }
      const mSections = mCh.sections || [];
      for (let si = 0; si < mSections.length; si++) {
        const mSec = mSections[si];
        const mVerses = mSec.verses || [];
        for (let vi = 0; vi < mVerses.length; vi++) {
          pushVerse('volumes', 'matthew', 'Matthew', mCh.num, mVerses[vi].n, mVerses[vi].text, mSec.heading || '');
        }
      }
    }
  }

  // ─── 66 Bible books — SCRIPTURES (incl. matthew-plain registered in BOOKS) ───
  if (typeof BOOKS !== 'undefined') {
    // The reader's edition, exactly as the chapter screen shows it: translateVerse
    // (data/translations.js, a bundle-d global) makes the base hop of a sparse
    // overlay (KJV-R -> KJV), skips blank verses and follows versification
    // aliases. Reading only window['BIBLE_<CODE>'] indexed the NKJV for every verse
    // KJV-R does not override and dropped the HNV's blank ones (v07-04).
    const xlate = (translation !== 'nkjv' && typeof window.translateVerse === 'function') ? window.translateVerse : null;
    const altData = (translation !== 'nkjv' && !xlate) ? window['BIBLE_' + translation.toUpperCase()] : null;
    const bookIds = Object.keys(BOOKS);
    for (let bi = 0; bi < bookIds.length; bi++) {
      const book = BOOKS[bookIds[bi]];
      if (!book || !Array.isArray(book.chapters)) continue;
      const altBook = altData ? altData[book.id] : null;
      for (let ch = 0; ch < book.chapters.length; ch++) {
        const chapter = book.chapters[ch];
        if (!chapter) continue;
        const sections = chapter.sections || [];
        for (let sj = 0; sj < sections.length; sj++) {
          const section = sections[sj];
          const verses = section.verses || [];
          for (let vj = 0; vj < verses.length; vj++) {
            const v = verses[vj];
            let text = xlate ? xlate(book.id, chapter.num, v, translation) : v.text;
            if (altBook) {
              const altCh = altBook[chapter.num];
              if (Array.isArray(altCh)) {
                for (let avi = 0; avi < altCh.length; avi++) {
                  if (altCh[avi] && altCh[avi].n === v.n) { text = altCh[avi].text; break; }
                }
              }
            }
            pushVerse('scriptures', book.id, book.title, chapter.num, v.n, text, section.heading || '');
          }
        }
      }
    }
  }

  // ─── Letter collections — VOLUMES (V1-V7, Timothy, Flock, Rebuke) ───
  for (let vc = 0; vc < D.VOLUME_COLLECTIONS.length; vc++) {
    const V = D.VOLUME_COLLECTIONS[vc];
    if (V.id === 'wtlb1' || V.id === 'wtlb2' || V.id === 'blessed' || V.id === 'holydays') continue;
    const arr = collectLetters(V.prefaceVar, V.dataVar);
    if (arr) pushLetterCollection(arr, V.id, V.label, V.prefaceVar ? window[V.prefaceVar] : null);
  }

  // ─── Paragraph entry collections — VOLUMES ───
  if (typeof WTLB_ONE !== 'undefined') pushEntryCollection(WTLB_ONE, 'wtlb', 'wtlb1', 'Words To Live By: Part One');
  if (typeof WTLB_TWO !== 'undefined') pushEntryCollection(WTLB_TWO, 'wtlb', 'wtlb2', 'Words To Live By: Part Two');
  if (typeof THE_BLESSED !== 'undefined') pushEntryCollection(THE_BLESSED, 'blessed', 'blessed', 'The Blessed');
  if (typeof HOLY_DAYS !== 'undefined') pushEntryCollection(HOLY_DAYS, 'holy-day', 'holydays', 'Holy Days');
  // Answers Only God Can Give — its own kind, so a hit is badged "Answers",
  // grouped under its own heading, and scoped by its own volume chip.
  if (typeof ANSWERS !== 'undefined') pushEntryCollection(ANSWERS, 'answers', 'answers', 'Answers Only God Can Give');

  // Hidden Manna is deliberately NOT emitted. Owner policy (CLAUDE.md): it is
  // reachable only through the Matthew study chain — never the public index,
  // search or home tile. It used to be folded in here like any other letter
  // collection, title and body, and the corpus IS loaded when the index builds,
  // so leaving the collection out of the loop above is not enough on its own:
  // the absence is the enforcement, and index-builder.test.js pins it.

  // ─── Bible Studies — VOLUMES (one doc per study chapter: title + body) ───
  if (typeof BIBLE_STUDIES !== 'undefined' && Array.isArray(BIBLE_STUDIES)) {
    for (let bsi = 0; bsi < BIBLE_STUDIES.length; bsi++) {
      const study = BIBLE_STUDIES[bsi];
      if (!study) continue;
      const studyChaps = study.chapters || [];
      for (let sci = 0; sci < studyChaps.length; sci++) {
        const schap = studyChaps[sci];
        if (!schap) continue;
        const bodyBits = [];
        // A study chapter's body is `blocks` (para/segments/v — the same shape a
        // letter carries), never `content`. Until 2026-09-22 this read a key the
        // corpus does not have, so every study doc indexed its TITLE alone and a
        // study's words were unsearchable (a chapter that reprints a letter
        // surfaced as the letter, never as the study).
        collectStudyText(schap.blocks || schap.content, bodyBits);
        const bodyStr = bodyBits.join(' ').replace(/\s+/g, ' ').trim();
        docs.push({
          id: nextId(),
          kind: 'bible-study',
          corpus: 'volumes',
          bookId: '',
          chapterNum: schap.num || 0,
          verseNum: 0,
          letterId: study.slug || '',
          // The chapter's own id ('lamb-of-god-ch1'): what BibleStudyChapterView
          // and the read-along anchor key on. chapterNum is a number, and a
          // number never matched a chapter id, so a study hit opened nothing.
          studyChapterId: schap.id || '',
          letterNum: schap.num || 0,
          volumeId: 'bible-studies',
          translation: 'nkjv',
          testament: '',
          genre: 'study',
          title: study.title + (schap.title ? ' — ' + schap.title : ''),
          heading: study.title || '',
          text: bodyStr || schap.title || '',
          ref: (study.title || 'Study') + ' ' + (schap.num || ''),
        });
      }
    }
  }

  return docs;
}
