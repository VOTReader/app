/* ═══════════════════════════════════════════════════════════════════════
   LibraryScreen — the LIBRARY tab's root (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Built as Home and Listen are (THE LOOK, 12-22), top to bottom:
     two doors    Reading plans (the plan that runs and its day) and Progress
                  (what is read, days in a row)
     Yours        Notes, Highlights, Bookmarks, Journal, Links: how many, and
                  the newest one by name, so what was just made is seen to be
                  there; an empty one says what it holds
     History      the three newest places, and See all (gone with History
                  switched off)
   Scripture Web is on Home; Settings is the gear.

   The rows do not drag to reorder: the old grid's long-press gesture
   and LibraryOrderStore order belonged to one list of eight, and the page
   is now three short sections (LibraryOrderStore keeps what it holds).
   ═══════════════════════════════════════════════════════════════════════ */

import { planNow } from '../../utils/plan-now.js';
import { countMarks } from '../../utils/mark-kinds.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { rootNavStart, RootGear } from '../components/RootNav.jsx';
import { DoorCard, ListGroup, ListRow } from '../components/UiParts.jsx';
import { useOpenList } from '../components/LibraryList.jsx';
import { dotLine } from '../../utils/dot-line.js';
import { latestMade } from '../../utils/latest-made.js';
import { countOf } from '../../utils/download-tree.js';
import { readWords } from '../../utils/read-kind.js';
import { continueLabel, continueWhere } from './HomeScreen.jsx';
import { useNow } from '../../utils/plan-runs.js';

// The stores behind the Notes, Links, Bookmarks, Journal, Highlights and plan lines.
const LIBRARY_COUNT_STORES = Object.freeze(['NoteStore', 'LinkStore', 'BookmarkStore', 'JournalStore', 'AnnotationStore', 'ReadingPlanStore', 'ReadingStreakStore']);

/** How many History rows the page shows. */
export const RECENT_ROWS = 3;

/**
 * When a History row was read, in a word: "today", "yesterday", or the date.
 * @param {any} ts @param {Date} [now] @returns {string}
 */
