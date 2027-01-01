/* The landing of Answers Only God Can Give: "Start with a question" with its field, a few questions and "Surprise me";
   the reading path (Start here, or Continue); then the site's own sidebar in its order, or A–Z. The Main Page is the
   Start here card, not a row again.
   Two letters typed replace all that with the results by topic, in the order of the main search once its index is ready
   (utils/answers-ranked.js), before that title matches first, then the site's order.
   Query, tab and open sheet are kept with the app's tab, so Back from a topic and a reload find them; entering from
   Home clears them (resetAnswersLanding). `entries` is null until the file is here: the head and the field are drawn at
   once. */

import { ANSWERS_COMMANDMENTS, ANSWERS_MAIN_PAGE_ID, answersShortTitle } from '../../utils/answers-shelves.js';
import { ANSWERS_SIDEBAR, ANSWERS_FD_INDEX_ID, ANSWERS_FD_INDEX_TEXT, answersSiteOrder } from '../../utils/answers-site.js';
import {
  NBSP, SEP, pl, answersCopiedOn, ANSWERS_QUESTIONS, ANSWERS_AZ_KEYS, ANSWERS_TAGLINE, answersSizeWords, answersBrowseShelves,
  answersPlaceOf, answersAZGroups, answersOpenablePool, answersPathState, answersMediaIndex, answersMediaSummary, answersTopSections,
  answersSearchSum, answersSearchSub, answersHitSource, answersSourceWords, answersClosest, answersDomain, answersMinWords, ANSWERS_OTHER_LABEL,
} from '../../utils/answers-browse.js';
import { answersFold, answersIndexOf, answersSearch, answersTitleMatches, answersSnippet, answersPlainText, answersPlainLines } from '../../utils/answers-search.js';
import { answersEngineReady, answersRankedSearch } from '../../utils/answers-ranked.js';
import { readersBible } from '../../data/translations.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';
import { ContentsHero, whole } from '../components/UiParts.jsx';
import { BarAction } from '../components/RootNav.jsx';
import { AnsIcon, AnsRow, Chev, LeadTitle, useAnswersMeta, useAnswersSaved, useAnswersBookmarks, answersLayoutClass } from '../components/AnswersParts.jsx';
import { MoreQuestionsSheet, CommandmentSheet, AboutSheet } from '../sheets/AnswersSheets.jsx';
import { answersSavedSum } from '../../utils/answers-extras.js';
import { answersFromSearch, setAnswersFromSearch } from '../../utils/answers-from-search.js';
import { typedFind } from '../components/FindInUnit.jsx';
import { markStopWords } from './search-model.js';
import { keepView, tabOnScreen, viewOf } from '../../utils/tab-view.js';

/** @typedef {{ kind: 'cmd', n: number } | { kind: 'more' } | { kind: 'about' } | null} AnswersSheetState */

/* What is kept (utils/tab-view.js): the question, A–Z (azFrom: where the page stood when it was entered), the open
   group, a sheet.
   carried: the words Search handed over, or null. byBox: the words the box answered itself, the engine not being ready. */
const PLAIN = { query: '', tab: 'contents', sheet: /** @type {AnswersSheetState} */ (null), all: false, open: /** @type {string | null} */ (null), azFrom: 0, carried: /** @type {string | null} */ (null), byBox: '' };
/** @returns {typeof PLAIN} */
const landing = () => ({ ...PLAIN, ...viewOf('answers-home') });
/** @param {Partial<typeof PLAIN>} patch */
const keepLanding = (patch) => keepView('answers-home', { ...landing(), ...patch });
/** How far down it stood, for Back from a topic, known before the lists are drawn. */
let _scroll = { tab: '', top: 0 };
export function resetAnswersLanding() { keepView('answers-home', null); _scroll = { tab: '', top: 0 }; setAnswersFromSearch(null); }
/** Search's "Or ask" row: opens with the words typed there, and Back returns there. @param {string} q */
export function openAnswersLandingFromSearch(q) {
  resetAnswersLanding();
  setAnswersFromSearch(q || '');
  const carried = answersFromSearch() || '';
  keepLanding({ query: carried, carried });
}
/**
 * A topic's "Search everything" with Search switched off: the landing's own finder with those words. @param {string} q
 */
export function openAnswersLandingWith(q) {
  resetAnswersLanding();
  keepLanding({ query: q || '' });
}

/** Is this setting of Search off? They hold for this box too. */
const isOff = (/** @type {string} */ key) => typeof StateStore !== 'undefined' && StateStore.get().settings?.[key] === false;

