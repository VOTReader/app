/* ═══════════════════════════════════════════════════════════════════════
   search/ask.js — the topic a question asks for (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   "what does the bible say about forgiveness", "bible verses about fasting", "tattoos in the bible": the words around
   the topic are in thousands of texts, and a text dense in "bible" and "say" led the one about the topic (of twenty
   topics asked seven ways, 21 % opened as the topic alone does). The topic is searched, the screen says so ("Showing
   forgiveness") with the typed words one tap away, and a side named in the words comes first.

   Only a whole frame is read, never a word dropped from the middle, and not when some text holds the typed words in a
   row (engine.js asks the index: "what is truth" is John 18:38, "search the scriptures" John 5:39).
   ═══════════════════════════════════════════════════════════════════════ */

const BIBLE = String.raw`(?:(?:the|holy|my|his)\s+)*(?:bible|scriptures?|word\s+of\s+(?:god|the\s+lord)|god['’]?s\s+word)`;
const VOLUMES = String.raw`(?:the\s+)?(?:volumes(?:\s+of\s+truth)?|letters?)`;
const SPEAKER = String.raw`(?:god|the\s+lord|lord|jesus|christ|yahushua|yahuwah|he|it)`;
const SAYS = String.raw`(?:say|says|said|teach|teaches|taught|speaks?|spoke|talks?|talked|tells?|told|thinks?|feels?|mentions?)(?:\s+(?:us|anything|something))?`;
const ABOUT = String.raw`(?:about|on|of|regarding|concerning)`;
const VERSES = String.raw`(?:verses?|passages?|quotes?|texts?|chapters?)`;

/** @typedef {'scriptures'|'volumes'|null} Side */
/** Each opening that is not the topic, the side it names, and what follows it when that is no topic: a line of a text,
    or a story. @type {Array<[RegExp, Side?, ('line'|'story')?]>} */
