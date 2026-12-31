/* The cards of a prophecy group, as words: the page draws them (ui/components/ProphecyGroup.jsx), the link picker and the search
   index count through them. Plain JavaScript, because the index and its benches run in Node, which reads no JSX. */

const CARD_TAGS = { intro: 'Introduction', ot: 'Old Testament Prophecy', nt: 'Fulfilled in the New Testament', vot: 'Fulfillment in the Volumes of Truth' };

/**
 * The cards a prophecy group renders, in order: a part makes a card when it has content (s15.6: the one rule, read
 * by ProphecyGroup and by LetterView's prophecyCardKeysOf, W44's expand/collapse-all, which saves every card).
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
