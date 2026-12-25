/* ═══════════════════════════════════════════════════════════════════════
   passage-copy — what a copied passage says, and where it is from
   ═══════════════════════════════════════════════════════════════════════
   Bundled into bundle-d (SelectionToolbar is the caller: its Copy button,
   and the document `copy` listener it installs for every other way of
   copying — Ctrl+C, the Android WebView / Chrome selection menu, the iOS
   callout).

   cp1 (2026-09-26, a reader's request): a copied passage arrived as

       37On the last day, that great day of the feast, ...
       38He who believes in Me, ...

   with no reference: the reader typed "John 7:37-39" under it by hand. The
   verse number is its own <span> in the gutter, beside the verse text with
   nothing between them, so every copy glued the two; and the browser's own
   copy knows nothing about which verses these are. A copy now reads

       37 On the last day, that great day of the feast, ...
       38 He who believes in Me, ...
       39 But this He spoke concerning the Spirit, ...
       John 7:37-39 (NKJV)

   - one verse per line (they are one per line on screen), each verse whose
     start is copied numbered, then a space; a single verse is numbered only
     when its number was selected;
   - a letter's paragraphs a blank line apart, a poem's lines (<div> or <br>)
     and a paragraph that is its page's next line (.is-tight) a line apart;
     footnote digits and note / link / bookmark icons left out
     (ANNOTATION_CHROME, the one list the annotation recorder uses);
   - only the reading blocks: the hero, headings, ornaments and nav cards a
     select-all sweeps up are not the passage, and the swipe previews of the
     next and previous chapters (inert clones in the DOM) are never copied;
   - the reference last, on its own line: a Bible range with the reader's
     translation, a letter's title with its volume. The reader's own journal
     gets no reference and keeps the browser's copy (isPublic false).
   Verse ranges use the ASCII hyphen (Permanent Rule 1).

   ALWAYS (cp1 follow-up, Corbin 2026-09-26: "It should always append the
   highlighted section name and range and detect what translation is currently
   selected in settings"). Every copy of reading text ends with where it is
   from, and names the translation of the words it holds:
   - the Bible reader: the translation selected in Settings, Matthew included
     (its id there is "matthew-plain", and a rule meant for TSOT Matthew had
     dropped the tag for every id with a '-');
   - the Matthew Study Bible: "(Study Bible)", its own corrected text, which
     Settings does not change (naming the Settings translation would be false);
   - a footnote or scripture sheet, a letter's footnote list and the Answers
     Ten Commandments sheet: the reference it shows, "(NKJV)" unless the
     reference names its own (their verse text is the NKJV the letters cite):
     data-copy-ref;
   - words on a reading page outside its verse blocks (a heading, a letter's
     intro quote): the page's own name, from its data-copy-key.

   THE LINK (cp2, Corbin 2026-09-27: "inserts the name of the letter at the
   bottom AND provides the closest possible link to it on the website proper,
   thevolumesoftruth.com, so flock members can copy-paste easily"). Under the
   reference, a copy of the Volumes of Truth carries its address on the site
   (utils/site-link.js): the letter's page, a compilation entry's section, and
   the copied words as a text fragment, so the link opens on the passage. A
   passage quoted in an Answers topic names the letter it is from (its
   "~ [From …]" source line) and links there; words across several of its
   passages name the topic and link its answersonlygodcangive.com page. The
   Bible has no page on the site: a verse copy keeps its reference alone.
   cp3: the quote is the reader's option (Settings › Copy & Share › Highlight
   the Passage, off by default); by default the link names the letter alone.

   THE QUOTE (cp4, Corbin 2026-10-05, from a note he pasted a verse into):
   a copy that names where it is from reads as a quotation: the words in
   double quotes, a blank line, then the reference; where the passage has a
   link, the link alone in its place (Corbin 2026-11-11):

       "For I know that this will turn out for my deliverance ..."

       Philippians 1:19 (NKJV-R)

   A single verse carries no verse number (the reference names it), however
   it was selected; a run of verses keeps a number on each. A Volumes of
   Truth copy is quoted the same way. Words with no reference (the reader's
   own journal) are never quoted.
   ═══════════════════════════════════════════════════════════════════════ */

