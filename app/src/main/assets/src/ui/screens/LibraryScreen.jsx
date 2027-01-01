/* The Yours tab's root: two doors (Reading plans, Progress), Notes and marks (how many, and the newest by name), and
   the three newest places of History (gone with History off). */

import { countMarks } from '../../utils/mark-kinds.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { useMarkedCorpora } from '../../hooks/use-journal-studies.js';
import { rootNavStart, RootGear } from '../components/RootNav.jsx';
import { DoorCard, ListGroup, ListRow } from '../components/UiParts.jsx';
import { useOpenList } from '../components/LibraryList.jsx';
import { calendarDaysAgo, relativeDate } from '../../utils/dates.js';
import { dotLine } from '../../utils/dot-line.js';
import { latestMade } from '../../utils/latest-made.js';
import { countOf } from '../../utils/download-tree.js';
import { readWords } from '../../utils/read-kind.js';
import { continueLabel, continueWhere } from './HomeScreen.jsx';
import { useNow, usePlans, leadPlan } from '../../utils/plan-runs.js';

// The stores behind the Notes, Links, Bookmarks, Journal, Highlights and plan lines.
const LIBRARY_COUNT_STORES = Object.freeze(['NoteStore', 'LinkStore', 'BookmarkStore', 'JournalStore', 'AnnotationStore', 'ReadingPlanStore', 'ReadingStreakStore']);

/** How many History rows the page shows. */
export const RECENT_ROWS = 3;

/**
 * "today", "yesterday", "3 days ago", or the date.
 * @param {any} ts @param {Date} [now] @returns {string}
 */
export function readWhen(ts, now = new Date()) {
  if (typeof ts !== 'number' || !isFinite(ts)) return '';
  const days = calendarDaysAgo(ts, now.getTime());
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : relativeDate(ts, now.getTime());
}

/** A History row's second line: its place, and when. @param {any} entry @param {any} lab */
function recentLine(entry, lab, now = new Date()) {
  return [continueWhere(entry, lab), readWhen(entry.ts, now)].filter(Boolean).join(' · ');   // "Volume One · Letter 1 · today"
}

/** The plan that runs and where it stands, or what a plan is. @param {any[]} runs usePlans' @param {Date} [now] */
export function plansLine(runs, now = new Date()) {
  if (!runs.length) return 'A little each day';
  const { v } = leadPlan(runs, now), first = v.name + ' · ' + (v.state === 'paused' ? 'paused' : v.state === 'soon' ? 'starts ' + v.when : v.state === 'done' ? v.label.replace('D', 'd') : 'day ' + v.of + ' of ' + v.total);
  return runs.length > 1 ? first + ' · and ' + (runs.length - 1) + ' more' : first;
}

/**
 * "1 letter read" when every mark is a letter (or every one a chapter), "12 read · 3 days in a row" for a mix; no line
 * before there is any.
 * @param {number} read @param {number} streak @param {'letter' | 'chapter' | null} [kind] @returns {string}
 */
export function progressLine(read, streak, kind = null) {
  const parts = [];
  if (read > 0) parts.push(read.toLocaleString('en-US') + ' ' + readWords(read, kind, 'read', 'read'));
  if (streak > 0) parts.push(countOf(streak, 'day') + ' in a row');
  return parts.join(' · ');
}

/**
 * Newest first, ONE row per place, by HistoryStore's key; an old row without one by its title and place.
 * @param {any[]} history @param {number} [max] @returns {Array<{ entry: any, lab: any }>}
 */
export function recentPlaces(history, max = RECENT_ROWS) {
  /** @type {Array<{ entry: any, lab: any }>} */
  const out = [];
  const seen = new Set();
  for (const entry of history) {
    const lab = continueLabel(entry);
    if (!lab) continue;
    const id = entry.key || lab.title + '|' + (lab.place || '');
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ entry, lab });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * @param {{ onOpenNotes: () => void, onOpenLinks: () => void, onOpenBookmarks: () => void, onOpenJournal: () => void,
 *   onOpenHighlights: () => void, onOpenProgress: () => void, onOpenPlans: () => void,
 *   totalReadCount?: number, readKind?: 'letter' | 'chapter' | null, onSearch: () => void, onSettings: () => void, historyEnabled?: boolean, history?: any[],
 *   onOpenHistory?: () => void, onOpenHistoryEntry?: (entry: any) => void }} props
 */
