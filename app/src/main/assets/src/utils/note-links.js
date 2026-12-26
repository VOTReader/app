/* ═══════════════════════════════════════════════════════════════════════
   note-links: where a footnote leads inside the app
   ═══════════════════════════════════════════════════════════════════════
   A note's link names a letter, an entry, a topic or a study by its title,
   or a page of the site by its address. These turn it into the link the app
   opens (use-tap-through.js), against the registry index.html builds from
   the corpora on the page (VOT_LETTER_REGISTRY, "<collection>::<title>").
   noteFace says what a note is, for the note card and the end list alike.
   ═══════════════════════════════════════════════════════════════════════ */

import { inAppTitleForUrl, findTitleIn, studyPartFor, sectionAt, titleKey } from './footnote-note.js';
import { answersSectionAnchor } from './answers-sections.js';
import { refHeading, loneReference, isPointer, textFragment, passageOf } from './note-view.js';
import { noteLoading, noteDone, noteGaveUp } from './wait-notice.js';
import { readingHost, placeOfTab } from './reading-list.js';
import { placeKey } from './reading-order.js';

const ANSWERS_NAME = 'Answers Only God Can Give';

/** The registry, or null before the corpora are on the page. @returns {Map<string, any> | null} */
function registry() {
  return typeof VOT_LETTER_REGISTRY !== 'undefined' && VOT_LETTER_REGISTRY && typeof VOT_LETTER_REGISTRY.get === 'function' ? VOT_LETTER_REGISTRY : null;
}

/** The registry's destination for a link (index.html's entry: id, volKey, isStudy, studyId...), or null.
    @param {{ collection: string, letterTitle: string }} link @returns {any} */
function destOf(link) {
  const reg = registry();
  return reg ? reg.get(link.collection + '::' + link.letterTitle) || null : null;
}

/**
 * A letter, entry or topic by its title, as an in-app link, or null. A Bible study comes back marked
 * `study`, and when the link names one of its parts (`part`, the url's #section) it carries that
 * chapter: the study opens there, not on its first chapter (reader-behaviour-n1). A section inside
 * the page it opens rides as `landing`.
 * @param {string} title @param {boolean} [answers] @param {string} [part]
 */
export function inAppLinkForTitle(title, answers = false, part = undefined) {
  const reg = registry();
  const hit = findTitleIn(reg ? reg.keys() : [], title, answers);
  return hit ? withStudyPart(hit, part) : null;
}

/**
 * A footnote's own in-app link (fn.link), carrying the part of a Bible study its web link's
 * #section names: most study footnotes have both, and fn.link alone opened the first chapter.
 * @param {any} fn
 */
export function footnoteInAppLink(fn) {
  if (!fn || !fn.link) return null;
  const page = fn.url ? inAppTitleForUrl(fn.url) : null;
  return withStudyPart(fn.link, page ? page.part : undefined);
}

/** Does the link name a Bible study? A study stands in the registry under its own title twice. @param {any} link */
const toStudy = (link) => !!link && link.collection === link.letterTitle;

/** @param {{ collection: string, letterTitle: string }} hit @param {string} [part] */
function withStudyPart(hit, part) {
  const dest = destOf(hit);
  if (!dest && toStudy(hit)) return { ...hit, study: true, part };   // its file is not on the page yet: whenKnown finds the part
  if (!dest) return hit;
  if (!dest.isStudy) return part && dest.screen === 'answers-entry' ? { ...hit, landing: answersSectionAnchor(dest.id, part) } : hit;
  const all = typeof BIBLE_STUDIES !== 'undefined' && Array.isArray(BIBLE_STUDIES) ? BIBLE_STUDIES : [];
  const study = all.find((s) => s && (s.slug === dest.studyId || s.id === dest.studyId)) || null;
  const at = studyPlace(study, part);
  return at ? { ...hit, study: true, studyChapterId: at.ch.id, partTitle: at.ch.title || '', ...(at.landing ? { landing: at.landing } : {}) } : { ...hit, study: true };
}

/** Where in a study a part's name leads: its chapter, and the landing on the section inside it when that is what is named.
    @param {any} study @param {string | null | undefined} part @returns {{ ch: any, landing: any } | null} */
export function studyPlace(study, part) {
  const ch = part ? studyPartFor(study, part) : null, para = ch ? sectionAt(ch, part) : -1;
  return ch && { ch, landing: para < 0 ? null : { type: 'excerpt', text: '', letterId: ch.id, para } };
}

/**
 * Open the in-app page a footnote's web link names (share-fn): an Answers topic
 * may not be on the page yet, so it is fetched first; a page still not found
 * opens on the web, as the link always did.
 * @param {{ title: string, answers: boolean, part?: string }} page @param {string} url @param {(link: any) => void} onInAppLink
 */
export function openInAppPage(page, url, onInAppLink) {
  const hit = inAppLinkForTitle(page.title, page.answers, page.part);
  if (hit) { onInAppLink(hit); return; }
  const web = () => { try { window.open(url, '_blank', 'noopener'); } catch (_e) { /* nothing more to try */ } };
  const load = page.answers && typeof window.__loadAnswersCorpus === 'function' ? window.__loadAnswersCorpus() : null;
  if (!load) { web(); return; }
  Promise.resolve(load).then(() => {
    const found = inAppLinkForTitle(page.title, page.answers, page.part);
    if (found) onInAppLink(found); else web();
  }, web);
}

