/* ═══════════════════════════════════════════════════════════════════════
   NoteCard: what opens when a number or a reference is tapped
   ═══════════════════════════════════════════════════════════════════════
   One card for every note the app has: a letter's and a study's footnotes,
   a Bible reference in a letter, an entry, an Answers topic or the Matthew
   study, and a row of the list at a page's end. (Until 2026-12-22 four
   sheets drew these, each its own way, over a blurred page.)

     3  John 14:15-17  NKJV                      ×
     ¹⁵“If you love Me, keep My commandments. …
     ─────────────────────────────────────────────
       Read chapter      Compare     Scripture Web

   The head says what it is, the words come next in the reading face, and
   what can be done with them is one quiet row that stays at the card's foot
   while long words scroll above it. A cite of several passages lists each
   under its own name, which opens its chapter. A note about a letter names
   the letter, and quotes the passage its link points at.

   The page behind is neither dimmed nor stopped; how the two live together
   (the lit number, the glide, putting it away) is hooks/use-note-place.js.
   It floats on <body>, not in the page: the strip the pages turn on moves
   by transform, and a fixed box inside it would move along.
   ═══════════════════════════════════════════════════════════════════════ */

import { inertAttr } from '../../utils/inert-attr.js';
import { sheetReference } from '../../utils/passage-copy.js';
import { refHeading, versePassages } from '../../utils/note-view.js';
import { noteFace, linkedPassage, inAppLinkForTitle, openInAppPage } from '../../utils/note-links.js';
import { webDoorsOf } from '../../utils/web-doors.js';
import { useNotePlace, numberInText, rowOfNote } from '../../hooks/use-note-place.js';
import { useGoToRef, warmBible } from '../../hooks/use-go-to-ref.js';
import { useFocusTrap } from '../../hooks/use-focus-trap.js';
import { useRailMode } from '../../hooks/use-rail-mode.js';
import { useDragToClose } from './SheetHandle.jsx';
import { EditionCompare } from './EditionCompare.jsx';
import { FootnoteNoteText } from './FootnoteNoteText.jsx';
import { VerseWithNumbers } from './VerseWithNumbers.jsx';
import { RefName } from './RefName.jsx';
import { UiIcon } from './UiIcon.jsx';

/** As long as the card takes to slide away (.note-card's transition), its words stay on it. */
const LEAVE_MS = 320;
/** The Bible is read into memory after the slide, not under it. */
const WARM_AFTER_MS = 500;

/**
 * @typedef {{ num?: string | number | null, ref?: string, from?: 'list', site?: { version?: string, siteUrl?: string } | null }} NoteItem
 *   num: a footnote of this page; ref: a Bible reference; from: opened from the list at the page's end;
 *   site: the edition the site's own link opens (Answers)
 */

/** @param {{ icon: string, label: string, name?: string, onClick?: (e: any) => void, open?: boolean, href?: string }} props */
function Act({ icon, label, name, onClick, open, href }) {
  const inside = <><UiIcon name={icon} /><span>{label}</span></>;
  return href
    ? <a className="note-act" href={href} target="_blank" rel="noopener noreferrer">{inside}</a>
    : <button type="button" className="note-act" aria-label={name} aria-expanded={open} onClick={onClick}>{inside}</button>;
}

/** The word on a linked page's door. @param {any} link */
function openWord(link) {
  if (link.answers || link.collection === 'Answers Only God Can Give') return 'Open topic';
  if (link.study) return 'Open study';
  const cols = typeof COLLECTIONS !== 'undefined' && Array.isArray(COLLECTIONS) ? COLLECTIONS : [];
  const col = cols.find((c) => c && c.registryLabel === link.collection);
  return !col || col.kind === 'letter' ? 'Read letter' : 'Read entry';
}

/**
 * @param {{ cur: NoteItem, fn: any, lookup: (ref: string) => string | null, place: { goTo: (el: HTMLElement | null) => void },
 *   drag: any, onClose: () => void, onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} props
 */
