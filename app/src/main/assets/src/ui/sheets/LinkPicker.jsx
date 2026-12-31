/* ═══════════════════════════════════════════════════════════════════════
   LinkPicker — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Where a link goes, found in one of three ways:

     Search — Search itself (screens/search-run.js, search-answer.jsx): one box for a title, a reference or a line from
              the middle, with what the Search page would answer, in its cards, under the same All, Bible and Volumes.
              The choice of side is the sheet's own. A verse tapped is linked; a letter opens at the passage found,
              its sentence chosen (LetterExcerptPickerScreen.jsx).
     Browse — the app's own top-down hierarchy as a drill-down tree
              (Bible → book → chapter grid; each Volumes collection →
              entries; Studies → chapters; Matthew Study Bible → chapter
              grid), so picking a target works exactly like navigating.
     Recent — the user's link NETWORK: recently created links as
              From ⇄ To endpoint chips; tapping an endpoint reuses that
              exact (already-refined) place as the new target in one tap.

   All three feed the same create/refine pipeline (createLinkTo /
   reuseEndpoint), so journal card/excerpt modes get them for free.
   While the words of a letter or a verse are chosen, the sheet stands under that screen (`covered`), so Back finds the
   list as it was left.
   ═══════════════════════════════════════════════════════════════════════ */

import { SheetGrab } from '../components/SheetHandle.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { SrchSuggest } from '../components/SrchSuggest.jsx';
import { cardTerms } from '../components/SrchCard.jsx';
import { chars, pickEngine, useSearchRun, useSuggestions } from '../screens/search-run.js';
import { cardsOf, PLACEHOLDER, SrchAnswer, SrchList, SrchTabs, useSearchAnswer } from '../screens/search-answer.jsx';
import { navItemOf, navItemPreview, readLately, refToNavItem } from '../../utils/nav-index.js';
import { foundPlace } from '../../utils/found-place.js';
import { stepResult } from '../../utils/result-keys.js';
import { isTextKind } from '../../utils/bookmark-source.js';
import { psalmName } from '../../utils/chapter-name.js';
import { cutAtWord } from '../../utils/cut-at-word.js';
import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';

/** @type {any[]} the app's own pages are no place a link goes to */
const NO_PAGES = [];
const SIDES = [['all', 'All'], ['scriptures', 'Bible'], ['volumes', 'Volumes']];

/**
 * U03.2: a verse row shows the verse's words ("He who has the bride…"), not only "John 3:29 · New Testament", so
 * the reader can tell it is the verse they meant. '' when the item names no verse or its text is not loaded.
 * @param {any} item @returns {string}
 */
function verseWords(item) {
  if (!item || !item.verse) return '';
  let t = '';
  try { t = String(navItemPreview(item) || '').replace(/\s+/g, ' ').trim(); } catch (_e) { return ''; }
  return t.length > 70 ? cutAtWord(t, 70) + '…' : t;
}