import { _bookmarkSourceLabel } from './bookmark-source.js';
import { ANNOTATION_CHROME } from '../renderer/anchor-view.js';
import { siteTarget, sourceTarget, pageTarget, siteUrl, collectionName, MATTHEW_STUDY_PAGE } from './site-link.js';
import { passageSource, isQuotedWords } from './answers-contents.js';
import { blockIndexOf } from './hl-keys.js';
import { passageLinkFor } from './passage-link.js';
import { quotedPassage, sharedText } from './share-ending.js';
// Which blocks a range covers, and where its ends sit on a verse number (rs1): one definition with the toolbar's.
import { OFF_PAGE, VERSE_NUMBER, readingBlocksIn, clipTo, readingRange } from './reading-range.js';
import { tongueOf } from './book-category.js';
import { isLentVerse, readersBible } from '../data/translations.js';
import { placeInMended } from './verse-was.js';
import { normalizeExcerptDisplay } from './excerpt-display.js';

/** The Matthew Study Bible's text is its own (corrected) edition, not a translation Settings picks. */
const STUDY_TAG = ' (Study Bible)';
/** Elements that start a line of their own. */
const BLOCK_TAGS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'SECTION', 'ARTICLE']);
const PUBLIC_KINDS = new Set(['bible', 'study', 'letter', 'wtlb', 'blessed', 'holy-days']);

/** A verse block's key: bible:<book>:<ch>:<v> or study:<book>-<ch>:<v> (a study
    note's key carries a suffix, "12-s0", and is a paragraph, not a verse).
    @param {string} key */
export function isVerseKey(key) {
  return /^bible:[^:]+:\d+:\d+$/.test(key) || /^study:[^:]+-\d+:\d+$/.test(key);
}

/** The reference of a run of blocks by its first and last key: "John 3:16",
    "John 3:16-18", "John 3:36-4:2"; anything else keeps its first block's
    label. (Share and Repeat label a passage the same way.)
    @param {string} firstKey @param {string | null} [lastKey] */
export function passageLabel(firstKey, lastKey) {
  const label = _bookmarkSourceLabel(firstKey);
  if (!lastKey || lastKey === firstKey) return label;
  const a = firstKey.split(':'), b = lastKey.split(':');
  if (a[0] === 'bible' && b[0] === 'bible' && a[1] === b[1] && a[3] && b[3]) {
    return label + '-' + (a[2] === b[2] ? b[3] : b[2] + ':' + b[3]);
  }
  if (isVerseKey(firstKey) && isVerseKey(lastKey) && a[0] === 'study' && b[0] === 'study') {
    const ca = /^(.+)-(\d+)$/.exec(a[1]), cb = /^(.+)-(\d+)$/.exec(b[1]);
    if (ca && cb && ca[1] === cb[1]) return label + '-' + (ca[2] === cb[2] ? b[2] : cb[2] + ':' + b[2]);
  }
  return label;
}

/** n6-10: a Bible quote is in the reader's translation, so its reference names
    it: " (KJV)", read from Settings at the moment of the copy. Nothing when the
    settings are not known (no claim is better than a wrong one), for a
    non-Bible key, or for a book the Bible reader does not translate.
    TRANSLATION_OPTIONS is a top-level `const` in index.html: a global binding
    but NOT a window property, so it is read by bare name (translations.js
    translationLabel does the same). Reading it off window found nothing, and
    every quote said NKJV whatever the reader was reading.
    A verse the edition does not carry stands on the page in the NKJV's words, and is named so: "Mark 9:44 (NKJV)", and in
    a run "Mark 9:43-45 (BSB; 44 NKJV)".
    @param {string} key @param {string} [lastKey] the run's last verse */
export function translationTag(key, lastKey = key) {
  const p = String(key || '').split(':');
  if (p[0] !== 'bible' || !p[1] || !isTranslatedBook(p[1])) return '';
  if (typeof StateStore === 'undefined' || !StateStore) return '';
  const last = lastKey.split(':'), code = pageEdition(key), lent = [];
  const to = last[2] === p[2] ? Number(last[3]) : 0;
  for (let n = Number(p[3]); n <= to; n++) if (isLentVerse(p[1], p[2], n, code)) lent.push(n);
  if (lent.length && lent.length > to - Number(p[3])) return ' (NKJV)';
  const opts = typeof TRANSLATION_OPTIONS !== 'undefined' && Array.isArray(TRANSLATION_OPTIONS) ? TRANSLATION_OPTIONS : [];
  const found = opts.find((o) => o.id === code);
  const name = code === 'orig' ? tongueOf(p[1]) : found ? citedLabel(found.label) : 'NKJV';   // "John 3:16 (Greek)"
  return ' (' + name + (lent.length ? '; ' + lent.join(', ') + ' NKJV' : '') + ')';
}

