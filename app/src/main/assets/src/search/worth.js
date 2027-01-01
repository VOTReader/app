/* ═══════════════════════════════════════════════════════════════════════
   search/worth.js — the verses that matter most come first (2026-12-23)
   ═══════════════════════════════════════════════════════════════════════
   A verse is a line or two, so for a word or a topic ("anxiety", "money", "peace") the words cannot say which verse is
   meant: the shortest one led, and the verses people know were nowhere near ("money" had 1 Timothy 6:10 at #99; of 28
   such words none had one of the hundred most read verses in its first five).

   search-worth.json (tools/build-search-worth.mjs) says how much each verse is read beside others and cited by the
   letters, and which verses readers chose for a topic. A search for a word or two, or a topic taken out of its question
   (ask.js), puts its verses in that order. They change places among themselves only: the letters keep theirs, and a
   quote, a name typed with a verse's words or a longer search never comes here. A topic's verse that does not say the
   word joins them (Philippians 4:6 for "worry").
   ═══════════════════════════════════════════════════════════════════════ */
import { searchData } from './search-data.js';
import { dataFile } from './data-file.js';
import { lemma } from './passage.js';
import { kjvEncode } from './tokenize.js';
import { TWIN_SEP } from './kjv-twin.js';

/** One step of a verse's digit in the file. */
export const WORTH_STEP = 0.2;
/** How much a verse's worth and its place in the topic weigh, against the square root of its words' score (a short
 *  verse saying the word twice is no better a verse). A topic's own verses go by their place in it far more than by
 *  their fame ("pork" is Leviticus 11:7, not Matthew 5:18). Chosen on the open rows of tools/search-bench/real: every
 *  topic of its `known` list has its verse in the first three (24 of 60 without), and no half-remembered verse moved. */
const WORTH = 1;
const IN_TOPIC = 0.2;
const TOPIC = 8;
const TOPIC_LEAD = 4;
/** A line this many verses say is known by the best known of them (the King James's "it is finished": John 19:30 before James 1:15). */
const SAYERS = 2;
/** ...a verse that says it only in another wording than the one shown worth this much of itself ("be fruitful and multiply":
 *  Genesis 1:28 before Jeremiah 23:3, that says "increase" here). */
const NOT_SHOWN = 0.5, BEGINS = 1.5;
/** ...a saying of its own there, to the end of its sentence or to a smaller stop. */
const STANDS = 2, PAUSES = 1.4;
/** ...and, when that is not the King James's (kjv-twin.js), is taken to be as long as verses are. */
const USUAL = 25;
/** ...and by this many or fewer, it is those verses' own. */
const FEW = 2;
/** Two words typed, one of them small ("be patient", "in trouble"): a verse that says them in a row counts this much more... */
const AS_TYPED = 3;
/** ...and with a word that says who, or "not" ("love me", "crucify him"), this much, when the verse is one people mark and says it
 *  in the words shown; a little more where it begins with them or they stand there by themselves. */
const SAID = 6, PLACED = 0.25;
const WHO = /^(?:i|me|my|mine|thou|thee|thy|ye|you|your|he|him|his|she|her|we|us|our|they|them|their|not|no|at)$/;
/** ...but not the King James's "ye" and "thy" after a verb ("seek ye", "love thy"): the index has them as "you" and "your". */
const OLD_END = /\s(?:ye|thou|thy|thine)\s*$/i;
/** ...and with these it is the word alone ("the cross"). */
const BARE = /^(?:the|an?|of|and|or|but|as|so)$/;
/** The words' part of a topic's verse that does not say the word, beside the best that do. */
const JOINS = 0.6;

/** @type {{ worth: Record<string, string[]>, topics: Record<string, string>, words?: string }|null} */ let TABLE = null;
/** @type {Set<string>|null} */ let WORDS = null;
/** @type {Map<string, Subject>|null} */ let SUBJECTS = null;
/** @param {any} json */
export function setWorth(json) { TABLE = json && json.worth && json.topics ? json : null; WORDS = null; SUBJECTS = null; }
const FILE = dataFile(setWorth);
export const setWorthSource = FILE.source;
export const worthReady = FILE.ready;

