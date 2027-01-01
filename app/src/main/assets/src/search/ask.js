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
/** What a reader calls the texts he read here. */
const TEXTS = String.raw`(?:letters?|answers?|entr(?:y|ies)|volumes?)`;
/** "where is the", "is there a", "which", "that", "find the": what stands before them. */
const WHICH = String.raw`(?:(?:where\s+(?:is|are|was|can\s+i\s+find)|(?:is|are|was)\s+there|do\s+(?:you|we)\s+have|(?:which|what)(?:\s+(?:is|are|was))?|find|looking\s+for|i\s+(?:need|want))\s+)?(?:(?:the|a|an|any|that|those|some|all)\s+)*`;
const WANTED = String.raw`(?:(?:show|give|find|tell|send)\s+me\s+)?(?:(?:the|a|any|all|some|good|best)\s+)*`;
/** "bible verse", "find the verse", "what's the scripture": one verse asked for. */
const THE_VERSE = String.raw`(?:(?:find|show\s+me|give\s+me|(?:what|where)(?:['’]?s|\s+(?:is|was)))\s+(?:(?:the|that|a)\s+)?(?:bible\s+)?|(?:the\s+)?bible\s+)(?:verse|scripture|passage)(?:\s+(?:verse|passage))?\s+`;

/** @typedef {'scriptures'|'volumes'|null} Side */
/** Each opening that is not the topic, the side it names, and what follows it when that is no topic: a line of a text,
    a story, or the thing a short question asks what it is. @type {Array<[RegExp, Side?, ('line'|'story'|'what')?]>} */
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
  [new RegExp(`^${WANTED}(?:bible|scripture)\\s+(?:${VERSES}\\s+)?(?:${ABOUT}|for|to|with|that\\s+${SAYS}(?:\\s+${ABOUT})?)\\s+`), 'scriptures'],
  [new RegExp(`^${WANTED}(?:scriptures?|verses?|${BIBLE})\\s+(?:${ABOUT}|for)\\s+`), 'scriptures'],
  [new RegExp(`^${WANTED}passages?\\s+${ABOUT}\\s+`)],
  [new RegExp(`^${WANTED}(?:letters?|answers|entries|topics?|volumes)\\s+(?:about|on|regarding|concerning)\\s+`), 'volumes'],
  // "find the verse about hope"; "bible verse god is love", "what's the verse", "where is judge not in the bible", "who said"
  [new RegExp(`^${THE_VERSE}(?:about|on|for)\\s+`), 'scriptures'],
  [new RegExp(`^${THE_VERSE}`), 'scriptures', 'line'],
  [/^where\s+(?:is|are|was)\s+(?=.*\s+in\s+(?:the\s+)?bible$)/, 'scriptures', 'line'],
  [/^who\s+said\s+/, null, 'line'],
  [/^(?:the\s+)?volumes\s+of\s+truth\s+/, 'volumes'],
  /* A LETTER ASKED FOR BY ITS SUBJECT (2026-12-23): "where is the letter about abortion", "which letter talks about hell", "the
     letter where god speaks about tithing", "is there a letter about divorce". Only "letters about" was read, and of ten such
     ways to ask, seven subjects each, none was; the first text was the subject's own in 2 of 7. */
  [new RegExp(`^${WHICH}${TEXTS}\\s+(?:(?:is|are|was)\\s+)?(?:about|on|regarding|concerning)\\s+`), 'volumes'],
  [new RegExp(`^${WHICH}${TEXTS}\\s+(?:(?:that|which|where|in\\s+which)\\s+)?(?:(?:${SPEAKER}|timothy)\\s+)?(?:${SAYS}\\s+${ABOUT}|mentions?|discuss(?:es)?|covers?|deals?\\s+with)\\s+`), 'volumes'],
  // "gods view on tattoos", "the lords word on divorce"
  [new RegExp(`^(?:the\\s+)?(?:gods?|lords?|jesus|yahushuas?)['’]?s?\\s+(?:views?|opinion|thoughts?|teachings?|stance|position)\\s+${ABOUT}\\s+`)],
  // "the story of", "tell me about", "meaning of"
  [/^(?:the\s+)?bible\s+story\s+(?:of|about|where|when)\s+/, 'scriptures', 'story'],
  [/^(?:the\s+)?story\s+(?:of|about|where|when)\s+/, null, 'story'],
  // (never "give me wisdom", "teach me your ways", "show me your glory": those are prayers in the texts)
  [/^(?:(?:tell|teach|show)\s+me\s+(?:more\s+)?about|explain)\s+/],
  [/^(?:everything|anything|something|info(?:rmation)?|teachings?|lessons?|thoughts?)\s+(?:about|on|regarding)\s+/],
  [/^(?:the\s+)?(?:biblical\s+|bible\s+)?(?:meaning|definition)\s+of\s+/],
  // "what is heaven like", "what do angels look like", "what will the new earth be like"
  [/^what\s+(?:is|are|was|were)\s+(.+?)\s+like$/, null, 'what'],
  [/^what\s+(?:will|does|do|did|would)\s+(.+?)\s+(?:be|look)\s+like$/, null, 'what'],
  // "who is melchizedek", "what are the feasts"
  [/^(?:who|what)\s+(?:is|are|was|were)\s+(?:(?:a|an|the)\s+)?/, null, 'what'],
];
/** A topic of more words than this is a sentence: "who is responsible for the death of jesus", "does science contradict
    the bible" are searched as typed. */