function NoteContent({ cur, fn, lookup, place, drag, onClose, onInAppLink, onGoToRef }) {
  const face = fn ? noteFace(fn) : { ...noteFace(null), ref: cur.ref || '', title: '', tag: '' };
  // a reference inside a note's words opens here, over the note, with the way back in the number's place
  const [inner, setInner] = React.useState('');
  useModalRegistry({ id: 'note-card-inner', dismiss: () => setInner(''), active: !!inner });
  const [panel, setPanel] = React.useState('');   // 'compare' under the words, 'read' or 'web' (which passage?) over the actions
  const [away, setAway] = React.useState(false);   // opened from the list, now at its number in the text
  const [hasNumber] = React.useState(() => cur.from === 'list' && !!numberInText(cur.num));
  const goToRef = useGoToRef(onGoToRef);
  const bodyRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const show = (/** @type {string} */ ref) => {
    setInner(ref); setPanel('');
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    /** @type {HTMLElement} */ (body.parentElement).focus({ preventScroll: true });   // what was tapped is gone with the words it stood in
  };
  const toggle = (/** @type {string} */ name) => setPanel(panel === name ? '' : name);

  const ref = inner || face.ref;
  const verse = ref ? lookup(ref) : null;
  const [, reread] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    if (!ref) return undefined;
    let live = true;
    const t = setTimeout(() => { const loading = warmBible(); if (loading) loading.then(() => { if (live) reread(); }, () => {}); }, verse ? WARM_AFTER_MS : 0);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each reference shown; the words arriving is what it waits for
  }, [ref]);
  // what "Compare" opens may start under the fold of a long verse
  const compareRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useEffect(() => {
    const body = bodyRef.current;
    const list = compareRef.current;
    if (panel === 'compare' && body && list) body.scrollTo({ top: list.offsetTop - body.offsetTop - 8, behavior: 'smooth' });
  }, [panel]);

  const heading = ref ? refHeading(ref) : null;
  const passages = ref && verse ? versePassages(verse, ref) : [];
  const many = passages.length > 1;
  const parts = ref && typeof splitCompoundRef === 'function' ? splitCompoundRef(ref) : [];
  const doors = ref ? webDoorsOf(ref) : [];
  const quote = fn && face.link && !ref ? linkedPassage(fn, face.link) : [];
  const title = many ? passages.length + ' passages' : heading ? heading.name : face.title;
  const tag = heading ? heading.edition : face.tag;
  const doorOf = (/** @type {string} */ label) => (label && onGoToRef && typeof splitCompoundRef === 'function' ? splitCompoundRef(label)[0] : null);

  const openPage = () => { if (onInAppLink) { if (face.page) openInAppPage(face.page, face.url, onInAppLink); else onInAppLink(face.link); } };
  const openTitle = onInAppLink ? (/** @type {string} */ t, /** @type {string} */ excerpt) => { const l = inAppLinkForTitle(t); if (l) onInAppLink(excerpt ? { ...l, excerpt } : l); } : null;
  const openWeb = (/** @type {any} */ start) => { onClose(); /** @type {any} */ (window).__openScriptureWeb(start); };
  const picks = panel === 'read' ? parts.map((/** @type {any} */ p) => ({ ref: p.ref, go: () => goToRef(p) }))
    : panel === 'web' ? doors.map((d) => ({ ref: d.ref, go: () => openWeb(d.start) })) : [];

  /** @type {any[]} */
  const acts = [];
  if (ref) {
    // several passages: each one's own name opens its chapter
    if (!many && parts.length && onGoToRef) acts.push(<Act key="read" icon="book" label="Read chapter" open={parts.length > 1 ? panel === 'read' : undefined} onClick={() => (parts.length > 1 ? toggle('read') : goToRef(parts[0]))} />);
    if (parts.length) acts.push(<Act key="compare" icon="list" label="Compare" name="Compare editions" open={panel === 'compare'} onClick={() => toggle('compare')} />);
    if (doors.length) acts.push(<Act key="web" icon="web" label="Scripture Web" open={doors.length > 1 ? panel === 'web' : undefined} onClick={() => (doors.length > 1 ? toggle('web') : openWeb(doors[0].start))} />);
  } else {
    if (face.link && onInAppLink) acts.push(<Act key="open" icon="note" label={openWord(face.link)} onClick={openPage} />);
    if (face.url && !face.link) acts.push(<Act key="site" icon="out" label="Open the web page" href={face.url} />);
  }
  if (hasNumber && !inner) acts.push(away
    ? <Act key="back" icon="down" label="Back to list" onClick={() => { setAway(false); place.goTo(rowOfNote(cur.num)); }} />
    : <Act key="text" icon="up" label="In the text" name="See it in the text" onClick={() => { setAway(true); place.goTo(numberInText(cur.num)); }} />);

  return (
    <>
      <div className="note-card-head" {...drag}>
        {inner ? <button type="button" className="note-card-back" onClick={() => show('')} aria-label={cur.num != null ? 'Back to footnote ' + cur.num : 'Back'}><UiIcon name="back" /></button>
          : cur.num != null ? <span className="note-card-num" aria-hidden="true">{cur.num}</span> : null}
        <div className={title ? 'note-card-title' : 'note-card-title is-plain'} role="heading" aria-level={2}>
          <RefName name={title || 'Footnote'} />{tag ? <>{' '}<span className="note-card-tag">{tag}</span></> : null}
        </div>
        <button type="button" className="note-card-x" onClick={onClose} aria-label="Close"><UiIcon name="x" /></button>
      </div>
      <div className="note-card-body" ref={bodyRef} {...drag}>
        {ref && !verse ? <p className="note-card-none">The words of this passage are not on this device.</p> : null}
        {passages.map((p, i) => {
          const door = many ? doorOf(p.label) : null;
          return (
            <div key={i} className="note-card-words" data-copy-ref={sheetReference(many && p.label ? p.label + (heading && heading.edition ? ' (' + heading.edition + ')' : '') : ref)}>
              {!many || !p.label ? null : door
                ? <button type="button" className="note-card-passage" aria-label={'Read ' + p.label + ' in its chapter'} onClick={() => goToRef(door)}>{p.label}<UiIcon name="chev" size="sm" /></button>
                : <span className="note-card-passage">{p.label}</span>}
              <VerseWithNumbers text={p.text} refStr={p.label || ref} />
            </div>
          );
        })}
        {!ref && face.text ? (
          <div className={face.title ? 'note-card-words is-aside' : 'note-card-words'}>
            <FootnoteNoteText text={face.text} onRef={show} onLetter={openTitle} canOpenLetter={(t) => !!inAppLinkForTitle(t)} />
          </div>
        ) : null}
        {quote.length ? <div className="note-card-words is-quote">{quote.map((p, i) => <p key={i}>{p}</p>)}</div> : null}
        {!inner && fn && fn.seeAlso && onInAppLink ? (
          <p className="note-card-line">Also see <button type="button" className="note-card-link" onClick={() => onInAppLink({ collection: fn.seeAlso.collection, letterTitle: fn.seeAlso.letterTitle, excerpt: fn.seeAlso.excerpt })}>{fn.seeAlso.label || fn.seeAlso.letterTitle}</button></p>
        ) : null}
        {cur.site && cur.site.version && cur.site.siteUrl ? (
          <p className="note-card-line"><a className="note-card-link" href={cur.site.siteUrl} target="_blank" rel="noopener noreferrer">{'The website links to the ' + cur.site.version}</a></p>
        ) : null}
        {panel === 'compare' ? <div ref={compareRef}><EditionCompare cite={ref} /></div> : null}
      </div>
      {acts.length ? (
        <div className="note-card-foot">
          {picks.length ? <div className="note-card-picks" role="group" aria-label={panel === 'web' ? 'Which passage to show in the Scripture Web' : 'Which passage to read'}>
            {picks.map((p) => <button key={p.ref} type="button" className="ui-chip" onClick={p.go}>{p.ref}</button>)}
          </div> : null}
          <div className="note-acts">{acts}</div>
        </div>
      ) : null}
    </>
  );
}