export function LibraryScreen({ onOpenNotes, onOpenLinks, onOpenBookmarks, onOpenJournal, onOpenHighlights, onOpenProgress, onOpenPlans, totalReadCount = 0, readKind = null, onSearch, onSettings, historyEnabled, history, onOpenHistory, onOpenHistoryEntry }) {
  // The lines below read these stores. A fixed list, so the hooks keep their order.
  const storeVersions = LIBRARY_COUNT_STORES.map(useStoreVersionByName);
  const annVer = storeVersions[LIBRARY_COUNT_STORES.indexOf('AnnotationStore')];
  const { running: runningPlans } = usePlans();

  const noteCount = typeof NoteStore !== 'undefined' ? NoteStore.count() : 0;
  const linkCount = typeof LinkStore !== 'undefined' ? LinkStore.all().length : 0;
  const bookmarkCount = typeof BookmarkStore !== 'undefined' ? BookmarkStore.count() : 0;
  const journalCount = typeof JournalStore !== 'undefined' ? JournalStore.count() : 0;
  // The day, re-read when the app comes back and at midnight: the streak, the plan's day and "today" follow it.
  const now = useNow();
  const streak = typeof ReadingStreakStore !== 'undefined' ? ReadingStreakStore.get().currentStreak || 0 : 0;
  // The mark walk runs once per AnnotationStore version, not on every render.
  const highlightCount = React.useMemo(
    () => (typeof AnnotationStore === 'undefined' ? 0 : countMarks(AnnotationStore.all())),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the store version: all() is the live object
    [annVer],
  );

  // The newest of each, walked once per change to any store (the letters or the studies landing names a title).
  const corpora = useMarkedCorpora();
  const madeKey = storeVersions.join('|') + '|' + corpora;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the stores' versions
  const latest = React.useMemo(() => latestMade(), [madeKey]);
  /**
   * The newest and its day. "Newest:" is only said aloud: shown, it took a long title to a third line.
   * @param {{ name: string, ts: number } | null} it
   */
  const newestWords = (it, said = '') => (it ? dotLine([said + it.name], readWhen(it.ts, now)) : null);

  const openList = useOpenList();
  // Five rows, the count at the right. An empty one is only its name, but Links says what a link is. Highlights has a
  // marker, as the pen is Edit everywhere else.
  const ROWS = [
    { id: 'notes', icon: 'note', title: 'Notes', n: noteCount, onClick: openList('notes-index', onOpenNotes) },
    { id: 'highlights', icon: 'marker', title: 'Highlights', n: highlightCount, onClick: openList('highlights-index', onOpenHighlights) },
    { id: 'bookmarks', icon: 'mark', title: 'Bookmarks', n: bookmarkCount, onClick: openList('bookmarks-index', onOpenBookmarks) },
    { id: 'journal', icon: 'journal', title: 'Journal', n: journalCount, onClick: openList('journal-home', onOpenJournal) },
    { id: 'links', icon: 'link', title: 'Links', n: linkCount, hint: 'Two passages you join', onClick: openList('links-index', onOpenLinks) },
  ];

  const recent = historyEnabled !== false && Array.isArray(history) ? recentPlaces(history) : [];

  return (
    <ScreenLayout root navChildren={rootNavStart({ title: 'Yours', onSearch })} navEnd={<RootGear onSettings={onSettings} />}>
      <div className="root-screen library-root">
        <div className="ui-doors">
          <DoorCard icon="plan-day" name="Reading plans" line={plansLine(runningPlans, now)} onClick={onOpenPlans} />
          <DoorCard icon="progress" name="Progress" line={progressLine(totalReadCount, streak, readKind)} onClick={onOpenProgress} />
        </div>

        <ListGroup label="Notes and marks" className="lib-yours">
          {ROWS.map((r) => (
            r.n > 0
              ? <ListRow key={r.id} icon={r.icon} title={r.title} className="lib-row" meta={newestWords(/** @type {any} */ (latest)[r.id])} value={r.n.toLocaleString('en-US')} onClick={r.onClick}
                  ariaLabel={[r.title, r.n.toLocaleString('en-US'), newestWords(/** @type {any} */ (latest)[r.id], 'Newest: ')].filter(Boolean).join(', ').split(' · ').join(', ')} />
              : <ListRow key={r.id} icon={r.icon} title={r.title} className="lib-row is-empty" meta={r.hint} onClick={r.onClick} />
          ))}
        </ListGroup>

        {recent.length ? (
          <ListGroup label="History" aside={onOpenHistory ? 'See all' : undefined} asideLabel="See all history" onAside={openList('history', onOpenHistory)} className="lib-recent">
            {recent.map(({ entry, lab }, i) => (
              <ListRow key={(entry.key || entry.ts || 0) + ':' + i} noLead title={lab.title} meta={recentLine(entry, lab, now)}
                onClick={() => { if (onOpenHistoryEntry) onOpenHistoryEntry(entry); }} />
            ))}
          </ListGroup>
        ) : null}
      </div>
    </ScreenLayout>
  );
}