/** The edition a verse's words are from: the page's, or the NKJV where that one has no such verse. @param {string} key */
export function editionOf(key) {
  const code = pageEdition(key), p = String(key).split(':');
  return isLentVerse(p[1], p[2], Number(p[3]), code) ? 'nkjv' : code;
}

/** The edition the page a verse stands on is shown in ('kjv'), else the reader's own from Settings. @param {string} key */
function pageEdition(key) {
  let code = readersBible();
  // rs1: the words copied are the ones on the page. While a recording plays, the chapter shows the recording's
  // edition ("KJV text, to match the recording"), and BibleChapterView names it on the chapter body.
  try {
    const el = typeof document !== 'undefined' ? document.querySelector(`[data-hl-key="${String(key).replace(/"/g, '')}"]`) : null;
    const shown = el && el.closest('[data-translation]');
    if (shown) code = shown.getAttribute('data-translation') || code;
  } catch (_e) { /* the page's edition unknown: the reader's */ }
  return code;
}

/** cite-r (Corbin 2026-10-26): "When copy pasting, nkjv r and KJV R should drop
    the R. I know it's accurate but I feel a little sheepish making my own named
    translation". A copy or share out of a restored-name edition cites the
    edition it restores ("NKJV-R" -> "NKJV"); the words stay as shown, and the
    app's own labels (picker, headers, compare) keep the R to tell them apart.
    @param {string} label */
export function citedLabel(label) {
  return String(label).replace(/[-\s]R$/, '');
}

/** cp3 (Corbin 2026-09-27): "the attached link actually HIGHLIGHTS the shared
    text on the website proper. Great idea, but that should be an option, not
    the default. Default should just be the link to the main letter." A website
    link names the letter's page (a compilation entry's section) unless
    Settings › Copy & Share › Highlight the Passage is on; then it quotes the
    copied words as well (#:~:text=), and the site opens on them highlighted.
    Read from Settings at the moment of the copy, like the translation.
    @returns {boolean} */
export function highlightLinks() {
  if (typeof StateStore === 'undefined' || !StateStore) return false;
  try { const s = StateStore.get(); return !!(s && s.settings && s.settings.linkHighlight); } catch (_e) { return false; }
}

/** Does the Bible reader show this book in the reader's translation? Every
    book on its canonical list does. Matthew is "matthew-plain" there: the plain
    NKJV Matthew, translated like the rest; the old test for a '-' (meant for
    TSOT Matthew's own text) dropped its tag. Before the list is known (tests,
    a cold start) the key is taken at its word.
    @param {string} id */
function isTranslatedBook(id) {
  const list = typeof BIBLE_BOOK_LIST !== 'undefined' && Array.isArray(BIBLE_BOOK_LIST) ? BIBLE_BOOK_LIST : null;
  if (!list || !list.length) return true;
  return list.some((b) => !!b && b.id === id);
}

/**
 * @typedef {{ reference: string, target: import('./site-link.js').SiteTarget | null, quoteKeys?: Set<string>,
 *   kind?: 'scripture' | 'letter', place?: string, translation?: string, title?: string, citation?: string }} Origin
 *   reference: the line a copy ends with ('' for none); target: where the words
 *   live on the site (null: nowhere, as for the Bible); quoteKeys: the blocks
 *   whose words the site's page has (all of them when absent).
 */

/** What a copy of these blocks ends with, and where they live on the site.
    A numbered letter is cited with its collection and number, "Volume One,
    Letter 1: Chosen by God" (U07.4); any other letter-family entry by its
    title and its collection, "Embracing The Gift (Regarding The Holy Days)";
    Hidden Manna keeps its title alone: it is reached only through the Matthew
    study chain and is never named as a collection in the open.
    @param {string[]} keys  the copied blocks' keys, in reading order
    @returns {Origin} */