/**
 * @param {{ id: string, item: NoteItem | null, footnotes?: Record<string, any> | null, lookup: (ref: string) => string | null, onClose: () => void,
 *   onInAppLink?: ((link: any) => void) | null, onGoToRef?: ((endpoint: any) => void) | null }} props
 *   id: its name in the modal registry (Escape, Android Back); item: what to show, null when shut
 */
export function NoteCard({ id, item, footnotes = null, lookup, onClose, onInAppLink = null, onGoToRef = null }) {
  /** @param {NoteItem | null} i */
  const noteOf = (i) => (i && i.num != null && footnotes ? footnotes[i.num] || null : null);
  const open = !!item && !!(noteOf(item) || item.ref);   // a number whose note is missing opens nothing
  const rail = useRailMode();
  const cardRef = useFocusTrap(open, { modal: false });   // the page stays live: focus only comes back from it
  useModalRegistry({ id, dismiss: onClose, active: open });
  const place = useNotePlace({ item, cardRef, rail, onClose });
  const [shown, setShown] = React.useState(item);
  const seq = React.useRef(0);
  if (item && item !== shown) { seq.current += 1; setShown(item); }
  React.useEffect(() => {
    // beside the page the reader's keys stay with the page; the card is announced (aria-live), not entered
    if (item) { if (cardRef.current && !rail) cardRef.current.focus({ preventScroll: true }); return undefined; }
    const t = setTimeout(() => setShown(null), LEAVE_MS);
    return () => clearTimeout(t);
  }, [item, rail, cardRef]);

  // Drawn down by its head, or by its words where they do not scroll, it goes.
  const { onPointerDown, onPointerMove, onPointerUp, onPointerCancel } = useDragToClose(onClose, () => cardRef.current);
  const drag = rail ? {} : {
    onPointerDown: (/** @type {any} */ e) => {
      const on = e.currentTarget;
      if (e.target.closest('button, a, [role="link"]')) return;
      if (on.className === 'note-card-body' && (e.pointerType === 'mouse' || on.scrollHeight > on.clientHeight + 1)) return;
      onPointerDown(e);
    },
    onPointerMove, onPointerUp, onPointerCancel,
  };

  const cur = item || shown;
  const fn = noteOf(cur);
  const words = cur && (fn || cur.ref) ? cur : null;
  if (!words && !rail) return null;   // the rail's box stays: a live region has to be there before its words are
  return ReactDOM.createPortal(
    <div className={`note-card${open ? ' open' : ''}${rail ? ' rail' : ''}`} ref={cardRef} tabIndex={-1} role={rail ? 'complementary' : 'dialog'} aria-live={rail ? 'polite' : undefined}
      aria-hidden={!open} {...inertAttr(!open)} aria-label={!words ? 'Footnote' : words.num != null ? 'Footnote ' + words.num : words.ref}>
      {words ? <NoteContent key={seq.current} cur={words} fn={fn} lookup={lookup} place={place} drag={drag} onClose={onClose} onInAppLink={onInAppLink} onGoToRef={onGoToRef} /> : null}
    </div>,
    document.body
  );
}
