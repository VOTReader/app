/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/verse-rows — verses read where they are listed.
   Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════

   Corbin, 2026-12-23: "when I'm on a verse, I want to be able to read the
   verses that are connected to it by hitting a collapsible, expandable thing
   and reading the entire verse (if I want to), without actually having to
   navigate to that verse."

   A ROW IS READ HERE, ITS BUTTON GOES THERE. The row says the verse and its
   first words; a tap opens it in place, the whole verse, with "Go to this
   verse" and "Open in reader" under it, and another tap closes it. One row is
   open at a time, and its thread is the bright one on the web. The panel's
   lists of connected verses (web-panel.jsx) and the path's own (path-view.jsx)
   are both made of it. */

import { passageText } from '../../utils/scripture-web/panel-model.js';
import { connectedWords, goToVerseLabel, openInReaderLabel } from '../../utils/scripture-web/describe.js';
import { verseEndpoint } from '../../utils/scripture-web/places.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { isTranslationLoaded, translationLang } from '../../data/translations.js';
import { quotesKept } from '../components/VerseLines.jsx';
import { nowrap } from '../components/UiParts.jsx';
import { Glyph } from './Glyph.jsx';

/** A list longer than this can be put in the Bible's order; a shorter one is seen whole. */
export const ORDER_FROM = 9;
/** Rows drawn at first: a verse's all but always fit, a chapter has hundreds. */
export const ROWS_SHOWN = 60;
/** The share of a row that has to stand in the panel for it to be in view. */
const ROW_SEEN = 0.6;

/** The card on show, as the panel keeps it on the way here (web-panel.jsx cardOnWay): where it was left, what was open in it. */
export const CardPlace = React.createContext(/** @type {Record<string, any> | null} */ (null));

/** A switch of the card's own (more of a list, its order, an opened section): the way back finds it as it was left.
 * @param {string} name @param {any} first @returns {[any, (next: any) => void]} */
export function useKept(name, first) {
  const place = React.useContext(CardPlace);
  const [value, set] = React.useState(place && name in place ? place[name] : first);
  return [value, (next) => { if (place) place[name] = next; set(next); }];
}

/** The language of the reader's Bible here, when it is not English, for a screen reader (translations.js translationLang).
 * The Hebrew and Greek Bible shows English words on the web, and so does an edition still on its way. */
export const BibleLang = React.createContext(/** @type {string | undefined} */ (undefined));
/** @param {string | undefined} translation */
export const bibleLang = (translation) => (translation !== 'orig' && isTranslationLoaded(translation || '') ? translationLang(translation) : undefined);
/** The lang of some of its words: none where the edition lacks the verse and the NKJV's stand (panel-model.js passageText).
 * @param {string | undefined} lang @param {string | undefined} text */
export const langOf = (lang, text) => (text && !text.startsWith('(NKJV)') ? lang : undefined);
/** @param {string | undefined} text */
export const useLangOf = (text) => langOf(React.useContext(BibleLang), text);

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
export function metaItems(meta) {
  if (typeof meta !== 'string' || meta.indexOf(' · ') < 0) return meta;
  return (
    <span className="sw-dots">
      {meta.split(' · ').map((item, i) => (
        <span key={i} className="sw-dot-item">
          {i ? <span className="sw-dot-sep"> · </span> : null}{refKept(item)}
        </span>
      ))}
    </span>
  );
}

/** A place, its verses kept on one line ("Song of Solomon / 2:10-13"): a line broke at their hyphen. @param {any} label */
export const refKept = (label) => (typeof label === 'string' ? nowrap(label, /(\d+:\d+-[\d:]+)/) : label);

/** The mark of a row that opens in place: down, and up when it is open. */
export function RowChevron({ open }) {
  return <Glyph className={'sw-vr-chev' + (open ? ' is-open' : '')} d="M6 9l6 6 6-6" />;
}

/** What a pointer that can hover, or the keyboard, does to a row's thread on the web: it shows which
 * one the row is. A finger's tap opens the row, which says it already. */
function lightProps(/** @type {((on: boolean) => void) | undefined} */ onLight) {
  if (!onLight) return {};
  return {
    onPointerEnter: (/** @type {any} */ e) => { if (e.pointerType === 'mouse') onLight(true); },
    onPointerLeave: (/** @type {any} */ e) => { if (e.pointerType === 'mouse') onLight(false); },
    onFocus: (/** @type {any} */ e) => { if (e.target.matches && e.target.matches(':focus-visible')) onLight(true); },
    onBlur: (/** @type {any} */ e) => { if (!e.currentTarget.contains(e.relatedTarget)) onLight(false); },
  };
}

