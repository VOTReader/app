/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/web-panel — the docked panel. Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════

   ONE panel at the right edge of the web (spec section 3 "Horizontal: the
   panel open" and 4.6; pictures r2-02 PC, r2-06 phone), in place of the
   floating cards it replaces (the Nearby list, the detail
   sheet). It stays mounted while anything is open and changes what it shows:

     list        List: what is in view, its strongest threads (listItems)
     connection  a thread the reader tapped: both verses in full, each with
                 the way to it, the Volumes' citations of either, then the
                 other threads as near the tap
     verse       the verse the reader stands on: its text, its citations, and
                 every verse connected to it, read in place (verse-rows.jsx)
     path        the reader's path, stop by stop (path-view.jsx)
     group       a chapter: every verse connected to it, read as a verse's are
     letter      a letter of the Volumes: the verses it cites
     myweb       My Web: a link of the reader's own, both its ends; or one of
                 Timothy's threads, its verse and where the Volumes cite it
     shelf       My Web: what stands on one of its shelves, a book or a chapter,
                 a collection, and what is across from it (shelves.js)

   Over a verse on the path, and over the path itself, stands the path's bar
   (path-view.jsx PathBar): the way back, and the path.

   Its classes keep the hooks the screen's tests and the gesture layer use:
   the container is .sw-panel plus .sw-list / .sw-sheet by mode
   (gestures.js SW_CHROME_SELECTOR: the panel is chrome, so a finger on it
   scrolls the panel instead of panning the web).

   Focus (digest #46): role=dialog, aria-modal=false, NO trap. The panel takes
   focus when it opens (Tab then walks into it and on out to the page), takes
   it back only when a change of subject dropped it on <body>, and hands it to
   where the reader was when it closes (useFocusTrap's modal:false return).

   Everything it lists is read at render (panel-model.js), and it re-renders
   when the Bible or the Volumes corpus lands (BRIDGES.md __bibleCorpus /
   __votCorpus) or the Bible Studies load, so a panel opened before them
   fills in (digest B5). The lit set is written through lightThreads only:
   the threads the mode lists, or a row of the List under
   hover or focus. A connected verse's row marks its thread among the lit ones
   instead (onHint).
   ═══════════════════════════════════════════════════════════════════════ */

import { ConnectionRow } from './connection-row.jsx';
import {
  connectionTitle, connectionMeta, sheetEyebrow, plural, openInReaderLabel, goToVerseLabel,
} from '../../utils/scripture-web/describe.js';
import {
  passageText, connectionModel, verseModel, threadsFrom, letterPassages, letterRows, myThreadModel, chapterCited,
} from '../../utils/scripture-web/panel-model.js';
import { windowCorpus } from '../../utils/scripture-web/vot-citations.js';
import { litKeyOf, threadEnds } from '../../utils/scripture-web/focus-state.js';
import { threadsKept } from '../../utils/scripture-web/pick.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { openingUp, whenOpened } from '../../utils/opening.js';
import { visitedOf, endOf } from './use-journey.js';
import { showsStop } from './use-web-selection.js';
import { CardPlace, VerseActs, VerseList, VerseRow, useKept } from './verse-rows.jsx';
import { BackLink, PathBar, PathView, parentOf, pathBarOver } from './path-view.jsx';
import { psalmName } from '../../utils/chapter-name.js';
import { isTranslationLoaded } from '../../data/translations.js';

/** Citations shown before "Show n more". */
export const CITED_SHOWN = 2;
/** Where nothing is laid out to measure (jsdom, a first render), a quote longer than this many
 * characters stands in for one the two-line clamp cuts, and is offered "more" (Quote measures the
 * clamp itself wherever there is layout). */
const QUOTE_LONG = 180;
/** The band under the close X once the body scrolls (app.css .sw-panel[data-scrolled]::before),
 * CSS px: its height on PC and compact, which is also the scroll over which it comes in whole. */
const BAND_H = 60;
const BAND_H_COMPACT = 54;

/** @type {any} */
let corpus = null;
/** vot-citations' corpus over the window's globals; it reads them at call time, so one serves. */
function corpusNow() {
  if (!corpus) corpus = windowCorpus(typeof window !== 'undefined' ? window : globalThis);
  return corpus;
}

/**
 * A lazy corpus's version (index.html's __makeLazyLoader: subscribe / getVersion), so the panel
 * re-renders when it lands. 0 where the loader is absent (tests).
 * @param {string} name  '__bibleCorpus' | '__votCorpus'
 */
function useCorpusVersion(name) {
  const subscribe = React.useCallback((/** @type {() => void} */ cb) => {
    const c = /** @type {any} */ (window)[name];
    return c && typeof c.subscribe === 'function' ? c.subscribe(cb) : () => {};
  }, [name]);
  return React.useSyncExternalStore(subscribe, () => {
    const c = /** @type {any} */ (window)[name];
    return c && typeof c.getVersion === 'function' ? c.getVersion() : 0;
  });
}

/** The panel takes the keyboard. A link's card can come up while the opening page is still over the app, where nothing
 * takes it: then once that has gone, unless the reader has put it elsewhere. @param {HTMLElement} el */
function takeFocus(el) {
  const late = openingUp();
  whenOpened(() => {
    const a = document.activeElement;
    if (late && a && a !== document.body) return;
    try { el.focus({ preventScroll: true }); } catch (_e) { /* best-effort */ }
  });
}

/** What the panel shows for an open card. @param {any} d */
export function modeOfDetail(d) {
  if (!d) return null;
  if (d.kind === 'arc') return 'connection';
  if (d.kind === 'verse') return 'verse';
  if (d.kind === 'chapter') return 'group';
  if (d.kind === 'letter') return 'letter';
  if (d.kind === 'path') return 'path';
  if (d.kind === 'shelf') return 'shelf';
  return 'myweb';
}

/** One key per subject: a new one scrolls the panel to the top and resets what was expanded. A
 * Follow along the same connection keeps it. @param {string} mode @param {any} d */
export function subjectKey(mode, d) {
  if (mode === 'list') return 'list';
  if (!d) return '';
  if (d.kind === 'path') return 'path';
  if (d.kind === 'arc') return 'arc:' + (d.index >= 0 ? d.index : 'p' + d.prophecyIndex);
  if (d.kind === 'verse') return 'verse:' + d.verse + (d.verseEnd > d.verse ? '-' + d.verseEnd : '');
  if (d.kind === 'chapter') return 'ch:' + d.chapterIndex;
  if (d.kind === 'letter') return 'l:' + d.letterKey;
  if (d.kind === 'shelf') return 's:' + d.shelf.rail + ':' + d.shelf.lo + '-' + d.shelf.hi;
  return d.kind + ':' + d.index;
}

/**
 * The card on show, on the way the reader came: { key, top, row } and what was open in it (useKept). The way back finds a card
 * as it was left: a letter cites 17 verses, and who went on from the twelfth came back to the first. The one before is a way
 * back (a line looked at in between does not count); any other card is new, and starts at its top.
 * @param {any[]} way  changed in place @param {string} key
 */
export function cardOnWay(way, key) {
  let i = way.length - 1;
  if (i < 0 || way[i].key !== key) {
    i--;
    while (i > 0 && way[i].key !== key && way[i].key.startsWith('arc:')) i--;
    if (i >= 0 && way[i].key === key) way.length = i + 1;
    else way.push({ key, top: 0, row: -1 });
  }
  return way[way.length - 1];
}

function Chevron({ open }) {
  return (
    <svg className={'sw-chev' + (open ? ' is-open' : '')} viewBox="0 0 24 24" width="18" height="18" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** A section with a tracked-caps head; `collapsible` makes the head a disclosure button. The head
 * is named in the title's own case (w4 screen-reader hunt): the CSS capitals went into the
 * accessible name, and some readers spell an all-caps word letter by letter. */
function Section({ title, collapsible = false, startOpen = true, children, className = '', label = '' }) {
  const [open, setOpen] = useKept('open', startOpen);
  const shown = !collapsible || open;
  const name = label || (typeof title === 'string' ? title : undefined);
  // A section opened at the panel's foot shows its rows (Corbin, 2026-10-22: "More from Nehemiah
  // 1:5 · 8 connections" opened with its rows under the edge, so the toggle seemed to do nothing).
  // `nearest` leaves a section already in view alone, shows a short one whole and brings a tall
  // one's head to the top, in the panel's own layout, so a turned phone (.sw-rotated) is right too.
  const ref = React.useRef(/** @type {HTMLElement | null} */ (null));
  const opened = React.useRef(false);
  React.useEffect(() => {
    if (!opened.current || !open || !ref.current || typeof ref.current.scrollIntoView !== 'function') return;
    opened.current = false;
    ref.current.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
  }, [open]);
  return (
    <section className={'sw-sec ' + className} ref={ref}>
      {collapsible ? (
        <button type="button" className="sw-sec-head sw-sec-toggle" aria-expanded={open} aria-label={name} onClick={() => { opened.current = !open; setOpen(!open); }}>
          <span className="sw-sec-title">{metaItems(title)}</span><Chevron open={open} />
        </button>
      ) : <h3 className="sw-sec-head" aria-label={name}><span className="sw-sec-title">{metaItems(title)}</span></h3>}
      {shown ? children : null}
    </section>
  );
}

/** The panel's head: overline, title, meta (spec 4.6 items 1-3). */
function PanelHead({ over, title, meta }) {
  return (
    <div className="sw-panel-head">
      {over ? <div className="sw-sheet-eyebrow sw-panel-over">{over}</div> : null}
      {title ? <h2 className="sw-panel-title">{title}</h2> : null}
      {meta ? <div className="sw-sheet-meta sw-panel-meta">{metaItems(meta)}</div> : null}
    </div>
  );
}

/** An open book, the mark of every "open it in the reader" button (WA5). */
const BOOK_PATH = (
  <React.Fragment>
    <path d="M12 6.5C10.3 5.2 7.9 4.8 4 5v13c3.9-.2 6.3.2 8 1.5 1.7-1.3 4.1-1.7 8-1.5V5c-3.9-.2-6.3.2-8 1.5z" /><path d="M12 6.5v13" />
  </React.Fragment>
);
function BookIcon() {
  return <svg className="sw-act-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{BOOK_PATH}</svg>;
}
/** A section head with a quiet note at its right (WA5: "12 of 266", "7 places"). */
function SplitTitle({ words, note }) {
  return <span className="sw-sec-split"><span>{words}</span><span className="sw-sec-note">{note}</span></span>;
}
/** Three lines, the mark of "Verses it cites" and of the list (WA5). */
function ListIcon() {
  return <svg className="sw-act-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></svg>;
}
/** A mortarboard, the mark of "Open study" (WA5, w-cited). */
function StudyIcon() {
  return <svg className="sw-act-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 9L12 4.5 21.5 9 12 13.5z" /><path d="M6.5 11v5c3 2.2 8 2.2 11 0v-5" /></svg>;
}

/**
 * A line of items joined by " · " that breaks only between its items and leaves no "·" hanging
 * (w3 review round 2; w4). The phone verse panel read "48 connections · cited in the Volumes 5 /
 * times"; keeping each item whole (84da5587c) then read "48 connections ·" / "cited in the Volumes
 * 5 times". So each item after the first carries its separator at its own head, in a padding the
 * row is pulled left by, and the line clips that strip (app.css, .sw-dots): whichever item starts
 * a line, its dot is in the clipped strip, and every dot left on screen has words on both sides.
 * The text reads as before (" · " between the items). An item longer than the line (a sentence, or
 * large text) wraps inside itself.
 * @param {any} meta  a string, or anything else to render as it is
 */
function metaItems(meta) {
  if (typeof meta !== 'string' || meta.indexOf(' · ') < 0) return meta;
  return (
    <span className="sw-dots">
      {meta.split(' · ').map((item, i) => (
        <span key={i} className="sw-dot-item">
          {i ? <span className="sw-dot-sep"> · </span> : null}{item}
        </span>
      ))}
    </span>
  );
}

/** One end of a tapped thread: its verse in full, and the two things to do with it. The end of a
 * reader's link that stands in the Volumes (`from`) is no verse to go to. `named` false: the panel's
 * own title names it. */
function VerseCard({ block, onOpen, onGo, named = true }) {
  const inVolumes = block.verse < 0;
  return (
    <div className={'sw-verse' + (named ? ' is-card' : '')}>
      {named ? <h3 className="sw-verse-ref">{block.ref.label}</h3> : null}
      {block.from ? <div className="sw-cite-source">{block.from}</div> : null}
      {block.text || !inVolumes ? <p className={'sw-verse-text' + (block.text ? '' : ' is-pending')}>{block.text || 'The verse is still loading.'}</p> : null}
      <div className="sw-vr-acts">
        {inVolumes ? null : <button type="button" className="sw-act sw-vr-go" onClick={onGo} aria-label={goToVerseLabel('Go to this verse', block.ref.label)}>Go to this verse</button>}
        <button type="button" className="sw-act" onClick={() => onOpen(block.endpoint)}
          aria-label={openInReaderLabel(block.ref.label)}>Open in reader</button>
      </div>
    </div>
  );
}

/**
 * A citing passage's quote: two lines (r2-02), then "more" when the clamp cuts it. w4: "more" asked
 * the text's length (QUOTE_LONG) and not the clamp, so on a phone, where two lines hold about 100
 * characters, a 150-character quote was cut with no way to read the rest. Where there is layout
 * the clamp is measured (and again when the panel's width or the Text Size moves it); the length
 * stands in only where nothing is laid out.
 */
function Quote({ text, title, children }) {
  const [open, setOpen] = useKept('quote ' + title, false);
  const ref = React.useRef(/** @type {HTMLParagraphElement | null} */ (null));
  const [cut, setCut] = React.useState(text.length > QUOTE_LONG);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const measure = () => { if (el.clientHeight > 0) setCut(el.scrollHeight > el.clientHeight + 1); };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  const long = cut || open;
  return (
    <React.Fragment>
      <p ref={ref} className={'sw-cite-quote' + (open ? '' : ' is-clamped')}>{text}</p>
      {/* "more" ends the passage's own row of links (w4: on a row of its own it cost a line a quote) */}
      <div className="sw-acts">
        {children}
        {/* each passage's own "more", so a list of them is not "more, more, more" (ideas audit s27.1) */}
        {long ? (
          <button type="button" className="sw-link sw-link-quiet sw-quote-more" aria-expanded={open} onClick={() => setOpen(!open)}
            aria-label={title ? (open ? 'Less of ' : 'More of ') + title : undefined}>
            {open ? 'Less' : 'More'}
          </button>
        ) : null}
      </div>
    </React.Fragment>
  );
}

/** A letter the Matthew study set beside the verse, which does not cite it. */
const isNote = (/** @type {any} */ c) => c.kinds.every((/** @type {string} */ k) => k === 'votNote');
/** What a letter's verses are called: "Verses it cites" only where it cites them all. @param {{ note: boolean }[]} rows */
const versesTitle = (rows) => (rows.some((r) => r.note) ? 'Its verses' : 'Verses it cites');

/** CITED IN THE VOLUMES · n (omitted at 0): each citing passage with its letter, collection, quote and
 * "Open letter ›" at the citing paragraph (B4). `showCites` names the passage each one cites;
 * `onRetry`, when the Bible Studies failed to load, loads them again (their quotes read them).
 * With a study note among them it is only "In the Volumes", and that one says "study note". */
function CitedSection({ g, cited, showCites, startOpen, onOpen, openPanel, onRetry = null }) {
  const [all, setAll] = useKept('all', false);
  if (!cited.length) return null;
  const shown = all ? cited : cited.slice(0, CITED_SHOWN);
  const words = cited.some(isNote) ? 'In the Volumes' : 'Cited in the Volumes';
  return (
    // WA5 (w-cited): CITED IN THE VOLUMES, "n places" at its right; each passage a card with worded buttons
    <Section title={<SplitTitle words={words} note={plural(cited.length, 'place', 'places')} />}
      label={words + ' · ' + cited.length} collapsible startOpen={startOpen} className="sw-sec-cited sw-sec-books">
      <ul className="sw-cites">
        {shown.map((c) => {
          const note = isNote(c), on = showCites(c), rows = letterPassages(g, c.letterKey);
          const links = (
            <React.Fragment>
              {c.endpoint ? (
                <button type="button" className="sw-act" onClick={() => onOpen(c.endpoint)}
                  aria-label={'Open ' + c.title + (note ? ' for ' : ' where it cites ') + c.cites}>
                  {c.collection === 'studies' ? <StudyIcon /> : <BookIcon />}{c.collection === 'studies' ? 'Open study' : 'Open letter'}
                </button>
              ) : null}
              {rows.length ? (
                <button type="button" className="sw-act"
                  onClick={() => openPanel({ mode: 'letter', letterKey: c.letterKey }, { back: true })}
                  aria-label={'The verses of ' + c.title}><ListIcon />{versesTitle(rows)}</button>
              ) : null}
            </React.Fragment>
          );
          return (
            <li className="sw-cite" key={c.key}>
              <div className="sw-cite-title">{c.title}</div>
              <div className="sw-cite-source">{metaItems(c.collectionName + (note ? ' · study note' + (on ? ' on ' + c.cites : '') : on ? ' · cites ' + c.cites : ''))}</div>
              {c.excerpt ? <Quote text={c.excerpt} title={c.title}>{links}</Quote> : <div className="sw-acts">{links}</div>}
            </li>
          );
        })}
      </ul>
      {onRetry ? (
        <p className="sw-panel-empty sw-cite-failed">
          The study didn’t load.{' '}
          <button type="button" className="sw-link" onClick={onRetry}>Try again</button>
        </p>
      ) : null}
      {cited.length > shown.length ? (
        <button type="button" className="sw-more" onClick={() => setAll(true)}>Show {cited.length - shown.length} more</button>
      ) : null}
    </Section>
  );
}

/**
 * The docked panel. The screen mounts it while anything is open; it decides the mode (list over
 * card, the precedence the state already has).
 * @param {{
 *   graph: any, mode: string, density: any, translation?: string, compact?: boolean,
 *   listOpen: boolean, listItems: any[], lensOn: boolean, detail: any,
 *   way: any[], journey?: any, onClose: () => void, onChoose: (found: any, opts?: any) => void,
 *   openPanel: (spec: any, opts?: any) => boolean, followThread: (info: any) => void,
 *   followRow: (row: any) => void, zoomTo: (chapterIndex: number) => void,
 *   onOpen: (endpoint: any) => void, lightThreads: (ids: ArrayLike<number> | null) => void,
 *   row?: number, onRow?: (index: number) => void, onHint?: (index: number) => void, onSeen?: (threads: number[]) => void,
 *   pathStop?: number, onStop?: (id: number) => void, onPath?: (id: number) => void, masks?: any,
 * }} props
 *   way: the cards on the way here (cardOnWay), the screen's, since the panel goes while it crosses to the other web;
 *   row, onRow: the connected verse open under a list's head, by its thread (-1: none); onHint: the row
 *   the pointer is on; pathStop, onStop: the stop open in the path's list; onPath: take a path up again;
 *   masks: the filters in force (web-filters.jsx), null for none
 */
export function WebPanel(props) {
  const {
    graph: g, mode: webMode, density, translation, compact = false, listOpen, listItems, lensOn, detail, way,
    journey, onClose, onChoose, openPanel, followThread, followRow, zoomTo, onOpen, lightThreads,
    row = -1, onRow = () => {}, onHint, onSeen, pathStop = -1, onStop = () => {}, onPath = () => {}, masks = null,
  } = props;
  const mode = listOpen ? 'list' : modeOfDetail(detail);
  const key = subjectKey(mode, detail);
  // the path (use-journey.js) and its bar, pinned over the scroll (path-view.jsx)
  const here = journey && journey.here ? journey.here : null;
  const inPath = mode === 'path';
  const bar = pathBarOver(journey, webMode, detail, listOpen);
  const atHere = !!here && showsStop(here, detail, listOpen);

  // no trap (digest #46): useFocusTrap's modal:false only hands focus back on close (to the web where the path's
  // pill opened it, which goes as it does). It is called
  // BEFORE the panel's own focus below, so it remembers where the reader was, not the panel.
  const ref = useFocusTrap(true, { modal: false, returnFocus: () => document.querySelector('.sw-root') });
  const bodyRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // the body scrolled off its top: app.css lays a band under the pinned close X (w4 review). It
  // comes in with the scroll (--sw-scrolled, 0 to 1), whole once the head has scrolled the band's
  // own height: switched on whole, its solid top hid the trail a 3 px nudge had barely moved
  const [scrolled, setScrolled] = React.useState(false);
  const bandH = compact ? BAND_H_COMPACT : BAND_H;
  const place = cardOnWay(way, key);
  const onBodyScroll = React.useCallback((/** @type {any} */ e) => {
    const top = e.currentTarget.scrollTop;
    way[way.length - 1].top = top;
    const el = ref.current;
    if (el) el.style.setProperty('--sw-scrolled', String(Math.min(1, Math.max(0, top) / bandH)));
    const s = top > 1;
    setScrolled((was) => (was === s ? was : s));
  }, [ref, bandH, way]);
  // the row that is open, so the way back shows it even where its verse, closed again, left the list shorter
  React.useEffect(() => {
    const body = bodyRef.current;
    place.row = body ? [...body.querySelectorAll('.sw-vr')].findIndex((r) => r.classList.contains('is-open')) : -1;
  }, [place, row, pathStop]);
  React.useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = place.top;
    const r = place.row >= 0 ? body.querySelectorAll('.sw-vr')[place.row] : null;
    if (r && typeof r.scrollIntoView === 'function') r.scrollIntoView({ block: 'nearest' });
  }, [place]);
  const firstRef = React.useRef(true);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const top = bodyRef.current ? bodyRef.current.scrollTop : 0;
    el.style.setProperty('--sw-scrolled', String(Math.min(1, top / bandH)));
    setScrolled(top > 1);
    const a = document.activeElement;
    if (firstRef.current || !a || a === document.body) takeFocus(el);
    firstRef.current = false;
    // the path opens on where the reader is, with the stops that led there above it; back from the reader, on the stop he left open
    const at = key === 'path' && place.row < 0 && bodyRef.current ? bodyRef.current.querySelector('.sw-vr.is-here') : null;
    if (at && typeof at.scrollIntoView === 'function') at.scrollIntoView({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new card is the trigger, not the band's height
  }, [key, ref]);

  const bibleV = useCorpusVersion('__bibleCorpus');
  const votV = useCorpusVersion('__votCorpus');
  // the Bible Studies, loaded when a study citation is on show without them (its excerpt reads them)
  const [studiesV, setStudiesV] = React.useState(0);
  // the load failed (loadBibleStudies resolves false, or threw): the cited section says so and
  // offers Try again, as the Studies screen does (n6-09), not quotes missing for good (s27.2)
  const [studiesFailed, setStudiesFailed] = React.useState(false);
  const [studiesTry, setStudiesTry] = React.useState(0);

  // the mode's model, read at render; read again when a corpus, the chosen Bible (use-translation-loader.js draws
  // the app again) or the Studies land (one shape per mode, so typed loosely here; panel-model.js types each)
  const inEdition = isTranslationLoaded(translation || '');
  const model = /** @type {any} */ (React.useMemo(() => {
    if (!g || !detail || mode === 'list' || mode === 'path') return null;
    const opts = { translation, corpus: corpusNow() };
    if (mode === 'connection') return connectionModel(g, detail, opts);
    if (mode === 'verse') return verseModel(g, detail.verse, Object.assign(opts, { verseEnd: detail.verseEnd }));
    if (mode === 'group') return { threads: threadsFrom(g, detail.lo, detail.hi) };
    if (mode === 'letter') return { rows: letterRows(g, detail.letterKey, translation) };
    if (mode === 'myweb') return myThreadModel(g, detail, opts);
    if (mode === 'shelf') return { cited: detail.chapterIndex >= 0 ? chapterCited(g, detail.shelf, opts.corpus) : [] };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the versions are the trigger: the model reads globals they fill
  }, [g, detail, mode, translation, inEdition, bibleV, votV, studiesV]));
  const cited = model && model.cited ? model.cited : [];
  const wantStudies = cited.some((c) => c.collection === 'studies' && !c.excerpt);
  React.useEffect(() => {
    if (!wantStudies || typeof BIBLE_STUDIES !== 'undefined' || typeof loadBibleStudies !== 'function') return undefined;
    let live = true;
    Promise.resolve(loadBibleStudies()).then((ok) => {
      if (!live) return;
      setStudiesFailed(ok === false);
      setStudiesV((n) => n + 1);
    }, () => { if (live) setStudiesFailed(true); });
    return () => { live = false; };
  }, [wantStudies, studiesTry]);
  const retryStudies = studiesFailed && wantStudies
    ? () => { setStudiesFailed(false); setStudiesTry((n) => n + 1); } : null;

  // of a verse's or a chapter's threads, those the filters leave, and always the one the reader came along;
  // "Show all" lists the rest with them, until the filters change (place.listed: `all` is the citations' own, CitedSection)
  const before = atHere && here.parent >= 0 ? journey.trail.stops.find((/** @type {any} */ x) => x.id === here.parent) : null;
  // (a passage: the verse his line sets out from, use-journey.js arrive)
  const via = g && before && here.via, line = via ? threadEnds(g, via.prophecy ? g.count + via.arc : via.arc) : [];
  const near = line.find((v) => v !== here.verse && v >= before.verse && v <= endOf(before));
  const cameFrom = !before ? -1 : near === undefined ? before.verse : near;
  const under = density + (masks ? masks.key : '');
  if (place.listed !== under) place.listed = '';
  const [, redraw] = React.useState(0);
  const threads = model && model.threads;
  const kept = React.useMemo(() => {
    if (!threads) return null;
    const ids = new Set(threadsKept(g, threads.ids, density, masks));
    const rows = threads.rows.filter((/** @type {any} */ r) => ids.has(r.index) || r.otherVerse === cameFrom);
    return rows.length < threads.rows.length ? { rows, ids: rows.map((/** @type {any} */ r) => r.index) } : threads;
  }, [g, threads, density, masks, cameFrom]);
  const shows = place.listed ? threads : kept;
  // the lit set this mode keeps: every thread it lists, so what is written beside the web is what is
  // gold on it. A prophecy's is its own line's id, for the thread between its verses may be filtered out
  const lineOf = (/** @type {any} */ r) => (r.prophecyIndex >= 0 ? g.count + r.prophecyIndex : r.index);
  const listed = React.useMemo(() => {
    return mode === 'list' && webMode !== 'personal' ? listItems.filter((r) => r.kind === 'arc').map(lineOf) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lineOf reads g alone, and listItems follow it
  }, [mode, listItems, webMode]);
  const base = shows ? shows.ids : listed;
  const light = React.useCallback((/** @type {ArrayLike<number> | null} */ ids) => {
    if (webMode === 'personal' || typeof lightThreads !== 'function') return;
    lightThreads(ids && ids.length ? ids : base);
  }, [lightThreads, base, webMode]);
  // it is kept current: a density change re-lists a verse's threads and the lit set follows (w3
  // review), and so the List, which reads the view where the camera rests. Keyed on the ids, not the array,
  // so a corpus landing (the same threads) does not take a row's light back
  const baseKey = litKeyOf(base);
  React.useEffect(() => {
    if ((mode !== 'verse' && mode !== 'group' && mode !== 'list') || webMode === 'personal' || typeof lightThreads !== 'function') return;
    lightThreads(base);
    // the row that was open went with the filter
    if (row >= 0 && shows && !shows.ids.includes(row)) onRow(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- baseKey is base's content: the trigger, and a new choice, which lit its own
  }, [mode, baseKey, webMode, lightThreads, detail]);
  // WA6 (w-list): My Web's list keeps the reader's links and Timothy's notes apart; it opens on Yours when there
  // are any (null: not chosen yet)
  const [mineSide, setMineSide] = React.useState(/** @type {string | null} */ (null));

  if (!g || !mode) return null;
  const containerClass = 'sw-panel ' + (mode === 'list' ? 'sw-list' : 'sw-sheet');
  const label = mode === 'list' ? (webMode === 'personal' ? 'My Web list' : 'In view') : sheetEyebrow(detail) + ' details';
  const closeLabel = mode === 'list' ? 'Close the list' : 'Close';

  /** Whether a connected verse is one the reader has stood on: where they came from, or on their path. */
  const visited = webMode !== 'personal' && journey && journey.trail ? visitedOf(journey.trail) : null;
  const noteOf = (/** @type {any} */ r) => [r.prophecy ? 'prophecy fulfilled' : '',
    cameFrom === r.otherVerse ? 'you came from here' : visited && visited.has(r.otherVerse) ? 'on your path' : ''].filter(Boolean).join(' · ');
  const connected = (/** @type {boolean} */ from) => (
    <VerseList key={key} g={g} rows={shows.rows} of={threads.rows.length} translation={translation} openRow={row} onRow={onRow} onGo={followRow}
      onOpen={onOpen} onLight={onHint} onSeen={onSeen} noteOf={noteOf} from={from}
      onAll={kept === threads ? null : () => { place.listed = place.listed ? '' : under; redraw((n) => n + 1); }} />
  );

  // a thread's far end in its own words, so threads tell apart by more than a reference (ideas audit
  // A10.6): the end away from the chapter the list was opened at, else the later one
  const quoteOf = (/** @type {any} */ c, /** @type {number} */ home) => {
    if (c.kind !== 'arc') return '';
    const near = (/** @type {number} */ v) => home >= 0 && g.chapterOfVerse[v] === home;
    const far = near(c.from) && !near(c.to) ? c.to : near(c.to) && !near(c.from) ? c.from : Math.max(c.from, c.to);
    // WA5 (w-pick): the words alone, in italics; the row's title already names both ends
    return passageText(g, far, (far === c.to ? c.b : c.a).end, translation);
  };

  // where lines crowd, the others the tap could have meant are under the one it opened, so no question
  // comes before what they say
  const also = (detail && detail.also) || [];
  const among = (/** @type {any} */ c) => onChoose(Object.assign({}, c, { also: [Object.assign({}, detail, { also: undefined }), ...also.filter((/** @type {any} */ o) => o !== c)] }));
  const others = also.length ? (
    <Section title={also.length === 1 ? '1 more thread here' : also.length + ' more threads here'} className="sw-sec-plain">
      <ul className="sw-rows sw-choice-list">
        {also.map((/** @type {any} */ c) => (
          <ConnectionRow key={c.kind + lineOf(c)} title={connectionTitle(c)} text={connectionMeta(c)} quote={quoteOf(c, -1)} mainClass="sw-choice-row"
            onMain={() => among(c)} onLight={(on) => light(on ? [lineOf(c)] : null)} />
        ))}
      </ul>
    </Section>
  ) : null;
  // what the reader joined themselves on this stretch of My Web's shelves
  const own = (detail && detail.links) || [];
  const ownLinks = own.length ? (
    <Section title={own.length === 1 ? 'Your link' : 'Your links, ' + own.length} className="sw-sec-plain">
      <ul className="sw-rows sw-choice-list">
        {own.map((/** @type {any} */ c) => (
          <ConnectionRow key={c.index} title={connectionTitle(c)} mainClass="sw-choice-row" onMain={() => onChoose(c, { parent: detail })} />
        ))}
      </ul>
    </Section>
  ) : null;

  let body = null;
  if (mode === 'list') {
    // the canon list leads with the chapter it reads (landing 15); My Web lists the reader's links
    const chapter = webMode !== 'personal' && listItems[0] && listItems[0].kind === 'chapter' ? listItems[0] : null;
    const span = webMode !== 'personal' && listItems[0] && listItems[0].kind === 'span' ? listItems[0] : null;
    if (chapter || span) {
      // WA5 (w-near): List (was Nearby) is what is in view: past the overview the chapter at the center of
      // the screen, as a card with its book mark; at the overview the whole view, by name. Then the
      // strongest threads there, "36 of 266" at the head's right, all of them lit on the web
      const rest = listItems.slice(1);
      const n = (chapter || span).listed;
      const name = chapter ? psalmName(chapter.book.title + ' ' + chapter.chapter) : span.label;
      body = (
        <React.Fragment>
          <div className="sw-panel-head sw-inview-head">
            <h2 className="sw-panel-title">In view</h2>
            <div className="sw-sheet-meta sw-panel-meta">{chapter ? 'Center of the screen: ' + name : name}</div>
          </div>
          {chapter ? <button type="button" className="sw-inview-chapter" onClick={() => onChoose(chapter)}
            aria-label={name + ', all it is connected to'}>
            <span className="sw-inview-mark"><BookIcon /></span>
            <span className="sw-inview-words">
              <span className="sw-row-ref">{name}</span>
              <span className="sw-row-text">{connectionMeta(chapter).split(' · ').join('\u00a0· ')}</span>
            </span>
            <Chevron open={false} />
          </button> : null}
          <Section title={<SplitTitle words="Strongest here"
            note={n > 0 && rest.length < n ? rest.length.toLocaleString() + ' of ' + n.toLocaleString() : plural(n || 0, 'connection', 'connections')} />}
            label="Strongest here" className="sw-sec-books">
            {rest.length ? (
              <ul className="sw-rows sw-choice-list">
                {rest.map((item, i) => (
                  <ConnectionRow key={i} title={connectionTitle(item)} text={connectionMeta(item)} mainClass="sw-choice-row"
                    quote={quoteOf(item, chapter ? chapter.chapterIndex : -1)} onMain={() => onChoose(item)}
                    onLight={item.kind === 'arc' ? (on) => light(on ? [lineOf(item)] : null) : undefined} />
                ))}
              </ul>
            ) : <div className="sw-list-empty">{(chapter || span).filtered ? 'Nothing in view passes your filters.' : 'No connections in view.'}</div>}
          </Section>
        </React.Fragment>
      );
    } else if (webMode === 'personal') {
      // WA6 (w-list): "Links", then Yours · N | Timothy's notes, then one card of rows; a note's row says its Volume
      const yours = listItems.filter((it) => it.kind !== 'underlay');
      const notes = listItems.filter((it) => it.kind === 'underlay');
      const side = mineSide || (yours.length || !notes.length ? 'yours' : 'notes');
      const rows = side === 'notes' ? notes : yours;
      const tab = (/** @type {string} */ k, /** @type {string} */ words) => (
        <button type="button" className={'sw-seg-btn' + (side === k ? ' is-on' : '')} role="radio" aria-checked={side === k}
          onClick={() => setMineSide(k)}>{words}</button>
      );
      body = (
        <React.Fragment>
          <div className="sw-panel-head sw-inview-head">
            <h2 className="sw-panel-title">Links</h2>
          </div>
          <div className="sw-seg sw-list-tabs" role="radiogroup" aria-label="Whose links">
            {tab('yours', 'Yours · ' + yours.length)}
            {notes.length ? tab('notes', 'Timothy’s notes') : null}
          </div>
          {rows.length ? (
            <ul className="sw-rows sw-choice-list">
              {rows.map((item, i) => (
                <ConnectionRow key={i} title={connectionTitle(item)} text={connectionMeta(item)} mainClass="sw-choice-row"
                  onMain={() => onChoose(item)} />
              ))}
            </ul>
          ) : <div className="sw-list-empty">You have no links on the web yet.</div>}
        </React.Fragment>
      );
    } else body = <div className="sw-list-empty">No connections in view.</div>;
  } else if (mode === 'connection' && model) {
    // both ends to read where the reader is; either is a verse to go to
    body = (
      <React.Fragment>
        <PanelHead over={null} title={detail.prophecy ? 'Prophecy fulfilled' : 'Two connected verses'} meta={null} />
        <div className="sw-sec sw-verses">
          {model.ends.map((e) => (
            <VerseCard key={e.verse} block={e} onOpen={onOpen}
              onGo={() => followThread(Object.assign({}, detail, { far: e.verse === detail.to ? 'to' : 'from' }))} />
          ))}
        </div>
        {others}
        <CitedSection g={g} cited={cited} showCites={() => true} startOpen onOpen={onOpen} openPanel={openPanel}
          onRetry={retryStudies} />
      </React.Fragment>
    );
  } else if (mode === 'verse' && model) {
    // where the reader stands: the verse whole, the Volumes on it in one line, then every verse
    // connected to it, each read in place
    body = (
      <React.Fragment>
        <PanelHead over={null} title={detail.label || model.ref.label} meta={null} />
        <div className="sw-sec sw-verses">
          <p className={'sw-verse-text' + (model.text ? '' : ' is-pending')}>{model.text || 'The verse is still loading.'}</p>
          <div className="sw-vr-acts">
            <button type="button" className="sw-act" onClick={() => onOpen(model.endpoint)}
              aria-label={openInReaderLabel(detail.label || model.ref.label)}>Open in reader</button>
          </div>
        </div>
        <CitedSection g={g} cited={cited} showCites={(c) => c.cites !== (detail.label || model.ref.label)} startOpen={false}
          onOpen={onOpen} openPanel={openPanel} onRetry={retryStudies} />
        {connected(detail.verseEnd > detail.verse)}
      </React.Fragment>
    );
  } else if (mode === 'group' && model) {
    // a chapter reads as a verse does: its name, the ways on, and every verse connected to it
    const title = psalmName(detail.book.title + ' ' + detail.chapter);
    body = (
      <React.Fragment>
        <PanelHead over={null} title={title} meta={null} />
        <div className="sw-sec sw-verses">
          <div className="sw-vr-acts">
            <button type="button" className="sw-act" onClick={() => onOpen(detail.endpoint)}
              aria-label={openInReaderLabel(title)}>Open in reader</button>
            {lensOn ? null : (
              <button type="button" className="sw-act" onClick={() => zoomTo(detail.chapterIndex)}
                aria-label={'Zoom in on ' + title}>Zoom in</button>
            )}
          </div>
        </div>
        {connected(true)}
      </React.Fragment>
    );
  } else if (mode === 'letter' && model) {
    // its verses, each read in place as a connected verse is, and a gold bead on the web for each
    body = (
      <React.Fragment>
        <PanelHead over="In the Volumes" title={detail.title} meta={detail.collectionName} />
        {detail.endpoint ? (
          <div className="sw-sec sw-verses">
            <button type="button" className="sw-act" onClick={() => onOpen(detail.endpoint)}
              aria-label={'Open ' + detail.title}>{detail.letterKey.startsWith('study:') ? 'Open study' : 'Open letter'}</button>
          </div>
        ) : null}
        {ownLinks}
        <section className="sw-sec sw-vlist">
          <div className="sw-vlist-head"><h3 className="sw-vlist-title">{versesTitle(model.rows)} · {model.rows.length.toLocaleString()}</h3></div>
          <ul className="sw-vrs">
            {model.rows.map((/** @type {any} */ r, /** @type {number} */ i) => (
              <VerseRow key={i} title={r.label} text={r.text} open={i === pathStop} note={[r.note ? 'study note' : '', noteOf({ otherVerse: r.verse })].filter(Boolean).join(' · ')}
                onToggle={() => onStop(i === pathStop ? -1 : i)}>
                <VerseActs label={r.label} onGo={() => openPanel({ mode: 'verse', verse: r.verse, verseEnd: r.verseEnd }, { back: true })}
                  onOpen={() => onOpen(r.endpoint)} />
              </VerseRow>
            ))}
          </ul>
        </section>
      </React.Fragment>
    );
  } else if (inPath && journey) {
    body = (
      <PathView g={g} journey={journey} translation={translation} openId={pathStop} onStop={onStop} onOpen={onOpen} onPath={onPath} onClose={onClose} />
    );
  } else if (mode === 'shelf' && model) {
    // a book by its chapters and a collection by its letters, each with what is across from it; a
    // chapter with the places that cite it
    body = (
      <React.Fragment>
        <PanelHead over={null} title={psalmName(detail.title)} meta={null} />
        {detail.endpoint ? (
          <div className="sw-sec sw-verses">
            <button type="button" className="sw-act" onClick={() => onOpen(detail.endpoint)}
              aria-label={openInReaderLabel(detail.title)}>Open in reader</button>
          </div>
        ) : null}
        {ownLinks}
        {detail.rows.length ? (
          <ul className="sw-rows sw-choice-list">
            {detail.rows.map((/** @type {any} */ r, /** @type {number} */ i) => (
              <ConnectionRow key={i} title={psalmName(r.title)} text={r.text} mainClass="sw-choice-row"
                onMain={() => openPanel({ mode: 'mine', found: r.to }, { back: true })} />
            ))}
          </ul>
        ) : null}
        <CitedSection g={g} cited={cited} showCites={() => true} startOpen onOpen={onOpen} openPanel={openPanel}
          onRetry={retryStudies} />
        {ownLinks || detail.rows.length || cited.length ? null : <div className="sw-list-empty">No threads here.</div>}
      </React.Fragment>
    );
  } else if (mode === 'myweb' && model) {
    // a link is its two ends; one of Timothy's threads is its verse, then where he cites it
    const link = detail.kind === 'link';
    const go = (/** @type {any} */ e) => openPanel({ mode: 'verse', verse: e.verse, verseEnd: e.verseEnd }, { back: true });
    body = (
      <React.Fragment>
        <PanelHead over={null} title={link ? 'Your link' : model.ends[0].ref.label} meta={null} />
        <div className="sw-sec sw-verses">
          {model.ends.map((/** @type {any} */ e, /** @type {number} */ i) => <VerseCard key={i} block={e} named={link} onOpen={onOpen} onGo={() => go(e)} />)}
        </div>
        <CitedSection g={g} cited={cited} showCites={(c) => c.cites !== model.ends[0].ref.label} startOpen onOpen={onOpen}
          openPanel={openPanel} onRetry={retryStudies} />
        {others}
      </React.Fragment>
    );
  }

  // the way back: the card this one was opened from (a letter from a citation, a verse from a letter)
  // the verse the reader stands on is the bar's own way back
  const parent = parentOf(journey, webMode, detail, listOpen);
  const parentName = parent ? (parent.kind === 'letter' ? parent.title : parent.kind === 'verse' ? parent.label || parent.ref.label
    : parent.kind === 'path' ? sheetEyebrow(parent) : connectionTitle(parent)) : '';

  return (
    <div className={containerClass} ref={ref} tabIndex={-1} role="dialog" aria-modal="false"
      aria-label={label}
      data-mode={mode} data-lens-on={mode === 'list' ? (lensOn ? '1' : '0') : undefined}
      data-scrolled={scrolled ? '1' : undefined} data-trail={bar ? '1' : undefined}>
      <button type="button" className="sw-sheet-close" onClick={onClose} aria-label={closeLabel}>
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </button>
      {bar ? <PathBar journey={journey} atHere={bar.atHere} inPath={bar.inPath} onPath={() => openPanel({ mode: 'path' })} /> : null}
      {/* a document inside the dialog (w4 quality hunt): the screen's root is role="application"
          for the web's keys, and there NVDA and JAWS stop the virtual cursor, so the verses the
          panel exists to show read only in browse mode, which a document turns back on */}
      <div className="sw-panel-body" ref={bodyRef} onScroll={onBodyScroll} role="document">
        {parent ? <BackLink name={parentName} onBack={() => onChoose(parent, { frame: false })} className=" sw-back-link" /> : null}
        <CardPlace.Provider value={place}><div className="sw-panel-content" key={key}>{body}</div></CardPlace.Provider>
      </div>
    </div>
  );
}