/** The page the reader is on, to know after a wait whether he has gone on. */
const here = () => { const host = readingHost(), at = host && placeOfTab(host.tab()); return at ? placeKey(at) : ''; };

/**
 * Follow a link once the page it names is known. The studies' file (4 MB) comes when something asks for it, and a tap on
 * a study before that went nowhere and said nothing (41 links of the letters, until 2026-12-25). A study names a topic of
 * Answers in its text the same way ("*Also see: Regarding the First Death").
 * @param {any} link @param {(link: any) => void} go
 */
export function whenKnown(link, go) {
  if (destOf(link)) go(link);
  else if (toStudy(link)) whenStudies(() => go(withStudyPart(link, link.part)));
  else onceLoaded(link && link.collection === ANSWERS_NAME ? window.__loadAnswersCorpus : null, 'the topic', () => go(link));
}

/** Go on once the studies' file is on the page. @param {() => void} go */
export function whenStudies(go) {
  onceLoaded(typeof BIBLE_STUDIES === 'undefined' && typeof loadBibleStudies === 'function' ? loadBibleStudies : null, 'the study', go);
}

/** Load a file and go on; one that does not come is said, and nothing opens. Nothing to load: go on at once.
    @param {any} load @param {string} what @param {() => void} go */
function onceLoaded(load, what, go) {
  if (typeof load !== 'function') { go(); return; }
  const from = here();
  const failed = () => noteGaveUp('Couldn’t load ' + what + '. Check your connection, then tap again.');
  noteLoading('Loading ' + what + '…');
  Promise.resolve(load()).then((/** @type {any} */ ok) => {
    if (ok === false) { failed(); return; }
    noteDone();
    if (here() === from) go();
  }, failed);
}

/** A collection by the name a reader knows it by ("The Lord's Rebuke"). @param {any} link */
function collectionName(link) {
  if (link.answers) return ANSWERS_NAME;
  if (link.study) return link.partTitle || 'Bible Study';
  const cols = typeof COLLECTIONS !== 'undefined' && Array.isArray(COLLECTIONS) ? COLLECTIONS : [];
  const col = cols.find((c) => c && c.registryLabel === link.collection);
  return col ? col.label : link.collection || '';
}

/** Is the note's text only a pointer ("See: “Regarding The True Apostles”") whose words the heading already says, in
    the title or in the volume beside it? About 100 notes are written so; any comment beyond that keeps its text.
    @param {string | undefined} text @param {string[]} heading */
function onlyNames(text, heading) {
  const named = titleKey(String(text || '').replace(/^\s*(?:see also|also see|also read|see)\s*:?\s*/i, ''));
  return !named || heading.some((h) => titleKey(h).includes(named));
}

/**
 * What a footnote is, the same on the card and in the list at the page's end.
 *   ref    the reference whose verse it shows, or '' ("Revelation 17" alone is a verse note, whatever its type)
 *   title  the heading: the reference, or the linked page's title (a link without one names the whole collection); '' when
 *          the note's own words are all there is
 *   tag    the quiet word beside it: the verse's edition, or the volume the letter is in
 *   text   the note's own words, '' when they only repeat the title; segments: the same words with their bold and italics,
 *          when the note is published with some
 *   link   the in-app page, for onInAppLink; page: its site title when the link comes from the web address alone
 *   url    the page on the web, or ''
 * @param {any} fn
 * @returns {{ ref: string, title: string, tag: string, text: string, segments?: any[], link: any, page: any, url: string }}
 */
export function noteFace(fn) {
  const url = (fn && fn.url) || '';
  const none = { ref: '', title: '', tag: '', text: '', link: null, page: null, url };
  if (!fn) return none;
  const ref = fn.type === 'scripture' ? fn.ref : loneReference(fn.text);
  if (ref) {
    const h = refHeading(ref);
    return { ...none, ref, title: h.name, tag: h.edition };
  }
  let link = /** @type {any} */ (footnoteInAppLink(fn));
  const page = !link && url ? inAppTitleForUrl(url) : null;
  if (page) link = inAppLinkForTitle(page.title, page.answers, page.part) || (page.answers ? { letterTitle: page.title, answers: true } : null);
  const text = fn.text || '';
  if (!link) return { ...none, text, segments: fn.segments };
  const from = collectionName(link), tag = link.letterTitle ? from : '';
  const named = onlyNames(text, [link.letterTitle, from]);
  if (!named && !isPointer(text)) return { ...none, text, segments: fn.segments, link, page };
  return { ...none, title: link.letterTitle || from, tag, text: named ? '' : text, link, page };
}

/**
 * The passage of the linked letter a note points at, a paragraph an entry, and the letter's key, so a copy of it names
 * that letter and not the one the note stands in; no words when it names none or the letter is not on the page.
 * @param {any} fn @param {any} link
 * @returns {{ words: string[], from?: string }}
 */
export function linkedPassage(fn, link) {
  const frag = textFragment(fn && fn.url);
  const excerpt = (link && link.excerpt) || '';
  const dest = link && (frag || excerpt) ? destOf(link) : null;
  const col = dest && !dest.isStudy && typeof COL_BY_KEY !== 'undefined' ? COL_BY_KEY.get(dest.volKey) : null;
  if (!col) return { words: [] };
  const letter = [...colLetterArr(col), colPreface(col)].find((/** @type {any} */ l) => l && l.id === dest.id);
  return { words: passageOf(letter && letter.blocks, { ...(frag || {}), excerpt }), from: col.kind + ':' + dest.id };
}
