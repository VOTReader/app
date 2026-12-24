/* ═══════════════════════════════════════════════════════════════════════
   HistoryScreen — Cluster G (bundle-d since lz1; lazy bundle-g before)
   ═══════════════════════════════════════════════════════════════════════
   Lazy since 2026-09-22 (landing 23). ReadingMinChip stays in bundle-d —
   HistoryEntryCard, VolumeLetterIndex and ChapterIndex all render it on the
   reading path — so this screen reads its two helpers from the window slots,
   the cross-bundle contract every lazy bundle keeps. */

import { BarMenu } from '../components/RootNav.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EmptyState } from '../components/UiParts.jsx';
import { ListNone, ListSearch, monthOf, useListView } from '../components/LibraryList.jsx';
import { foldLower } from '../../utils/fold-accents.js';
import { entryReadRef, headingOf, historyEntryWords } from '../components/HistoryEntryCard.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { deviceCopy } from '../../utils/device-word.js';
import { usePlans } from '../../utils/plan-runs.js';

/**
 * Everything about one entry a reader might type to find it again, lowercased
 * into one haystack — the same substring contract Notes / Bookmarks / Links
 * use. Composed in DISPLAY order ("Psalm 23", "Volume One 4") so a natural
 * two-word query matches as a plain substring without tokenizing.
 *
 * @param {any} entry
 * @returns {string}
 */
/* A broad search draws at most this many matches until the reader asks for the rest (sweep W69): a
   search opens every group holding a match, and one letter typed into a 2,000-visit history drew
   nearly all of it at once, a reading chip each. History is newest-first, so these are the newest. */
const SEARCH_DRAW_CAP = 100;
/** What a search starts with: every group open, its matches capped. */
const NEW_SEARCH = { q: '', folds: /** @type {Record<string, boolean>} */ ({}), all: false };

function _entrySearchText(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const parts = [];
  if (entry.type === 'letter') {
    const col = entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined' ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
    // The title and number as the row shows them ("Entry 31" in Words To Live By, none for an Answers topic), so they
    // find the row; and the title it had when it was read, for a letter renamed since.
    const words = historyEntryWords(entry);
    parts.push(col ? col.label : '', words.title, entry.letterTitle, words.num, entry.letterId);
  } else if (entry.type === 'study-chapter') {
    const words = historyEntryWords(entry);
    parts.push(entry.studyTitle, entry.studySlug, words.title, entry.chapterTitle, words.num, 'Part ' + entry.chapterNum);
  } else {
    // Book title FIRST, then the number: "psalms 23" is one substring of it ("psalm 23" too: utils/list-find.js).
    parts.push(entry.bookTitle, entry.bookTitle + ' ' + entry.chapterNum,
      entry.chapterTitle, headingOf(entry), 'Chapter ' + entry.chapterNum, entry.bookId);
  }
  return foldLower(parts.filter((p) => typeof p === 'string' && p).join(' '));
}

