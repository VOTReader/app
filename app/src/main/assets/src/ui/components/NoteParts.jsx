/* ═══════════════════════════════════════════════════════════════════════
   NoteParts: a note's words, and what can be done with it
   ═══════════════════════════════════════════════════════════════════════
   The card a number opens (NoteCard.jsx) and a note opened in the list at
   the page's end (FootnoteListSection.jsx) are the same note: this makes
   the parts, each of them lays them out.
   ═══════════════════════════════════════════════════════════════════════ */

import { sheetReference } from '../../utils/passage-copy.js';
import { refHeading, passagesOf, STUDY_TEXT } from '../../utils/note-view.js';
import { noteFace, linkedPassage, inAppLinkForTitle, openInAppPage } from '../../utils/note-links.js';
import { webDoorsOf } from '../../utils/web-doors.js';
import { ensureVerseCites, lettersOf, citedBy } from '../../utils/scripture-web/verse-cites.js';
import { itemNoun } from '../../utils/item-noun.js';
import { readingHost, placeOfTab } from '../../utils/reading-list.js';
import { useGoToRef, warmBible } from '../../hooks/use-go-to-ref.js';
import { EditionCompare } from './EditionCompare.jsx';
import { editionCodes } from '../../utils/offline-editions.js';
import { FootnoteNoteText, emphasized } from './FootnoteNoteText.jsx';
import { VerseWithNumbers } from './VerseWithNumbers.jsx';
import { UiIcon } from './UiIcon.jsx';

/** The Bible is read into memory after the note has opened, not under its motion. */
const WARM_AFTER_MS = 500;

/** The letter being read, as the letters' citations name it: "two/the-wide-path", or '' on another page. */
function letterHere() {
  const host = readingHost(), at = host && placeOfTab(host.tab());
  return !at ? '' : at.kind === 'letter' ? at.col + '/' + at.id : at.kind === 'study' ? 'study:' + at.studyId + '/' + at.chapterId : '';
}

/** @param {{ icon: string, label: string, name?: string, onClick?: (e: any) => void, open?: boolean, href?: string }} props */
export function NoteAct({ icon, label, name, onClick, open, href }) {
  const inside = <><UiIcon name={icon} /><span>{label}</span></>;
  return href
    ? <a className="note-act" href={href} target="_blank" rel="noopener noreferrer">{inside}</a>
    : <button type="button" className="note-act" aria-label={name} aria-expanded={open} onClick={onClick}>{inside}</button>;
}

/** The word on a linked page's door. @param {any} link */
export function openWord(link) {
  if (link.answers || link.collection === 'Answers Only God Can Give') return 'Open topic';
  if (link.study) return 'Open study';
  const cols = typeof COLLECTIONS !== 'undefined' && Array.isArray(COLLECTIONS) ? COLLECTIONS : [];
  const col = cols.find((c) => c && c.registryLabel === link.collection);
  if (!link.letterTitle) return 'Open the list';   // the collection itself
  return 'Read ' + itemNoun(col, 1);
}

/**
 * @param {{ fn: any, ref?: string, open?: boolean, lookup: (ref: string) => string | null, onRef: (ref: string) => void, onLeave?: () => void,
 *   onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} props
 *   fn: the footnote; ref: a Bible reference shown instead of it; open: false for a note folded in the list, which
 *   has its words and nothing to press; onRef: a reference tapped inside the note's words; onLeave: the card's
 *   own: the Scripture Web or the letters are about to open over the page
 */
