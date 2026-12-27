/* ═══════════════════════════════════════════════════════════════════════
   ProphecyCard — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   READING CONTRACT (stated 2026-08-04, after an external audit flagged the
   silence): prophecy cards are SUPPLEMENTAL REFERENCE, not canonical reading
   content. 132 groups hold ~129k words — more than a tenth of the whole
   corpus — and the cards are collapsible per-card and en-masse, so a study
   chapter's "how much is there to read" answer would swing wildly with UI
   state if they counted.

   Both sides of the measurement engine already agree with that, and must
   keep agreeing: `word-count.js`'s blockWords does NOT descend into
   `prophecy-group` blocks, and these blocks carry no `data-read-seg`, so
   `use-read-tracker.js` never measures them. Flipping them to canonical
   means changing BOTH (plus a corpus-baseline regen) — it is an owner
   decision, not a bug fix, because it would multiply every study chapter's
   minute estimate.

   ANNOTATION CONTRACT (2026-08-09, owner directive): measurement and
   annotatability are SEPARATE concerns. The prose inside these cards is
   readable study text, so its para/poetry blocks DO carry `data-hl-key` +
   `data-hl-dom` (+ StaticSubtree, the imperative-path trio LetterView's own
   blocks use) — highlights/notes/bookmarks work here like anywhere else.
   Keys ride the letter: namespace via the card's stable stateKey:
   `letter:<chapterId>:<groupIdx>:<ot|nt|vot|intro>:<blockIdx>`. Only
   `data-read-seg` stays absent — annotation on, measurement off. */

import { letterHlKey, blockId } from '../../utils/hl-keys.js';

export function ProphecyCard({ type, tag, label, blocks, fnProps, stateKey, statesRef, onSaveStates, expandSignal }) {
  // Read initial state from persistent ref, default to expanded (true)
  const stored = statesRef && statesRef.current[stateKey];
  const [expanded, setExpanded] = React.useState(stored !== undefined ? stored : true);
  // A tap on its name: what is kept is the answer, true or false.
  const turn = () => setExpanded((was) => {
    if (statesRef) { statesRef.current[stateKey] = !was; onSaveStates && onSaveStates(); }
    return !was;
  });
  // React to external expand/collapse all signal
  // W44: only to a signal that changes while this card is mounted. LetterView
  // outlives a letter, so a card of the next one used to mount under the old
  // collapse-all and apply it over its own saved state.
  const seenSignalRef = React.useRef(expandSignal);
  React.useEffect(() => {
    if (expandSignal === seenSignalRef.current) return;
    seenSignalRef.current = expandSignal;
    if (expandSignal !== undefined && expandSignal !== null && expandSignal !== 0) {
      const newVal = expandSignal > 0;
      setExpanded(newVal);
      if (statesRef) statesRef.current[stateKey] = newVal;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally fires only on expandSignal change. statesRef is a parent-owned useRef (stable object identity, .current freshness is exempt); stateKey is identity-stable per card (parent keys the list by it, so a different stateKey = different mounted instance). Adding either would either spuriously re-fire or no-op.
  }, [expandSignal]);
  return (
    <div className={`prophecy-card pc-${type}`}>
      <button type="button" className="prophecy-card-header" aria-label={tag} aria-expanded={expanded} onClick={turn}>
        <span className="prophecy-card-tag">{tag}</span>
        {/* The chevron the "Collapse all cards" control draws (studies pass, 2026-11-12). */}
        <span className={`prophecy-card-chevron${expanded ? "" : " collapsed"}`} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><polyline points="6 9 12 15 18 9" /></svg>
        </span>
      </button>
      <div className={`prophecy-card-body${expanded ? "" : " collapsed"}`}>
        {/* 295 of the 356 parts are named just what the card's own head says: said once */}
        {label && label !== tag && <div className="prophecy-card-sublabel">{label}</div>}
        {blocks.map((block, bi) => {
          const key = letterHlKey(stateKey, blockId(block, bi)), marks = { 'data-hl-key': key, 'data-hl-dom': true };
          if (block.type === "para") return (
            <p key={key} className="letter-para" {...marks}>
              <StaticSubtree>
                <Segments {..._extends({ segments: block.segments }, fnProps)} />
              </StaticSubtree>
            </p>
          );

          if (block.type === "poetry") return (
            <div key={key} className="letter-poetry" {...marks}>
              <StaticSubtree>
                {block.lines.map((line, li) => (
                  <div key={li} className="poetry-line">
                    <Segments {..._extends({ segments: line }, fnProps)} />
                  </div>
                ))}
              </StaticSubtree>
            </div>
          );

          if (block.type === "heading") return (
            <h2 key={bi} className={`study-heading study-heading-l${block.level || 3}`}>{block.text}</h2>
          );

          return null;
        })}
      </div>
    </div>
  );

}
