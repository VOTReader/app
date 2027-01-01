/* ═══════════════════════════════════════════════════════════════════════
   SearchScreen — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   One search fills every tab (2026-12-23). All shows the best few of the Bible and of the Volumes, each with the way to
   all of its own (search/page-order.js); the Bible, the Volumes and the place Search was opened from are whole lists, and
   a tab with nothing of its own says so and shows what is about it, then the other side. What is typed offers the thing
   itself (SrchSuggest.jsx), before anything is typed SrchStart.jsx. The search is search-run.js and what it shows
   search-answer.jsx, both the link sheet's too; the page's pure parts are in search-model.js.
   ═══════════════════════════════════════════════════════════════════════ */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { cardHeads, PLACE_UNIT } from '../components/SrchCard.jsx';
import { SrchYours } from '../components/SrchYours.jsx';
import { SrchPicks, SrchStart } from '../components/SrchStart.jsx';
import { SrchSuggest } from '../components/SrchSuggest.jsx';
import { Chip, ListGroup, ListRow, SectionLabel, ValueTool } from '../components/UiParts.jsx';
import { findYours } from './search-yours.js';
import { SEARCH_PLACES, placeNamed } from './search-places.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { useRouteReturn, isFresh } from '../../hooks/use-route-focus.js';
import { tabNow } from '../../utils/reading-list.js';
import { placeTarget } from '../../utils/scroll-place.js';
import { recall, remember } from '../components/srch-memory.js';
import { SelectSheet } from '../components/SelectField.jsx';
import { formsToMark } from '../../utils/marked-forms.js';
import { stepResult } from '../../utils/result-keys.js';
import { chapterName } from '../../utils/chapter-name.js';
import { groupInSiteOrder, hereTab, kindsOf } from './search-model.js';
import { chars, pickEngine, useSearchRun, useSuggestions } from './search-run.js';
import { cardsOf, PAGE, PagedList, PLACEHOLDER, SrchAnswer, SrchList, SrchTabs, useSearchAnswer } from './search-answer.jsx';

export { expandSnippetTerms, typedStopWords, letterRefCards, searchMemo, matchCountLabel, groupInSiteOrder, correctedQuery } from './search-model.js';
export { SEARCH_LIMIT, SEARCH_TOTAL_LIMIT, useImeHideBlur } from './search-run.js';

/** How long the keys rest before an app update may reload the page. */
const KEYS_REST_MS = 1500;
/** The kind that is the texts saying the typed words in a row. */
const SAYS = 'says';
/** The last search done here, for Back (search-run.js). @type {import('./search-run.js').Box} */
const page = { last: null };

