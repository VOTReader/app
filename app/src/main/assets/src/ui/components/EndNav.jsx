/* EndNav: the two cards that end a letter, a chapter or an entry, Previous on the left and Next on the right.
   One part for every page that is read (vot-ui 11-15; each view drew its own copy). What the two say comes from the reading
   order (pageEnds): no view works out a neighbour of its own.
   A side with nowhere to go draws nothing: the other card takes the row (the grid's auto-fit tracks collapse), where
   the copies drew a dimmed card holding a dash that looked pressable and was not. */

/** @typedef {{ label: string, title: any, go: () => void }} EndNavSide  one side of a page's ends (utils/reading-order.js PageEnd) */

/** @param {{ side: EndNavSide, next: boolean }} props */
function EndNavCard({ side, next }) {
  return (
    <button type="button" className={'bottom-nav-card' + (next ? ' next' : '')} onClick={side.go}>
      <div className="bottom-nav-label">{side.label}</div>
      <div className="bottom-nav-title">{side.title}</div>
    </button>
  );
}

/** @param {{ prev?: EndNavSide | null, next?: EndNavSide | null }} props */
export function EndNav({ prev = null, next = null }) {
  return (
    <div className="bottom-nav">
      {prev ? <EndNavCard side={prev} next={false} /> : null}
      {next ? <EndNavCard side={next} next /> : null}
    </div>
  );
}