function passageOrigin(keys) {
  /** @type {Origin} */
  const none = { reference: '', target: null };
  if (!keys.length) return none;
  const p = keys[0].split(':');
  const kind = p[0];
  if (!PUBLIC_KINDS.has(kind)) return none;
  const verses = keys.filter(isVerseKey);
  /** SHARE1: a Bible place and its translation, kept apart for Settings > Sharing.
      @param {string} place @param {string} tag  " (NKJV)" or '' @param {any} target */
  const scripture = (place, tag, target) => ({
    reference: place ? place + tag : '', target, kind: /** @type {'scripture'} */ ('scripture'), place,
    translation: tag.replace(/^ \(|\)$/g, ''), title: place, citation: place + tag,
  });
  if (verses.length) {
    const label = passageLabel(verses[0], verses[verses.length - 1]);
    return kind === 'study' ? scripture(label, STUDY_TAG, pageTarget(MATTHEW_STUDY_PAGE)) : scripture(label, translationTag(verses[0], verses[verses.length - 1]), null);
  }
  // A whole chapter (a page's own key): "John 7 (NKJV)", "Matthew 5 (Study Bible)".
  if (kind === 'bible') return p.length === 3 ? scripture(_bookmarkSourceLabel(keys[0]), translationTag(keys[0]), null) : none;
  if (kind === 'study') {
    const ch = p.length === 2 ? /^(.+)-(\d+)$/.exec(p[1] || '') : null;
    if (p.length !== 2) return { ...scripture(_bookmarkSourceLabel(keys[0]), '', pageTarget(MATTHEW_STUDY_PAGE)), kind: 'letter' };
    return ch ? scripture(ch[1].charAt(0).toUpperCase() + ch[1].slice(1) + ' ' + ch[2], STUDY_TAG, pageTarget(MATTHEW_STUDY_PAGE))
      : { reference: '', target: pageTarget(MATTHEW_STUDY_PAGE) };
  }
  const ctx = typeof findEntryContext === 'function' ? findEntryContext(p[1], kind) : null;
  if (!ctx || !ctx.title) return none;
  if (ctx.screen === 'answers-entry') return answersOrigin(ctx, keys);
  const num = ctx.kind === 'letter' && ctx.entry && Number.isInteger(ctx.entry.num) && ctx.entry.num > 0 ? ctx.entry.num : 0;
  const reference = !ctx.collection || ctx.screen === 'hm-letter' ? ctx.title
    : num ? ctx.collection + ', Letter ' + num + ': ' + ctx.title
      : ctx.title + ' (' + ctx.collection + ')';
  return { reference, target: siteTarget(ctx), ...letterParts(ctx.title, reference, ctx.entry) };
}

/** SHARE1: a letter's title and its full citation (the copy's reference line, then the date the letter gives:
    "Volume Two, Letter 1: The Wide Path · 3/28/05"), for Settings > Sharing's letter tiers.
    @param {string} title @param {string} reference @param {any} entry */
function letterParts(title, reference, entry) {
  const date = entry && typeof entry.date === 'string' ? entry.date.trim() : '';
  return { kind: /** @type {'letter'} */ ('letter'), place: reference, translation: '', title, citation: reference + (date ? ' · ' + date : '') };
}

/** An Answers topic is passages quoted from the letters. Copied words within
    one passage name the letter they are from (the passage's "~ [From …]" line)
    and link there, quoting only the letter's own words (not the source line,
    a divider or the site's section headings); words across passages name the
    topic and link its page on answersonlygodcangive.com.
    @param {{ title: string, collection?: string, entry?: any }} ctx
    @param {string[]} keys
    @returns {Origin} */
function answersOrigin(ctx, keys) {
  const paras = ctx.entry && Array.isArray(ctx.entry.paragraphs) ? ctx.entry.paragraphs : [];
  // A key's tail is the paragraph's id (address stage); its place is where the passage is looked up.
  const placeOf = (/** @type {string} */ k) => blockIndexOf(paras, Number(k.split(':')[2]));
  const at = keys.map(placeOf).filter((n) => n >= 0);
  const src = at.length ? passageSource(paras, Math.min(...at), Math.max(...at)) : null;
  const quoteKeys = new Set(keys.filter((k) => isQuotedWords(paras[placeOf(k)])));
  if (src) {
    const reference = src.title + ' (' + collectionName(src.collection) + ')';
    return { reference, target: sourceTarget(src.title, src.collection), quoteKeys, ...letterParts(src.title, reference, null) };
  }
  const href = ctx.entry && typeof ctx.entry.siteUrl === 'string' ? ctx.entry.siteUrl : '';
  const reference = ctx.title + ' (' + ctx.collection + ')';
  return { reference, target: href ? { href } : null, quoteKeys, ...letterParts(ctx.title, reference, null) };
}

/** cp4: copied words as a quotation (one definition, utils/share-ending.js). */
export { quotedPassage };

/** The line a copy of these blocks ends with, or '' for none.
    @param {string[]} keys  the copied blocks' keys, in reading order */
