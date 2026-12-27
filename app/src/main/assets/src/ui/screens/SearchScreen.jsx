/* ═══════════════════════════════════════════════════════════════════════
   SearchScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   One search fills every tab (2026-12-23). All shows the best few of the Bible and of the Volumes, each with the way to
   all of its own (search/page-order.js); the Bible, the Volumes and the place Search was opened from are whole lists, and
   a tab with nothing of its own says so and shows what is about it, then the other side. What is typed offers the thing
   itself (SrchSuggest.jsx), before anything is typed SrchStart.jsx. The page's pure parts are in search-model.js.
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { useRefMirror } from '../../hooks/use-ref-mirror.js';
import { foldReprints } from '../components/srch-reprints.js';
import { cardHeads, cardPassage, CitingLetters, citedPlace, lettersFor, PLACE_UNIT } from '../components/SrchCard.jsx';
import { useLettersCiting } from '../../hooks/use-letters-citing.js';
import { citedBy } from '../../utils/scripture-web/verse-cites.js';
import { SrchYours } from '../components/SrchYours.jsx';
import { SrchPicks, SrchStart } from '../components/SrchStart.jsx';
import { SrchSuggest, slashListing } from '../components/SrchSuggest.jsx';
import { Chip, EmptyState, ListGroup, ListRow, SectionLabel, ValueTool } from '../components/UiParts.jsx';
import { findYours } from './search-yours.js';
import { SEARCH_PLACES, placeNamed } from './search-places.js';
import { fewerWords, nearestShown, NEAREST_SHOWN } from '../components/srch-empty.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { useRouteReturn, isFresh } from '../../hooks/use-route-focus.js';
import { readingHost } from '../../utils/reading-list.js';
import { placeTarget } from '../../utils/scroll-place.js';
import { recall, remember, docKey } from '../components/srch-memory.js';
import { SelectSheet } from '../components/SelectField.jsx';
import { translationLabel, loadTranslation, holdTranslation, isTranslationLoaded } from '../../data/translations.js';
import { formsToMark } from '../../utils/marked-forms.js';
import { stepResult } from '../../utils/result-keys.js';
import { deviceWord } from '../../utils/device-word.js';
import { chapterName, psalmName } from '../../utils/chapter-name.js';
import { pageSides } from '../../search/page-order.js';
import { seenTexts, seenOf, liftSeen } from '../../search/seen.js';
import { passageKey } from '../../search/ref-parser.js';
import { readWhen } from './LibraryScreen.jsx';
import {
  refQuote, refWords, placeLine, placeMissing, expandSnippetTerms, isStopTerm, typedStopWords, markStopWords, letterRefCards, searchMemo, matchCountLabel,
  groupInSiteOrder, correctedQuery, hereTab, tabsOf, kindsOf, shortPlace, editionAsked,
} from './search-model.js';

export { expandSnippetTerms, typedStopWords, letterRefCards, searchMemo, matchCountLabel, groupInSiteOrder, correctedQuery };

// MiniSearch is THE engine (the owner A/B'd it against the retired FlexSearch
// Classic and kept it — typo tolerance, BM25 ranking, recent searches, warm IDB
// cache). It ships in bundle-d alongside this screen, so it's always loaded by
// the time this renders; pickEngine still guards for a hypothetical load failure.
function pickEngine() {
  return window.VotSearchMini;
}

/* The index is built and is for this edition (an index for another edition, or from fewer texts than are loaded
   now, is built again). */
function engineReady(/** @type {any} */ E, /** @type {string} */ translation) {
  return !!E && E.getState().ready && (typeof E.isCurrent !== 'function' || E.isCurrent({ translation }));
}

/* The parses that answer with a card of their own (directEntries). */
const NAV_KINDS = ['ref-bible', 'named-passage', 'ref-book', 'ref-letter'];

/* The two sides: as a sentence names them, as their section on All is labelled, and as the box names its tab (search200
   B5: "Search scriptures, volumes, studies…" was cut off on a 360 px phone). */
const SIDE = /** @type {Record<string, string>} */ ({ scriptures: 'the Bible', volumes: 'the Volumes' });
const SIDE_LABEL = /** @type {Record<string, string>} */ ({ scriptures: 'The Bible', volumes: 'The Volumes' });
const PLACEHOLDER = /** @type {Record<string, string>} */ ({ all: 'Search everything', scriptures: 'Search the Bible', volumes: 'Search the Volumes', here: 'Search here' });

// The engine keeps at most SEARCH_LIMIT hits PER COLLECTION (its perVolume option), so the Bible's verses cannot crowd
// the letters out, and SEARCH_TOTAL_LIMIT in all, a bound the shipped corpus never reaches ("lord": 6,787). A
// collection that hit its cap may hold more, so its count reads "400+" (W0 micro-gap a: never present a cap as the count).
// ONE WORD HAS NO SUCH CAP (2026-12-25): it is looked up as in a concordance, and "king" listed 435 of its 2,630
// verses, the rest nowhere. Whole, it takes as long and begins the same.
export const SEARCH_LIMIT = 400;
export const SEARCH_TOTAL_LIMIT = 9000;
/** Texts a list shows at first, and more at a time. */
const PAGE = 10;
/** A reference by its name: a range across chapters names both ends, "John 14:1-16:33" (sweep W32); of chapters, "Matthew 5-7". @param {any} p */
const placeLabel = (p) => chapterName(p.bookTitle, p.chapterEnd && p.verseStart
  ? p.chapter + ':' + p.verseStart + '-' + p.chapterEnd + (p.verseEnd ? ':' + p.verseEnd : '')
  : p.chapter + (p.chapterEnd ? '-' + p.chapterEnd : '') + (p.verseStart ? ':' + p.verseStart + (p.verseEnd ? '-' + p.verseEnd : '') : ''));
/** The longest typing the box offers things for: past it the results say it. */
const SUGGEST_UP_TO = 40;

/* SEARCH COMES BACK AS THE READER LEFT IT (search audit 2026-09-27). Back from a
   result re-ran the search from nothing, and the screen's scroll was restored
   against an empty list before the results arrived ("flood": 920 px became 379).
   The last finished search is kept, and a screen opened on the same query and
   settings starts from it; what was opened in it is srch-memory's (bundle-d). */
/** How long the keys rest before an app update may reload the page. */
const KEYS_REST_MS = 1500;
/** The kind that is the texts saying the typed words in a row. */
const SAYS = 'says';
/** How long the typing rests before a page says it found nothing. */
const NOTHING_RESTS_MS = 600;
/** Of a late model's texts, the first ones looked at for any the shown list lacks. */
const LATE_FROM = 5;
const IDLE = /** @type {any} */ ({ phase: 'idle', parsed: null, results: [], terms: [], error: null, capped: [], truncated: false, corrections: [] });
/** @type {{ memo: string, q: string, typed: boolean, state: any } | null} */
let lastSearch = null;

/** The letters and digits typed: two of them are a search. */
const chars = (/** @type {string} */ q) => q.replace(/[^\p{L}\p{N}]/gu, '').length;
const TYPE_SOMETHING = 'Type a word, a title or a reference to search.';
/** One of the words a line names: 'the word “rapture”'. @param {string[]} ws */
const quoted = (ws) => (ws.length > 1 ? 'the words ' : 'the word ') + ws.map((w) => '“' + w + '”').join(' or ');
/** A line of the page: words, a word it stresses ({ b }) and a thing to tap ({ say, go }). @typedef {Array<string | { b: string } | { say: string, go: () => void }>} Line */
const lineText = (/** @type {Line} */ line) => line.map((/** @type {any} */ p) => (typeof p === 'string' ? p : p.b || p.say)).join('');
const lineOf = (/** @type {Line} */ line) => line.map((/** @type {any} */ p, i) => (typeof p === 'string' ? p : p.go
  ? <button key={i} type="button" className="srch-more-link" onClick={p.go}>{p.say}</button> : <b key={i}>{p.b}</b>));

/** The line over the letters of a date (search/letter-dates.js). @param {{ label: string, exact: boolean, n: number }} d @returns {Line} */
const datedLine = (d) => (d.exact ? [d.n === 1 ? 'The letter of ' : 'The ' + d.n + ' letters of ', { b: d.label }, '.'] : ['No letter is from ', { b: d.label }, '. These are the nearest.']);

/** What this device knows the reader has opened or marked (search/seen.js). @param {any} settings */
function knownTexts(settings) {
  const g = /** @type {any} */ (globalThis);
  const of = (/** @type {string} */ store, /** @type {string} */ fn) => (g[store] && g[store][fn] ? g[store][fn]() : null) || [];
  return seenTexts({
    history: settings.historyEnabled === false ? [] : of('HistoryStore', 'list'),
    marks: Object.keys(of('AnnotationStore', 'all')).concat(of('BookmarkStore', 'records').map((/** @type {any} */ b) => b && b.hlKey), of('NoteStore', 'list').flatMap((/** @type {any} */ n) => n.keys || [])),
  });
}
/** A result's collection by its short name, beside a suggestion. @param {any} d */
const collectionName = (d) => (d.kind === 'verse' ? psalmName(d.ref) : shortPlace(srchGroupKey(d), SRCH_GROUP_META));