/** A word's stem, with the last e that makes a short word another ("rape" and "rap", "care" and "car"). @param {string} w */
const stem = (w) => { const k = lemma(w), e = MUTE.exec(w); return e && e[1] === k ? k + 'e' : k; };
const MUTE = /^([^aeiou]*[aeiou][^aeiouwxy])(?:e[sd]?|ing)$/;
/** A topic's name as it is looked up: its words without the small ones, each by its stem ("forgiving myself" is
 *  "forgive yourself"). @param {string} s */
export const topicKey = (s) => topicWordsOf(s).map((w) => stem(w.replace(/ness$/, ''))).join(' ');
/** ...and as it is typed, where names with one stem are of two things ("smoke" and "smoking"; "my job" is not Job). @param {string} s */
export const ownKey = (s) => '=' + (/^\s*(?:my|your|an?)\s/i.test(s) ? '-' : '') + topicWordsOf(s).join(' ');
/** @param {string} s */
function topicWordsOf(s) {
  const D = searchData();
  return String(s || '').toLowerCase().replace(/['\u2018\u2019]/g, '').replace(/\b(?:my|one|him|her|our|them)sel(?:f|ves)\b/g, 'yourself').split(/[^a-z0-9]+/).filter((w) => w && !D.STOP_WORDS_TRIMMED.has(w));
}

/** The topic's verses, best first, as 'book:chapter:verse'. @param {string} topic @returns {string[]} */
export function topicVerses(topic) {
  const key = [ownKey(topic), topicKey(topic)].find((k) => TABLE && Object.prototype.hasOwnProperty.call(TABLE.topics, k));
  return versesOf(key && TABLE ? TABLE.topics[key] : '');
}
/** @param {string} list  as search-worth.json has them */
export function versesOf(list) {
  const books = Object.keys((TABLE && TABLE.worth) || {});
  return !list ? [] : list.split(' ').map((r) => { const [b, c, v] = r.split('.'); return books[parseInt(b, 36)] + ':' + c + ':' + v; });
}

/* THE LETTERS HAVE THEIR SUBJECTS TOO (2026-12-23). Readers' votes put the right verses first for a word; the letters had only
   their words, so "lonely" was the letter on the shape of the earth ("the lone island"). search-worth.json `subjects`
   (tools/letter-topics): each subject by the names it is typed by, and the few letters that speak to it, best first, with the
   words each opens on. */
/** @typedef {{ name: string, topic: number, verses: string, texts: string[][] }} Subject  `topic`: 0 for one of the reader's own life, 2 where its letters lead whatever says the word; a text: its unit, the words it opens on */
/* A name is matched whole: only words that say nothing are left off, for "my hope is you" and "they said to him" are lines, not
   the subjects hope and comfort. */
const LIGHT = /^(?:i|me|my|we|our|us|an?|the|ha(?:ve|s|d)|so|very|really|just|too|still|always|again|now|anymore|lately|today|tonight|please|also|ever|like|that)$/;
const AM = /^(?:am|was|were|be(?:en|ing|come|coming)|feel(?:ing)?|felt|got|get(?:ting)?)$/;
const NOT = /\b(?:(?:do|does|did|is|are|was|were|have|has|had|ca|wo|could|would|should)nt|(?:do|does|did|can|will|could|would|should|is|are|was|have|has) ?not)\b/g;
/** @param {string} q  contractions spelled out */
export function subjectKey(q) {
  /** @type {string[]} */ const out = [];
  for (const w of q.toLowerCase().replace(/['\u2018\u2019]/g, '').replace(/\bim\b/g, 'i am').replace(/\bwanna\b/g, 'want to').replace(/\bg[eo]t(?:ting)? (?=(?:an?|the) )/g, '').replace(NOT, 'not').split(/[^a-z0-9]+/)) {
    const k = LIGHT.test(w) ? '' : AM.test(w) ? 'am' : stem(w);
    if (k && k !== out[out.length - 1]) out.push(k);
  }
  return out.join(' ');
}
/** Whether it is said of oneself. @param {string} q */
export const ofSelf = (q) => /\b(?:i|im|ive|id|me|my|myself|mine|we|our|us)\b/i.test(q.replace(/['\u2018\u2019]/g, ''));
/* WHAT A READER SAYS OF HIMSELF (2026-12-23) is looked up whole too: "im scared", "my wife left me". A sentence is on the list only when no
   remembered line reads like it (tools/letter-topics), so any other is searched as ever. */
/** What one is or has, without the word that says so ("being lonely", "getting married", "having an affair"). @param {string} topic */
export const isOf = (topic) => topic.replace(/^\s*(?:being|feeling|getting|becoming|having)\s+(?:an?\s+)?/i, '');
/** The subject a word or a topic names, or a sentence about oneself. @param {string} topic @returns {Subject|undefined} */
export function subjectOf(topic) {
  if (!SUBJECTS) {
    SUBJECTS = new Map();
    for (const [name, topic, names, says, verses, ...texts] of (TABLE && /** @type {any} */ (TABLE).subjects) || []) {
      const row = { name, topic, verses, texts: texts.map((/** @type {string} */ t) => t.split('|')) };
      for (const k of names.split(',')) SUBJECTS.set(k, row);
      if (says) for (const k of says.split(',')) SUBJECTS.set(k[0] === '-' ? k : 'I ' + k, row);
    }
  }
  const of = ofSelf(topic) ? 'I ' : '', said = subjectKey(topic).split(' '), all = said.length;
  let row = SUBJECTS.get(of + said.join(' '));
  if (!row && !of && isOf(topic) !== topic) row = SUBJECTS.get(subjectKey(isOf(topic)));
  // a sentence on the list with a few words more at one end ("my husband left me and i am so tired")
  for (let n = all - 1; of && !row && n > 2 && n > all - 4; n--) row = SUBJECTS.get(of + said.slice(0, n).join(' ')) || SUBJECTS.get(of + said.slice(-n).join(' '));
  return row;
}

/** The subject of a sentence on the list: one about oneself, or, whole, one that names nobody ("life is not worth living"). @param {string} q @returns {Subject|undefined} */
export function saidOf(q) {
  const row = subjectOf(q);
  return ofSelf(q) ? row : SUBJECTS ? SUBJECTS.get('-' + subjectKey(q)) : undefined;
}

/** The topics' and the subjects' one-word names no text holds ("bragging", "adhd"). @returns {string[]} */
export const topicWords = () => String((TABLE && TABLE.words) || '').split(' ').filter(Boolean);
/** Whether a word is one of those, in any form. @param {string} w */
export function isTopicWord(w) {
  if (!WORDS) WORDS = new Set(topicWords().map(lemma));
  return WORDS.has(lemma(w.toLowerCase()));
}

/** What a verse is worth (0 and up); of Matthew by either of his names, the search's own too. @param {string} book @param {number} ch @param {number} v */
export function worthOf(book, ch, v) {
  const at = TABLE && TABLE.worth[book === 'matthew-plain' ? 'matthew' : book], s = at && at[ch - 1];
  return s && v <= s.length ? parseInt(s[v - 1], 36) * WORTH_STEP : 0;
}

/** What a verse is worth for a line it says: how much it is read, how much of it the line is ("Thou shalt not kill." before the list
 *  of commandments in Romans 13:9), and whether it begins with it, or with it after "for" or "and" ("You shall not covet your neighbor’s
 *  house"), and whether it stands there by itself (standing). @param {number} worth @param {number} typed @param {number} words  the verse's @param {boolean} begins @param {number} [stands] */
export const asLine = (worth, typed, words, begins, stands = 1) => (1 + worth) * Math.min(1, typed / Math.max(1, words)) ** 0.25 * (begins ? BEGINS : 1) * stands;
/** What it counts for a line to be a saying of its own in a text ("Woman, why are you weeping?"), 1 when the words around it go on
 *  ("Why are you weeping and breaking my heart?"). @param {string} before  the text before it @param {string} line  the line, to the next word */
export const standing = (before, line) => (/[\p{L}\p{N}]\s*$/u.test(before) ? 1 : /[.?!][^\p{L}\p{N}]*$/u.test(line) ? STANDS : /[^\p{L}\p{N}\s]\s*$/u.test(line) ? PAUSES : 1);
/** The texts a verse may begin as: a psalm's first also without the title some Bibles print in it ("A Psalm of David. The LORD is my shepherd").
 *  @param {string} text @param {string} book @param {number} verse */
export const openings = (text, book, verse) => (book === 'psalms' && verse === 1 ? text.split(/(?<=[.”])\s+/).map((_, i, all) => all.slice(i).join(' ')) : [text]);
/** What a chapter, or a verse of it, is worth: over 0 when the book has it, null with no table. @param {string} book @param {number} ch @param {number|null} [v] */
export function placeWorth(book, ch, v) {
  if (!TABLE) return null;
  const s = TABLE.worth[book] && TABLE.worth[book][ch - 1];
  if (!s || (v && v > s.length)) return 0;
  return 1 + (v ? worthOf(book, ch, v) : [...s].reduce((sum, d) => sum + parseInt(d, 36), 0));
}

/**
 * Put a word's or a topic's verses in the order they matter (above).
 * READS ctx.p, ctx.keyword, ctx.options, ctx.wanted, ctx.typedTokens, ctx.heldWhole, ctx.runInKjv, ctx.docLookup, ctx.units,
 * ctx.runAt, ctx.eng. RE-SCORES ctx.scoreMap; adds a topic's verses to ctx.rankedIds and ctx.docLookup. WRITES, for a
 * known topic, ctx.topicWorth (a result's worth) and ctx.inTopic (whether it is one of the topic's verses).
 * @param {any} ctx
 */
export function byWorth(ctx) {
  const { p, scoreMap, rankedIds, docLookup, matchedTerms } = ctx;
  if (!TABLE || p.phrase || p.must.length || p.mustNot.length) return;
  // three words or more some text holds in a row are a line of it ("do you love me"), not a topic; a line SAYERS verses or
  // more say ("do not be afraid") is the best known of them, and only they trade places
  const line = !ctx.options._topic && ctx.typedTokens.length > 2 && ctx.heldWhole.length > 0;
  const pair = !ctx.options._topic && ctx.typedTokens.length === 2 && !OLD_END.test(ctx.wanted) && ctx.typedTokens.some((/** @type {string} */ t) => ctx.eng.isStopTerm(t) && !BARE.test(t));
  const who = pair && ctx.typedTokens.some((/** @type {string} */ t) => WHO.test(t));
  if (!line && !(ctx.keyword || ctx.options._topic)) return;
  const say = new Set(line || pair ? ctx.heldWhole : []);
  const bookOf = (/** @type {any} */ d) => (d.bookId === 'matthew-plain' ? 'matthew' : d.bookId);
  const keyOf = (/** @type {any} */ d) => bookOf(d) + ':' + d.chapterNum + ':' + d.verseNum;
  if (line && new Set(rankedIds.filter((/** @type {string} */ id) => say.has(id) && docLookup[id].kind === 'verse').map((/** @type {string} */ id) => keyOf(docLookup[id]))).size < SAYERS) return;
  /** @type {Map<string, number>} */ const rank = new Map();
  // an everyday word's verses are its own, whatever the letters call it (engine.js everyday)
  const own = topicVerses(ctx.options._typed);
  (line ? [] : own.length ? own : topicVerses(ctx.wanted)).forEach((k, i) => rank.set(k, 1 / (1 + i)));
  // two words that are no known topic ("zacchaeus tree"): only the verses holding them in a row ("fear not") trade places
  const content = ctx.units.filter((/** @type {any} */ u) => u.literal && !ctx.eng.isStopTerm(u.term));
  const free = rank.size > 0 || content.length < 2;
  const verses = rankedIds.filter((/** @type {string} */ id) => docLookup[id] && docLookup[id].kind === 'verse' && (line ? say.has(id) : free || id in ctx.runAt));
  // a phrase of two words or more that a few verses alone say in a row ("the lord's supper") is theirs, voted for or not
  const sayers = rank.size && content.length > 1 ? verses.filter((/** @type {string} */ id) => id in ctx.runAt) : [];
  if (sayers.length <= FEW) for (const id of sayers) rank.set(keyOf(docLookup[id]), 1);
  const rungs = verses.map((/** @type {string} */ id) => scoreMap[id]).sort((/** @type {number} */ a, /** @type {number} */ b) => b - a);
  const best = rungs.slice(0, 10);
  const joins = best.length ? JOINS * best.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + x, 0) / best.length : 1;
  if (rank.size) {
    const held = new Set(verses.map((/** @type {string} */ id) => keyOf(docLookup[id])));
    const { index, verseIds } = ctx.eng;
    const forms = new Set(topicKey(ctx.wanted).split(' '));   // ("forgiving one another" says forgiveness: its card marks it)
    for (const k of rank.keys()) {
      const id = held.has(k) ? null : verseIds().get(k);
      if (!id) continue;
      docLookup[id] = { ...index().getStoredFields(id), id };
      matchedTerms[id] = kjvEncode(docLookup[id].text || '').filter((/** @type {string} */ w) => w.length > 3 && forms.has(topicKey(w)));
      scoreMap[id] = joins;
      verses.push(id);
      rankedIds.push(id);
      rungs.push((rungs.length ? rungs[rungs.length - 1] : joins) * 0.999);
    }
  }
  const worth = (/** @type {any} */ d, /** @type {number} */ words) => {
    const w = worthOf(d.bookId, d.chapterNum, d.verseNum);
    const k = rank.get(keyOf(d));
    return Math.sqrt(words) * (k ? (1 + IN_TOPIC * w) * (TOPIC_LEAD + TOPIC * k) : 1 + WORTH * w);
  };
  // (a topic's verse that says its one word faintly, or only the small words, is worth no less than one that says none;
  // one that says "good" of "good works" stays under those that say both)
  const told = content.reduce((/** @type {number} */ m, /** @type {any} */ u) => m | (1 << u.origin), 0);
  const faint = (/** @type {string} */ id) => content.length < 2 || !((((ctx.termMask || {})[id] || 0) | ((ctx.kjvMask || {})[id] || 0)) & told);
  const said = (/** @type {string} */ id) => (rank.has(keyOf(docLookup[id])) && faint(id) ? Math.max(scoreMap[id], joins) : scoreMap[id]);
  const lineWorth = (/** @type {string} */ id) => {
    const d = docLookup[id], much = worthOf(d.bookId, d.chapterNum, d.verseNum);
    if (ctx.runInKjv.has(id)) {
      // (the King James's own words: how much of them the line is, and whether the verse begins and ends with it)
      const t = [...ctx.eng.docTokens(id, d), TWIN_SEP], at = ctx.runAt[id], n = ctx.typedTokens.length, a = t.lastIndexOf(TWIN_SEP, at) + 1, z = t.indexOf(TWIN_SEP, at);
      return (z < 0 ? asLine(much, n, USUAL, false) : asLine(much, n, z - a, at - a < 2, at + n === z ? STANDS : 1)) * NOT_SHOWN;
    }
    const words = openings(d.text || '', d.bookId, d.verseNum).map((t) => kjvEncode(t).length);
    const from = words.find((n) => { const at = ctx.runAt[id] - (words[0] - n); return at >= 0 && at < 2; });
    const t = d.text || '', a = ctx.eng.tokenPlace(t, ctx.runAt[id]), z = ctx.eng.tokenPlace(t, ctx.runAt[id] + ctx.typedTokens.length);
    return asLine(much, ctx.typedTokens.length, from || words[0], !!from, a < 0 ? 1 : standing(t.slice(0, a), t.slice(a, z < 0 ? undefined : z)));
  };
  const asTyped = (/** @type {string} */ id) => {
    const d = docLookup[id], t = d.text || '', at = ctx.runAt[id];
    if (!who || ctx.runInKjv.has(id) || !worthOf(d.bookId, d.chapterNum, d.verseNum)) return AS_TYPED;
    const a = ctx.eng.tokenPlace(t, at), z = ctx.eng.tokenPlace(t, at + 2);
    return SAID * ((at < 2 ? BEGINS : 1) * (a < 0 ? 1 : standing(t.slice(0, a), t.slice(a, z < 0 ? undefined : z)))) ** PLACED;
  };
  rungs.forEach((x, i) => { if (i && x >= rungs[i - 1]) rungs[i] = rungs[i - 1] * (1 - 1e-9); });   // (two that scored the same stand in the new order as well)
  const by = new Map(verses.map((/** @type {string} */ id) => [id, line ? lineWorth(id) : worth(docLookup[id], said(id)) * (say.has(id) ? asTyped(id) : 1)]));
  verses.sort((/** @type {string} */ a, /** @type {string} */ b) => by.get(b) - by.get(a)).forEach((/** @type {string} */ id, /** @type {number} */ i) => { scoreMap[id] = rungs[i]; });
  if (!rank.size) return;
  ctx.inTopic = (/** @type {any} */ e) => e.doc.kind === 'verse' && rank.has(keyOf(e.doc));
  ctx.topicWorth = (/** @type {any} */ e) => by.get(ctx.idOf.get(e)) || worth(e.doc, joins);
}

/** Does no text say the topic asked about ("can i carry a gun")? What holds the other words is not of it. (Not a word the letters
    say in their own way, "the pope": `_said`, a subject of theirs, or a form of a word they say, "cremation".)
    @param {any} ctx @returns {boolean} */
export function unsaid(ctx) {
  const o = ctx.options || {}, words = o._said || !o._typed || subjectOf(o._typed) ? [] : topicWordsOf(o._typed);
  return !!words.length && !words.some((w) => ctx.eng.termExists(w) || ctx.eng.termExists(stem(w)) || ctx.eng.otherForm(w));
}

/** A known topic's verses keep that order once the meaning has added its own (stage-meaning.js). @param {any} ctx */
export function keepTopic(ctx) {
  const { out, topicWorth } = ctx;
  if (!topicWorth) return;
  const at = out.map((/** @type {any} */ e, /** @type {number} */ i) => (e.doc.kind === 'verse' ? i : -1)).filter((/** @type {number} */ i) => i >= 0);
  for (const i of at) if (ctx.inTopic(out[i]) && !(out[i].terms && out[i].terms.length)) out[i].byTopic = true;   // (its card says why it is there)
  const verses = at.map((/** @type {number} */ i) => out[i]).sort((/** @type {any} */ a, /** @type {any} */ b) => topicWorth(b) - topicWorth(a));
  at.forEach((/** @type {number} */ i, /** @type {number} */ k) => { out[i] = verses[k]; });
  // A word no text says ("karate"): the verses readers chose for it go before the letters that are only like it in meaning, or that
  // say what else he typed ("can i drink soda").
  const other = unsaid(ctx), like = (/** @type {any} */ e) => other || (e.byMeaning && !(e.terms && e.terms.length));
  if (!subjectOf(ctx.wanted) && out.every((/** @type {any} */ e) => e.doc.kind === 'verse' || like(e))) out.splice(0, out.length, ...out.filter(ctx.inTopic), ...out.filter((/** @type {any} */ e) => !ctx.inTopic(e)));
}