/**
 * One verse in a list, closed or open in place.
 * @param {{ title: string, note?: string, text: string, open: boolean, onToggle: () => void,
 *   onLight?: (on: boolean) => void, mark?: any, lead?: any, children?: any, after?: any, className?: string, thread?: number }} p
 *   thread: the row's thread on the web, for the list that says which are in view (useSeen)
 *   note: a quiet word beside the reference; mark: what stands before the row (a stop's number);
 *   lead: what the open row says before the verse; children: its buttons; after: what hangs under it
 */
export function VerseRow({ title, note = '', text, open, onToggle, onLight, mark = null, lead = null, children = null, after = null, className = '', thread }) {
  const ref = React.useRef(/** @type {HTMLLIElement | null} */ (null)), lang = useLangOf(text);
  // a row that opens is brought into view whole: from its own tap at the panel's foot, and from a tap
  // on its thread on the web, wherever in the list it is
  // (not the way back to a card left scrolled on past it: web-panel.jsx)
  const place = React.useContext(CardPlace);
  React.useEffect(() => {
    const el = ref.current;
    if (open && place && place.past === title) { place.past = ''; return; }
    if (open && el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- its opening is the trigger
  }, [open]);
  return (
    <li className={'sw-vr' + (open ? ' is-open' : '') + className} ref={ref} data-thread={thread} {...lightProps(onLight)}>
      {mark}
      <div className="sw-vr-box">
        <button type="button" className="sw-vr-head" aria-expanded={open} onClick={onToggle}>
          <span className="sw-vr-words">
            <span className="sw-vr-top">
              <span className="sw-vr-ref">{refKept(title)}</span>
              {note ? <span className="sw-vr-note">{note}</span> : null}
            </span>
            {!open && text ? <span className="sw-vr-text" lang={lang}>{quotesKept(text)}</span> : null}
          </span>
          <RowChevron open={open} />
        </button>
        {open ? (
          <div className="sw-vr-body">
            {lead}
            {text ? <p className="sw-vr-full" lang={lang}>{quotesKept(text)}</p> : null}
            {children}
          </div>
        ) : null}
        {after}
      </div>
    </li>
  );
}

/** The door to the reader. @param {{ label: string, onOpen: () => void }} p  label: the place it opens */
export const OpenInReader = ({ label, onOpen }) => <button type="button" className="sw-act" onClick={onOpen} aria-label={openInReaderLabel(label)}>Open in reader</button>;

/** The two things to do with a verse that is open: go there on the web, or read on in the reader.
 * @param {{ label: string, words?: string, onGo?: (() => void) | null, onOpen?: (() => void) | null, children?: any }} p
 *   words: the way there in words ("Go to this verse"); children: what else its card can do */
export function VerseActs({ label, words = 'Go to this verse', onGo = null, onOpen = null, children = null }) {
  if (!onGo && !onOpen) return null;
  return (
    <div className="sw-vr-acts">
      {onGo ? <button type="button" className="sw-act sw-vr-go" onClick={onGo} aria-label={goToVerseLabel(words, label)}>{words}</button> : null}
      {onOpen ? <OpenInReader label={label} onOpen={onOpen} /> : null}
      {children}
    </div>
  );
}

/**
 * Tell the web which rows the reader has in view, by their threads, as the list scrolls.
 * @param {{ current: HTMLElement | null }} ref  the list
 * @param {((threads: number[]) => void) | undefined} onSeen @param {any} rows  a new list is watched anew
 * @param {number} upTo
 */
function useSeen(ref, onSeen, rows, upTo) {
  React.useEffect(() => {
    const ul = ref.current;
    if (!onSeen || !ul || typeof IntersectionObserver !== 'function') return undefined;
    /** @type {Set<number>} */
    const seen = new Set();
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const thread = Number(/** @type {HTMLElement} */ (e.target).dataset.thread);
        if (e.isIntersecting && e.intersectionRatio >= ROW_SEEN) seen.add(thread); else seen.delete(thread);
      }
      onSeen([...seen]);
    }, { root: ul.closest('.sw-panel-body'), threshold: ROW_SEEN });
    for (const li of ul.children) watch.observe(li);
    return () => watch.disconnect();
  }, [ref, onSeen, rows, upTo]);
}