/** A list, ten at a time; how far it was opened is kept with the search (srch-memory). @param {{ entries: any[], memo: string, slot: string, card: (e: any, i: number) => any }} props */
function PagedList({ entries, memo, slot, card }) {
  const [shown, setShown] = React.useState(() => recall(memo, slot) || PAGE);
  React.useEffect(() => { if (shown !== PAGE) remember(memo, slot, shown); }, [memo, slot, shown]);
  const left = entries.length - shown;
  return (
    <div className="srch-cards">
      {entries.slice(0, shown).map(card)}
      {left > 0 ? (
        <button type="button" className="srch-group-more" onClick={() => setShown((/** @type {number} */ n) => n + PAGE)}>
          {left <= PAGE ? 'Show ' + left + ' more' : 'Show ' + PAGE + ' more · ' + left.toLocaleString('en-US') + ' left'}
        </button>
      ) : null}
    </div>
  );
}

/**
 * W0 (IME blur): exiting search cost up to 3 back presses because the input
 * kept focus after the IME hid (back 1 closed the keyboard, back 2 only
 * dropped the stranded focus, back 3 finally navigated). Mirrors the
 * use-keyboard-inset signal — visualViewport diff with the same 80px noise
 * clamp — and blurs the input when the keyboard height transitions >0 → 0
 * while the input still holds focus, so the NEXT back press runs the
 * single-dispatcher back contract immediately.
 * @param {import('react').RefObject<HTMLInputElement|null>} inputRef
 * @param {() => void} [onHide]  the keyboard was put away with the box still in hand: the typing is done
 * @returns {void}
 */