const NAMED_WORDS = 4;
/** ...and each ending, with the most words before it. No text says "bible"; the texts say "reasoned from the Scriptures",
    "according to the Scriptures" and "trust in Your word". @type {Array<[RegExp, Side?, number?]>} */
const ENDINGS = [
  [/\s+(?:(?:in|from|according\s+to)\s+(?:(?:the|holy)\s+)*bible|in\s+(?:(?:the|holy)\s+)*scriptures?)$/, 'scriptures'],
  [new RegExp(`(?<!${SPEAKER})\\s+(?:and|vs|versus|&)\\s+(?:the\\s+)?(?:holy\\s+)?bible$`)],
  [new RegExp(`\\s+(?:in|from)\\s+${VOLUMES}$`), 'volumes'],
  [new RegExp(`\\s+(?:bible\\s+${VERSES}|scriptures|verses|bible)$`), 'scriptures', NAMED_WORDS],
  [/\s+(?:bible\s+)?(?:meaning|definition)$/],
];

/** A question or a sentence cut off at its end is no topic: "does god exist in the bible", "contradict the", "read your";
    nor is what a reader calls the verses: "good bible verses". */
const SENTENCE = /^(?:does|do|did|is|are|was|were|can|could|should|will|if|why)\s|(?:^|\s)(?:the|a|an|of|in|to|and|or|my|your|his|our|holy|good|best|favou?rite|popular|famous|short)$/;

/**
 * The topic a query asks for and the side it names, or null when it is no such question: the opening off, then the
 * ending ("what is the tithe in the bible"). What is left holds a word of three letters or more.
 * @param {string} query  contractions spelled out
 * @returns {{ topic: string, side: Side, kind: 'topic'|'line'|'story'|'what' } | null}
 */
