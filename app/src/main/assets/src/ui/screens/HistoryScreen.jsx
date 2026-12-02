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
import { ListSearch } from '../components/LibraryList.jsx';
import { countOf } from '../../utils/download-tree.js';
import { historyEntryWords } from '../components/HistoryEntryCard.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { deviceCopy } from '../../utils/device-word.js';

/**
 * Everything about one entry a reader might type to find it again, lowercased
 * into one haystack — the same substring contract Notes / Bookmarks / Links
 * use. Composed in DISPLAY order ("Psalms 23", "Volume One 4") so a natural
 * two-word query matches as a plain substring without tokenizing.
 *
 * @param {any} entry
 * @returns {string}
 */
/* A broad search draws at most this many matches until the reader asks for the rest (sweep W69): a
   search opens every group holding a match, and one letter typed into a 2,000-visit history drew
   nearly all of it at once, a reading chip each. History is newest-first, so these are the newest. */
const SEARCH_DRAW_CAP = 100;

function _entrySearchText(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const parts = [];
  if (entry.type === 'letter') {
    const col = entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined' ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
    // The number as the row shows it ("Entry 31" in Words To Live By, none for an Answers topic), so it finds the row.
    parts.push(col ? col.label : '', entry.letterTitle, historyEntryWords(entry).num, entry.letterId);
  } else if (entry.type === 'study-chapter') {
    parts.push(entry.studyTitle, entry.studySlug, entry.chapterTitle, 'Part ' + entry.chapterNum);
  } else {
    // Book title FIRST, then the number: "psalms 23" is one substring of it.
    parts.push(entry.bookTitle, entry.bookTitle + ' ' + entry.chapterNum,
      entry.chapterTitle, 'Chapter ' + entry.chapterNum, entry.bookId);
  }
  return parts.filter((p) => typeof p === 'string' && p).join(' ').toLowerCase();
}