export function useNoteParts({ fn, ref: given = '', open = true, lookup, onRef, onLeave, onInAppLink = null, onGoToRef = null }) {
  const face = fn ? noteFace(fn) : noteFace(null);
  const ref = given || face.ref;
  const [panel, setPanel] = React.useState('');   // 'compare' under the words, 'read' or 'web' (which passage?) over the actions
  const toggle = (/** @type {string} */ name) => setPanel(panel === name ? '' : name);
  const goToRef = useGoToRef(onGoToRef);

  const verse = ref ? lookup(ref) : null;
  const [, reread] = React.useReducer((n) => n + 1, 0);
  const [noBible, setNoBible] = React.useState(false);   // it did not load, or there is none to load
  const here = noBible || typeof BOOKS !== 'undefined';
  React.useEffect(() => {
    if (!ref || (verse && !open)) return undefined;
    let live = true;
    const t = setTimeout(() => {
      if (onLeave) ensureVerseCites().then((d) => { if (d) lettersOf(d, [{ bookId: 'genesis', chapter: 1 }]); });   // read, and its index made, for the next note
      const loading = warmBible(); if (loading) loading.then(() => { if (live) reread(); }, () => { if (live) setNoBible(true); }); else setNoBible(true);
    }, verse ? WARM_AFTER_MS : 0);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each reference shown; the words arriving is what it waits for
  }, [ref, open]);

  // A study not on the page yet: once it is, the card says which part of it the note names.
  const waits = open && !!face.link && face.link.study && typeof BIBLE_STUDIES === 'undefined' && typeof loadBibleStudies === 'function';
  React.useEffect(() => { if (waits) loadBibleStudies().then(reread); }, [waits]);

  // On the card, the other letters that quote it: what is known as it opens, so no button comes under the finger later.
  const others = React.useMemo(() => {
    const data = onLeave && ref ? /** @type {any} */ (window).VERSE_CITES : null;
    if (!data) return null;
    const parts = splitCompoundRef(ref).map(({ parsed: p }) => ({ bookId: findBook(p.rawBook), chapter: p.chapter, verse: p.verse, verseEnd: p.verseEnd })).filter((p) => p.bookId), but = letterHere();
    return { parts, but, by: citedBy(lettersOf(data, parts, but)).said };
  }, [ref]);   // eslint-disable-line react-hooks/exhaustive-deps -- once for each reference shown
  const heading = ref ? refHeading(ref) : null;
  const passages = ref && verse ? passagesOf(verse, ref, typeof splitCompoundRef === 'function' ? splitCompoundRef(ref) : [], lookup) : [];
  const many = passages.length > 1;
  const quote = linkedPassage(fn, ref ? null : face.link);
  const doorOf = (/** @type {string} */ label) => (open && label && onGoToRef && typeof splitCompoundRef === 'function' ? splitCompoundRef(label)[0] : null);
  const openTitle = onInAppLink ? (/** @type {string} */ t, /** @type {string} */ excerpt) => { const l = inAppLinkForTitle(t); if (l) onInAppLink(excerpt ? { ...l, excerpt } : l); } : null;

  const words = (
    <>
      {ref && !verse ? <p className="note-card-none">{!here ? 'Loading the Bible…' : noBible ? 'Couldn’t load the Bible. Check your connection, then try again.' : 'The words of this passage aren’t in the app.'}</p> : null}
      {passages.map((p, i) => {
        const door = many ? doorOf(p.label) : null;
        const at = refHeading(p.label), own = at.name !== p.label;   // a passage in another edition than the rest names it
        const name = <>{at.name}{own ? <span className="note-card-tag">{at.edition}</span> : null}</>;
        return (
          <div key={i} className="note-card-words" data-copy-ref={sheetReference(!many || !p.label ? ref : !/\d/.test(p.label) && heading ? heading.name + ' (' + p.label + ')' : p.label + (heading && heading.edition && !own ? ' (' + heading.edition + ')' : ''))}>
            {!many || !p.label ? null : door
              ? <button type="button" className="note-card-passage" aria-label={'Read ' + p.label + ' in its chapter'} onClick={() => goToRef(door)}>{name}<UiIcon name="chev" size="sm" /></button>
              : <span className="note-card-passage">{name}</span>}
            <VerseWithNumbers text={p.text} refStr={p.label || ref} />
          </div>
        );
      })}
      {!ref && face.text ? (
        <div className={face.title ? 'note-card-words is-aside' : 'note-card-words'}>
          {open ? <FootnoteNoteText text={face.text} segments={face.segments} onRef={onRef} onLetter={openTitle} canOpenLetter={(t) => !!inAppLinkForTitle(t)} /> : emphasized(face.text, face.segments)}
        </div>
      ) : null}
      {quote.words.length ? <div className="note-card-words is-quote" data-copy-key={quote.from}>{quote.words.map((p, i) => <p key={i}>{p}</p>)}</div> : null}
    </>
  );
  const parts = {
    ref, words, panel, nkjv: (ref + verse).includes(STUDY_TEXT), acts: /** @type {any[]} */ ([]), picks: /** @type {any} */ (null), extra: /** @type {any} */ (null),
    title: heading ? heading.name : face.title, tag: heading ? heading.edition : face.tag, count: many ? passages.length : 0,
    closePanel: () => setPanel(''),
  };
  if (!open) return parts;

  if (!given && fn && fn.seeAlso && onInAppLink) parts.extra = (
    <p className="note-card-line">Also see <button type="button" className="note-card-link" onClick={() => onInAppLink({ collection: fn.seeAlso.collection, letterTitle: fn.seeAlso.letterTitle, excerpt: fn.seeAlso.excerpt })}>{fn.seeAlso.label || fn.seeAlso.letterTitle}</button></p>
  );
  const pages = ref && typeof splitCompoundRef === 'function' ? splitCompoundRef(ref) : [];
  const doors = ref ? webDoorsOf(ref) : [];
  const openPage = () => { if (onInAppLink) { if (face.page) openInAppPage(face.page, face.url, onInAppLink); else onInAppLink(face.link); } };
  const openWeb = (/** @type {any} */ start) => { if (onLeave) onLeave(); /** @type {any} */ (window).__openScriptureWeb(start); };
  if (ref) {
    // several passages: each one's own name opens its chapter
    if (!many && pages.length && onGoToRef) parts.acts.push(<NoteAct key="read" icon="book" label="Read chapter" open={pages.length > 1 ? panel === 'read' : undefined} onClick={() => (pages.length > 1 ? toggle('read') : goToRef(pages[0]))} />);
    if (pages.length && (parts.nkjv || editionCodes().length)) parts.acts.push(<NoteAct key="compare" icon="list" label="Compare" name="Compare translations" open={panel === 'compare'} onClick={() => toggle('compare')} />);
    if (doors.length) parts.acts.push(<NoteAct key="web" icon="web" label="Scripture Web" open={doors.length > 1 ? panel === 'web' : undefined} onClick={() => (doors.length > 1 ? toggle('web') : openWeb(doors[0].start))} />);
    if (onLeave && others && others.by) parts.acts.push(<NoteAct key="letters" icon="letters" label={others.by} name={others.by + ' with ' + parts.title} onClick={() => {
      onLeave();
      window.dispatchEvent(new CustomEvent('vot:verse-sheet', { detail: { tab: 'letters', label: parts.title, parts: others.parts, but: others.but } }));
    }} />);
  } else {
    if (face.link && onInAppLink) parts.acts.push(<NoteAct key="open" icon="note" label={openWord(face.link)} onClick={openPage} />);
    if (face.url && !face.link) parts.acts.push(<NoteAct key="site" icon="out" label="Open the web page" href={face.url} />);
  }
  const picks = panel === 'read' ? pages.map((/** @type {any} */ p) => ({ ref: p.ref, go: () => goToRef(p) }))
    : panel === 'web' ? doors.map((d) => ({ ref: d.ref, go: () => openWeb(d.start) })) : [];
  if (picks.length) parts.picks = (
    <div className="note-card-picks" role="group" aria-label={panel === 'web' ? 'Which passage to show in the Scripture Web' : 'Which passage to read'}>
      {picks.map((p) => <button key={p.ref} type="button" className="ui-chip" onClick={p.go}>{p.ref}</button>)}
    </div>
  );
  return parts;
}

/** The editions side by side, when "Compare" is on. @param {{ note: ReturnType<typeof useNoteParts> }} props */
export function NoteCompare({ note }) {
  return note.panel === 'compare' ? <EditionCompare cite={note.ref} nkjv={note.nkjv} /> : null;
}