export function useImeHideBlur(inputRef, onHide) {
  const prevKbRef = React.useRef(0);
  const hidden = useRefMirror(onHide);
  React.useEffect(() => {
    if (!window.visualViewport) return;
    const vv = window.visualViewport;
    const onChange = () => {
      const diff = Math.max(0, window.innerHeight - vv.height);
      const kh = diff > 80 ? diff : 0; // same residual-noise clamp as use-keyboard-inset
      if (kh === 0 && prevKbRef.current > 0 && inputRef.current && document.activeElement === inputRef.current) {
        inputRef.current.blur();
        if (hidden.current) hidden.current();
      }
      prevKbRef.current = kh;
    };
    vv.addEventListener('resize', onChange);
    vv.addEventListener('scroll', onChange);
    return () => {
      vv.removeEventListener('resize', onChange);
      vv.removeEventListener('scroll', onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only listener; inputRef identity is stable.
  }, []);
}

export function SearchScreen({ query, onQueryChange, settings, onSettingsChange, onSelect, onBack, backLabel = 'Read', searchScope, searchContext, onToggleScope, onCommand, onOpenPlace = null, onOpenSongs = null, onOpenPlans = null, onOpenAnswers = null, listenRef = null, onOpenCite = null, onOpenJournal = null }) {
  // Songs of the Letters (L8): ONE row when the LOADED song catalog matches the query — a pure in-memory filter
  // (findSongFamilies, bundle-d). Songs never join the MiniSearch index, so a daily catalog change never forces the
  // index rebuild. A catalog not yet loaded is asked for once a search under All has answered (below).
  const songCatalog = typeof SongCatalog !== 'undefined' ? SongCatalog : null;
  useStoreVersion(songCatalog);
  const qTrim = (query || '').trim();
  // Re-read on every render (the catalog's version re-renders this screen): findSongFamilies caches its words.
  const songsFound = qTrim.length >= 2 && typeof findSongFamilies === 'function' ? findSongFamilies(qTrim).length : 0;
  const inputRef = React.useRef(null);
  // "Search all the words": the query searched as typed, its topic not taken out
  const [typedFor, setTypedFor] = React.useState(lastSearch && lastSearch.typed ? lastSearch.q : '');
  const typed = !!qTrim && typedFor === qTrim;
  const memo = searchMemo(qTrim, settings, typed);
  const resumed = lastSearch && lastSearch.memo === memo && qTrim ? lastSearch : null;
  const [state, setState] = React.useState(resumed ? resumed.state : IDLE);
  // the search this screen opened on, already on screen: not run again
  const resumedFrom = React.useRef(resumed ? memo : null);
  /* A SEARCH COME BACK TO IS NOT A NEW ONE (12-22). A reload, a page Chrome dropped, or a tab whose search was not the
     last one run: its words are in the tab, and its list runs again. It opens as he left it, with the tab he had picked,
     no keyboard and no suggestions over it, and at the place he was at once the list is there. */
  const [cameBack] = React.useState(() => {
    if (resumed || !qTrim || isFresh('search')) return null;
    const host = readingHost(), tab = host && host.tab();
    return { memo, at: (tab && tab.scrollPositions && tab.scrollPositions.search) || null };
  });
  const keptList = recall(memo, 'list') || {};
  /* BACK TO A SEARCH KEEPS ITS PLACE (lw-check-5, 2026-12-03). On an index already ready the screen is ready from its
     first frame. It waited a frame for the effect below, so the results summary came in above a list scroll-restore
     had already placed, and the browser's scroll anchoring moved the reader 80 px down on every Back. */
  const [buildInfo, setBuildInfo] = React.useState(/** @type {() => { ready: boolean, building: boolean, progress: any, error?: string }} */ (() => ({ ready: engineReady(pickEngine(), settings.translation || 'nkjv'), building: false, progress: null })));
  const [recents, setRecents] = React.useState(/** @type {string[]} */ ([]));
  const [seen] = React.useState(() => knownTexts(settings));
  const debounceRef = React.useRef(null);
  const restRef = React.useRef(/** @type {any} */ (null));

  // Build the index on mount, for the reader's edition. The engine loads every
  // corpus it reads before it builds (engine.js init, sweep W2): a query already
  // here ("search this", a restored tab) or typed meanwhile waits in the engine
  // for the same whole index, rather than building one from what had loaded. A
  // warm boot restores the serialized index from the Cache API instead of
  // rebuilding it behind the progress bar. A change of edition here
  // builds again behind it.
  const translation = settings.translation === 'orig' ? 'nkjv' : settings.translation || 'nkjv';   // the engine's own rule (editionAsked)
  React.useEffect(() => {
    const E = pickEngine();
    if (!E) {
      // Wave-0: was "…Check browser console." — dev-speak facing the user.
      setBuildInfo({ ready: false, building: false, progress: null, error: "Search couldn’t start. Close the app and open it again. Nothing of yours is lost." });
      return undefined;
    }
    if (engineReady(E, translation)) {setBuildInfo((b) => (b.ready && !b.building && !b.progress && !b.error ? b : { ready: true, building: false, progress: null }));return undefined;}
    // A cold build runs for seconds; backing out of Search mid-build must not keep
    // reporting progress into an unmounted screen. The build itself continues
    // (the engine caches it for the next open) — only the setState stops.
    let cancelled = false;
    setBuildInfo({ ready: false, building: true, progress: null });
    E.init({
      translation,
      onProgress: (done, total) => { if (!cancelled) setBuildInfo((b) => ({ ...b, progress: { done, total } })); }
    })
      .then(() => { if (!cancelled) setBuildInfo({ ready: true, building: false, progress: null }); })
      .catch((err) => { if (!cancelled) setBuildInfo({ ready: false, building: false, progress: null, error: err?.message || String(err) }); });
    return () => { cancelled = true; };
  }, [translation]);

  /* THE BOX TAKES THE FOCUS AS IT MOUNTS (search200 B3). An 80 ms timer lost the keys
     typed after the tap that opened the screen ("love your enemies" read "ove your
     enemies"), and a query restored with the screen took the cursor at its end, so
     typing appended to it. The focus comes in the commit that mounts the box; a
     restored query is selected, so the first key replaces it. A screen that took the
     focus back in its first frames gets it once more, and Chrome, which drops a
     selection made before the box is first laid out (it read 0-0), gets it again
     while the query is still the restored one. */
  // The query the box came with, until the reader's first tap on it (D3, below).
  const restoredRef = React.useRef('');
  // lw-check-6: Back to the results is not an open: the result the reader opened takes focus back (the route
  // focus, hooks/use-route-focus.js), not the box (TalkBack read "Editing, living water, Edit box").
  const returning = useRouteReturn('search');
  React.useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    const first = el.value;
    restoredRef.current = first;
    if (returning || cameBack) return undefined;
    const take = () => {
      if (!el.isConnected) return;
      if (document.activeElement !== el) {
        try { el.focus({ preventScroll: true }); } catch { el.focus(); }
      }
      if (first && el.value === first && el.selectionStart === el.selectionEnd) {
        try { el.setSelectionRange(0, first.length); } catch { el.select(); }
      }
    };
    take();
    const t = setTimeout(take, 80);
    return () => clearTimeout(t);
  }, [returning, cameBack]); // fixed for the screen's life (read once as it first draws)

  /* THE TAP BACK INTO A QUERY THE SCREEN CAME WITH TAKES IT WHOLE (search200 UX D3). On a phone the
     mount's focus brings no keyboard; the reader taps the box for one. A box that had let the focus go
     (Enter does, and the app went to the background with it so) took that tap as a caret where the
     finger landed, and the next key went into the query: "Mercy" and an m read "Memrcy" (vot_api34).
     The query the screen mounted with, or still held when the app came back on screen, is selected
     by the reader's first tap on it, so the first key replaces it; the next tap is their own caret,
     and a query they have typed or changed since is theirs to edit where they tap. */
  React.useEffect(() => {
    const onShow = () => {
      const el = inputRef.current;
      if (document.visibilityState === 'visible' && el && el.value) restoredRef.current = el.value;
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, []);
  const tapRestored = (/** @type {{ currentTarget: HTMLInputElement }} */ e) => {
    const el = e.currentTarget;
    const restored = restoredRef.current;
    restoredRef.current = '';
    if (!restored || el.value !== restored) return;
    try { el.setSelectionRange(0, restored.length); } catch { el.select(); }
  };

  /* THE THING ITSELF, OFFERED AS IT IS TYPED (2026-12-23), from the names the engine holds (search/suggest.js) and the
     app's own places. Read as the page draws, so a search come back to draws its list and what was over it in one frame.
     The list is closed for the query it was closed on (a pick, Enter, Escape, the keyboard put away) and open again with
     the next key; it stands in the page, so it stays while the results under it are scrolled or tapped, and Back
     finds it as it was. */
  const [closedFor, setClosedFor] = React.useState(/** @type {string|null} */ ((resumed || cameBack) && !keptList.open ? query : null));
  // The option the arrow keys are on (search200 B3), -1 for none: the box keeps the focus, and names it.
  const [activeSug, setActiveSug] = React.useState(-1);
  React.useEffect(() => { setActiveSug(-1); }, [query]);
  /* THE TABS. A side's texts, and the place Search was opened from (searchContext): the tab he was on when he asked.
     A TAB HOLDS ITS OWN SIDE ALONE (Corbin 2026-12-24: "No cross contamination, except for searching in 'all'"): `side` is
     the one the tab is on, '' under All, and all the page offers, lists or says is of it: suggestions, cards, nearest texts. */
  const here = React.useMemo(() => hereTab(searchContext || searchScope), [searchContext, searchScope]);
  const tab = searchScope && here ? 'here' : settings.searchCorpus || 'all';
  const side = /** @type {''|'scriptures'|'volumes'} */ (tab === 'all' ? '' : tab === 'here' && here ? here.side : tab);
  const places = React.useMemo(() => SEARCH_PLACES.filter((p) => (p.go !== 'history' || settings.historyEnabled !== false) && (!side || !p.side || p.side === side)), [settings.historyEnabled, side]);
  /* The names come a moment after the index (engine.js whenNamed), asked for once nothing is being searched, and the
     list is made again with them. */
  const [names, setNames] = React.useState(/** @type {object|null} */ (null));
  const asking = !buildInfo.ready || state.phase === 'searching';
  React.useEffect(() => {
    const E = pickEngine();
    if (asking || !E || typeof E.whenNamed !== 'function') return undefined;
    let on = true;
    E.whenNamed().then((/** @type {object|null} */ n) => { if (on) setNames(n); });
    return () => { on = false; };
  }, [asking]);
  const suggestions = React.useMemo(() => {
    const E = pickEngine();
    if (!qTrim || qTrim.length > SUGGEST_UP_TO || !E) return [];
    /* One that would search the box's own words offers nothing (search200 UX D4): a passage's name typed whole already
       has its card under the list. */
    const same = (/** @type {any} */ s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const list = E.suggest(qTrim, { places, side, seen: (/** @type {any} */ d) => (seenOf(seen, d) || { n: 0 }).n, where: collectionName }).filter((/** @type {any} */ s) => same(s.query) !== same(qTrim));
    return qTrim[0] === '/' ? slashListing(list, qTrim) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready, names: what E.suggest offers is the index's.
  }, [qTrim, places, side, seen, buildInfo.ready, names]);
  const suggestOpen = suggestions.length > 0 && closedFor !== query;
  const closeSuggest = () => { setActiveSug(-1); setClosedFor(query); };
  useImeHideBlur(inputRef, closeSuggest);

  const searchedWith = { translation: settings.translation || 'nkjv', useStopWords: settings.searchUseStopWords !== false, synonyms: settings.searchSynonyms !== false, corpus: 'all', allWords: true, asTyped: typed };

  /* A SEARCH THAT WAITS FOR THE INDEX GOES ON WHEN IT COMES (12-23). The engine holds it (search-6, below); the screen
     dropped it as the index came in and began again after the typing's pause, so every first search was 140 ms later
     than it had to be. One that had ended before (an error, an index dropped and built again) is run again. */
  const [again, setAgain] = React.useState(0);
  const wasReady = React.useRef(buildInfo.ready);
  React.useEffect(() => {
    if (buildInfo.ready && !wasReady.current && state.phase === 'done') setAgain((n) => n + 1);
    wasReady.current = buildInfo.ready;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- state.phase: read as the index comes.
  }, [buildInfo.ready]);

  // Run search with debounce — one box, one index, everything included.
  React.useEffect(() => {
    /* NO `if (!buildInfo.ready) return;` HERE — that line was half of search-6.
       `search()` now parses before it waits, so a command or a reference answers
       immediately whatever the index is doing, and a TEXT query waits inside the
       engine exactly where it always did. Gating here as well would put the
       decision in two places and only one of them would know the query's kind. */
    const q = qTrim;
    // SRCH-6: a 1-char query floods the forward tokenizer with hundreds of title
    // prefix hits ("a" → every "A Warning"/"ABASEMENT"…). Require ≥2 alphanumerics
    // before the full search; the suggestions (above) still react at 1 char.
    if (chars(q) < 2) {setState(IDLE);return;}
    // Stale-query guard: the engine yields the main thread mid-search, so a
    // slow older query can resolve AFTER a newer one and silently overwrite
    // its results (and after unmount, setState into a dead screen). The
    // cleanup runs on every dep change, marking this effect's in-flight
    // promise stale — only the latest query's resolution commits.
    let stale = false;
    const typedAt = Date.now();
    // ...and the engine stops ranking for it at its next turn (sr7): typing a burst no longer ranks every prefix in full.
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    /* THE MEANING CAN COME AFTER THE SEARCH (sr11 S22 look, 2026-10-15). The on-device model starts when the page is
       idle, so a search typed in a session's first seconds ran on the words alone, and the screen kept that list until
       the query changed. Such a search (meaningLater) runs again once the model is ready: quietly, with no "Searching"
       and no error over the list it replaces; a list resumed on Back is ranked again the same way.
       ONE SEARCH FILLS EVERY TAB (2026-12-23): both sides, whatever tab is on, so a tab is picked at once and each says
       how many it holds. Measured the same as each side's own search (tools/search-bench/real.mjs, 'one pass'). */
    const run = (/** @type {boolean} */ quiet) => pickEngine().search(q, { ...searchedWith, limit: SEARCH_TOTAL_LIMIT, perVolume: /\s/.test(q) ? SEARCH_LIMIT : 0, signal: ctl ? ctl.signal : undefined }).then((/** @type {any} */ r) => {
      if (stale || (quiet && r.error)) return;
      // SRCH4: include the matched synonyms (when synonym search is on) so the
      // snippet highlights the word that actually surfaced the verse.
      const SD = /** @type {any} */ (window).VotSearchData;
      const stop = markStopWords(SD);
      // search-2: under a nav card `parsed` is the CARD's kind, so the snippet terms have to come from the text
      // reading of the same query or the hits arrive with nothing highlighted.
      const read = r.textQuery || r.parsed, words = r.parsedTerms || [];
      // `q`: the text this list answers (search200 B9 review); the box can be ahead of it, a key typed since.
      const done = {
        phase: 'done', memo, q, parsed: r.parsed, passage: r.passage || null, asked: r.asked || null, side: r.side, added: r.added, lacks: r.lacks || null, dated: r.dated || null,
        results: liftSeen(r.results || [], r.dated ? null : seen, (e, k) => { /** @type {any} */ (e).known = k.n === 2 ? 'marked' : k.ts ? 'opened ' + readWhen(k.ts) : ''; }),
        terms: expandSnippetTerms(read, words, SD && SD.SYNONYM_MAP, settings.searchSynonyms !== false, stop),
        // `stopTyped`: the small words typed, whose engine forms ("whom" for "who") a card leaves unmarked.
        stopTyped: typedStopWords(read, words, stop), said: words.filter((/** @type {string} */ t) => !isStopTerm(t, stop)).length,
        error: r.error ? String(r.error) : null, capped: r.capped || [], truncated: !!r.truncated, corrections: r.corrections || [], nearWords: r.nearWords || [],
        absent: r.absent || [], lost: r.lost || [], instead: r.instead || [], stopWordsOnly: !!r.stopWordsOnly, unquoted: r.unquoted || null, meaningLater: !!r.meaningLater,
      };
      /* WHAT IS SHOWN STAYS WHERE IT IS (lead 2026-12-22). A model that came late used to swap the list under the
         reader: the list keeps its order, and the texts the meaning adds come under it (`late`). */
      const shown = quiet && lastSearch && lastSearch.memo === memo && lastSearch.state.results.length ? lastSearch.state : null;
      const next = shown ? { ...shown, meaningLater: false, late: done.results.slice(0, LATE_FROM) } : done;
      const commit = () => {
        if (!r.error) lastSearch = { memo, q, typed, state: next };
        setState(next);
        if (r.meaningLater) rankWithMeaning();
      };
      /* A PAGE THAT SAYS "NOTHING" WAITS FOR THE TYPING TO REST. "in the" and "fe" hold nothing on the way to "in the
         beginning" and "feast", and the whole page flashed to say so between two letters. The next key cancels it. */
      if (quiet || done.error || done.results.length || (done.parsed && done.parsed.kind !== 'text')) commit();
      else if (Date.now() - typedAt >= NOTHING_RESTS_MS) commit();
      else restRef.current = setTimeout(commit, NOTHING_RESTS_MS - (Date.now() - typedAt));
    }).catch((/** @type {any} */ err) => {
      if (stale || quiet) return;
      setState({ ...IDLE, phase: 'done', memo, q, error: err?.message || String(err) });
    });
    const rankWithMeaning = () => {
      const E = pickEngine();
      if (E && typeof E.whenMeaningReady === 'function') E.whenMeaningReady().then((/** @type {boolean} */ ok) => { if (ok && !stale) run(true); });
    };
    if (resumedFrom.current === memo && lastSearch) {
      if (lastSearch.state.meaningLater) rankWithMeaning();
      return () => { stale = true; if (ctl) ctl.abort(); };
    }
    resumedFrom.current = null;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // W0 (micro-gap c): mark the search in-flight so the UI shows a
      // live-region indicator until the engine resolves. Prior results stay
      // on screen underneath (state.results is untouched here).
      setState((/** @type {any} */ s) => ({ ...s, phase: 'searching' }));
      run(false);
    }, 140);
    return () => {
      stale = true;
      if (ctl) ctl.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (restRef.current) clearTimeout(restRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- memo names the query and every setting a search is run with.
  }, [memo, again]);

  /* AN UPDATE'S RELOAD WAITS FOR THE KEYS TO REST (2026-12-22): a word half typed went with the page. Only while keys
     come (utils/update-hold.js); the search itself comes back after the reload (use-search.js). */
  React.useEffect(() => {
    const hold = /** @type {any} */ (window).holdUpdateReload;
    if (!query || typeof hold !== 'function') return undefined;
    const release = hold('search');
    const t = setTimeout(release, KEYS_REST_MS);
    return () => { clearTimeout(t); release(); };
  }, [query]);

  // The search the list on screen came from (see `done` above): its lists' keys and their memory.
  const listMemo = state.memo || memo;
  const answered = typeof state.q === 'string' ? state.q : qTrim;
  const isDone = !!qTrim && buildInfo.ready && state.phase === 'done';
  const wantSongs = isDone && tab === 'all';
  React.useEffect(() => {
    if (wantSongs && songCatalog && !songCatalog.loaded && !songCatalog.error) void songCatalog.load();
  }, [wantSongs, songCatalog]);

  const tabs = React.useMemo(() => tabsOf(state.results, state.passage, here), [state.results, state.passage, here]);
  /** Whether a tab may hold more than it shows: the engine cut its collection, or the whole, short. */
  const cut = (/** @type {string} */ k) => state.truncated || state.capped.some((/** @type {string} */ v) => (k === 'here' ? !!here && v === here.vol : (v === 'bible') === (k === 'scriptures')));
  const count = (/** @type {string} */ k) => matchCountLabel(tabs[/** @type {'here'} */ (k)].length, cut(k));
  const pickTab = (/** @type {string} */ k) => {
    if ((k === 'here') !== !!searchScope) onToggleScope();
    if (k !== 'here' && k !== (settings.searchCorpus || 'all')) onSettingsChange('searchCorpus', k);
  };
  // A new visit opens on All (search walk item 4): a tab picked once stayed picked on the next search, with no sign
  // until results came. A list resumed on Back keeps its tab, and so does one come back to.
  React.useEffect(() => {
    if (!cameBack && !resumed && (settings.searchCorpus || 'all') !== 'all') onSettingsChange('searchCorpus', 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  /* STUDY NOTES, CHAPTER SUMMARIES AND HEADINGS (Corbin 2026-10-23, DECISIONS item 5). The engine keeps them in an
     index of their own (searchNotes, search/notes-index.js), asked once the list is on screen, so the ranked results
     are the search's alone; All lists them as one closed group at its end. Only a search of words asks: a reference or a
     command has no words to find there. Keyed by the list's memo. */
  const [notes, setNotes] = React.useState(/** @type {{ memo: string, items: any[] }} */ ({ memo: '', items: [] }));
  React.useEffect(() => {
    if (state.phase !== 'done' || !state.memo || state.error || !state.parsed || state.parsed.kind !== 'text' || state.dated) return undefined;
    const E = pickEngine();
    if (!E || typeof E.searchNotes !== 'function') return undefined;
    let stale = false;
    const forMemo = state.memo;
    E.searchNotes(state.asked ? state.asked.topic : state.q, { translation: settings.translation || 'nkjv', useStopWords: settings.searchUseStopWords !== false, corpus: 'all', scope: null })
      .then((/** @type {any} */ items) => { if (!stale) setNotes({ memo: forMemo, items: Array.isArray(items) ? items : [] }); }).catch(() => {});
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the list's memo names the query and settings it was searched with.
  }, [state.memo, state.phase]);
  const noteItems = notes.memo && notes.memo === state.memo && state.parsed && state.parsed.kind === 'text' ? notes.items : [];

  /* A NEW SEARCH, OR ANOTHER TAB, LANDS AT THE TOP (search200 B2). Refining a query while scrolled down
     showed the new list from mid-list ("forgive one another" scrolled to 500, refined to
     "seventy times": the new list opened at 680). A list from a new search is a screen
     landing, the one-shot write LetterView makes on its own landing; it yields to
     scroll-restore, the lease's writer for a list resumed on Back (use-autoscroll.js), and
     a quiet re-rank keeps the search, so it keeps the place. */
  const screenRef = React.useRef(/** @type {HTMLDivElement|null} */ (null));
  const listKey = (/** @type {string|undefined} */ m) => (m ? m + '|' + tab : '');
  const landedFor = React.useRef(resumed ? listKey(memo) : '');
  React.useLayoutEffect(() => {
    const m = listKey(state.memo);
    if (!m || m === landedFor.current) return;
    const first = !landedFor.current;
    landedFor.current = m;
    if (document.body.classList.contains('scroll-restoring')) return;
    const sc = screenRef.current && screenRef.current.closest('.screen-scroll');
    if (sc && typeof sc.scrollTo === 'function') sc.scrollTo({ top: first && cameBack && cameBack.memo === state.memo ? placeTarget(sc, cameBack.at).y : 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- listKey reads the tab, which is listed.
  }, [state.memo, tab, cameBack]);

  // Handle command-kind parsed results. A command runs once: the box is cleared before the command acts, so
  // reopening Search never replays a typed "/home" or "/rebuild index" (the query outlives the screen otherwise).
  React.useEffect(() => {
    if (state.parsed && state.parsed.kind === 'command') {
      if (onQueryChange) onQueryChange('');
      // "/help" (Search help, s-slash): the empty screen is the help, its line on what to type and its shortcuts.
      if (state.parsed.action === 'help') return;
      if (onCommand) onCommand(state.parsed.action);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: effect should fire only when parsed-result changes. Adding onCommand would re-fire on every parent re-render that rebuilds the callback, calling the command handler multiple times for the same parsed.command. Closure always picks up the latest onCommand at the point state.parsed actually changes.
  }, [state.parsed]);

  // [8] Book order — a client-side view over a tab's own list: verses by book, chapter and verse, a collection's letters
  // by their number, the collections in the site's order (Brianna, 2026-09-26). The order holds while the query is refined
  // (search200 audit 146) and starts over once the box is cleared.
  const [sortMode, setSortMode] = React.useState(keptList.sort || 'relevance'); // 'relevance' | 'canonical'
  const [sortOpen, setSortOpen] = React.useState(false);
  const [kind, setKind] = React.useState(/** @type {string} */ (keptList.kind || ''));   // of the Volumes' second row
  const [showLoose, setShowLoose] = React.useState(false);
  React.useEffect(() => { if (!qTrim) { setSortMode('relevance'); setKind(''); } setShowLoose(false); }, [qTrim]);
  React.useEffect(() => { if (state.memo) remember(state.memo, 'list', { sort: sortMode, kind, open: suggestOpen }); }, [state.memo, sortMode, kind, suggestOpen]);
  const bookOrder = sortMode === 'canonical' && tab !== 'all';

  // Build "direct" fake entries from parsed ref/passage/book (shown at top before results).
  const named = state.parsed && NAV_KINDS.indexOf(state.parsed.kind) >= 0 ? state.parsed : null;
  /* A REFERENCE TYPED WITH ITS TRANSLATION (2026-12-23): "rev 22:12 kjv" quotes the KJV and opens in it for the visit, as a verse its KJV
     wording found does (utils/kjv-visit.js). */
  const typedIn = React.useMemo(() => (named && named.kind === 'ref-bible' && typeof TRANSLATION_OPTIONS !== 'undefined' ? editionAsked(answered, TRANSLATION_OPTIONS) : null), [named, answered]);
  const visit = (typedIn && typedIn.id !== translation && typedIn.id) || '';
  const [, loaded] = React.useState(0);
  React.useEffect(() => {
    if (!visit) return undefined;
    let live = true;
    const letGo = holdTranslation(visit);
    if (!isTranslationLoaded(visit)) loadTranslation(visit).then(() => { if (live) loaded((n) => n + 1); });
    return () => { live = false; letGo(); };
  }, [visit]);
  const shown = visit && isTranslationLoaded(visit) ? visit : translation || 'nkjv';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready: the Bible loads with the index.
  const lacking = React.useMemo(() => (side === 'volumes' || refQuote(named, shown) ? null : placeMissing(named)), [named, side, shown, buildInfo.ready]);
  const directEntries = React.useMemo(() => {
    const p = lacking ? lacking.ref : named;
    if (!p || (side && side !== (p.kind === 'ref-letter' ? 'volumes' : 'scriptures'))) return [];
    const out = [];
    if (p.kind === 'ref-bible' || p.kind === 'named-passage') {
      const lbl = placeLabel(p);
      const quote = refQuote(p, shown);
      out.push({ __direct: true, __label: lbl, __sub: quote || placeLine(p), __quote: !!quote,
        __trans: [quote ? refWords(p, shown) : shown === visit ? translationLabel(shown) : '', typedIn && !typedIn.id ? typedIn.name + ' is not in the app' : ''].filter(Boolean).join(' · '),
        ref: visit ? { ...p, edition: visit } : p });
    } else if (p.kind === 'ref-letter') {
      const lr = letterRefCards(p, /** @type {any} */ (window).VotSearchData, window);
      for (const c of lr.cards) out.push({ __direct: true, ...c });
    } else if (p.kind === 'ref-book') {
      out.push({ __direct: true, __label: p.bookTitle, __sub: placeLine(p), ref: p });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready: the collections' letters load with the index, and the cards read them off window.
  }, [named, lacking, side, settings.translation, buildInfo.ready, typedIn, shown]);

  // A letter reference to a letter that is not there says so, instead of a card that does nothing.
  const letterRefMissing = React.useMemo(() => {
    const p = named;
    if (!p || p.kind !== 'ref-letter' || side === 'scriptures') return null;
    return letterRefCards(p, /** @type {any} */ (window).VotSearchData, window).missing;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready: as above, the letters load with the index.
  }, [named, side, buildInfo.ready]);

  /* A PAGE OF THE APP NAMED WHOLE ("volume 3", "bookmarks") is offered over the results once the list that offers it as it
     is typed has closed. */
  const place = suggestOpen ? null : placeNamed(qTrim, places);

  /* THE TEXTS THE WORDS DO NOT REACH. A tab with nothing of its own shows what is nearest in meaning, and so does a search
     that found nothing anywhere, with the query trimmed to the words some text holds; above the model's floor alone
     (srch-empty.js). A book's tab whose verses the one search cut short ("lord" in Genesis) is searched by itself. Asked
     for once for each search and tab. */
  const pending = isDone && answered !== qTrim && chars(qTrim) >= 2;
  const searchKind = state.parsed ? state.parsed.kind : '';
  // a passage's name is words too ("zacchaeus": the Volumes hold none of them), but the Bible answers it, whatever its words
  const words = isDone && !pending && !state.error && !state.stopWordsOnly && (searchKind === 'text' || searchKind === 'named-passage');
  const mine = tab === 'all' ? state.results : tabs[/** @type {'here'} */ (tab)];
  const deeper = words && tab === 'here' && cut('here');
  const askFor = deeper || (words && !mine.length) ? listKey(state.memo) : '';
  const [asked, setAsked] = React.useState(/** @type {{ for: string, fewer: string, near: any[], list: any[], done?: boolean }} */ ({ for: '', fewer: '', near: [], list: [] }));
  React.useEffect(() => {
    const E = pickEngine();
    if (!askFor || !E) return undefined;
    let stale = false;
    const q = answered, scope = tab === 'here' ? searchScope : null, corpus = tab === 'here' ? 'all' : tab;
    setAsked({ for: askFor, fewer: '', near: [], list: [] });
    const put = (/** @type {any} */ part) => { if (!stale) setAsked((a) => (a.for === askFor ? { ...a, ...part } : a)); };
    if (deeper) {
      // a question or an everyday word is searched here as it was in the one search
      const by = state.asked || {}, told = (here && here.side === 'scriptures' && by.from) || by.topic || q;
      E.search(told, { ...searchedWith, scope, limit: SEARCH_TOTAL_LIMIT }).then((/** @type {any} */ r) => put({ list: (r && r.results) || [], done: true })).catch(() => put({ done: true }));
      return () => { stale = true; };
    }
    const stop = markStopWords(/** @type {any} */ (window).VotSearchData);
    const fewer = state.results.length ? '' : fewerWords(q, (w) => isStopTerm(w, stop), typeof E.knows === 'function' ? E.knows : null);
    if (fewer) E.search(fewer, { ...searchedWith, limit: 1, perVolume: 1 }).then((/** @type {any} */ r) => { if (r && r.results && r.results.length) put({ fewer }); }).catch(() => {});
    if (typeof E.nearest === 'function') {
      const ready = typeof E.whenMeaningReady === 'function' ? E.whenMeaningReady() : Promise.resolve(true);
      ready.then((/** @type {boolean} */ ok) => (ok && !stale ? E.nearest(q, { corpus, scope, limit: NEAREST_SHOWN * 2 }) : []))
        .then((/** @type {any[]} */ n) => put({ near: nearestShown(n) })).catch(() => {});
    }
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- askFor is the search and the tab; what else it reads is theirs.
  }, [askFor]);
  const got = askFor && asked.for === askFor ? asked : { fewer: '', near: [], list: [], done: false };
  const looking = deeper && !got.done;   // the book's own search is on its way: nothing is said of it, or shown beside it, until then
  const list = got.list.length ? got.list : mine;

  /* WHAT ALL SHOWS (search/page-order.js), one card a text: a Holy Days entry reprints its letter word for word, and both
     took a place among the first. A reprint of another standing whose shown passage is the card's, or a copy of its text,
     folds under it, "Also in …" (srch-reprints.js, search200 UX B10 2). */
  const fold = (/** @type {any[]} */ entries, /** @type {number} */ take) => foldReprints(entries, (e) => cardPassage(e, state.terms, state.stopTyped), state.terms,
    { take, reach: 30, keeps: (e) => !!e.doc.title && passageKey(e.doc.title) === passageKey(answered) });
  const lacked = /** @type {string[]} */ ((tab !== 'here' && !(tab === 'scriptures' && searchKind === 'named-passage') && state.lacks && state.lacks[tab]) || []);
  const sides = React.useMemo(() => {
    if (!state.results.length || tab !== 'all') return [];
    return pageSides(state, 'all').map((s) => {
      if (s.side !== 'volumes') return { ...s, cards: s.entries.slice(0, s.shown).map((entry) => ({ entry, also: /** @type {any[]} */ ([]) })) };
      return { ...s, cards: fold(s.entries, s.shown) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `fold` reads the state.
  }, [state, tab]);
  /* The texts a late model added (`late`, above), without those already shown: under the sections, so no card moves. */
  const late = React.useMemo(() => {
    if (tab !== 'all' || !state.late) return [];
    const had = new Set(sides.flatMap((s) => s.cards.flatMap((c) => [c.entry].concat(c.also))).concat(state.results.slice(0, LATE_FROM)).map((e) => docKey(e.doc)));
    return state.late.filter((/** @type {any} */ e) => !had.has(docKey(e.doc))).slice(0, 3);
  }, [state.late, state.results, sides, tab]);

  /* A TAB'S OWN LIST: every text of it, best first or in book order, ten at a time. The Volumes narrow further by the kind
     of text; both sides keep to the texts that say the typed words in a row ("living water" is in 15 of the 341 texts
     with one of its words). Best first, the Volumes fold their reprints as All does. Book order on a passage search (sr13:
     "I am The Lord and I do not change" opened on Genesis 4:9) lists the close matches first, the engine's `close`
     marks, and the rest behind one line. */
  const kinds = tab === 'volumes' && list.length > PAGE ? kindsOf(list) : [];
  const says = tab !== 'all' && words && !state.asked && list.length > PAGE ? list.filter((/** @type {any} */ e) => e.says) : [];
  if (says.length && says.length < list.length) kinds.unshift({ id: SAYS, label: 'Exact words', n: says.length });
  const picked = !kinds.some((k) => k.id === kind) ? list : kind === SAYS ? says : list.filter((e) => e.doc.kind === kind);
  const cards = React.useMemo(() => (tab === 'volumes' && !bookOrder && (!kind || kind === SAYS) ? fold(picked, picked.length) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `picked` is the list and its kind.
    [list, kind, tab, bookOrder]);
  const books = React.useMemo(() => {
    if (!bookOrder) return null;
    const own = picked.filter((e) => e.doc.kind !== 'passage');   // (its verses are in the list)
    const isClose = (/** @type {any} */ e) => e.close === true;
    const split = own.some(isClose) && own.some((e) => e.close === false);
    const inOrder = (/** @type {any[]} */ of) => (tab === 'volumes'
      ? groupInSiteOrder(of, srchGroupKey, SRCH_GROUP_META).map((g) => ({ key: g.key, items: srchSortCanonical(g.items, SRCH_CANONICAL_BOOK_INDEX) }))
      : [{ key: '', items: srchSortCanonical(of, SRCH_CANONICAL_BOOK_INDEX) }]);
    return { close: inOrder(split ? own.filter(isClose) : own), loose: split ? inOrder(own.filter((e) => !isClose(e))) : [], looseCount: split ? own.filter((e) => !isClose(e)).length : 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `picked` is the list and its kind.
  }, [bookOrder, list, kind, tab]);

  // Recent searches (gated by the existing history privacy toggle). Refresh
  // whenever the box is empty (mount / clear / back-to-empty) so the list also
  // reflects a "/clear history".
  React.useEffect(() => {
    if (!query && typeof window.getRecentSearches === 'function') setRecents(window.getRecentSearches());
  }, [query]);

  // Record a query as "recent" only on an explicit commit (Enter or tapping a
  // result) — never per keystroke. Needs >=2 letters or digits (any script: a Greek or Hebrew word
  // counted none under [a-z0-9] and was never kept, sweep low) + history enabled.
  // A search done for this very text that found nothing (no result, no reference card) is not kept: its
  // chip only led back to "No results" (search200 audit 143). One still running is kept, as before.
  const recordSearch = (q = qTrim) => {
    if (settings.historyEnabled === false || chars(q) < 2) return;
    if (q === qTrim && isDone && answered === q && !state.error && !state.results.length && !directEntries.length) return;
    if (typeof window.addRecentSearch === 'function') setRecents(window.addRecentSearch(q));
  };

  // The query's terms ride along so the dispatcher can cut the matched excerpt
  // out of the doc and land the reader ON the passage (use-search.js).
  // `state.stopTyped`: the landing's find pill finds what the card marked (search200 UX D6).
  const handleSelect = (/** @type {any} */ entry) => { recordSearch(); onSelect(entry, state.terms, state.asked ? state.asked.topic : qTrim, state.stopTyped); };
  /* feat-audit 5 (hub ruling 11-28): the reader's own bookmarks, notes and journal entries that hold the search, read
     from the stores on this device (search-yours.js), under All only; SrchYours draws them first (under a named passage's card). */
  const yoursRows = React.useMemo(() => {
    if (tab !== 'all' || state.phase !== 'done' || !state.parsed || !/^(text|named-passage)$/.test(state.parsed.kind)) return [];
    const g = /** @type {any} */ (globalThis);
    return findYours(String(state.q || ''), {
      bookmarks: g.BookmarkStore && g.BookmarkStore.all ? g.BookmarkStore.all() : [],
      notes: g.NoteStore && g.NoteStore.list ? g.NoteStore.list() : [],
      journal: g.JournalStore && g.JournalStore.all ? g.JournalStore.all() : [],
      entryTitle: g.JournalHelpers && g.JournalHelpers.entryDisplayTitle ? (/** @type {any} */ e) => g.JournalHelpers.entryDisplayTitle(e) : undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the list's memo names the query it was searched with.
  }, [state.memo, state.phase, tab]);
  /** @param {any} r */
  const openYours = (r) => {
    recordSearch();
    if (r.kind === 'journal') { if (onOpenJournal) onOpenJournal(r.entryId); }
    else if (r.endpoint && onOpenCite) onOpenCite(r.endpoint);
  };

  // The box keeps the focus: the button that cleared it goes away with the query,
  // and the focus went with it (the keyboard closed under the reader's thumb).
  const clearQuery = () => {
    onQueryChange('');
    if (inputRef.current) inputRef.current.focus();
  };
  /** Search a text the reader picked (a recent one, a pick, a correction): as Enter is, the typing is done. */
  const searchFor = (/** @type {string} */ q) => {
    setClosedFor(q);
    onQueryChange(q);
    if (inputRef.current && deviceWord() !== 'computer') inputRef.current.blur();
  };
  /* A TAP ON A SUGGESTION OPENS THE THING; the word being typed, and a "/" shortcut, go in the box. */
  const pickSuggestion = (/** @type {any} */ s) => {
    if (s.kind === 'word' || s.kind === 'command') { searchFor(s.query); return; }
    if (s.go) { if (onOpenPlace) onOpenPlace(s.go); return; }
    recordSearch(s.label);
    if (s.doc) onSelect({ doc: s.doc }, [], '', []);
    else onSelect({ __direct: true, ref: pickEngine().parse(s.query, { corpus: 'all' }) }, [], '', []);
  };

  /* WA3 (s-inpage, X-hidden row 67): opened from a letter or a chapter, one row finds the words in it. The row
     is the search's own result for that text (FindInUnit marks every place on landing), so it shows only when the
     text holds them. `searchContext.at` is where the reader was (use-search.js). */
  const at = searchContext && searchContext.at;
  const findHere = React.useMemo(() => {
    if (!at || !state.results.length) return null;
    const hit = state.results.find((/** @type {any} */ e) => {
      const d = e.doc || {};
      if (at.letterId) return d.letterId === at.letterId && (!searchContext.volumeId || d.volumeId === searchContext.volumeId) && d.kind !== 'study-note';
      return at.bookId && at.chapterNum && d.kind === 'verse' && d.bookId === at.bookId && Number(d.chapterNum) === Number(at.chapterNum);
    });
    // Only when the find pill will count a place there, by the words it is handed (use-search.js excerptAnchor): a
    // meaning match whose words hold none opened the letter with nothing found (search walk item 3, "wheat and tares").
    const sm = /** @type {any} */ (window).VotSearchMini;
    if (hit && sm && typeof sm.findPlaces === 'function' && hit.doc && hit.doc.text) {
      const own = Array.isArray(state.terms) ? state.terms : [];
      const forms = Array.isArray(hit.terms) ? hit.terms.filter((/** @type {string} */ t) => own.indexOf(t) < 0) : [];
      const marked = own.concat(formsToMark(forms, own, Array.isArray(state.stopTyped) ? state.stopTyped : []));
      if (!marked.length || !sm.findPlaces(hit.doc.text, marked, 120, own).length) return null;
    }
    if (!hit) return null;
    const d = hit.doc;
    const noun = d.kind === 'verse' ? 'chapter' : PLACE_UNIT[d.kind] || 'entry';
    const h = cardHeads(d);
    const where = d.kind === 'verse' ? chapterName(d.bookTitle || (searchContext && searchContext.label) || '', d.chapterNum)
      : [h.headline, h.locLine || (searchContext && searchContext.label)].filter(Boolean).join(' · ');
    return { entry: hit, noun, where };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` is part of searchContext.
  }, [searchContext, state.results, state.terms, state.stopTyped]);

  const handleKey = (/** @type {any} */ e) => {
    // A keyboard still composing a word (an IME) owns its keys, Enter among them.
    if (e.nativeEvent && e.nativeEvent.isComposing) return;
    const key = e.key;
    // With the suggestions closed, Down goes to the results.
    if (!suggestOpen && stepResult(e, screenRef.current, inputRef.current)) { e.preventDefault(); return; }
    // The arrow keys walk the suggestions (search200 B3), round from either end; the box keeps the focus.
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const n = suggestions.length;
      if (!n) return;
      e.preventDefault();
      if (!suggestOpen) { setClosedFor(null); setActiveSug(key === 'ArrowDown' ? 0 : n - 1); return; }
      setActiveSug((a) => (key === 'ArrowDown' ? (a + 1) % n : (a <= 0 ? n - 1 : a - 1)));
      return;
    }
    if (key === 'Enter') {
      if (suggestOpen && activeSug >= 0 && suggestions[activeSug]) { e.preventDefault(); pickSuggestion(suggestions[activeSug]); return; }
      // Enter is the search done (search200 B3): the list closes, and the box lets go of the
      // focus, so the keyboard stops covering about 40% of the results. At a computer nothing
      // is covered: the box keeps it, and Down goes to the first result.
      recordSearch();
      closeSuggest();
      if (inputRef.current && deviceWord() !== 'computer') inputRef.current.blur();
      return;
    }
    if (key === 'Escape') {
      // A search box clears itself on Escape as well: closing the suggestions
      // emptied the query.
      e.preventDefault();
      if (suggestOpen) closeSuggest();
      else if (query) clearQuery();
      else onBack();
    }
  };

  // Fuzzy book suggestion for did-you-mean — very conservative.
  // Only fires when the query is a SHORT single-token that plausibly looks
  // like a mistyped book name (≥4 chars, no spaces, no results, no ref parse).
  // It reads the text the list answers (`state.q`), not the box (search200 UX D8): a key
  // typed since put "No results for “gensisx”" up before "gensisx" was searched.
  const bookMeant = React.useMemo(() => {
    const q = answered;
    if (!words || state.results.length || q.length < 4 || q.length > 15 || /[\s0-9:.,;-]/.test(q) || (state.absent && state.absent.length)) return '';   // (a real word: "pork" is no slip of Proverbs)
    const guess = pickEngine().fuzzyBookSuggest(q);
    const name = guess ? window.VotSearchData.BOOK_DISPLAY[guess] || guess : '';
    return name.toLowerCase() === q.toLowerCase() ? '' : name;
  }, [words, state.results.length, answered, state.absent]);

  /* ONE LINE SAYS WHAT WAS SEARCHED, when it is not what was typed: the topic a question asks about, a slip put right, a
     word no text holds, a quote no text holds whole; and a side's tab says when no text of that side has the word. */
  const absent = /** @type {string[]} */ (state.absent || []);
  // a word no text holds and none like it ("zorbplex"), too; the one still being typed only once the typing is done
  const gone = absent.concat((state.lost || []).filter((/** @type {string} */ w) => !suggestOpen || !answered.toLowerCase().endsWith(w)));
  const unsaid = gone.length > 0 && gone.length >= (state.said || Infinity);   // no text says any of it: the list is by meaning
  const fixed = (/** @type {any[]} */ fixes) => { const to = fixes.length ? correctedQuery(answered, fixes) : ''; return to === answered ? '' : to; };
  /* "Search desert instead" (2026-12-22): the held word an absent word may be a slip of (`instead`), never searched for
     the reader, one tap away, the whole line put right with it. "Did you mean" (search W6, P10): a near spelling the
     engine did not use (nearWords), offered where the search found nothing close. */
  const instead = fixed((state.instead || []).length ? state.instead.concat(state.corrections, state.nearWords || []) : []);
  const near = instead ? '' : fixed(state.nearWords || []);
  const toTap = (/** @type {string} */ q) => ({ say: q, go: () => searchFor(q) });
  const line = /** @type {Line} */ (!isDone || pending || state.error ? [] : letterRefMissing ? [letterRefMissing] : lacking ? [lacking.say]
    : state.stopWordsOnly ? ['“' + answered + '” is in nearly every verse and letter. Add another word to search.']
    : !state.results.length ? []
    : state.dated ? datedLine(state.dated)
    : state.asked ? ['Showing ', { b: state.asked.topic }, state.asked.from ? ' for “' + state.asked.from + '”. ' : '. ',
      { say: state.asked.from ? 'Search “' + state.asked.from + '” itself' : 'Search all the words', go: () => { closeSuggest(); setTypedFor(qTrim); } }]
    : gone.length ? [gone.length > 3 ? 'No text has most of these words. ' : 'No text has ' + quoted(gone) + '. ', ...(instead ? ['Search ', toTap(instead), ' instead.'] : [unsaid ? 'These are the nearest by meaning.' : 'Showing results for the other words.'])]
    : state.corrections.length ? ['Showing ', { b: fixed(state.corrections) || answered }, ' for “' + answered + '”.']
    : state.unquoted ? ['No exact match for “' + state.unquoted + '”. Showing results for its words.']
    : near ? ['Did you mean ', toTap(near), '?'] : []);
  const ofBible = tab === 'scriptures' || (tab === 'here' && !!here && here.side === 'scriptures');
  const texts = got.near.length ? got.near : list;
  const onTopic = !!got.near.length || lacked.length >= (state.said || 1);   // no text of the tab says a typed word
  const about = !texts.length ? '' : onTopic
    ? (ofBible ? ' These verses are about it.' : ' These are about it.') : ' Showing results for the other words.';
  // a reference or a passage's name typed under the other side's tab ("john 3:16" in the Volumes: the letters that cite it)
  const elsewhere = isDone && !pending && !state.error && !!named && !letterRefMissing && !directEntries.length && !list.length;
  const cited = useLettersCiting(elsewhere && tab === 'volumes' ? citedPlace(named) : null);
  const citing = cited.letters || [];
  const uncited = !!cited.key && !cited.letters && cited.failed;   // the file did not come: the tab was left empty, for good
  const sideLine = (cited.key && (!cited.letters || citing.length)) || looking || tab === 'all' || (elsewhere ? false : !words || !state.results.length || (list.length && !lacked.length)) ? ''
    : lacked.length ? (tab === 'scriptures' ? 'No verse has ' : 'Nothing in the Volumes has ') + quoted(lacked) + '.' + about
    : 'Nothing for “' + answered + '” in ' + (tab === 'here' && here ? here.label : SIDE[tab]) + '.' + about;
  const nothing = words && !state.results.length && !named;
  const noneLine = /** @type {Line} */ (!nothing ? [] : [absent.length && absent.length === state.said ? 'No text has ' + quoted(absent) + '. ' : 'Nothing for “' + answered + '”. ',
    ...(bookMeant ? ['Did you mean ', toTap(bookMeant), '?'] : instead ? ['Search ', toTap(instead), ' instead.'] : near ? ['Did you mean ', toTap(near), '?']
      : got.fewer ? ['Try fewer words: ', toTap(got.fewer)] : ['Try another word for it, or a place such as John 3:16.'])]);

  /* WHAT A SCREEN READER HEARS (search200 B9). One region stays in the screen from the first frame and says each step in
     the screen's own words; a quiet re-rank says the same count again, so it says nothing new. A VERDICT NAMES THE TEXT
     SEARCHED (B9 review): in the 140 ms before a key's search runs, the box is ahead of the list, so text still waiting for
     its search is "Searching…", said once. */
  const listed = (/** @type {number} */ n, /** @type {string} */ label) => label + ' ' + (ofBible ? (n === 1 ? 'verse' : 'verses') : n === 1 ? 'match' : 'matches');
  const listCount = listed(picked.length, matchCountLabel(picked.length, picked === mine && tab !== 'all' && cut(tab)));
  let liveText = '';
  if (qTrim && !/[\p{L}\p{N}]/u.test(qTrim)) liveText = TYPE_SOMETHING;
  else if (qTrim && buildInfo.ready && (state.phase === 'searching' || pending)) liveText = 'Searching…';
  else if (isDone && state.error) liveText = 'Search didn’t work: ' + state.error;
  else if (isDone) {
    const found = (/** @type {string} */ k) => (tabs[/** @type {'here'} */ (k)].length ? count(k) + ' in ' + SIDE[k] : '');
    liveText = directEntries.map((d) => d.__label + '.').concat(citing.length ? citedBy(citing).said + '.' : uncited ? 'Couldn’t load the letters.' : '', lineText(line), sideLine, lineText(noneLine),
      tab !== 'all' ? (list.length ? listCount + '.' : '') : [found('scriptures'), found('volumes')].filter(Boolean).join(', ') + (state.results.length ? '.' : '')).filter(Boolean).join(' ');
  }

  const card = (/** @type {string} */ slot, /** @type {any} */ more) => (/** @type {any} */ e, /** @type {number} */ i) => (
    <SrchCard key={docKey(e.doc) + '|' + i} entry={e} terms={state.terms} stopTyped={state.stopTyped} onSelect={handleSelect} memo={listMemo} where={slot} place={slot + '|' + i} {...more} />
  );
  const quiet = unsaid ? { why: '' } : {};   // the line over the list says how they matched
  const section = (/** @type {typeof sides[number]} */ s) => {
    const all = s.entries.length > s.cards.reduce((n, c) => n + 1 + c.also.length, 0);
    return (
      <React.Fragment key={s.side}>
        <SectionLabel aside={all ? <>All {count(s.side)}<UiIcon name="chev" size="sm" /></> : undefined} onAside={() => pickTab(s.side)}
          asideLabel={'All ' + count(s.side) + ' in ' + SIDE[s.side]}>{SIDE_LABEL[s.side]}</SectionLabel>
        <div className="srch-cards is-few">{s.cards.map((c, i) => card(tab + '|' + s.side, { lite: true, also: c.also.length ? c.also : undefined, ...quiet })(c.entry, i))}</div>
      </React.Fragment>
    );
  };
  const listCard = sideLine && onTopic ? { why: '' } : quiet;
  /** A tab's list in book order: the Volumes by collection, each open with its first ten; a book or the Bible in one run. */
  const inBooks = (/** @type {Array<{ key: string, items: any[] }>} */ groups, /** @type {string} */ view) => (groups.length === 1
    ? <PagedList key={view + listKey(listMemo) + kind} entries={groups[0].items} memo={listMemo} slot={'page|' + view + '|' + tab + kind} card={card(view, listCard)} />
    : (
      <div className="srch-groups">
        {groups.map((g) => (
          <SrchGroup key={g.key + '|' + listMemo + '|' + view} gkey={g.key} items={g.items} capped={state.truncated || state.capped.indexOf(g.key) >= 0} terms={state.terms} stopTyped={state.stopTyped}
            onSelect={handleSelect} memo={listMemo} view={view} />
        ))}
      </div>
    ));

  return (
    /* NOT LibraryNav (documented exception): the search input row REPLACES the
       whole right half of the nav — no Home, no icon cluster — and app.css:319
       exempts this screen from the right-cluster anchor via :not(:has(~ .srch-input-row)). */
    <ScreenLayout hideTabsBtn={true} navChildren={
      <>
        {/* lw-check-7: Back says where it goes, as every other bar's Back does ("Back" alone told a TalkBack reader nothing). */}
        <button className="nav-home nav-back-icon" onClick={onBack} title={'Back to ' + backLabel} aria-label={'Back to ' + backLabel}><UiIcon name="back" /></button>
        <div className="srch-input-row">
          <span className="srch-field-ic" aria-hidden="true"><UiIcon name="search" size="sm" /></span>
          {/* C2-C [C8]: the app's PRIMARY search field named itself only by
              placeholder — which a screen reader stops announcing the moment
              a character is typed, and which nothing announces on a field
              restored with a query already in it. */}
          {/* search200 B3: a combobox over the suggestions' listbox (the ARIA 1.2
              pattern): the focus stays in the box, which names the option the
              arrow keys are on. */}
          <input
            ref={inputRef}
            className="search-input"
            type="search"
            role="combobox"
            aria-label="Search"
            aria-autocomplete="list"
            aria-expanded={suggestOpen}
            aria-controls={suggestOpen ? 'srch-suggest-list' : undefined}
            aria-activedescendant={suggestOpen && activeSug >= 0 ? 'srch-sug-' + activeSug : undefined}
            enterKeyHint="search"
            placeholder={PLACEHOLDER[tab] || PLACEHOLDER.all}
            value={query}
            onChange={(e) => { setClosedFor(null); onQueryChange(e.target.value); }}
            onClick={tapRestored}
            onKeyDown={handleKey}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          {/* …and its clear button announced as the bare glyph "✕". */}
          {query ? <button className="srch-clear-btn" onClick={clearQuery} title="Clear search" aria-label="Clear search"><UiIcon name="x" size="sm" /></button> : null}
        </div>
      </>
    }>
      <div className="search-screen" ref={screenRef} onKeyDown={(e) => { if (stepResult(e, screenRef.current, inputRef.current)) e.preventDefault(); }}>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{liveText}</div>

        {/* The sides, and the place he came from, from the start, each with how many it holds once something is searched. */}
        <div className="srch-corpus-row" role="tablist" aria-label="Where to search">
          {[['all', 'All'], ['scriptures', 'Bible'], ['volumes', 'Volumes'], ...(here ? [['here', here.short]] : [])].map(([k, label]) => {
            const n = k !== 'all' && qTrim && tabs[/** @type {'here'} */ (k)].length ? count(k) : '';
            return (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={'srch-corpus-btn' + (tab === k ? ' active' : '')} style={/** @type {any} */ ({ '--n': n.length })} onClick={() => pickTab(k)}>
                {label.length < 13 ? label.replace(/ /g, '\u00a0') : label}{n ? <> <span className="srch-tab-n">{n}</span></> : null}
              </button>
            );
          })}
          {/* W0 (micro-gap c): a search under way; for the eye, as the status region says "Searching…" (search200 B9). */}
          {qTrim && buildInfo.ready && state.phase === 'searching' ? <span className="srch-busy" aria-hidden="true" /> : null}
        </div>

        {buildInfo.error && <div className="srch-error">{buildInfo.error}</div>}
        {buildInfo.building ? (
          <div className="srch-progress">
            <span>Getting search ready…{buildInfo.progress ? ' ' + buildInfo.progress.done.toLocaleString() + ' of ' + buildInfo.progress.total.toLocaleString() : ''}</span>
            {buildInfo.progress ? (
              <div className="srch-progress-bar">
                <div className="srch-progress-bar-fill" style={{ width: 100 * buildInfo.progress.done / Math.max(1, buildInfo.progress.total) + '%' }} />
              </div>
            ) : null}
          </div>
        ) : null}

        {suggestOpen ? <SrchSuggest rows={suggestions} active={activeSug} onPick={pickSuggestion} /> : null}

        {state.error && <div className="srch-error">Search didn’t work: {state.error}</div>}

        {(!query || (chars(qTrim) === 1 && !suggestOpen && !place)) && buildInfo.ready ? (
          <SrchStart title={PLACEHOLDER[tab]} side={tab} recents={settings.historyEnabled === false ? [] : recents} setRecents={setRecents} onPick={searchFor}
            doors={[['shuffle', 'Surprise me', () => { if (onCommand) onCommand('random'); }], ['cal', 'Reading plans', onOpenPlans ? () => onOpenPlans() : null],
              ['music', 'Songs of the Letters', onOpenSongs ? () => onOpenSongs('') : null]]} />
        ) : null}

        {/* Nothing to search for: an emoji or punctuation alone left a blank screen. */}
        {qTrim && !/[\p{L}\p{N}]/u.test(qTrim) && !suggestOpen ? <p className="srch-line">{TYPE_SOMETHING}</p> : null}

        {line.length ? <p className="srch-line">{lineOf(line)}</p> : null}
        {sideLine ? <p className="srch-line">{sideLine}</p> : null}

        {place ? (
          <ListGroup ariaLabel="Go to" className="srch-place-named">
            <ListRow noLead one title={place.label} value="Open" onClick={() => { if (onOpenPlace) onOpenPlace(place.go); }} />
          </ListGroup>
        ) : null}

        {directEntries.length > 0 && (
          <div className="srch-direct">
            {directEntries.map((d, i) => (
              <SrchCard key={'d' + i} entry={d} terms={[]} onSelect={handleSelect} isDirect={true} listenRef={listenRef} memo={listMemo} onOpenCite={onOpenCite} />
            ))}
          </div>
        )}

        {citing.length ? (
          <>
            <SectionLabel>{lettersFor(named, placeLabel(named), citedBy(citing).kinds)}</SectionLabel>
            <div className="srch-cards"><CitingLetters letters={citing} onOpenCite={onOpenCite} /></div>
          </>
        ) : uncited ? <EmptyState title="Couldn’t load the letters" text="Check your connection, then try again." action={{ label: 'Try again', onClick: cited.retry }} /> : null}

        {yoursRows.length > 0 ? <SrchYours key={'yours|' + listMemo} rows={yoursRows} onOpen={openYours} /> : null}

        {sides.map(section)}
        {late.length ? (
          <>
            <SectionLabel>More, by meaning</SectionLabel>
            <div className="srch-cards is-few">{late.map(card('late', { lite: true }))}</div>
          </>
        ) : null}

        {tab !== 'all' && list.length ? (
          <>
            <div className="srch-list-head">
              <span className="srch-count">{listCount}</span>
              {/* One "Relevance ⌄" control, which opens the two orders as a choice (FA, s-results). */}
              {picked.length > 1 ? (
                <ValueTool name="Order" value={bookOrder ? 'Book order' : 'Relevance'} onClick={() => setSortOpen(true)} />
              ) : null}
            </div>
            {kinds.length ? (
              <div className="ui-chips srch-kinds" role="group" aria-label="Kinds of text">
                {kinds.map((k) => (
                  <Chip key={k.id} on={k.id === kind} onClick={() => setKind(k.id === kind ? '' : k.id)}>{k.label}<span className="srch-tab-n">{k.n.toLocaleString('en-US')}</span></Chip>
                ))}
              </div>
            ) : null}
            {!books ? <PagedList key={listKey(listMemo) + kind} entries={cards || picked} memo={listMemo} slot={'page|' + tab + kind}
              card={cards ? (c, i) => card(tab, c.also.length ? { ...listCard, also: c.also } : listCard)(c.entry, i) : card(tab, listCard)} /> : (
              <>
                {inBooks(books.close, 'book')}
                {!books.looseCount ? null : showLoose ? (
                  <>
                    <SectionLabel>Partial matches</SectionLabel>
                    {inBooks(books.loose, 'book-more')}
                  </>
                ) : (
                  <div className="srch-cards">
                    <button type="button" className="srch-group-more" onClick={() => setShowLoose(true)}>
                      Show {books.looseCount.toLocaleString('en-US')} partial {books.looseCount === 1 ? 'match' : 'matches'}
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        ) : null}

        {/* Outside the list, which goes while a search runs again under the open sheet: that took the sheet away mid-pick. */}
        <SelectSheet open={sortOpen} onClose={() => setSortOpen(false)} title="Order results" value={sortMode}
          options={[{ id: 'relevance', label: 'Relevance' }, { id: 'canonical', label: 'Book order' }]} onChange={(/** @type {string} */ v) => setSortMode(v)} />

        {nothing ? <p className="srch-line search-no-results">{lineOf(noneLine)}</p> : null}
        {got.near.length ? (
          <>
            {nothing ? <SectionLabel>Nearest by meaning</SectionLabel> : null}
            <div className="srch-cards">{got.near.map(card('near', { terms: [], why: '' }))}</div>
          </>
        ) : null}

        {/* What else holds the words: the letter or chapter he came from, and under All the songs and the study notes and
            headings (the tab of one volume holds that volume alone). */}
        {isDone && (tab === 'all' ? findHere || songsFound || noteItems.length : tab === 'here' && findHere) ? (
          <>
            <SectionLabel>Also</SectionLabel>
            <div className="srch-groups">
              {findHere ? (
                /* lands on the first place ("1 of 3"), never the letter's top ("3 places"): he asked to find the words */
                <ListGroup ariaLabel={'In the ' + findHere.noun + ' you were reading'} className="srch-find-here">
                  <ListRow noLead title={'Find “' + (state.asked ? state.asked.topic : answered) + '” in this ' + findHere.noun} meta={findHere.where}
                    onClick={() => handleSelect({ ...findHere.entry, placeStart: undefined })} />
                </ListGroup>
              ) : null}
              {tab === 'all' && songsFound && typeof onOpenSongs === 'function' ? (
                <ListGroup ariaLabel="Songs" className="srch-songs">
                  <ListRow noLead one title={songsFound.toLocaleString('en-US') + (songsFound === 1 ? ' song matches' : ' songs match') + ' “' + qTrim + '”'} onClick={() => onOpenSongs(qTrim)} />
                </ListGroup>
              ) : null}
              {tab === 'all' && noteItems.length ? (
                <SrchGroup key={'notes|' + listMemo} gkey="notes" items={noteItems} terms={state.terms} stopTyped={state.stopTyped} onSelect={handleSelect}
                  memo={listMemo} view="relevance" defaultOpen={false} />
              ) : null}
            </div>
          </>
        ) : null}

        {nothing ? (
          <>
            <SrchPicks side={tab} onPick={searchFor} />
            {/* WA3 (s-none, X-hidden 96): nothing found offers Answers as well as the picks. */}
            {typeof onOpenAnswers === 'function' ? (
              <ListGroup label="Or ask">
                <ListRow noLead title="Answers Only God Can Give" meta="What does The Lord say about…" onClick={() => onOpenAnswers(qTrim)} />
              </ListGroup>
            ) : null}
          </>
        ) : null}
      </div>
    </ScreenLayout>
  );
}
