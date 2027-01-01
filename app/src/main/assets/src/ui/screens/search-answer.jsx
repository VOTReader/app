/* ═══════════════════════════════════════════════════════════════════════
   search-answer — what a search found, as a page shows it
   ═══════════════════════════════════════════════════════════════════════
   For Search (SearchScreen.jsx) and the sheet that finds where a link goes (sheets/LinkPicker.jsx): the card of a place
   typed by its name, the few best of each side under All, a side's own list, the nearest in meaning where the words
   reach nothing, and the one line that says what was searched. The search itself is search-run.js.
   ═══════════════════════════════════════════════════════════════════════ */

import { foldReprints, namedSo } from '../components/srch-reprints.js';
import { cardPassage, CitingLetters, citedPlace, lettersFor } from '../components/SrchCard.jsx';
import { useLettersCiting } from '../../hooks/use-letters-citing.js';
import { citedBy } from '../../utils/scripture-web/verse-cites.js';
import { EmptyState, SectionLabel } from '../components/UiParts.jsx';
import { fewerWords, nearestShown, NEAREST_SHOWN } from '../components/srch-empty.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { recall, remember, docKey } from '../components/srch-memory.js';
import { translationLabel, translationLang, pageRef } from '../../data/translations.js';
import { useHeldEdition } from '../../hooks/use-held-edition.js';
import { chapterName } from '../../utils/chapter-name.js';
import { pageSides } from '../../search/page-order.js';
import { refQuote, refWords, refGap, placeLine, placeMissing, withinBook, isStopTerm, markStopWords, letterRefCards, matchCountLabel, correctedQuery, tabsOf, editionAsked } from './search-model.js';
import { pickEngine, LATE_FROM, SEARCH_TOTAL_LIMIT } from './search-run.js';

/* The parses that answer with a card of their own (directEntries). */
const NAV_KINDS = ['ref-bible', 'named-passage', 'ref-book', 'ref-letter'];

/* The two sides: as a sentence names them, as their section on All is labelled, and as the box names its tab. */
const SIDE = /** @type {Record<string, string>} */ ({ scriptures: 'the Bible', volumes: 'the Volumes' });
const SIDE_LABEL = /** @type {Record<string, string>} */ ({ scriptures: 'The Bible', volumes: 'The Volumes' });
/** What is said of the sides whose texts did not load. @param {string[]} sides */
const notLoaded = (sides) => 'Couldn’t load ' + (sides.length > 1 ? 'the Bible and all of the Volumes' : sides[0] === 'volumes' ? 'all of the Volumes' : 'the Bible');
export const PLACEHOLDER = /** @type {Record<string, string>} */ ({ all: 'Search everything', scriptures: 'Search the Bible', volumes: 'Search the Volumes', here: 'Search here' });
/** Texts a list shows at first, and more at a time. */
export const PAGE = 10;
/** A reference by its name: a range across chapters names both ends, "John 14:1-16:33"; of chapters, "Matthew 5-7". @param {any} p */
const placeLabel = (p) => chapterName(p.bookTitle, p.chapterEnd && p.verseStart
  ? p.chapter + ':' + p.verseStart + '-' + p.chapterEnd + (p.verseEnd ? ':' + p.verseEnd : '')
  : p.chapter + (p.chapterEnd ? '-' + p.chapterEnd : '') + (p.verseStart ? ':' + p.verseStart + (p.verseEnd ? '-' + p.verseEnd : '') : ''));

const TYPE_SOMETHING = 'Type a word, a title or a reference to search.';
/** One of the words a line names: 'the word “rapture”'. @param {string[]} ws */
const quoted = (ws) => (ws.length > 1 ? 'the words ' : 'the word ') + ws.map((w) => '“' + w + '”').join(' or ');
/** A line of the page: words, a word it stresses ({ b }) and a thing to tap ({ say, go }). @typedef {Array<string | { b: string } | { say: string, go: () => void }>} Line */
const lineText = (/** @type {Line} */ line) => line.map((/** @type {any} */ p) => (typeof p === 'string' ? p : p.b || p.say)).join('');
const lineOf = (/** @type {Line} */ line) => line.map((/** @type {any} */ p, i) => (typeof p === 'string' ? p : p.go
  ? <button key={i} type="button" className="srch-more-link" onClick={p.go}>{p.say}</button> : <b key={i}>{p.b}</b>));

