/* ═══════════════════════════════════════════════════════════════════════
   SrchYours — the reader's own notes and marks on Search (feat-audit 5, hub ruling 11-28)
   ═══════════════════════════════════════════════════════════════════════
   The reader's own bookmarks, notes and journal entries that hold the search (search-yours.js finds them). Under
   All only, first, and only when one matches. At most YOURS_SHOWN rows, then "Show all N", which lists them all
   here. A row: a bookmark's name, or a note's or entry's matched line, then where it is; a tap opens the place
   (bookmark, note) or the entry (journal). The parent keys it by the query, so a new search starts folded.
   ═══════════════════════════════════════════════════════════════════════ */

import { ListGroup, ListRow } from './UiParts.jsx';
import { YOURS_SHOWN } from '../screens/search-yours.js';

/**
 * @param {{ rows: import('../screens/search-yours.js').YoursRow[], onOpen: (row: any) => void }} props
 */
export function SrchYours({ rows, onOpen }) {
  const [all, setAll] = React.useState(false);
  if (!rows || !rows.length) return null;
  const shown = all ? rows : rows.slice(0, YOURS_SHOWN);
  return (
    <div className="srch-yours">
      <ListGroup label="Your notes and marks">
        {shown.map((r) => (
          <ListRow key={r.kind + ':' + r.id} noLead title={r.title} meta={r.where} onClick={() => onOpen(r)} />
        ))}
        {!all && rows.length > YOURS_SHOWN ? (
          <ListRow className="srch-yours-all" noLead title={'Show all ' + rows.length} onClick={() => setAll(true)} chevron={false} />
        ) : null}
      </ListGroup>
    </div>
  );
}