export function HistoryScreen({ history, onBack, backLabel, onHome, onSelect, onStartReading, onClearHistory, onRemoveVisit }) {
  const plans = usePlans(), inPlans = plans.running.length + plans.earlier.length > 0;
  const now = new Date();
  const curY = now.getFullYear(),curM = now.getMonth(),curD = now.getDate();

  // Search (2026-08-09). History was the ONE index screen with no search box
  // while every sibling had one — and it is the screen holding the most rows
  // (2,000-entry cap), spread across collapsed days and months.
  // Filtering happens BEFORE grouping, so a group with no match doesn't
  // render at all and the ones that remain are all matches.
  // folds: the groups the reader opened or closed himself; found: the same while he searches, and whether all matches are drawn.
  const [{ query, folds, found }, setView] = useListView('history', { query: '', folds: /** @type {Record<string, boolean>} */ ({}), found: NEW_SEARCH });
  const q = typedWords(query);
  // A search has its own folds: a month he closed while browsing would swallow its matches, and one opened for a search would
  // stay flung open after it. A new query starts from its own defaults, no group closed by hand and capped again.
  const search = found && found.q === q ? found : { ...NEW_SEARCH, q };
  // Each visit's search text once per history, not once per keystroke (sweep W69).
  const searchText = React.useMemo(() => new Map(history.map((/** @type {any} */ e) => [e, _entrySearchText(e)])), [history]);
  const matches = React.useMemo(() => findInList(history, q, (e) => searchText.get(e) || ''), [history, searchText, q]);
  const capped = !!q && !search.all && matches.length > SEARCH_DRAW_CAP;
  const drawn = React.useMemo(() => (capped ? matches.slice(0, SEARCH_DRAW_CAP) : matches), [matches, capped]);

  // This month's days stand by themselves; every month before it is one heading over its own days.
  const { days, months } = React.useMemo(() => {
    const byDay = new Map();   // the day's midnight → { at, year, month, day, entries }
    // ONE ROW PER READING PER CALENDAR DAY (journey row 3, 2026-09-12). The store keeps every
    // visit; the view folds a day's repeats of one key into the NEWEST visit and counts them, so
    // three "Chosen by God" rows at 4 m, 25 m and 31 m ago are one row — and nobody is asked to
    // Deduplicate their own trail. Display-time, so a trail written before today folds too.
    // History is newest-first, so the first seen is the newest; `key` is stamped by HistoryStore
    // on every load (legacy rows included).
    for (const entry of drawn) {
      const d = new Date(entry.ts), year = d.getFullYear(), month = d.getMonth(), day = d.getDate();
      const at = new Date(year, month, day).getTime();
      if (!byDay.has(at)) byDay.set(at, { at, year, month, day, entries: [] });
      const { entries } = byDay.get(at);
      const prior = entry.key ? entries.find((/** @type {any} */ e) => e.key === entry.key) : null;
      if (prior) prior.visits += 1;
      else entries.push({ ...entry, visits: 1 });
    }
    const days = [], months = /** @type {any[]} */ ([]);
    for (const dg of [...byDay.values()].sort((a, b) => b.at - a.at)) {
      if (dg.year === curY && dg.month === curM) { days.push(dg); continue; }
      const id = `ym:${dg.year}-${dg.month}`;
      let mg = months[months.length - 1];
      if (!mg || mg.id !== id) months.push(mg = { id, label: monthOf(dg.at), count: 0, days: [] });
      mg.days.push(dg);
      mg.count += dg.entries.length;
    }
    return { days, months };
  }, [drawn, curY, curM]);

  // Open: today, yesterday and the newest day there is (he may have been away), with the month that holds it. The rest is a tap away.
  const yest = new Date(curY, curM, curD - 1);
  const yestY = yest.getFullYear(), yestM = yest.getMonth(), yestD = yest.getDate();
  const dayId = (dg) => `${dg.year === curY && dg.month === curM ? 'cd' : 'ymd'}:${dg.year}-${dg.month}-${dg.day}`;
  const newest = days[0] || (months[0] && months[0].days[0]);
  const defaultOpen = (id) => id === `cd:${curY}-${curM}-${curD}` || id === `cd:${yestY}-${yestM}-${yestD}`
    || id === `ymd:${yestY}-${yestM}-${yestD}` || id === `ym:${yestY}-${yestM}` || (!!newest && (id === dayId(newest) || (!days.length && id === months[0].id)));
  // While a query is active every surviving group HOLDS a match, so the
  // default flips to open — a match hidden inside a collapsed 2019 is the
  // same as no match at all. The chevrons still work: an explicit toggle
  // lands in the search map and outlives only this query.
  const isOpen = (id) => {
    if (q) return id in search.folds ? search.folds[id] : true;
    return id in folds ? folds[id] : defaultOpen(id);
  };
  const toggle = (id) => {
    const next = !isOpen(id);
    if (q) setView({ found: { ...search, folds: { ...search.folds, [id]: next } } });
    else setView({ folds: { ...folds, [id]: next } });
  };

  const dayLabel = (y, m, d) => {
    if (y === curY && m === curM && d === curD) return 'Today';
    if (y === yestY && m === yestM && d === yestD) return 'Yesterday';
    const date = new Date(y, m, d);
    return `${WEEKDAY_NAMES[date.getDay()]} · ${MONTH_ABBR[m]} ${d}`;
  };

  /* Resume chips on history rows — BACKLOG [26]'s named remainder, closed by
     C2-C [C6]. A history row now carries the SAME chip its index card shows —
     "62% read · 3 min left" — because History is where a reader goes to pick up
     what they left, and a row that says only "2h ago" cannot tell them which
     one is unfinished.

     ONE key space for both row kinds. `bookItemsFor` is the same resolver
     progress-stats and the index cards use, and it is keyed by the SOURCE id
     that the read tracker keys on: a Bible/Matthew chapter's bookId (item key
     = chapter number), or a collection's `readKey` (item key = letter/entry
     slug), which COL_BY_INDEX_SC resolves from the `volumeScreen` every letter
     row already stores. So a row, its index card and the tracker's
     `v1:<source>:<item>` record can never disagree.

     Study-chapter rows stay chipless: their index has no chip to match.

     Lazy per rendered row, as the auto-expanded day groups require — a
     source's item map is built on FIRST touch and only for sources that
     actually appear in rendered rows, so opening History does not sweep every
     corpus. Collapsed groups never call this at all. */
  // Half-baked 23: a row's second line is one form, "N% read · when" ("Read · when" at 100%), from the same tracker
  // record the index card reads. A row with no reading recorded shows only when; no reading-time estimate, no visit count.
  const progressText = (key) => {
    if (!key || typeof ReadingStatsStore === 'undefined' || typeof ReadingStatsStore.getProgress !== 'function') return null;
    let p = null;
    try { p = ReadingStatsStore.getProgress(key); } catch (_e) { /* stats optional */ }
    if (!(p && p.b > 0 && p.c && p.c.length > 0)) return null;
    if (p.c.length >= p.b) return 'Read';
    const fraction = p.tw > 0 && p.w >= 0 && p.w < p.tw ? p.w / p.tw : p.c.length / p.b;
    return Math.min(99, Math.round(fraction * 100)) + '% read';
  };
  const sourceItemCache = new Map();
  const sourceItem = (sourceId, itemKey) => {
    if (!sourceId || itemKey == null || typeof bookItemsFor !== 'function') return null;
    if (!sourceItemCache.has(sourceId)) {
      const byKey = new Map();
      try {
        for (const row of bookItemsFor(sourceId)) byKey.set(String(row.key), row.item);
      } catch (_e) { /* an unloaded corpus simply yields no chip */ }
      sourceItemCache.set(sourceId, byKey);
    }
    return sourceItemCache.get(sourceId).get(String(itemKey)) || null;
  };
  const entryChip = (entry) => {
    const ref = entryReadRef(entry);
    if (!ref || !sourceItem(ref.sourceId, ref.itemKey)) return null;
    const text = progressText(ref.key);
    return text ? <span className="idx-min-chip in-progress">{text}</span> : null;
  };

  // The one heading of this page, a day's or an earlier month's, as the other lists head their months: its name, the arrow
  // that says it folds, and how many rows it holds.
  const heading = (id, label, count) => (
    <button className="history-head" data-place={id} aria-expanded={isOpen(id)} onClick={() => toggle(id)}>
      <span className="ui-label">{label}</span>
      <UiIcon name="chev" size="sm" className={`history-chevron${isOpen(id) ? ' is-open' : ''}`} />
      <span className="ui-label-aside">{count}</span>
    </button>
  );
  const renderDay = (dg) => {
    const id = dayId(dg);
    return (
      <div key={id}>
        {heading(id, dayLabel(dg.year, dg.month, dg.day), dg.entries.length)}
        {isOpen(id) && (
          <div className="ui-group">
            {dg.entries.map((entry, i) => (
              <HistoryEntryCard key={entry.key + ':' + entry.ts + ':' + i} entry={entry} onSelect={onSelect} chip={entryChip(entry)}
                onRemove={onRemoveVisit ? () => onRemoveVisit(entry) : null} />
            ))}
          </div>
        )}
      </div>
    );
  };

  const [menuOpen, setMenuOpen] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const menuActions = onClearHistory ? [{ id: 'clear', icon: 'trash', label: 'Clear history', danger: true,
    onSelect: () => { setMenuOpen(false); setClearing(true); } }] : [];

  return (
    <ScreenLayout utility={{ title: 'History', onBack, backLabel,
      menu: history.length > 0 && menuActions.length ? <BarMenu label="History options" onClick={() => setMenuOpen(true)} /> : null }}>
      <div className="history-screen lib-screen">
        {/* The same search pill as Notes / Bookmarks / Links. Absent while there is nothing to search. */}
        {history.length > 0 && (
          <ListSearch placeholder="Search history" value={query} onChange={(words) => setView({ query: words })} />
        )}
        {history.length > 0 && q && !matches.length ? <ListNone noun="visits" typed={query} /> : null}
        {history.length > 0 && q && matches.length > 0 && (
          <div className="lib-qline history-search-count" aria-live="polite">
            {`${matches.length} ${matches.length === 1 ? 'visit matches' : 'visits match'}` + (capped ? ` \xB7 newest ${SEARCH_DRAW_CAP} shown` : '')}
          </div>
        )}
        {history.length === 0 ? (
          /* n118 / rule 15: one sentence, one button; it opens the first letter when the route offers that. */
          <EmptyState icon="clock" title="No history yet"
            text={'What you open to read is listed here.' + (inPlans ? ' What you read in a plan is on the plan’s own page.' : '')}
            action={onStartReading ? { label: 'Start with Volume One, Letter 1', onClick: onStartReading }
              : onHome ? { label: 'Start reading', onClick: () => onHome() } : undefined} />
        ) : (
          <>
            {days.map(renderDay)}
            {months.map((mg) => (
              <div key={mg.id}>
                {heading(mg.id, mg.label, mg.count)}
                {isOpen(mg.id) && mg.days.map(renderDay)}
              </div>
            ))}
            {capped && (
              <button type="button" className="history-show-all" onClick={() => setView({ found: { ...search, all: true } })}>
                {`Show all ${matches.length} matches`}
              </button>
            )}
          </>
        )}
      </div>
      <ActionSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="History" actions={menuActions} portal />
      <ActionSheet open={clearing} onClose={() => setClearing(false)} title="Clear history?" portal
        confirm={{ label: 'Clear history', danger: true, onConfirm: () => { setClearing(false); onClearHistory(); } }}>
        {deviceCopy("The whole list goes. Your notes, highlights and read marks stay.")}
      </ActionSheet>
    </ScreenLayout>
  );
}