/** The line over the letters of a date (search/letter-dates.js). @param {{ label: string, exact: boolean, n: number, end?: boolean }} d @returns {Line} */
const datedLine = (d) => (d.end ? ['The ', { b: d.label + ' letters' }, '.'] : d.exact ? [d.n === 1 ? 'The letter of ' : 'The ' + d.n + ' letters of ', { b: d.label }, '.'] : ['No letter is from ', { b: d.label }, '. These are the nearest.']);

/** The line over the verses of a Hebrew or Greek word (search/original-word.js). @param {{ no: string, root: string, said: string, times: number, also?: { no: string, said: string }[] }} w @param {(q: string) => void} search @returns {Line} */
const wordLine = (w, search) => [{ b: w.root }, ', ' + w.said + ' (' + w.no + '): ' + (w.times === 1 ? 'once' : w.times.toLocaleString('en-US') + ' times') + ' in the ' + (w.no[0] === 'G' ? 'New' : 'Old') + ' Testament.',
  ...(w.also || []).flatMap((x, i) => [i ? ', ' : ' Also ', { say: x.said, go: () => search(x.no) }]), ...((w.also || []).length ? ['.'] : [])];

/** A list, ten at a time; how far it was opened is kept with the search (srch-memory). @param {{ entries: any[], memo: string, slot: string, card: (e: any, i: number) => any }} props */
export function PagedList({ entries, memo, slot, card }) {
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
 * What a tab shows of a search.
 * @param {ReturnType<typeof import('./search-run.js').useSearchRun>} run
 * @param {{ tab: string, side: ''|'scriptures'|'volumes', here?: any, searchScope?: any, suggestOpen: boolean, closeSuggest: () => void, searchFor: (q: string) => void }} page
 */
export function useSearchAnswer(run, { tab, side, here = null, searchScope = null, suggestOpen, closeSuggest, searchFor }) {
  const { q: qTrim, state, buildInfo, translation, setTypedFor, searchedWith, listMemo, answered, isDone, pending } = run;
  const listKey = listMemo + '|' + tab;
  const tabs = React.useMemo(() => tabsOf(state.results, state.passage, here), [state.results, state.passage, here]);
  /** Whether a tab may hold more than it shows: the engine cut its collection, or the whole, short. */
  const cut = (/** @type {string} */ k) => state.truncated || state.capped.some((/** @type {string} */ v) => (k === 'here' ? !!here && v === here.vol : (v === 'bible') === (k === 'scriptures')));
  const count = (/** @type {string} */ k) => matchCountLabel(tabs[/** @type {'here'} */ (k)].length, cut(k));

  // Build "direct" fake entries from parsed ref/passage/book (shown at top before results).
  const typedRef = state.parsed && NAV_KINDS.indexOf(state.parsed.kind) >= 0 ? state.parsed : null;
  /* A reference typed with its translation: "rev 22:12 kjv" quotes the KJV and opens in it for the visit, as a verse its KJV
  wording found does (utils/found-in.js). */
  const typedIn = React.useMemo(() => (typedRef && typedRef.kind === 'ref-bible' && typeof TRANSLATION_OPTIONS !== 'undefined' ? editionAsked(answered, TRANSLATION_OPTIONS) : null), [typedRef, answered]);
  const visit = (typedIn && typedIn.id !== translation && typedIn.id) || '';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready: the Bible, whose chapters' lengths these are, loads with the index.
  const named = React.useMemo(() => withinBook(pageRef(typedRef, visit || translation)), [typedRef, visit, translation, buildInfo.ready]);
  const shown = useHeldEdition(visit) ? visit : translation || 'nkjv';
  // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready: the Bible loads with the index.
  const lacking = React.useMemo(() => (side === 'volumes' || refQuote(named, shown) ? null : placeMissing(named)), [named, side, shown, buildInfo.ready]);
  const directEntries = React.useMemo(() => {
    const p = lacking ? lacking.ref : named;
    if (!p || (side && side !== (p.kind === 'ref-letter' ? 'volumes' : 'scriptures'))) return [];
    const out = [];
    if (p.kind === 'ref-bible' || p.kind === 'named-passage') {
      const lbl = placeLabel(p);
      const quote = refQuote(p, shown);
      out.push({ __direct: true, __label: lbl, __sub: quote || placeLine(p) || refGap(p, shown), __quote: !!quote, __lang: quote && translationLang(shown, quote),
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
  }, [named, lacking, side, searchedWith.translation, buildInfo.ready, typedIn, shown]);

  // A letter reference to a letter that is not there says so, instead of a card that does nothing.
  const letterRefMissing = React.useMemo(() => {
    const p = named;
    if (!p || p.kind !== 'ref-letter' || side === 'scriptures') return null;
    return letterRefCards(p, /** @type {any} */ (window).VotSearchData, window).missing;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- buildInfo.ready: as above, the letters load with the index.
  }, [named, side, buildInfo.ready]);

  /* THE TEXTS THE WORDS DO NOT REACH. A tab with nothing of its own shows what is nearest in meaning, and so does a search
     that found nothing anywhere, with the query trimmed to the words some text holds; above the model's floor alone
     (srch-empty.js). A book's tab whose verses the one search cut short ("lord" in Genesis) is searched by itself. Asked
     for once for each search and tab. */
  const searchKind = state.parsed ? state.parsed.kind : '';
  // a passage's name is words too ("zacchaeus": the Volumes hold none of them), but the Bible answers it, whatever its words
  const words = isDone && !pending && !state.error && !state.stopWordsOnly && (searchKind === 'text' || searchKind === 'named-passage');
  const mine = tab === 'all' ? state.results : tabs[/** @type {'here'} */ (tab)];
  const deeper = words && tab === 'here' && cut('here');
  // (a day's letters and a Greek word's verses are all there is: nothing is near them in meaning)
  const askFor = deeper || (words && !mine.length && !state.dated && !state.word) ? listKey : '';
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

  /* What All shows (search/page-order.js), one card a text: a reprint of another standing whose shown passage is the card's, or a
  copy of its text (a Holy Days entry reprints its letter), folds under it, "Also in …" (srch-reprints.js). */
  const fold = (/** @type {any[]} */ entries, /** @type {number} */ take) => foldReprints(entries, (e) => cardPassage(e, state.terms, state.stopTyped), state.terms,
    { take, reach: 30, keeps: (e) => namedSo(e.doc, state.asked ? state.asked.topic : correctedQuery(answered, state.corrections || [])) });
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

  // A book meant by a word: only when the query is one short word that looks like a mistyped book name (≥4 chars, no results, no
  // reference). It reads the text the list answers (`state.q`), not the box, which can be ahead of it.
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
  /* "Search desert instead": the held word an absent word may be a slip of (`instead`), never searched for the reader, one tap
  away, the whole line put right with it. "Did you mean": a near spelling the engine did not use (nearWords), offered where the
  search found nothing close. */
  const instead = fixed((state.instead || []).length ? state.instead.concat(state.corrections, state.nearWords || []) : []);
  const near = instead ? '' : fixed(state.nearWords || []);
  const toTap = (/** @type {string} */ q) => ({ say: q, go: () => searchFor(q) });
  // (a side that did not load is not one that lacks the word: under All a line says so, on its own tab it is all there is)
  const without = /** @type {string[]} */ (isDone && !pending && !state.error ? state.without || [] : []).filter((s) => tab === 'all' || s === (tab === 'here' ? here && here.side : tab));
  const unread = tab !== 'all' && without.length > 0 && !list.length;
  const from = state.asked && state.asked.from && !/\S\s+\S+\s+\S/.test(state.asked.from) ? state.asked.from : '';   // (a sentence stands in the box right over the line)
  const line = /** @type {Line} */ (!isDone || pending || state.error ? [] : letterRefMissing ? [letterRefMissing] : lacking ? [lacking.say]
    : unread ? [] : without.length ? [notLoaded(without) + '. ', { say: 'Try again', go: run.loadAgain }, '.']
    : state.stopWordsOnly ? ['“' + answered + '” is in nearly every verse and letter. Add another word to search.']
    : !state.results.length ? []
    : state.dated ? datedLine(state.dated)
    : state.word ? wordLine(state.word, searchFor)
    : state.asked ? ['Showing ', { b: state.asked.says || state.asked.topic }, from ? ' for “' + from + '”. ' : '. ',
      { say: from ? 'Search “' + from + '” itself' : 'Search all the words', go: () => { closeSuggest(); setTypedFor(qTrim); } }]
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
  const uncited = !!cited.key && !cited.letters && cited.failed ? cited.retry : null;   // the file did not come
  const sideLine = without.length || (cited.key && (!cited.letters || citing.length)) || looking || tab === 'all' || (elsewhere ? false : !words || !state.results.length || (list.length && !lacked.length)) ? ''
    : lacked.length ? (tab === 'scriptures' ? 'No verse has ' : 'Nothing in the Volumes has ') + quoted(lacked) + '.' + about
    : 'Nothing for “' + answered + '” in ' + (tab === 'here' && here ? here.label : SIDE[tab]) + '.' + about;
  const nothing = words && !state.results.length && !named && !without.length;
  /** @param {boolean} own  notes and bookmarks of his own that hold the words stand over it @returns {Line} */
  const noneLine = (own) => (!nothing ? [] : [own ? 'Nothing else for “' + answered + '”. ' : absent.length && absent.length === state.said ? 'No text has ' + quoted(absent) + '. ' : 'Nothing for “' + answered + '”. ',
    ...(bookMeant ? ['Did you mean ', toTap(bookMeant), '?'] : instead ? ['Search ', toTap(instead), ' instead.'] : near ? ['Did you mean ', toTap(near), '?']
      : got.fewer ? ['Try fewer words: ', toTap(got.fewer)] : ['Try another word for it, or a place such as John 3:16.'])]);

  /* What a screen reader hears. One region stays in the screen from the first frame and says each step in the screen's own words;
  a quiet re-rank says the same count again, so it says nothing new. A verdict names the text searched: text still waiting for
  its search is "Searching…", said once. */
  const listed = (/** @type {number} */ n, /** @type {string} */ label) => label + ' ' + (ofBible ? (n === 1 ? 'verse' : 'verses') : n === 1 ? 'match' : 'matches');
  /** @param {any[]} [picked]  the list as the page narrowed it */
  const listCount = (picked = list) => listed(picked.length, matchCountLabel(picked.length, picked === mine && tab !== 'all' && cut(tab)));
  const live = (/** @type {any[]} */ picked = list, own = false) => {
    if (qTrim && !/[\p{L}\p{N}]/u.test(qTrim)) return TYPE_SOMETHING;
    if (qTrim && buildInfo.ready && (state.phase === 'searching' || pending)) return 'Searching…';
    if (!isDone) return '';
    if (state.error) return 'Search didn’t work: ' + state.error;
    const found = (/** @type {string} */ k) => (tabs[/** @type {'here'} */ (k)].length ? count(k) + ' in ' + SIDE[k] : '');
    return directEntries.map((d) => d.__label + '.').concat(citing.length ? citedBy(citing).said + '.' : uncited ? 'Couldn’t load the letters.' : unread ? notLoaded(without) + '.' : '', lineText(line), sideLine, lineText(noneLine(own)),
      tab !== 'all' ? (list.length ? listCount(picked) + '.' : '') : [found('scriptures'), found('volumes')].filter(Boolean).join(', ') + (state.results.length ? '.' : '')).filter(Boolean).join(' ');
  };
  const quiet = unsaid ? { why: '' } : {};   // the line over the list says how they matched
  const listCard = sideLine && onTopic ? { why: '' } : quiet;
  return { run, tab, tabs, cut, count, listKey, named, directEntries, words, list, fold, sides, late, near: got.near, nothing, noneLine, line, sideLine, citing, uncited, unread: unread ? notLoaded(without) : '', quiet, listCard, listCount, live };
}

/**
 * The sides, each with how many it holds once something is searched, and the search under way.
 * @param {{ a: ReturnType<typeof useSearchAnswer>, tabs: string[][], onPick: (tab: string) => void }} props
 */
export function SrchTabs({ a, tabs, onPick }) {
  const { q, buildInfo, state } = a.run;
  return (
    <div className="srch-corpus-row" role="tablist" aria-label="Where to search">
      {tabs.map(([k, label]) => {
        const n = k !== 'all' && q && a.tabs[/** @type {'here'} */ (k)].length ? a.count(k) : '';
        return (
          <button key={k} type="button" role="tab" aria-selected={a.tab === k} className={'srch-corpus-btn' + (a.tab === k ? ' active' : '')} style={/** @type {any} */ ({ '--n': n.length })} onClick={() => onPick(k)}>
            {label.length < 13 ? label.replace(/ /g, '\u00a0') : label}{n ? <> <span className="srch-tab-n">{n}</span></> : null}
          </button>
        );
      })}
      {/* A search under way, for the eye, as the status region says "Searching…". */}
      {q && buildInfo.ready && state.phase === 'searching' ? <span className="srch-busy" aria-hidden="true" /> : null}
    </div>
  );
}

/** The cards of one list. @param {ReturnType<typeof useSearchAnswer>} a @param {(e: any) => void} onSelect */
export const cardsOf = (a, onSelect) => (/** @type {string} */ slot, /** @type {any} */ more) => (/** @type {any} */ e, /** @type {number} */ i) => (
  <SrchCard key={docKey(e.doc) + '|' + i} entry={e} terms={a.run.state.terms} stopTyped={a.run.state.stopTyped} onSelect={onSelect} memo={a.run.openMemo} where={slot} place={slot + '|' + i} {...more} />
);

/**
 * A side's own list, best first, the Volumes' reprints folded.
 * @param {{ a: ReturnType<typeof useSearchAnswer>, card: ReturnType<typeof cardsOf>, picked?: any[], kind?: string, folds?: boolean }} props
 *   `picked`: the list as the reader narrowed it, `kind` by what
 */
export function SrchList({ a, card, picked = a.list, kind = '', folds = true }) {
  const { tab, listCard } = a;
  const cards = React.useMemo(() => (tab === 'volumes' && folds ? a.fold(picked, picked.length) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `picked` is the list and its kind.
    [a.list, kind, tab, folds]);
  return (
    <PagedList key={a.listKey + kind} entries={cards || picked} memo={a.run.openMemo} slot={'page|' + tab + kind}
      card={cards ? (c, i) => card(tab, c.also.length ? { ...listCard, also: c.also } : listCard)(c.entry, i) : card(tab, listCard)} />
  );
}

/**
 * All a search shows under its box and tabs. What a page has of its own stands where its props say.
 * @param {{ a: ReturnType<typeof useSearchAnswer>, card: ReturnType<typeof cardsOf>, direct?: any, onSelect: (e: any) => void, onOpenCite: any, onTab: (tab: string) => void,
 *   more?: boolean, suggest?: any, start?: any, place?: any, yours?: any, children?: any }} props
 *   `direct`: more for the card of a place typed by its name; `more`: the few of All offer the other passages of their text too
 */
export function SrchAnswer({ a, card, direct, onSelect, onOpenCite, onTab, more = false, suggest, start, place, yours, children }) {
  const { q, buildInfo, state, openMemo } = a.run, by = citedBy(a.citing);
  return (
    <>
      {buildInfo.error && <div className="srch-error">{buildInfo.error}</div>}
      {suggest}

      {state.error && <div className="srch-error">Search didn’t work: {state.error}</div>}

      {start}

      {/* Under what the page has of its own: that stands still when the bar goes. */}
      {buildInfo.building ? (
        <div className="srch-progress">
          <span>Getting search ready…</span>
          {buildInfo.progress ? (
            <div className="srch-progress-bar">
              <div className="srch-progress-bar-fill" style={{ width: 100 * buildInfo.progress.done / Math.max(1, buildInfo.progress.total) + '%' }} />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Nothing to search for: an emoji or punctuation alone left a blank screen. */}
      {q && !/[\p{L}\p{N}]/u.test(q) && !suggest ? <p className="srch-line">{TYPE_SOMETHING}</p> : null}

      {a.line.length ? <p className="srch-line">{lineOf(a.line)}</p> : null}
      {a.sideLine ? <p className="srch-line">{a.sideLine}</p> : null}

      {place}

      {a.directEntries.length > 0 && (
        <div className="srch-direct">
          {a.directEntries.map((d, i) => (
            <SrchCard key={'d' + i} entry={d} terms={[]} onSelect={onSelect} isDirect={true} memo={openMemo} onOpenCite={onOpenCite} {...direct} />
          ))}
        </div>
      )}

      {a.citing.length ? (
        <>
          <SectionLabel>{lettersFor(a.named, placeLabel(a.named), by.said.includes(', ') ? by.kinds : by.said)}</SectionLabel>
          <div className="srch-cards"><CitingLetters letters={a.citing} onOpenCite={onOpenCite} /></div>
        </>
      ) : a.uncited ? <EmptyState title="Couldn’t load the letters" text="Check your connection, then try again." action={{ label: 'Try again', onClick: a.uncited }} />
        : a.unread ? <EmptyState title={a.unread} text="Check your connection, then try again." action={{ label: 'Try again', onClick: a.run.loadAgain }} /> : null}

      {yours}

      {a.sides.map((s) => {
        const all = s.entries.length > s.cards.reduce((n, c) => n + 1 + c.also.length, 0);
        return (
          <React.Fragment key={s.side}>
            <SectionLabel aside={all ? <>All {a.count(s.side)}<UiIcon name="chev" size="sm" /></> : undefined} onAside={() => onTab(s.side)}
              asideLabel={'All ' + a.count(s.side) + ' in ' + SIDE[s.side]}>{SIDE_LABEL[s.side]}</SectionLabel>
            <div className="srch-cards is-few">{s.cards.map((c, i) => card('all|' + s.side, { lite: !more, also: c.also.length ? c.also : undefined, ...a.quiet })(c.entry, i))}</div>
          </React.Fragment>
        );
      })}
      {a.late.length ? (
        <>
          <SectionLabel>{a.late.some((/** @type {any} */ e) => e.wording) ? 'More' : 'More, by meaning'}</SectionLabel>
          <div className="srch-cards is-few">{a.late.map(card('late', { lite: !more }))}</div>
        </>
      ) : null}

      {children}

      {a.nothing ? <p className="srch-line search-no-results">{lineOf(a.noneLine(!!yours))}</p> : null}
      {a.near.length ? (
        <>
          {a.nothing ? <SectionLabel>Nearest by meaning</SectionLabel> : null}
          <div className="srch-cards">{a.near.map(card('near', { terms: [], why: '' }))}</div>
        </>
      ) : null}
    </>
  );
}