/* The last five he went on to open, on this device only; History off keeps none. */
const RECENT_KEY = 'vot-answers-recent';
function readRecent() {
  if (isOff('historyEnabled')) return [];
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 5) : []; } catch (_e) { return []; }
}
function writeRecent(list) {
  try { if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list)); else localStorage.removeItem(RECENT_KEY); } catch (_e) { /* private mode: nothing kept */ }
}
function rememberQuery(q) {
  const t = String(q || '').trim();
  if (t.length < 2 || isOff('historyEnabled')) return;
  writeRecent([t].concat(readRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())).slice(0, 5));
}

/** The sentence the questions finish: in the field when it fits, else the line above them. */
export const ANSWERS_ASK_LEAD = 'What does The Lord say about…';

/** "Search Answers…" when that sentence doesn't fit the field. */
function usePlaceholder(inputRef) {
  const [ph, setPh] = React.useState(ANSWERS_ASK_LEAD);
  React.useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || typeof getComputedStyle !== 'function') return undefined;
    const measure = () => {
      let ctx = null;
      try { ctx = document.createElement('canvas').getContext('2d'); } catch (_e) { ctx = null; }
      if (!ctx) return;
      const cs = getComputedStyle(el);
      // measured in the placeholder's own face
      let ps = null;
      try { ps = getComputedStyle(el, '::placeholder'); } catch (_e) { ps = null; }
      const f = ps && ps.fontFamily ? ps : cs;
      ctx.font = [f.fontStyle || 'normal', f.fontWeight || '400', f.fontSize || cs.fontSize, f.fontFamily || cs.fontFamily].join(' ');
      // the whole box less its two lines: Chrome leaves an input's padding out of clientWidth, Safari does not
      const room = el.offsetWidth - 2 - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
      // at large text on a small phone: only "Search…"
      const ls = parseFloat(f.letterSpacing) || 0;   // 1 px at 30 px text: 15 more px than the canvas says
      if (room > 0) setPh([ANSWERS_ASK_LEAD, 'Search Answers…'].find((t) => ctx.measureText(t).width + ls * t.length <= room) || 'Search…');
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [inputRef]);
  return ph;
}

/**
 * A strip that jumps to a section (A–Z). Its current key only READS the scroll; a tapped one holds while the page
 * travels, until the reader moves it.
 */