export function passageReference(keys) {
  return passageOrigin(keys).reference;
}

/** A sheet's reference for the verse text it shows: the reference itself when
    it names its translation ("John 14:6 (KJV)", "(HNV & CEB)", "(corrected
    version)"), otherwise with " (NKJV)" (the letters cite the NKJV, and a sheet
    falls back to the NKJV corpus).
    @param {string} ref */
export function sheetReference(ref) {
  const r = String(ref || '').trim();
  if (!r) return '';
  return /\([A-Za-z][A-Za-z0-9& -]*\)$/.test(r) ? r : r + ' (NKJV)';
}

/** What a page or a sheet declares for its words outside any verse block:
    data-copy-ref (a literal: a sheet's "John 3:16 (NKJV)") or data-copy-key
    (named, and placed on the site, like a passage: "letter:the-wide-path" is
    "The Wide Path (Volume Two)" at its page). null when the range is under
    neither.
    @param {Range} range
    @returns {Origin | null} */
function declaredOrigin(range) {
  const node = range.commonAncestorContainer;
  const el = node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement;
  const host = el && el.closest ? el.closest('[data-copy-ref], [data-copy-key]') : null;
  if (!host || host.closest(OFF_PAGE)) return null;
  const literal = host.getAttribute('data-copy-ref');
  if (literal) {
    // A verse sheet's "John 14:6 (KJV)": its place and its translation, apart (SHARE1).
    const m = /^(.*?)\s*\(([A-Za-z][A-Za-z0-9& -]*)\)$/.exec(literal);
    const place = m ? m[1] : literal;
    return { reference: literal, target: null, kind: 'scripture', place, translation: m ? m[2] : '', title: place, citation: literal };
  }
  const key = host.getAttribute('data-copy-key') || '';
  const origin = key ? passageOrigin([key]) : null;
  return origin && origin.reference ? origin : null;
}

/** SHARE1: an origin as a share-ending source (null when it names nothing), with its website link and the app's
    link for `key` (the first block).
    @param {Origin} origin @param {string} siteLink @param {string | null | undefined} key
    @returns {import('./share-ending.js').PassageSource | null} */
function sourceOf(origin, siteLink, key) {
  if (!origin || !origin.reference || !origin.kind) return null;
  const k = key && /^bible:[^:]+:\d+$/.test(key) ? key + ':1' : key;   // a whole chapter opens at its first verse
  return {
    kind: origin.kind, place: origin.place || origin.reference, translation: origin.translation || '',
    title: origin.title || origin.reference, citation: origin.citation || origin.reference,
    siteLink: siteLink || '', appLink: (k && passageLinkFor(k)) || '',
  };
}

/** The data-copy-key a range's words are declared under, or ''. @param {Range} range */
function hostKey(range) {
  const node = range.commonAncestorContainer;
  const el = node && node.nodeType === 1 ? /** @type {Element} */ (node) : node && node.parentElement;
  const host = el && el.closest ? el.closest('[data-copy-key]') : null;
  return host ? host.getAttribute('data-copy-key') || '' : '';
}

/**
 * SHARE1: where these blocks are from, as Copy and Share name them (utils/share-ending.js), for a passage
 * that is not a selection on screen: a note's, a mark's. null for words no reader can open (the journal).
 * @param {string[]} keys  the blocks' keys, in reading order
 * @param {string[][]} [quote]  the words, block by block: for a website link's text fragment (Highlight the passage), and a
 *   mark's or a note's may be another Bible's than the page's, which is then not named
 * @returns {import('./share-ending.js').PassageSource | null}
 */
