/* A study's prophecy card. It is extra, not counted as reading (word-count.js blockWords skips `prophecy-group`): the
   132 groups hold 129k words, and a chapter's "how long" would swing with what is open. To count them is the owner's
   decision. The read tracker does see their blocks.
   Their prose can be marked like any other: data-hl-key + data-hl-dom + StaticSubtree, keyed
   `letter:<chapterId>:<groupIdx>:<ot|nt|vot|intro>:<blockIdx>`. No `data-read-seg`: that is for prose no mark can be
   made on. */

import { letterHlKey, blockId } from '../../utils/hl-keys.js';
import { IconFrame } from './UiIcon.jsx';

export function ProphecyCard({ type, tag, label, blocks, fnProps, stateKey, statesRef, onSaveStates, expandSignal }) {
  // Read initial state from persistent ref, default to expanded (true)
  const stored = statesRef && statesRef.current[stateKey];
  const [expanded, setExpanded] = React.useState(stored !== undefined ? stored : true);
  // A tap on its name: what is kept is the answer, true or false.
  const turn = () => setExpanded((was) => {
    if (statesRef) { statesRef.current[stateKey] = !was; onSaveStates && onSaveStates(); }
    return !was;
  });
  // Only a signal that changes while this card is mounted: LetterView outlives a letter, and an old collapse-all would
  // go over the next one's own state.
  const seenSignalRef = React.useRef(expandSignal);
  React.useEffect(() => {
    if (expandSignal === seenSignalRef.current) return;
    seenSignalRef.current = expandSignal;
    if (expandSignal !== undefined && expandSignal !== null && expandSignal !== 0) {
      const newVal = expandSignal > 0;
      setExpanded(newVal);
      if (statesRef) statesRef.current[stateKey] = newVal;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when expandSignal changes: statesRef is a ref of the parent's, and another stateKey is another card
  }, [expandSignal]);
  return (
    <div className={`prophecy-card pc-${type}`}>
      <button type="button" className="prophecy-card-header" aria-label={tag} aria-expanded={expanded} onClick={turn}>
        <span className="prophecy-card-tag">{tag}</span>
        {/* The chevron the "Collapse all cards" control draws (studies pass, 2026-11-12). */}
        <span className={`prophecy-card-chevron${expanded ? "" : " collapsed"}`} aria-hidden="true">
          <IconFrame w="1.8"><polyline points="6 9 12 15 18 9" /></IconFrame>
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
