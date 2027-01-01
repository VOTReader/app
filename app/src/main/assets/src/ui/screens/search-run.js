/* ═══════════════════════════════════════════════════════════════════════
   search-run — one search, for the two boxes that ask it
   ═══════════════════════════════════════════════════════════════════════
   Search (SearchScreen.jsx) and the sheet that finds where a link goes (sheets/LinkPicker.jsx) are the same search:
   the same options, the same wait for the index, the same names offered while it is typed. What it found is made into
   what a page shows in search-answer.jsx.
   ═══════════════════════════════════════════════════════════════════════ */

import { useRefMirror } from '../../hooks/use-ref-mirror.js';
import { slashListing } from '../components/SrchSuggest.jsx';
import { stepResult } from '../../utils/result-keys.js';
import { deviceWord } from '../../utils/device-word.js';
import { psalmName } from '../../utils/chapter-name.js';
import { seenTexts, seenOf, liftSeen } from '../../search/seen.js';
import { readWhen } from './LibraryScreen.jsx';
import { expandSnippetTerms, isStopTerm, typedStopWords, markStopWords, searchMemo, shortPlace } from './search-model.js';

// MiniSearch is THE engine (the owner A/B'd it against the retired FlexSearch
// Classic and kept it — typo tolerance, BM25 ranking, recent searches, warm IDB
// cache). It ships in bundle-d alongside these, so it's always loaded by
// the time they render; pickEngine still guards for a hypothetical load failure.
export function pickEngine() {
  return window.VotSearchMini;
}

/* The index is built and is for this edition (an index for another edition, or from fewer texts than are loaded
   now, is built again). */
function engineReady(/** @type {any} */ E, /** @type {string} */ translation) {
  return !!E && E.getState().ready && (typeof E.isCurrent !== 'function' || E.isCurrent({ translation }));
}

// The engine keeps at most SEARCH_LIMIT hits per collection (its perVolume option), so the Bible's verses cannot crowd the
// letters out, and SEARCH_TOTAL_LIMIT in all, which no search reaches ("lord": 6,787). A collection that hit its cap may hold
// more, so its count reads "400+". One word has no such cap: it is looked up as in a concordance ("king": 2,630 verses).
export const SEARCH_LIMIT = 400;
export const SEARCH_TOTAL_LIMIT = 9000;
/** The longest typing the box offers things for: past it the results say it. */
const SUGGEST_UP_TO = 40;

/* Search comes back as the reader left it: the last finished search is kept (a box's `last`), and a screen opened on the same
query and settings starts from it, so its scroll is restored against its list; what was opened in it is srch-memory's. */
/** @typedef {{ last: { memo: string, q: string, typed: boolean, state: any } | null }} Box */
/** How long the typing rests before a page says it found nothing, or no subject any more. */
const NOTHING_RESTS_MS = 600;
/** Of a late model's texts, the first ones looked at for any the shown list lacks. */
export const LATE_FROM = 5;
const IDLE = /** @type {any} */ ({ phase: 'idle', parsed: null, results: [], terms: [], error: null, capped: [], truncated: false, corrections: [] });

/** The letters and digits typed: two of them are a search. */
export const chars = (/** @type {string} */ q) => q.replace(/[^\p{L}\p{N}]/gu, '').length;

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

/**
* The keyboard put away takes the focus from the box (visualViewport's height, with use-keyboard-inset's 80px noise clamp), so
* the next Back leaves the search instead of only dropping the focus.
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

/**
 * The search for what stands in a box.
 * @param {{ q: string, settings: any, box: Box, keep?: boolean, atTop?: () => boolean }} props  `q` trimmed; `keep`: what is opened in the
 *   results is the tab's to find again (srch-memory); `atTop`: the page stands at its top
 */
