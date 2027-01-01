/* What a copied passage says, and where it is from: for SelectionToolbar's Copy, for its `copy` listener (Ctrl+C, the
   phone's own menu) and for Share. In bundle-d.

   "For I know that this will turn out for my deliverance ..."

   Philippians 1:19 (NKJV-R)

   - The words in quotes, a blank line, then the reference; where the passage has a place on the website, the link alone
   instead. Words without a reference (the reader's journal) are never quoted.
   - One verse per line, numbered when there are several; a single verse has no number.
   - A letter's paragraphs a blank line apart, a poem's lines (<div>, <br>, .is-tight) a line apart. No footnote digits,
   no icons (ANNOTATION_CHROME).
   - Only the text itself and the words without a key that stand before it (UNKEYED): no hero, no headings, no cards, no
   previews of the next page.
   - Ranges with the ASCII hyphen.

   Every copy of reading text says where it is from and in which translation: the Bible the one chosen in Settings; the
   Study Bible "(Study Bible)", its own text; a sheet the reference it shows, "(NKJV)" unless that names its own
   (data-copy-ref); words outside the verses the page's name (data-copy-key).

   The link (utils/site-link.js) goes to the letter's page or its section on the website; whether also to the words is
   the reader's setting. Words within one passage of an Answers topic name the letter they are from; across several, the
   topic. The Bible has no page there. */

import { _bookmarkSourceLabel } from './bookmark-source.js';
import { ANNOTATION_CHROME } from '../renderer/anchor-view.js';
import { NOTE_NUMBER, alsoKeys, inSecond, keyedBlock } from '../renderer/mark-keys.js';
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

/**
 * bible:<book>:<ch>:<v> or study:<book>-<ch>:<v>. A study note's key has a suffix ("12-s0") and is no verse.
 * @param {string} key
 */
export function isVerseKey(key) {
  return /^bible:[^:]+:\d+:\d+$/.test(key) || /^study:[^:]+-\d+:\d+$/.test(key);
}

/**
 * "John 3:16", "John 3:16-18", "John 3:36-4:2"; anything else has its first block's label. Share and Repeat use it too.
 * @param {string} firstKey @param {string | null} [lastKey]
 */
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
/** Does the edition read lack a verse of these, so that the NKJV's words stand there? @param {string} tag @param {string} code */
const isLent = (tag, code) => /NKJV\)$/.test(tag) && !/^r?nkjv$/.test(code);

/**
 * " (KJV)", from Settings at the moment of the copy. Nothing when that is not known, or for what is not translated. A
 * verse the edition lacks stands on the page in the NKJV's words: "Mark 9:43-45 (BSB; 44 NKJV)".
 * @param {string} key @param {string} [lastKey] the run's last verse @param {string} [code] the edition the words are from, where it is not the page's
 */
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
  // The words on the page: while a recording plays, a chapter shows that one's edition, and BibleChapterView names it.
  try {
    const el = keyedBlock(document, key);
    const shown = el && el.closest('[data-translation]');
    if (shown) code = shown.getAttribute('data-translation') || code;
  } catch (_e) { /* the page's edition unknown: the reader's */ }
  return code;
}

/**
 * "NKJV-R" goes out as "NKJV" (Corbin); the app's own labels keep the R.
 * @param {string} label
 */
export function citedLabel(label) {
  return String(label).replace(/[-\s]R$/, '');
}

/**
 * Every book on the Bible reader's list, Matthew ("matthew-plain") too. Before the list is known the key is believed.
 * @param {string} id
 */
function isTranslatedBook(id) {
  const list = typeof BIBLE_BOOK_LIST !== 'undefined' && Array.isArray(BIBLE_BOOK_LIST) ? BIBLE_BOOK_LIST : null;
  if (!list || !list.length) return true;
  return list.some((b) => !!b && b.id === id);
}

/**
 * @typedef {{ reference: string, target: import('./site-link.js').SiteTarget | null, quoteKeys?: Set<string>,
 * kind?: 'scripture' | 'letter', place?: string, translation?: string, lent?: boolean, title?: string, citation?: string }} Origin
 * reference: the line a copy ends with ('' for none); target: where the words
 * live on the site (null: nowhere, as for the Bible); quoteKeys: the blocks
 * whose words the site's page has (all of them when absent).
 */

/**
 * What a copy of these blocks ends with, and where they are on the website: "Volume One, Letter 1: Chosen by God";
 * another entry with its collection, "Embracing The Gift (Words To Live By: Part One)"; a study's page "Purity, Part
 * Two: Avoiding Sin"; a letter in The Holy Days by its place in its own Volume.
 * @param {string[]} keys  the copied blocks' keys, in reading order
 * @returns {Origin}
 */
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
    translation: bareTag(tag), lent: kind === 'bible' && isLent(tag, pageEdition(keys[0])), title: place, citation: place + tag,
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

