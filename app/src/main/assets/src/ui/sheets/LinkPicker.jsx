/* ═══════════════════════════════════════════════════════════════════════
   LinkPicker — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The "pick a link target" sheet, in three modes (SESSION-2 overhaul,
   UX-BATCH-2026-07-12):

     Search — TWO SCOPES behind an explicit toggle (owner-requested):
              "Titles & refs" = the original nav-index search (titles,
              references, abbreviations — the default; refs like "Eph 6:5"
              live here), and "Full text" = the MiniSearch engine over
              every verse + letter body, so a remembered PHRASE finds its
              place. A no-title-match empty state offers a one-tap jump to
              Full text. Content docs map to nav items via
              contentDocToNavItem; Hidden Manna can never surface (it has
              no nav item, and the mapper returns null).
              Full text carries the CORPUS chips — All / Scriptures /
              Volumes, SearchScreen's own control (.srch-corpus-row) and
              vocabulary, riding the same engine `corpus` option. Without
              them one query fought 31k verses and 350+ letters for 20
              rendered rows, so a remembered verse could never be isolated.
              'all' is the default (what the picker did before the chips
              existed, and SearchScreen's default too).
     Browse — the app's own top-down hierarchy as a drill-down tree
              (Bible → book → chapter grid; each Volumes collection →
              entries; Studies → chapters; Matthew Study Bible → chapter
              grid), so picking a target works exactly like navigating.
     Recent — the user's link NETWORK: recently created links as
              From ⇄ To endpoint chips; tapping an endpoint reuses that
              exact (already-refined) place as the new target in one tap.

   All three modes feed the same create/refine pipeline (createLinkTo /
   reuseEndpoint), so journal card/excerpt modes get them for free.
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from '../components/UiIcon.jsx';
import { navItemPreview } from '../../utils/nav-index.js';

/** A result row's tile (mock v2 r-link1): the book for a Bible or study chapter; a letter keeps its collection's badge. */
const isBookKind = (/** @type {string} */ kind) => /^(bible|study)/.test(kind || '');

/**
 * The three corpus scopes, in SearchScreen's order + vocabulary
 * (.srch-corpus-row). `id` is the engine's own `corpus` option value, so the
 * chips are a straight pass-through — no picker-local mapping to drift.
 * @type {Array<{id:string, label:string}>}
 */
const NAVPICK_CORPUS_SCOPES = [
  { id: 'all', label: 'All' },
  { id: 'scriptures', label: 'Scriptures' },
  { id: 'volumes', label: 'Volumes' },
];

/** The reader's edition (Settings), so the picker's index is the one Search builds: one for
    NKJV here sent the next Search open into a ~10 s rebuild, and the two evicted each other
    from the warm cache (sweep W2, 2026-10-13). StateStore is a global binding, read by name.
    @returns {string} */
function readerTranslation() {
  try {
    const s = typeof StateStore !== 'undefined' && StateStore ? StateStore.get() : null;
    return (s && s.settings && s.settings.translation) || 'nkjv';
  } catch (_e) { return 'nkjv'; }
}

/**
 * U03.2: a verse row shows the verse's words ("He who has the bride…"), not only "John 3:29 · New Testament", so
 * the reader can tell it is the verse they meant. '' when the item names no verse or its text is not loaded.
 * @param {any} item @returns {string}
 */
function verseWords(item) {
  if (!item || !item.verse) return '';
  let t = '';
  try { t = String(navItemPreview(item) || '').replace(/\s+/g, ' ').trim(); } catch (_e) { return ''; }
  if (t.length <= 70) return t;
  const cut = t.slice(0, 70);
  return cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : 70) + '…';
}

