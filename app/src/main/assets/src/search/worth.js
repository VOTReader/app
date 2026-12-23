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
/** The words' part of a topic's verse that does not say the word, beside the best that do. */
const JOINS = 0.6;

/** @type {{ worth: Record<string, string[]>, topics: Record<string, string> }|null} */ let TABLE = null;
/** @param {any} json */
export function setWorth(json) { TABLE = json && json.worth && json.topics ? json : null; }
const FILE = dataFile(setWorth);
export const setWorthSource = FILE.source;
export const worthReady = FILE.ready;

/** A topic's name as it is looked up: its words without the small ones, each by its stem. @param {string} s */
export function topicKey(s) {
  const D = searchData();
  return String(s || '').toLowerCase().replace(/['\u2018\u2019]/g, '').split(/[^a-z0-9]+/)
    .filter((w) => w && !D.STOP_WORDS_TRIMMED.has(w)).map((w) => lemma(w.replace(/ness$/, ''))).join(' ');
}

/** The topic's verses, best first, as 'book:chapter:verse'. @param {string} topic @returns {string[]} */
export function topicVerses(topic) {
  const key = topicKey(topic);
  const list = TABLE && Object.prototype.hasOwnProperty.call(TABLE.topics, key) ? TABLE.topics[key] : '';
  if (!list || !TABLE) return [];
  const books = Object.keys(TABLE.worth);
  return list.split(' ').map((r) => { const [b, c, v] = r.split('.'); return books[parseInt(b, 36)] + ':' + c + ':' + v; });
}

/** What a verse is worth (0 and up). @param {string} book @param {number} ch @param {number} v */
function worthOf(book, ch, v) {
  const s = TABLE && TABLE.worth[book] && TABLE.worth[book][ch - 1];
  return s && v <= s.length ? parseInt(s[v - 1], 36) * WORTH_STEP : 0;
}

/**
 * Put a word's or a topic's verses in the order they matter (above).
 * READS ctx.p, ctx.keyword, ctx.options, ctx.wanted, ctx.typedTokens, ctx.heldWhole, ctx.docLookup, ctx.units,
 * ctx.runAt, ctx.eng. RE-SCORES ctx.scoreMap; adds a topic's verses to ctx.rankedIds and ctx.docLookup. WRITES, for a
 * known topic, ctx.topicWorth (a result's worth) and ctx.inTopic (whether it is one of the topic's verses).
 * @param {any} ctx
 */
export function byWorth(ctx) {
  const { p, scoreMap, rankedIds, docLookup, matchedTerms } = ctx;
  if (!TABLE || p.phrase || p.must.length || p.mustNot.length || !(ctx.keyword || ctx.options._topic)) return;
  // three words or more some text holds in a row are a line of it ("do you love me"), not a topic
  if (!ctx.options._topic && ctx.typedTokens.length > 2 && ctx.heldWhole.length) return;
  /** @type {Map<string, number>} */ const rank = new Map();
  // an everyday word's verses are its own, whatever the letters call it (engine.js everyday)
  const own = topicVerses(ctx.options._typed);
  (own.length ? own : topicVerses(ctx.wanted)).forEach((k, i) => rank.set(k, 1 / (1 + i)));
  const bookOf = (/** @type {any} */ d) => (d.bookId === 'matthew-plain' ? 'matthew' : d.bookId);
  const keyOf = (/** @type {any} */ d) => bookOf(d) + ':' + d.chapterNum + ':' + d.verseNum;
  // two words that are no known topic ("zacchaeus tree"): only the verses holding them in a row ("fear not") trade places
  const free = rank.size > 0 || ctx.units.filter((/** @type {any} */ u) => u.literal && !ctx.eng.isStopTerm(u.term)).length < 2;
  const verses = rankedIds.filter((/** @type {string} */ id) => docLookup[id] && docLookup[id].kind === 'verse' && (free || id in ctx.runAt));
  const rungs = verses.map((/** @type {string} */ id) => scoreMap[id]).sort((/** @type {number} */ a, /** @type {number} */ b) => b - a);
  const best = rungs.slice(0, 10);
  const joins = best.length ? JOINS * best.reduce((/** @type {number} */ a, /** @type {number} */ x) => a + x, 0) / best.length : 1;
  if (rank.size) {
    const held = new Set(verses.map((/** @type {string} */ id) => keyOf(docLookup[id])));
    const { index, verseIds } = ctx.eng;
    for (const k of rank.keys()) {
      const id = held.has(k) ? null : verseIds().get(k);
      if (!id) continue;
      docLookup[id] = { ...index().getStoredFields(id), id };
      matchedTerms[id] = [];
      scoreMap[id] = joins;
      verses.push(id);
      rankedIds.push(id);
      rungs.push((rungs.length ? rungs[rungs.length - 1] : joins) * 0.999);
    }
  }
  const worth = (/** @type {any} */ d, /** @type {number} */ words) => {
    const w = worthOf(bookOf(d), d.chapterNum, d.verseNum);
    const k = rank.get(keyOf(d));
    return Math.sqrt(words) * (k ? (1 + IN_TOPIC * w) * (TOPIC_LEAD + TOPIC * k) : 1 + WORTH * w);
  };
  const by = new Map(verses.map((/** @type {string} */ id) => [id, worth(docLookup[id], scoreMap[id])]));
  verses.sort((/** @type {string} */ a, /** @type {string} */ b) => by.get(b) - by.get(a)).forEach((/** @type {string} */ id, /** @type {number} */ i) => { scoreMap[id] = rungs[i]; });
  if (!rank.size) return;
  ctx.inTopic = (/** @type {any} */ e) => e.doc.kind === 'verse' && rank.has(keyOf(e.doc));
  ctx.topicWorth = (/** @type {any} */ e) => by.get(ctx.idOf.get(e)) || worth(e.doc, joins);
}

/** A known topic's verses keep that order once the meaning has added its own (stage-meaning.js). @param {any} ctx */
export function keepTopic(ctx) {
  const { out, topicWorth } = ctx;
  if (!topicWorth) return;
  const at = out.map((/** @type {any} */ e, /** @type {number} */ i) => (e.doc.kind === 'verse' ? i : -1)).filter((/** @type {number} */ i) => i >= 0);
  const verses = at.map((/** @type {number} */ i) => out[i]).sort((/** @type {any} */ a, /** @type {any} */ b) => topicWorth(b) - topicWorth(a));
  at.forEach((/** @type {number} */ i, /** @type {number} */ k) => { out[i] = verses[k]; });
}
