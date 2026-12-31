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
     footnote digits and note / link icons left out
     (ANNOTATION_CHROME, the one list the annotation recorder uses);
   - only the reading blocks, and the words with no key that stand before
     them (UNKEYED): the hero, headings, ornaments and nav cards a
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
import { NOTE_NUMBER, alsoKeys, keyedBlock } from '../renderer/mark-keys.js';
import { siteTarget, sourceTarget, pageTarget, siteUrl, collectionName, MATTHEW_STUDY_PAGE } from './site-link.js';
import { passageSource, isQuotedWords } from './answers-contents.js';
import { blockId, blockIndexOf } from './hl-keys.js';
import { passageLinkFor, wordsPicked } from './passage-link.js';
import { gatheredFrom, placeName } from './reading-order.js';
import { quotedPassage, sharedText } from './share-ending.js';
// Which blocks a range covers, and where its ends sit on a verse number (rs1): one definition with the toolbar's.
import { OFF_PAGE, VERSE_NUMBER, readingBlocksIn, clipTo, readingRange, fromFirstWord, toWholeWords } from './reading-range.js';
import { tongueAt } from './book-category.js';
import { bibleFor, isTranslationLoaded, readersBible, translateVerse, translationOptions, wordsOf } from '../data/translations.js';
import { verseText } from './scripture-web/panel-model.js';
import { blockTextAt } from './scripture-web/vot-citations.js';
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

/** " (KJV)" without its brackets. @param {string} tag */
const bareTag = (tag) => tag.replace(/^ \(|\)$/g, '');

/** n6-10: a Bible quote is in the reader's translation, so its reference names
    it: " (KJV)", read from Settings at the moment of the copy. Nothing when the
    settings are not known (no claim is better than a wrong one), for a
    non-Bible key, or for a book the Bible reader does not translate.
    A verse the edition does not carry stands on the page in the NKJV's words, and is named so: "Mark 9:44 (NKJV)", and in
    a run "Mark 9:43-45 (BSB; 44 NKJV)".
    @param {string} key @param {string} [lastKey] the run's last verse @param {string} [code] the edition the words are from, where it is not the page's */
export function translationTag(key, lastKey = key, code = pageEdition(key)) {
  const p = String(key || '').split(':');
  if (p[0] !== 'bible' || !p[1] || !isTranslatedBook(p[1])) return '';
  if (typeof StateStore === 'undefined' || !StateStore) return '';
  const last = lastKey.split(':');
  const found = translationOptions().find((o) => o.id === code);
  const name = code === 'orig' ? tongueAt({ bookId: p[1], chapter: p[2], verse: p[3] }) : found ? citedLabel(found.label) : 'NKJV';   // "John 3:16 (Greek)"
  return ' (' + wordsOf(name, p[1], p[2], Number(p[3]), last[2] === p[2] ? Number(last[3]) : 0, code) + ')';
}