const OPENINGS = [
  // "what does the bible say about", "does the bible mention", "what did jesus say about"
  [new RegExp(`^(?:(?:what|where|how|when)\\s+)?(?:all\\s+)?(?:does|do|did|has)\\s+${BIBLE}\\s+${SAYS}(?:\\s+${ABOUT})?\\s+`), 'scriptures'],
  [new RegExp(`^(?:(?:what|where|how|when)\\s+)?(?:does|do|did|has)\\s+${VOLUMES}\\s+${SAYS}(?:\\s+${ABOUT})?\\s+`), 'volumes'],
  [new RegExp(`^(?:what|where|how|when)\\s+(?:does|do|did|has)\\s+(?:jesus|christ)\\s+${SAYS}\\s+${ABOUT}\\s+`), 'scriptures'],
  [new RegExp(`^(?:what|where|how|when)\\s+(?:does|do|did|has)\\s+${SPEAKER}\\s+${SAYS}\\s+${ABOUT}\\s+`)],
  [new RegExp(`^what\\s+(?:is|was)\\s+(?:said|written)\\s+${ABOUT}\\s+`)],
  // "what does revelation say about the beast": the book or writer stays with the topic (scope-word.js reads it)
  [new RegExp(`^(?:what|where|how)\\s+(?:does|do|did)\\s+((?:the\\s+book\\s+of\\s+)?(?:[123]\\s*)?[a-z]+\\s+)${SAYS}\\s+${ABOUT}\\s+`)],
  // "where in the bible does it say that", "what verse says", "the verse that says"
  [new RegExp(`^where\\s+in\\s+${BIBLE}\\s+(?:(?:does|do|did)\\s+(?:it|god|he|jesus)\\s+${SAYS}|is(?:\\s+it\\s+(?:written|said))?|can\\s+i\\s+find)(?:\\s+that)?(?:\\s+${ABOUT})?\\s+`), 'scriptures', 'line'],
  [new RegExp(`^where\\s+(?:does\\s+it\\s+say|is\\s+it\\s+(?:written|said))(?:\\s+that)?\\s+`), null, 'line'],
  [new RegExp(`^(?:(?:what|which)(?:\\s+is)?\\s+)?(?:the\\s+)?(?:bible\\s+)?(?:verse|scripture)\\s+(?:that\\s+|which\\s+|where\\s+(?:it|he|god|jesus)\\s+)?${SAYS}(?:\\s+that)?(?:\\s+${ABOUT})?\\s+`), 'scriptures', 'line'],
  // "bible verses about", "scriptures on", "verses for", "letters about", "answers about"
  [new RegExp(`^(?:(?:the|a|any|all|some|good|best)\\s+)*(?:bible|scripture)\\s+(?:${VERSES}\\s+)?(?:${ABOUT}|for|to|with|that\\s+${SAYS}(?:\\s+${ABOUT})?)\\s+`), 'scriptures'],
  [new RegExp(`^(?:(?:the|a|any|all|some|good|best)\\s+)*(?:scriptures?|verses?|passages?|${BIBLE})\\s+(?:${ABOUT}|for)\\s+`), 'scriptures'],
  [new RegExp(`^(?:(?:the|a|any|all|some)\\s+)*(?:letters?|answers|entries|topics?|volumes)\\s+(?:about|on|regarding|concerning)\\s+`), 'volumes'],
  // "the story of", "tell me about", "meaning of"
  [/^(?:the\s+)?(?:bible\s+)?story\s+(?:of|about|where|when)\s+/, 'scriptures', 'story'],
  [/^(?:(?:tell|show|teach|find|give)\s+me|(?:looking|searching|search)\s+for|explain)\s+(?:about\s+)?/],
  [/^(?:everything|anything|something|info(?:rmation)?|teachings?|lessons?|thoughts?)\s+(?:about|on|regarding)\s+/],
  [/^(?:the\s+)?(?:biblical\s+|bible\s+)?(?:meaning|definition)\s+of\s+/],
  // "who is melchizedek", "what are the feasts"
  [/^(?:who|what)\s+(?:is|are|was|were)\s+(?:(?:a|an|the)\s+)?/],
];
/** ...and each ending. @type {Array<[RegExp, Side?]>} */
const ENDINGS = [
  [new RegExp(`\\s+(?:in|from|according\\s+to)\\s+${BIBLE}$`), 'scriptures'],
  [new RegExp(`\\s+(?:in|from)\\s+${VOLUMES}$`), 'volumes'],
  [new RegExp(`\\s+(?:bible\\s+${VERSES}|scriptures|verses|bible)$`), 'scriptures'],
  [/\s+(?:bible\s+)?(?:meaning|definition)$/],
];

/**
 * The topic a query asks for and the side it names, or null when it is no such question: the opening off, then the
 * ending ("what is the tithe in the bible"). What is left holds a word of three letters or more.
 * @param {string} query  contractions spelled out
 * @returns {{ topic: string, side: Side, kind: 'topic'|'line'|'story' } | null}
 */
export function readAsk(query) {
  const q = String(query || '').toLowerCase().replace(/[?!.]+\s*$/, '').replace(/\s+/g, ' ').trim();
  if (/["+“”]|(^|\s)-\S/.test(q)) return null;   // the reader's own search syntax
  let topic = q;
  /** @type {Side} */ let side = null;
  /** @type {'topic'|'line'|'story'} */ let kind = 'topic';
  for (const [re, names, what] of OPENINGS) {
    const rest = topic.replace(re, (m, kept) => (typeof kept === 'string' ? kept : ''));
    if (rest === topic) continue;
    side = names || null;
    kind = what || 'topic';
    topic = rest;
    break;
  }
  for (const [re, names] of ENDINGS) {
    const rest = topic.replace(re, '');
    if (rest === topic) continue;
    side = side || names || null;
    topic = rest;
    break;
  }
  topic = topic.trim();
  return topic !== q && /[\p{L}\p{N}]{3}/u.test(topic) ? { topic, side, kind } : null;
}