export function readWhen(ts, now = new Date()) {
  if (typeof ts !== 'number' || !isFinite(ts)) return '';
  const day = (/** @type {Date} */ d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(new Date(ts))) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** The second line of a History row: its place ("Volume Two, Letter 14", or the Bible) and when. @param {any} entry @param {any} lab */
function recentLine(entry, lab, now = new Date()) {
  return [continueWhere(entry, lab), readWhen(entry.ts, now)].filter(Boolean).join(' · ');   // "Volume One · Letter 1 · today"
}

/** The Reading plans row's line: the plan that runs and where it stands, or what a plan is. @param {any[]} runs @param {Date} [now] */
export function plansLine(runs, now = new Date()) {
  if (!runs.length) return 'A little each day, in order';
  const v = planNow(runs[0], now), first = v.name + ' · ' + (v.state === 'paused' ? 'paused' : v.state === 'soon' ? 'starts ' + v.when : 'day ' + v.of + ' of ' + v.total);
  return runs.length > 1 ? first + ' · and ' + (runs.length - 1) + ' more' : first;
}

/**
 * The reading streak as it stands on `now`: the stored count while its last reading day is today or yesterday, 0 once
 * a whole day was missed. The store only applies that break at load and when Progress opens; the Library reads
 * through this so an app left running over a missed day never shows the old count. Nothing is written.
 * @param {any} data  ReadingStreakStore.get() @param {Date} [now] @returns {number}
 */
export function streakOn(data, now = new Date()) {
  const n = data && data.currentStreak > 0 ? Math.floor(data.currentStreak) : 0;
  const m = n && typeof data.lastReadDate === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(data.lastReadDate) : null;
  if (!m) return n;
  const gap = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
  return gap >= 2 ? 0 : n;
}

/**
 * The Progress row's line: what has been read and the reading streak, in plain units ("12 read · 3 days in a row"),
 * or what the screen holds while nothing is read yet.
 * POL5: the mock's words ("1 letter read") when every mark is a letter (or every one a chapter); a mix stays "12 read".
 * @param {number} read @param {number} streak @param {'letter' | 'chapter' | null} [kind] @returns {string}
 */
export function progressLine(read, streak, kind = null) {
  const parts = [];
  if (read > 0) parts.push(read.toLocaleString('en-US') + ' ' + readWords(read, kind, 'read', 'read'));
  if (streak > 0) parts.push(countOf(streak, 'day') + ' in a row');
  return parts.length ? parts.join(' · ') : 'Your reading at a glance';
}

/**
 * The History rows: newest first, ONE row per place (a letter read three times today is one row, its newest visit;
 * W2, bug "Recently read lists one row per visit"). `key` is HistoryStore's per-reading key; a legacy row without
 * one falls back to its title and place.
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
 *   onOpenHighlights: () => void, onOpenProgress: () => void, onOpenPlans: () => void, readingPlanCount?: number,
 *   totalReadCount?: number, readKind?: 'letter' | 'chapter' | null, onSearch: () => void, onSettings: () => void, historyEnabled?: boolean, history?: any[],
 *   onOpenHistory?: () => void, onOpenHistoryEntry?: (entry: any) => void, isRead?: any }} props
 */
export function LibraryScreen({ onOpenNotes, onOpenLinks, onOpenBookmarks, onOpenJournal, onOpenHighlights, onOpenProgress, onOpenPlans, totalReadCount = 0, readKind = null, onSearch, onSettings, historyEnabled, history, onOpenHistory, onOpenHistoryEntry }) {
  // The lines below read these stores directly; subscribing to each one is what keeps a count live while the
  // Library stays open (a note saved in a sheet, a bookmark removed). Fixed list — stable hook order.
  const storeVersions = LIBRARY_COUNT_STORES.map(useStoreVersionByName);
  const annVer = storeVersions[LIBRARY_COUNT_STORES.indexOf('AnnotationStore')];
  const g = /** @type {any} */ (globalThis);
  const planStore = g.ReadingPlanStore;
  /** @type {any[]} */
  const runningPlans = planStore && typeof planStore.active === 'function' ? planStore.active() : [];

  const noteCount = typeof g.NoteStore !== 'undefined' ? g.NoteStore.count() : 0;
  const linkCount = typeof g.LinkStore !== 'undefined' ? g.LinkStore.all().length : 0;
  const bookmarkCount = typeof g.BookmarkStore !== 'undefined' ? g.BookmarkStore.count() : 0;
  const journalCount = typeof g.JournalStore !== 'undefined' ? g.JournalStore.count() : 0;
  // The day, re-read when the app comes back and at midnight: the streak, the plan's day and "today" follow it.
  const now = useNow();
  const streak = g.ReadingStreakStore && typeof g.ReadingStreakStore.get === 'function' ? streakOn(g.ReadingStreakStore.get(), now) : 0;
  // The mark walk runs once per AnnotationStore version, not on every render.
  const highlightCount = React.useMemo(
    () => (typeof g.AnnotationStore === 'undefined' ? 0 : countMarks(g.AnnotationStore.all())),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the store version: all() is the live object
    [annVer],
  );

  // The newest of each, walked once per change to any store (the letter files landing names a letter's title).
  const votVer = useStoreVersionByName('__votCorpus');
  const madeKey = storeVersions.join('|') + '|' + votVer;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the stores' versions
  const latest = React.useMemo(() => latestMade(), [madeKey]);
  /** @param {{ name: string, ts: number } | null} it */
  const newestWords = (it) => (it ? dotLine(['Newest: ' + it.name], readWhen(it.ts, now)) : null);

  const openList = useOpenList();
  // "Yours" (mock v2 l-root): five rows, the live count at the right. intuit-fix #59: an empty one says what the list
  // holds (a reader new to the app met five "None yet"s and no word of what a Link or the Journal is); Highlights
  // wears a marker, since the pen is Edit everywhere else.
  const ROWS = [
    { id: 'notes', icon: 'note', title: 'Notes', n: noteCount, hint: 'Your thoughts on a passage', onClick: openList('notes-index', onOpenNotes) },
    { id: 'highlights', icon: 'marker', title: 'Highlights', n: highlightCount, hint: 'Words you mark as you read', onClick: openList('highlights-index', onOpenHighlights) },
    { id: 'bookmarks', icon: 'mark', title: 'Bookmarks', n: bookmarkCount, hint: 'Places to come back to', onClick: openList('bookmarks-index', onOpenBookmarks) },
    { id: 'journal', icon: 'journal', title: 'Journal', n: journalCount, hint: 'Your own pages, photos and voice notes', onClick: openList('journal-home', onOpenJournal) },
    { id: 'links', icon: 'link', title: 'Links', n: linkCount, hint: 'Two passages you join together', onClick: openList('links-index', onOpenLinks) },
  ];

  const recent = historyEnabled !== false && Array.isArray(history) ? recentPlaces(history) : [];

  return (
    <ScreenLayout root navChildren={rootNavStart({ title: 'Library', onSearch })} navEnd={<RootGear onSettings={onSettings} />}>
      <div className="root-screen library-root">
        <div className="ui-doors">
          <DoorCard icon="plan-day" name="Reading plans" line={plansLine(runningPlans, now)} onClick={onOpenPlans} />
          <DoorCard icon="progress" name="Progress" line={progressLine(totalReadCount, streak, readKind)} onClick={onOpenProgress} />
        </div>

        <ListGroup label="Yours" className="lib-yours">
          {ROWS.map((r) => (
            r.n > 0
              ? <ListRow key={r.id} icon={r.icon} title={r.title} className="lib-row" meta={newestWords(/** @type {any} */ (latest)[r.id])} value={r.n.toLocaleString('en-US')} onClick={r.onClick}
                  ariaLabel={[r.title, r.n.toLocaleString('en-US'), newestWords(/** @type {any} */ (latest)[r.id])].filter(Boolean).join(', ').split(' · ').join(', ')} />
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
