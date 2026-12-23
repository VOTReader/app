/* ═══════════════════════════════════════════════════════════════════════
   ProphecyGroup — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';

const CARD_TAGS = { intro: 'Introduction', ot: 'Old Testament Prophecy', nt: 'Fulfilled in the New Testament', vot: 'Fulfillment in the Volumes of Truth' };

/**
 * The cards a prophecy group renders, in order: a part makes a card when it has content (s15.6: the one rule, read
 * here and by LetterView's prophecyCardKeysOf, W44's expand/collapse-all, which saves every card).
 * @param {any} block a "prophecy-group" block
 * @returns {{ type: 'intro' | 'ot' | 'nt' | 'vot', tag: string, label?: string, blocks: any[] }[]}
 */
export function prophecyCardsOf(block) {
  /** @type {{ type: 'intro' | 'ot' | 'nt' | 'vot', tag: string, label?: string, blocks: any[] }[]} */
  const cards = [];
  if (!block) return cards;
  if (block.intro && block.intro.length > 0) cards.push({ type: 'intro', tag: CARD_TAGS.intro, blocks: block.intro });
  for (const type of /** @type {const} */ (['ot', 'nt', 'vot'])) {
    const part = block[type];
    if (part && part.blocks && part.blocks.length > 0) cards.push({ type, tag: CARD_TAGS[type], label: part.label, blocks: part.blocks });
  }
  return cards;
}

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
      {block.label && <div className="prophecy-group-label">{block.label}</div>}
      {place}
      {prophecyCardsOf(block).map((c) => (
        <ProphecyCard key={groupKey + ":" + c.type} type={c.type} tag={c.tag} label={c.label} blocks={c.blocks} fnProps={fnProps} expandSignal={expandSignal} stateKey={groupKey + ":" + c.type} statesRef={statesRef} onSaveStates={onSaveStates} />
      ))}
    </div>
  );
}
