/* ═══════════════════════════════════════════════════════════════════════
   SrchGroup — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { recall, remember, docKey } from './srch-memory.js';
import { UiIcon } from './UiIcon.jsx';

/* What a group counts, so the header says "8 letters", not "8 matches": a card is
   one letter, entry, topic, page of a study or verse, and a letter can match in several
   places (SrchCard lists them), so "matches" undercounted what a group holds. */
const GROUP_UNIT = {
  bible: ['verse', 'verses'], matthew: ['verse', 'verses'],
  v1: ['letter', 'letters'], v2: ['letter', 'letters'], v3: ['letter', 'letters'], v4: ['letter', 'letters'],
  v5: ['letter', 'letters'], v6: ['letter', 'letters'], v7: ['letter', 'letters'],
  rebuke: ['letter', 'letters'], flock: ['letter', 'letters'], timothy: ['letter', 'letters'], letters: ['letter', 'letters'],
  wtlb1: ['entry', 'entries'], wtlb2: ['entry', 'entries'], blessed: ['entry', 'entries'], holydays: ['letter', 'letters'],
  answers: ['topic', 'topics'], 'bible-studies': ['part', 'parts'],
};

/* Cards render a page at a time: a group can hold hundreds now that each
   collection keeps its own 400 (Answers holds about 600 topics for "the"), and
   every card cuts and measures a snippet. Ten, then ten more at a time (search200 UX
   B10 6): fifty verses at once buried the next group's header a long scroll away. */
export const SRCH_GROUP_PAGE = 10;

/* A card's key is its doc, not its index: Book order re-sorts a group in place,
   and an index key handed each card another result (its snippet centred on the
   old one's hit, its opened "more places" list moved to a stranger). The fields
   are the engine's own dedup key plus the unit ids. */
function cardKey(entry, i) {
  const d = entry && entry.doc;
  return d ? docKey(d) : 'i' + i;
}

/* `memo` names the search (SearchScreen): a group the reader opened, and how far
   they paged it, are open and paged again when the screen comes back to it.
   `view` is the order the screen shows ('relevance' | 'book'): Book order opens every
   group with a short first `page`, and each order remembers its own open and paged
   state, so a group opened under Relevance is open again after a trip to Book order (sr12);
   'book-more' is Book order's second list, the loose matches of a passage search (sr13).
   `more`: some of the group's results sit in Best Matches above it (a short list shows each
   result once, search200 B2), so its count is of the rest: "1 more letter".
   `stopTyped`: the small words typed, handed to each card (SrchCard). */
export function SrchGroup({ gkey, items, terms, stopTyped = undefined, onSelect, defaultOpen, capped = false, more = false, memo = '', view = 'relevance', page = SRCH_GROUP_PAGE }) {
  const slot = 'group|' + gkey + (view === 'relevance' ? '' : '|' + view);
  const was = recall(memo, slot);
  const [open, setOpen] = React.useState(was ? was.open : defaultOpen !== false);
  const [shown, setShown] = React.useState(was ? was.shown : page);
  React.useEffect(() => { remember(memo, slot, { open, shown }); }, [memo, slot, open, shown]);
  const meta = SRCH_GROUP_META[gkey] || { label: gkey };
  const unit = (GROUP_UNIT[gkey] || ['match', 'matches'])[items.length === 1 && !capped ? 0 : 1];
  const left = items.length - shown;
  return (
    <div className={"srch-group" + (open ? '' : ' collapsed')}>
      {/* search200 B9: each group is a heading a screen reader can move by, with its
          open-close button inside it (the ARIA accordion pattern). */}
      {/* Open, the heading may stay at the top over its cards, so there the place is kept by the card. */}
      <h3 className="srch-group-h" data-place={open ? undefined : gkey}>
        <button className="srch-group-header" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {/* WA3 (s-sections): the plain name, its count at the right as a value, a chevron down (up when open). */}
          <span className="srch-group-name">{meta.label}</span>
          <span className="srch-group-count-inline">{items.length.toLocaleString('en-US')}{capped ? '+' : ''} {more ? 'more ' : ''}{unit}</span>
          <span className={"srch-group-chevron" + (open ? " open" : "")} aria-hidden="true"><UiIcon name="down" size="sm" /></span>
        </button>
      </h3>
      {/* A closed group renders no cards: a long result set opens with every
          group closed, and each card cuts and measures a snippet. */}
      {open ? (
        <div className="srch-group-items">
          {items.slice(0, shown).map((entry, i) => (
            <SrchCard key={cardKey(entry, i)} entry={entry} terms={terms} stopTyped={stopTyped} onSelect={onSelect} memo={memo} where={gkey} place={gkey + '|' + i} />
          ))}
          {left > 0 ? (
            <button type="button" className="srch-group-more" onClick={() => setShown((n) => n + SRCH_GROUP_PAGE)}>
              {left <= SRCH_GROUP_PAGE ? 'Show ' + left + ' more' : 'Show ' + SRCH_GROUP_PAGE + ' more · ' + left.toLocaleString('en-US') + ' left'}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
