/* ═══════════════════════════════════════════════════════════════════════
   AnswersTopic — an Answers topic page (Cluster D, esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   AOGCG final design f07-f11, O3, O4: the hero (eyebrow, title, meta line,
   contents line), the site's own sections and excerpts, inline links and
   media, the foot in the page's own order, the running head, the Contents
   sheet and its desktop rail (AnswersContents.jsx), the note sheet.
   WtlbEntryView draws it for volKey 'answers' and keeps what every Format B
   entry has: the scripture sheet, the landings, read-along and find.

   Paragraphs render once (StaticSubtree: the annotation engine paints into
   them), plain first and decorated when ANSWERS_META lands; their key holds
   which, so the decorated element replaces the plain one whole. Every
   decoration is the paragraph's own characters (utils/answers-topic.js, D3).
   Taps inside them are read by one delegated handler from data-ans
   attributes, so a frozen subtree never holds a stale callback.

   The running head only READS the scroller (IntersectionObserver plus a
   passive scroll listener, in rAF): scrollTop keeps its five writers. A
   Contents jump is the reader-initiated scrollIntoView the A–Z and the
   search landing already make (WtlbEntryView jumpToPara).
   ═══════════════════════════════════════════════════════════════════════ */

import { AnsIcon, AnsRow, Chev, LeadTitle, slashBreaks } from './AnswersParts.jsx';
import { FoldRow, TocRows, AnswersContentsSheet } from './AnswersContents.jsx';
import { AnsSheet, ChartViewer, CommandmentSheet } from '../sheets/AnswersSheets.jsx';
import { SEP, pl, answersCopiedOn, answersRowSub, answersLeadSplit, answersTopSections, answersBrowseShelves, ANSWERS_FD_INDEX_SHORT } from '../../utils/answers-browse.js';
import { ANSWERS_MAIN_PAGE_ID, afterDateHead, answersShortTitle, answersPassageCount } from '../../utils/answers-shelves.js';
import { ANSWERS_FD_INDEX_ID, answersSiteNav, answersSiteShelfOf } from '../../utils/answers-site.js';
import { HeroPlace } from './HeroPlace.jsx';
import { quotesKept, verseNamed } from './VerseLines.jsx';
import { usePageEnds } from './EndNav.jsx';
import { inListNow } from '../../utils/reading-list.js';
import { READ_DOWN, LOOK_BACK, LANDED } from './MiniTitleBand.jsx';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';
import {
  answersEyebrow, answersLongTitle, answersHeroMeta, answersTocRows, answersTocRowAt,
  answersRunTitle, answersFootOrder, answersRelated, answersFootMedia, answersMediaKindSub, answersMediaLabel,
  answersLinkSub, answersInline, answersParaMeta, answersParaPlan, answersFdLines, answersChars, answersFoldable,
  answersNoteRange, answersNoteLabel,
} from '../../utils/answers-topic.js';
import { answersFragmentStart } from '../../utils/answers-links.js';
import { keepReadersLine } from '../../utils/keep-line.js';
import { markAgain } from '../../utils/landing-mark.js';
import { BLOCKS } from '../../utils/page-line.js';
import { wtlbHlKey, blockId } from '../../utils/hl-keys.js';
import { markedWordsDrawn } from '../../renderer/mark-keys.js';
import { endsOnClosing } from '../../utils/closing-breaks.js';
import { usePageMenu } from '../../utils/page-menu.js';
import { answersIndexOf } from '../../utils/answers-search.js';
import { answersCardFor, answersShownText, answersCardWords, answersLinkOnly, ANSWERS_CARD_MAX_WORDS } from '../../utils/answers-extras.js';
import { AnswersCardSheet } from '../sheets/AnswersCardSheet.jsx';

/** The pictures' own sizes, so a figure holds its place before it decodes. */
const IMG_WH = { 'answers-chart-chronology.jpg': [2000, 1545], 'answers-holidays-vs-holy-days.jpg': [1440, 1376], 'answers-banner.jpg': [1200, 304] };

/** Between the bar's buttons (px): with less, the running head hangs under the bar, a strip across the page; with it, it is a button in the bar. */
const HEAD_ROOM = 120;

/** How much of the page's top the running head covers: its own height where it hangs under the bar (a phone), none in the bar. */
export function answersHeadCover() {
  const rh = typeof document !== 'undefined' ? /** @type {HTMLElement | null} */ (document.querySelector('.ans-runhead.is-under')) : null;
  return rh && getComputedStyle(rh).display !== 'none' ? rh.offsetHeight : 0;
}

/* ── A paragraph's decorated runs, as elements ─────────────────────── */

/** A link that leaves the app. */
const OUT = { target: '_blank', rel: 'noopener noreferrer' };
/** Runs that are one plain tag: [element, class]. */
const TAGS = { b: ['strong'], i: ['em'], u: ['u', 'ans-u'], small: ['small'], big: ['span', 'ans-h2'], sr: ['span', 'sr-only'], lead: ['span', 'ans-lead'] };

/** Where a link glyph leads, for a screen reader: two may stand side by side. A topic, a study and a page of the site are
 *  named by their id or address ("The State of the Dead and The Fate of the Wicked: …"). */
function bareName(X) {
  const page = String(X.anchor || (X.url || '').split('/').slice(3).join('/').replace(/^index\.php5?\?title=/, '')).replace(/_/g, ' ');
  return X.title || X.query || page || String(X.id).replace(/-/g, ' ');
}

/**
 * @param {import('../../utils/answers-topic.js').AnsNode[]} nodes
 * @param {number} pi the paragraph
 * @param {string} kb key base
 * @param {string} [place] the verse its Hebrew word is from
 * @returns {any[]}
 */
function renderNodes(nodes, pi, kb, place) {
  return nodes.map((n, j) => {
    if (typeof n === 'string') return place ? quotesKept(n, place) : slashBreaks(n);
    const key = kb + j;
    const kids = n.k ? renderNodes(n.k, pi, key + '.', place) : null;
    const d = n.d || {};
    const tag = TAGS[n.t];
    if (tag) return React.createElement(tag[0], { key, className: tag[1] }, kids);
    if (n.t === 'br') return <br key={key} />;
    // held: a cite or a sign (they alone carry data) and the mark after it, or the word a sign stands behind
    if (n.t === 'hold') return <span key={key} className={'cite-hold' + (/** @type {any} */ (n.k[0]).d ? (n.k[1] && /** @type {any} */ (n.k[1]).t !== 'bare' ? ' has-stop' : '') : ' has-word')}>{kids}</span>;
    if (n.t === 'ext') return <AnsIcon key={key} name="ext" className="ans-ext" />;
    // A cite's and a link's words sit in span.ans-tb, drawn above every target's 14px band (app.css): where two
    // bands overlap (links on adjacent lines, the names of an "Also see:" line) a tap on a link's own words is
    // still that link's. The span wraps the words only: the paragraph's text is unchanged (D3).
    if (n.t === 'cite') return <a key={key} className="wtlb-cite" href="#" aria-haspopup="dialog" data-ans="cite" data-p={pi} data-n={d.n} data-ref={d.ref}><span className="ans-tb">{kids}</span></a>;
    if (n.t === 'sup') return <sup key={key} className="ans-note-ref" role="button" tabIndex={0} aria-haspopup="dialog" data-ans="note" data-p={pi} data-at={d.N.at}>{kids}</sup>;
    const bare = n.t === 'bare';
    const X = (bare ? d.B : d.L) || {};
    const go = X.kind === 'external' && X.url
      ? { href: X.url, ...OUT }
      : { href: '#', 'data-ans': bare ? 'bare' : X.li == null ? 'contents' : 'link', 'data-p': pi, 'data-l': bare ? undefined : X.li, 'data-b': bare ? d.n : undefined };
    // the bare glyph is inline SVG (the CSP blocks data URIs): it adds no text node
    if (bare) return <a key={key} className="ans-bare" aria-label={'Open ' + bareName(X)} {...go}><AnsIcon name="link" className="" /></a>;
    return <a key={key} className="letter-link-ref" {...go}><span className="ans-tb">{kids}</span></a>;
  });
}