/** The edition the page a verse stands on is shown in ('kjv'), else the one the reader has that book in. @param {string} key */
export function pageEdition(key) {
  let code = bibleFor(readersBible(), String(key).split(':')[1]);
  // rs1: the words copied are the ones on the page. While a recording plays, the chapter shows the recording's
  // edition ("KJV text, to match the recording"), and BibleChapterView names it on the chapter body.
  try {
    const el = keyedBlock(document, key);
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
    title and its collection, "Embracing The Gift (Words To Live By: Part One)".
    A study's page goes by the names over it, "Purity, Part Two: Avoiding Sin",
    and a letter The Holy Days gathers by its place in its own Volume.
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
    translation: bareTag(tag), title: place, citation: place + tag,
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
  const own = ctx.studyId ? placeName({ kind: 'study', studyId: ctx.studyId, chapterId: ctx.studyChapterId }) : gatheredFrom(ctx.screen === 'holy-days-entry' && p[1]);
  const { title, collection } = own.title ? own : ctx, num = ctx.kind === 'letter' && ctx.entry?.num;
  const sub = own.title ? own.sub : num > 0 ? 'Letter ' + num : '';
  const reference = !collection ? title
    : ctx.studyId || /^L/.test(sub) ? collection + (sub && ', ' + sub) + ': ' + title.replace(/:$/, '')
      : title + ' (' + collection + ')';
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
    const name = src.site || src.title;   // "Addendum to “Obey God”", on Obey God's page
    const reference = name + ' (' + collectionName(src.collection) + ')';
    return { reference, target: sourceTarget(src.title, src.collection), quoteKeys, ...letterParts(name, reference, null) };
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

/** The element that says where a range's words are from: the one they all stand in. A triple-click ends at the first letter
    of the text after its paragraph, which is none of its words: they are then those of the one it starts in.
    @param {Range} range @returns {Element | null} */
function hostOf(range) {
  const over = (/** @type {Node} */ node) => {
    const el = node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement;
    return el ? el.closest('[data-copy-ref], [data-copy-key]') : null;
  };
  const own = over(range.startContainer), clip = own && clipTo(range, own);
  return clip && clip.toString().trim() === range.toString().trim() ? own : over(range.commonAncestorContainer);
}

/** What a page or a sheet declares for its words outside any verse block:
    data-copy-ref (a literal: a sheet's "John 3:16 (NKJV)") or data-copy-key
    (named, and placed on the site, like a passage: "letter:the-wide-path" is
    "The Wide Path (Volume Two)" at its page). null when the range is under
    neither.
    @param {Range} range
    @returns {Origin | null} */
function declaredOrigin(range) {
  const host = hostOf(range);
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

/** Where a page's own key opens: a chapter at its first verse, any other page at its first block. @param {string} key */
function firstOf(key) {
  if (/^(bible:[^:]+|study):[^:]+$/.test(key)) return key + ':1';
  const p = key.split(':'), entry = p[2] || typeof findEntryContext !== 'function' ? null : findEntryContext(p[1], p[0])?.entry;
  return entry ? key + ':' + blockId((entry.blocks || entry.paragraphs || [])[0], 0) : key;
}

/** SHARE1: an origin as a share-ending source (null when it names nothing), with its link on the website and the app's own for
    `key` (the first block, or the page), and each of them at the words themselves.
    @param {Origin} origin @param {string | null | undefined} key @param {string[][]} [words]  the words, line by line
    @param {import('./passage-link.js').SentWords | null} [range]  where they stand, from the block `key` on
    @returns {import('./share-ending.js').PassageSource | null} */
function sourceOf({ reference, kind, place = '', translation = '', title = '', citation = '', quoteKeys, target }, key, words, range) {
  return reference && kind ? { kind, place, translation, title, citation, excerpts: quoteKeys && true,
    siteLink: siteUrl(target), siteAt: words && siteUrl(target, words),
    appLink: (key && passageLinkFor(firstOf(key))) || '', appAt: (key && range && passageLinkFor(key, range)) || '' } : null;
}

/** Where a clip's boundary stands in its block's text, every text node counted in order.
    @param {Element} el @param {Node} node @param {number} offset */
function clipOffset(el, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(node, offset);
  return r.toString().length;
}

/** Where the picked words stand, for the app's link to them (utils/passage-link.js).
    @param {{ el: Element, key?: string | null, clip: Range }[]} parts @returns {import('./passage-link.js').SentWords | null} */
function pickedRange(parts) {
  const keyed = parts.filter((p) => p.key), first = keyed[0], last = keyed[keyed.length - 1];
  if (!first) return null;
  const start = clipOffset(first.el, first.clip.startContainer, first.clip.startOffset), end = clipOffset(last.el, last.clip.endContainer, last.clip.endOffset);
  const one = first.key === last.key, from = first.el.textContent || '';
  return wordsPicked(start, one ? [from.slice(start, end)] : [from.slice(start), (last.el.textContent || '').slice(0, end)],
    { endKey: one ? undefined : String(last.key), ed: first.el.closest('[data-translation]')?.getAttribute('data-translation') || undefined });
}

/** The data-copy-key a range's words are declared under, or ''. @param {Range} range */
function hostKey(range) {
  const said = hostOf(range), host = said && said.closest('[data-copy-key]');
  return host ? host.getAttribute('data-copy-key') || '' : '';
}

/**
 * SHARE1: where these blocks are from, as Copy and Share name them (utils/share-ending.js), for a passage
 * that is not a selection on screen: a note's, a mark's. null for words no reader can open (the journal).
 * @param {string[]} keys  the blocks' keys, in reading order
 * @param {string[][]} [quote]  the words, block by block: for a website link's text fragment, and a
 *   mark's or a note's may be another Bible's than the page's, which is named only when all of them are its own; else the
 *   NKJV, which is always at hand, if they are that one's
 * @param {string} [bible]  the edition the words were marked in, where the mark kept it: that one is named
 * @param {import('./passage-link.js').SentWords | null} [range]  where the words stand, for the app's link to them
 * @returns {import('./share-ending.js').PassageSource | null}
 */
export function passageSourceFor(keys, quote, bible, range) {
  const list = (keys || []).map((k) => String(k || '').replace(/:\d+-\d+$/, '')).filter(Boolean);
  if (!list.length) return null;
  const origin = passageOrigin(list), ofBible = isVerseKey(list[0]) && list[0].startsWith('bible:'), known = translationOptions().some((o) => o.id === bible);
  const source = sourceOf(origin, list[0], quote, range && ofBible ? known ? { ...range, ed: bible } : null : range);   // of a Bible nobody knows, they would be other words
  if (!source || !quote || !ofBible) return source;
  if (known) {
    source.translation = bareTag(translationTag(list[0], list[list.length - 1], bible));
    return source;
  }
  const own = readersBible();
  let lent = false;   // his Bible is not at hand, and the NKJV's words stand for it
  // the verses as the page shows them, or, shared from a list, as the reader's own Bible has them
  let has = '', nkjv = '';
  for (const key of list) {
    const [, bookId, ch, v] = key.split(':'), chapter = Number(ch), verse = Number(v), el = keyedBlock(document, key);
    const text = verseText({ bookId, chapter, verse });
    if (!el && !isTranslationLoaded(bibleFor(own, bookId))) lent = true;
    has += lettersOf(el ? el.textContent || '' : translateVerse(bookId, chapter, { n: verse, text }, own));
    nkjv += lettersOf(text);
  }
  const holds = (/** @type {string} */ all) => quote.every((words) => all.includes(lettersOf(words.join(''))));
  if (lent || !holds(has)) source.translation = holds(nkjv) ? 'NKJV' : '';
  return source;
}

/** The same for a mark or a note: from its first block to its last, with the words it was made on, as they are kept (' … ' between blocks).
 *  @param {string[]} keys @param {string} [words] @param {{ key: string, ann: { bible?: string, whole?: number | string, start?: number,
 *  end?: number, text?: string } }[]} [segs] its marks: they keep the Bible they were made in (since 2026-12-31; one on a whole verse since
 *  12-25), and where the words stand, for the app's link: only while each still covers exactly the words it kept (an older text's do not) */
export const markSource = (keys, words, segs = []) => {
  const [bible, ...others] = new Set(segs.map(({ ann }) => ann.bible || ann.whole)), last = segs[segs.length - 1];
  const kept = last && segs.length === (keys || []).length && segs.every(({ key, ann }, i) => key === keys[i] && ann.text && Number(ann.end) - Number(ann.start) === ann.text.length);
  return passageSourceFor(keys, words ? words.split(' … ').map((l) => l.split(/\s+/)) : undefined, others.length ? undefined : String(bible),
    kept ? wordsPicked(Number(segs[0].ann.start), [...new Set([segs[0], last])].map(({ ann }) => ann.text || ''), { endKey: segs[1] && last.key }) : null);
};

/** The reading page on screen, for the ⋯ menu: its name, its place on the site (a letter's page, a compilation
    entry's section, an Answers topic's own page; '' where the site has none, as for the Bible), which "Copy website
    link" copies (cp2), and the whole page as something to share: the app's link opens it at its first block. The
    page is the one whose data-copy-key is not a swipe preview's. null on a screen that is no reading page.
    @param {ParentNode} [root]
    @returns {{ link: string, reference: string, source: import('./share-ending.js').PassageSource | null } | null} */
export function pageOnScreen(root = document) {
  const host = Array.from(root.querySelectorAll('[data-copy-key]')).find((el) => !el.closest(OFF_PAGE));
  const key = host ? host.getAttribute('data-copy-key') || '' : '';
  const origin = key ? passageOrigin([key]) : null;
  if (!host || !origin || (!origin.reference && !origin.target)) return null;
  const first = host.querySelector('[data-hl-key]');
  return { link: siteUrl(origin.target), reference: origin.reference, source: sourceOf(origin, first ? first.getAttribute('data-hl-key') : null) };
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
/** The question a letter answers, the passage over a text (LetterView) and the KJV's title over a psalm; in a journal entry the
    passages and cards between its paragraphs, and the name under a quote: no mark is made on them, so they have no key, but
    what is chosen from them with the text goes out where it stands. */
const UNKEYED = '.is-question, .section-intro-quote p, .psalm-title, .jrn-passage-text, .jrn-source, .jrn-embed-words, .jrn-block-quote-cite, .jrn-img-caption';
/** What is the next line of the words before it: a paragraph that is one, a name under a passage or a quote. */
const TIGHT = '.is-tight, .jrn-source, .jrn-block-quote-cite';
/** The verses a study note is on ("5:22, 29, 30"), and a passage's name in a footnote of several (NoteParts), on a line of
    their own over the words; a false doctrine, its truth and "Also See", a line each, and a video's name (AnswersTopic). */
const NOTE_REF = NOTE_NUMBER + ', .note-card-passage, .ans-fd-line, .ans-fd-truth, .ans-media .ans-row-title';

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
      if (el.matches(ANNOTATION_CHROME + ', .sc-compare-none')) return;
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
 * out, and a single verse never has one. The link names the letter's page (a compilation entry's section); whether it also goes
 * to the words themselves is the reader's setting (share-ending.js linkAtWords).
 * The range is read as the reading text it covers (rs1, utils/reading-range.js):
 * a selection of one verse number alone copies its verse.
 * @param {Range} selected
 * @param {{ numbers?: boolean }} [opts]
 * @returns {{ text: string, source: import('./share-ending.js').PassageSource | null, body: string, reference: string,
 *   keys: string[], isPublic: boolean } | null}
 */
export function passageCopy(selected, { numbers = true } = {}) {
  if (!selected || selected.collapsed) return null;
  const covered = readingRange(selected);
  const range = covered ? covered.range : selected;
  /** @type {{ el: Element, key: string, clip: Range, fromTop: boolean }[]}  key: null for the words that have none (UNKEYED) */
  const parts = [];
  const add = (/** @type {Range} */ of) => (/** @type {Element} */ el) => {
    const clip = el.closest(OFF_PAGE) ? null : clipTo(of, el);
    if (!clip || !plainText(clip.cloneContents(), numbers)) return;
    // Is the block copied from its first word? (nothing but an opening quote before the clip: a mark leaves that out)
    const before = document.createRange();
    fromFirstWord(before, el);
    before.setEnd(clip.startContainer, clip.startOffset);
    parts.push({ el, key: /** @type {string} */ (el.getAttribute('data-hl-key')), clip, fromTop: !/[\p{L}\p{N}]/u.test(plainText(before.cloneContents())) });
  };
  const wide = selected.cloneRange();
  toWholeWords(wide);
  document.querySelectorAll(UNKEYED).forEach(add(wide));
  (covered ? covered.blocks : readingBlocksIn(range)).forEach(add(range));
  parts.sort((a, b) => (a.el.compareDocumentPosition(b.el) & 2 ? 1 : -1));
  // share-link (Corbin 2026-11-11, "Append only the link itself"): a named passage with a link is the quoted words,
  // a blank line, then the link alone; with no link the reference stays under the quote.
  // SHARE1 (Corbin 2026-11-12, "make it controllable"): what follows the words is the reader's Copy setting for
  // Scripture or the letters (utils/share-ending.js); the source carries both links for Share's own setting.
  const done = (/** @type {string} */ body, /** @type {Origin} */ origin, /** @type {Range[]} */ clips, /** @type {string} */ key, /** @type {string[]} */ keys, isPublic = true) => {
    const source = sourceOf(origin, key, quoteLines(clips), pickedRange(parts));
    return { text: sharedText(body, source, { action: 'copy' }), source, body, reference: origin.reference, keys, isPublic };
  };
  const keys = parts.map((p) => p.key).filter((k) => k !== null);
  if (!keys.length) {
    // No verse block in it: words a page or a sheet declares a reference for
    // (a heading, an intro quote, a footnote's verse), or none of ours.
    const declared = declaredOrigin(range);
    // A sheet's one verse is named by its reference: no number (cp4).
    const frag = range.cloneContents();
    const several = frag.querySelectorAll(VERSE_NUMBER).length > 1;
    const words = declared ? plainText(frag, numbers && several) : '';
    return declared && words ? done(words, declared, [range], hostKey(range), []) : null;
  }
  const manyVerses = keys.filter(isVerseKey).length > 1;
  let text = '';
  parts.forEach((p, i) => {
    const frag = p.clip.cloneContents(), numEl = numbers && manyVerses && isVerseKey(p.key) ? verseNumberOf(p.el) : null;
    // cp4: one verse is named by its reference alone, never numbered.
    if (numEl && (p.fromTop || (clipTo(range, numEl) || '').toString().trim())) {
      // Where a title opens the verse the number stands after it, as on the page.
      const at = frag.querySelector('.verse-num-at'), n = (numEl.textContent || '').trim() + ' ';
      if (at) at.replaceWith(n); else frag.prepend(n);
    }
    if (i > 0) text += (isVerseKey(p.key) && isVerseKey(parts[i - 1].key ?? p.key)) || p.el.matches(TIGHT) ? '\n' : '\n\n';
    text += plainText(frag, numbers);
  });
  const isPublic = PUBLIC_KINDS.has(keys[0].split(':')[0]);
  // A block whose entry cannot be named still carries its page's name.
  let origin = passageOrigin(keys);
  if (!origin.reference && isPublic) origin = declaredOrigin(range) || origin;
  const quoted = origin.quoteKeys;
  return done(text, origin, parts.filter((p) => !quoted || quoted.has(p.key)).map((p) => p.clip), keys[0], keys, isPublic);
}

/** The pieces a mark is painted in, down the page or a block of it. @param {string | undefined} groupId @param {ParentNode} [root] */
export const markPieces = (groupId, root = document) => [...root.querySelectorAll('mark[data-group-id]')].filter((m) => m.getAttribute('data-group-id') === groupId);

/** The Range from the first of some pieces to the last. @param {Element[]} on @returns {Range} */
function rangeOver(on) {
  const r = document.createRange();
  r.setStartBefore(on[0]);
  r.setEndAfter(on[on.length - 1]);
  return r;
}

/** The Range over all of them; null where the mark is not painted. @param {string | undefined} groupId @param {ParentNode} [root] @returns {Range | null} */
export function markRange(groupId, root) {
  const on = markPieces(groupId, root);
  return on.length ? rangeOver(on) : null;
}

/**
 * A mark's kept words as its verse has them now, where a wrong one of ours was mended since (utils/verse-was.js): "make they
 * name great" is copied, shared and noted as "make thy name great". Read off the page; what is kept stays as it is.
 * @param {string} groupId @param {string} words
 * @returns {string}
 */
export function mendedWords(groupId, words) {
  const hosts = new Set(markPieces(groupId).map((m) => m.closest('[data-hl-key]')));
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

/** A mark's pieces in runs that hold no words twice: a study note in Matthew can stand on its page more than once, and each
 *  copy has the mark (renderer/mark-keys.js). @param {Element[]} marks @returns {Element[][]} */
function runsOf(marks) {
  /** @type {Element[][]} */
  const runs = [[]];
  /** @type {string[]} */
  let others = [];   // the other copies of the notes in this run
  for (const m of marks) {
    const copy = m.closest('[data-hl-also]');
    if (copy && others.includes(copy.getAttribute('data-hl-key') || '')) { runs.push([]); others = []; }
    runs[runs.length - 1].push(m);
    others.push(...alsoKeys(copy));
  }
  return runs;
}

/** @param {string} s */
const lettersOf = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** A block's words as its page has them, wherever the reader is: a verse in the Bible `code`, a paragraph out of its letter ('' where it is not at hand).
 *  @param {string} key @param {string} code @returns {string} */
function blockIn(key, code) {
  const [, type, bookId, chapter, verse] = /^(bible|study):(.+)[:-](\d+):(\d+)$/.exec(key) || [], [kind, id, n, part] = key.split(':');
  if (!type) {
    const entry = !part && typeof findEntryContext === 'function' && findEntryContext(id, kind)?.entry;
    return (entry && blockTextAt(entry, blockIndexOf(entry.blocks || entry.paragraphs, Number(n)))?.text) || '';
  }
  if (type === 'bible') return isTranslationLoaded(bibleFor(code, bookId)) ? verseText({ bookId, chapter: +chapter, verse: +verse }, code) : '';
  return typeof resolveVerseText === 'function' ? resolveVerseText({ type, bookId, chapter: +chapter, verse: +verse }) : '';
}

/** A mark's kept words, each block on its own. A mark leaves out the sign its verse or its paragraph ends with ("it is the gift of God,"): where the
 *  next one follows, it is taken from the text they were marked in. @param {string} groupId @param {string} words */
function offThePage(groupId, words) {
  const segs = typeof AnnotationStore === 'undefined' ? [] : AnnotationStore.getByGroup(groupId), last = segs.length - 1;
  const made = segs.map((s) => s.ann.whole).find(Boolean);
  const bible = (made ? [String(made)] : [readersBible(), 'nkjv']).find((code) => segs.every(({ key, ann }) => blockIn(key, code).includes(ann.text || '')));
  const blocks = segs.map(({ key, ann }, i) => {
    const kept = ann.text || '', all = bible ? blockIn(key, bible) : (ann.start ? 'x' : '') + kept;
    const at = i < last ? all.lastIndexOf(kept) : all.indexOf(kept), before = all.slice(0, at), verse = isVerseKey(key);
    const sign = (/** @type {unknown} */ next, /** @type {string} */ s) => (next && !lettersOf(s) ? s : '');
    const number = verse && last && (i || ann.whole || !lettersOf(before)) ? key.split(':').pop() + ' ' : '';
    return [i ? (verse ? '\n' : '\n\n') : '', number, normalizeExcerptDisplay(sign(i, before) + kept + sign(i < last, all.slice(at + kept.length))).trim()];
  });
  return lettersOf(blocks.map((b) => b[2]).join('')) === lettersOf(words) ? blocks.flat().join('') : words;
}

/**
 * A mark's words as its Copy and Share send them, the way a selection of them goes out: a psalm and a poem in their
 * lines, each verse on its own. That is read off the page, so only while the mark is on it and still stands on the
 * words it was made with (none of it under a newer mark); else (from Yours, under another Bible) the words as they
 * were kept.
 * @param {string} groupId @param {string} words
 * @returns {string}
 */
export function markedWords(groupId, words) {
  const marks = markPieces(groupId);
  if (!marks.length) return offThePage(groupId, words);
  for (const run of runsOf(marks)) {
    const range = rangeOver(run);
    const plain = passageCopy(range, { numbers: false });
    if (plain && lettersOf(plain.body) === lettersOf(words)) return /** @type {{ body: string }} */ (passageCopy(range)).body;
  }
  return offThePage(groupId, words);
}