/**
 * The verses joined to where the reader is, strongest first: a verse's own, a chapter's.
 * @param {{ g: any, rows: import('../../utils/scripture-web/panel-model.js').ThreadRow[], translation?: string,
 *   openRow: number, onRow: (index: number) => void, onGo: (row: any) => void, onOpen: (endpoint: any) => void,
 *   onLight?: (index: number) => void, onSeen?: (threads: number[]) => void, noteOf?: (row: any) => string, from?: boolean,
 *   of: number, onAll?: (() => void) | null }} p
 *   openRow: the thread of the row that is open, -1 for none; from: the rows leave from more than one
 *   verse, so each says its own, and an open row reads both; of: how many there are with those the filters
 *   hide; onAll: show those too, or no longer
 */
export function VerseList({ g, rows, translation, openRow, onRow, onGo, onOpen, onLight, onSeen, noteOf, from = false, of, onAll = null }) {
  const [inOrder, setInOrder] = useKept('inOrder', false);
  const [shown, setShown] = useKept('shown', ROWS_SHOWN);
  const list = React.useMemo(() => (inOrder
    ? [...rows].sort((x, y) => (from ? x.hereVerse - y.hereVerse : 0) || x.otherVerse - y.otherVerse) : rows), [rows, inOrder, from]);
  // the row a tap on the web opened is always there to see
  const at = openRow >= 0 ? list.findIndex((r) => r.index === openRow) : -1;
  const upTo = Math.max(shown, at + 1);
  const ref = React.useRef(/** @type {HTMLUListElement | null} */ (null));
  useSeen(ref, onSeen, list, upTo);
  return (
    <section className="sw-sec sw-vlist">
      <div className="sw-vlist-head">
        <h3 className="sw-vlist-title">{metaItems(connectedWords(rows.length, of))}</h3>
        {rows.length >= ORDER_FROM ? (
          <button type="button" className="sw-vlist-order" onClick={() => setInOrder(!inOrder)}
            aria-label={(inOrder ? 'Bible order' : 'Strongest first') + ', change the order'}>
            {inOrder ? 'Bible order' : 'Strongest first'}
            <Glyph size={16} d="M8 5v14M8 19l-3-3M8 19l3-3M16 19V5M16 5l-3 3M16 5l3 3" />
          </button>
        ) : null}
      </div>
      {rows.length ? null : <p className="sw-panel-empty">{of ? 'No connections here with these filters.' : 'No connections here.'}</p>}
      {onAll ? <button type="button" className="sw-more" onClick={onAll}>{rows.length < of ? 'Show all' : 'Show fewer'}</button> : null}
      {rows.length ? (
        <ul className="sw-vrs" ref={ref}>
          {list.slice(0, upTo).map((r) => {
            const open = r.index === openRow;
            return (
              <VerseRow key={r.index} thread={r.index} title={r.other.label} text={passageText(g, r.otherVerse, r.other.end, translation)} open={open}
                note={[from ? 'from ' + r.here.chapter + ':' + r.here.verse : '', noteOf ? noteOf(r) : ''].filter(Boolean).join(' · ')}
                lead={from && open ? <FromVerse g={g} row={r} translation={translation} /> : null}
                onToggle={() => onRow(open ? -1 : r.index)} onLight={onLight ? (on) => onLight(on ? r.index : -1) : undefined}>
                <VerseActs label={r.other.label} onGo={() => onGo(r)} onOpen={() => onOpen(verseEndpoint(r.other, r.other.end - r.otherVerse))} />
              </VerseRow>
            );
          })}
        </ul>
      ) : null}
      {rows.length > upTo ? (
        <button type="button" className="sw-more" onClick={() => setShown(upTo + ROWS_SHOWN)}>
          Show {Math.min(ROWS_SHOWN, rows.length - upTo).toLocaleString()} more
        </button>
      ) : null}
    </section>
  );
}

/** The near end of a row that says where it leaves from: its verse, quiet, before the one it goes to. */
function FromVerse({ g, row, translation }) {
  const text = passageText(g, row.hereVerse, row.here.end, translation);
  return (
    <p className="sw-vr-from"><span className="sw-vr-from-ref">{row.here.label}</span> <span lang={useLangOf(text)}>{quotesKept(text)}</span></p>
  );
}