export function passageSourceFor(keys, quote) {
  const list = (keys || []).map((k) => String(k || '').replace(/:\d+-\d+$/, '')).filter(Boolean);
  if (!list.length) return null;
  const origin = passageOrigin(list);
  const site = origin.target ? siteUrl(origin.target, quote && highlightLinks() ? quote : undefined) || '' : '';
  const source = sourceOf(origin, site, list[0]);
  const verse = quote && list[0].startsWith('bible:') ? document.querySelector('[data-hl-key="' + CSS.escape(list[0]) + '"]') : null;
  const bare = (/** @type {string | null} */ s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  if (source && quote && verse && !bare(verse.textContent).includes(bare(quote[0].join('')))) source.translation = '';
  return source;
}

/** The reading page on screen, for the ⋯ menu: its name, its place on the site (a letter's page, a compilation
    entry's section, an Answers topic's own page; '' where the site has none, as for the Bible), which "Copy website
    link" copies (cp2), and the whole page as something to share: the app's link opens it at its first block. The
    page is the one whose data-copy-key is not a swipe preview's. null on a screen that is no reading page. A Hidden
    Manna page is not offered to share: it is reached through its study alone.
    @param {ParentNode} [root]
    @returns {{ link: string, reference: string, source: import('./share-ending.js').PassageSource | null } | null} */
export function pageOnScreen(root = document) {
  const host = Array.from(root.querySelectorAll('[data-copy-key]')).find((el) => !el.closest(OFF_PAGE));
  const key = host ? host.getAttribute('data-copy-key') || '' : '';
  const origin = key ? passageOrigin([key]) : null;
  if (!host || !origin || (!origin.reference && !origin.target)) return null;
  const link = origin.target ? siteUrl(origin.target) || '' : '';
  const [kind, id] = key.split(':');
  const ctx = kind !== 'bible' && kind !== 'study' && typeof findEntryContext === 'function' ? findEntryContext(id, kind) : null;
  const first = host.querySelector('[data-hl-key]');
  return { link, reference: origin.reference,
    source: ctx && ctx.screen === 'hm-letter' ? null : sourceOf(origin, link, first ? first.getAttribute('data-hl-key') : null) };
}

/** Does the boundary at `offset` in `node` fall inside a word ("Bel|oved")?
    @param {Node} node @param {number} offset */
function splitsWord(node, offset) {
  if (node.nodeType !== 3) return false;
  const s = /** @type {Text} */ (node).data;
  return offset > 0 && offset < s.length && /[\p{L}\p{N}]/u.test(s[offset - 1]) && /[\p{L}\p{N}]/u.test(s[offset]);
}

/** The copied words, line by line, for the link's quote: a line never runs
    across a paragraph, a poem's line, a footnote bubble or a verse number
    (where the site's words break as well: its footnotes are "[1]" marks), and
    a word the selection cuts in two is left out (the page has no "eloved").
    @param {Range[]} clips  the copied parts of the passage's blocks, in order
    @returns {string[][]} */
function quoteLines(clips) {
  /** @type {string[][]} */
  const lines = [];
  let line = '';
  // A line of marks alone ("dunghill³..." leaves "...") is nothing to find.
  const flush = () => { const t = line.trim(); if (/[\p{L}\p{N}]/u.test(t)) lines.push(t.split(/\s+/)); line = ''; };
  /** @param {Node} node */
  const walk = (node) => {
    if (node.nodeType === 3) { /** @type {Text} */ (node).data.split('\n').forEach((t, i) => { if (i) flush(); line += t; }); return; }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    const el = node.nodeType === 1 ? /** @type {Element} */ (node) : null;
    if (el && (el.matches(ANNOTATION_CHROME) || el.matches(VERSE_NUMBER) || el.tagName === 'BR' || el.tagName === 'BUTTON')) { flush(); return; }
    const block = !!el && BLOCK_TAGS.has(el.tagName);
    if (block) flush();
    node.childNodes.forEach(walk);
    if (block) flush();
  };
  clips.forEach((c, i) => {
    const start = lines.length;
    walk(c.cloneContents());
    flush();
    if (i === 0 && lines.length > start && splitsWord(c.startContainer, c.startOffset)) lines[start].shift();
    if (i === clips.length - 1 && lines.length > start && splitsWord(c.endContainer, c.endOffset)) lines[lines.length - 1].pop();
  });
  return lines;
}

/** A cite in the running text ("(Colossians 1:16-17)"). The texts write most of them right against the word before, and the
    page keeps them apart with a margin, which plain text has not got. */
const CITE = '.wtlb-cite, .inline-scrip-ref';
/** The verses a study note is on ("5:22, 29, 30"), on a line of their own over its words (StudyPanels, InlineNotes). */
const NOTE_REF = '.scripture-ref-tag, .inline-note-tag';

/** Plain text of a cloned block: whitespace collapsed as the page shows it,
    a line per line break of the text, per <br>, per block element and per line of a poem (.vl-next, VerseLines.jsx), chrome left out, a verse number
    followed by a space (or left out, `numbers` false), a cite after a space.
    @param {Node} frag @param {boolean} [numbers] @returns {string} */
export function plainText(frag, numbers = true) {
  let out = '';
  const newline = () => { if (out && out[out.length - 1] !== '\n') out += '\n'; };
  /** @param {Node} node */
  const walk = (node) => {
    if (node.nodeType === 3) { out += /** @type {Text} */ (node).data.replace(/\s+/g, (s) => (s.includes('\n') ? '\n' : ' ')); return; }
    if (node.nodeType !== 1 && node.nodeType !== 11) return;
    const el = node.nodeType === 1 ? /** @type {Element} */ (node) : null;
    if (el) {
      if (el.matches(ANNOTATION_CHROME)) return;
      if (el.tagName === 'BR') { out += '\n'; return; }
      if (el.classList.contains('vl-next')) { newline(); return; }
      if (el.tagName === 'BUTTON') return;   // a control's label ("Go to John 3:16") is not the passage
      if (el.matches(VERSE_NUMBER)) {
        const n = (el.textContent || '').trim();
        if (n && numbers) out += n + ' ';
        return;
      }
      if (el.matches(CITE) && /[^\s([{“‘"'—–-]$/.test(out)) out += ' ';
    }
    const block = !!el && BLOCK_TAGS.has(el.tagName);
    if (block) newline();
    node.childNodes.forEach(walk);
    if (block || (el && el.matches(NOTE_REF))) newline();
  };
  walk(frag);
  return out.split('\n').map((l) => l.replace(/ {2,}/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}

/** The verse number element beside a verse block (Bible and study verses keep
    it outside the block, in the gutter), or null.
    @param {Element} el */
function verseNumberOf(el) {
  let sib = el.previousElementSibling;
  while (sib && !sib.classList.contains('verse-num')) sib = sib.previousElementSibling;
  return sib;
}

/**
 * What a copy of `range` puts on the clipboard, or null when the range holds
 * no reading text (the browser's own copy stands then). With a reference,
 * `text` quotes `body`, leaves a blank line, then gives the `link` (its place
 * on thevolumesoftruth.com, cp2) alone, or the `reference` where there is no
 * link (cp4; Corbin 2026-11-11). Without one, `text` is `body`, then the link. With `numbers` false the verse numbers are left
 * out, and a single verse never has one. The link
 * names the letter's page (a compilation entry's section) and quotes the copied
 * words only with `quote` (by default the reader's Highlight the Passage, cp3).
 * The range is read as the reading text it covers (rs1, utils/reading-range.js):
 * a selection of one verse number alone copies its verse.
 * @param {Range} selected
 * @param {{ numbers?: boolean, quote?: boolean }} [opts]
 * @returns {{ text: string, source: import('./share-ending.js').PassageSource | null, body: string, reference: string,
 *   link: string, keys: string[], isPublic: boolean } | null}
 */
export function passageCopy(selected, { numbers = true, quote = highlightLinks() } = {}) {
  if (!selected || selected.collapsed) return null;
  const covered = readingRange(selected);
  const range = covered ? covered.range : selected;
  /** @type {{ el: Element, key: string, body: string, clip: Range, fromTop: boolean }[]} */
  const parts = [];
  readingBlocksIn(range).forEach((el) => {
    const clip = clipTo(range, el);
    if (!clip) return;
    const body = plainText(clip.cloneContents(), numbers);
    if (!body) return;
    // Is the block copied from its first word? (nothing but an opening quote before the clip: a mark leaves that out)
    const before = document.createRange();
    before.setStart(el, 0);
    before.setEnd(clip.startContainer, clip.startOffset);
    parts.push({ el, key: el.getAttribute('data-hl-key') || '', body, clip, fromTop: !/[\p{L}\p{N}]/u.test(plainText(before.cloneContents())) });
  });
  // share-link (Corbin 2026-11-11, "Append only the link itself"): a named passage with a link is the quoted words,
  // a blank line, then the link alone; with no link the reference stays under the quote.
  // SHARE1 (Corbin 2026-11-12, "make it controllable"): what follows the words is the reader's Copy setting for
  // Scripture or the letters (utils/share-ending.js); the source carries both links for Share's own setting.
  const ending = (/** @type {string} */ body, /** @type {Origin} */ origin, /** @type {string} */ link, /** @type {string} */ key) => {
    const source = sourceOf(origin, link, key);
    return { text: sharedText(body, source, { action: 'copy' }), source };
  };
  if (!parts.length) {
    // No verse block in it: words a page or a sheet declares a reference for
    // (a heading, an intro quote, a footnote's verse), or none of ours.
    const declared = declaredOrigin(range);
    // A sheet's one verse is named by its reference: no number (cp4).
    const frag = range.cloneContents();
    const several = frag.querySelectorAll(VERSE_NUMBER).length > 1;
    const words = declared ? plainText(frag, numbers && several) : '';
    if (!declared || !words) return null;
    const link = declared.target ? siteUrl(declared.target, quote ? quoteLines([range]) : undefined) : '';
    const done = ending(words, declared, link, hostKey(range));
    return { text: done.text, source: done.source, body: words, reference: declared.reference, link, keys: [], isPublic: true };
  }
  const manyVerses = parts.filter((p) => isVerseKey(p.key)).length > 1;
  let text = '';
  parts.forEach((p, i) => {
    let body = p.body;
    const numEl = numbers && isVerseKey(p.key) ? verseNumberOf(p.el) : null;
    if (numEl) {
      const numClip = clipTo(range, numEl);
      const picked = !!numClip && numClip.toString().trim() !== '';
      const n = (numEl.textContent || '').trim();
      // cp4: one verse is named by its reference alone, never numbered.
      if (n && manyVerses && (picked || p.fromTop)) body = n + ' ' + body;
    }
    if (i > 0) text += (isVerseKey(parts[i - 1].key) && isVerseKey(p.key)) || p.el.classList.contains('is-tight') ? '\n' : '\n\n';
    text += body;
  });
  // The KJV's psalm title stands over verse 1, in no block of its own: chosen with it, it goes out over it.
  const first = parts[0].el.closest('.verse'), over = first && first.previousElementSibling;
  const title = over && over.matches('.psalm-title') ? clipTo(selected, over) : null;
  if (title) text = plainText(title.cloneContents()) + '\n' + text;
  const keys = parts.map((p) => p.key);
  const isPublic = PUBLIC_KINDS.has(keys[0].split(':')[0]);
  // A block whose entry cannot be named still carries its page's name.
  let origin = passageOrigin(keys);
  if (!origin.reference && isPublic) origin = declaredOrigin(range) || origin;
  const quoted = origin.quoteKeys;
  const link = origin.target
    ? siteUrl(origin.target, quote ? quoteLines(parts.filter((p) => !quoted || quoted.has(p.key)).map((p) => p.clip)) : undefined)
    : '';
  const done = ending(text, origin, link, keys[0]);
  return {
    text: done.text,
    source: done.source,
    body: text,
    reference: origin.reference,
    link,
    keys,
    isPublic,
  };
}

/**
 * A mark's kept words as its verse has them now, where a wrong one of ours was mended since (utils/verse-was.js): "make they
 * name great" is copied, shared and noted as "make thy name great". Read off the page; what is kept stays as it is.
 * @param {string} groupId @param {string} words
 * @returns {string}
 */
export function mendedWords(groupId, words) {
  const hosts = new Set([...document.querySelectorAll('mark[data-group-id]')].filter((m) => m.getAttribute('data-group-id') === groupId).map((m) => m.closest('[data-hl-key]')));
  for (const host of hosts) {
    const key = host && host.getAttribute('data-hl-key'), text = host && host.textContent;
    if (!key || !text) continue;
    for (const a of AnnotationStore.get(key) || []) {
      const at = a.groupId === groupId && a.text ? placeInMended(text, a, key, host.closest('[data-translation]')?.getAttribute('data-translation')) : null;
      if (at) words = words.replace(normalizeExcerptDisplay(a.text), () => normalizeExcerptDisplay(text.slice(at.start, at.end)));
    }
  }
  return words;
}

/**
 * A mark's words as its Copy and Share send them, the way a selection of them goes out: a psalm and a poem in their
 * lines, each verse on its own. That is read off the page, so only while the mark is on it and still stands on the
 * words it was made with (none of it under a newer mark); else the words as they were kept.
 * @param {string} groupId @param {string} words
 * @returns {string}
 */
export function markedWords(groupId, words) {
  const marks = [...document.querySelectorAll('mark[data-group-id]')].filter((m) => m.getAttribute('data-group-id') === groupId);
  if (!marks.length) return words;
  const range = document.createRange();
  range.setStartBefore(marks[0]);
  range.setEndAfter(marks[marks.length - 1]);
  const bare = (/** @type {string} */ s) => s.replace(/[^\p{L}\p{N}]+/gu, '');
  const plain = passageCopy(range, { numbers: false, quote: false });
  if (!plain || bare(plain.body) !== bare(words)) return words;
  return /** @type {{ body: string }} */ (passageCopy(range, { quote: false })).body;
}