/** A centred poem line by line, each a block of its own (app.css .entry-line) as in the Letters and Words To Live By, so that one that
 *  wraps is told from the next. The <br> stays, last in its line: marks, copying and find read the same words and breaks.
 *  @param {import('../../utils/answers-topic.js').AnsNode[]} nodes @param {number} pi */
function renderLines(nodes, pi) {
  /** @type {any[][]} */ const lines = [[]];
  for (const n of nodes) { lines[lines.length - 1].push(n); if (typeof n !== 'string' && n.t === 'br') lines.push([]); }
  return lines.map((l, k) => <span key={k} className="entry-line">{renderNodes(l, pi, 'n' + k + '.')}</span>);
}

/** A video card's inside: the play disc, the site's label, what it opens, ↗. */
const mediaInner = (m) => (
  <>
    <span className="ans-disc" aria-hidden="true"><AnsIcon name="play" /></span>
    <span className="ans-row-body"><span className="ans-row-title">{answersMediaLabel(m)}</span><span className="ans-media-sub">{slashBreaks(answersMediaKindSub(m))}</span></span>
    <AnsIcon name="ext" />
  </>
);

/** A topic row's link words with the title's lead muted ("[Regarding] The Holy Spirit"); no new text. */
function leadLinkNodes(nodes, title) {
  const { lead } = answersLeadSplit(title);
  const a = lead ? nodes.find((x) => typeof x !== 'string' && x.t === 'a') : null;
  const k = a && typeof a !== 'string' ? a.k : null;
  if (k && typeof k[0] === 'string' && k[0].startsWith(lead + ' ')) k.splice(0, 1, { t: 'lead', k: [lead] }, k[0].slice(lead.length));
  return nodes;
}

/** The figures a paragraph carries (charts); a tap opens the viewer. */
function Figures({ meta, i }) {
  const figs = ((meta && meta.media) || []).filter((m) => m.kind === 'image' && m.at === i);
  return figs.map((m) => {
    const wh = /** @type {Record<string, number[]>} */ (IMG_WH)[m.src] || [];
    return (
      <figure key={m.src} className="ans-fig" role="button" tabIndex={0} aria-haspopup="dialog" data-ans="fig" data-src={m.src} data-title={m.title}>
        <img src={m.src} alt={m.title + ', a chart'} width={wh[0]} height={wh[1]} />
        <figcaption className="ans-figcap"><AnsIcon name="zoom" />Tap to zoom</figcaption>
      </figure>
    );
  });
}

/** The spaces around a run's words (an also-see row keeps them outside its link). */
function trimRange(raw, from) {
  const chars = answersChars(raw).chars.filter((c) => c.r >= from);
  let a = 0, b = chars.length;
  while (a < b && chars[a].c.trim() === '') a++;
  while (b > a && chars[b - 1].c.trim() === '') b--;
  const text = (x, y) => chars.slice(x, y).map((c) => (c.c === '\n' ? '' : c.c)).join('');
  return { lead: text(0, a), from: a < chars.length ? chars[a].r : String(raw).length, to: b > a ? chars[b - 1].r + 1 : from, tail: text(b, chars.length) };
}

/**
 * One keyed paragraph, decorated as its plan says (answersParaPlan). Memoised: a landing's pulse
 * (on, then off 4 s later) re-renders the one paragraph it names, not every paragraph's plan.
 */
const Para = React.memo(/**
 * @param {{ entry: any, meta: any, metaAll: any, byId: Map<string, any>, i: number, landed: boolean, first: boolean,
 *   secIdx: number | null }} props
 */ function Para({ entry, meta, metaAll, byId, i, landed, first, secIdx }) {
  const p = entry.paragraphs[i] || {};
  const raw = String(p.text || '');
  const plan = answersParaPlan(entry, meta, i);
  const pm = answersParaMeta(meta, i);
  const hl = { 'data-hl-key': wtlbHlKey(entry.id, blockId(p, i)), 'data-hl-dom': true };
  const pulse = landed ? ' pulse' : '';
  const nodes = (o) => renderNodes(answersInline(raw, pm, o), i, 'n', verseNamed(raw));
  const S = (c) => <StaticSubtree>{c}</StaticSubtree>;
  switch (plan.kind) {
    case 'src': {
      const w = plan.wording, site = plan.site;
      const named = site || plan;
      return (
        <p className={'letter-para ans-src' + pulse} {...hl}>{S(
          <a href="#" data-ans="src" data-p={i} aria-label={w + ' ' + named.title + (named.collection ? ', ' + named.collection : '') + '. Opens the letter.'}>
            {/* the site's fuller name is drawn beside the stored title, which stays in the text (a mark's offsets count it) */}
            <span className="sr-only">~ [From </span><span className="ans-src-t" data-w={w}>{site ? <span className="ans-src-s" data-w={site.title}><span className="sr-only">{plan.title}</span></span> : plan.title}</span>
            <span className="sr-only"> ~ </span><span className={named.collection ? 'ans-src-c' : 'sr-only'}>{plan.collection}</span><span className="sr-only">]</span><Chev />
          </a>)}
        </p>
      );
    }
    case 'src-ns': {
      const a = plan.attr;
      const body = nodes({ noLinks: true });
      return (
        <p className={'letter-para ans-src' + pulse} {...hl}>{S(
          a.inApp ? <a href="#" data-ans="srcns" data-p={i}>{body}<Chev /></a>
            : a.url ? <a href={a.url} {...OUT}>{body}<AnsIcon name="ext" className="ans-ext" /></a>
              : <span>{body}</span>)}
        </p>
      );
    }
    case 'orn':
      return <p className={'letter-para ans-orn' + (plan.minor ? ' is-minor' : '') + pulse} aria-hidden="true" {...hl}>{S(nodes({}))}</p>;
    case 'sh': {
      const H = plan.section.level === 2 ? 'h3' : 'h2';
      return (
        <>
          <H className={'letter-para ans-sh' + (plan.section.level === 2 ? ' is-h3' : '') + (first ? ' is-first' : '') + pulse}
            id={plan.section.anchor} tabIndex={-1} data-ans-sec={secIdx == null ? undefined : secIdx} {...hl}>{S(nodes({}))}</H>
          <Figures meta={meta} i={i} />
        </>
      );
    }
    case 'metarow':
      return <p className={'letter-para ans-metarow' + pulse} {...hl}>{S(nodes({}))}</p>;
    case 'alsosee': {
      const r = trimRange(raw, plan.restAt);
      const lead = <><span className="sr-only">• </span><span className="ans-lead"><em>{plan.lead}</em></span>{r.lead}</>;
      const real = pm ? pm.links.filter((l) => l.kind !== 'contents') : [];
      // several names ("A"; "B"; "C"): each its own inline link, as in running text; the line is not one target
      if (real.length > 1) {
        return <p className={'letter-para ans-alsosee is-multi' + pulse} {...hl}>{S(<>{lead}<span>{renderNodes(answersInline(raw, pm, { from: r.from, to: r.to }), i, 'a')}</span>{r.tail}</>)}</p>;
      }
      // one name: the whole row is its link (an external one opens in the browser, ↗)
      const L = real[0];
      const ext = !!(L && L.kind === 'external' && L.url);
      const go = ext ? { href: L.url, ...OUT }
        : L ? { href: '#', 'data-ans': 'link', 'data-p': i, 'data-l': pm.links.indexOf(L) } : { href: '#', 'data-ans': 'alsosee', 'data-p': i };
      return (
        <p className={'letter-para ans-alsosee' + pulse} {...hl}>{S(<>
          {lead}
          <a className="letter-link-ref ans-alsosee-a" {...go}>{renderNodes(answersInline(raw, null, { from: r.from, to: r.to }), i, 'a')}</a>
          {r.tail}{ext ? <AnsIcon name="ext" className="ans-ico ans-chev" /> : <Chev />}
        </>)}</p>
      );
    }
    case 'fd':
      return (
        <p className={'letter-para ans-fd' + pulse} {...hl}>{S(answersFdLines(raw).map((ln, k) => {
          if (ln.kind === 'truth') {
            // a line whose link leaves the app (a PDF, the TVOT main page) is a real link to it, ↗
            const L = pm && pm.links.find((l) => l.at >= ln.from && l.at < ln.to);
            const ext = !!(L && L.kind === 'external' && L.url);
            const go = ext ? { href: L.url, ...OUT } : { href: '#', 'data-ans': 'fdtruth', 'data-p': i, 'data-from': ln.from, 'data-to': ln.to };
            return (
              <a key={k} className="ans-fd-truth" {...go}>
                <strong className="ans-lead">{ln.lead}</strong>{' '}
                <strong>{renderNodes(answersInline(raw, pm, { from: /** @type {number} */ (ln.leadEnd) + 1, to: ln.to - 2, noLinks: true, noBold: true }), i, 't' + k)}</strong>
                {ext ? <AnsIcon name="ext" className="ans-ico ans-chev" /> : <Chev />}
              </a>
            );
          }
          if (ln.kind === 'fd') {
            return <span key={k} className="ans-fd-line"><span className="ans-lead">False Doctrine:</span>{renderNodes(answersInline(raw, pm, { from: ln.leadEnd, to: ln.to }), i, 'f' + k)}</span>;
          }
          return <span key={k} className="ans-fd-line">{renderNodes(answersInline(raw, pm, { from: ln.from, to: ln.to }), i, 'l' + k)}</span>;
        }))}</p>
      );
    case 'media': {
      // The site embeds this video; the page links to it (no embeds, no remote thumbnails).
      const m = plan.media;
      return (
        <a className={'letter-para ans-media' + pulse} href={m.url} {...OUT} {...hl}>{S(mediaInner(m))}</a>
      );
    }
    case 'linkrow':
      return (
        <p className={'letter-para ans-linkrow' + pulse} data-sub={plan.sub || undefined} {...hl}>{S(<>
          <span className="ans-disc" aria-hidden="true"><AnsIcon name={plan.icon} /></span>
          <span className="ans-linkrow-t"><span className="sr-only">{plan.sr}</span>{plan.title
            ? <a className="letter-link-ref" href="#" data-ans="contents" data-p={i}><span className="ans-tb">{plan.title}</span></a>
            : nodes({ from: plan.from, noExt: true, wrapLink: plan.L.kind === 'contents' ? { kind: 'contents' } : null })}</span>
          {plan.ext ? <AnsIcon name="ext" /> : <Chev />}
        </>)}</p>
      );
    case 'bulletlink': {
      const L = plan.L;
      const target = L.kind === 'topic' && !L.anchor ? byId.get(L.id) : null;
      let ns = answersInline(raw, pm, { from: plan.from, noExt: true });
      if (target) ns = leadLinkNodes(ns, target.title);
      return (
        <p className={'letter-para ans-linkrow is-plain' + (plan.card ? ' is-card' : '') + pulse} data-sub={answersLinkSub(L, byId, metaAll) || undefined} {...hl}>{S(<>
          <span className="ans-linkrow-t"><span className="sr-only">{plan.sr}</span>{renderNodes(ns, i, 'b')}</span>
          {L.kind === 'external' ? <AnsIcon name="ext" /> : <Chev />}
        </>)}</p>
      );
    }
    default: {
      const poem = p.align === 'center' && raw.indexOf('\n') >= 0;
      const al = p.align === 'center' ? ' is-center' + (poem ? ' letter-poetry' : '') : p.align === 'justify' ? ' is-justify' : p.align === 'right' ? ' is-right' : '';
      const ind = pm && pm.marks && pm.marks.indent ? /** @type {any} */ ({ '--in': pm.marks.indent }) : undefined;   // set in on the site (app.css .is-in)
      // A closing with more of the passage after it (not its "~ [From ...]" line): clear space (mw-close).
      const mid = i + 1 < entry.paragraphs.length && endsOnClosing(raw) && answersParaPlan(entry, meta, i + 1).kind === 'p' ? ' letter-closing-mid' : '';
      return (
        <>
          <p className={'letter-para' + al + mid + (ind ? ' is-in' : '') + pulse} style={ind} {...hl}>{S(plan.headEnd
            ? <><span className="ans-metarow">{nodes({ to: plan.headEnd })}</span>{nodes({ from: plan.headEnd + 2 })}</> : poem ? renderLines(answersInline(raw, pm), i) : nodes({}))}</p>
          <Figures meta={meta} i={i} />
        </>
      );
    }
  }
});