function useJumpStrip(rootRef, stripRef, attr, first) {
  const [cur, setCur] = React.useState(first);
  const [atEnd, setAtEnd] = React.useState(false);
  const pin = React.useRef(/** @type {string | null} */ (null));
  React.useEffect(() => {
    const root = rootRef.current;
    const scroller = root && root.closest ? root.closest('.screen-scroll') : null;
    if (!root || !scroller) return undefined;
    let raf = 0;
    const read = () => {
      raf = 0;
      const strip = stripRef.current;
      const line = strip ? strip.getBoundingClientRect().bottom + 2 : 0;
      let now = null;
      for (const s of root.querySelectorAll(`[${attr}]`)) {
        if (s.getBoundingClientRect().top <= line) now = s.getAttribute(attr);
        else break;
      }
      if (pin.current) now = pin.current;
      if (now) setCur(now);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(read); };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    const noHand = hearAll(scroller, HAND_DOWN, () => { pin.current = null; }, false);
    return () => {
      scroller.removeEventListener('scroll', onScroll);
      noHand();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [rootRef, stripRef, attr]);
  // The strip keeps the current key in view by scrolling ITSELF sideways (its own scrollLeft).
  React.useEffect(() => {
    const strip = stripRef.current;
    const key = strip ? strip.querySelector('[aria-current="true"]') : null;
    if (!strip || !key) return;
    const k = /** @type {HTMLElement} */ (key);
    if (k.offsetLeft < strip.scrollLeft || k.offsetLeft + k.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = Math.max(0, k.offsetLeft - strip.clientWidth / 2 + k.offsetWidth / 2);
    }
  }, [cur, stripRef]);
  const onStripScroll = () => {
    const s = stripRef.current;
    if (s) setAtEnd(s.scrollLeft + s.clientWidth >= s.scrollWidth - 2);
  };
  // A key jumps the way a finger would (scrollIntoView, the reader's own sanctioned move).
  const jump = (L) => {
    const el = rootRef.current && rootRef.current.querySelector(`[${attr}="${L}"]`);
    if (!el) return;
    pin.current = L;
    el.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    setCur(L);
  };
  return { cur, atEnd, onStripScroll, jump };
}

/** Every topic by title, under the strip of letters. */
function AZPanel({ entries, meta, onOpenTopic }) {
  const groups = React.useMemo(() => answersAZGroups(entries), [entries]);
  const present = new Set(groups.map((g) => g.letter));
  const rootRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const stripRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const { cur, atEnd, onStripScroll, jump } = useJumpStrip(rootRef, stripRef, 'data-az', groups.length ? groups[0].letter : '#');
  return (
    <div ref={rootRef}>
      <nav className={'ans-az-strip' + (atEnd ? ' is-end' : '')} aria-label="Jump to letter" ref={stripRef} onScroll={onStripScroll}>
        {ANSWERS_AZ_KEYS.map((L) => (
          <button key={L} type="button" className="ans-az-key" disabled={!present.has(L)} aria-current={cur === L ? 'true' : undefined}
            aria-label={L === '#' ? 'Numbers' : undefined} onClick={() => jump(L)}>{L}</button>
        ))}
      </nav>
      {groups.map((g) => (
        <section key={g.letter} data-az={g.letter} aria-labelledby={'ans-az-' + (g.letter === '#' ? 'num' : g.letter)}>
          <div className="ans-az-head">
            <h2 className="ans-az-letter" id={'ans-az-' + (g.letter === '#' ? 'num' : g.letter)}>{g.letter}</h2>
            <span className="ans-count">{pl(g.entries.length, 'topic')}</span>
          </div>
          <div className="ans-box">{g.entries.map((e) => (
            <AnsRow key={e.id} title={<LeadTitle title={e.title} />}
              sub={answersPlaceOf(entries, e.id) + SEP + answersSizeWords(e, meta && meta[e.id], { minutes: false })}
              onClick={() => onOpenTopic(e.id, null, 'Answers')} />
          ))}</div>
        </section>
      ))}
    </div>
  );
}

const GROUPS_SHOWN = 8;

/** The way from the Answers box to the app's own search, with the same words. */
const SearchAllRow = (/** @type {{ q: string, onClick: (q: string) => void }} */ { q, onClick }) => (
  <AnsRow one title={`Search everything for “${q}”`} onClick={() => { rememberQuery(q); onClick(q); }} />
);

/** f06: the results, one group per topic, its first hit under it; f06b when nothing answers. */
function Results({ entries, results, titleOnly, waits, query, onOpenTopic, onSearchLibrary, onChip }) {
  const [all, setAll] = React.useState(() => landing().all);
  React.useEffect(() => { keepLanding({ all }); }, [all]);
  const prev = React.useRef(query);
  React.useEffect(() => { if (prev.current !== query) { prev.current = query; setAll(false); } }, [query]);
  const q = query.trim();
  const loading = !!titleOnly;
  const groups = loading ? titleOnly : (results ? results.groups : []);
  const close = groups.length || (loading && !waits) ? [] : answersClosest(entries, q, answersShortTitle);
  const closest = close.length ? (
    <>
      <div className="ans-sechead"><h2 className="ans-h2">Closest topics</h2></div>
      <div className="ans-box">
        {close.map((e) => <AnsRow key={e.id} title={<LeadTitle title={e.title} />} sub={answersPlaceOf(entries, e.id)} onClick={() => onOpenTopic(e.id, null, 'Answers')} />)}
      </div>
    </>
  ) : null;
  if (!loading && !groups.length) {
    const everything = onSearchLibrary ? <div className="ans-box"><SearchAllRow q={q} onClick={onSearchLibrary} /></div> : null;
    return (
      <div className="ans-results" role="status">
        <p className="ans-empty">Nothing in Answers for “{q}”.</p>
        {/* a word spelled almost like a topic first; else where the letters or the Bible may speak of it */}
        {closest}
        {everything}
        {closest ? null : (
          <>
            <div className="ans-sechead"><h2 className="ans-h2">What does The Lord say about…</h2></div>
            <div className="ans-chips">
              {ANSWERS_QUESTIONS.slice(0, 6).map(([qq, id]) => <button key={id} type="button" className="ans-chip" onClick={() => onChip(id)}>{qq}</button>)}
            </div>
          </>
        )}
      </div>
    );
  }
  // What is marked, here and in the topic: the words as he typed them, else without the small ones, or every "of" would
  // be.
  const words = results ? results.words : [], line = answersFold(q);
  const own = words.length ? typedFind(line.slice(line.indexOf(words[0]), line.lastIndexOf(words[words.length - 1]) + words[words.length - 1].length), markStopWords(/** @type {any} */ (window).VotSearchData)) : null;
  const shown = all ? groups : groups.slice(0, GROUPS_SHOWN);
  const more = groups.length - shown.length;
  const paraText = (g) => (g.first ? g.entry.paragraphs[g.first.index].text : null);
  // opens on its paragraph, with find-in-topic set to the words the hit marked
  const open = (g) => { rememberQuery(q); onOpenTopic(g.entry.id, paraText(g), 'Answers', null, own ? { ...own, label: q.trim() } : null); };
  const sum = loading ? 'Searching…' : answersSearchSum(results);
  const HEAD = 'In Answers' + SEP;
  return (
    <div className="ans-results">
      <div className="ans-sechead"><h2 className="ans-h2">In Answers</h2><span className="ans-count" aria-live="polite">{sum.startsWith(HEAD) ? sum.slice(HEAD.length) : sum}</span></div>
      {shown.map((g) => {
        const t = paraText(g);
        const plain = t == null ? '' : (answersSourceWords(t) || (g.prose ? answersPlainLines(t) : answersPlainText(t)));
        const segs = !loading && t != null ? answersSnippet(plain, own ? own.terms : words) : null;
        const src = !loading ? answersHitSource(g.entry, g.first, answersPlainText) : '';
        return (
          <button key={g.entry.id} type="button" className="ans-res" onClick={() => open(g)}>
            <span className="ans-row-title"><LeadTitle title={g.entry.title} /></span>
            <span className="ans-row-sub">{whole(answersSearchSub(entries, g))}</span>
            {segs ? <span className="ans-hit-snip">{segs.map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : <React.Fragment key={i}>{s.text}</React.Fragment>))}</span> : null}
            {segs && src ? <span className="ans-hit-src">{whole(src)}</span> : null}
          </button>
        );
      })}
      {more > 0 ? (
        <button type="button" className="ans-tile-btn ans-more-btn" aria-expanded="false" onClick={() => setAll(true)}>{'Show ' + pl(more, 'more topic')}</button>
      ) : null}
      {closest}
      {onSearchLibrary ? (
        <>
          <div className="ans-sechead"><h2 className="ans-h2">Everywhere else</h2></div>
          <div className="ans-box"><SearchAllRow q={q} onClick={onSearchLibrary} /></div>
        </>
      ) : null}
    </div>
  );
}