export function SearchScreen({ query, onQueryChange, settings, onSettingsChange, onSelect, onBack, backLabel = 'Read', searchScope, searchContext, onToggleScope, onCommand, onOpenPlace = null, onOpenSongs = null, onOpenPlans = null, onOpenAnswers = null, listenRef = null, onOpenCite = null, onOpenJournal = null }) {
  // Songs of the Letters (L8): ONE row when the LOADED song catalog matches the query — a pure in-memory filter
  // (findSongs, bundle-d). Songs never join the MiniSearch index, so a daily catalog change never forces the
  // index rebuild. A catalog not yet loaded is asked for once a search under All has answered (below).
  const songCatalog = typeof SongCatalog !== 'undefined' ? SongCatalog : null;
  useStoreVersion(songCatalog);
  const qTrim = (query || '').trim();
  useStoreVersion(typeof SongLines !== 'undefined' ? SongLines : null);
  const songs = qTrim.length >= 2 && typeof findSongs === 'function' ? findSongs(qTrim) : null, songsFound = songs ? songs.n : 0;
  const inputRef = React.useRef(null);
  const screenRef = React.useRef(/** @type {HTMLDivElement|null} */ (null));
  const scroller = () => screenRef.current && screenRef.current.closest('.screen-scroll');
  const run = useSearchRun({ q: qTrim, settings, box: page, keep: true, atTop: () => { const sc = scroller(); return !!sc && sc.scrollTop <= 0; } });
  const { state, memo, resumed, buildInfo, listMemo, answered, isDone } = run;
  /* A SEARCH COME BACK TO IS NOT A NEW ONE (12-22). A reload, a page Chrome dropped, or a tab whose search was not the
     last one run: its words are in the tab, and its list runs again. It opens as he left it, with the tab he had picked,
     no keyboard and no suggestions over it, and at the place he was at once the list is there. */
  const [cameBack] = React.useState(() => {
    if (resumed || !qTrim || isFresh('search')) return null;
    const tab = tabNow();
    return { memo, at: (tab && tab.scrollPositions && tab.scrollPositions.search) || null };
  });
  const keptList = recall(memo, 'list') || {};
  const [recents, setRecents] = React.useState(/** @type {string[]} */ ([]));
  const [entered, setEntered] = React.useState('');   // what Enter was pressed on, until it is answered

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

  /* THE TABS. A side's texts, and the place Search was opened from (searchContext): the tab he was on when he asked.
     A TAB HOLDS ITS OWN SIDE ALONE (Corbin 2026-12-24: "No cross contamination, except for searching in 'all'"): `side` is
     the one the tab is on, '' under All, and all the page offers, lists or says is of it: suggestions, cards, nearest texts. */
  const here = React.useMemo(() => hereTab(searchContext || searchScope), [searchContext, searchScope]);
  const tab = searchScope && here ? 'here' : settings.searchCorpus || 'all';
  const side = /** @type {''|'scriptures'|'volumes'} */ (tab === 'all' ? '' : tab === 'here' && here ? here.side : tab);
  const places = React.useMemo(() => SEARCH_PLACES.filter((p) => (p.go !== 'history' || settings.historyEnabled !== false) && (!side || !p.side || p.side === side)), [settings.historyEnabled, side]);
  const { suggestions, suggestOpen, activeSug, closeSuggest, reopen, settle, boxProps } = useSuggestions(run, { query, side, places, inputRef, closed: (!!resumed || !!cameBack) && !keptList.open,
    root: screenRef, onPick: (s) => pickSuggestion(s), onEnter: () => { recordSearch(); setEntered(qTrim); }, onEscape: () => (query ? clearQuery() : onBack()) });

  /* AN UPDATE'S RELOAD WAITS FOR THE KEYS TO REST (2026-12-22): a word half typed went with the page. Only while keys
     come (utils/update-hold.js); the search itself comes back after the reload (use-search.js). */
  React.useEffect(() => {
    const hold = /** @type {any} */ (window).holdUpdateReload;
    if (!query || typeof hold !== 'function') return undefined;
    const release = hold('search');
    const t = setTimeout(release, KEYS_REST_MS);
    return () => { clearTimeout(t); release(); };
  }, [query]);

  const a = useSearchAnswer(run, { tab, side, here, searchScope, suggestOpen, closeSuggest, searchFor: (q) => searchFor(q) });
  const { directEntries, words, list, listCard } = a;
  const wantSongs = isDone && tab === 'all';
  // A line no text says may be a song's: what the songs sing is asked for then, and a song that sings it stands first, unless the
  // list was there before the songs' words were: it does not move under a thumb.
  const unsaid = wantSongs && !!state.parsed && state.parsed.kind === 'text' && !state.asked && qTrim.split(/\s+/).length > 2 && !state.results.some((/** @type {any} */ e) => e.says);
  const inSongs = songCatalog && songCatalog.loaded;
  React.useEffect(() => {
    if (wantSongs && songCatalog && !songCatalog.loaded && !songCatalog.error) void songCatalog.load();
    else if (unsaid && inSongs && typeof SongLines !== 'undefined') void SongLines.load();
  }, [wantSongs, songCatalog, inSongs, unsaid]);
  const atHand = React.useMemo(() => typeof SongLines !== 'undefined' && SongLines.loaded, [state.memo]);   // eslint-disable-line react-hooks/exhaustive-deps -- as the list came
  const songFirst = unsaid && atHand && !!songs && songs.sung.size > 0;
  const songsRow = wantSongs && songsFound && typeof onOpenSongs === 'function' ? (
    <ListGroup ariaLabel="Songs" className={songFirst ? 'srch-place-named' : ''}>
      <ListRow noLead one title={songsFound.toLocaleString('en-US') + (songsFound === 1 ? ' song matches' : ' songs match') + ' “' + qTrim + '”'} onClick={() => onOpenSongs(qTrim)} />
    </ListGroup>
  ) : null;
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
  const listKey = (/** @type {string|undefined} */ m) => (m ? m + '|' + tab : '');
  const landedFor = React.useRef(resumed ? listKey(memo) : '');
  React.useLayoutEffect(() => {
    const m = listKey(state.memo);
    if (!m || m === landedFor.current) return;
    const first = !landedFor.current;
    landedFor.current = m;
    if (document.body.classList.contains('scroll-restoring')) return;
    const sc = scroller();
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

  /* A PAGE OF THE APP NAMED WHOLE ("volume 3", "bookmarks") is offered over the results once the list that offers it as it
     is typed has closed. */
  const place = suggestOpen ? null : placeNamed(qTrim, places);

  /* A TAB'S OWN LIST: every text of it, best first or in book order, ten at a time. The Volumes narrow further by the kind
     of text; both sides keep to the texts that say the typed words in a row ("living water" is in 15 of the 341 texts
     with one of its words). Best first, the Volumes fold their reprints as All does. Book order on a passage search (sr13:
     "I am The Lord and I do not change" opened on Genesis 4:9) lists the close matches first, the engine's `close`
     marks, and the rest behind one line. */
  const kinds = tab === 'volumes' && list.length > PAGE ? kindsOf(list) : [];
  const says = tab !== 'all' && words && !state.asked && list.length > PAGE ? list.filter((/** @type {any} */ e) => e.says) : [];
  if (says.length && says.length < list.length) kinds.unshift({ id: SAYS, label: 'Exact words', n: says.length });
  const picked = !kinds.some((k) => k.id === kind) ? list : kind === SAYS ? says : list.filter((e) => e.doc.kind === kind);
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
    if (!query && typeof getRecentSearches === 'function') setRecents(getRecentSearches());
  }, [query]);

  // Record a query as "recent" only on an explicit commit (Enter or tapping a
  // result) — never per keystroke. Needs >=2 letters or digits (any script: a Greek or Hebrew word
  // counted none under [a-z0-9] and was never kept, sweep low) + history enabled.
  // A search done for this very text that found nothing (no result, no reference card) is not kept: its
  // chip only led back to "No results" (search200 audit 143). One still running is kept, as before.
  const recordSearch = (q = qTrim) => {
    if (settings.historyEnabled === false || chars(q) < 2) return;
    if (q === qTrim && isDone && answered === q && !state.error && !state.results.length && !directEntries.length) return;
    if (typeof addRecentSearch === 'function') setRecents(addRecentSearch(q));
  };

  // The query's terms ride along so the dispatcher can cut the matched excerpt
  // out of the doc and land the reader ON the passage (use-search.js).
  // `state.stopTyped`: the landing's find pill finds what the card marked (search200 UX D6).
  const handleSelect = (/** @type {any} */ entry) => { recordSearch(); onSelect(entry, state.terms, state.asked ? state.asked.topic : qTrim, state.stopTyped); };
  /* ENTER OPENS A PLACE TYPED BY ITS REFERENCE ("ps 119:105"), where its card is all there is to choose. The answer may
     still be on its way as it is pressed: it opens as that comes, unless a key was typed since. */
  React.useEffect(() => {
    if (!entered || (entered === qTrim && (state.phase !== 'done' || answered !== qTrim))) return;
    setEntered('');
    const [card, other] = directEntries, r = card && card.ref;
    if (entered === qTrim && r && (r.chapter || r.kind === 'ref-letter') && !r.twin && !other && !state.results.length && !a.line.length) handleSelect(card);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the rest is read as the answer to what was entered stands.
  }, [entered, qTrim, state.phase, answered]);
  /* feat-audit 5 (hub ruling 11-28): the reader's own bookmarks, notes and journal entries that hold the search, read
     from the stores on this device (search-yours.js), under All only; SrchYours draws them first (under the card of a place typed by its name or its reference). */
  const yoursRows = React.useMemo(() => {
    const kind = state.phase === 'done' && state.parsed ? state.parsed.kind : '';
    if (tab !== 'all' || !/^(?:text|named-passage|ref-)/.test(kind)) return [];
    const g = /** @type {any} */ (globalThis);
    return findYours(String(state.q || ''), {
      place: kind.startsWith('ref-'),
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
    onQueryChange(q);
    settle(q);
  };
  /* A TAP ON A SUGGESTION OPENS THE THING; the word being typed, and a "/" shortcut, go in the box. */
  const pickSuggestion = (/** @type {any} */ s) => {
    if (s.kind === 'word' || s.kind === 'command') { searchFor(s.query); return; }
    if (s.go) { if (onOpenPlace) onOpenPlace(s.go, s.page); return; }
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

  const card = cardsOf(a, handleSelect);
  /** A tab's list in book order: the Volumes by collection, each open with its first ten; a book or the Bible in one run. */
  const inBooks = (/** @type {Array<{ key: string, items: any[] }>} */ groups, /** @type {string} */ view) => (groups.length === 1
    ? <PagedList key={view + a.listKey + kind} entries={groups[0].items} memo={listMemo} slot={'page|' + view + '|' + tab + kind} card={card(view, listCard)} />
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
            {...boxProps}
            className="search-input"
            aria-label="Search"
            placeholder={PLACEHOLDER[tab] || PLACEHOLDER.all}
            value={query}
            onChange={(e) => { reopen(); onQueryChange(e.target.value); }}
            onClick={tapRestored}
          />
          {/* …and its clear button announced as the bare glyph "✕". */}
          {query ? <button className="srch-clear-btn" onClick={clearQuery} title="Clear search" aria-label="Clear search"><UiIcon name="x" size="sm" /></button> : null}
        </div>
      </>
    }>
      <div className="search-screen" ref={screenRef} onKeyDown={(e) => { if (stepResult(e, screenRef.current, inputRef.current)) e.preventDefault(); }}>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{a.live(picked, yoursRows.length > 0)}</div>

        <SrchTabs a={a} tabs={[['all', 'All'], ['scriptures', 'Bible'], ['volumes', 'Volumes'], ...(here ? [['here', here.short]] : [])]} onPick={pickTab} />

        <SrchAnswer a={a} card={card} direct={{ listenRef }} onSelect={handleSelect} onOpenCite={onOpenCite} onTab={pickTab}
          suggest={suggestOpen ? <SrchSuggest rows={suggestions} active={activeSug} onPick={pickSuggestion} /> : null}
          start={(!query || (chars(qTrim) === 1 && !suggestOpen && !place)) && !buildInfo.error ? (
            <SrchStart title={PLACEHOLDER[tab]} side={tab} recents={settings.historyEnabled === false ? [] : recents} setRecents={setRecents} onPick={searchFor}
              doors={[['shuffle', 'Surprise me', () => { if (onCommand) onCommand('random'); }], ['cal', 'Reading plans', onOpenPlans ? () => onOpenPlans() : null],
                ['music', 'Songs of The Volumes of Truth', onOpenSongs ? () => onOpenSongs('') : null]]} />
          ) : null}
          place={place ? (
            <ListGroup ariaLabel="Go to" className="srch-place-named">
              <ListRow noLead one title={place.label} value="Open" onClick={() => { if (onOpenPlace) onOpenPlace(place.go, place.page); }} />
            </ListGroup>
          ) : songFirst ? songsRow : null}
          yours={yoursRows.length > 0 ? <SrchYours key={'yours|' + listMemo} rows={yoursRows} onOpen={openYours} /> : null}>
          {tab !== 'all' && list.length ? (
            <>
              <div className="srch-list-head">
                <span className="srch-count">{a.listCount(picked)}</span>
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
              {!books ? <SrchList a={a} card={card} picked={picked} kind={kind} folds={!kind || kind === SAYS} /> : (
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
        </SrchAnswer>

        {/* Outside the list, which goes while a search runs again under the open sheet: that took the sheet away mid-pick. */}
        <SelectSheet open={sortOpen} onClose={() => setSortOpen(false)} title="Order results" value={sortMode}
          options={[{ id: 'relevance', label: 'Relevance' }, { id: 'canonical', label: 'Book order' }]} onChange={(/** @type {string} */ v) => setSortMode(v)} />

        {/* What else holds the words: the letter or chapter he came from, and under All the songs and the study notes and
            headings (the tab of one volume holds that volume alone). */}
        {isDone && (tab === 'all' ? findHere || (songsRow && !songFirst) || noteItems.length : tab === 'here' && findHere) ? (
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
              {songFirst ? null : songsRow}
              {tab === 'all' && noteItems.length ? (
                <SrchGroup key={'notes|' + listMemo} gkey="notes" items={noteItems} terms={state.terms} stopTyped={state.stopTyped} onSelect={handleSelect}
                  memo={listMemo} view="relevance" defaultOpen={false} />
              ) : null}
            </div>
          </>
        ) : null}

        {a.nothing ? (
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