/** Whether paragraph i closes a passage (a source line, an ornament, a heading): the next one starts one. */
function closesPassage(entry, meta, i) {
  const k = answersParaPlan(entry, meta, i).kind;
  return k === 'src' || k === 'src-ns' || k === 'orn' || k === 'sh';
}

/* ── Hero (f07, f11) ──────────────────────────────────────────────── */

/**
 * @param {{ entry: any, entries: any[] | null, meta: any, pending: boolean, heroRef: any, onEyebrow: (shelf: any) => void,
 *   onContents: () => void, h1: any, rows?: any[], onSection?: (k: number) => void }} props
 */
function Hero({ entry, entries, meta, pending, heroRef, onEyebrow, onContents, h1 }) {
  const eb = entries ? answersEyebrow(entries, entry) : null;
  const n = meta ? answersTopSections(meta).length : 0;
  const line = meta ? answersHeroMeta(entry, meta) : '';
  return (
    <>
      <header className="ans-hero" ref={heroRef}>
        {eb ? <HeroPlace onOpen={eb.shelf ? () => onEyebrow(eb.shelf) : null}>{eb.text}</HeroPlace> : null}
        {h1 || <h1 className={'ans-display' + (answersLongTitle(entry) ? ' is-long' : '')}>{entry.title}</h1>}
        {/* no line once the sidecars are in without this topic's row, or could not load. 0125 D: one quiet line,
            "22 min · 7 parts", that opens the parts (the row of part chips is gone; the bar's parts button stays). */}
        {meta ? (n >= 2
          ? <button type="button" className="ans-meta ans-contents-line" aria-haspopup="dialog" onClick={onContents}>{line}<span className="ans-sep">{SEP}</span><span className="ans-more">Contents</span><Chev dir="down" /></button>
          : <p className="ans-meta">{line}</p>) : pending ? <p className="ans-meta"><em>Loading the contents…</em></p> : null}
      </header>
    </>
  );
}

/* ── The page ──────────────────────────────────────────────────────── */

const FOLD_KEY = 'vot-answers-fold';
/** A folded topic's open sections, or null when it is not folded (1: folded before they were kept). @returns {Set<number> | null} */
function readFold(id) {
  try { const v = JSON.parse(localStorage.getItem(FOLD_KEY) || '{}')[id]; return v ? new Set(Array.isArray(v) ? v : []) : null; } catch (_e) { return null; }
}
function writeFold(id, /** @type {Set<number> | null} */ open) {
  try {
    const all = JSON.parse(localStorage.getItem(FOLD_KEY) || '{}');
    if (open) all[id] = [...open]; else delete all[id];
    localStorage.setItem(FOLD_KEY, JSON.stringify(all));
  } catch (_e) { /* private mode: not kept */ }
}
const NONE_OPEN = /** @type {Set<number>} */ (new Set());

/**
 * @typedef {object} AnswersTopicActions
 * @property {(ref: string, note: any) => void} cite      open the scripture sheet (note: the refMeta row, or null)
 * @property {(index: number, opts?: { pulse?: boolean, el?: HTMLElement | null }) => void} jump
 * @property {(index: number) => void} source             a source chip: open its letter on the passage
 * @property {(target: { collection: string, letterTitle: string }) => void} letter
 */

/**
 * @param {{ entry: any, entries: any[] | null, meta: any, metaAll: any, metaFailed?: boolean, site: any, ready: boolean, inert?: boolean,
 *   ts2: boolean, landedPara: number, mainRef: any,
 *   act: AnswersTopicActions, nav: any, journal?: any }} props
 *   journal: his entries about the topic (JournalHere), under its text
 *   nav, the route's hand-offs: { openTopic(id, anchor), openGroup(key), openLanding(), openStudy(id, url),
 *   searchLibrary(q), goToRef(ref) }
 */
