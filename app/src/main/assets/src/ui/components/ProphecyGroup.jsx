/* ═══════════════════════════════════════════════════════════════════════
   ProphecyGroup — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { prophecyCardsOf } from '../../utils/prophecy-cards.js';

/**
 * Which prophecy this is ("14 of 25"), or how many there are ("25 prophecies"); a tap opens the list of them.
 * @param {{ words: string, onOpen: () => void }} props
 */
export function ProphecyPlace({ words, onOpen }) {
  return (
    <button type="button" className="ui-link prophecy-place" aria-haspopup="dialog" aria-label={words + ', open the list'} onClick={onOpen}>
      {words}<UiIcon name="down" size="sm" />
    </button>
  );
}

export function ProphecyGroup({ block, fnProps, expandSignal, groupKey, statesRef, onSaveStates, place = null }) {
  return (
    <div className="prophecy-group">
      {block.label && <div className="prophecy-group-label" role="heading" aria-level={2}>{block.label}</div>}
      {place}
      {prophecyCardsOf(block).map((c) => (
        <ProphecyCard key={groupKey + ":" + c.type} type={c.type} tag={c.tag} label={c.label} blocks={c.blocks} fnProps={fnProps} expandSignal={expandSignal} stateKey={groupKey + ":" + c.type} statesRef={statesRef} onSaveStates={onSaveStates} />
      ))}
    </div>
  );
}