export function LinkPicker({ sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, onRequestRefine, lastCreatedLink, onLinkCreated, mode, onPickTarget }) {
  const [input, setInput] = React.useState('');
  const [view, setView] = React.useState('search'); // 'search' | 'browse' | 'recent'
  // Search scope — 'titles' (nav index: titles/refs/abbreviations, the fast
  // default) vs 'text' (MiniSearch full-text over verses + letter bodies).
  const [searchScope, setSearchScope] = React.useState('titles');
  // Corpus scope for the full-text search — 'all' | 'scriptures' | 'volumes',
  // handed straight to the engine. Sheet-local (like searchScope above), NOT
  // the persisted settings.searchCorpus the Search SCREEN owns: the picker's
  // search state is per-open by design, and narrowing a link hunt must not
  // silently re-scope the main Search screen (or vice versa).
  const [corpusScope, setCorpusScope] = React.useState('all');
  const [browsePath, setBrowsePath] = React.useState(/** @type {any[]} */ ([]));
  // Full-text results: null = idle (no query / too short), 'building' =
  // engine still preparing its index, [] / [...] = resolved rows.
  const [contentHits, setContentHits] = React.useState(/** @type {any} */ (null));
  const inputRef = React.useRef(null);
  // The corpora the picker warms (the effect below), and whether it is still open: a pick that
  // needs a corpus not yet landed waits for them (createLinkTo).
  const corporaRef = React.useRef(/** @type {Promise<any> | null} */ (null));
  const aliveRef = React.useRef(true);
  const createLinkToRef = React.useRef(/** @type {(item: any, afterLoad?: boolean) => void} */ (() => {}));
  const trapRef = useFocusTrap(true);
  // Re-read RecentNavStore every render so newly-added picks float to the top
  // without remounting the picker. Cheap localStorage read; runs at most once
  // per render.
  const [, setRecentTick] = React.useState(0);
  const bumpRecent = React.useCallback(() => setRecentTick(t => t + 1), []);
  const recent = RecentNavStore.list();
  React.useEffect(() => {
    // Guard INSIDE the timeout + clear it on unmount — the callback fires
    // 50ms later, by which point a fast close would have nulled the ref.
    const t = setTimeout(() => { if (inputRef.current) inputRef.current.focus(); }, 50);
    return () => clearTimeout(t);
  }, []);

  // Warm everything the picker's three modes depend on. The corpora loaders
  // are idempotent + async-notify-only (Q8 contract); buildNavIndex re-derives
  // when they land (signature memo), so Browse/Search fill in as data arrives.
  // A deferred MiniSearch index init keeps the "In the text" group warm by the
  // time the user has typed.
  React.useEffect(() => {
    let cancelled = false;
    // AWAIT the corpora before init(): the engine indexes whatever is loaded
    // at build time and then CACHES that index (search/cache.js), so a build
    // kicked before the 5 MB Bible lands produces — and persists — a
    // scripture-less index. The Scriptures corpus scope would be honestly,
    // silently empty. SearchScreen has always awaited them; so does this now.
    const loaders = ['__loadBibleCorpus', '__loadVotCorpus', '__loadMatthewCorpus', '__loadAnswersCorpus'].map((f) => {
      const fn = (/** @type {any} */ (window))[f];
      return (typeof fn === 'function') ? Promise.resolve(fn()).catch(() => {}) : Promise.resolve();
    });
    // Awaited with the corpora (v09-perf-01): an index built without the studies
    // is cached under a different key than one built with them.
    try { if (typeof loadBibleStudies === 'function') loaders.push(Promise.resolve(loadBibleStudies()).catch(() => {})); } catch (_e) { /* best-effort */ }
    corporaRef.current = Promise.all(loaders);
    // The 400ms floor stays: it keeps a cold ~10s index build off the picker's
    // own first paint. The corpora simply have to be in as WELL.
    const t = setTimeout(() => {
      Promise.all(loaders).then(() => {
        if (cancelled) return;
        const eng = (/** @type {any} */ (window)).VotSearchMini;
        if (eng && typeof eng.init === 'function') eng.init({ translation: readerTranslation() }).catch(() => {});
      });
    }, 400);
    return () => { cancelled = true; aliveRef.current = false; clearTimeout(t); };
  }, []);

  // Android back button closes the picker (same save/restore pattern as every

  // Compute nav-index search results (or empty when input is empty)
  const results = React.useMemo(() => {
    if (!input.trim()) return [];
    return searchNavIndex(input.trim(), 30).map(s => s.item);
  }, [input]);

  // Identity key for de-duplicating full-text hits that resolve to the same
  // destination (a phrase can match several docs folding to one letter).
  const rowKey = (it) => it.kind + '|' + (it.bookId || '') + '|' + (it.chapter || '') + '|' + (it.verse || '')
    + '|' + (it.letterId || it.entryId || '') + '|' + (it.studyChapterId || '');

  // Full-text search — debounced; rides the MiniSearch engine.
  // Runs ONLY in the 'text' scope (the toggle keeps the two searches
  // predictable and separate). Structured/reference queries return no text
  // results by design — the empty state points back to Titles & refs.
  // `corpusScope` is a search INPUT, so changing a chip re-runs the query.
  React.useEffect(() => {
    if (view !== 'search' || searchScope !== 'text') return undefined;
    const q = input.trim();
    if (q.length < 3) { setContentHits(null); return undefined; }
    let cancelled = false;
    const t = setTimeout(async () => {
      const eng = (/** @type {any} */ (window)).VotSearchMini;
      if (!eng) { setContentHits(null); return; }
      try {
        if (!eng.getState().ready) setContentHits('building');
        const res = await eng.search(q, { limit: 60, corpus: corpusScope, translation: readerTranslation() });
        if (cancelled) return;
        const seen = new Set();
        const rows = [];
        const terms = (res.parsedTerms && res.parsedTerms.length) ? res.parsedTerms : q.split(/\s+/);
        for (const r of (res && res.results) || []) {
          const item = contentDocToNavItem(r.doc);
          if (!item) continue;
          const k = rowKey(item);
          if (seen.has(k)) continue;
          seen.add(k);
          rows.push({ item, snippet: eng.snippet(r.doc.text || '', terms, 110) });
          if (rows.length >= 20) break;
        }
        setContentHits(rows);
      } catch (_e) {
        if (!cancelled) setContentHits([]); // engine failed — honest empty state
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [input, view, searchScope, corpusScope]);

  const createLinkTo = React.useCallback((/** @type {any} */ item, /** @type {boolean} */ afterLoad = false) => {
    if (!item) return;
    const target = navItemToEndpoint(item);
    if (!target) {
      // A letter, entry or study chapter is keyed at its first block's id (address stage), which
      // needs its corpus: a Recent item can name one not on the page yet. Pick it again once the
      // corpora are in, never with a key guessed from a place; still missing then, it is gone.
      const p = corporaRef.current;
      if (!afterLoad && p && item.kind !== 'bible-chapter' && item.kind !== 'study-chapter') {
        p.then(() => { if (aliveRef.current) createLinkToRef.current(item, true); });
      }
      return;
    }
    RecentNavStore.add(item);

    // mode === 'card' → return the target directly without prompting for an
    // excerpt. Used by Journal's "Insert card" flow when the user only wants
    // a chapter/letter title (no body excerpt).
    if (mode === 'card' && onPickTarget) {
      onPickTarget(target, item);
      return;
    }

    // Refinement step:
    //   Bible/study chapter without a specific verse → verse picker
    //   Letter/WTLB/Blessed/Holy-Days → excerpt picker (text range)
    //   In 'excerpt' mode we ALWAYS run the picker (even for already-versed
    //   refs like "Eph 6:5") so the user can narrow further; in link/picker
    //   default mode we only refine when a chapter has no verse yet.
    const needsVersePicker =
      (target.type === 'bible' || target.type === 'study') &&
      (mode === 'excerpt' || !target.verse);
    const needsExcerptPicker =
      target.type === 'letter' || target.type === 'wtlb' ||
      target.type === 'blessed' || target.type === 'holy-days' ||
      target.type === 'study-letter';
    if (needsVersePicker || needsExcerptPicker) {
      onRequestRefine && onRequestRefine({
        kind: needsVersePicker ? 'verse' : 'excerpt',
        target, item
      });
      return; // refinement screen takes over (it leaves us back here on confirm)
    }

    // Source-less mode without refinement (rare — only Bible refs with both
    // book and verse pre-supplied AND not in excerpt mode). In picker mode,
    // hand the target back; in link mode, require a source to persist.
    if (mode === 'card' || mode === 'excerpt') {
      onPickTarget && onPickTarget(target, item);
      return;
    }
    if (!sourceKey) return;
    // Direct create: stay open so user can confirm (✓) or undo (×).
    const sourceEndpoint = buildSourceEndpoint(sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText);
    const newLink = persistLink(sourceEndpoint, target);
    if (newLink) {
      bumpRecent();
      onLinkCreated(newLink);
    }
  }, [sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, bumpRecent, onLinkCreated, mode, onPickTarget, onRequestRefine]);
  createLinkToRef.current = createLinkTo;

  // Reuse a stored link endpoint as the new target, verbatim — it is already
  // refined (verse span / excerpt range included), so no refinement step.
  const reuseEndpoint = React.useCallback((ep) => {
    if (!ep || !ep.key) return;
    const target = { ...ep };
    if (mode === 'card' || mode === 'excerpt') {
      onPickTarget && onPickTarget(target, { label: target.label || '', collection: target.collection || '' });
      return;
    }
    if (!sourceKey) return;
    const sourceEndpoint = buildSourceEndpoint(sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText);
    const newLink = persistLink(sourceEndpoint, target);
    if (newLink) {
      bumpRecent();
      onLinkCreated(newLink);
    }
  }, [mode, onPickTarget, sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, bumpRecent, onLinkCreated]);

  // Undo the most-recently-created link WITHOUT closing the picker, so the
  // user can immediately re-pick the correct target. Closing (× / hardware
  // back) intentionally KEEPS the created link — matching every other sheet
  // in the app where × is a neutral dismiss, not a discard. (The old header
  // red-× that silently removed the link on close was the app's only sheet
  // where dismiss meant destroy; Undo now owns that, clearly labelled.)
  const undoLastLink = React.useCallback(() => {
    if (!lastCreatedLink) return;
    LinkStore.remove(lastCreatedLink.id);
    onLinkCreated(null);
    // Return focus to the search field so re-picking is one action away.
    if (inputRef.current) inputRef.current.focus();
  }, [lastCreatedLink, onLinkCreated]);

  // Render a row for a nav item (used in Results / Recent-picks / Browse
  // lists; `extra` renders a snippet line under the label for text hits).
  const renderItemRow = (item, key, extra) => (
    <button
      key={key}
      className="navpick-row"
      onClick={() => createLinkTo(item)}
    >
      <div className={"navpick-row-icon navpick-row-icon-" + item.kind}>
        {isBookKind(item.kind) ? <UiIcon name="book" /> : (COL_NAV_ICON.get(item.collection) || '?')}
      </div>
      <div className="navpick-row-text">
        <div className="navpick-row-label">{item.label}</div>
        {extra ? <div className="navpick-row-snippet">{extra}</div>
          : verseWords(item) ? <div className="navpick-row-snippet">{verseWords(item)}</div>
            : <div className="navpick-row-cat">{item.category || ''}</div>}
      </div>
      <UiIcon name="chev" size="sm" className="navpick-row-chevron" />
    </button>
  );

  /* ── Browse tree rendering ───────────────────────────────────────────── */
  const tree = view === 'browse' ? buildNavTree() : null;
  const browseTop = browsePath.length ? browsePath[browsePath.length - 1] : null;
  const pushBrowse = (node) => setBrowsePath((p) => [...p, node]);
  const popBrowse = () => setBrowsePath((p) => p.slice(0, -1));

  const renderBrowseGroupRow = (key, icon, iconKind, label, count, onOpen) => (
    <button key={key} className="navpick-row" onClick={onOpen}>
      <div className={"navpick-row-icon" + (iconKind ? " navpick-row-icon-" + iconKind : "")}>{icon}</div>
      <div className="navpick-row-text">
        <div className="navpick-row-label">{label}</div>
        <div className="navpick-row-cat">{count}</div>
      </div>
      <UiIcon name="chev" size="sm" className="navpick-row-chevron" />
    </button>
  );

  /** "1 chapter", "6 chapters": a count whose noun agrees with it. */
  const countLabel = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  const renderBrowse = () => {
    if (!tree) return null;
    // Level 0 — the app's own top-level sections, in home-menu order.
    if (!browseTop) {
      const rows = [];
      if (tree.bibleBooks.length) {
        rows.push(renderBrowseGroupRow('bible', 'OT', 'bible-chapter', 'The Holy Bible', countLabel(tree.bibleBooks.length, 'book', 'books'),
          () => pushBrowse({ type: 'bible', label: 'The Holy Bible' })));
      }
      if (tree.matthewChapters.length) {
        rows.push(renderBrowseGroupRow('msb', 'SB', 'study-chapter', 'Matthew Study Bible', countLabel(tree.matthewChapters.length, 'chapter', 'chapters'),
          () => pushBrowse({ type: 'chapters', label: 'Matthew Study Bible', chapters: tree.matthewChapters })));
      }
      tree.collections.forEach((c) => {
        // The badge is looked up by the entries' registry label, which is what
        // COL_NAV_ICON is keyed by and what each entry row below uses. The
        // group's own label is its CATEGORY, and Holy Days' category ('Holy
        // Days') is not its registry label ('Regarding The Holy Days'), so a
        // lookup by the group label found nothing and the row wore a '?'.
        const first = c.entries[0];
        const icon = COL_NAV_ICON.get((first && first.collection) || c.label) || '?';
        rows.push(renderBrowseGroupRow('col:' + c.label, icon, first && first.kind, c.label,
          countLabel(c.entries.length, 'entry', 'entries'),
          () => pushBrowse({ type: 'entries', label: c.label, entries: c.entries })));
      });
      tree.studies.forEach((s) => {
        rows.push(renderBrowseGroupRow('study:' + s.label, 'LS', 'study-letter-chapter', s.label, countLabel(s.chapters.length, 'chapter', 'chapters'),
          () => pushBrowse({ type: 'entries', label: s.label, entries: s.chapters })));
      });
      if (!rows.length) {
        return (
          <div className="navpick-empty">
            <div className="navpick-empty-title">Loading the library…</div>
            <div className="navpick-empty-hint">The books and letters are still loading — this list fills in automatically.</div>
          </div>
        );
      }
      return <>{rows}</>;
    }
    // Level 1 under The Holy Bible — book list.
    if (browseTop.type === 'bible') {
      return (
        <>
          {tree.bibleBooks.map((b) => renderBrowseGroupRow(b.bookId,
            b.category === 'Old Testament' ? 'OT' : 'NT', 'bible-chapter',
            b.title, countLabel(b.chapters.length, 'chapter', 'chapters'),
            () => pushBrowse({ type: 'chapters', label: b.title, chapters: b.chapters })))}
        </>
      );
    }
    // Chapter grid (a Bible book or the Matthew Study Bible).
    if (browseTop.type === 'chapters') {
      return (
        <div className="navpick-ch-grid">
          {browseTop.chapters.map((ch) => (
            <button key={ch.chapter} className="navpick-ch-btn" onClick={() => createLinkTo(ch)}>{ch.chapter}</button>
          ))}
        </div>
      );
    }
    // Entry list (a letters collection or a study's chapters).
    if (browseTop.type === 'entries') {
      return <>{browseTop.entries.map((e, i) => renderItemRow(e, 'b' + i))}</>;
    }
    return null;
  };

  /* ── Recent links (the link network) ─────────────────────────────────── */
  const recentLinks = view === 'recent'
    ? ((typeof LinkStore !== 'undefined' && LinkStore.all) ? LinkStore.all().slice().sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 25) : [])
    : [];

  const renderRecentLinks = () => {
    if (!recentLinks.length) {
      return (
        <div className="navpick-empty">
          <div className="navpick-empty-title">No links yet</div>
          <div className="navpick-empty-hint">Links you create will appear here, so you can link to the same places again in one tap.</div>
        </div>
      );
    }
    return (
      <>
        <div className="navpick-hintline">Tap either end of a link to use that place again.</div>
        {recentLinks.map((l) => (
          <div key={l.id} className="navpick-link-row">
            <button className="navpick-link-endpoint" onClick={() => reuseEndpoint(l.source)}>
              <span className="navpick-link-ep-eyebrow">From</span>
              <span className="navpick-link-ep-label">{(l.source && l.source.label) || '—'}</span>
            </button>
            <span className="navpick-link-arrow" aria-hidden="true">{"⇄"}</span>
            <button className="navpick-link-endpoint" onClick={() => reuseEndpoint(l.target)}>
              <span className="navpick-link-ep-eyebrow">To</span>
              <span className="navpick-link-ep-label">{(l.target && l.target.label) || '—'}</span>
            </button>
          </div>
        ))}
      </>
    );
  };

  const isEmptyQuery = !input.trim();
  const corpusScopeLabel = (NAVPICK_CORPUS_SCOPES.find((c) => c.id === corpusScope) || NAVPICK_CORPUS_SCOPES[0]).label;
  const VIEW_TABS = [
    { id: 'search', label: 'Search' },
    { id: 'browse', label: 'Browse' },
    { id: 'recent', label: 'Recent' },
  ];
  const dialogTitle = mode === 'card' ? 'Embed a Card' : mode === 'excerpt' ? 'Embed an Excerpt' : 'Link to…';
  // r-link3 (the UI pass, mock v2 readers): once a link is made the sheet says so in one card,
  // "Linked to John 15:5", with Undo, Link another and Done in words.
  const showDone = !mode && !!lastCreatedLink;
  const linkedTo = (lastCreatedLink && lastCreatedLink.target && lastCreatedLink.target.label) || 'the place you chose';
  const shortSource = sourceText ? (sourceText.length > 40 ? sourceText.slice(0, 38) + '…' : sourceText) : '';

  return (
    <div className="link-picker-overlay" onClick={onClose}>
      <div className="link-picker-sheet navpick-sheet rd-form-sheet rd-link-sheet" ref={trapRef} role="dialog" aria-modal="true" aria-labelledby="link-picker-title" onClick={e => e.stopPropagation()}>
        {showDone ? (
          <div className="navpick-success" role="status">
            <div className="rd-link-done-head">
              <span className="rd-link-done-tick" aria-hidden="true"><UiIcon name="check" size="sm" /></span>
              <h2 className="ui-sheet-title" id="link-picker-title">Linked to {linkedTo}</h2>
            </div>
            <p className="rd-note navpick-success-text">
              {(shortSource ? 'From “' + shortSource + '”' : 'From these words') + (sourceLabel ? ' in ' + sourceLabel : '') + '. A link mark now sits beside those words.'}
            </p>
            <div className="rd-link-done-foot">
              <button type="button" className="ui-btn is-text navpick-undo" onClick={undoLastLink} aria-label="Undo this link">Undo</button>
              <button type="button" className="ui-btn rd-link-another" onClick={() => onLinkCreated(null)}>Link another</button>
              <button type="button" className="ui-btn is-primary navpick-close" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : (
        <>
        {/* r-link1 (the UI pass, mock v2 readers): "Link to…", where from, then Search | Browse | Recent, the
            field, and the two scopes as chips. The close keeps nothing half-made: no link exists yet. */}
        <div className="navpick-header">
          <h2 className="ui-sheet-title navpick-title" id="link-picker-title">{dialogTitle}</h2>
          <button type="button" className="rd-field-clear navpick-x navpick-close" onClick={onClose} aria-label="Close"><UiIcon name="x" /></button>
        </div>
        {!mode && sourceKey && (
          <div className="navpick-context">
            <div className="navpick-context-source">From {sourceLabel || 'this passage'}</div>
            {sourceText ? (
              <div className="rd-quote navpick-context-excerpt">{sourceText.length > 90 ? sourceText.slice(0, 88) + '…' : sourceText}</div>
            ) : null}
          </div>
        )}
        <div className="ui-seg rd-seg navpick-tabs" role="tablist" aria-label="How to pick a target">
          {VIEW_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={view === t.id}
              className="ui-seg-item navpick-tab"
              onClick={() => setView(t.id)}
            >{t.label}</button>
          ))}
        </div>
        {view === 'search' && (
          <>
            <div className="ui-field rd-field navpick-search-wrap">
              <UiIcon name="search" size="sm" />
              <input
                ref={inputRef}
                className="navpick-search-input"
                placeholder={searchScope === 'text' ? "Search the text…" : "Search titles…"}
                aria-label={searchScope === 'text' ? "Search any phrase in the text" : "Search titles and references"}
                value={input}
                onChange={e => setInput(e.target.value)}
                enterKeyHint="search"
                /* A06.7: Enter shows the results and makes no link. It linked the top hit, a link the
                   reader never saw (the keyboard covered the list, and the text search lags the box):
                   a link is made by a tap on the row it names. Enter puts the keyboard away. */
                onKeyDown={e => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  e.currentTarget.blur();
                }}
              />
              {input && (
                <button type="button" className="rd-field-clear" aria-label="Clear the search"
                  onClick={() => { setInput(''); if (inputRef.current) inputRef.current.focus(); }}><UiIcon name="x" size="sm" /></button>
              )}
            </div>
            {/* Scope: the titles index vs the full text, kept apart (owner-requested) so each stays predictable. */}
            <div className="ui-chips navpick-scope" role="radiogroup" aria-label="Search scope">
              <button type="button" role="radio" aria-checked={searchScope === 'titles'}
                className={'ui-chip navpick-scope-btn' + (searchScope === 'titles' ? ' is-on' : '')} onClick={() => setSearchScope('titles')}>Titles and references</button>
              <button type="button" role="radio" aria-checked={searchScope === 'text'}
                className={'ui-chip navpick-scope-btn' + (searchScope === 'text' ? ' is-on' : '')} onClick={() => setSearchScope('text')}>Inside the text</button>
            </div>
            {/* Corpus chips — SearchScreen's All / Scriptures / Volumes control, only in the full-text scope. */}
            {searchScope === 'text' && (
              <div className="ui-chips navpick-corpus" role="radiogroup" aria-label="Search corpus">
                {NAVPICK_CORPUS_SCOPES.map((c) => (
                  <button
                    key={c.id}
                    type="button" role="radio" aria-checked={corpusScope === c.id}
                    className={'ui-chip navpick-corpus-btn' + (corpusScope === c.id ? ' is-on' : '')}
                    onClick={() => setCorpusScope(c.id)}
                  >{c.label}</button>
                ))}
              </div>
            )}
          </>
        )}
        {/* Browse breadcrumb — back one level + where you are */}
        {view === 'browse' && browsePath.length > 0 && (
          <div className="navpick-crumb">
            <button className="navpick-crumb-back" onClick={popBrowse} aria-label="Back one level">{"‹"}</button>
            <span className="navpick-crumb-label">{browsePath[browsePath.length - 1].label}</span>
          </div>
        )}
        {/* Body */}
        <div className="navpick-body">
          {view === 'browse' ? renderBrowse() :
          view === 'recent' ? renderRecentLinks() :
          isEmptyQuery ? (
            recent.length > 0 ? (
              <>
                <div className="navpick-section-label">Recent</div>
                {recent.map((item, i) => renderItemRow(item, 'r' + i))}
              </>
            ) : (
              <div className="navpick-empty">
                <div className="navpick-empty-title">Search to link</div>
                <div className="navpick-empty-hint">Try a title or a reference like &quot;Eph 6:5&quot; — or choose Inside the text to search any phrase inside the verses and letters.</div>
              </div>
            )
          ) : searchScope === 'titles' ? (
            results.length > 0 ? (
              <>
                <div className="navpick-section-label">Titles and places</div>
                {results.map((item, i) => renderItemRow(item, 's' + i))}
                {!mode && <p className="rd-note">Pick a place, then choose the exact words to link to.</p>}
              </>
            ) : (
              <div className="navpick-empty">
                <div className="navpick-empty-title">No titles match</div>
                <div className="navpick-empty-hint">Try &quot;Genesis 1&quot;, &quot;Eph 6:5&quot;, &quot;The Wide Path&quot; — or search inside the text itself.</div>
                <button type="button" className="navpick-scope-jump" onClick={() => setSearchScope('text')}>Search the full text instead</button>
              </div>
            )
          ) : (
            <>
              {contentHits === 'building' && (
                <div className="navpick-hintline">Preparing text search — the first run can take a few seconds…</div>
              )}
              {contentHits === null && (
                <div className="navpick-hintline">Type at least three letters to search the text.</div>
              )}
              {Array.isArray(contentHits) && contentHits.length > 0 && (
                <>
                  <div className="navpick-section-label">In the text</div>
                  {contentHits.map((h, i) => renderItemRow(h.item, 'c' + i, h.snippet ? '“' + h.snippet + '”' : null))}
                </>
              )}
              {Array.isArray(contentHits) && contentHits.length === 0 && (
                <div className="navpick-empty">
                  {/* Name the CORPUS that came up empty — otherwise a narrowed
                      scope reads as "the phrase isn't in the app at all". */}
                  <div className="navpick-empty-title">
                    {corpusScope === 'all' ? 'Nothing in the text matches' : 'Nothing in ' + corpusScopeLabel + ' matches'}
                  </div>
                  <div className="navpick-empty-hint">Inside the text finds phrases inside verses and letters. For references like &quot;Eph 6:5&quot; or titles, choose Titles and references.</div>
                  {corpusScope !== 'all' && (
                    <button type="button" className="navpick-scope-jump" onClick={() => setCorpusScope('all')}>Search every corpus instead</button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  );
}
