/* ═══════════════════════════════════════════════════════════════════════
   SrchYours — the Yours card on Search (feat-audit 5, hub ruling 11-28)
   ═══════════════════════════════════════════════════════════════════════
   The reader's own bookmarks, notes and journal entries that hold the search (search-yours.js finds them). Under
   All only, first, and only when one matches. At most YOURS_SHOWN rows, then "All N of yours", which lists them all
   here. A row: a bookmark's name, or a note's or entry's matched line, then where it is; a tap opens the place
   (bookmark, note) or the entry (journal). The parent keys it by the query, so a new search starts folded.
   ═══════════════════════════════════════════════════════════════════════ */

import { ListGroup, ListRow } from './UiParts.jsx';
import { YOURS_SHOWN } from '../screens/search-yours.js';

const ICON = { bookmark: 'mark', note: 'note', journal: 'journal' };

/**
 * @param {{ rows: import('../screens/search-yours.js').YoursRow[], onOpen: (row: any) => void }} props
 */
export function SrchYours({ rows, onOpen }) {
  const [all, setAll] = React.useState(false);
  if (!rows || !rows.length) return null;
  const shown = all ? rows : rows.slice(0, YOURS_SHOWN);
  return (
    <div className="srch-yours">
      <ListGroup label="Yours">
        {shown.map((r) => (
          <ListRow key={r.kind + ':' + r.id} icon={ICON[r.kind]} title={r.title} meta={r.where} onClick={() => onOpen(r)} />
        ))}
        {!all && rows.length > YOURS_SHOWN ? (
          <ListRow className="srch-yours-all" noLead title={'All ' + rows.length + ' of yours'} onClick={() => setAll(true)} chevron={false} />
        ) : null}
      </ListGroup>
    </div>
  );
}