/**
 * A letter's title and its full reference with the date it gives: "Volume Two, Letter 1: The Wide Path · 3/28/05".
 * @param {string} title @param {string} reference @param {any} entry
 */
function letterParts(title, reference, entry) {
  const date = entry && typeof entry.date === 'string' ? entry.date.trim() : '';
  return { kind: /** @type {'letter'} */ ('letter'), place: reference, translation: '', title, citation: reference + (date ? ' · ' + date : '') };
}

/**
 * An Answers topic quotes the letters: words within one passage name their letter (its "~ [From …]" line) and link
 * there, by the letter's own words only; across passages the topic and its page on answersonlygodcangive.com.
 * @param {{ title: string, collection?: string, entry?: any }} ctx
 * @param {string[]} keys
 * @returns {Origin}
 */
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

/**
 * The reference itself when it names its translation, else with " (NKJV)": the letters cite the NKJV.
 * @param {string} ref
 */
export function sheetReference(ref) {
  const r = String(ref || '').trim();
  if (!r) return '';
  return /\([A-Za-z][A-Za-z0-9& -]*\)$/.test(r) ? r : r + ' (NKJV)';
}

/**
 * The element the words all stand in. A triple-click ends at the first letter of the next text: then the one it starts
 * in.
 * @param {Range} range @returns {Element | null}
 */
function hostOf(range) {
  const over = (/** @type {Node} */ node) => {
    const el = node.nodeType === 1 ? /** @type {Element} */ (node) : node.parentElement;
    return el ? el.closest('[data-copy-ref], [data-copy-key]') : null;
  };
  const own = over(range.startContainer), clip = own && clipTo(range, own);
  return clip && clip.toString().trim() === range.toString().trim() ? own : over(range.commonAncestorContainer);
}

/**
 * What a page or sheet says of its words outside any verse: data-copy-ref as it is, or data-copy-key, named and placed
 * like a passage. Null when neither.
 * @param {Range} range
 * @returns {Origin | null}
 */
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

/**
 * Where words are from, as share-ending.js takes it, with the links on the website and in the app; null when it names
 * nothing.
 * @param {Origin} origin @param {string | null | undefined} key @param {string[][]} [words]  the words, line by line
 * @param {import('./passage-link.js').SentWords | null} [range]  where they stand, from the block `key` on
 * @returns {import('./share-ending.js').PassageSource | null}
 */