export function LinkPicker({ sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText, onClose, onRequestRefine, lastCreatedLink, onLinkCreated, mode, onPickTarget, covered = false }) {
  const [input, setInput] = React.useState('');
  const [view, setView] = React.useState('search'); // 'search' | 'browse' | 'recent'
  const [tab, setTab] = React.useState('all');
  const [browsePath, setBrowsePath] = React.useState(/** @type {any[]} */ ([]));
  const inputRef = React.useRef(null);
  const bodyRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const headRef = React.useRef(/** @type {HTMLHeadingElement | null} */ (null));
  /* The row tapped last, and where the focus goes when the card "Linked to" is left. */
  const rowRef = React.useRef(/** @type {HTMLElement | null} */ (null));
  const backTo = React.useRef(/** @type {HTMLElement | null} */ (null));
  // The corpora the picker warms (the effect below), and whether it is still open: a pick that
  // needs a corpus not yet landed waits for them (createLinkTo).
  const corporaRef = React.useRef(/** @type {Promise<any> | null} */ (null));
  const aliveRef = React.useRef(true);
  const [opened] = React.useState(() => Date.now());
  const createLinkToRef = React.useRef(/** @type {(item: any, place?: any, afterLoad?: boolean) => void} */ (() => {}));
  const trapRef = useFocusTrap(true);
  // Re-read RecentNavStore every render so newly-added picks float to the top
  // without remounting the picker. Cheap localStorage read; runs at most once
  // per render.
  const [, setRecentTick] = React.useState(0);
  const bumpRecent = React.useCallback(() => setRecentTick(t => t + 1), []);
  // For a journal entry: first what was just read, which is mostly what goes into it, then what was put in before.
  const settings = StateStore.get().settings || {};
  const read = mode && typeof HistoryStore !== 'undefined' && settings.historyEnabled !== false ? readLately(HistoryStore.list()) : [];
  const recent = [...read, ...RecentNavStore.list().filter((x) => !read.some((r) => r.label === x.label && r.kind === x.kind && r.collection === x.collection))];
  React.useEffect(() => {
    // In the tap that opened it, not after a wait: an iPhone brings its keyboard up for no later focus.
    if (inputRef.current) inputRef.current.focus();
  }, []);

  // Browse, Recent and a pick need the corpora on the page (the index can come out of the cache without them). The
  // loaders are idempotent + async-notify-only (Q8 contract); buildNavIndex re-derives when they land (signature
  // memo), so Browse fills in as data arrives.
  React.useEffect(() => {
    let cancelled = false;
    const loaders = ['__loadBibleCorpus', '__loadVotCorpus', '__loadMatthewCorpus', '__loadAnswersCorpus'].map((f) => {
      const fn = (/** @type {any} */ (window))[f];
      return (typeof fn === 'function') ? Promise.resolve(fn()).catch(() => {}) : Promise.resolve();
    });
    try { if (typeof loadBibleStudies === 'function') loaders.push(Promise.resolve(loadBibleStudies()).catch(() => {})); } catch (_e) { /* best-effort */ }
    corporaRef.current = Promise.all(loaders);
    void corporaRef.current.then(() => { if (!cancelled) bumpRecent(); });   // what was read lately has its rows now
    return () => { cancelled = true; aliveRef.current = false; };
  }, [bumpRecent]);

  // A place that is whole: handed back, or linked. The sheet stays open, for Undo and Link another.
  const linkTo = (/** @type {any} */ target, /** @type {any} */ item) => {
    if (mode) { onPickTarget && onPickTarget(target, item); return; }
    if (!sourceKey) return;
    const newLink = persistLink(buildSourceEndpoint(sourceKey, sourceLabel, sourceStart, sourceEnd, sourceText), target);
    if (newLink) {
      bumpRecent();
      onLinkCreated(newLink);
    }
  };

  /** @param {any} what a nav item, or what makes it @param {any} [place] the words of it that were found, for the screen that chooses words */
  const createLinkTo = (/** @type {any} */ what, /** @type {any} */ place = null, afterLoad = false) => {
    const item = typeof what === 'function' ? what() : what;
    const target = item && navItemToEndpoint(item);
    if (!target) {
      // A letter, entry or study chapter is keyed at its first block's id (address stage), which
      // needs its corpus: a Recent item, or a result of an index out of the cache, can name one not on the page yet. Pick it
      // again once the corpora are in, never with a key guessed from a place; still missing then, it is gone.
      const p = corporaRef.current;
      if (!afterLoad && p) p.then(() => { if (aliveRef.current) createLinkToRef.current(what, place, true); });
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
      isTextKind(target.type) || target.type === 'study-letter';
    if (needsVersePicker || needsExcerptPicker) {
      onRequestRefine && onRequestRefine({
        kind: needsVersePicker ? 'verse' : 'excerpt',
        target, item, place
      });
      return; // refinement screen takes over (it leaves us back here on confirm)
    }

    linkTo(target, item);
  };
  createLinkToRef.current = createLinkTo;

  // Reuse a stored link endpoint as the new target, verbatim — it is already
  // refined (verse span / excerpt range included), so no refinement step.
  const reuseEndpoint = (/** @type {any} */ ep) => {
    if (ep && ep.key) linkTo({ ...ep }, { label: ep.label || '', collection: ep.collection || '' });
  };

  // Undo the most-recently-created link WITHOUT closing the picker, so the
  // user can immediately re-pick the correct target. Closing (× / hardware
  // back) intentionally KEEPS the created link — matching every other sheet
  // in the app where × is a neutral dismiss, not a discard. (The old header
  // red-× that silently removed the link on close was the app's only sheet
  // where dismiss meant destroy; Undo now owns that, clearly labelled.)
  const undoLastLink = () => {
    if (!lastCreatedLink) return;
    // a pair that was linked before this sheet opened was not made here: it stays
    if (lastCreatedLink.created >= opened) LinkStore.remove(lastCreatedLink.id);
    backTo.current = rowRef.current || inputRef.current;
    onLinkCreated(null);
  };
  const linkAnother = () => { backTo.current = inputRef.current; onLinkCreated(null); };

  /* ── Search ──────────────────────────────────────────────────────────── */
  // A "/" shortcut is the Search page's: here it is no more than the words after it.
  const q = input.trim().replace(/^\/+\s*/, '');
  const [box] = React.useState(() => ({ last: null }));
  const run = useSearchRun({ q, settings, box });
  const side = /** @type {''|'scriptures'|'volumes'} */ (tab === 'all' ? '' : tab);
  const { suggestions, suggestOpen, activeSug, closeSuggest, reopen, settle, boxProps } = useSuggestions(run, { query: input, side, places: NO_PAGES, inputRef, still: true, root: bodyRef, onPick: (s) => pickSuggestion(s) });
  const searchFor = (/** @type {string} */ text) => { setInput(text); settle(text); };
  const a = useSearchAnswer(run, { tab, side, suggestOpen, closeSuggest, searchFor });
  const { state } = run;
  // Another list begins at its top (the Search page's own rule); the same one ranked again keeps its place. Where what
  // was pressed went with the old one, the keyboard goes on from the side or the level it opened.
  React.useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body) body.scrollTop = 0;
    if (document.activeElement !== document.body || !trapRef.current) return;
    const el = /** @type {HTMLElement | null} */ (trapRef.current.querySelector(view === 'browse' ? '.navpick-crumb-back, .navpick-row' : '.srch-corpus-btn.active'));
    if (el) el.focus({ preventScroll: true });
  }, [state.memo, tab, view, browsePath, trapRef]);

  /** What was tapped: a card of the answer (`__direct`: a place typed by its name), a passage of one, a text offered as it is typed. */
  const pick = (/** @type {any} */ entry) => {
    const r = entry.__direct ? entry.ref : null;
    if (r && r.kind === 'ref-book') {
      const id = /^matthew/.test(r.bookId) ? 'matthew-plain' : r.bookId;
      const book = buildNavTree().bibleBooks.find((b) => b.bookId === id);
      if (book) { setView('browse'); setBrowsePath([{ type: 'bible', label: 'The Bible' }, bookNode(book)]); }
      return;
    }
    if (r) { createLinkTo(() => refToNavItem(r, !mode)); return; }
    const found = foundPlace(entry.doc, entry.terms ? state.terms : [], entry);
    createLinkTo(() => contentDocToNavItem(entry.doc), found && !found.top
      ? { text: found.text, terms: cardTerms(entry, state.terms, state.stopTyped), query: state.asked ? state.asked.topic : run.answered } : null);
  };
  const pickSuggestion = (/** @type {any} */ s) => {
    if (s.kind === 'word') { searchFor(s.query); return; }
    settle(input);
    pick(s.doc ? { doc: s.doc } : { __direct: true, ref: pickEngine().parse(s.query, { corpus: 'all' }) });
  };
  /** A letter that cites the verse typed: at the citation. @param {any} to @param {string} [said] the sentence that cites it */
  const pickCite = (to, said) => createLinkTo(() => navItemOf(to.volKey, to.studyChapterId || to.letterId || to.entryId), said ? { text: said.replace(/^…|…$/g, ''), terms: [], query: '' } : null);

  // One row of every list here: its name, where it stands or how much it holds, and words of its text.
  const renderRow = (key, label, line, onOpen, words) => (
    <button key={key} className="ui-row ui-row-press no-lead navpick-row" onClick={onOpen}>
      <span className="ui-row-text">
        <span className="ui-row-title">{label}</span>
        {line ? <span className="ui-row-meta">{line}</span> : null}
        {words ? <span className="ui-row-meta">{words}</span> : null}
      </span>
      <UiIcon name="chev" className="ui-row-chev" />
    </button>
  );
  // A nav item's row. The place is left out where the name says it: a verse, and a row
  // of a collection open in Browse. Two studies share chapter names, so a study's chapter names its study.
  const renderItemRow = (item, key) => {
    const words = verseWords(item);
    return renderRow(key, item.label, view === 'browse' || (item.verse && words) ? '' : item.studyId ? studyShortTitle(item.collection) : item.category,
      () => createLinkTo(item), words);
  };

  const renderEmpty = (/** @type {string} */ text) => <div className="navpick-empty"><div className="navpick-empty-title">{text}</div></div>;

  /* ── Browse tree rendering ───────────────────────────────────────────── */
  const tree = view === 'browse' ? buildNavTree() : null;
  const browseTop = browsePath.length ? browsePath[browsePath.length - 1] : null;
  const pushBrowse = (node) => setBrowsePath((p) => [...p, node]);
  const popBrowse = () => setBrowsePath((p) => p.slice(0, -1));
  const bookNode = (b) => ({ type: 'chapters', label: b.title, chapters: b.chapters });

  const renderBrowse = () => {
    if (!tree) return null;
    // Level 0 — the app's own top-level sections, in home-menu order.
    if (!browseTop) {
      const rows = [];
      if (tree.bibleBooks.length) rows.push(renderRow('bible', 'The Bible', '', () => pushBrowse({ type: 'bible', label: 'The Bible' })));
      if (tree.matthewChapters.length) {
        rows.push(renderRow('msb', 'Matthew Study Bible', '', () => pushBrowse({ type: 'chapters', label: 'Matthew Study Bible', chapters: tree.matthewChapters })));
      }
      tree.collections.forEach((c) => rows.push(renderRow('col:' + c.label, c.label, '', () => pushBrowse({ type: 'entries', label: c.label, entries: c.entries }))));
      tree.studies.forEach((s) => rows.push(renderRow('study:' + s.label, s.label, '', () => pushBrowse({ type: 'entries', label: s.label, entries: s.chapters }))));
      return rows.length ? <div className="ui-group">{rows}</div> : renderEmpty('Loading…');
    }
    // Level 1 under The Bible: its books.
    if (browseTop.type === 'bible') {
      return (
        <div className="ui-group">
          {tree.bibleBooks.map((b) => renderRow(b.bookId, b.title, '', () => pushBrowse(bookNode(b))))}
        </div>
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
      return <div className="ui-group">{browseTop.entries.map((e, i) => renderItemRow(e, 'b' + i))}</div>;
    }
    return null;
  };

  /* ── Recent links (the link network) ─────────────────────────────────── */
  const recentLinks = view === 'recent'
    ? ((typeof LinkStore !== 'undefined' && LinkStore.all) ? LinkStore.all().slice().sort((a, b) => (b.created || 0) - (a.created || 0)).slice(0, 25) : [])
    : [];

  const renderEnd = (/** @type {string} */ eyebrow, /** @type {any} */ ep) => (
    <button className="navpick-link-endpoint" onClick={() => reuseEndpoint(ep)}>
      <span className="navpick-link-ep-eyebrow">{eyebrow}</span>
      <span className="navpick-link-ep-label">{psalmName(ep && ep.label) || '—'}</span>
    </button>
  );
  const renderRecentLinks = () => {
    if (!recentLinks.length) return renderEmpty('Nothing here yet');
    return (
      <>
        <div className="navpick-hintline">Tap either end to use it again.</div>
        {recentLinks.map((l) => (
          <div key={l.id} className="navpick-link-row">
            {renderEnd('From', l.source)}
            <span className="navpick-link-arrow" aria-hidden="true">{"⇄"}</span>
            {renderEnd('To', l.target)}
          </div>
        ))}
      </>
    );
  };

  const recentRows = recent.length ? (
    <>
      <div className="navpick-section-label">Recent</div>
      <div className="ui-group">{recent.map((item, i) => renderItemRow(item, 'r' + i))}</div>
    </>
  ) : null;
  const card = cardsOf(a, pick);
  const VIEW_TABS = [
    { id: 'search', label: 'Search' },
    { id: 'browse', label: 'Browse' },
    // the links made; an entry's own Recent stands under the search
    ...(mode ? [] : [{ id: 'recent', label: 'Recent' }]),
  ];
  const dialogTitle = mode === 'card' ? 'Add a letter or chapter' : mode === 'excerpt' ? 'Add an excerpt' : 'Link to…';
  // r-link3 (the UI pass, mock v2 readers): once a link is made the sheet says so in one card,
  // "Linked to John 15:5", with Undo, Link another and Done in words.
  const showDone = !mode && !!lastCreatedLink;
  // Back and Escape go up one step in Browse, then close it. While a refine screen is showing it waits under that one
  // (`covered`), and they are that screen's.
  useModalRegistry({ id: 'link-picker', dismiss: view === 'browse' && browseTop && !showDone ? popBrowse : onClose, active: !covered });
  React.useLayoutEffect(() => {
    if (showDone && !covered) { if (headRef.current) headRef.current.focus(); return; }
    const el = backTo.current && backTo.current.isConnected ? backTo.current : inputRef.current;
    if (backTo.current && el) { el.focus({ preventScroll: true }); if (el === inputRef.current) inputRef.current.select(); }
    backTo.current = null;
  }, [showDone, covered]);
  const linkedTo = psalmName(lastCreatedLink && lastCreatedLink.target && lastCreatedLink.target.label) || 'the place you chose';
  const chosen = normalizeExcerptDisplay(sourceText), shortSource = chosen.length > 40 ? cutAtWord(chosen, 40) + '…' : chosen;

  return (
    <div className="link-picker-overlay" style={covered ? { visibility: 'hidden' } : undefined} onClick={onClose}>
      <div className={'link-picker-sheet navpick-sheet rd-form-sheet rd-link-sheet' + (showDone ? '' : ' is-finding')} ref={trapRef} role="dialog" aria-modal="true" aria-labelledby={showDone ? 'link-picker-done' : 'link-picker-title'}
        onClick={e => e.stopPropagation()}>
        <SheetGrab onClose={onClose} />
        {showDone ? (
          <div className="navpick-success" role="status">
            <div className="rd-link-done-head">
              <span className="rd-link-done-tick" aria-hidden="true"><UiIcon name="check" size="sm" /></span>
              <h2 className="ui-sheet-title" id="link-picker-done" ref={headRef} tabIndex={-1}>Linked to {linkedTo}</h2>
            </div>
            <p className="rd-note navpick-success-text">
              {(shortSource ? 'From “' + shortSource + '”' : 'From these words') + (sourceLabel ? ' in ' + psalmName(sourceLabel) : '') + '.'}
            </p>
            <div className="rd-link-done-foot">
              <button type="button" className="ui-btn is-text navpick-undo" onClick={undoLastLink} aria-label="Undo this link">Undo</button>
              <button type="button" className="ui-btn rd-link-another" onClick={linkAnother}>Link another</button>
              <button type="button" className="ui-btn is-primary navpick-close" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : null}
        {/* r-link1 (the UI pass, mock v2 readers): "Link to…", where from, then Search | Browse | Recent, the
            field and its sides. The close keeps nothing half-made: no link exists yet. Under the card "Linked to" the
            list waits as it was, for Undo and Link another. */}
        <div className="navpick-find" hidden={showDone}>
        <div className="navpick-header">
          <h2 className="ui-sheet-title navpick-title" id="link-picker-title">{dialogTitle}</h2>
          <button type="button" className="rd-field-clear navpick-x navpick-close" onClick={onClose} aria-label="Close"><UiIcon name="x" /></button>
        </div>
        {!mode && sourceKey && (
          <div className="navpick-context">
            <div className="navpick-context-source">From {psalmName(sourceLabel) || 'this passage'}</div>
            {sourceText ? (
              <div className="rd-quote navpick-context-excerpt">{shortSource}</div>
            ) : null}
          </div>
        )}
        <div className="ui-seg rd-seg navpick-tabs" role="tablist" aria-label="How to find it">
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
                {...boxProps}
                className="navpick-search-input"
                aria-label="Search"
                placeholder={PLACEHOLDER[tab]}
                value={input}
                onChange={(e) => { reopen(); setInput(e.target.value); }}
              />
              {input && (
                <button type="button" className="rd-field-clear" aria-label="Clear the search"
                  onClick={() => { setInput(''); if (inputRef.current) inputRef.current.focus(); }}><UiIcon name="x" size="sm" /></button>
              )}
            </div>
            <SrchTabs a={a} tabs={SIDES} onPick={setTab} />
          </>
        )}
        {/* Browse breadcrumb — back one level + where you are */}
        {view === 'browse' && browsePath.length > 0 && (
          <div className="navpick-crumb">
            <button className="navpick-crumb-back" onClick={popBrowse} aria-label="Back one level"><UiIcon name="back" /></button>
            <span className="navpick-crumb-label">{browsePath[browsePath.length - 1].label}</span>
          </div>
        )}
        {/* Body */}
        <span className="sr-only" role="status">{view === 'search' ? a.live() : ''}</span>
        <div className="navpick-body" ref={bodyRef} onKeyDown={(e) => { if (stepResult(e, bodyRef.current, inputRef.current)) e.preventDefault(); }}
          onClickCapture={(e) => {
            // the row has the focus, on an iPhone too, which leaves it in the box: Back comes to the row, and no keyboard with it
            const row = rowRef.current = /** @type {HTMLElement | null} */ (/** @type {Element} */ (e.target).closest('button:not([role="option"])'));
            if (row) row.focus({ preventScroll: true });
          }}>
          {view === 'browse' ? renderBrowse() :
          view === 'recent' ? renderRecentLinks() :
          !q ? recentRows : (
            <div className="search-screen">
              <SrchAnswer a={a} card={card} direct={{ pick: true }} more onSelect={pick} onOpenCite={pickCite} onTab={setTab}
                suggest={suggestOpen ? <SrchSuggest rows={suggestions} active={activeSug} onPick={pickSuggestion} /> : null}
                start={chars(q) < 2 && !suggestOpen ? recentRows : null}>
                {side && a.list.length ? <SrchList a={a} card={card} /> : null}
              </SrchAnswer>
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