/**
 * Start here, the Ten Commandments (each opens its sheet), then the thirteen groups, each opening IN PLACE, one at a
 * time, then the False Doctrines index, Charts and videos, Saved answers. A memo, so typing above never renders it.
 */
const Browse = React.memo(/** @param {any} props */ function Browse(props) {
  const { loaded, byId, shelves, meta, isRead, site, path, open, setOpen, onOpenTopic, setSheet, onOpenMedia, onOpenSaved, mediaLabel, savedLabel } = props;
  const openTopic = (/** @type {string} */ id, from = '') => onOpenTopic(id, null, from || 'Answers');
  const openSheet = (s) => { if (loaded) setSheet(s); };
  const cmdShelves = shelves.commandments;
  const fdEntry = byId.get(ANSWERS_FD_INDEX_ID) || null;
  const fdMeta = meta && meta[ANSWERS_FD_INDEX_ID];

  const tablets = ANSWERS_COMMANDMENTS.map((c, i) => {
    const s = cmdShelves[i];
    // no count of topics (the owner's choice)
    const label = s ? s.label : ANSWERS_SIDEBAR[i];
    return (
      <button key={c.n} type="button" className="ans-tablet" aria-haspopup="dialog" aria-label={label} onClick={() => openSheet({ kind: 'cmd', n: c.n })}>
        <span className="ans-num">{c.numeral}</span>
        <span className="ans-row-title">{c.label}</span>
        {/* 0125 (a): the tablet says it opens something: a chevron, no count */}
        {loaded ? <span className="ans-tablet-go" aria-hidden="true"><Chev /></span> : null}
      </button>
    );
  });

  // The thirteen: the site's Other Topics, then its twelve numbered groups by our short names.
  const groups = loaded
    ? [{ key: 'other', title: ANSWERS_OTHER_LABEL, topics: shelves.otherTopics }].concat(shelves.groups.map((g) => ({ key: String(g.num), title: g.short, topics: g.topics })))
    : [];
  return (
    <div className="ans-browse">
      {path ? (
        <div className="ans-box">
          <AnsRow className="ans-start-row" title={path.title} sub={path.sub} onClick={() => openTopic(path.id)} />
        </div>
      ) : null}
      <div className="ans-sechead"><h2 className="ans-h2">The Ten Commandments</h2></div>
      <div className="ans-tablets ans-box">{tablets}</div>
      {loaded ? (
        <>
          <div className="ans-sechead"><h2 className="ans-h2">Topics</h2></div>
          <div className="ans-box ans-groups">{groups.map((g) => {
            const on = open === g.key;
            const read = g.topics.filter((e) => isRead(e.id)).length;
            const first = g.topics.find((e) => !isRead(e.id));
            const start = read && first ? first : g.topics[0];
            return (
              <div key={g.key} className={'ans-group' + (on ? ' is-open' : '')} data-group={g.key}>
                <button type="button" className="ans-row ans-group-row" aria-expanded={on} aria-controls={'ans-g-' + g.key} onClick={() => setOpen(on ? null : g.key)}>
                  <span className="ans-row-body"><span className="ans-row-title">{g.title}</span></span>
                  <Chev dir={on ? 'up' : 'down'} />
                </button>
                {on ? (
                  <ul className="ans-group-topics" id={'ans-g-' + g.key} aria-label={g.title}>
                    {g.topics.map((e) => (
                      <li key={e.id}>
                        <button type="button" className="ans-group-topic" onClick={() => openTopic(e.id, g.title)}>
                          <span className="ans-topic-name"><LeadTitle title={e.title} /></span>
                          {/* intuit-fix #41: the › says it opens; the name stays plain (0125 B) */}<Chev />
                        </button>
                      </li>
                    ))}
                    {g.topics.length > 1 && start ? (
                      <li><button type="button" className="ui-link ans-textbtn ans-group-all" onClick={() => openTopic(start.id, g.title)}>{`Read all ${g.topics.length} in order`}<Chev /></button></li>
                    ) : null}
                  </ul>
                ) : null}
              </div>
            );
          })}</div>
          <div className="ans-box ans-more-rows">
            {fdEntry ? (
              <AnsRow one={!fdMeta} title={ANSWERS_FD_INDEX_TEXT} sub={fdMeta ? pl(answersTopSections(fdMeta).length, 'category') : null}
                onClick={() => openTopic(ANSWERS_FD_INDEX_ID)} />
            ) : null}
            <AnsRow one title="Charts and videos" label={mediaLabel} onClick={() => onOpenMedia && onOpenMedia()} />
            <AnsRow one title="Saved answers" label={savedLabel} onClick={() => onOpenSaved && onOpenSaved()} />
          </div>
          {site ? (
            <p className="ans-credit">
              {'From ' + answersDomain(site.site)}<br />{'Copied on ' + answersCopiedOn(site.capturedAt)}<br />{/* intuit-fix #67 */}
              <a href="#" role="button" aria-haspopup="dialog" onClick={(e) => { e.preventDefault(); openSheet({ kind: 'about' }); }}>About this collection<Chev /></a>
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
});

/**
 * @param {{ entries: any[] | null, site?: any, isRead?: (id: string) => boolean, pathOn?: boolean, pathLast?: string | null,
 *   fontScale?: any, onBack: () => void, backTo?: string, onSearch?: any, onOpenTopic: Function, onOpenMedia?: () => void,
 *   onOpenSaved?: () => void, onSearchLibrary?: (q: string) => void, onGoToRef?: (ref: string) => void }} props
 */
export function AnswersHome({ entries, site, isRead: isReadRaw, pathOn = true, pathLast = null, fontScale, onBack, backTo, onSearch,
  onOpenTopic, onOpenMedia, onOpenSaved, onSearchLibrary, onGoToRef }) {
  const meta = useAnswersMeta();
  const loaded = Array.isArray(entries) && entries.length > 0;
  const list = React.useMemo(() => (loaded ? /** @type {any[]} */ (entries) : []), [loaded, entries]);
  const isRead = React.useCallback((id) => !!(pathOn && isReadRaw && isReadRaw(id)), [pathOn, isReadRaw]);
  const [was] = React.useState(landing);
  const [query, setQuery] = React.useState(was.query);
  const [tab, setTab] = React.useState(was.tab);
  const [sheet, setSheet] = React.useState(was.sheet);
  const [open, setOpen] = React.useState(was.open);
  const [focused, setFocused] = React.useState(false);
  const [recent, setRecent] = React.useState(readRecent);
  React.useEffect(() => { keepLanding({ query, tab, sheet, open }); }, [query, tab, sheet, open]);
  const inputRef = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  const pageRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const browseRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const leaveAZ = React.useCallback(() => { setTab('contents'); }, []);
  const scrollerOf = () => (pageRef.current && pageRef.current.closest ? /** @type {HTMLElement | null} */ (pageRef.current.closest('.screen-scroll')) : null);
  const placeholder = usePlaceholder(inputRef);
  const ts2 = answersLayoutClass(fontScale, false).includes('ans-ts2');

  const byId = React.useMemo(() => new Map(list.map((e) => [e.id, e])), [list]);
  const shelves = React.useMemo(() => answersBrowseShelves(list), [list]);
  const order = React.useMemo(() => answersSiteOrder(list), [list]);
  const posOf = React.useMemo(() => { const m = new Map(order.map((e, i) => [e.id, i])); return (id) => (m.has(id) ? m.get(id) : 1e6); }, [order]);
  const index = React.useMemo(() => answersIndexOf(list), [list]);
  const opts = React.useMemo(() => ({ pos: posOf, sections: (id) => (meta && meta[id] && meta[id].sections) || null }), [posOf, meta]);
  const deferred = React.useDeferredValue(query);
  const q = query.trim();
  const isQuery = q.length >= 2;
  const boxResults = React.useMemo(() => (loaded && deferred.trim().length >= 2 ? answersSearch(index, deferred, opts) : null), [loaded, index, deferred, opts]);
  /* The engine, kept to Answers, orders the topics once its index is ready; until then, or if it fails, the box's own
     matches stand.
     Asked once for the words typed, and again at Enter: a list that changed a moment later would move under his tap.
     Not asked at Back from a topic: the row he tapped stands where it stood. */
  const dq = deferred.trim();
  const [entered, setEntered] = React.useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `entered` is the asking again, not a value read
  const engineOn = React.useMemo(() => loaded && dq.length >= 2 && (dq !== was.byBox || entered > 0) && answersEngineReady(/** @type {any} */ (window).VotSearchMini), [loaded, dq, entered]);
  React.useEffect(() => { if (loaded && dq.length >= 2) keepLanding({ byBox: engineOn ? '' : dq }); }, [loaded, dq, engineOn]);
  /* While the index is on its way, the box's own "nothing" is no answer: he waits. If it can't be made, the box's word
     stands. */
  const E = /** @type {any} */ (window).VotSearchMini;
  const [alone, setAlone] = React.useState(false);
  const waits = !engineOn && !alone && !!boxResults && !boxResults.groups.length && !!E && !!E.init;
  React.useEffect(() => {
    if (!waits) return undefined;
    let live = true;
    const end = () => { if (live) { if (answersEngineReady(E)) setEntered((n) => n + 1); else setAlone(true); } };
    E.init({ translation: readersBible() }).then(end, end);
    return () => { live = false; };
  }, [waits, E]);
  const [ranked, setRanked] = React.useState(/** @type {{ q: string, r: any } | null} */ (null));
  React.useEffect(() => {
    if (!engineOn) return undefined;
    let live = true;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    answersRankedSearch(/** @type {any} */ (window).VotSearchMini, index, dq,
      { ...opts, synonyms: !isOff('searchSynonyms'), useStopWords: !isOff('searchUseStopWords'), signal: ctl ? ctl.signal : undefined })
      .then((r) => { if (live) setRanked({ q: dq, r }); }, () => { if (live) setRanked({ q: dq, r: null }); });
    return () => { live = false; if (ctl) ctl.abort(); };
  }, [engineOn, index, dq, opts]);
  const rankedNow = engineOn && ranked && ranked.q === dq ? ranked : null;
  const results = rankedNow && rankedNow.r ? rankedNow.r : boxResults;
  const pending = isQuery && (!loaded || dq !== q || waits || (engineOn && !rankedNow));
  const titleOnly = React.useMemo(() => (pending ? (loaded ? answersTitleMatches(index, query, opts) : []) : null), [pending, loaded, index, query, opts]);
  const recentMode = focused && !q && recent.length > 0;
  const media = React.useMemo(() => (loaded && meta ? answersMediaIndex(list, meta) : null), [loaded, list, meta]);
  // O5: the Tools row counts the reader's marks live, and shows only when there are any.
  const savedSum = answersSavedSum(useAnswersSaved(loaded ? list : null));
  const savedBkm = useAnswersBookmarks(loaded ? list : null).length;   // intuit-fix #27

  // Back clears a typed query before it leaves the screen. Opened from Search with his words still in the box, it goes
  // straight back there.
  const carried = was.carried;
  React.useLayoutEffect(() => { setAnswersFromSearch(carried); }, [carried]);   // the phone's Back reads it there, also after a reload
  const backClears = !!query && !(carried !== null && query.trim() === carried);
  const azBack = tab === 'az' && !backClears;
  React.useEffect(() => {
    if (!backClears && !azBack) return undefined;
    const fn = () => { if (backClears) setQuery(''); else leaveAZ(); return true; };
    window.__screenBack = fn;
    return () => { if (window.__screenBack === fn) window.__screenBack = null; };
  }, [backClears, azBack, leaveAZ]);
  const handleNavBack = () => { if (backClears) setQuery(''); else if (azBack) leaveAZ(); else onBack(); };
  const closeSheet = React.useCallback(() => setSheet(null), []);
  const openTopic = (id, anchor, from, section, find) => (find ? onOpenTopic(id, anchor || null, from || 'Answers', section || null, find) : onOpenTopic(id, anchor || null, from || 'Answers'));
  const chip = (id) => openTopic(id, null, 'Answers');

  const main = byId.get(ANSWERS_MAIN_PAGE_ID) || null;
  // Surprise me: a quote paragraph anywhere in Answers, opened on its own words.
  const surprise = () => {
    const all = loaded ? answersOpenablePool(list, meta) : [];
    if (!all.length) return;
    // The sheet closes in the same tap that leaves, so the save effect never sees it: forgotten here, or Back would
    // bring it back. (A question row keeps it.)
    keepLanding({ sheet: null });
    const at = all[Math.floor(Math.random() * all.length)];
    const t = byId.get(at.id);
    if (t) openTopic(at.id, t.paragraphs[at.index].text, 'Answers');
  };

  // The reading path: Continue in the site's order; off in Settings, always the start.
  let path = null;
  if (loaded && main) {
    const st = pathOn ? answersPathState(list, isRead, pathLast) : { kind: 'start', entry: main, n: 0 };
    const topics = order.length - 1;
    if (st.kind === 'continue') {
      path = { title: <>{'Continue: '}<LeadTitle title={st.entry.title} /></>, sub: st.n + NBSP + 'of ' + topics + NBSP + 'topics' + SEP + 'in the site’s order', id: st.entry.id };
    } else if (st.kind === 'again') {
      path = { title: 'Start again', sub: 'Introduction' + SEP + 'in the site’s order', id: main.id };
    } else {
      const m = meta && meta[main.id];
      path = { title: 'Start here', sub: 'Introduction' + (m ? SEP + answersMinWords(m) : ''), id: main.id };
    }
  }

  const openSheet = (s) => { if (loaded) setSheet(s); };
  const cmdShelf = sheet && sheet.kind === 'cmd' ? shelves.commandments.find((s) => s.num === sheet.n) : null;
  const mediaLabel = 'Charts and videos' + (media ? ', ' + answersMediaSummary(media) : '');
  const savedLabel = ['Saved answers', savedBkm ? pl(savedBkm, 'bookmarked answer') : '', savedSum].filter(Boolean).join(', ');
  const browse = <Browse loaded={loaded} byId={byId} shelves={shelves} meta={meta} isRead={isRead} site={site} path={path} open={open} setOpen={setOpen}
    onOpenTopic={onOpenTopic} setSheet={setSheet} onOpenMedia={onOpenMedia} onOpenSaved={onOpenSaved} mediaLabel={mediaLabel} savedLabel={savedLabel} />;

  // A saved A–Z waits for the corpus: until then the groups show.
  const az = tab === 'az' && loaded;
  /* A–Z is entered by the link in the head; Back, or "By group", returns to where the page stood. */
  const enterAZ = () => {
    const sc = scrollerOf();
    keepLanding({ azFrom: sc ? sc.scrollTop : 0 });
    setTab('az');
  };
  const azWas = React.useRef(az);
  React.useLayoutEffect(() => {
    if (azWas.current === az) return;
    azWas.current = az;
    const sc = scrollerOf();
    if (!sc) return;
    if (az) { const head = browseRef.current; if (head) sc.scrollTop = Math.max(0, sc.scrollTop + head.getBoundingClientRect().top - sc.getBoundingClientRect().top); }
    else sc.scrollTop = landing().azFrom;
  }, [az]);
  // The page's scroll, kept for Back from a topic and put back once the lists are in.
  const restored = React.useRef(false);
  React.useLayoutEffect(() => {
    const sc = scrollerOf();
    if (!sc) return undefined;
    if (loaded && !restored.current) { restored.current = true; if (_scroll.tab === tabOnScreen() && _scroll.top > 0) sc.scrollTop = _scroll.top; }
    const keep = () => { _scroll = { tab: tabOnScreen(), top: sc.scrollTop }; };
    sc.addEventListener('scroll', keep, { passive: true });
    return () => sc.removeEventListener('scroll', keep);
  }, [loaded]);

  /* Asking takes over the top bar: the field moves there with the first letter, the caret with it, and comes back when
     it is empty. */
  const asking = !!query;
  const hadFocus = React.useRef(false);
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el || !hadFocus.current || document.activeElement === el) return;
    el.focus();
    try { el.setSelectionRange(el.value.length, el.value.length); } catch (_e) { /* type=search may refuse */ }
  }, [asking]);
  const field = (
    <div className={'ans-search' + (query ? ' has-q' : '') + (asking ? ' ans-bar-field' : '')}>
      {asking ? <span className="ans-search-lead" aria-hidden="true"><AnsIcon name="search" /></span> : null}
      <input ref={inputRef} id="ans-q" className="ans-search-input" type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
        value={query} placeholder={placeholder} aria-label="Search Answers"
        onChange={(e) => { hadFocus.current = true; setQuery(e.target.value); }}
        onFocus={() => { hadFocus.current = true; setRecent(readRecent()); setFocused(true); }}
        onBlur={() => { hadFocus.current = false; setFocused(false); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { rememberQuery(query); setEntered((n) => n + 1); } }} />
      {query ? (
        <button type="button" className="ans-search-btn" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => { hadFocus.current = true; setQuery(''); }}><AnsIcon name="close" /></button>
      ) : (
        // Only focuses the field beside it, so it is no button to a screen reader: the bar's Search is another.
        <button type="button" className="ans-search-btn" aria-hidden="true" tabIndex={-1} onClick={() => { if (inputRef.current) inputRef.current.focus(); }}><AnsIcon name="search" /></button>
      )}
    </div>
  );

  return (
    <ScreenLayout className={answersLayoutClass(fontScale, true)}
      utility={{ title: '', heroTitle: 'Answers', onBack: handleNavBack, backLabel: backClears || azBack ? 'Answers' : carried !== null ? 'Search' : backTo || 'Read',
        field: asking ? field : null,
        actions: [onSearch && !asking ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null] }}>
      <div className={'ans-page ans-landing' + (isQuery || recentMode ? ' is-query' : '') + (asking ? ' is-asking' : '')} ref={pageRef}>
        <div className="ans-landing-a">
          {/* About lives at the foot of Browse */}
          {asking ? null : <ContentsHero label="Topics & Doctrines" title="Answers Only God Can Give" line={(site && site.tagline) || ANSWERS_TAGLINE} />}
          <section className="ans-ask" aria-label="Start with a question" role="search">
            {/* this field searches Answers only, the bar's magnifier the whole app */}
            {asking ? null : <label className="ans-label ans-ask-label" htmlFor="ans-q">Search Answers</label>}
            {asking ? null : field}
            {asking || recentMode ? null : (
              <>
                {/* ANS1: the questions finish this sentence; when the field cannot hold it, it stands above them */}
                {placeholder === ANSWERS_ASK_LEAD ? null : <p className="ans-ask-lead">{ANSWERS_ASK_LEAD}</p>}
                {/* three questions as links, then More questions (Surprise me is its first row) */}
                <p className="ans-qs">
                  {ANSWERS_QUESTIONS.slice(0, 6).filter(([qq]) => !/holidays/.test(qq)).slice(0, 3).map(([qq, id]) => (
                    <React.Fragment key={id}><button type="button" className="ans-q" onClick={() => chip(id)}>{qq}</button>{' '}</React.Fragment>
                  ))}
                  <button type="button" className="ui-link ans-q-more" aria-haspopup="dialog" onClick={() => openSheet({ kind: 'more' })}>More questions</button>
                </p>
              </>
            )}
          </section>
          {isQuery ? (
            <Results entries={list} results={pending ? null : results} titleOnly={pending ? titleOnly : null} waits={waits} query={pending ? query : deferred}
              onOpenTopic={openTopic} onSearchLibrary={onSearchLibrary} onChip={chip} />
          ) : recentMode ? (
            <div className="ans-results ans-recent">
              <div className="ans-results-sum">
                <p className="ans-label">Recent searches</p>
                <button type="button" className="ui-link ans-textbtn" onMouseDown={(e) => e.preventDefault()} onClick={() => { writeRecent([]); setRecent([]); }}>Clear</button>
              </div>
              <div className="ans-box">
                {recent.map((r) => (
                  <button key={r} type="button" className="ans-row" onMouseDown={(e) => e.preventDefault()} onClick={() => setQuery(r)}>
                    <AnsIcon name="search" /><span className="ans-row-body"><span className="ans-row-title">{r}</span></span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        <div className="ans-landing-b" ref={browseRef}>
          {/* 0125 A: Browse, and A-Z as a link at its right (A-Z is a mode of the landing; Back leaves it) */}
          <div className="ans-sechead ans-browse-head">
            <h2 className="ans-h2">{az ? 'All topics, A–Z' : 'Browse'}</h2>
            {/* its room is kept while the topics load, or "Browse" would jump */}
            <button type="button" className="ui-link ans-head-link" style={loaded ? undefined : { visibility: 'hidden' }} onClick={az ? leaveAZ : enterAZ}>{az ? 'By group' : 'A–Z'}</button>
          </div>
          {az ? <div id="ans-panel-az"><AZPanel entries={list} meta={meta} onOpenTopic={openTopic} /></div> : browse}
        </div>
      </div>
      {sheet && sheet.kind === 'more' && loaded ? <MoreQuestionsSheet byId={byId} meta={meta} onOpenTopic={openTopic} onSurprise={surprise} onClose={closeSheet} tall={ts2} /> : null}
      {cmdShelf ? <CommandmentSheet shelf={cmdShelf} meta={meta} onOpenTopic={openTopic} onGoToRef={onGoToRef} onStep={(n) => openSheet({ kind: 'cmd', n })} onClose={closeSheet} tall={ts2} /> : null}
      {sheet && sheet.kind === 'about' && site ? <AboutSheet site={site} onOpenTopic={openTopic} onClose={closeSheet} /> : null}
    </ScreenLayout>
  );
}