function sourceOf({ reference, kind, place = '', translation = '', lent, title = '', citation = '', quoteKeys, target }, key, words, range) {
  return reference && kind ? { kind, place, translation, lent, title, citation, excerpts: quoteKeys && true,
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

/**
 * Where the picked words stand, for the app's own link (utils/passage-link.js).
 * @param {{ el: Element, key?: string | null, clip: Range }[]} parts @returns {import('./passage-link.js').SentWords | null}
 */
function pickedRange(parts) {
  const keyed = parts.filter((p) => p.key), first = keyed[0], last = keyed[keyed.length - 1];
  if (!first) return null;
  const start = clipOffset(first.el, first.clip.startContainer, first.clip.startOffset), end = clipOffset(last.el, last.clip.endContainer, last.clip.endOffset);
  const one = first.key === last.key, from = first.el.textContent || '';
  return wordsPicked(start, one ? [from.slice(start, end)] : [from.slice(start), (last.el.textContent || '').slice(0, end)],
    { endKey: one ? undefined : String(last.key), ed: keyed.every((p) => p.el.closest('.is-lent')) ? 'nkjv' : first.el.closest('[data-translation]')?.getAttribute('data-translation') || undefined });
}

/** The data-copy-key a range's words are declared under, or ''. @param {Range} range */
function hostKey(range) {
  const said = hostOf(range), host = said && said.closest('[data-copy-key]');
  return host ? host.getAttribute('data-copy-key') || '' : '';
}

/**
 * The same for blocks that are not selected on the screen: a note's, a mark's. Null for the journal.
 * @param {string[]} keys  the blocks' keys, in reading order
 * @param {string[][]} [quote]  the words, block by block: for a website link's text fragment, and a
 * mark's or a note's may be another Bible's than the page's, which is named only when all of them are its own; else the
 * NKJV, which is always at hand, if they are that one's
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
  if (lent) source.lent = true;
  return source;
}

/**
 * For a mark or a note, with the words it was made on, as kept (' … ' between blocks).
 * @param {string[]} keys @param {string} [words] @param {{ key: string, ann: { bible?: string, whole?: number | string, start?: number,
 * end?: number, text?: string } }[]} [segs] its marks: they keep the Bible they were made in (since 2026-12-31; one on a whole verse since
 * 12-25), and where the words stand, for the app's link: only while each still covers exactly the words it kept (an older text's do not)
 */
export const markSource = (keys, words, segs = []) => {
  const [bible, ...others] = new Set(segs.map(({ ann }) => ann.bible || ann.whole)), last = segs[segs.length - 1];
  const kept = last && segs.length === (keys || []).length && segs.every(({ key, ann }, i) => key === keys[i] && ann.text && Number(ann.end) - Number(ann.start) === ann.text.length);
  return passageSourceFor(keys, words ? words.split(' … ').map((l) => l.split(/\s+/)) : undefined, others.length ? undefined : String(bible),
    kept ? wordsPicked(Number(segs[0].ann.start), [...new Set([segs[0], last])].map(({ ann }) => ann.text || ''), { endKey: segs[1] && last.key }) : null);
};

/**
 * The page on the screen, for the ⋯ menu: its name, its place on the website ('' without one) and the whole page to
 * share. Not a preview's. Null where there is none.
 * @param {ParentNode} [root]
 * @returns {{ link: string, reference: string, source: import('./share-ending.js').PassageSource | null } | null}
 */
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

/**
 * The copied words in lines, for the link's quote: none runs across a paragraph, a poem's line, a footnote or a verse
 * number, where the website's text breaks as well, and a word cut in two is left out.
 * @param {Range[]} clips  the copied parts of the passage's blocks, in order
 * @returns {string[][]}
 */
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

/** A cite in the text. Most are written right against the word before, and only a margin keeps them apart. */
const CITE = '.wtlb-cite, .inline-scrip-ref';
/**
 * Words without a key that go out where they stand: a letter's question, the passage over a text, a psalm's title, and
 * in the journal the passages and cards between its paragraphs.
 */
const UNKEYED = '.is-question, .section-intro-quote p, .psalm-title, .jrn-passage-text, .jrn-source, .jrn-embed-words, .jrn-block-quote-cite, .jrn-img-caption';
/** What is the next line of the words before it: a paragraph that is one, a name under a passage or a quote. */
const TIGHT = '.is-tight, .jrn-source, .jrn-block-quote-cite';
/**
 * On lines of their own: a study note's verses ("5:22, 29, 30"), a passage's name in a footnote of several, a false
 * doctrine and its truth, "Also See", a video's name.
 */
const NOTE_REF = NOTE_NUMBER + ', .note-card-passage, .ans-fd-line, .ans-fd-truth, .ans-media .ans-row-title';

/**
 * The text of a cloned block as the page shows it: a line for each line break, <br>, block and poem's line (.vl-next,
 * VerseLines.jsx), without icons and digits, a space after a verse number (none at all with `numbers` false) and before
 * a cite.
 * @param {Node} frag @param {boolean} [numbers] @returns {string}
 */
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
 * What a copy of `range` puts on the clipboard (see above), or null when there is no reading text in it, and the
 * browser's own copy stands. A verse number alone copies its verse (utils/reading-range.js).
 * @param {Range} selected
 * @param {{ numbers?: boolean }} [opts]
 * @returns {{ text: string, source: import('./share-ending.js').PassageSource | null, body: string, reference: string,
 * keys: string[], isPublic: boolean } | null}
 */
export function passageCopy(selected, { numbers = true } = {}) {
  if (!selected || selected.collapsed) return null;
  const covered = readingRange(selected);
  if (covered) inSecond(covered.blocks[0]);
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
  // What follows the words is the reader's setting (utils/share-ending.js); the source carries both links.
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
 * A mark's words as its verse has them now, where a mistake of ours was mended (utils/verse-was.js). Read off the page;
 * what is kept stays as it is.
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

/**
 * A study note can stand on its page more than once, each copy with the mark (renderer/mark-keys.js). @param
 * {Element[]} marks @returns {Element[][]}
 */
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

/**
 * A block's words as its page has them: a verse in the Bible `code`, a paragraph out of its letter ('' when that is not
 * here).
 * @param {string} key @param {string} code @returns {string}
 */
function blockIn(key, code) {
  const [, type, bookId, chapter, verse] = /^(bible|study):(.+)[:-](\d+):(\d+)$/.exec(key) || [], [kind, id, n, part] = key.split(':');
  if (!type) {
    const entry = !part && typeof findEntryContext === 'function' && findEntryContext(id, kind)?.entry;
    return (entry && blockTextAt(entry, blockIndexOf(entry.blocks || entry.paragraphs, Number(n)))?.text) || '';
  }
  if (type === 'bible') return isTranslationLoaded(bibleFor(code, bookId)) ? verseText({ bookId, chapter: +chapter, verse: +verse }, code) : '';
  return typeof resolveVerseText === 'function' ? resolveVerseText({ type, bookId, chapter: +chapter, verse: +verse }) : '';
}

/**
 * A mark leaves out the sign its verse or paragraph ends with: where another follows, it is taken from the text. @param
 * {string} groupId @param {string} words
 */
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
 * As a selection of them goes out, verse by verse and line by line: read off the page while the mark stands on the
 * words it was made with; else the words as they were kept.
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