export function AnswersTopic({ entry, entries, meta, metaAll, metaFailed, site, ready, inert, ts2, landedPara, mainRef, act, nav, journal = null }) {
  const heroRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const [sheet, setSheet] = React.useState(/** @type {any} */ (null));
  const [cur, setCur] = React.useState(0);
  const [shown, setShown] = React.useState(false);
  // null: every section stands open; else the ones he opened in the folded page, kept with it: Back from a letter closed
  // the section he had been reading, and the place he left with it.
  const [fold, putFold] = React.useState(() => readFold(entry.id));
  const foldOn = !!fold, openSecs = fold || NONE_OPEN;
  const barRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const railBarRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const pinRef = React.useRef(0);
  const landRef = React.useRef(0);   // until when the page is on the app's own way to a landing (`vot:landing`), as MiniTitleBand has it
  const landedRef = React.useRef(-1);   // the paragraph it led to
  const ledRef = React.useRef(/** @type {Element | null} */ (null));   // and that paragraph as it was drawn then
  // The two-frame wait landAfterClose takes: cancelled if the topic unmounts first, so no
  // jump or state update lands after it (leak hunt 2026-11-01).
  const landFrameRef = React.useRef(0);
  React.useEffect(() => () => { if (landFrameRef.current) cancelAnimationFrame(landFrameRef.current); }, []);
  const sheetRef = React.useRef(sheet);
  sheetRef.current = sheet;
  const [layoutEl, setLayoutEl] = React.useState(/** @type {Element | null} */ (null));
  const runRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const underRef = React.useRef(false);   // the running head hangs under the bar (a phone), not in it
  const runNameRef = React.useRef(/** @type {HTMLElement | null} */ (null));   // the running head's visible name (fitted below)

  React.useEffect(() => { setSheet(null); setCur(0); setShown(false); putFold(readFold(entry.id)); }, [entry.id]);

  const byId = React.useMemo(() => {
    const m = new Map();
    for (const e of entries || []) m.set(e.id, e);
    return m;
  }, [entries]);
  const rows = React.useMemo(() => (meta ? answersTocRows(entry, meta) : []), [entry, meta]);
  const counted = rows.filter((r) => !r.trumpet);
  const foldable = answersFoldable(meta);
  const folded = foldOn && foldable;
  const main = entry.id === ANSWERS_MAIN_PAGE_ID;
  const tcRow = rows.find((r) => r.trumpet);
  const tcAt = tcRow ? tcRow.at : entry.paragraphs.length;

  // X-hidden 69 (WA6): "Share as a card" in the topic's ⋯ menu, beside "Find in this topic" when that is there.
  // The card holds the passage the reader is in: from the section on view on, the first passage whose words fit a card
  // whole, else its first paragraph that does (a card holds 80 words), else that passage as it is (the sheet then
  // asks for a shorter one); its words as the page shows them, its source and date its own (answersCardFor).
  // Other words go through the selection's card door.
  const cardRef = React.useRef(() => {});
  cardRef.current = () => {
    const item = answersIndexOf(entries || [entry]).find((t) => t.entry === entry);
    const all = item ? item.passages.filter((x) => x.paras.length) : [];
    const from = rows[cur] ? rows[cur].at : 0;
    const at = all.findIndex((x) => x.paras[x.paras.length - 1].index >= from);
    const ps = at > 0 ? all.slice(at).concat(all.slice(0, at)) : all;
    if (!ps.length) return;
    const shownOf = (/** @type {any} */ q) => answersShownText(afterDateHead(entry.paragraphs[q.index].text));
    const text = (/** @type {any[]} */ qs) => qs.map(shownOf).join('\n');
    const fits = (/** @type {string} */ w) => { const n = answersCardWords(w); return n > 0 && n <= ANSWERS_CARD_MAX_WORDS; };
    // FA: the card starts at the passage's first real sentence, past its header lines ("Words To Live By / The Word
    // of Truth", a dated head, an ornament): a line with no sentence end in it is a header
    const real = (/** @type {any} */ q) => { const t = shownOf(q); return !!t && t !== '✦' && !answersLinkOnly(t) && /[.!?…]/.test(t); };
    const body = (/** @type {any[]} */ qs) => { const i = qs.findIndex(real); return i > 0 ? qs.slice(i) : qs; };
    let pick = null;
    for (const p of ps) { const b = body(p.paras); if (fits(text(b))) { pick = b; break; } }
    if (!pick) for (const p of ps) { const q = p.paras.find((x) => real(x) && fits(text([x]))); if (q) { pick = [q]; break; } }
    if (!pick) pick = body(ps[0].paras);
    setSheet({ kind: 'card', card: answersCardFor(entry, item, pick[0].index, text(pick), meta && meta.sections) });
  };
  const cardMenu = React.useMemo(() => (inert || !ready ? null
    : [{ key: 'answers-card', label: 'Share as a card', icon: /** @type {'share'} */ ('share'), onSelect: () => cardRef.current() }]), [inert, ready]);
  usePageMenu(cardMenu);

  // Fold on or off moves every paragraph into or out of its section's div.ans-fold, so React mounts
  // them anew and the marks painted inside them go with the old ones: say so, and the pass re-paints.
  const foldedRef = React.useRef(folded);
  React.useEffect(() => {
    if (foldedRef.current === folded) return;
    foldedRef.current = folded;
    if (!inert && ready) markedWordsDrawn();
  }, [folded, inert, ready]);

  // The running head hangs over the page from its layout, as soon as the text is there: a landing measures the page by it (Safari: a link landed first, behind it).
  React.useLayoutEffect(() => {
    if (!inert && ready && mainRef.current) setLayoutEl(mainRef.current.closest('.screen-layout'));
  }, [entry.id, ready, inert, mainRef]);

  /* The running head: shown once the hero has gone; its section and bar follow the page. Under the bar it covers a line or
     two of the page, so there it steps aside while the page is read down, as the letters' own band does (MiniTitleBand). */
  React.useEffect(() => {
    if (inert || !ready) return undefined;
    const root = mainRef.current;
    const sc = root && root.closest('.screen-scroll');
    if (!sc) return undefined;
    let heroVis = true, raf = 0;
    let at = sc.scrollTop, tall = sc.scrollHeight, down = 0, back = 0, reading = false;   // how far the page has moved each way, as MiniTitleBand counts it
    const head = () => setShown(!heroVis && !(reading && underRef.current));
    const placed = () => { at = sc.scrollTop; tall = sc.scrollHeight; down = back = 0; reading = false; };
    const paraAt = (/** @type {Element | null | undefined} */ p) => {
      const key = p && p.getAttribute('data-hl-key');
      return key ? entry.paragraphs.findIndex((/** @type {any} */ q, /** @type {number} */ i) => wtlbHlKey(entry.id, blockId(q, i)) === key) : -1;
    };
    const land = (/** @type {any} */ e) => {
      landRef.current = Date.now() + 900; placed();
      ledRef.current = e.detail && e.detail.closest('[data-hl-key]');
      landedRef.current = paraAt(ledRef.current);
      ReactDOM.flushSync(() => unfoldFor(landedRef.current));   // before the page is measured and moved
    };
    const hand = () => { landRef.current = 0; };
    const IO = typeof IntersectionObserver !== 'undefined' ? IntersectionObserver : null;
    const io1 = IO && heroRef.current ? new IO((es) => {
      for (const e of es) heroVis = e.isIntersecting;
      if (!sheetRef.current && pinRef.current <= Date.now()) head();
    }) : null;
    if (io1 && heroRef.current) io1.observe(heroRef.current);
    // The current section: the last heading whose top has reached the head's lower edge (48 under the
    // scroller's top), or a heading's height below it: a heading just under the head names its section. The headings' places are read once and again when the column changes size, so a
    // jump of any length names the right section (an observer only hears the headings it crossed).
    const heads = Array.from(root.querySelectorAll('[data-ans-sec]'));
    /** @type {{ k: number, y: number }[] | null} */
    let tops = null;
    const RO = typeof ResizeObserver !== 'undefined' ? ResizeObserver : null;
    const ro = RO ? new RO(() => { tops = null; }) : null;
    if (ro) ro.observe(root);
    const section = (st) => {
      if (!tops) {
        const base = sc.getBoundingClientRect().top - sc.scrollTop;
        tops = heads.map((h) => ({ k: Number(h.getAttribute('data-ans-sec')), y: h.getBoundingClientRect().top - base }));
      }
      let c = 0;
      for (const x of tops) if (x.y < st + 88 && x.k > c) c = x.k;
      setCur(c);
    };
    section(sc.scrollTop);
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const st = sc.scrollTop;
        const max = sc.scrollHeight - sc.clientHeight;
        const pct = (max > 0 ? Math.min(100, Math.max(0, (st / max) * 100)) : 0).toFixed(1) + '%';
        if (barRef.current) barRef.current.style.width = pct;
        if (railBarRef.current) railBarRef.current.style.width = pct;
        section(st);
        if (sheetRef.current || pinRef.current > Date.now()) { placed(); return; }   // a jump is not reading
        if (landRef.current > Date.now()) { landRef.current = Date.now() + LANDED; placed(); head(); return; }   // nor is a landing
        if (foldOn && !meta) {   // the details, once here, fold the page: round what he reads
          const top = sc.getBoundingClientRect().top;
          landedRef.current = paraAt([...sc.querySelectorAll(BLOCKS)].find((p) => p.getBoundingClientRect().bottom > top));
        }
        const by = st - at, grew = sc.scrollHeight !== tall;
        at = st; tall = sc.scrollHeight;
        if (by && !grew) {
          if (by > 0) { down += by; if (down > READ_DOWN) { back = 0; reading = true; } }
          else { down = 0; back -= by; if (back > LOOK_BACK * sc.clientHeight) reading = false; }
        }
        // WA1 (a-topic2): it names the section whenever the hero is out of view
        head();
      });
    };
    sc.addEventListener('scroll', onScroll, { passive: true });
    sc.addEventListener('vot:placed', placed);
    sc.addEventListener('vot:landing', land);
    const noHand = hearAll(sc, HAND_DOWN, hand, false);
    return () => {
      sc.removeEventListener('scroll', onScroll);
      sc.removeEventListener('vot:placed', placed);
      sc.removeEventListener('vot:landing', land);
      noHand();
      if (raf) cancelAnimationFrame(raf);
      if (io1) io1.disconnect();
      if (ro) ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mainRef is a stable ref; the body's shape (meta, fold) re-observes
  }, [entry.id, ready, inert, meta, folded, openSecs]);

  // The line he reads stays where it is; where its section folds away, the section's name stands there, under the head.
  const setFold = (/** @type {boolean} */ on) => {
    const now = on ? new Set() : null, root = mainRef.current, sc = root && root.closest('.screen-scroll');
    const top = sc ? sc.getBoundingClientRect().top : 0;
    const name = () => root.querySelector('[data-ans-sec="' + cur + '"]');
    // in a section: its name has reached the head (as `section` above counts it), the end of the text has not
    const goes = on && !!sc && !!rows[cur] && !rows[cur].trumpet && !!name() && name().getBoundingClientRect().top < top + 88
      && root.querySelector('.ans-reading').getBoundingClientRect().bottom > top;
    landedRef.current = -1;
    writeFold(entry.id, now);
    keepReadersLine(() => ReactDOM.flushSync(() => putFold(now)));
    if (!goes) return;
    name().style.scrollMarginTop = (answersHeadCover() + 8) + 'px';
    name().scrollIntoView({ behavior: 'instant', block: 'start' });
  };
  const toggleSec = (/** @type {number} */ k, /** @type {boolean} */ on) => putFold((was) => {
    const now = new Set(was);
    if (on) now.add(k); else now.delete(k);
    writeFold(entry.id, now);
    return now;
  });
  /** Fold: open the section an index sits in before anything lands there. */
  const unfoldFor = (/** @type {number} */ at) => {
    if (!folded || at < 0) return;
    let k = -1;
    rows.forEach((r, j) => { if (r.at <= at) k = j; });
    if (k >= 0 && !openSecs.has(k)) toggleSec(k, true);
  };
  // a saved mark, a shared passage or a link to a section lands in it as well: folded away, the page stayed at its top
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once a landing (the sidecar may fold the page after it); he can close the section again
  React.useLayoutEffect(() => { unfoldFor(landedPara); }, [landedPara, folded]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the same, for a landing by a paragraph's key
  React.useLayoutEffect(() => { unfoldFor(landedRef.current); }, [folded]);
  // The details, and the Fold switch, draw the text anew: the line beside those words stays with them.
  React.useLayoutEffect(() => {
    const was = ledRef.current, root = mainRef.current;
    if (!was || !root || was.isConnected) return;
    ledRef.current = [...root.querySelectorAll('[data-hl-key]')].find((p) => p.getAttribute('data-hl-key') === was.getAttribute('data-hl-key')) || null;
    markAgain(was, ledRef.current);
  }, [meta, folded, mainRef]);
  /** After the sheet has closed (and given focus back without scrolling): land under the head. */
  const landAfterClose = (/** @type {() => void} */ go) => {
    setSheet(null);
    if (landFrameRef.current) cancelAnimationFrame(landFrameRef.current);
    landFrameRef.current = requestAnimationFrame(() => {
      landFrameRef.current = requestAnimationFrame(() => { landFrameRef.current = 0; pinRef.current = Date.now() + 900; setShown(true); go(); });
    });
  };
  const jumpRow = (/** @type {number} */ k) => {
    const r = rows[k];
    if (!r) { setSheet(null); return; }
    unfoldFor(r.at);
    landAfterClose(() => {
      const root = mainRef.current;
      act.jump(r.at, { pulse: false, el: root && /** @type {HTMLElement | null} */ (root.querySelector('[data-ans-sec="' + k + '"]')) });
    });
  };
  const jumpExcerpt = (/** @type {number} */ srcAt) => {
    let i = srcAt - 1;
    while (i > 0 && !closesPassage(entry, meta, i - 1)) i--;
    const at = Math.max(0, i);
    unfoldFor(at);
    landAfterClose(() => act.jump(at, { pulse: true }));
  };

  const openShelf = (shelf) => {
    if (!shelf) return;
    if (shelf.kind === 'commandment') setSheet({ kind: 'cmd', shelf });
    else if (shelf.kind === 'other') nav.openGroup('other');
    else if (shelf.kind === 'tstl') nav.openGroup(String(shelf.num));
  };

  /** A sidecar link, in the app where it can be. */
  const openLink = (L) => {
    if (!L) return;
    if (L.kind === 'topic') {
      const own = L.id === entry.id, k = own && L.anchor ? rows.findIndex((r) => r.anchor === L.anchor) : -1;
      if (k >= 0) jumpRow(k);
      // a sign on the page's own name leads to its top, as on the website: it opened the page over itself, and nothing moved
      else if (own) act.jump(0, { pulse: false, el: heroRef.current });
      else nav.openTopic(L.id, L.anchor || null);
    } else if (L.kind === 'letter') {
      // the site's #:~:text= lands its letter on those words (G11): the letter marks and shows them
      const excerpt = answersFragmentStart(L.url);
      act.letter({ collection: L.collection, letterTitle: L.title, ...(excerpt ? { excerpt } : {}) });
    } else if (L.kind === 'study') nav.openStudy(L.id, L.url, L.anchor);
    else if (L.kind === 'search') nav.searchLibrary(L.query);
    else if (L.kind === 'scripture') act.cite(L.ref, null);
    else if (L.kind === 'contents') nav.openLanding();
    else if (L.kind === 'external' && L.url) window.open(L.url, '_blank', 'noopener');
  };
  const refNote = (pi, n) => (((meta && meta.refMeta) || {})[String(pi)] || []).find((x) => x.i === n - 1) || null;

  /** One handler for every tap in the frozen paragraphs (and the note sheet's words). */
  const onTap = (/** @type {any} */ e, /** @type {number | null} */ notePara) => {
    const el = e.target && e.target.closest ? e.target.closest('[data-ans]') : null;
    if (!el) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    const kind = el.getAttribute('data-ans');
    const pi = Number(el.getAttribute('data-p'));
    const pm = answersParaMeta(meta, pi);
    e.preventDefault();
    if (kind === 'cite') {
      if (notePara != null) setSheet(null);
      act.cite(el.getAttribute('data-ref'), refNote(pi, Number(el.getAttribute('data-n'))));
    } else if (kind === 'link') openLink(pm && pm.links[Number(el.getAttribute('data-l'))]);
    else if (kind === 'contents') nav.openLanding();
    else if (kind === 'bare') openLink(pm && pm.bare[Number(el.getAttribute('data-b'))]);
    else if (kind === 'alsosee') {
      // the plain render's row (no sidecar yet): it is one link's target only when the line has one
      const ls = pm ? pm.links.filter((l) => l.kind !== 'contents') : [];
      if (ls.length === 1) openLink(ls[0]);
    }
    else if (kind === 'fdtruth') {
      const from = Number(el.getAttribute('data-from')), to = Number(el.getAttribute('data-to'));
      openLink(pm && pm.links.find((l) => l.at >= from && l.at < to));
    } else if (kind === 'note') {
      const N = ((pm && pm.notes) || []).find((x) => String(x.at) === el.getAttribute('data-at'));
      if (N) setSheet((s) => ({ kind: 'note', N, back: notePara != null && s && s.kind === 'note' ? s : null }));
    } else if (kind === 'src') act.source(pi);
    else if (kind === 'srcns') {
      const a = meta && meta.attr && meta.attr[String(pi)];
      if (a && a.inApp) act.letter({ collection: a.inApp.collection, letterTitle: a.inApp.title });
    } else if (kind === 'fig') setSheet({ kind: 'chart', chart: { src: el.getAttribute('data-src'), title: el.getAttribute('data-title') }, from: el });
  };

  /* The body: plain first, decorated once the sidecar is in. Memoised: the head's state never re-renders it. */
  const body = React.useMemo(() => {
    if (!ready) return null;
    const ps = entry.paragraphs;
    const start = main ? 1 : 0;
    const end = Math.min(tcAt, ps.length);
    const secAt = new Map(rows.map((r, k) => [r.at, k]));
    // 0125 D: the parts (top sections, the Trumpet Call aside) by the paragraph each starts at
    const parts = rows.map((r, k) => ({ r, k })).filter((x) => x.r.level === 1 && !x.r.trumpet);
    const partAt = new Map(parts.map((x, p) => [x.r.at, p]));
    const synth = new Map(((meta && meta.sections) || []).filter((s) => s.synthetic).map((s) => [s.at, s]));
    const metaKey = meta ? ':m' : ':p';
    /** @type {any[]} */
    const out = [];
    /** @type {{ k: number, items: any[] } | null} */
    let group = null;
    const flush = () => {
      if (!group) return;
      const g = group;
      // hidden="until-found": the browser's find opens it (beforematch); React knows only boolean hidden
      out.push(
        <div key={entry.id + ':fold' + g.k} className="ans-fold" ref={(el) => {
          if (!el) return;
          if (openSecs.has(g.k)) el.removeAttribute('hidden'); else el.setAttribute('hidden', 'until-found');
          if (!el.dataset.bm) { el.dataset.bm = '1'; el.addEventListener('beforematch', () => toggleSec(g.k, true)); }
        }}>{g.items}</div>,
      );
      group = null;
    };
    for (let i = start; i < end; i++) {
      const k = secAt.has(i) ? /** @type {number} */ (secAt.get(i)) : null;
      const p = partAt.has(i) ? /** @type {number} */ (partAt.get(i)) : 0;
      if (p > 0) {
        flush();
        // the False Doctrines index's parts are a few lines each: a foot under every one of the 46 was more foot than page
        if (entry.id !== ANSWERS_FD_INDEX_ID) out.push(<p key={'pf' + i} className="ans-part-foot">{'Part ' + p + ' of ' + parts.length + SEP + parts[p - 1].r.title}</p>);
      }
      if (k != null && folded) flush();
      const s = synth.get(i);
      const first = i === start;
      const head = s ? <h2 key={'syn' + i} className={'ans-sh' + (first ? ' is-first' : '')} id={s.anchor} tabIndex={-1} data-ans-sec={k == null ? undefined : k}>{s.title}</h2> : null;
      const para = (
        <Para key={entry.id + ':' + i + metaKey} entry={entry} meta={meta} metaAll={metaAll} byId={byId} i={i}
          landed={landedPara === i} first={first && !s} secIdx={s ? null : k} />
      );
      if (folded && k != null) {
        const r = rows[k];
        const btn = <FoldBtn key={'fb' + k} n={r.ex.length} open={openSecs.has(k)} onClick={() => toggleSec(k, !openSecs.has(k))} />;
        if (s) { out.push(head, btn); group = { k, items: [para] }; } else { out.push(para, btn); group = { k, items: [] }; }
        continue;
      }
      const into = group ? group.items : out;
      if (head) into.push(head);
      into.push(para);
    }
    flush();
    // text-plain D12 (Corbin 2026-11-26: "Go and do the star"): no ✦ of the app's own after the last line; the foot's 40px holds the space.
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entry.paragraphs is corpus data; entry.id names it
  }, [entry.id, meta, ready, landedPara, folded, openSecs, rows, byId]);

  const tcBody = React.useMemo(() => {
    if (!ready || tcAt >= entry.paragraphs.length) return null;
    const out = [];
    for (let i = tcAt; i < entry.paragraphs.length; i++) {
      const k = rows.findIndex((r) => r.at === i);
      out.push(<Para key={entry.id + ':' + i + (meta ? ':m' : ':p')} entry={entry} meta={meta} metaAll={metaAll} byId={byId} i={i}
        landed={landedPara === i} first={false} secIdx={k >= 0 ? k : null} />);
    }
    return <div className="ans-reading">{out}</div>;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as the body
  }, [entry.id, meta, ready, landedPara, tcAt, rows, byId]);

  // The Main Page's H1 is its own first paragraph (keyed, C2), drawn at the title's size.
  const h1 = main ? (
    <h1 className={'letter-para ans-display is-long' + (landedPara === 0 ? ' pulse' : '')} id={(rows[0] && rows[0].anchor) || 'Answers_Only_God_Can_Give'} tabIndex={-1}
      data-hl-key={wtlbHlKey(entry.id, blockId(entry.paragraphs[0], 0))} data-hl-dom={true} data-ans-sec={rows.length && rows[0].at === 0 ? 0 : undefined}>
      <StaticSubtree>{renderNodes(answersInline(String(entry.paragraphs[0].text || ''), null, { noBold: true }), 0, 'h')}</StaticSubtree>
    </h1>
  ) : null;

  const curRow = counted.length ? (answersTocRowAt(rows, rows[cur] ? rows[cur].at : 0) || counted[0]) : null;
  const curK = curRow ? rows.indexOf(curRow) : 0;
  const short = answersRunTitle(entry);
  // under two sections the head names the page and shows the bar; it opens nothing
  const btn = counted.length >= 2 && !!curRow;
  const runhead = !inert && layoutEl && ready ? ReactDOM.createPortal(React.createElement(btn ? 'button' : 'div', btn ? {
    type: 'button', className: 'ans-runhead' + (shown ? '' : ' is-hidden'), 'aria-haspopup': 'dialog', ref: runRef,
    'aria-label': 'Contents: ' + short + ', section ' + curRow.num + ' ' + curRow.title, onClick: () => setSheet({ kind: 'contents' }),
  } : { className: 'ans-runhead' + (shown ? '' : ' is-hidden'), ref: runRef },
  <span className="ans-runhead-text">
    {btn ? <span className="ans-runhead-s"><span className="ans-runhead-num">{curRow.num}</span> <span className="ans-runhead-sec" ref={runNameRef} /></span> : null}
    <span className="ans-runhead-t" key={btn ? 't-sec' : 't-name'} ref={btn ? null : runNameRef}>{btn ? short : null}</span>
  </span>,
  btn ? <AnsIcon name="down" /> : null, <span className="ans-runhead-bar" ref={barRef} />), layoutEl) : null;

  /* ANS1: the running head sits in the bar between its own buttons, measured, not assumed (four icons at the right
     was the old guess): its sides are the back button's right edge and the first right-hand button's left edge. On a
     phone, with Home there too, that left room for "Bap…" of Baptism: under 200 px it hangs below the bar instead, the
     page's name over the section's, as the letters and the chapters name themselves (MiniTitleBand). */
  React.useLayoutEffect(() => {
    const rh = runRef.current;
    const nav = layoutEl ? layoutEl.querySelector('.top-nav') : null;
    if (!rh || !layoutEl || !nav) return undefined;
    const fit = () => {
      const box = layoutEl.getBoundingClientRect();
      if (!box.width) return;
      const split = box.left + box.width * 0.4;
      let l = 0, r = box.width;
      for (const b of nav.querySelectorAll('button, a, [role="button"]')) {
        const q = b.getBoundingClientRect();
        if (!q.width || rh.contains(b)) continue;
        if (q.right <= split) l = Math.max(l, q.right - box.left);
        else if (q.left >= split) r = Math.min(r, q.left - box.left);
      }
      underRef.current = r - l < HEAD_ROOM;
      rh.classList.toggle('is-under', underRef.current);
      rh.style.setProperty('--rh-left', Math.round(l + 4) + 'px');
      rh.style.setProperty('--rh-right', Math.round(box.width - r + 4) + 'px');
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [layoutEl, shown, ready, btn]);

  /* ans4: a section name cut by letters read 'Answer…'.
     The visible name (the section, or the page's own name under two sections) goes on one line at 18 px (16 under the bar) when it fits,
     else two lines at 16 px, else at 14 px; past that it ends on a whole word + '…', never inside a word. The button's aria-label keeps
     the whole name. The text is set here, not by React, so the fit owns it. */
  const runName = btn ? curRow.title : short;
  React.useLayoutEffect(() => {
    const rh = runRef.current, el = runNameRef.current;
    if (!rh || !el) return undefined;
    const fitName = () => {
      const box = /** @type {HTMLElement} */ (el.closest('.ans-runhead-s') || el);   // the block that wraps (the name span is inline)
      // (a line's letters reach below its 17 px: by 1 px in Chrome, 2 in Safari, where every long name was cut to 'The…')
      const over = () => box.scrollHeight > box.clientHeight + 6 || box.scrollWidth > box.clientWidth + 1;
      rh.classList.remove('is-two', 'is-small');
      el.textContent = runName;
      if (!over()) return;
      rh.classList.add('is-two');
      if (!over()) return;
      rh.classList.add('is-small');   // 14 px, and a lone word too long for the box may break at a hyphen
      const words = String(runName).split(/\s+/);
      while (over() && words.length > 1) {
        words.pop();
        while (words.length > 1 && /^(a|an|the|of|and|or|to|in|on|for|with|by|is)$/i.test(words[words.length - 1])) words.pop();   // never 'The…'
        el.textContent = words.join(' ').replace(/[\s,;:·–—-]+$/, '') + '…';
      }
    };
    fitName();
    window.addEventListener('resize', fitName);
    return () => window.removeEventListener('resize', fitName);
  }, [layoutEl, shown, ready, btn, runName]);

  const top = meta ? answersTopSections(meta).length : 0;
  const passages = answersPassageCount(entry);
  const sheetMeta = entry.id === ANSWERS_FD_INDEX_ID ? pl(top, 'category') : [pl(top, 'part'), passages ? pl(passages, 'passage') : ''].filter(Boolean).join(SEP);   // intuit-fix #41: 'part', the page's word

  return (
    <div className="ans-page">
      <div className="ans-topic">
        {!inert && rows.length ? (
          <nav className="ans-rail" aria-label="Contents">
            <p className="ans-label">Contents</p>
            {foldable ? <FoldRow on={foldOn} onChange={setFold} /> : null}
            <div className="ans-rail-track"><span className="ans-runhead-bar" ref={railBarRef} /></div>
            <TocRows rows={rows} cur={curK} withEx={false} onSection={jumpRow} onExcerpt={jumpExcerpt} />
          </nav>
        ) : null}
        <div className="ans-topic-main" ref={mainRef} data-copy-key={'wtlb:' + entry.id} data-mark-entry={'wtlb:' + entry.id + ':'}
          data-mark-blocks={entry.paragraphs.length} onClick={(e) => onTap(e, null)} onKeyDown={(e) => onTap(e, null)}>
          <Hero entry={entry} entries={entries} meta={meta} pending={!metaAll && !metaFailed} heroRef={heroRef} onEyebrow={openShelf} onContents={() => setSheet({ kind: 'contents' })} h1={h1} />
          <div className="ans-reading">{body}</div>
          {/* Reading-end sentinel: end of body text, before the foot. */}
          <div className="reading-end" />
          {ready && entries ? (
            <Foot entry={entry} entries={entries} meta={meta} metaAll={metaAll} byId={byId} nav={nav}
              onLetter={act.letter} tc={tcBody} journal={journal} />
          ) : null}
          {ready && site ? (
            <p className="ans-credit">
              From answersonlygodcangive.com<br />{'Copied on ' + answersCopiedOn(site.capturedAt)}<br />{/* intuit-fix #67 */}{site.copyright}
              {entry.siteUrl ? <><br /><a href={entry.siteUrl} {...OUT}>View this page on the site<AnsIcon name="ext" /></a></> : null}
            </p>
          ) : null}
        </div>
      </div>
      {runhead}
      {sheet && sheet.kind === 'contents' ? (
        <AnswersContentsSheet title={entry.title} rows={rows} cur={curK} meta={sheetMeta} foldable={foldable} foldOn={foldOn} ts2={ts2}
          onFold={setFold} onSection={jumpRow} onExcerpt={jumpExcerpt} onClose={() => setSheet(null)} />
      ) : null}
      {sheet && sheet.kind === 'cmd' && entries ? (
        <CommandmentSheet shelf={sheet.shelf} meta={metaAll} tall={ts2} onClose={() => setSheet(null)}
          onStep={(n) => { const c = answersBrowseShelves(entries).commandments.find((x) => x.num === n); if (c) setSheet({ kind: 'cmd', shelf: c }); }}
          onOpenTopic={(id) => { setSheet(null); openLink({ kind: 'topic', id }); }} onGoToRef={nav.goToRef ? (ref) => { setSheet(null); nav.goToRef(ref); } : undefined} />
      ) : null}
      {sheet && sheet.kind === 'card' ? <AnswersCardSheet card={sheet.card} onClose={() => setSheet(null)} /> : null}
      {sheet && sheet.kind === 'chart' ? (
        <ChartViewer chart={sheet.chart} onClose={() => { const f = sheet.from; setSheet(null); if (f && f.focus) f.focus({ preventScroll: true }); }} />
      ) : null}
      {sheet && sheet.kind === 'note' ? (
        <NoteSheet entry={entry} meta={meta} state={sheet} onTap={onTap} onClose={() => setSheet(null)}
          onBack={() => setSheet(sheet.back)} onShow={(at) => landAfterClose(() => act.jump(at, { pulse: true }))} />
      ) : null}
    </div>
  );
}

function FoldBtn({ n, open, onClick }) {
  return (
    <button type="button" className="ui-link ans-textbtn" aria-expanded={open} onClick={onClick}>
      {open ? 'Show fewer' : n ? 'Show ' + pl(n, 'passage') : 'Show section'}<Chev dir={open ? 'up' : 'down'} />
    </button>
  );
}

/**
 * O3: a note's own words (refs live), then "Show in the page ›". A marker inside it replaces the
 * content and adds "‹ Back to note 1" (sheets never stack).
 */
function NoteSheet({ entry, meta, state, onTap, onClose, onBack, onShow }) {
  const N = state.N;
  const raw = String((entry.paragraphs[N.note] && entry.paragraphs[N.note].text) || '');
  const r = answersNoteRange(raw, N.marker);
  const label = answersNoteLabel(N.marker);
  const nodes = answersInline(raw, answersParaMeta(meta, N.note), { from: r.from, to: r.to, noSmall: true });
  return (
    <AnsSheet label={label} onClose={onClose} head={<h2 className="ans-sh-t">{label}</h2>}>
      <div className="ans-note-sheet" onClick={(e) => onTap(e, N.note)} onKeyDown={(e) => onTap(e, N.note)}>
        {state.back ? <button type="button" className="ui-link ans-textbtn ans-note-back" onClick={onBack}><Chev dir="left" />{'Back to ' + answersNoteLabel(state.back.N.marker).toLowerCase()}</button> : null}
        <p className="ans-quote ans-note-text">{renderNodes(nodes, N.note, 's', verseNamed(raw))}</p>
        <button type="button" className="ui-link ans-textbtn" onClick={() => onShow(N.note)}>Show in the page<Chev /></button>
      </div>
    </AnsSheet>
  );
}

/* ── Foot (f09) ─────────────────────────────────────────────────────── */

/** A navigation row with a kicker over its title ("Next in 6. Thus Says The Lord...").
 *  @param {{ kicker?: any, title: any, sub?: any, onClick?: () => void, href?: string }} props */
function KRow({ kicker, title, sub, onClick, href }) {
  const body = (
    <>
      <span className="ans-row-body">
        <span className="ans-row-sub">{kicker}</span>
        <span className="ans-row-title">{title}</span>
        {sub ? <span className="ans-row-sub">{sub}</span> : null}
      </span>
      {href ? <AnsIcon name="ext" /> : <Chev />}
    </>
  );
  if (href) return <a className="ans-row is-2" href={href} {...OUT}>{body}</a>;
  return <button type="button" className="ans-row is-2" onClick={onClick}>{body}</button>;
}

const RELATED_SHOWN = 6;

function Foot({ entry, entries, meta, metaAll, byId, nav, onLetter, tc, journal }) {
  const ends = usePageEnds();
  const [all, setAll] = React.useState(false);
  React.useEffect(() => { setAll(false); }, [entry.id]);
  // In a plan the page is one of the day's: what comes next there ends it, and no door to the rest of Answers stands on it
  // (as over the title, HeroPlace.jsx); a topic opened from it is a side trip, as one from its text is.
  const inPlan = inListNow();
  const goTopic = (/** @type {string} */ id) => (inPlan ? nav.openTopic(id, null) : nav.go(id));
  const topicSub = (id) => {
    const e = byId.get(id);
    if (!e) return null;
    return answersRowSub(e, metaAll && metaAll[id]);
  };
  const topicRow = (id, key) => {
    const e = byId.get(id);
    return e ? <AnsRow key={key} title={<LeadTitle title={e.title} />} sub={topicSub(id)} onClick={() => nav.openTopic(id, null)} /> : null;
  };
  // a section link names its page; a whole topic under the site's name for it gives its size, as every topic; a letter link its collection
  const moreRow = (r, key) => {
    const e = r.id ? byId.get(r.id) : null;
    const sub = e && !r.anchor ? topicSub(r.id) : e ? 'In ' + (r.id === ANSWERS_FD_INDEX_ID ? 'the ' + ANSWERS_FD_INDEX_SHORT : answersShortTitle(e.title)) : ((r.letter && r.letter.collection) || 'Letter');
    const go = () => {
      if (r.id) nav.openTopic(r.id, r.anchor || null);
      else if (r.letter) onLetter({ collection: r.letter.collection, letterTitle: r.letter.title });
    };
    return <AnsRow key={key} title={r.title} sub={sub} onClick={go} />;
  };
  const parts = [];
  for (const part of answersFootOrder(entry, meta)) {
    if (part === 'videos') {
      const v = answersFootMedia(meta);
      if (!v.length) continue;
      parts.push(
        <React.Fragment key="v">
          <div className="ans-sechead"><h2 className="ans-h2">Videos</h2></div>
          {v.map((m) => (
            <a key={m.url} className="ans-media" href={m.url} {...OUT}>
              {mediaInner(m)}
            </a>
          ))}
        </React.Fragment>,
      );
    } else if (part === 'related') {
      const groups = meta && meta.relatedGroups;
      if (groups && groups.length) {
        parts.push(
          <React.Fragment key="r">
            <div className="ans-sechead"><h2 className="ans-h2">Related Topics</h2></div>
            {groups.map((g, gi) => (
              <React.Fragment key={'g' + gi}>
                {g.label ? <h3 className="ans-foot-h3">{g.label}</h3> : null}
                <div className="ans-box">{g.items.map((it, j) => (it.anchor ? moreRow(it, gi + ':' + j) : topicRow(it.id, gi + ':' + j)))}</div>
              </React.Fragment>
            ))}
          </React.Fragment>,
        );
        continue;
      }
      const R = answersRelated(entry, meta).filter((r) => r.more || byId.has(r.id));
      if (!R.length) continue;
      const more = R.length > RELATED_SHOWN + 1;   // one row hidden behind "Show all 7" takes the room of that row
      const vis = more && !all ? R.slice(0, RELATED_SHOWN) : R;
      parts.push(
        <React.Fragment key="r">
          <div className="ans-sechead"><h2 className="ans-h2">Related Topics</h2></div>
          <div className="ans-box">{vis.map((r, k) => (r.more ? moreRow(r, 'm' + k) : topicRow(r.id, 't' + k)))}</div>
          {more ? (
            <button type="button" className="ui-link ans-textbtn" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : 'Show all ' + R.length}<Chev dir={all ? 'up' : 'down'} />
            </button>
          ) : null}
        </React.Fragment>,
      );
    } else if (part === 'nav') {
      const sn = answersSiteNav(entries, entry.id);
      const fd = entry.id === ANSWERS_FD_INDEX_ID;
      const main = entry.id === ANSWERS_MAIN_PAGE_ID;
      const rows = [];
      // WA2 (a-end): "Keep reading", the next topic as a card, then worded Previous topic | All answers
      const step = [];
      // What is before and after the topic is the reading order's, as on every page (the site's own order, topic by topic).
      const topicAt = (/** @type {any} */ end) => (end && end.place.kind === 'letter' && end.place.col === 'answers' && byId.get(end.place.id)) || null;
      const nx = topicAt(ends.next), pv = topicAt(ends.prev), pr = (sn && sn.end && sn.proceed) || null;
      if (nx && !(pr && nx.id === pr.id)) rows.push(<KRow key="n" kicker={'Next' + SEP + answersEyebrow(entries, nx).text} title={<LeadTitle title={nx.title} />} sub={topicSub(nx.id)} onClick={ends.next.onClick} />);
      // in a plan the end of the day may come next, or a letter: its own words, as on the card that ends every other page
      else if (ends.next && !nx) rows.push(<KRow key="n" kicker={ends.next.label} title={ends.next.title} onClick={ends.next.onClick} />);
      if (ends.prev) step.push(<button key="p" type="button" className="ans-tile-btn" aria-label={(pv ? 'Previous topic: ' : 'Previous: ') + ends.prev.title} onClick={ends.prev.onClick}><AnsIcon name="left" />{pv ? 'Previous topic' : 'Previous page'}</button>);
      if (pr) {
        rows.push(
          <div key="e" className="ans-end">
            <h3 className="ans-foot-h3">{sn.end}</h3>
            <KRow kicker="Proceed to:" title={pr.title} onClick={nx && nx.id === pr.id ? ends.next.onClick : () => goTopic(pr.id)} />
          </div>,
        );
      }
      if (sn && sn.ret) rows.push(<KRow key="ret" kicker="Return to:" title="Start here" onClick={() => goTopic(sn.ret)} />);
      const ext = fd && meta && meta.siteNav && meta.siteNav.proceed && meta.siteNav.proceed.kind === 'external' ? meta.siteNav.proceed : null;
      if (ext) rows.push(<KRow key="x" kicker="Proceed to:" title={ext.title} href={ext.url} />);
      const shelf = answersSiteShelfOf(entries, entry.id);
      // every topic, as the button says; the topic's own group is one tap away above its title
      if (shelf && shelf.kind !== 'index' && !main && !inPlan) step.push(<button key="g" type="button" className="ans-tile-btn" onClick={() => nav.openLanding()}><AnsIcon name="list" />All answers</button>);
      if (step.length) rows.push(<div key="st" className="ans-two ans-end-step">{step}</div>);
      if (!main && !fd && !step.length && !inPlan) rows.push(<a key="h" className="ui-link ans-textbtn" href="#" onClick={(e) => { e.preventDefault(); nav.openTopic(ANSWERS_MAIN_PAGE_ID, null); }}>Start here<Chev /></a>);
      parts.push(
        <nav key="nav" className="ans-foot-nav" aria-labelledby={'ans-nav-' + entry.id}>
          <h2 className="ans-foot-k" id={'ans-nav-' + entry.id}>Keep reading</h2>
          {rows}
        </nav>,
      );
    } else if (part === 'tc' && tc) {
      parts.push(<React.Fragment key="tc">{tc}</React.Fragment>);
    }
  }
  return <section className="ans-foot">{journal}{parts}</section>;
}

/** Test seam: the paragraph renderer. */
export const AnswersPara = Para;
