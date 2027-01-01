import { BarMenu } from '../components/RootNav.jsx';
import { ActionSheet } from '../components/SelectField.jsx';
import { EmptyState } from '../components/UiParts.jsx';
import { ListNone, ListSearch, monthOf, useListView } from '../components/LibraryList.jsx';
import { foldLower } from '../../utils/fold-accents.js';
import { findInList, typedWords } from '../../utils/list-find.js';
import { entryReadRef, headingOf, historyEntryWords, visitRows } from '../components/HistoryEntryCard.jsx';
import { readingProgress } from '../components/ReadingMinChip.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { deviceCopy } from '../../utils/device-word.js';
import { usePlans } from '../../utils/plan-runs.js';

/**
 * All a reader might type to find an entry again, in the order it is shown ("Psalm 23", "Volume One 4"), so two words
 * match as they stand.
 * @param {any} entry
 * @returns {string}
 */
/* The most matches drawn until he asks for the rest: one letter typed would draw nearly all 2,000. The newest come
   first. */
const SEARCH_DRAW_CAP = 100;
/** What a search starts with: every group open, its matches capped. */
const NEW_SEARCH = { q: '', folds: /** @type {Record<string, boolean>} */ ({}), all: false };

function _entrySearchText(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const parts = [];
  if (entry.type === 'letter') {
    const col = entry.volumeScreen && typeof COL_BY_INDEX_SC !== 'undefined' ? COL_BY_INDEX_SC.get(entry.volumeScreen) : null;
    // The title and number as the row shows them, and the title it had when it was read.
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

  // Searched BEFORE grouping, so only groups with a match are drawn. folds: what he opened or closed himself; found:
  // the same while he searches, and whether all matches are drawn.
  const [{ query, folds, found }, setView] = useListView('history', { query: '', folds: /** @type {Record<string, boolean>} */ ({}), found: NEW_SEARCH });
  const q = typedWords(query);
  // A search has its own folds: a month closed while browsing would hide its matches. A new query starts afresh.
  const search = found && found.q === q ? found : { ...NEW_SEARCH, q };
  // Each visit's search text once per history, not once per keystroke (sweep W69).
  const searchText = React.useMemo(() => new Map(history.map((/** @type {any} */ e) => [e, _entrySearchText(e)])), [history]);
  const matches = React.useMemo(() => findInList(history, q, (e) => searchText.get(e) || ''), [history, searchText, q]);
  const capped = !!q && !search.all && matches.length > SEARCH_DRAW_CAP;
  const drawn = React.useMemo(() => (capped ? matches.slice(0, SEARCH_DRAW_CAP) : matches), [matches, capped]);
  const rows = React.useMemo(() => (q ? visitRows(matches) : 0), [matches, q]);

  // This month's days stand by themselves, and the last seven whatever their month; the rest of an earlier month under
  // one heading.
  const { days, months } = React.useMemo(() => {
    const byDay = new Map();   // the day's midnight → { at, year, month, day, entries }
    // One row per page and day: the newest visit, with the count. The store keeps every visit.
    for (const entry of drawn) {
      const d = new Date(entry.ts), year = d.getFullYear(), month = d.getMonth(), day = d.getDate();
      const at = new Date(year, month, day).getTime();
      if (!byDay.has(at)) byDay.set(at, { at, year, month, day, entries: [] });
      const { entries } = byDay.get(at);
      const prior = entry.key ? entries.find((/** @type {any} */ e) => e.key === entry.key) : null;
      if (prior) prior.visits += 1;
      else entries.push({ ...entry, visits: 1 });
    }
    const days = [], months = /** @type {any[]} */ ([]), week = new Date(curY, curM, curD - 6).getTime();
    for (const dg of [...byDay.values()].sort((a, b) => b.at - a.at)) {
      if ((dg.year === curY && dg.month === curM) || dg.at >= week) { days.push(dg); continue; }
      const id = `ym:${dg.year}-${dg.month}`;
      let mg = months[months.length - 1];
      if (!mg || mg.id !== id) months.push(mg = { id, label: monthOf(dg.at), count: 0, days: [] });
      mg.days.push(dg);
      mg.count += dg.entries.length;
    }
    return { days, months };
  }, [drawn, curY, curM, curD]);

  // Open: today, yesterday and the newest day there is, with its month.
  const yest = new Date(curY, curM, curD - 1);
  const yestY = yest.getFullYear(), yestM = yest.getMonth(), yestD = yest.getDate();
  const dayId = (dg) => `${dg.year === curY && dg.month === curM ? 'cd' : 'ymd'}:${dg.year}-${dg.month}-${dg.day}`;
  const newest = days[0] || (months[0] && months[0].days[0]);
  const defaultOpen = (id) => id === `cd:${curY}-${curM}-${curD}` || id === `cd:${yestY}-${yestM}-${yestD}`
    || id === `ymd:${yestY}-${yestM}-${yestD}` || (!!newest && (id === dayId(newest) || (!days.length && id === months[0].id)));
  // While searching every group holds a match, so it is open unless he closes it.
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

  /* The same record the index card and the read tracker use: a Bible chapter's bookId, or a collection's `readKey`, by
     the `volumeScreen` of the row (COL_BY_INDEX_SC). Built on first touch, only for rows drawn. A study's chapter has
     none. */
  // The second line: "N% read · when", "Read · when" at 100%, or only when.
  const progressText = (key) => {
    const at = readingProgress(key);
    return !at ? null : at.done ? 'Read' : at.pct + '% read';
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

  // A day's or a month's heading: its name, the arrow that says it folds, how many rows it holds.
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
            {`${rows.toLocaleString('en-US')} ${rows === 1 ? 'visit matches' : 'visits match'}` + (capped ? ' \xB7 newest shown' : '')}
          </div>
        )}
        {history.length === 0 ? (
          <EmptyState icon="clock" title="No history yet"
            text={'What you open to read is listed here.' + (inPlans ? ' What you read in a plan is on the plan’s own page.' : '')}
            action={onStartReading ? { label: 'Start with Volume One', onClick: onStartReading }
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
                {`Show all ${rows.toLocaleString('en-US')} matches`}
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