export function useSearchRun({ q: qTrim, settings, box, keep = false, atTop = () => false }) {
  // "Search all the words": the query searched as typed, its topic not taken out
  const [typedFor, setTypedFor] = React.useState(box.last && box.last.typed ? box.last.q : '');
  const typed = !!qTrim && typedFor === qTrim;
  const memo = searchMemo(qTrim, settings, typed);
  const resumed = box.last && box.last.memo === memo && qTrim ? box.last : null;
  const [state, setState] = React.useState(resumed ? resumed.state : IDLE);
  // the search this screen opened on, already on screen: not run again
  const resumedFrom = React.useRef(resumed ? memo : null);
  /* Back to a search keeps its place: on an index already ready the screen is ready from its first frame, or what stands over the
  list comes in late and moves the reader. */
  const [buildInfo, setBuildInfo] = React.useState(/** @type {() => { ready: boolean, building: boolean, progress: any, error?: string }} */ (() => ({ ready: engineReady(pickEngine(), settings.translation || 'nkjv'), building: false, progress: null })));
  const [seen] = React.useState(() => knownTexts(settings));
  const debounceRef = React.useRef(null);
  const restRef = React.useRef(/** @type {any} */ (null));

  // Build the index on mount, for the reader's edition. The engine loads every corpus it reads before it builds: a query already
  // here ("search this", a restored tab) or typed meanwhile waits in it for the same whole index. A warm start takes the kept
  // index from the Cache API. A change of edition builds again behind it.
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

  // every translation's words, for a line typed in another Bible's: read while he types
  React.useEffect(() => { const E = pickEngine(); if (buildInfo.ready && E && E.readyWordings) E.readyWordings(); }, [buildInfo.ready]);

  const searchedWith = { translation: settings.translation || 'nkjv', useStopWords: settings.searchUseStopWords !== false, synonyms: settings.searchSynonyms !== false, corpus: 'all', allWords: true, asTyped: typed };

  /* A search that waits for the index goes on when it comes: the engine holds it, and the screen does not begin it again. One
  that had ended before (an error, an index dropped and built again) is run again. */
  const [again, setAgain] = React.useState(0);
  const wasReady = React.useRef(buildInfo.ready);
  /* A side whose texts did not load: the answer names it (`without`), and is asked again once they are here: at "Try again", with
  the signal back (their loaders try again then too, index.html), and on coming back to the search. */
  const partly = state.phase === 'done' && (state.without || []).length > 0;
  React.useEffect(() => {
    if (buildInfo.ready && !wasReady.current && state.phase === 'done') {
      if (partly) resumedFrom.current = null;
      setAgain((n) => n + 1);
    }
    wasReady.current = buildInfo.ready;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- state.phase: read as the index comes.
  }, [buildInfo.ready]);
  const loadAgain = () => {
    const E = pickEngine();
    if (E) E.init({ translation }).then(() => { resumedFrom.current = null; setAgain((n) => n + 1); }, () => {});
  };
  const loadAgainRef = useRefMirror(loadAgain);
  React.useEffect(() => {
    // (an update that took over reloads the page at the next load, and only his own tap may do that: index.html)
    const back = () => { if (!(/** @type {any} */ (window).__votSwTookOver)) loadAgainRef.current(); };
    if (partly) window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [partly, loadAgainRef]);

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
    // ...and the engine stops ranking for it at its next turn: a burst of typing ranks only its last
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    /* The meaning can come after the search: the on-device model starts when the page is idle, so a search typed in a session's
    first seconds runs on the words alone (meaningLater). It runs again once the model is ready, quietly, with no "Searching" and
    no error over the list it replaces; a list resumed on Back is ranked again the same way.
    One search fills every tab: both sides, whatever tab is on, so a tab is picked at once and each says how many it holds. */
    const run = (/** @type {boolean} */ quiet) => pickEngine().search(q, { ...searchedWith, limit: SEARCH_TOTAL_LIMIT, perVolume: /\s/.test(q) ? SEARCH_LIMIT : 0, signal: ctl ? ctl.signal : undefined }).then((/** @type {any} */ r) => {
      if (stale || (quiet && r.error)) return;
      // (a line in Spanish, Greek or Hebrew, whose Bible is on its way: the search goes on until it is there)
      if (r.comes) { pickEngine().whenWordings().then(() => { if (!stale) run(quiet); }); return; }
      // SRCH4: include the matched synonyms (when synonym search is on) so the
      // snippet highlights the word that actually surfaced the verse.
      const SD = /** @type {any} */ (window).VotSearchData;
      const stop = markStopWords(SD);
      // search-2: under a nav card `parsed` is the CARD's kind, so the snippet terms have to come from the text
      // reading of the same query or the hits arrive with nothing highlighted.
      const read = r.textQuery || r.parsed, words = r.parsedTerms || [];
      // `q`: the text this list answers; the box can be ahead of it, a key typed since.
      const done = {
        phase: 'done', memo, q, parsed: r.parsed, passage: r.passage || null, asked: r.asked || null, side: r.side, added: r.added, lacks: r.lacks || null, dated: r.dated || null, word: r.word || null,
        results: liftSeen(r.results || [], r.dated || r.word ? null : seen, (e, k) => { /** @type {any} */ (e).known = k.n === 2 ? 'marked' : k.ts ? 'opened ' + readWhen(k.ts) : ''; }),
        terms: expandSnippetTerms(read, words, SD && SD.SYNONYM_MAP, settings.searchSynonyms !== false, stop),
        // `stopTyped`: the small words typed, whose engine forms ("whom" for "who") a card leaves unmarked.
        stopTyped: typedStopWords(read, words, stop), said: words.filter((/** @type {string} */ t) => !isStopTerm(t, stop)).length,
        error: r.error ? String(r.error) : null, capped: r.capped || [], truncated: !!r.truncated, corrections: r.corrections || [], nearWords: r.nearWords || [],
        absent: r.absent || [], lost: r.lost || [], instead: r.instead || [], stopWordsOnly: !!r.stopWordsOnly, unquoted: r.unquoted || null, meaningLater: !!r.meaningLater, othersLate: !!r.othersLate,
        without: r.without || [],
      };
      /* What is shown stays where it is: when the model comes late the list keeps its order, and the texts the meaning adds come
      under it (`late`). */
      const shown = quiet && box.last && box.last.memo === memo && box.last.state.results.length ? box.last.state : null;
      /* ...but a verse another Bible words as typed is what he looks for: when that alone was late, the finished list is this one with
         it in its place, and is shown while he stands at the top. */
      const whole = shown && atTop() && shown.othersLate && !done.othersLate && shown.meaningLater === done.meaningLater && !shown.late;
      const next = shown && !whole ? { ...shown, meaningLater: done.meaningLater, othersLate: done.othersLate, late: done.results.slice(0, LATE_FROM) } : done;
      const commit = () => {
        if (!r.error) box.last = { memo, q, typed, state: next };
        setState(next);
        askAgain(next);
      };
      /* A PAGE THAT SAYS "NOTHING" WAITS FOR THE TYPING TO REST. "in the" and "fe" hold nothing on the way to "in the
         beginning" and "feast", and the whole page flashed to say so between two letters. The next key cancels it.
         So does one that lost the subject of a sentence, and no text says it: "my roommate steals" has one, "... from m" has not. */
      const before = box.last && box.last.state;
      const lost = !!before && !!before.asked && !done.asked && q !== before.q && q.startsWith(before.q) && !done.results.some((/** @type {any} */ e) => e.says);
      if (quiet || done.error || (done.results.length && !lost) || (done.parsed && done.parsed.kind !== 'text')) commit();
      else if (Date.now() - typedAt >= NOTHING_RESTS_MS) commit();
      else restRef.current = setTimeout(commit, NOTHING_RESTS_MS - (Date.now() - typedAt));
    }).catch((/** @type {any} */ err) => {
      if (stale || quiet) return;
      setState({ ...IDLE, phase: 'done', memo, q, error: err?.message || String(err) });
    });
    // (what the other translations say may come after the search too: othersLate; each is waited for once)
    /** @type {Set<string>} */ const waiting = new Set();
    const askAgain = (/** @type {any} */ s) => {
      const E = pickEngine();
      for (const [what, ready] of [['meaningLater', 'whenMeaningReady'], ['othersLate', 'whenWordings']]) {
        if (!s[what] || waiting.has(what) || !E || typeof E[ready] !== 'function') continue;
        waiting.add(what);
        E[ready]().then((/** @type {boolean} */ ok) => { waiting.delete(what); if (ok && !stale) run(true); });
      }
    };
    if (resumedFrom.current === memo && box.last) {
      askAgain(box.last.state);
      return () => { stale = true; if (ctl) ctl.abort(); };
    }
    resumedFrom.current = null;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // The search is under way (`busy`): a live region says so until the engine answers. The answer before it stays whole, the line over
      // it too: nothing on the page moves between two keys.
      setState((/** @type {any} */ s) => ({ ...s, phase: s.memo ? 'done' : 'searching', busy: true }));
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

  // The search the list on screen came from (see `done` above): its lists' keys and their memory.
  const listMemo = state.memo || memo;
  const answered = typeof state.q === 'string' ? state.q : qTrim;
  const isDone = !!qTrim && buildInfo.ready && state.phase === 'done';
  // the box is ahead of the list: a key typed since
  const pending = isDone && answered !== qTrim && chars(qTrim) >= 2;
  const busy = state.phase === 'searching' || !!state.busy;
  return { q: qTrim, state, busy, memo, resumed, buildInfo, seen, translation, setTypedFor, searchedWith, listMemo, openMemo: keep ? listMemo : '', answered, isDone, pending, loadAgain };
}

/* The thing itself, offered as it is typed, from the names the engine holds (search/suggest.js) and the app's own places. Read
as the page draws, so a search come back to draws its list and what was over it in one frame. The list is closed for the query
it was closed on (a pick, Enter, Escape, the keyboard put away) and open again with the next key; it stands in the page, so it
stays while the results under it are scrolled or tapped, and Back finds it as it was. */
/**
 * @param {ReturnType<typeof useSearchRun>} run
 * @param {{ query: string, side: string, places: any[], inputRef: import('react').RefObject<HTMLInputElement|null>, closed?: boolean, still?: boolean,
 *   root: import('react').RefObject<HTMLElement|null>, onPick: (s: any) => void, onEnter?: () => void, onEscape?: () => void }} box
 *   `closed`: as it is first drawn; `still`: names that come once the results are there wait for the next key, and move nothing;
 *   `root`: where the results are, for Down
 */
export function useSuggestions({ q: qTrim, buildInfo, state, busy, seen }, { query, side, places, inputRef, closed, still, root, onPick, onEnter, onEscape }) {
  const [closedFor, setClosedFor] = React.useState(/** @type {string|null} */ (closed ? query : null));
  // The option the arrow keys are on, -1 for none: the box keeps the focus, and names it.
  const [activeSug, setActiveSug] = React.useState(-1);
  React.useEffect(() => { setActiveSug(-1); }, [query]);
  const [names, setNames] = React.useState(/** @type {object|null} */ (null));
  const suggestions = React.useMemo(() => {
    const E = pickEngine();
    if (!qTrim || qTrim.length > SUGGEST_UP_TO || !E) return [];
    /* One that would search the box's own words offers nothing: a passage's name typed whole already has its card under the list. */
    const same = (/** @type {any} */ s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const list = E.suggest(qTrim, { places, side, seen: (/** @type {any} */ d) => (seenOf(seen, d) || { n: 0 }).n, where: collectionName }).filter((/** @type {any} */ s) => same(s.query) !== same(qTrim));
    return qTrim[0] === '/' ? slashListing(list, qTrim) : list;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready, names: what E.suggest offers is the index's.
  }, [qTrim, places, side, seen, buildInfo.ready, names]);
  /* The names come a moment after the index (engine.js whenNamed), asked for once nothing is being searched, and the
     list is made again with them; over results drawn without one, at the next key: they stay where they are. */
  const drawn = useRefMirror(still || (state.phase === 'done' && !suggestions.length));
  const asking = !buildInfo.ready || busy;
  React.useEffect(() => {
    const E = pickEngine();
    if (asking || !E || typeof E.whenNamed !== 'function') return undefined;
    let on = true;
    E.whenNamed().then((/** @type {object|null} */ n) => { if (on && !drawn.current) setNames(n); });
    return () => { on = false; };
  }, [asking, drawn]);
  const suggestOpen = suggestions.length > 0 && closedFor !== query;
  const closeSuggest = () => { setActiveSug(-1); setClosedFor(query); };
  useImeHideBlur(inputRef, closeSuggest);

  const onKeyDown = (/** @type {any} */ e) => {
    // A keyboard still composing a word (an IME) owns its keys, Enter among them.
    if (e.nativeEvent && e.nativeEvent.isComposing) return;
    const key = e.key;
    // With the suggestions closed, Down goes to the results.
    if (!suggestOpen && stepResult(e, root.current, inputRef.current)) { e.preventDefault(); return; }
    // The arrow keys walk the suggestions, round from either end; the box keeps the focus.
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const n = suggestions.length;
      if (!n) return;
      e.preventDefault();
      if (!suggestOpen) { setClosedFor(null); setActiveSug(key === 'ArrowDown' ? 0 : n - 1); return; }
      setActiveSug((a) => (key === 'ArrowDown' ? (a + 1) % n : (a <= 0 ? n - 1 : a - 1)));
      return;
    }
    if (key === 'Enter') {
      if (suggestOpen && activeSug >= 0 && suggestions[activeSug]) { e.preventDefault(); onPick(suggestions[activeSug]); return; }
      // Enter is the search done: the list closes, and the box lets go of the focus, so the keyboard stops covering the results. At a
      // computer nothing is covered: the box keeps it, and Down goes to the first result.
      if (onEnter) onEnter();
      closeSuggest();
      if (inputRef.current && deviceWord() !== 'computer') inputRef.current.blur();
      return;
    }
    if (key === 'Escape') {
      // A search box clears itself on Escape as well: closing the suggestions
      // emptied the query.
      if (!suggestOpen && !onEscape) return;
      e.preventDefault();
      if (suggestOpen) closeSuggest();
      else if (onEscape) onEscape();
    }
  };
  /* A combobox over the suggestions' listbox (the ARIA 1.2 pattern): the focus stays in the box, which names the option the arrow
  keys are on. */
  const boxProps = /** @type {any} */ ({
    ref: inputRef, type: 'search', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': suggestOpen,
    'aria-controls': suggestOpen ? 'srch-suggest-list' : undefined, 'aria-activedescendant': suggestOpen && activeSug >= 0 ? 'srch-sug-' + activeSug : undefined,
    enterKeyHint: 'search', autoComplete: 'off', autoCorrect: 'off', spellCheck: false, onKeyDown,
  });
  /** Search a text the reader picked (a recent one, a pick, a correction): as Enter is, the typing is done. */
  const settle = (/** @type {string} */ q) => {
    setClosedFor(q);
    if (inputRef.current && deviceWord() !== 'computer') inputRef.current.blur();
  };
  return { suggestions, suggestOpen, activeSug, closeSuggest, reopen: () => setClosedFor(null), settle, boxProps };
}