export function HistoryScreen({ history, onBack, backLabel, onHome, onSelect, onStartReading, onClearHistory, onRemoveVisit }) {
  const now = new Date();
  const curY = now.getFullYear(),curM = now.getMonth(),curD = now.getDate();

  // Search (2026-08-09). History was the ONE index screen with no search box
  // while every sibling had one — and it is the screen holding the most rows
  // (2,000-entry cap), spread across collapsed day/week/month/year groups.
  // Filtering happens BEFORE grouping, so a group with no match doesn't
  // render at all and the ones that remain are all matches.
  const [query, setQuery] = React.useState('');
  const q = query.trim().toLowerCase();
  // Each visit's search text once per history, not once per keystroke (sweep W69).
  const searchText = React.useMemo(() => history.map(_entrySearchText), [history]);
  const matches = React.useMemo(
    () => (q ? history.filter((_entry, i) => searchText[i].includes(q)) : history),
    [history, searchText, q]
  );
  const [showAll, setShowAll] = React.useState(false);
  const capped = !!q && !showAll && matches.length > SEARCH_DRAW_CAP;
  const drawn = React.useMemo(() => (capped ? matches.slice(0, SEARCH_DRAW_CAP) : matches), [matches, capped]);

  // Split history into:
  //   currentDays: array of { day, entries } for entries within the CURRENT month/year (top, no wrapper)
  //   tree: Year → Month → Week → Day for entries in PREVIOUS months/years
  const { currentDays, tree } = React.useMemo(() => {
    const curMs = new Map();   // dayNum → entries[]
    const ys = new Map();       // year → Map(month → Map(weekKey → { weekStart, days: Map(day → entries[]) }))
    // ONE ROW PER READING PER CALENDAR DAY (journey row 3, 2026-09-12). The store keeps every
    // visit; the view folds a day's repeats of one key into the NEWEST visit and counts them, so
    // three "Chosen by God" rows at 4 m, 25 m and 31 m ago are one row saying "3 visits" — and
    // nobody is asked to Deduplicate their own trail. Display-time, so a trail written before
    // today folds too. History is newest-first, so the first seen is the newest; `key` is
    // stamped by HistoryStore on every load (legacy rows included).
    const pushFolded = (list, entry) => {
      const prior = entry.key ? list.find((e) => e.key === entry.key) : null;
      if (prior) { prior.visits += 1; return; }
      list.push({ ...entry, visits: 1 });
    };
    for (const entry of drawn) {
      const d = new Date(entry.ts);
      const y = d.getFullYear(),m = d.getMonth(),day = d.getDate();
      if (y === curY && m === curM) {
        if (!curMs.has(day)) curMs.set(day, []);
        pushFolded(curMs.get(day), entry);
        continue;
      }
      // Compute Sunday-of-week key for older entries
      const wkStart = new Date(y, m, day - d.getDay());
      const wkKey = `${wkStart.getFullYear()}-${wkStart.getMonth()}-${wkStart.getDate()}`;
      if (!ys.has(y)) ys.set(y, new Map());
      const ms = ys.get(y);
      if (!ms.has(m)) ms.set(m, new Map());
      const ws = ms.get(m);
      if (!ws.has(wkKey)) ws.set(wkKey, { weekStart: wkStart, days: new Map() });
      const wd = ws.get(wkKey).days;
      if (!wd.has(day)) wd.set(day, []);
      pushFolded(wd.get(day), entry);
    }
    const sortDesc = (a, b) => b[0] - a[0];
    const currentDays = [...curMs.entries()].sort(sortDesc).map(([day, entries]) => ({ day, entries }));
    const treeArr = [...ys.entries()].sort(sortDesc).map(([y, ms]) => ({
      year: y,
      months: [...ms.entries()].sort(sortDesc).map(([m, ws]) => ({
        month: m,
        weeks: [...ws.entries()]
          .sort((a, b) => b[1].weekStart - a[1].weekStart)
          .map(([wkKey, wkData]) => ({
            key: wkKey,
            weekStart: wkData.weekStart,
            days: [...wkData.days.entries()].sort(sortDesc).map(([d, entries]) => ({ day: d, entries }))
          }))
      }))
    }));
    return { currentDays, tree: treeArr };
  }, [drawn, curY, curM]);

  // Most-recent year/month/week of each container default-open; everything else default-closed.
  // Current-month days at top: today + yesterday default-open, others default-closed. On the 1st,
  // yesterday is last month's (on January 1, last year's) and lives in the tree as a `ymd:` day,
  // so it is default-open there too; its year/month/week are the tree's newest, so already open.
  const [overrides, setOverrides] = React.useState({});
  // A search's expansion state is kept SEPARATE from the browsing one, and
  // reset whenever the query changes. Reusing one map would mean a year the
  // reader collapsed while browsing silently swallows its own matches — and
  // reusing it the other way would leave everything flung open after the
  // search box is cleared.
  const [searchOverrides, setSearchOverrides] = React.useState({});
  // A new query starts from its own defaults: no hand-collapsed groups, and capped again. Reset
  // while rendering (React's adjust-state-on-change pattern), not in an effect, which painted one
  // frame of the new query under the old query's collapsed groups (sweep W69's History finding).
  const [searchedQ, setSearchedQ] = React.useState(q);
  if (searchedQ !== q) {
    setSearchedQ(q);
    setSearchOverrides((prev) => (Object.keys(prev).length ? {} : prev));
    setShowAll(false);
  }
  const yest = new Date(curY, curM, curD - 1);
  const yestY = yest.getFullYear(), yestM = yest.getMonth(), yestD = yest.getDate();
  const recentYearId = tree.length > 0 ? `y:${tree[0].year}` : null;
  const recentMonthIds = new Set();
  const recentWeekIds = new Set();
  for (const yg of tree) {
    if (yg.months.length > 0) {
      const mg = yg.months[0];
      recentMonthIds.add(`ym:${yg.year}-${mg.month}`);
      if (mg.weeks.length > 0) {
        recentWeekIds.add(`ymw:${yg.year}-${mg.month}-${mg.weeks[0].key}`);
      }
    }
  }
  const defaultOpen = (id) => {
    if (id === `cd:${curY}-${curM}-${curD}`) return true;                    // Today
    if (id === `cd:${yestY}-${yestM}-${yestD}`) return true;                  // Yesterday
    if (id === `ymd:${yestY}-${yestM}-${yestD}`) return true;                 // Yesterday, on the 1st
    if (id === recentYearId) return true;                                      // Most recent previous year
    if (recentMonthIds.has(id)) return true;                                   // Most recent month of each year
    if (recentWeekIds.has(id)) return true;                                    // Most recent week of each month
    return false;
  };
  // While a query is active every surviving group HOLDS a match, so the
  // default flips to open — a match hidden inside a collapsed 2019 is the
  // same as no match at all. The chevrons still work: an explicit toggle
  // lands in the search map and outlives only this query.
  const isOpen = (id) => {
    if (q) return id in searchOverrides ? searchOverrides[id] : true;
    return id in overrides ? overrides[id] : defaultOpen(id);
  };
  const toggle = (id) => {
    const next = !isOpen(id);
    if (q) setSearchOverrides((prev) => ({ ...prev, [id]: next }));
    else setOverrides((prev) => ({ ...prev, [id]: next }));
  };

  const dayLabel = (y, m, d) => {
    if (y === curY && m === curM && d === curD) return 'Today';
    const yest = new Date(curY, curM, curD - 1);
    if (y === yest.getFullYear() && m === yest.getMonth() && d === yest.getDate()) return 'Yesterday';
    const date = new Date(y, m, d);
    return `${WEEKDAY_NAMES[date.getDay()]} · ${MONTH_ABBR[m]} ${d}`;
  };

  /* Resume chips on history rows — BACKLOG [26]'s named remainder, closed by
     C2-C [C6]. A history row now carries the SAME chip its index card shows —
     "62% · ~3 min left" — because History is where a reader goes to pick up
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
    if (!entry) return null;
    let sourceId = null;
    let itemKey = null;
    if (entry.type === 'chapter') {
      sourceId = entry.bookId;
      itemKey = entry.chapterNum;
    } else if (entry.type === 'letter') {
      const col = entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined'
        ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
      if (!col || !col.readKey) return null;   // a legacy row without volumeScreen
      sourceId = col.readKey;
      itemKey = entry.letterId;
    } else {
      return null;
    }
    const item = sourceItem(sourceId, itemKey);
    if (!item) return null;
    const key = (typeof READ_VERSION_ID === 'string')
      ? `${READ_VERSION_ID}:${sourceId}:${itemKey}` : null;
    const text = progressText(key);
    return text ? <span className="idx-min-chip in-progress">{text}</span> : null;
  };

  // Render one day-section. Used both for current-month days (top of screen)
  // and for tree-leaf days (inside Year > Month > Week). Mock v2 l-hist: the day is a section label with
  // "1 place · 2 visits" at its right, the rows one card under it.
  const renderDaySection = (year, month, dg, isCurrent) => {
    const dId = isCurrent ? `cd:${year}-${month}-${dg.day}` : `ymd:${year}-${month}-${dg.day}`;
    const dOpen = isOpen(dId);
    const visits = dg.entries.reduce((n, e) => n + (e.visits || 1), 0);
    return (
      <div key={dId} className="history-day-section">
        {/* C2-C [C8]: every accordion level announces its state. */}
        <button className="history-day-header" aria-expanded={dOpen} onClick={() => toggle(dId)}>
          <span className="ui-label history-day-label">{dayLabel(year, month, dg.day)}</span>
          {/* history-headers 12-01: the count and its arrow go together; at large text the pair drops under the label
              only when the header has no room for it (app.css .history-head-end). */}
          <span className="history-head-end">
            <span className="ui-label-aside history-day-count">{countOf(dg.entries.length, 'place') + ' \xB7 ' + countOf(visits, 'visit')}</span>
            {/* Fix list #27: a folded day read as a day with nothing in it; the arrow the year and month headers carry says it folds. */}
            <UiIcon name="chev" size="sm" className={`history-chevron${dOpen ? ' is-open' : ''}`} />
          </span>
        </button>
        {dOpen && (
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
          <ListSearch placeholder="Search history" value={query} onChange={setQuery} />
        )}
        {history.length > 0 && q && (
          <div className="lib-qline history-search-count" aria-live="polite">
            {matches.length === 0
              ? 'No visits match'
              : `${matches.length} ${matches.length === 1 ? 'visit' : 'visits'} match` + (capped ? ` \xB7 newest ${SEARCH_DRAW_CAP} shown` : '')}
          </div>
        )}
        {history.length === 0 ? (
          /* n118 / rule 15: one sentence, one button; it opens the first letter when the route offers that. */
          <EmptyState icon="clock" title="The scroll is blank."
            text="Every chapter, letter and study you visit lands here."
            action={onStartReading ? { label: 'Start with Volume One, Letter 1', onClick: onStartReading }
              : onHome ? { label: 'Start reading', onClick: () => onHome() } : undefined} />
        ) : (
          <>
            {currentDays.length > 0 && (
              <div className="history-current-section">
                {currentDays.map((dg) => renderDaySection(curY, curM, dg, true))}
              </div>
            )}
            {tree.map((yg) => {
              const yId = `y:${yg.year}`;
              const yOpen = isOpen(yId);
              return (
                <div key={yg.year} className="history-year-section">
                  <button className="history-year-header" aria-expanded={yOpen} onClick={() => toggle(yId)}>
                    <span className="history-year-rule" />
                    <span className="history-year-label">{yg.year}</span>
                    <span className="history-year-rule r" />
                    <UiIcon name="chev" size="sm" className={`history-chevron${yOpen ? ' is-open' : ''}`} />
                  </button>
                  {yOpen && yg.months.map((mg) => {
                    const mId = `ym:${yg.year}-${mg.month}`;
                    const mOpen = isOpen(mId);
                    const monthTotal = mg.weeks.reduce((s, wk) => s + wk.days.reduce((s2, d) => s2 + d.entries.length, 0), 0);
                    return (
                      <div key={mg.month} className="history-month-section">
                        <button className="history-month-header" aria-expanded={mOpen} onClick={() => toggle(mId)}>
                          <span className="history-month-label">{MONTH_NAMES[mg.month]}</span>
                          <span className="history-head-end">
                            <span className="history-month-count">{monthTotal}</span>
                            <UiIcon name="chev" size="sm" className={`history-chevron${mOpen ? ' is-open' : ''}`} />
                          </span>
                        </button>
                        {mOpen && mg.weeks.map((wg) => {
                          const wId = `ymw:${yg.year}-${mg.month}-${wg.key}`;
                          const wOpen = isOpen(wId);
                          const weekTotal = wg.days.reduce((s, d) => s + d.entries.length, 0);
                          const wsLabel = `Week of ${MONTH_ABBR[wg.weekStart.getMonth()]} ${wg.weekStart.getDate()}`;
                          return (
                            <div key={wg.key} className="history-week-section">
                              <button className="history-week-header" aria-expanded={wOpen} onClick={() => toggle(wId)}>
                                <span className="history-week-label">{wsLabel}</span>
                                <span className="history-head-end">
                                  <span className="history-week-count">{weekTotal}</span>
                                  <UiIcon name="chev" size="sm" className={`history-chevron${wOpen ? ' is-open' : ''}`} />
                                </span>
                              </button>
                              {wOpen && wg.days.map((dg) => renderDaySection(yg.year, mg.month, dg, false))}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {capped && (
              <button type="button" className="history-show-all" onClick={() => setShowAll(true)}>
                {`Show all ${matches.length} matches`}
              </button>
            )}
            <p className="lib-foot">{deviceCopy("Every letter, chapter and study you open is kept here, on this phone only. Clear it from the menu at the top.")}</p>
          </>
        )}
      </div>
      <ActionSheet open={menuOpen} onClose={() => setMenuOpen(false)} title="History" actions={menuActions} portal />
      <ActionSheet open={clearing} onClose={() => setClearing(false)} title="Clear history?" portal
        confirm={{ label: 'Clear history', danger: true, onConfirm: () => { setClearing(false); onClearHistory(); } }}>
        {deviceCopy("Every visit is removed from this phone. Your notes, highlights and read marks stay.")}
      </ActionSheet>
    </ScreenLayout>
  );
}
