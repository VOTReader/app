/* What he wrote in his journal about the page he is at the end of, and the way to write more: the ⋯ menu's "Write in your
   journal" begins an entry that opens with this page's card, or goes on with the one begun here earlier today; "New entry"
   always begins one. Back from either is this page again.
   Drawn by LetterView, WtlbEntryView, BibleChapterView and ChapterView. */

import { begunToday, entriesAt, journalRead, pageOfCard, readJournal } from '../../utils/journal-here.js';
import { onIdle } from '../../utils/on-idle.js';
import { usePageMenu } from '../../utils/page-menu.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { usePageActive } from '../pager/page-context.js';
import { useListView } from './LibraryList.jsx';
import { ListGroup, ListRow } from './UiParts.jsx';

const SHOWN = 3;

/**
 * card: the page as a journal card (letter-card or chapter-card), or null for a page without one · from: its name, for the way back
 * @typedef {{ card: any, from: { sourceLetterTitle: string, sourceVolumeLabel?: string | null },
 *   onNavigateToLink?: ((endpoint: any, meta: any) => void) | null, onWriteInJournal?: ((card: any, from: any, goOn?: string) => void) | null }} JournalHereProps
 */

/** @param {JournalHereProps & { alone?: boolean }} props  alone: the page has no end matter for it to stand in */
export function JournalHere({ card, from, onNavigateToLink, onWriteInJournal, alone = false }) {
  const version = useStoreVersionByName('JournalStore'), page = card ? pageOfCard(card) : '';
  const [, draw] = React.useState(0);
  const [{ all }, setView] = useListView('journal-here', { all: '' });
  React.useEffect(() => (journalRead() ? undefined : onIdle(() => { readJournal(); draw((n) => n + 1); }, { timeout: 3000, fallbackDelay: 400 })), [version]);
  const entries = page && onNavigateToLink && journalRead() ? entriesAt(page) : [];
  if (!entries.length) return null;
  const list = (
    <ListGroup label="In your journal" aside={onWriteInJournal ? 'New entry' : null} onAside={onWriteInJournal ? () => onWriteInJournal(card, from) : undefined}>
      {(all === page || entries.length <= SHOWN + 1 ? entries : entries.slice(0, SHOWN)).map((e) => (
        <ListRow key={e.id} noLead place={null} title={JournalHelpers.entryDisplayTitle(e) || 'Untitled'} meta={JournalHelpers.shortDate(e.created || e.updated)}
          onClick={() => onNavigateToLink && onNavigateToLink({ type: 'journal', entryId: e.id }, from)} />
      ))}
      {all !== page && entries.length > SHOWN + 1
        ? <button type="button" className="ui-link related-more" onClick={() => setView({ all: page })}>{'Show all ' + entries.length + ' entries'}</button> : null}
    </ListGroup>
  );
  return alone ? <div className="related-section">{list}</div> : list;
}

/** Its row in the ⋯ menu, while the page is the one being read. Stands after FindInUnit, so Find stays first. @param {JournalHereProps} props */
export function JournalHereMenu({ card, from, onWriteInJournal }) {
  const now = React.useRef(/** @type {() => void} */ (() => {}));
  now.current = () => { if (onWriteInJournal) onWriteInJournal(card, from, begunToday(card)); };
  const on = usePageActive() && !!card && !!onWriteInJournal;
  usePageMenu(React.useMemo(() => (on ? [{ key: 'journal', label: 'Write in your journal', icon: 'pen', onSelect: () => now.current() }] : null), [on]));
  return null;
}