export function readAsk(query) {
  const q = String(query || '').toLowerCase().replace(/[?!.]+\s*$/, '').replace(/\s+/g, ' ').trim();
  if (/["+“”]|(^|\s)-\S/.test(q)) return null;   // the reader's own search syntax
  let topic = q;
  /** @type {Side} */ let side = null;
  /** @type {'topic'|'line'|'story'|'what'} */ let kind = 'topic';
  const words = (/** @type {string} */ s) => s.trim().split(' ').length;
  for (const [re, names, what] of OPENINGS) {
    const rest = topic.replace(re, (m, kept) => (typeof kept === 'string' ? kept : ''));
    if (rest === topic) continue;
    if (what === 'what' && words(rest) > NAMED_WORDS) break;
    side = names || null;
    kind = what || 'topic';
    topic = rest;
    break;
  }
  for (const [re, names, most] of ENDINGS) {
    const rest = topic.replace(re, '');
    if (rest === topic || SENTENCE.test(rest) || (topic === q && words(rest) > (most || NAMED_WORDS + 2))) continue;
    side = side || names || null;
    topic = rest;
    break;
  }
  topic = topic.trim();
  return topic !== q && /[\p{L}\p{N}]{3}/u.test(topic) ? { topic, side, kind } : null;
}

/* What comes after death is asked with as many words as there are of whom ("what happens to us when we die", "where does your soul go
   after you die", "do dogs go to heaven"): it is one question, a child's or an animal's aside. */
const DIES = '(?:(?:right|immediately|directly|straight|just|shortly) )?(?:when|after|once|if|at|as soon as) (?:\\S+ ){0,3}?(?:die|dies|dead|death|pass away|passes away|passes)';
const AFTER_DEATH = [`^what (?:really |actually |exactly )?(?:happens?|will happen|becomes?)(?: (?:to|of) (.+?))? (${DIES})$`, `^where (?:do|does|will) (.+?) go (${DIES})$`, `^(?:do|does|will|can) (.+?) go (?:straight |directly |right )?to heaven(?: (${DIES}))?$`].map((s) => new RegExp(s));
/** @type {Array<[RegExp, string]>} */ const OF_WHOM = [[/\b(?:bab(?:y|ies)|infants?|child|children|kids?|unborn|miscarried|stillborn)\b/, 'babies in heaven'], [/\b(?:dogs?|cats?|pets?|animals?|horses?)\b/, 'pets in heaven']];
/** A question of what comes after death as its subject lists it (tools/letter-topics); '' for any other. @param {string} q  its words alone @returns {string} */
export function afterDeath(q) {
  const m = AFTER_DEATH.map((re) => re.exec(q)).find(Boolean), whom = m && OF_WHOM.find(([who]) => who.test(m[1] || ''));
  return whom ? whom[1] : m && m[2] ? 'what happens when we die' : '';
}

/* One question is asked in many ways ("how to keep the sabbath", "how should christians keep the sabbath"); the list of subjects has it
   the way a reader asks it of himself. */
const ONE = '(?:i|we|you|one|someone|people|(?:a )?(?:christian|believer)s?)';
/** @type {Array<[RegExp, string[]]>} */ const WAYS = [
  [new RegExp(`^how (?:to|(?:do|does|can|could|should|would|must|may) ${ONE}) `), ['how do i ', 'how can i ', 'how should i ']],
  [new RegExp(`^(?:(?:can|could|may|should|must) ${ONE}|is it (?:an? )?(?:sin|sinful|wrong|bad|ok|okay|alright|allowed|right|good) (?:(?:for ${ONE} )?to|if ${ONE})|(?:am|are|is) ${ONE} (?:allowed|supposed) to|(?:do|does) ${ONE} (?:have|need) to) `), ['can i ', 'should i ', 'is it a sin to ', 'is it wrong to ']],
];
/** The other ways a question is asked. @param {string} q  its words alone @returns {string[]} */
export function otherWays(q) {
  const way = WAYS.find(([re]) => re.test(q));
  // ("how to know if you are saved", "how do you forgive yourself")
  const rest = way ? q.replace(way[0], '').replace(/\byou are\b/g, 'i am').replace(/\byour(self)?\b/g, 'my$1').replace(/\byou\b/g, 'i') : '';
  return way ? way[1].map((w) => w + rest).filter((w) => w !== q) : [];
}

/* When it was, and who it was: "my mom died when i was ten", "last night my dog died", "i was raped by my ex". */
const AGED = '(?:(?:about|around|just|only|still|very|an?|in|little|years?|high|old|\\d+|(?:six|seven|eigh|nine|thir|four|fif)teen|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|young|small|kids?|child|children|baby|boys?|girls?|teen(?:ager)?s?|school|college|asleep|sleeping|drunk|pregnant)(?: |$))+';
const AGO = '(?:(?:about|almost|over|just|an?|few|couple|of|many|several|\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty) )*(?:day|week|month|year)s? ago';
const DAY = `(?:last|this) (?:night|morning|week|weekend|month|year|spring|summer|fall|winter|christmas|\\w+day)|yesterday|recently|${AGO}|in (?:19|20)\\d\\d|on (?:christmas|easter|\\w+day)|at (?:age )?\\d+`;
const WHEN = new RegExp(` (?:when (?:i was|we were) ${AGED}|as an? (?:little |young )?(?:baby|child|kid|boy|girl|teen(?:ager)?)|${DAY})$|^(?:when (?:i was|we were) ${AGED}(?=(?:my|he|she|someone|i|we) )|(?:${DAY}) )`);
const WHOM = / by (?:my|an?|some) (?:\S+ ){0,2}\S+$/;
/** What a reader says of himself without these; any other line as it is. @param {string} q  its words alone @returns {string} */
export function bareOf(q) {
  const bare = q.replace(WHEN, '').replace(WHOM, '').trim();
  return / /.test(bare) ? bare : q;
}

/** What a reader does with a thing, off it: "take the vaccine" is of the vaccine. Only to look for an everyday word or a topic: "believe in god" and
 *  "watch and pray" are of more than god and prayer. @param {string} q @returns {string} */
export const undone = (q) => q.replace(USING, '');
/** A plain question's opening, who it asks about, and what it says of its topic: "how do i ...", "can a christian ...",
 *  "why does god allow ...", "is smoking a sin". One put to somebody is a line of a text ("why are you so afraid"). */
const ASKING = /^(?:how\s+to|(?:(?:how|why|when|where)\s+)?(?:do|does|did|can|could|should|would|will|is|are|am|was)(?!\s+(?:of|not)\s))\s+(?:the\s+)?/;
const TO_YOU = /^(?:(?:why|when|where)\s+)?(?:do|did|are|were|will|would|have)\s+you\b/;
const ASKER = /^(?:(?:i|we|you|he|she|it|they|one|someone|people|god|there|(?:a\s+)?(?:christians?|believers?))\s+)(?:(?:allow|let|ok|okay|wrong|bad|an?|any|sin|for|christians?|to|really)\s+)*/;
const BEING = /^(?:be|get)\s+(?:an?\s+|the\s+)?|\s+(?:(?:a\s+)?sin|sinful|wrong|ok|okay|bad|evil|real|true|biblical|exist|allowed|go\s+to\s+heaven)$/g;
const DEALING = /^(?:handle|(?:deal|cope)\s+with|get\s+(?:over|rid\s+of))\s+/;
const DOING = /^(?:stop|quit|avoid|overcome|control|fight)\s+/;
const USING = /^(?:hav(?:e|ing)|stop|quit|avoid|overcome|control|fight|use|do|play|celebrate|practice|eat|drink|smoke|take|wear|watch|own|carry|buy|join|marry|date|go\s+to|listen\s+to|believe\s+in)\s+(?:an?\s+|the\s+)?/;
/** ...and a line that asks for help, no question: "struggling with depression", "overcoming porn", "gambling addiction"; not one of Him
 *  ("struggled with God"), nor "addicted to the ministry" (1 Corinthians 16:15). */
const HELP = new RegExp(String.raw`^(?:overcoming|quitting|(?:dealing|coping|struggling|living|help)\s+with|addict(?:ed|ion)\s+to(?!\s+the\s))\s+(?!${SPEAKER}\b|him\b)(?:an?\s+|the\s+|my\s+)?|\s+(?:addict(?:ion|s)?|recovery|problems?)(?:\s+help)?$`, 'g');
/**
 * What a plain question may be about: the whole of it ("how do i get saved"), then what is left with its opening off
 * ("is it a sin to drink alcohol": drink alcohol; "how to deal with anger": anger; "how do i overcome fear": fear, not
 * `whole`, since the asking left a word out). It is the topic only when readers voted on it by that name (worth.js
 * topicVerses): engine.js asks.
 * @param {string} query  contractions spelled out
 * @returns {Array<{ topic: string, whole: boolean }>}
 */
export function plainTopics(query) {
  const q = String(query || '').toLowerCase().replace(/[?!.]+\s*$/, '').replace(/\s+/g, ' ').trim();
  const asked = q.replace(ASKING, ''), help = q.replace(HELP, '');
  if (asked === q) return help === q ? [] : [{ topic: q, whole: true }, { topic: help, whole: false }];
  if (TO_YOU.test(q)) return [];
  const about = asked.replace(ASKER, '').replace(DEALING, '').replace(BEING, '');
  return [q, about, about.replace(DOING, ''), asked]
    .map((topic, i) => ({ topic, whole: i !== 2 || topic === about }))
    .filter((t, i, all) => all.findIndex((x) => x.topic === t.topic) === i && /[a-z0-9]{2}/.test(t.topic));
}
