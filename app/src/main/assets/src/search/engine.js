/* search/engine.js: MiniSearch over the app's texts (index-builder.js), on the page as window.VotSearchMini.

   searchWords, one module a stage, in this order: stage-units.js (the words searched), stage-match.js (one BM25 search for
   each), stage-typo.js (a slip), stage-rank.js (their ranking), stage-align.js (a quote remembered with slips), the filters
   and doubles here, stage-titles.js (titles named), stage-meaning.js (the meaning fused with the words), stage-originals.js
   (the original before its reprint), stage-passage.js (under a passage's card, the story's own), stage-finish.js (the cut,
   the landings, the marks). One object a run (`ctx`) carries the state; the engine's helpers reach a stage as `ctx.eng`.

   setAlign(false) turns the alignment off for the session, SEARCH_ALIGN=off in the benches. */

import MiniSearch from './vendor/minisearch.js';
import { searchData, setSearchEdition, setReaderWordsSource, readerWords, takeReaderWords } from './search-data.js';
import { byWorth, isOf, isTopicWord, keepTopic, ofSelf, openings, setWorth, setWorthSource, saidOf, subjectOf, topicVerses, topicWords, unsaid, versesOf, worthOf, worthReady } from './worth.js';
import { lineHolders, readAs, LINE_MIN, LINE_LEADS } from './typed-line.js';
import { askOthers, withOthers, setWordings, setWordingsSource, readyWordings, whenWordings } from './other-bibles.js';
import { bibleTyped, inItsBible, COMES_MS } from './other-tongues.js';
import { askedFor, inTheOriginal, listedName, nameTyped, numberTyped, wordFor, wordsVerses } from './original-word.js';
import { lineAsCompared, textAsCompared } from './compared.js';
import { saidFirst } from './said-first.js';
import { suggest as offered, suggestNames, nameSteps } from './suggest.js';
import { buildMiniSearchOptions, HYPHENED, MS_STORE_FIELDS, MS_SEARCH_DEFAULTS } from './search-config.js';
import { buildDocs } from './index-builder.js';
import { parseReference, passageKey, fuzzyBookSuggest, levenshtein, damerau } from './ref-parser.js';
import { edgeReading, readReference, restWords } from './ref-edge.js';
import { scopeWord, collectionNamed } from './scope-word.js';
import { parseTextQuery, applyCorrections } from './query-parse.js';
import { searchUnits } from './stage-units.js';
import { matchWords } from './stage-match.js';
import { typoFallback } from './stage-typo.js';
import { alignQuote, ALIGN_HELD } from './stage-align.js';
import { meaningFuse, sureMeaning, MEANING_FILTERED } from './stage-meaning.js';
import { originalsStage } from './stage-originals.js';
import { inPassage, passageStage } from './stage-passage.js';
import { finishResults } from './stage-finish.js';
import { rankWords } from './stage-rank.js';
import { titlesStage } from './stage-titles.js';
import { wordForms } from './word-forms.js';
import { slipCost, slipRank, nearestWord, otherForm, realWord, mayBeSlip, standsBeside, sound, soundCh } from './near-word.js';
import { expandContractions, kjvEncode, kjvEncodeAt } from './tokenize.js';
import { snippet, snippetAt, snippetAround, landingSpot, highlightSpans, matchExcerpt, morePlaces, findPlaces, whyMatched } from './snippet.js';
import {
  coverageMultiplier, popcount,
  BM25_PARAMS, KEYWORD_BM25, KEYWORD_CONTENT_WORDS, KEYWORD_WORDS, joinApostropheS, nearPhrase, NEAR_PHRASE_MIN,
} from './ranking.js';
import { loadKept, saveKept, KEPT_INDEX, clearCached, dataSignature } from './cache.js';
import { bibleFor, isTranslationLoaded } from '../data/translations.js';
import { messagesIn } from './bytes.js';
import { escapeRe } from '../utils/escape-re.js';
import { onIdle } from '../utils/on-idle.js';
import { foldAccents } from '../utils/fold-accents.js';
import { whenLineFree, whenSeen } from '../utils/opening.js';
import { bulkDownloadsOk } from '../utils/download-gate.js';
import { lemma, bestWindow } from './passage.js';
import { configureSemantic, startSemantic, semanticStored, semanticDocs, semanticStatus, semanticReady, docUnitKey } from './semantic.js';
import { TWIN_SEP, TWIN_GAP, sentenceSpans, nameAsPrinted, sentenceKey, keyNumber, eachShingle, SHINGLE, HEADING, addOriginal, withKjvView, storeBuilder as storeBuilderFor, unpackStore, packedKeys, originalDocs, citeIndex, citedIn, excerptToks } from './warm-read.js';
import { kjvTwin, kjvTwinUrl, twinView, kjvReading, twinOnly, twinHolders, loadKjvTwin, kjvTwinReady, kjvTwinStatus, onKjvTwin, setKjvTwin, setKjvTwinSource } from './kjv-twin.js';
import { searchWorker } from './worker-client.js';
import { indexAssembler, indexParts } from './index-transfer.js';
import { inShares } from './shares.js';
import { dataFile } from './data-file.js';
import { buildTitles, titleSteps, titleWords, nearWords } from './titles.js';
import { lexiconSteps } from './lexicon.js';
import { buildNoteDocs, notesSearcherAsync } from './notes-index.js';
import { passageTable, bestPassage, toldIn } from './passages.js';
import { afterDeath, bareOf, otherWays, plainTopics, readAsk, undone } from './ask.js';
import { roundNumbers } from './numbers.js';
import { lettersOf, readDate } from './letter-dates.js';
import { sideOf } from './page-order.js';

// the meaning model runs on the search worker, where the page can have one
configureSemantic({ worker: searchWorker });

/** The kinds a card answers alone: an address or an action. Any kind added later has texts under its card. */
const NAV_ONLY_KINDS = new Set(['ref-bible', 'ref-letter', 'command']);

/** Texts under a card, as many as a side shows of itself. */
const NAV_TEXT_LIMIT = 5;

/* A text described: "letter saying now is the time for servants" is searched as what follows the telling word, two words
   or more. A kind typed alone ("the letter sent") is a word of a title, and stays. */
const DESCRIBED = /^\s*(?:the\s+|a\s+)?(?:letter|passage|part|entry|verse|section)\s+(?:saying|says|that\s+says|explaining|explains|describing|telling|where|about)\s+(?=\S+\s+\S)/i;
/* ...but "the letter where the lord speaks about tithing" tells a subject: a speaking word and "about", up to three words
   in, is searched as typed. */
const SUBJECT_TOLD = /^(?:\S+\s+){0,3}?(?:speaks?|spoke|speaking|talks?|talked|talking|teach(?:es)?|taught|writes?|wrote|tells?|told|explains?|explained|warns?|warned|discuss(?:es)?|discussed)\s+(?:about|of|on|concerning|regarding)\s+\S/i;
/* A question or a description quotes no line ("what happens if we ...", "the short one about ..."): the words its texts
   share are the subject's, so originalsFirst leaves the order as it is unless the reprint holds the typed words as a quote.
   Any question opening would be too broad. */
const ASKED_OPEN = /^\s*(?:(?:whats|hows|whys|whos)\s+\S|(?:what|how|why|who|whom|whose|when|where|which)\s+(?:\S+\s+)?(?:is|isnt|are|arent|was|were|do|does|doesnt|did|didnt|dont|can|cant|could|should|shouldnt|would|will|wont|shall|may|must|am|happens?|happened|to)\s+\S|(?:is|isnt|are|arent|was|were|do|does|doesnt|did|didnt|dont|can|cant|could|should|shouldnt|would|will|wont|shall|may|must|am)\s+\S)/i;
const READER_VOICE = /\b(?:i|im|ive|id|we|us|our|ourselves|god|gods|lord|lords|jesus|christ)\b/i;
const DESCRIBED_ONE = /^\s*(?:the|that|this)\s+(?:\S+\s+){0,2}?one\s+(?:about|where|with|that|which|saying|says|on|when|of)\s+\S/i;
/** A reader's question or a "the … one about …" description (no quote typed; see the block above). */
const askedNotQuoted = (/** @type {string} */ q) => (ASKED_OPEN.test(q) && !TOLD_NOT.test(q) && READER_VOICE.test(q.replace(/['’]/g, ''))) || DESCRIBED_ONE.test(q);
/** A query without its describing opening, unless what follows tells a subject or is small words alone. */
const undescribed = (/** @type {string} */ q) => {
  const rest = q.replace(DESCRIBED, '');
  return rest !== q && (SUBJECT_TOLD.test(rest) || isStopTerm(rest)) ? q : rest;
};

/* A slip is looked for only when a word finds nothing as typed ("one" also matched "owe" and "gone"), and is mended to one
   word: every word in reach brought Chephar and Mount Shepher for "shephard". */
const FUZZY = 0.2;

/** The most of the typed words (one typed twice counts twice) any stretch of `width` tokens holds.
 *  @param {string[]} toks @param {string[]} typed @param {number} width */
function typedHeld(toks, typed, width) {
  /** @type {Map<string, number>} */ const want = new Map();
  for (const t of typed) want.set(t, (want.get(t) || 0) + 1);
  /** @type {Map<string, number>} */ const have = new Map();
  let n = 0;
  let best = 0;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const w = want.get(t) || 0;
    if (w) { const h = have.get(t) || 0; if (h < w) n++; have.set(t, h + 1); }
    if (i >= width) {
      const o = toks[i - width];
      const wo = want.get(o) || 0;
      if (wo) { const h = /** @type {number} */ (have.get(o)) - 1; have.set(o, h); if (h < wo) n--; }
    }
    if (n > best) best = n;
  }
  return best;
}
/** Where `run` first occurs in `toks` as consecutive tokens, as a token index; -1 when it does not (an empty run is at 0). */
function tokenRunAt(toks, run) {
  if (!run.length) return 0;
  for (let i = 0; i + run.length <= toks.length; i++) {
    let j = 0;
    while (j < run.length && toks[i + j] === run[j]) j++;
    if (j === run.length) return i;
  }
  return -1;
}
/** True when `toks` holds every token of `run` in order within a stretch of at most `width` tokens. */
function runWithin(/** @type {string[]} */ toks, /** @type {string[]} */ run, /** @type {number} */ width) {
  if (!run.length) return true;
  for (let i = 0; i < toks.length; i++) {
    if (toks[i] !== run[0]) continue;
    let j = 1;
    for (let k = i + 1, end = Math.min(toks.length, i + width); k < end && j < run.length; k++) if (toks[k] === run[j]) j++;
    if (j === run.length) return true;
  }
  return false;
}
/** Words a reprint may have cut from its original's line that the original still holds the typed run with (asWell). */
const RUN_CUT = 2;
/** A sentence's end, where the words a reprint cut (RUN_CUT) never reach across. */
const SENTENCE_END = /[.!?]+/;
/** True when `run` occurs in `toks` as consecutive tokens (an empty run always does). */
const hasTokenRun = (/** @type {string[]} */ toks, /** @type {string[]} */ run) => tokenRunAt(toks, run) >= 0;

/* Only a word of three letters or more that is no small word is searched as a beginning too: "a", "i" and "the" reach
   thousands of words, and the longest texts won. A number is whole ("100" is not "1000"). */
/** @param {string} term */
function prefixable(term) {
  const D = searchData();
  const stop = (/** @type {Set<string>|undefined} */ s) => !!s && s.has(term);
  return term.length >= 3 && !stop(D.STOP_WORDS_TRIMMED) && !stop(D.STOP_WORDS) && !/\d/.test(term);
}
/** A typed term whose words are all stop words ("the", "me." with its period). */
function isStopTerm(term) {
  const toks = kjvEncode(term);
  const STOP = searchData().STOP_WORDS_TRIMMED;
  return !!STOP && toks.length > 0 && toks.every((t) => STOP.has(t));
}
/** "Lord's" searches Lord: a possessive's "s" is not a word the reader meant. */
function withoutPossessive(term) {
  const toks = kjvEncode(term);
  return toks.length >= 2 && toks[toks.length - 1] === 's' ? toks.slice(0, -1).join(' ') : term;
}
/* A question's frame is not its subject: in "is halloween evil", "why should we fast" the opening words say it is a question.
   A short query that opens so is read by position: its lead words while they are FRAME_WORDS, then the subject. Whether the
   meaning model has a vote is read off the subject; the words are scored as typed and the model reads the question whole. */
/** "Do not worry about tomorrow" is a line the texts say, no question. */
const TOLD_NOT = /^\s*(?:do\s+not|don['\u2019]?t)\b(?!\s+(?:i|we|you|they)\b)/i;
/** A question's frame is read in this many typed words or fewer. */
const FRAME_MAX_WORDS = 8;
/** The words a question opens with. */
const FRAME_OPENERS = new Set(['what', 'who', 'whom', 'whose', 'which', 'when', 'where', 'why', 'how', 'is', 'are', 'was',
  'were', 'am', 'do', 'does', 'did', 'will', 'would', 'can', 'could', 'should', 'shall', 'may', 'might', 'must', 'has',
  'have', 'had']);
/** The words its lead may go on with. */
const FRAME_WORDS = new Set([...FRAME_OPENERS, 'i', 'we', 'you', 'it', 'they', 'there', 'be', 'to', 'if',
  'happen', 'happens', 'happened', 'wrong', 'okay', 'ok']);
/** A question's frame and the words searched for it, null for no question.
 *  @param {string} q  as typed, its contractions spelled out @returns {{frame: string, rest: string}|null} */
function questionFrame(q) {
  const words = String(q).trim().split(/\s+/);
  if (words.length < 2 || words.length > FRAME_MAX_WORDS || TOLD_NOT.test(q)) return null;
  const bare = (/** @type {string} */ w) => w.toLowerCase().replace(/['’]s$/, '').replace(/[^a-z]/g, '');
  if (!FRAME_OPENERS.has(bare(words[0]))) return null;
  let k = 1;
  while (k < words.length && FRAME_WORDS.has(bare(words[k]))) k++;
  if (k >= words.length) return null;
  const rest = words.slice(k).join(' ');
  if (isStopTerm(rest)) return null;
  return { frame: words.slice(0, k).join(' '), rest };
}
/** The query without its -words, each +word as its word: what the reader wants found. @param {string} q */
function wantedQuery(q) {
  return String(q).split(/\s+/).filter((t) => !(t.length > 1 && t[0] === '-')).map((t) => (t.length > 1 && t[0] === '+' ? t.slice(1) : t)).join(' ');
}
const VERSE_WINDOW = 3;
/** Two words of one story ("<name> tree") often stand in two verses of it. When no text holds every typed word, a verse
 *  counts as held the ones the verses within VERSE_WINDOW of it hold.
 * @param {string[]} ids
 * @param {Record<string, any>} lookup
 * @param {Record<string, number>} mask  the typed words each text holds (termMask)
 * @param {number} wanted  the typed words that count (requiredMask)
 * @param {Record<string, number>} score
 */
function storyWindow(ids, lookup, mask, wanted, score) {
  /** @type {Map<string, Array<[number, string]>>} */
  const chapters = new Map();
  for (const id of ids) {
    const d = lookup[id];
    if (!d || d.kind !== 'verse') continue;
    const k = d.corpus + '|' + d.bookId + '|' + d.chapterNum;
    let list = chapters.get(k);
    if (!list) chapters.set(k, (list = []));
    list.push([d.verseNum, id]);
  }
  for (const list of chapters.values()) {
    if (list.length < 2) continue;
    for (const [v, id] of list) {
      const own = (mask[id] || 0) & wanted;
      let near = own;
      for (const [u, other] of list) if (other !== id && Math.abs(u - v) <= VERSE_WINDOW) near |= (mask[other] || 0) & wanted;
      const a = popcount(own), b = popcount(near);
      if (b > a) score[id] *= coverageMultiplier(b) / coverageMultiplier(Math.max(1, a));
    }
  }
}

/** One unit's BM25 search, body and title scored apart and summed: BM25 as published (BM25_PARAMS), or with MiniSearch's
 *  floor for a keyword search (KEYWORD_BM25). A unit of several words matches when the body, or the title, holds them all.
 * @param {string} term @param {Object} opts @param {boolean} [keyword] @returns {any[]} */
function searchUnit(term, opts, keyword) {
  const V = twinNow();
  if (KEPT.ms !== msIndex || KEPT.twin !== V || KEPT.docs !== msIndex.documentCount) KEPT = keptFor(msIndex, V);
  const key = [!!keyword, !!opts.prefix, opts.fuzzy || 0, opts.combineWith || '', term].join('|');
  let hits = KEPT.units.get(key);
  clearTimeout(LET_GO);
  LET_GO = setTimeout(() => { KEPT = keptFor(null, null); }, KEPT_MS);
  if (hits) { KEPT.units.delete(key); KEPT.units.set(key, hits); return hits; }
  hits = readUnit(term, opts, keyword, V);
  KEPT.units.set(key, hits);
  KEPT.n += hits.length;
  for (const [k, v] of KEPT.units) { if (KEPT.n <= KEPT_HITS) break; KEPT.units.delete(k); KEPT.n -= v.length; }
  return hits;
}
/* Each word's hits are kept for the next key ("lord" has 8,000), so many in all, and let go once the typing rests. A
   stage adds to its own tables, never to a hit. */
const KEPT_HITS = 50000;
const KEPT_MS = 30000;
/** @type {any} */ let LET_GO = 0;
/** What is kept of an index: each word's hits, `n` in all, and the words near a slip (nearSlip). */
const keptFor = (/** @type {any} */ ms, /** @type {any} */ twin) => ({ ms, twin, docs: ms ? ms.documentCount : 0, units: /** @type {Map<string, any[]>} */ (new Map()), near: /** @type {Map<string, any>} */ (new Map()), n: 0 });
let KEPT = keptFor(null, null);
function readUnit(/** @type {string} */ term, /** @type {any} */ opts, /** @type {boolean|undefined} */ keyword, /** @type {any} */ V) {
  const bm25 = keyword ? KEYWORD_BM25 : BM25_PARAMS;
  const body = msIndex.search(term, { ...opts, fields: ['text'], bm25 }) || [];
  // a verse's KJV wording beside its edition's: the search keeps the better reading
  if (V) kjvReading(V, body, term, opts, bm25, (id) => msIndex.getStoredFields(id));
  const title = msIndex.search(term, { ...opts, fields: ['title'], bm25 }) || [];
  if (!title.length) return body;
  const byId = new Map();
  for (let i = 0; i < body.length; i++) byId.set(body[i].id, body[i]);
  for (let i = 0; i < title.length; i++) {
    const t = title[i];
    const b = byId.get(t.id);
    if (!b) { body.push(t); continue; }
    b.score += t.score;
    for (let w = 0; w < t.terms.length; w++) if (b.terms.indexOf(t.terms[w]) < 0) b.terms.push(t.terms[w]);
  }
  return body;
}

/* EVERY VERSE IN ITS KJV WORDING TOO ("the earth was without form, and void" typed by a reader of another Bible): read
   wherever its own is read, each wording alone, and scored the better of the two, never their sum. TWIN_GAP stands between
   them in the token store. With the KJV as the reader's own there is no second wording (twinView).
   The reader's own comes first: a word a verse holds in the KJV alone counts as a form of the typed word does (FORM_WEIGHT),
   and a text holding the typed run in the words it shows leads one holding it in the KJV alone. */
/** @type {import('./kjv-twin.js').KjvTwin|null} the KJV wording the caches were read with (adoptTwin) */ let TWIN_READ = null;
/** @type {{ms: any, data: any, view: import('./kjv-twin.js').KjvView|null}|null} */ let TWIN_VIEW = null;
/** A text's tokens with its KJV wording after them (warm-read.js withKjvView), with the wording in use. */
function withKjv(/** @type {any} */ ms, /** @type {number|undefined} */ sid, /** @type {string[]} */ own) {
  return withKjvView(sid === undefined ? null : twinNow(), ms, sid, own);
}
/** The index's verses with their KJV wording; null with none (no file, a KJV reader's index). */
function twinNow() {
  if (!msIndex || !TWIN_READ) return null;
  if (!TWIN_VIEW || TWIN_VIEW.ms !== msIndex || TWIN_VIEW.data !== TWIN_READ) TWIN_VIEW = { ms: msIndex, data: TWIN_READ, view: twinView(TWIN_READ, msIndex) };
  return TWIN_VIEW.view;
}
/** The best of `read` over a text's wordings, each alone: a wide window would read the two as one text. */
function eachWording(/** @type {string[]} */ toks, /** @type {(t: string[]) => number} */ read) {
  if (toks.indexOf(TWIN_SEP) < 0) return read(toks);
  let best = 0;
  let a = 0;
  for (let i = 0; i <= toks.length; i++) {
    if (i === toks.length || toks[i] === TWIN_SEP) { if (i > a) best = Math.max(best, read(toks.slice(a, i))); a = i + 1; }
  }
  return best;
}
/** A store span's wordings: the runs between TWIN_GAP (the span itself for a text of one). */
function wordingsOf(/** @type {Uint32Array} */ t, /** @type {number|undefined} */ sep) {
  if (sep === undefined || t.indexOf(sep) < 0) return [t];
  const out = [];
  let a = 0;
  for (let i = 0; i <= t.length; i++) {
    if (i === t.length || t[i] === sep) { if (i > a) out.push(t.subarray(a, i)); a = i + 1; }
  }
  return out.length ? out : [t];
}

/** @typedef {{ get: (place: string) => string|undefined, has: (place: string) => boolean }} VerseIds  'bookId:c:v' -> the verse's doc id */
/** @type {VerseIds|null} this index's */ let VERSE_IDS = null;
/** Every verse of this index by its place, read once per index and held by chapters. @returns {VerseIds} */
function verseIds() {
  if (!VERSE_IDS) {
    /** @type {Map<string, string[]>} */ const chapters = new Map();
    const ids = msIndex._documentIds;
    /** @type {any} */ let last = {};
    /** @type {string[]} the last verse's chapter: they come a chapter at a time */ let ch = [];
    for (const [shortId, f] of msIndex._storedFields) {
      if (!f || f.kind !== 'verse') continue;
      if (f.bookId !== last.bookId || f.chapterNum !== last.chapterNum) {
        const key = (f.bookId === 'matthew-plain' ? 'matthew' : f.bookId) + ':' + f.chapterNum;
        ch = chapters.get(key) || [];
        chapters.set(key, ch);
      }
      last = f;
      // Matthew's plain chapter, not the Study Bible's restored text (both index it)
      if (f.bookId !== 'matthew' || !ch[f.verseNum]) ch[f.verseNum] = ids.get(shortId);
    }
    const get = (/** @type {string} */ place) => { const at = place.lastIndexOf(':'); return (chapters.get(place.slice(0, at)) || [])[Number(place.slice(at + 1))]; };
    VERSE_IDS = { get, has: (place) => !!get(place) };
  }
  return VERSE_IDS;
}

/* What a reference typed with words is checked against (ref-edge.js): the verses this index holds, a verse's words, and
   whether a word is the Bible's (the Study Bible's Matthew counts as the Volumes' text). Each is read once per index. */
/** @type {{ms: any, bible: Map<string, boolean>, words: Map<string, string[]>}|null} */ let REF_FACTS = null;
/** @returns {import('./ref-edge.js').RefFacts} */
function refFacts() {
  if (!REF_FACTS || REF_FACTS.ms !== msIndex) REF_FACTS = { ms: msIndex, bible: new Map(), words: new Map() };
  const { bible, words } = REF_FACTS;
  const inVerses = (/** @type {string} */ w) => {
    const data = msIndex._index && msIndex._index.get(w);
    if (!data) return false;
    for (const docs of data.values()) {
      for (const sid of docs.keys()) {
        const f = msIndex._storedFields.get(sid);
        if (f && f.kind === 'verse' && f.volumeId === 'bible') return true;
      }
    }
    return false;
  };
  // the KJV's form of a word the Bible holds is the Bible's ("believeth", "whosoever")
  const kjvForm = (/** @type {string} */ w) => modernForm(w) || (/^(?:wh[a-z]*|how)soever$/.test(w) ? w.replace('soever', 'ever') : null);
  /** A verse's words, by its doc id. @param {string} id */
  const wordsOf = (id) => {
    let t = words.get(id);
    if (!t) { const f = msIndex.getStoredFields(id); t = kjvEncode(String((f && f.text) || '')); words.set(id, t); }
    return t;
  };
  return {
    hasVerse: (book, c, v) => verseIds().has(book + ':' + c + ':' + v),
    textsHold: termExists,
    bibleHolds: (w) => {
      let held = bible.get(w);
      // (in its KJV wording too: "1 cor 13 charity"; and a word it has verses on: "1 thessalonians 4 rapture")
      if (held === undefined) { const f = kjvForm(w); held = inVerses(w) || (!!f && inVerses(f)) || !!(TWIN_READ && TWIN_READ.wordId.has(w)) || topicVerses(w).length > 0; bible.set(w, held); }
      return held;
    },
    verseWords: (book, c, v) => {
      const id = verseIds().get(book + ':' + c + ':' + v);
      return id ? wordsOf(id) : null;
    },
    // only the verses holding the run's rarest word can hold the run
    bibleHoldsRun: (run) => {
      const idx = msIndex._index;
      if (!run.length || !idx) return false;
      let fewest = null;
      let least = Infinity;
      for (const w of run) {
        const data = idx.get(w);
        if (!data) return false;
        let n = 0;
        for (const docs of data.values()) n += docs.size;
        if (n < least) { least = n; fewest = data; }
      }
      const ids = msIndex._documentIds;
      for (const docs of fewest.values()) {
        for (const sid of docs.keys()) {
          const f = msIndex._storedFields.get(sid);
          if (f && f.kind === 'verse' && f.volumeId === 'bible' && hasTokenRun(wordsOf(ids.get(sid)), run)) return true;
        }
      }
      return false;
    },
    // a unit's or a study chapter's whole title, not a part of one nor a heading inside a text (titles.js)
    namesTitle: (query) => {
      const ix = titlesNow();
      const at = ix && ix.byNorm.get(titleWords(query).join(' '));
      return !!at && at.some((/** @type {number} */ i) => ix.entries[i].kind === 'unit' || ix.entries[i].kind === 'chapter');
    },
  };
}
/* The KJV's wording loaded late, or set (setKjvTwin): what was read with the old one goes, and a search under way starts
   over at its next turn. */
function adoptTwin() {
  const t = kjvTwin();
  if (t === TWIN_READ) return;
  TWIN_READ = t;
  TWIN_VIEW = null;
  REF_FACTS = null;
  STORE = null;
  ORIGINALS = null;
  ORIGINALS_BUILD = null;
  ORIGINAL_DOCS = null;
  SHINGLES = null;
  CITED = null;
  LEMMA_CACHE.clear();
}
// a file loaded after the first searches is read in at the page's next idle moment
onKjvTwin(() => {
  if (typeof document !== 'undefined' && msIndex) onIdle(() => { warmOriginals().catch(() => {}); }, { timeout: 2000, fallbackDelay: 300 });
});
/** @type {Map<string, string>|null} unitKey -> doc id in this index: how a meaning hit (semantic.js) names its document */ let UNIT_IDS = null;
/** @type {ReturnType<typeof passageTable>|null} the Bible's sections over this index (passages.js) */ let PASSAGES = null;

/** A KJV verb's modern form the index holds: seeth -> sees, cometh -> comes, seest -> see, knowest -> know. */
function modernForm(/** @type {string} */ t) {
  const m = /^(.{2,})(eth|est)$/.exec(t);
  if (!m) return null;
  const cands = m[2] === 'eth' ? [m[1] + 'es', m[1] + 's'] : [m[1], m[1] + 'e'];
  for (const c of cands) if (c !== t && termExists(c)) return c;
  return null;
}

/** Is `term` a word of the index? (Its own map of them.) */
function termExists(term) {
  return !!msIndex && msIndex._index.has(term);
}

/** A word the text spells in parts ("abednego": Abed-Nego), as two to four indexed words of two letters or more, fewest
 *  first. @param {string} word @returns {string[]|null} */
function splitCompound(word) {
  if (word.length < 6) return null;
  /** @type {Map<number, string[]|null>} */
  const memo = new Map();
  const from = (/** @type {number} */ i, /** @type {number} */ partsLeft) => {
    if (i === word.length) return [];
    if (partsLeft === 0) return null;
    const key = i * 8 + partsLeft;
    if (memo.has(key)) return /** @type {string[]|null} */ (memo.get(key));
    let best = null;
    for (let j = word.length; j >= i + 2; j--) {
      const part = word.slice(i, j);
      if (j - i === word.length) continue;   // the whole word is not a split
      if (!termExists(part)) continue;
      const rest = from(j, partsLeft - 1);
      if (rest && (!best || rest.length + 1 < best.length)) best = [part].concat(rest);
    }
    memo.set(key, best);
    return best;
  };
  return from(0, 4);
}

/* A space left out ("the lordis my shepherd"): the two words, where some text says them with the ones typed beside them. */
/** The two words a word in no text is made of, as the texts say them next to the word typed before it or after it; `both`: next to
 *  both. @param {string} word @param {string[]|undefined} around  searchCorrected's @returns {{ two: string[], both: number, one: number }|null} */
function spaceLeftOut(word, around) {
  const S = storeNow(), id = (/** @type {string} */ w) => (S && S.ids.get(w)) ?? -1;
  const [, before, after] = (around || []).map(id);
  if (!S || !around || (before < 0 && after < 0)) return null;
  const all = [];
  for (let i = 1; i < word.length - 1; i++) {
    const two = [word.slice(0, i), word.slice(i)], [a, b] = two.map(id);
    if (a >= 0 && b >= 0 && (i > 1 || /[ai]/.test(two[0]))) all.push({ two, a, b, both: 0, one: 0 });
  }
  if (!all.length) return null;
  const T = S.toks;
  for (let k = 1; k < T.length; k++) for (const s of all) {
    if (T[k] !== s.b || T[k - 1] !== s.a) continue;
    const first = T[k - 2] === before, last = T[k + 1] === after;
    if (first && last) s.both++; else if (first || last) s.one++;
  }
  const best = all.sort((x, y) => y.both - x.both || y.one - x.one)[0];
  return best.both || best.one ? best : null;
}

/**
 * A word that found nothing as typed: one the text spells in parts (splitCompound), else the nearest indexed word
 * (near-word.js nearestWord), searched as if typed.
 * @param {string} term
 * @param {Object} opts  the unit's exact + prefix options
 * @param {boolean} [keyword]  searchUnit's
 * @param {(w: string) => boolean} [accept]  only the nearest word it accepts (no split): a word only its forms found
 * @param {string[]} [around]  the two words typed before it and the two after, as the index holds them ('' for none)
 * @param {boolean} [space]  whether it may be two words without their space
 * @returns {{ res: any[], to: string | null, real?: boolean, far?: string | null, stands?: boolean }}
 *   `to`: what was searched in its place, for the screen to say; null for a phrase's fuzzy retry. `real`: a real word no text
 *   holds, no slip: nothing found. `far`: nothing found, and the word two slips off that most texts hold, to offer.
 *   `stands`: the word stands beside one of them in some text.
 */
function searchCorrected(term, opts, keyword, accept, around, space = !accept) {
  const tokens = kjvEncode(term);
  if (tokens.length !== 1) return { res: searchUnit(term, { ...opts, fuzzy: FUZZY }, keyword), to: null };
  let word = tokens[0];
  const parts = splitCompound(word);
  // A little word of its own is a guess: "isreal" is Israel, not "is real". The nearest word goes first then.
  const stop = searchData().STOP_WORDS_TRIMMED;
  const weakSplit = !!parts && parts.some((w) => w.length <= 2 || (stop && stop.has(w)));
  const split = () => {
    if (!parts) return null;
    const res = searchUnit(parts.join(' '), { ...opts, prefix: false, combineWith: 'AND' }, keyword)
      .filter((h) => hasTokenRun(kjvEncode((h.text || '') + ' ' + (h.title || '')), parts));
    return res.length ? { res, to: parts.join(' ') } : null;
  };
  if (!weakSplit && !accept) { const s = split(); if (s) return s; }
  if (realWord(REAL_WORDS, word) !== null) return { res: [], to: null, real: true };
  // Two letters are a small word swapped or a word still being typed: every short word is near them.
  if (word.length < 3) {
    const turned = word.slice(1) + word.slice(0, 1);
    return turned !== word && termExists(turned) ? { res: searchUnit(turned, opts, keyword), to: turned } : { res: [], to: null };
  }
  const budget = slipBudget(word);
  const nearest = (/** @type {string} */ w) => { const near = nearSlip(w, opts, budget, around); return { docs: near.docs, beside: near.beside, best: nearestWord(w, near.docs, budget, accept, near.beside) }; };
  let { docs, beside, best } = nearest(word);
  // heard with an f, written with ph: "faroh" is no word's neighbor, and "farasees" was read as "foresees"
  if (word.includes('f')) {
    const ph = word.replace(/f/g, 'ph'), other = nearest(ph);
    if (other.best && (!best || slipCost(word, other.best) < slipCost(word, best))) { word = ph; ({ docs, beside, best } = other); }
  }
  const left = space ? spaceLeftOut(word, around) : null;
  if (left && (left.both || !best || !beside || !beside(best) || left.two.includes(best))) return { res: searchUnit(left.two.join(' '), { ...opts, prefix: false, combineWith: 'AND' }, keyword), to: left.two.join(' '), stands: true };
  // one slip from a word is that word, not two others run together ("pasover" is Passover, not "was over")
  if (best && (slipRank(word, best) < 4 || (!accept && sound(word) && sound(word) === sound(best)))) return { res: searchUnit(best, opts, keyword), to: best, stands: !!beside && beside(best) > 0 };
  const heard = accept ? null : heardAs(word, !best);
  if (heard) return { res: searchUnit(heard, opts, keyword), to: heard };
  /* A name the text splits, typed whole and a letter off ("abednigo"): two parts of three letters or more, one of them an
     indexed word and the other one slip from one. */
  if (word.length >= 7 && !accept) {
    for (let i = 3; i <= word.length - 3; i++) {
      const a = word.slice(0, i);
      const b = word.slice(i);
      /** The word itself when indexed, else its one-slip neighbours (nigo: nigh, nego, ...). */
      const near = (/** @type {string} */ w) => {
        if (termExists(w)) return [w];
        const out = [];
        for (const h of msIndex.search(w, { prefix: false, fuzzy: 1, combineWith: 'OR' }) || []) {
          for (const t of h.terms || []) if (t !== w && out.indexOf(t) < 0 && slipRank(w, t) < 4) out.push(t);
          if (out.length >= 8) break;
        }
        return out;
      };
      if (!termExists(a) && !termExists(b)) continue;
      for (const pa of near(a)) for (const pb of near(b)) {
        const run = [pa, pb];
        const res = searchUnit(run.join(' '), { ...opts, prefix: false, combineWith: 'AND' }, keyword)
          .filter((h) => hasTokenRun(kjvEncode((h.text || '') + ' ' + (h.title || '')), run));
        if (res.length) return { res, to: run.join(' ') };
      }
    }
  }
  if (best) return { res: searchUnit(best, opts, keyword), to: best, stands: !!beside && beside(best) > 0 };
  return (weakSplit && !accept && split()) || { res: [], to: null, far: nearestWord(word, docs, 2, (w) => w[0] === word[0]) };
}

/** @type {{ of: any, words: Map<string, string[]> }|null} this index's words by how they sound (near-word.js) */ let SOUNDS = null;
/** The consonants a name needs before one of them may be missing or wrong ("nebakanezzer", Nebuchadnezzar). */
const SOUND_LONG = 6;
/** The held word that sounds as this one does, the one spelled nearest first; null for none. `nearly`: or as one of its
    consonants less, where no word is near ("observant" is near observing, and no servant).
    @param {string} word @param {boolean} nearly */
function heardAs(word, nearly) {
  const s = sound(word);
  if (!s || typeof msIndex._index.keys !== 'function') return null;
  if (!SOUNDS || SOUNDS.of !== msIndex) {
    SOUNDS = { of: msIndex, words: new Map() };
    for (const w of msIndex._index.keys()) {
      if (!/^[a-z]+$/.test(w)) continue;
      const k = sound(w), ch = soundCh(w);
      for (const key of [k, ch && 'ch ' + ch]) if (key) SOUNDS.words.set(key, (SOUNDS.words.get(key) || []).concat(w));
    }
  }
  const bare = (/** @type {string} */ k) => k.replace(/\./g, '');
  let alike = (SOUNDS.words.get(s) || []).concat((word.includes('ch') && SOUNDS.words.get('ch ' + s)) || []);
  if (nearly && !alike.length && bare(s).length >= SOUND_LONG) for (const [k, words] of SOUNDS.words) if (k[2] !== ' ' && damerau(bare(k), bare(s), 1) <= 1) alike = alike.concat(words);
  let best = null;
  let bestFar = Infinity;
  for (const w of alike) {
    const most = Math.floor(Math.max(w.length, word.length) / 2);
    const far = damerau(word, w, most);
    if (w !== word && far <= most && (far < bestFar || (far === bestFar && docFreq(w) > docFreq(/** @type {any} */ (best))))) { best = w; bestFar = far; }
  }
  return best;
}

/** The words near a slip, each with its texts, and how they stand beside the words typed `around` it. Kept for the next key. */
function nearSlip(/** @type {string} */ word, /** @type {any} */ opts, /** @type {number} */ budget, /** @type {string[]|undefined} */ around) {
  const key = [word, budget, ...(around || [])].join('|');
  if (KEPT.ms === msIndex && KEPT.near.has(key)) return KEPT.near.get(key);
  /** @type {Record<string, number>} */ const docs = Object.create(null);
  for (const h of nearHits(word, opts, budget)) for (const t of h.terms || []) docs[t] = (docs[t] || 0) + 1;
  const near = { docs, beside: besideOf(docs, around) };
  if (KEPT.ms === msIndex && storeNow()) KEPT.near.set(key, near);
  return near;
}
/** Times enough to tell a word that fits there from one that does not; the commoner of two that do is not told ("the kyes of
    the kingdom" are the keys, though "the eyes of the" stands sixty times). */
const FITS = 5;
/** How well each word of `words` stands between the words typed `around` a slip, in the texts; undefined while their tokens
    are not read, or for a word alone. */
function besideOf(/** @type {Record<string, number>} */ words, /** @type {string[]|undefined} */ around) {
  const S = storeNow();
  const [first, before, after, last] = (around || []).map((w) => (S && S.ids.get(w)) ?? -1);
  if (!S || !around || (before < 0 && after < 0)) return undefined;
  const ids = Object.keys(words).filter((w) => S.ids.has(w)).slice(0, 255);
  const mark = new Uint8Array(S.words.length);
  ids.forEach((w, i) => { mark[/** @type {number} */ (S.ids.get(w))] = i + 1; });
  // one of them beside it, or both in a row: before it, after it
  const n = ids.map(() => [0, 0, 0, 0]);
  for (let k = 0; k < S.toks.length; k++) {
    const i = mark[S.toks[k]];
    if (!i) continue;
    if (S.toks[k - 1] === before) { n[i - 1][0]++; if (S.toks[k - 2] === first) n[i - 1][1]++; }
    if (S.toks[k + 1] === after) { n[i - 1][2]++; if (S.toks[k + 2] === last) n[i - 1][3]++; }
  }
  const fits = (/** @type {number} */ times) => Math.log(Math.min(times, FITS) + 1);
  // "holy goast": no text need say holy ghost, the readers do (search-words.json)
  const pairs = (/** @type {string} */ w) => [[around[1], w], [w, around[2]]].filter((p) => p.every((x) => x && !isStopTerm(x)));
  const said = (/** @type {string} */ w) => pairs(w).some((p) => readers().lines.includes(' ' + p.join(' ') + ' '));
  const worth = new Map(ids.map((w, i) => [w, said(w) ? 3 * fits(FITS) : fits(n[i][0]) + fits(n[i][2]) + 2 * (fits(n[i][1]) + fits(n[i][3]))]));
  return (/** @type {string} */ w) => worth.get(w) || 0;
}

/* A slip of a word only readers say ("yaweh", "apocolypse"): what is typed for the texts' own words, the names passages go
   by (search-words.json) and the topics' names (worth.js). */
/** @type {{ of: any, words: Record<string, number>, lines: string, names: Map<string, string[]>, stands: Map<string, string> }|null} */ let READERS = null;
/** The words; the names of several (" holy ghost | burning bush "), a space around each word; and each name by what is left of
    it without one word ("holy _"); and the letters' word an everyday one stands for, with the topic of its verses. */
function readers() {
  const D = searchData();
  if (!READERS || READERS.of !== D.SYNONYM_MAP) {
    const all = [D.SYNONYM_MAP, D.EVERYDAY || {}, D.NAMED_PASSAGE_INDEX || {}].flatMap((m) => Object.keys(m));
    READERS = { of: D.SYNONYM_MAP, words: Object.create(null), lines: ' ' + all.filter((w) => w.includes(' ')).join(' | ') + ' ', names: new Map(), stands: new Map() };
    for (const [to, about] of Object.values(D.EVERYDAY || {})) if (about && !READERS.stands.has(nameWords(to))) READERS.stands.set(nameWords(to), about);
    for (const name of new Set(all)) for (const [gap] of gaps(name)) READERS.names.set(gap, (READERS.names.get(gap) || []).concat(name));
    for (const w of all.concat(topicWords())) if (/^[a-z]{4,}$/.test(w)) READERS.words[w] = 1;
  }
  return READERS;
}
/** A line without each of its words in turn, and that word ("the" before it aside); none for a word alone. @param {string} line @returns {string[][]} */
function gaps(line) {
  const words = asName(line).replace(/^the /, '').split(' ');
  return words.length < 2 ? [] : words.map((w, i) => [words.map((x, k) => (k === i ? '_' : x)).join(' '), w]);
}
/* A name search knows, one slip off ("last super", "loins den"): a line no text says that is one slip from a name of
   search-words.json is that name. A last word that only begins the name's is still being typed. */
/** @param {string} line @returns {{ from: string, to: string }|null} */
function nameSlip(line) {
  const typed = gaps(line);
  let best = null;
  let least = 4;
  for (const [i, [gap, from]] of typed.entries()) {
    for (const name of readers().names.get(gap) || []) {
      const to = gaps(name)[i][1];
      if (to === from) return null;   // the name itself
      const cost = slipCost(from, to);
      if (slipRank(from, to) < 4 && cost < least && lemma(from) !== lemma(to) && !(i === typed.length - 1 && to.startsWith(from))) { best = { from, to }; least = cost; }
    }
  }
  return best;
}
/* A word heard for another ("false profits", "alter of incense"): a line no text says, that a text says with a word sounding
   the same (search-words.json `alike`), is that line; unless a title holds all of its words, or a text has the word as typed
   beside its neighbour. */
/** @param {string[]} run  the line's words, joined tokens @returns {{ from: string, to: string }|null} */
function heardSlip(run) {
  const own = run.filter((w) => !isStopTerm(w));
  const T = titlesNow();
  if (T && T.entries.some((/** @type {any} */ t) => own.every((w) => t.toks.has(w)))) return null;
  const said = (/** @type {string[]} */ r) => { const at = runHolders(r, 2); return !!at && at.size > 0; };
  for (const [i, from] of run.entries()) {
    let l = i - 1, r = i + 1;
    while (l >= 0 && isStopTerm(run[l])) l--;
    while (r < run.length && isStopTerm(run[r])) r++;
    for (const to of (searchData().ALIKE || {})[from] || []) {
      if (said(run.map((w, k) => (k === i ? to : w))) && !(l >= 0 && said(run.slice(l, i + 1))) && !(r < run.length && said(run.slice(i, r + 1)))) return { from, to };
    }
  }
  return null;
}
/** The reader's word this one is, or is a slip of; null for none. @param {string} word */
function readersWord(word) {
  if (readers().words[word]) return word;
  const budget = slipBudget(word);
  return nearestWord(word, readers().words, budget, (w) => budget < 2 || levenshtein(word, w, budget) <= budget);
}

/** How many slips a word of its length may hold (round(0.2 x length), at least one, at most maxFuzzy). */
const slipBudget = (/** @type {string} */ word) => Math.max(1, Math.min(MS_SEARCH_DEFAULTS.maxFuzzy, Math.round(word.length * FUZZY)));
/** The texts holding a word near `word`, each with the words it holds (`terms`). The reach is one wider than the budget: a
    swapped pair is one slip and two edits. */
const nearHits = (/** @type {string} */ word, /** @type {any} */ opts, /** @type {number} */ budget) =>
  msIndex.search(word, { ...opts, prefix: false, fuzzy: Math.min(budget + 1, MS_SEARCH_DEFAULTS.maxFuzzy) }) || [];

/** Two texts or more, and this many times what chance gives, must have a typed word near the near word when none has it in a
    row: "wheat and chafe" is chaff, "eat steak" is not speak. */
const NEAR_LIFT = 10;
/**
 * The held word a real word no text holds may be a slip of, for the screen to offer; null when there is none. The words typed
 * beside it say it best ("pontius pirate"), then the nearest slip, then the largest share of its texts; only near them
 * ("wheat and chafe") where that is no chance (NEAR_LIFT). Else the word the list names (near-word.js realWord).
 * @param {string} word
 * @param {string[]} before  the words typed before it, as the index tokenizes them
 * @param {string[]} after
 * @param {any} opts  the unit's exact + prefix options
 * @returns {string|null}
 */
function slipOf(word, before, after, opts) {
  const stop = searchData().STOP_WORDS_TRIMMED;
  const isStop = (/** @type {string} */ w) => !!stop && stop.has(w);
  /** @type {Map<string, {run: number, texts: number, all: number}>} */ const beside = new Map();
  if (before.length || after.length) {
    for (const h of nearHits(word, opts, slipBudget(word))) {
      const near = (h.terms || []).filter((/** @type {string} */ t) => !isStop(t) && mayBeSlip(word, t));
      const toks = near.length ? docTokens(h.id, h) : [];
      for (const t of near) {
        const run = standsBeside(toks, t, before, after, isStop);
        const b = beside.get(t) || { run: 0, texts: 0, all: 0 };
        beside.set(t, b);
        b.all++;
        if (run > b.run) { b.run = run; b.texts = 1; } else if (run && run === b.run) b.texts++;
      }
    }
  }
  const chance = [...new Set(before.concat(after))].reduce((n, w) => n + (isStop(w) ? 0 : docFreq(w)), 0) / (msIndex.documentCount || 1);
  const best = [...beside].filter(([, b]) => b.run > 1 || (b.texts > 1 && b.texts >= b.all * chance * NEAR_LIFT))
    .sort((x, y) => y[1].run - x[1].run || slipRank(word, x[0]) - slipRank(word, y[0]) || y[1].texts / y[1].all - x[1].texts / x[1].all || (x[0] < y[0] ? -1 : 1))[0];
  if (best) return best[0];
  const listed = realWord(REAL_WORDS, word);
  return listed && termExists(listed) ? listed : null;
}

/** Whether a typed word that only its forms found is `to` misspelt: one word each, `to` no form of the typed word
    (those were searched already) and of its family (their forms meet). */
function formMisspelt(/** @type {string[]} */ typed, /** @type {string|null} */ to) {
  if (!to || typed.length !== 1 || /\s/.test(to) || typed[0] === to) return false;
  const stop = (/** @type {string} */ w) => !!(searchData().STOP_WORDS_TRIMMED && searchData().STOP_WORDS_TRIMMED.has(w));
  const mine = wordForms(typed[0], stop);
  if (mine.indexOf(to) >= 0) return false;
  const fam = new Set(mine.concat(typed[0]));
  return wordForms(to, stop).some((f) => fam.has(f));
}

/** @type {any} */ let msIndex = null;

/* Every text's tokens as numbers, one array with each text's span, read with the originals at idle: a typed run is looked for in
   every text holding its rarest word (runHolders), not in the best-scored alone. A word with a possessive's "s" joined
   ("gods") is a number of its own and keeps its stem (STORE.base): "the name of the lord" holds in "the Lord's house". */
/**
 * @typedef {{ms: any, words: string[], ids: Map<string, number>, base: Int32Array, toks: Uint16Array|Uint32Array, from: Uint32Array, to: Uint32Array, sId: number}} TokenStore
 */
/** @type {TokenStore|null} */ let STORE = null;
/** A store being filled for `ms`, its verses with the KJV wording read in use (warm-read.js storeBuilder). */
const storeBuilder = (/** @type {any} */ ms) => storeBuilderFor(ms, twinNow());
/** The store of the index in use, when it is read; null while it is being read (a search reads the old way then). */
function storeNow() {
  return STORE && STORE.ms === msIndex ? STORE : null;
}
/** The store of the index in use, read in one pass if it is not read yet. */
function tokenStore() {
  if (!msIndex) return null;
  const S = storeNow();
  if (S) return S;
  const b = storeBuilder(msIndex);
  for (const [shortId, f] of msIndex._storedFields) b.add(shortId, f);
  STORE = b.done();
  return STORE;
}
/** A text's span in the store, by its doc id; null when the store or the text is not there. */
function storeSpan(/** @type {TokenStore|null} */ S, /** @type {string|undefined} */ id) {
  if (!S || id === undefined) return null;
  const sid = S.ms._idToShortId.get(id);
  return sid === undefined || sid >= S.from.length ? null : sid;
}
/* A text's tokens for the phrase ranking, a possessive's "s" joined (text and title), from the store where it holds them. */
/** @param {string} id @param {{ text?: string, title?: string }} doc */
function docTokens(id, doc) {
  const S = storeNow();
  const sid = storeSpan(S, id);
  if (S && sid !== null) {
    const out = [], sep = S.ids.get(TWIN_SEP);
    let gaps = 0;
    // (its own wording and the KJV's: a modern one is read as a line alone, kjv-twin.js)
    for (let k = S.from[sid]; k < S.to[sid] && (S.toks[k] !== sep || ++gaps <= TWIN_GAP.length); k++) out.push(S.words[S.toks[k]]);
    return out;
  }
  return joinApostropheS(withKjv(msIndex, msIndex && msIndex._idToShortId.get(id), kjvEncode((doc.text || '') + ' ' + (doc.title || ''))));
}
/** The numbers each typed token may be, in a row: the word, and the word joined from a possessive. null when one is in no text.
 *  @param {TokenStore} S @param {string[]} run  joined tokens (joinApostropheS) @returns {Array<[number, number]>|null} */
function runIds(S, run) {
  /** @type {Array<[number, number]>} */ const acc = [];
  for (const t of run) {
    const lit = S.ids.get(t);
    const jn = t.length > 1 && t[t.length - 1] === 's' ? S.ids.get(t.slice(0, -1) + "'s") : undefined;
    if (lit === undefined && jn === undefined) return null;
    acc.push([lit === undefined ? -1 : lit, jn === undefined ? -1 : jn]);
  }
  return acc;
}
/* A word the texts print with a hyphen, typed as one: the index has "nay-sayers" as naysayers too, a row of words is read by
   its parts. */
/** @type {Map<string, string[]|null>} */ const PARTS = new Map();
/** Of the texts that have a word, as many as are read for one that prints it so. */
const PARTS_READ = 200;
/** A name some text prints in two words ("En Dor"), typed as one. @param {string} w @returns {string[]|null} */
function nameInTwo(w) {
  const S = storeNow();
  for (let i = 2; S && i < w.length - 1; i++) {
    const two = [w.slice(0, i), w.slice(i)], at = two.every((x) => S.ids.has(x)) && runHolders(two, 2);
    const name = two.map((x) => x[0].toUpperCase() + x.slice(1)).join(' ');
    if (at && [...at.keys()].slice(0, PARTS_READ).some((id) => msIndex.getStoredFields(id).text.includes(name))) return two;
  }
  return null;
}
/** The words some text prints `w` by ("nay", "sayers"); null when none does. @param {string} w @returns {string[]|null} */
function partsOf(w) {
  const S = storeNow();
  if (!S || w.length < 4) return null;
  let parts = PARTS.get(w);
  if (parts === undefined) {
    parts = null;
    const whole = S.ids.get(w);
    let n = PARTS_READ;
    for (const docs of (msIndex._index.get(w) || new Map()).values()) {
      for (const sid of docs.keys()) {
        if (parts || !n--) break;
        if (whole !== undefined && S.toks.subarray(S.from[sid], S.to[sid]).includes(whole)) continue;
        const f = msIndex._storedFields.get(sid), is = (`${f.title || ''} ${f.text}`.match(HYPHENED) || []).find((/** @type {string} */ x) => kjvEncode(x.replace(/-/g, '')).join(' ') === w);
        if (is) parts = kjvEncode(is);
      }
      if (parts || n < 1) break;
    }
    if (!parts && !termExists(w)) parts = nameInTwo(w);   // (the King James's "Endor" is not how his own has it)
    PARTS.set(w, parts);
  }
  return parts;
}
/** A row of typed words with those words in their parts; the same row when it has none. @param {string[]} run */
const inParts = (run) => { const apart = run.flatMap((w) => partsOf(w) || [w]); return apart.length > run.length ? apart : run; };
/** A line as the texts print it: a word none of them writes as one is typed in its parts ("naysayers": nay sayers). Alone it is found whole, unless it is a name of two words ("endor").
 *  @param {string} query */
function asPrinted(query) {
  const S = storeNow(), toks = kjvEncode(query);
  if (!S || (toks.length < 2 && toks.every(termExists))) return query;
  return query.replace(/(?<![\p{L}'\u2019+-])\p{L}{4,}(?![\p{L}'\u2019-])/gu, (w) => { const t = kjvEncode(w), parts = t.length === 1 && !(S.ids.has(t[0]) && termExists(t[0])) ? partsOf(t[0]) : null; return parts ? parts.join(' ') : w; });
}
/** The typed words as the texts have them in a row: a word some of them print whole stays so when one of those says the line.
 *  @param {string[]} run  joined tokens @returns {string[]} */
function rowOf(run) {
  if (run.length > 1) run = run.flatMap((w) => (termExists(w) ? [w] : partsOf(w) || [w]));   // (his own Bible never prints "Endor")
  const S = storeNow(), apart = run.length > 1 ? inParts(run) : run;
  if (!S || apart === run) return run;
  const said = (/** @type {string[]} */ r) => { const at = runHolders(r, 2); return !at || at.size > 0; };
  return runIds(S, run) && (said(run) || !said(apart)) ? run : apart;
}
/** Where the run (runIds) first starts in a text's tokens, as an index into them; -1 when it does not. */
function storeRunAt(/** @type {TokenStore} */ S, /** @type {number} */ sid, /** @type {Array<[number, number]>} */ acc) {
  const T = S.toks;
  const a = S.from[sid];
  const n = acc.length;
  if (!n) return 0;
  const [f0, f1] = acc[0], sep = S.ids.get(TWIN_SEP);
  let gaps = 0;
  for (let i = a; i + n <= S.to[sid]; i++) {
    const t = T[i];
    if (t === sep && ++gaps > TWIN_GAP.length && n < RUN_MIN) break;   // (two words are no line of a modern wording)
    if (t !== f0 && t !== f1) continue;
    let j = 1;
    while (j < n && (T[i + j] === acc[j][0] || T[i + j] === acc[j][1])) j++;
    if (j === n) return i - a;
  }
  return -1;
}
/**
 * Where a run of words as kjvEncode reads them first starts in a text's tokens, the store's joined words read as their two
 * ("god's" as god, s); -1 when it does not. The quoted phrase's and the +/- words' test.
 * `own`: in the words the text shows alone, a verse's KJV wording not read (a -word's test).
 * @param {TokenStore} S @param {number} sid @param {number[]} r  the run's numbers (-1: a word in no text)
 * @param {boolean} [own]
 */
function storeWordsAt(S, sid, r, own = false) {
  const n = r.length;
  if (!n) return 0;
  const T = S.toks;
  const B = S.base;
  let b = S.to[sid];
  if (own) b = ownEnd(S, sid);
  for (let i = S.from[sid]; i < b; i++) {
    // a run may start on a joined word's "s" (o = 1) as well as on its word
    for (let o = 0; o < (B[T[i]] >= 0 ? 2 : 1); o++) {
      let k = i;
      let ko = o;
      let j = 0;
      while (j < n && k < b) {
        const t = T[k];
        const bt = B[t];
        if ((bt < 0 ? t : ko === 0 ? bt : S.sId) !== r[j]) break;
        j++;
        if (bt >= 0 && ko === 0) ko = 1;
        else { k++; ko = 0; }
      }
      if (j === n) return i - S.from[sid];
    }
  }
  return -1;
}
/** Where a text's own wording ends in its store span, before its KJV wording. */
function ownEnd(/** @type {TokenStore} */ S, /** @type {number} */ sid) {
  const b = S.to[sid];
  const sep = S.ids.get(TWIN_SEP);
  if (sep === undefined) return b;
  for (let i = S.from[sid]; i < b; i++) if (S.toks[i] === sep) return i;
  return b;
}
/**
 * The same test on a text's tokens read anew (not in the store yet): the phrase and the + words in either wording, a - word
 * in the words the text shows alone. `own`: its own tokens (with its heading and ref); `kjv`: its KJV wording's (TWIN_GAP
 * first), empty for a text of one wording.
 * @param {string[]} own @param {string[]} kjv @param {string[]|null} phrase @param {string[][]} must @param {string[][]} mustNot
 */
export function wordsHeld(own, kjv, phrase, must, mustNot) {
  const all = kjv.length ? own.concat(kjv) : own;
  if (phrase && !hasTokenRun(all, phrase)) return false;
  if (must.length && !must.every((run) => hasTokenRun(all, run))) return false;
  return !mustNot.some((run) => hasTokenRun(own, run));
}
/** The most texts a run is looked for in. */
const RUN_HOLDERS = 5000;
/** A run of this many typed tokens or more is looked for in every text holding it (runHolders), and landed on. */
const RUN_MIN = 3;
/**
 * The texts holding the typed run in a row, wherever they rank: id -> the token index where it starts. Read in every text
 * that has the run's rarest word; null when more than RUN_HOLDERS do (the phrase ranking's 500 best are read then), or with
 * no store yet.
 * @param {string[]} run  joined tokens @param {number} [least]
 * @returns {Map<string, number>|null}
 */
function runHolders(run, least = RUN_MIN) {
  const S = storeNow();
  if (!S || run.length < least) return null;
  const acc = runIds(S, run);
  /** @type {Map<string, number>} */ const out = new Map();
  if (!acc) return out;
  // the anchor: the word fewest texts hold, in either wording of a verse. The bound is the index's own count: the KJV's
    // wording widens the texts a run is read in, never turns a run away.
  const V = twinNow();
  const count = (/** @type {number} */ j, /** @type {boolean} */ kjv) => {
    const t = run[j];
    const one = (/** @type {string} */ x) => docFreq(x) + (kjv && V ? twinOnly(V, x) : 0);
    return (acc[j][0] >= 0 ? one(t) : 0) + (acc[j][1] >= 0 ? one(t.slice(0, -1)) : 0);
  };
  let best = -1;
  let bestN = Infinity;
  let ownN = Infinity;
  for (let j = 0; j < run.length; j++) {
    const own = count(j, false);
    if (own && own < ownN) ownN = own;
    const n = V ? count(j, true) : own;
    if (n && n < bestN) { bestN = n; best = j; }
  }
  if (best < 0 || Math.min(ownN, bestN) > RUN_HOLDERS) return null;
  /** @type {Set<number>} */ const sids = new Set();
  const holding = (/** @type {string} */ term) => {
    const data = msIndex._index.get(term);
    if (data) for (const docs of data.values()) for (const sid of docs.keys()) sids.add(sid);
    if (V) twinHolders(V, term, (sid) => sids.add(sid));
  };
  if (acc[best][0] >= 0) holding(run[best]);
  if (acc[best][1] >= 0) holding(run[best].slice(0, -1));
  for (const sid of sids) {
    if (sid >= S.from.length) continue;
    const at = storeRunAt(S, sid, acc);
    if (at >= 0) out.set(S.ms._documentIds.get(sid), at);
  }
  return out;
}
/**
 * Whether some text holds every one of `words`, each as typed or in a form of it, within `width` tokens and in the order given,
 * the texts in `mine` (doc ids) aside; null with no store yet. In another order it is another sentence ("made to endure was
 * spun" is no quote of "spun to endure").
 * @param {string[]} words  distinct content words (joined tokens), in the typed order
 * @param {number} width
 * @param {Set<string>} mine
 * @returns {boolean|null}
 */
function holdsTogether(words, width, mine) {
  const S = storeNow();
  const n = words.length;
  if (!S || !n || n > 30) return null;
  const stop = searchData().STOP_WORDS_TRIMMED;
  const isStop = (/** @type {string} */ w) => !!stop && stop.has(w);
  const tree = msIndex._index;
  /** @type {Uint32Array} each store word's typed words, a bit each */
  const flag = new Uint32Array(S.words.length);
  let anchor = 0;
  let anchorN = Infinity;
  /** @type {string[]} */ let anchorForms = [];
  for (let j = 0; j < n; j++) {
    const w = words[j];
    const forms = new Set([w]);
    for (const f of wordForms(w, isStop)) forms.add(f);
    if (typeof tree.atPrefix === 'function' && w.length >= 3) {
      const l = lemma(w);
      for (const k of tree.atPrefix(w).keys()) if (lemma(k) === l) forms.add(k);
    }
    let df = 0;
    for (const f of forms) {
      for (const key of [f, f + "'s", f.length > 1 && f[f.length - 1] === 's' ? f.slice(0, -1) + "'s" : '']) {
        const id = key ? S.ids.get(key) : undefined;
        if (id !== undefined) flag[id] |= 1 << j;
      }
      df += docFreq(f);
    }
    if (!df) return false;
    if (df < anchorN) { anchorN = df; anchor = j; anchorForms = [...forms]; }
  }
  const all = (1 << n) - 1;
  const bit = 1 << anchor;
  /** @type {Set<number>} */ const sids = new Set();
  for (const f of anchorForms) {
    const data = tree.get(f);
    if (data) for (const docs of data.values()) for (const sid of docs.keys()) sids.add(sid);
  }
  const T = S.toks;
  for (const sid of sids) {
    if (sid >= S.from.length || mine.has(S.ms._documentIds.get(sid))) continue;
    const a = S.from[sid];
    const b = S.to[sid];
    for (let i = a; i < b; i++) {
      if (!(flag[T[i]] & bit)) continue;
      // the stretches of `width` holding this anchor word
      const lo = Math.max(a, i - width + 1);
      const hi = Math.min(b, i + width);
      let m = 0;
      for (let k = lo; k < hi; k++) m |= flag[T[k]];
      if (m !== all) continue;
      // ...and in one of them, the words in the order typed
      for (let s = lo; s <= i; s++) {
        let q = 0;
        for (let k = s; k < Math.min(hi, s + width) && q < n; k++) if (flag[T[k]] & (1 << q)) q++;
        if (q === n) return true;
      }
    }
  }
  return false;
}
/** Typed tokens from which a text holding them all in a row leads every text that does not. */
const RUN_LEAD_MIN = 3;
/** A part of a title typed lifts its text to this share of the first text holding the typed run, at most. */
const PART_UNDER_RUN = 0.99;
/** Where in `text` its joined token `at` starts; -1 past the text's own tokens (the title's). */
function tokenPlace(/** @type {string} */ text, /** @type {number} */ at) {
  const { tokens, starts } = kjvEncodeAt(text);
  let k = -1;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === 's' && k >= 0) continue;
    if (++k === at) return starts[i];
  }
  return -1;
}
/* A title's words, read once. A study chapter is titled "Study — Chapter" and typed by the chapter's alone ("The Unleavened
   Loaves"): that part is a title of its own. Keyed by the title, emptied with the index. */
/** @type {Map<string, {all: string[], own: string[]|null}>} */
const TITLE_TOKS = new Map();
/** @param {{title?: string, kind?: string}} d */
function titleToks(d) {
  const title = d.title || '';
  const study = d.kind === 'bible-study';
  const key = study ? 'study|' + title : title;
  let t = TITLE_TOKS.get(key);
  if (!t) {
    const cut = study ? title.lastIndexOf(' — ') : -1;
    const own = cut >= 0 ? kjvEncode(title.slice(cut + 3)) : null;
    t = { all: kjvEncode(title), own: own && own.length ? own : null };
    TITLE_TOKS.set(key, t);
  }
  return t;
}
/* Every title and Answers heading, scored on its own (titles.js); made once per index. */
/** @typedef {{ ms: any, answers: any[]|null, words: any }} TitlesFrom  what the titles are read from: the index, the Answers entries, the word file's list */
/** @type {(TitlesFrom & { ix: any })|null} */ let TITLES = null;
/** Titles scored per query: a name's reprints and a numbered series are admitted together. */
const TITLE_HITS = 12;
/** @returns {TitlesFrom} */
const titlesFrom = () => { const A = /** @type {any} */ (globalThis).ANSWERS; return { ms: msIndex, answers: Array.isArray(A) ? A : null, words: searchData().TITLE_WORDS }; };
const titlesHeld = (/** @type {TitlesFrom} */ f) => !!TITLES && TITLES.ms === f.ms && TITLES.answers === f.answers && TITLES.words === f.words;
/** The title index of the index in use, built if it is not (null where it cannot be). */
function titlesNow() {
  if (!msIndex) return null;
  const from = titlesFrom();
  if (!titlesHeld(from)) {
    let ix = null;
    try { ix = buildTitles(titledDocs(), { answers: from.answers || [] }); } catch { ix = null; }
    TITLES = { ...from, ix };
  }
  return /** @type {any} */ (TITLES).ix;
}
/** The same ahead of a search, a share of each frame; a search that comes first builds it at once. */
async function warmTitles(/** @type {any} */ ms) {
  await readerWords();
  const from = titlesFrom();
  const wanted = () => msIndex === ms && !titlesHeld(from);
  if (!wanted()) return;
  let ix = null;
  try { ix = await inShares(titleSteps(titledDocs(), { answers: from.answers || [] }), wanted); } catch { ix = null; }
  if (wanted()) TITLES = { ...from, ix };
}
/** The texts of the index in use that have a title, as titles.js reads them. */
function titledDocs() {
  const ids = msIndex._documentIds;
  const docs = [];
  for (const [sid, f] of msIndex._storedFields) {
    if (!f || f.kind === 'verse' || !f.title) continue;
    docs.push({ id: ids.get(sid), kind: f.kind, title: f.title, volumeId: f.volumeId, letterId: f.letterId, studyChapterId: f.studyChapterId, chapterNum: f.chapterNum, text: f.text || '' });
  }
  return docs;
}
/** Kinds an Answers heading's original may be: the prose it labels (a verse is no heading's text). */
const HEADING_ORIGINALS = new Set(['letter', 'wtlb', 'blessed', 'holy-day', 'bible-study']);
/** The phrase ranking reads at most this many of the best-scored texts. */
const PHRASE_CANDIDATES = 500;

/** How much less of the query an original's passage may hold and still come before an Answers topic. */
const REPRINT_COST = 0.05;
/** @type {Map<string, string[]>} doc id -> its tokens' lemmas, a few hundred texts, oldest out first */
const LEMMA_CACHE = new Map();
/** How many texts hold `term` (the index's own term data). */
function docFreq(term) {
  const data = msIndex && msIndex._index && msIndex._index.get(term);
  if (!data) return 0;
  let n = 0;
  for (const docs of data.values()) if (docs.size > n) n = docs.size;
  return n;
}

/* WHERE IT LANDS, BY MEANING. A text the words found opens where the typed words sit thickest. For a passage described they
   can sit in the wrong place ("everyone struggling and burdened come to me for rest"), so the first results open on the
   passage the model matched, when it means the query clearly more nearly than the one holding the excerpt (LAND_MARGIN), and
   there on the sentence holding most of the typed words. */
const LAND_REACH = 3;
const LAND_MARGIN = 0.04;
/** The sentences of a matched passage read for the one the typed words point at. */
const LAND_SENTENCES = 3;
/** A comma or a word taken from the lines above moves a passage this far at most. */
const LAND_NUDGE = 16;
/** What stands before a passage: the pack cuts at sentences, and at an Answers excerpt's heading (tools/semantic-units.mjs). */
const PASSAGE_OPENS = /(?:[.!?;\u2726\]]["\u201d\u2019)]*|Ears to Hear)\s*$/;
/**
 * The start of the sentence, among a passage's first LAND_SENTENCES, holding most of the typed words, each by how rare it is;
 * the first of equals, and the passage's own start when none holds one. A place inside a sentence is one the text has moved
 * from since the pack was made: the sentences around it are read, as far as a passage goes.
 * @param {string} text
 * @param {number} start  the passage's start
 * @param {Map<string, number>} words  the typed content words, as lemmas, and what each weighs
 * @param {boolean} [packs]  the place is the pack's own (an original's line may open anywhere)
 * @param {number} [share]  a sentence before the fullest that holds this much of what it does, and a word it lacks: a line of two sentences
 */
export function sentenceAt(text, start, words, packs = false, share = 1) {
  const read = (/** @type {number} */ from) => sentenceSpans(text.slice(from, start + MEANING_SPAN))
    .map((sp) => ({ at: from + sp.start + (sp.text.length - sp.text.trimStart().length), text: sp.text }));
  let spans = null;
  if (packs && start > 0 && !PASSAGE_OPENS.test(text.slice(Math.max(0, start - 20), start))) {
    const from = Math.max(0, start - MEANING_SPAN);
    const around = read(from).slice(from ? 1 : 0);
    if (around.length) {
      const near = around.reduce((a, b) => (Math.abs(b.at - start) < Math.abs(a.at - start) ? b : a)).at;
      // (a few letters off, it is that sentence still)
      if (Math.abs(near - start) > LAND_NUDGE) spans = around;
      start = near;
    }
  }
  const near = spans || read(start).slice(0, LAND_SENTENCES), says = near.map((sp) => [...new Set(kjvEncode(sp.text).map(lemma))].filter((l) => words.has(l)));
  const held = says.map((s) => s.reduce((n, l) => n + (words.get(l) || 0), 0)), most = Math.max(0, ...held), full = held.indexOf(most);
  return most ? near[held.findIndex((n, i) => i === full || (n >= most * share && says[i].some((l) => !says[full].includes(l))))].at : start;
}
/** The typed words that say something, as lemmas, and what each weighs: how rare it is. @param {string[]} terms */
const landWords = (terms) => new Map(terms.flatMap((t) => kjvEncode(t)).filter((w) => !isStopTerm(w)).map((w) => [lemma(w), Math.log(1 + (msIndex.documentCount || 1) / (docFreq(w) + 1))]));
/** Where a line remembered opens, its first word met at `start`: not in a sentence before it that says one of its words, and
 *  not in its second sentence when it is of two. @param {string} text @param {number} start @param {string[]} terms */
const lineAt = (text, start, terms) => sentenceAt(text, start, landWords(terms), false, 0.5);
/**
 * @param {Array<{doc:any, placeStart?:number, terms?:string[]}>} out
 * @param {Map<any, string>} idOf
 * @param {Array<{id:string, start:number, passages: () => Array<[number, number]>}>} sem
 * @param {string[]} terms
 * @param {Set<any>} [stand]  the entries that open where a title says, or on the words typed: their landing stands
 */
function meaningLanding(out, idOf, sem, terms, stand) {
  const byId = new Map(sem.map((s) => [s.id, s]));
  for (const e of out.slice(0, LAND_REACH)) {
    if (e.doc.kind === 'verse' || typeof e.placeStart === 'number' || !e.doc.text) continue;
    const s = byId.get(idOf.get(e) || '');
    if (!s || s.start < 0) continue;
    const ex = terms.length ? matchExcerpt(e.doc.text, terms, undefined, e.terms) : '';
    const at = ex ? e.doc.text.indexOf(ex) : -1;
    if (at < 0) continue;
    const ps = s.passages();
    let lex = null;
    for (const pp of ps) if (pp[0] <= at) lex = pp;
    const bestScore = Math.max(...ps.map((pp) => pp[1]));
    if (lex && bestScore - lex[1] > LAND_MARGIN && s.start !== lex[0]) e.placeStart = s.start;
  }
  // Every text opened on a matched passage, on its sentence the words point at, but not one its title named: that opens on it.
  const words = landWords(terms);
  if (!words.size) return;
  for (const e of out) {
    if (stand && stand.has(e)) continue;
    if (typeof e.placeStart === 'number' && e.placeStart >= 0 && e.doc.text) e.placeStart = sentenceAt(e.doc.text, e.placeStart, words, (byId.get(idOf.get(e) || '') || { start: -1 }).start === e.placeStart);
  }
}

/** unitKey -> this index's doc id: how a meaning hit (semantic.js) names its document. */
function unitId(/** @type {string} */ key) {
  if (!UNIT_IDS) {
    UNIT_IDS = new Map();
    const ids = msIndex._documentIds;
    for (const [shortId, f] of msIndex._storedFields) {
      const k = docUnitKey(f);
      if (k && !UNIT_IDS.has(k)) UNIT_IDS.set(k, ids.get(shortId));
    }
  }
  return UNIT_IDS.get(key);
}

/** The Bible's sections over the index in use, read once an index. */
function passagesNow() {
  if (!PASSAGES && msIndex && typeof BOOKS !== 'undefined' && BOOKS) PASSAGES = passageTable(msIndex, BOOKS);
  return PASSAGES;
}

/** The Bible story the search asks for, found whole (passages.js): null under the Volumes, a collection, or a quoted phrase. */
function passageFor(/** @type {any} */ ctx, /** @type {string} */ corpus) {
  const T = corpus === 'volumes' || ctx.scopeVolumeId || ctx.p.phrase || ctx.navAlso ? null : passagesNow();
  if (!T) return null;
  const own = ctx.story && toldIn(msIndex, T, (b, c, v) => inPassage(ctx.story, b, c, v), ctx.filtered);
  if (own) return own;
  const verse = ctx.out.find((/** @type {any} */ e) => e.doc.kind === 'verse');
  const together = !!verse && (verse.close === true || (ctx.nearOf[ctx.idOf.get(verse) || ''] || 0) >= NEAR_PHRASE_MIN);
  return bestPassage(msIndex, T, ctx.units, { isStop: isStopTerm, meant: ctx.sem, together, story: !!ctx.options._story, bookId: ctx.scopeBookId, subject: !!ctx.options._said || !!subjectOf(ctx.wanted) || unsaid(ctx) });
}

/** How much text from a matched passage's start names its original (a unit is three sentences). */
const MEANING_SPAN = 400;
/** Runs it must share with an original to be its reprint: no typed word vouches for the passage, and 2 or 3 moved a stray
    letter up. */
const MEANING_VOTES = 4;


/* THE ORIGINAL BEFORE ITS REPRINT. Answers, Holy Days and the studies reprint letters, Words To Live By and verses word for
   word, and a long topic holds every word of most queries. Every sentence of an original text is keyed by its words; a
   reprint near the top whose matched sentence is one of them gives its place to that original (ORIGINAL_TIER). */
/** Reprints read for an original: the first this many results. */
const ORIGINAL_REACH = 10;
/** How far below an Answers topic a study or Holy Days text that holds the query as well is looked for. */
const STUDY_REACH = 3;
/** Named titles read for one the query names more nearly than the first's, and by how much more. */
const TITLE_REACH = 5;
const TITLE_NEARER = 0.2;
/** A text the query names guards against a title typed with one word wrong when its title holds this share of the typed
    content words' weight (titles.js titleShare): an opening and small words shared name nothing. */
const SWAP_NAMED_SHARE = 0.6;
/** How far down a title typed whole is looked for, to lead. */
const TITLE_ORDER_REACH = 30;
/** A verse first that holds this many typed words in a row keeps its place over a title typed whole. */
const VERSE_RUN_HELD = 4;
/** Typed words, at least, for a stretch holding all of them but one to be read as a quote over a title remembered loosely. */
const QUOTE_NEAR_MIN = 5;
/** Typed words, at least, for a title's every word in another order to be the title typed whole. */
const TITLE_REORDER_MIN = 3;
/* A quote remembered with its slips: align.js's knobs, read in search() below. */
/** setAlign(false) turns it off. */
let ALIGN_ON = true;
/** @param {boolean} on */
function setAlign(on) { ALIGN_ON = !!on; }
/* Word pairs a reader trades when quoting from memory (creator for maker, tread for walk), each a share of a typed word's
   weight the alignment gives a text that says its partner; never a query term. WordNet's, kept to the corpus
   (search-lexicon.json, tools/build-wordnet-lex.mjs), fetched beside the index (setAlignLexiconSource); one that does not
   load is asked for again at the next build. */
/** @type {Array<import('./lexicon.js').Lexicon>|null} the lexicons align.js credits; null, none */
let ALIGN_LEXICON = null;
const LEXICON = dataFile((j, live) => {
  if (typeof j.lexicon !== 'string' || !j.lexicon) throw new Error('no lexicon in it');
  return inShares(lexiconSteps(j.lexicon), live).then((lex) => { if (lex && live()) { ALIGN_LEXICON = [lex]; REAL_WORDS = j.words || ''; } });
}, true);
/* The English words no text holds ("york" and "pork" are not "work"): the lexicon file's `words` (tools/build-real-words.mjs;
   near-word.js realWord). One is never searched as another word; the page says no text holds it (stage-typo.js) and names
   the word it may be a slip of (slipOf). */
let REAL_WORDS = '';
/**
 * Set the lexicons directly (null: none); the file is no longer read then.
 * @param {Array<import('./lexicon.js').Lexicon>|import('./lexicon.js').Lexicon|null} lex
 * @param {string} [words]  the file's real words (REAL_WORDS)
 */
function setAlignLexicon(lex, words) {
  ALIGN_LEXICON = !lex ? null : Array.isArray(lex) ? lex : [lex];
  REAL_WORDS = words || '';
  LEXICON.source(null);
}
/** Name the lexicon file, fetched on the next build or text search; null: none. @param {string|null} url */
function setAlignLexiconSource(url) {
  LEXICON.source(url);
  ALIGN_LEXICON = null;
  REAL_WORDS = '';
}
/** Typed words, one of them a content word, that read as a quote when held in a row. */
const SMALL_RUN_MIN = 4;
/** Who reprints whom: a text yields only to an original of a lower tier. */
const ORIGINAL_TIER = { verse: 0, letter: 0, wtlb: 1, blessed: 1, 'holy-day': 2, 'bible-study': 3, answers: 4 };
/** @typedef {import('./warm-read.js').Keys} Keys  a Map, or what the worker packed (warm-read.js packedKeys) */
/** @type {Keys|null} a sentence's keyNumber -> the originals holding it */ let ORIGINALS = null;
/** @type {import('./warm-read.js').Docs|null} original doc id -> its stored fields */ let ORIGINAL_DOCS = null;
/* ...and the Father's, in a verse: the editions print "The LORD is my shepherd" for a reader's "yahuwah is my shepherd". */
const RESTORED_FATHER = /^(?:yahuwah|yahweh|yhwh|jehovah|yahuah)$/;
/* ...and the Anointed's ("the love of mashiach"). */
const RESTORED_ANOINTED = /^(?:hamashiach|mashiach)$/;
const namesAsVersePrints = (/** @type {string} */ t) => {
  // a Spanish edition's ("senor": RVR prints "Jehová", search-data.js NAMES_PRINTED, i18n-text-n2)
  const printed = searchData().NAMES_PRINTED;
  if (printed && printed[t]) return printed[t];
  const n = restoredNameOf(t);
  return RESTORED_FATHER.test(n) ? 'lord' : RESTORED_ANOINTED.test(n) ? 'christ' : nameAsPrinted(n);
};
/* His names, restored or printed, are one name: the editions print "Jesus", "Christ", "LORD", the Volumes "YahuShua",
   "HaMashiach", "YAHUWAH". A typed name is searched as each of its other forms too, at full weight under its own word.
   "lord" and "god" reach no restored form: nearly every text has them. */
const NAME_FORMS = Object.assign(Object.create(null), {
  yahushua: ['jesus'], yeshua: ['yahushua', 'jesus'], yahshua: ['yahushua', 'jesus'], yahusha: ['yahushua', 'jesus'],
  jesus: ['yahushua'],
  hamashiach: ['christ', 'mashiach'], mashiach: ['hamashiach', 'christ'], christ: ['hamashiach', 'mashiach'],
  yahuwah: ['lord', 'god'], yahweh: ['yahuwah', 'lord', 'god'], yhwh: ['yahuwah', 'lord', 'god'],
  jehovah: ['yahuwah', 'lord', 'god'], yahuah: ['yahuwah', 'lord', 'god'],
});
/** One form for each of His names ("jesus" and "yeshua" are yahushua, "christ" hamashiach, "jehovah" yahuwah; "lord" and
    "god" stay), for a title read against the typed words. */
function oneName(/** @type {string} */ t) {
  const n = restoredNameOf(t);
  const f = NAME_FORMS[n];
  if (!f) return t;
  return RESTORED_FATHER.test(n) ? 'yahuwah' : n === 'christ' || RESTORED_ANOINTED.test(n) ? 'hamashiach' : 'yahushua';
}
/* The Reina-Valera prints "Jehová" where newer Spanish Bibles print "el Señor": a reader's "el Señor es mi pastor" is Psalm
   23:1 in a row only without its "el". In a Spanish edition the run drops an article before such a name (search-data.js
   NAMES_PRINTED, NAME_ARTICLES); the units still search every word typed. */
function bareNames(/** @type {string} */ q) {
  const D = searchData();
  const printed = D.NAMES_PRINTED;
  const articles = D.NAME_ARTICLES;
  if (!printed || !articles || !articles.length) return q;
  const words = String(q).split(/\s+/);
  const key = (/** @type {string} */ w) => kjvEncode(w).join(' ');
  const out = words.filter((w, i) => !(articles.includes(key(w)) && i + 1 < words.length && printed[key(words[i + 1])]));
  return out.length === words.length ? q : out.join(' ');
}
/** @type {WeakMap<object, Record<string, string[]>>} */ const NAME_FORMS_WITH = new WeakMap();
/** His names as the edition searched also names them (Spanish: "senor" is "jehova"). */
function nameForms() {
  const more = searchData().NAME_FORMS;
  if (!more) return NAME_FORMS;
  let all = NAME_FORMS_WITH.get(more);
  if (!all) NAME_FORMS_WITH.set(more, all = Object.assign(Object.create(null), NAME_FORMS, more));
  return all;
}
/** His other names a typed name is also searched as, for a card's why line (snippet.js whyMatched). */
function hisNames(/** @type {string} */ t) {
  return NAME_FORMS[restoredNameOf(String(t || '').toLowerCase())] || [];
}
/** A restored name typed as a possessive without its apostrophe ("yahuwahs") → the name; else the word. */
function restoredNameOf(/** @type {string} */ t) {
  if (t.length > 4 && t.endsWith('s') && !NAME_FORMS[t]) {
    const n = t.slice(0, -1);
    if (n !== 'jesus' && n !== 'christ' && NAME_FORMS[n]) return n;
  }
  return t;
}
/** @type {Keys|null} a run's hash -> the originals holding it */ let SHINGLES = null;
/** The doc ids of the originals under a key of either. @returns {string[]} */
const textsUnder = (/** @type {Keys|null} */ M, /** @type {number} */ key) => Array.from((M && M.get(key)) || [], (sid) => msIndex._documentIds.get(sid));
/** The originals, read in one pass if they are not read yet (node; a search that raced a swap). */
function originals() {
  if (ORIGINALS) return ORIGINALS;
  const O = new Map();
  const S = new Map();
  const D = new Map();
  const ids = msIndex._documentIds;
  const V = twinNow();
  for (const [shortId, f] of msIndex._storedFields) addOriginal(O, S, D, ids.get(shortId), f, V, shortId);
  ORIGINAL_DOCS = D;
  SHINGLES = S;
  ORIGINALS = O;
  return O;
}
/* The originals are read a slice at a time from an idle moment after the index swaps in (in one piece the page froze under
   the typing), and a search that comes first waits for them. They take effect whole: CITED must not be built from a half.
   Node reads them in one pass. */
/** How long a sliced read or ranking holds the page before it gives it a turn. */
const SLICE_MS = 8;
/** @type {{ms: any, done: Promise<void>}|null} the read under way and the index it reads */ let ORIGINALS_BUILD = null;
/** Give the page a turn: scheduler.yield where the browser has it, else a timer. */
function yieldToPage() {
  const s = /** @type {any} */ (globalThis).scheduler;
  return s && typeof s.yield === 'function' ? s.yield() : new Promise((r) => setTimeout(r, 0));
}
/** Read the originals of `ms` in slices; dropped when another index or wording comes in, or a one-pass read finished first. */
async function readOriginals(/** @type {any} */ ms) {
  if (msIndex !== ms) return;
  const O = new Map();
  const S = new Map();
  const D = new Map();
  const ids = ms._documentIds;
  const twin = TWIN_READ;
  const V = twinNow();
  const stale = () => msIndex !== ms || TWIN_READ !== twin || !!ORIGINALS;
  const it = ms._storedFields[Symbol.iterator]();
  let step = it.next();
  while (!step.done) {
    const end = now() + SLICE_MS;
    for (; !step.done && now() < end; step = it.next()) addOriginal(O, S, D, ids.get(step.value[0]), step.value[1], V, step.value[0]);
    if (step.done) break;
    await yieldToPage();
    if (stale()) return;
  }
  if (stale()) return;
  ORIGINAL_DOCS = D;
  SHINGLES = S;
  ORIGINALS = O;
}
/** The same for the token store, after the originals. */
async function readStore(/** @type {any} */ ms) {
  const twin = TWIN_READ;
  const stale = () => msIndex !== ms || TWIN_READ !== twin || !!(STORE && STORE.ms === ms);
  if (stale()) return;
  const b = storeBuilder(ms);
  const it = ms._storedFields[Symbol.iterator]();
  let step = it.next();
  while (!step.done) {
    const end = now() + SLICE_MS;
    for (; !step.done && now() < end; step = it.next()) b.add(step.value[0], step.value[1]);
    if (step.done) break;
    await yieldToPage();
    if (stale()) return;
  }
  if (stale()) return;
  STORE = b.done();
}
/* The Answers topics are split into their excerpts at idle too, after the originals; a search that comes first reads those it
   needs itself. */
/** @type {any} the index whose Answers excerpts are read, or being read */ let EXCERPTS_FOR = null;
async function warmExcerpts(/** @type {any} */ ms) {
  if (EXCERPTS_FOR === ms || msIndex !== ms) return;
  EXCERPTS_FOR = ms;
  const ids = ms._documentIds;
  let end = now() + SLICE_MS;
  for (const [shortId, f] of ms._storedFields) {
    if (!f || f.kind !== 'answers' || !f.text) continue;
    if (now() >= end) {
      await yieldToPage();
      if (msIndex !== ms) return;
      end = now() + SLICE_MS;
    }
    excerpts(ids.get(shortId), f.text);
  }
}
/** Resolves once the index in use has its originals and its token store read (or has been replaced); never rejects. */
function warmOriginals() {
  return kjvTwinReady().then(() => { adoptTwin(); return warmRead(); });
}
/* The warm read (warm-read.js, ~1.1 s on a desktop) runs on the search worker that built or restored the index
   (worker-ops.js 'warm'), with the KJV wording from the page's own file; the page takes the maps and the store as they come.
   Without a worker, or when it fails or has let the index go, the page reads them itself. */
/** @type {{ms: any, key: string}|null} the index in use, kept by the worker that built or restored it */ let WORKER_INDEX = null;
/** The wording a warm read on the worker would be asked with, named to a build-end or a restore so the worker reads them at
    once (worker-ops.js warmAhead); undefined: none asked ahead. */
function warmHint() {
  if (typeof document === 'undefined') return undefined;
  const url = kjvTwinUrl();
  if (kjvTwin() && !url) return undefined;   // a wording set directly: the page reads them
  return { twin: url ? String(new URL(url, document.baseURI)) : null };
}
/** Read the originals and the store of `ms` on the worker; false: the page reads them. */
async function readWarmOnWorker(/** @type {any} */ ms) {
  const k = WORKER_INDEX;
  WORKER_INDEX = null;   // the worker lets an index go once it is asked for it
  if (!k) return false;
  const w = searchWorker();
  if (!w) return false;
  // not asked after all: the worker lets its tens of MB go now
  const letGo = () => { w.request('let-go', { key: k.key }).catch(() => {}); return false; };
  if (k.ms !== ms || msIndex !== ms || typeof document === 'undefined') return letGo();
  const twin = TWIN_READ;
  const url = twin ? kjvTwinUrl() : null;
  if (twin && (!url || kjvTwin() !== twin)) return letGo();   // a wording set directly: the worker cannot read the same one
  /** @type {Keys|null} */ let O = null;
  /** @type {Keys|null} */ let S = null;
  /** @type {any} */ let store = null;
  try {
    await w.request('warm', { key: k.key, twin: url ? String(new URL(url, document.baseURI)) : null }, (/** @type {any} */ m) => {
      if (m.part === 'originals') O = packedKeys(m.keys);
      else if (m.part === 'shingles') S = packedKeys(m.keys);
      else if (m.part === 'store') store = unpackStore(m.store);
      else if (m.part === 'excerpts' && msIndex === ms) {
        // the Answers excerpts, read there too: the cache of this index only, never over one read here
        for (const [id, pieces] of m.entries) if (!EXCERPT_CACHE.has(id)) EXCERPT_CACHE.set(id, pieces.map((/** @type {any} */ p) => excerptPiece(p.toks, p.src)));
        stats.excerptsIn = 'worker';
      }
    }, RESTORE_QUIET_MS);
  } catch {
    return false;
  }
  if (msIndex !== ms || TWIN_READ !== twin) return true;   // another index or wording came in: its own read follows
  if (!store || !O || !S) return false;
  if (!ORIGINALS) {
    ORIGINAL_DOCS = originalDocs(ms);
    SHINGLES = S;
    ORIGINALS = O;
  }
  if (!(STORE && STORE.ms === ms)) STORE = { ms, ...store };
  stats.warmIn = 'worker';
  return true;
}
function warmRead() {
  if (!msIndex || (ORIGINALS && storeNow() && TITLES && TITLES.ms === msIndex)) return Promise.resolve();
  if (typeof document === 'undefined') {
    try { originals(); } catch { /* read again, and caught, where they are used */ }
    try { tokenStore(); } catch { /* the phrase ranking reads each text's tokens anew */ }
    titlesNow();
    return Promise.resolve();
  }
  if (ORIGINALS_BUILD && ORIGINALS_BUILD.ms === msIndex) return ORIGINALS_BUILD.done;
  const ms = msIndex;
  // the titles last (a search that comes first builds them itself)
  const done = readWarmOnWorker(ms).then((onWorker) => (onWorker ? undefined : readOriginals(ms).then(() => readStore(ms)))).then(() => yieldToPage()).then(() => warmTitles(ms))
    .catch(() => { if (ORIGINALS_BUILD && ORIGINALS_BUILD.done === done) ORIGINALS_BUILD = null; });
  ORIGINALS_BUILD = { ms, done };
  return done;
}
/* AN ANSWERS EXCERPT NAMES ITS LETTER: warm-read.js CITE, read with citedIn. */
/** How much less of the query the cited letter may hold than its excerpt (an edge word cut). */
const CITE_SLACK = 0.05;
/** @type {Map<string, string[]>|null} an original's title (citeKey) -> its doc ids */ let CITED = null;
/** @typedef {{readonly toks: Set<string>, readonly lem: string[], src: string|null}} ExcerptPiece */
/** @type {Map<string, ExcerptPiece[]>} Answers doc id -> its excerpts */
const EXCERPT_CACHE = new Map();
/** An Answers topic's excerpts (each with its words and the original it cites), read once a session. */
function excerpts(/** @type {string} */ id, /** @type {string} */ text) {
  let pieces = EXCERPT_CACHE.get(id);
  if (!pieces) {
    try { originals(); } catch { /* no citations: coverage still reads the excerpts */ }
    const cite = ORIGINAL_DOCS ? citedId : null;
    pieces = text.split('✦').map((p) => { const x = excerptToks(p, cite); return excerptPiece(x.toks.join(' '), x.src); });
    EXCERPT_CACHE.set(id, pieces);
  }
  return pieces;
}
/** An excerpt read: its words once each, and its lemmas in order, both made when first asked for; `text` its tokens in order,
    a space between, `src` the original it cites. */
function excerptPiece(/** @type {string} */ text, /** @type {string|null} */ src) {
  /** @type {Set<string>|null} */ let set = null;
  /** @type {string[]|null} */ let lem = null;
  const toks = () => (text ? text.split(' ') : []);
  return { get toks() { return set || (set = new Set(toks())); }, get lem() { return lem || (lem = toks().map(lemma)); }, src };
}
/** The original an excerpt's citation names, or null. */
function citedId(/** @type {string} */ piece) {
  const D = /** @type {Map<string, any>} */ (ORIGINAL_DOCS);
  return citedIn(piece, () => CITED || (CITED = citeIndex(D)), D);
}
/* An Answers topic holds nearly any query's every word somewhere: its coverage counts the query words its best single excerpt
   holds. */
/**
 * @param {string} id  the Answers doc's id
 * @param {string} text
 * @param {Array<[number, string[]]>} hits  each matched word list with the query words (bits) it counts for
 * @returns {number}
 */
function excerptCover(id, text, hits) {
  const most = popcount(hits.reduce((all, [bits]) => all | bits, 0));
  if (most < 2) return most;   // one word needs no excerpt to hold it with another
  let best = 0;
  for (const p of excerpts(id, text)) {
    let mask = 0;
    for (const [bits, terms] of hits) if (terms.some((t) => p.toks.has(t))) mask |= bits;
    best = Math.max(best, popcount(mask));
    if (best === most) break;
  }
  return best;
}
/** The query's content words as bestWindow reads them, rare words weighing more, and the window's reach; `asTyped`: the words
    themselves, to read a text's tokens rather than its lemmas. */
function passageQuery(/** @type {string[]} */ words, asTyped = false) {
  const n = msIndex.documentCount || 1;
  const seen = new Set();
  const query = [];
  for (const w of words) {
    const lem = asTyped ? w : lemma(w);
    if (seen.has(lem)) continue;
    seen.add(lem);
    const df = docFreq(w);
    query.push({ lem, weight: Math.log(1 + (n - df + 0.5) / (df + 0.5)), syn: new Set() });
  }
  return { query, span: Math.max(12, Math.round(words.length * 1.6)) };
}
/** A text's tokens, lemmatized (LEMMA_CACHE); a verse's KJV wording after its own. */
function docLemmas(/** @type {string} */ id, /** @type {string} */ text) {
  let lem = LEMMA_CACHE.get(id);
  if (!lem) {
    lem = withKjv(msIndex, msIndex._idToShortId.get(id), kjvEncode(text)).map(lemma);
    LEMMA_CACHE.set(id, lem);
    if (LEMMA_CACHE.size > 400) LEMMA_CACHE.delete(/** @type {string} */ (LEMMA_CACHE.keys().next().value));
  }
  return lem;
}
/** A study or Holy Days text below an Answers topic holds what the topic does of the query: this share of the rarity of the
    typed words the topic holds, its title included. */
const STUDY_HELD = 0.75;
function holdsTopic(/** @type {string} */ id, /** @type {any} */ d, /** @type {string} */ fid, /** @type {any} */ f, /** @type {string[]} */ words) {
  const tl = new Set(docLemmas(id, d.text || ''));
  for (const x of titleToks(d).all) tl.add(lemma(x));
  const cl = new Set(docLemmas(fid, f.text || ''));
  const n = (msIndex && msIndex.documentCount) || 1;
  let need = 0;
  let got = 0;
  for (const w of new Set(words)) {
    const l = lemma(w);
    if (!tl.has(l)) continue;
    const wt = Math.log(1 + n / Math.max(1, docFreq(w)));
    need += wt;
    if (cl.has(l)) got += wt;
  }
  return !need || got >= STUDY_HELD * need;
}
/** The original `src` holds the query as well as its reprint's passage does (`share`): a reprint words some passages its own way. */
function holdsAsWell(/** @type {string} */ src, /** @type {ReturnType<typeof passageQuery>} */ pq, /** @type {number} */ share) {
  const f = /** @type {Map<string, any>} */ (ORIGINAL_DOCS).get(src);
  return !!f && eachWording(docLemmas(src, f.text), (t) => bestWindow(pq.query, t, pq.span)) >= share - CITE_SLACK;
}
/** The original cited by the Answers excerpt that holds most of the query, null when none holds half.
 *  @param {string} id  the Answers doc's id @param {string} text @param {string[]} words  the query's words, encoded */
function citedOriginal(id, text, words) {
  const pq = passageQuery(words);
  let best = 0.5;
  let src = null;
  for (const p of excerpts(id, text)) {
    if (!p.src) continue;
    const s = bestWindow(pq.query, p.lem, pq.span);
    if (s > best) { best = s; src = p.src; }
  }
  return src && holdsAsWell(src, pq, best) ? src : null;
}
/* A Words To Live By entry is a letter condensed: lines cut from it, joined by "..." and broken anew, so the whole entry's runs
   vote for its letter. Some are cut from two letters about evenly: a letter giving it CONDENSED_RUNS runs and more than half
   the leading letter's is one it is cut from, and the first of them holding the query as well as the entry does is its
   original there. */
/** Runs an entry shares with a letter for that letter to be one it is cut from. */
const CONDENSED_RUNS = 3;
/** @type {Map<string, string[]>} entry id -> the letters it is cut from, most runs first (none: []) */
const SOURCE_CACHE = new Map();
function condensedFrom(/** @type {string} */ id, /** @type {string} */ text, /** @type {number} */ tier) {
  const known = SOURCE_CACHE.get(id);
  if (known) return known;
  const D = /** @type {Map<string, any>} */ (ORIGINAL_DOCS);
  /** @type {Map<string, number>} */ const votes = new Map();
  eachShingle(kjvEncode(text), (h) => {
    for (const x of textsUnder(SHINGLES, h)) if (x !== id && ORIGINAL_TIER[D.get(x).kind] < tier) votes.set(x, (votes.get(x) || 0) + 1);
  });
  const ranked = [...votes].sort((a, b) => b[1] - a[1]);
  const src = ranked.filter((r) => r[1] >= CONDENSED_RUNS && 2 * r[1] > ranked[0][1]).map((r) => r[0]);
  SOURCE_CACHE.set(id, src);
  return src;
}
/* A study quotes Scripture as the KJV words it, and writes the reference after it (“All have sinned, ...” – Romans 3:23): the
   reference finds the verse where no key does. */
const CITED_AFTER = /^[\s"'“”‘’)]*[–—-]\s*((?:[1-3]\s?)?[A-Z][A-Za-z]+(?: of [A-Z][a-z]+| [A-Z][a-z]+)?\.? \d{1,3}:\d{1,3}(?:\s?[-–]\s?\d{1,3})?)/;
/** How many verses of a cited range are read for the one the sentence quotes. */
const CITED_RANGE = 12;
/**
 * The verse a sentence's citation names, when it holds `need` of the query's words; else null.
 * @param {string} after  the text just after the sentence
 * @param {string[]} words  the query's words, encoded
 * @param {number} need
 */
function citedVerse(after, words, need) {
  const m = CITED_AFTER.exec(after);
  if (!m) return null;
  let p;
  try { p = parseReference(m[1]); } catch { return null; }
  if (!p || p.kind !== 'ref-bible' || !p.bookId || !p.chapter || !p.verseStart) return null;
  const D = /** @type {Map<string, any>} */ (ORIGINAL_DOCS);
  const books = p.bookId === 'matthew' || p.bookId === 'matthew-plain' ? ['matthew-study/matthew', 'bible/matthew-plain'] : ['bible/' + p.bookId];
  let best = null;
  let most = need - 1;
  const last = Math.min(p.verseEnd || p.verseStart, p.verseStart + CITED_RANGE - 1);
  for (let v = p.verseStart; v <= last; v++) {
    for (const b of books) {
      const id = unitId(b + ':' + p.chapter + ':' + v);
      const f = id && D.get(id);
      if (!f || f.kind !== 'verse') continue;
      const toks = new Set(kjvEncode(f.text).map(nameAsPrinted));
      const held = words.filter((w) => toks.has(w)).length;
      if (held > most) { most = held; best = id; }
    }
  }
  return best;
}
/**
 * The originals of the sentence(s) an excerpt falls in: the sentence's key, or the verse it cites.
 * @param {string} text
 * @param {string} ex  the excerpt
 * @param {number} at  where it starts
 * @param {Keys} O
 * @param {(ids: string[]|undefined) => string[]} lower  the ids of a lower tier than the reprint's
 * @param {string[]} keyWords  the query's words as a key reads them
 * @param {number} need
 * @param {boolean} cite  the reader typed the quote's words in a row: the verse it cites is its original
 * @param {((has: (x: string) => boolean) => boolean) | null} [rare]  do the typed words a sentence holds (`has`, a typed
 *   word or one of its alts) weigh enough (originalsFirst)
 * @returns {string[]|null}
 */
function sentenceOriginal(text, ex, at, O, lower, keyWords, need, cite, rare = null) {
  if (at < 0) return null;
  for (const sp of sentenceSpans(text)) {
    if (sp.end < at || sp.start > at + ex.length) continue;
    const k = sentenceKey(sp.text);
    if (!k) continue;
    if (keyWords.filter((w) => (' ' + k + ' ').indexOf(' ' + w + ' ') >= 0).length < need ||
      (rare && !rare((x) => (' ' + k + ' ').indexOf(' ' + nameAsPrinted(x) + ' ') >= 0))) continue;
    const l = lower(textsUnder(O, keyNumber(k)));
    if (l.length) return l;
    if (!cite) continue;
    const v = citedVerse(text.slice(sp.end, sp.end + 48), keyWords, need);
    if (v && lower([v]).length) return [v];
  }
  return null;
}
/**
 * The sentence of the passage the model matched (MEANING_SPAN from `start`) holding the most of the query's words, when it
 * holds more of them than the sentences the excerpt falls in; else null. Its edge characters are left off, so it touches no
 * neighbouring sentence.
 * @param {string} text
 * @param {number} start  where the model's passage starts
 * @param {string} ex  the excerpt
 * @param {number} at  where it starts
 * @param {string[]} words  the query's words, encoded
 * @returns {{text: string, start: number}|null}
 */
function meantSentence(text, start, ex, at, words) {
  const spans = sentenceSpans(text);
  const held = (/** @type {string} */ s) => { const t = new Set(kjvEncode(s)); return words.filter((w) => t.has(w)).length; };
  let most = held(spans.filter((sp) => sp.end >= at && sp.start <= at + ex.length).map((sp) => sp.text).join(' '));
  let best = null;
  for (const sp of spans) {
    if (sp.end <= start) continue;
    if (sp.start >= start + MEANING_SPAN) break;
    const h = held(sp.text);
    if (h > most) { most = h; best = sp; }
  }
  return best && best.text.length > 2 ? { text: best.text.slice(1, -1), start: best.start + 1 } : null;
}
/** Each typed word's synonyms and forms as the search read them, and the near-synonyms a title meets it by (titles.js
    nearWords), encoded. */
function typedAlts(/** @type {Array<{term:string, origin:number, literal?:boolean, joined?:boolean}>} */ units, /** @type {string[]} */ filtered) {
  /** @type {Map<string, string[]>} */ const m = new Map();
  const add = (/** @type {string} */ w, /** @type {string[]} */ alt) => m.set(w, (m.get(w) || []).concat(alt));
  for (const u of units) {
    if (u.literal || u.joined || filtered[u.origin] === undefined) continue;
    const alt = kjvEncode(u.term);
    for (const w of kjvEncode(filtered[u.origin])) add(w, alt);
  }
  for (const t of filtered) for (const w of kjvEncode(t)) add(w, nearWords(w).flatMap((x) => kjvEncode(x)));
  return m;
}
/** The originals a reprint's passage is printed from, by the runs they share, most first: those sharing half as many as the first, at least
 *  ("root out and pull down, build and plant" is a line of five letters, the passage about it of one).
 * @param {string} text  @param {number} start  @param {(ids:string[]|undefined) => string[]} lower  the originals among some texts */
function passageFrom(text, start, lower) {
  /** @type {Map<string, number>} */ const votes = new Map();
  eachShingle(kjvEncode(text.slice(start, start + MEANING_SPAN)), (h) => { for (const x of lower(textsUnder(SHINGLES, h))) votes.set(x, (votes.get(x) || 0) + 1); });
  const most = Math.max(MEANING_VOTES, ...[...votes.values()].map((n) => n / 2));
  return [...votes].filter(([, n]) => n >= most).sort((a, b) => b[1] - a[1]).map(([x]) => x);
}
/**
 * Move each original ahead of a reprint of it near the top (in place).
 * @param {Array<{score:number, doc:any, terms?:string[], meaningStart?:number}>} out  ranked, best first (meaningStart: meaningFirst's matched passage)
 * @param {Map<any, string>} idOf  each entry's doc id
 * @param {string[]} terms  the words a landing marks (the query's own)
 * @param {(doc:any) => boolean} allowed  the search's corpus and scope filters
 * @param {(doc:any) => boolean} named  the query names this text's title so: it keeps its place
 * @param {(id:string, doc:any) => number} near  how nearly a text holds the typed words in a row (0..1)
 * @param {string[]} [typed]  every typed word, the small ones too: a quote's excerpt is cut by them
 * @param {{has: (id:string) => boolean, cov: (id:string) => number, bar: number}|null} [aligned]  B4's texts holding the
 *   quote with its slips (has), and how much of it a text holds (cov, align.js): a reprint held so gives way only to an
 *   original holding the quote as well as the held do (bar: ALIGN_HELD, or a clear best's cov)
 * @param {Map<string, string[]>|null} [alts]  each typed word's synonyms, forms and title near-synonyms (typedAlts, encoded)
 * @param {boolean} [asked]  the query is a reader's question or a description (askedNotQuoted): a reprint not holding
 *   the typed words as a quote keeps its place
 */
function originalsFirst(out, idOf, terms, allowed, named, near, typed = [], aligned = null, alts = null, asked = false) {
  if (!terms.length) return;
  let O;
  try { O = originals(); } catch { return; }
  const D = /** @type {Map<string, any>} */ (ORIGINAL_DOCS);
  // The matched sentence must hold a fair share of the query's words, not one word of a title.
  const words = [...new Set(terms.flatMap((t) => kjvEncode(t)))];
  const keyWords = words.map(nameAsPrinted);
  const need = Math.min(3, Math.ceil(words.length / 2));
  /* Where one typed word is enough for `need`, the commoner one decided ("people"): the matched sentence holds half the typed
       words' rarity (log(1+N/df)) as well. A word the index lacks weighs as the rarest, and a typed word counts as held where a
       synonym or form the search read for it is ("holy days" for "the sacred days"). */
  let rare = null;
  if (need <= 1) {
    const n = (msIndex && msIndex.documentCount) || 1;
    const wt = words.map((w) => Math.log(1 + n / Math.max(1, docFreq(w))));
    const all = wt.reduce((a, x) => a + x, 0);
    rare = (/** @type {(x: string) => boolean} */ has) => {
      let h = 0;
      words.forEach((w, i) => { if (has(w) || (alts && (alts.get(w) || []).some(has))) h += wt[i]; });
      return h >= 0.5 * all;
    };
  }
  /* An original holds the run as well as its reprint when it has every typed word in order, each as typed or in a form of it
       (passage.js lemma: "My prophet" for "My prophets"), within RUN_CUT words more than were typed (an entry cuts a small word:
       "I have written it on tablets of stone", "For I have indeed written it, even on tablets of stone") and within one sentence
       ("the harlot! She has deceived you" is no "the harlot has deceived you"). The KJV wording has no sentence marks. */
  const typedLemmas = typed.map(lemma);
  /** Does text `x` hold the typed words as nearly as a reprint holding `own` of them in a row (near, 0..1)? */
  const asWell = (/** @type {string} */ x, /** @type {any} */ d, /** @type {number} */ own) => {
    if (near(x, d) >= own - 0.1) return true;
    if (!(own >= 1 && typedLemmas.length >= RUN_MIN && !!d && !!d.text)) return false;
    const mine = kjvEncode(d.text);
    const both = withKjv(msIndex, msIndex._idToShortId.get(x), mine);
    if (tokenRunAt(joinApostropheS(both).map(lemma), typedLemmas) >= 0) return true;
    const w = typedLemmas.length + RUN_CUT;
    const within = (/** @type {string[]} */ toks) => runWithin(joinApostropheS(toks).map(lemma), typedLemmas, w);
    return d.text.split(SENTENCE_END).some((s) => within(kjvEncode(s))) || (both !== mine && within(both.slice(mine.length)));
  };
  for (let i = 0; i < Math.min(out.length, ORIGINAL_REACH); i++) {
    const e = out[i];
    const tier = ORIGINAL_TIER[e.doc.kind];
    if (!tier || !e.doc.text || named(e.doc)) continue;
    // The typed words alone here, not their engine-matched forms the landing reads too: a form tips a tie onto a sentence of
        // another letter.
    let ex = matchExcerpt(e.doc.text, terms);
    let at = ex ? e.doc.text.indexOf(ex) : -1;
    const lower = (/** @type {string[]|undefined} */ ids) => (ids || []).filter((x) => D.has(x) && ORIGINAL_TIER[D.get(x).kind] < tier);
    // A study's citation names the original of a quote of it, not of a passage described in other words ("passover study about
          // the lamb when god struck the egyptians").
    const quoted = near(idOf.get(e) || '', e.doc) >= NEAR_PHRASE_MIN;
    // A reprint holding the typed run whole (RUN_MIN words or more) gives way only to an original holding it as well: the
        // letter a key or a cited verse names often words the stretch otherwise. With none kept the topic is read as a topic.
        // A study's verse stays its original: a study quotes Scripture in the KJV, the index prints the reader's Bible.
    const whole = typed.length >= RUN_MIN ? near(idOf.get(e) || '', e.doc) : 0;
    /* A reprint holding the quote with its slips gives way only to an original holding it as well: what a key, a cite or the
           model's passage names may hold another of its lines. */
    const holds = aligned && aligned.has(idOf.get(e) || '') ? aligned : null;
    if (asked && !holds && whole < NEAR_PHRASE_MIN) continue;   // a question or a description is no quote (above)
      // ...a study held as a clear best (under ALIGN_HELD) gives way to the verse it quotes: it prints the reference beside the
      // quote, and the reference's numbers typed with it held the study clear of the verse
    const quotes = holds && holds.bar < ALIGN_HELD && e.doc.kind === 'bible-study';
    const fit = (/** @type {string[]|null} */ f) => {
      if (!f || !holds) return f;
      const k = f.filter((x) => holds.cov(x) >= holds.bar || (quotes && D.get(x).kind === 'verse'));
      return k.length ? k : null;
    };
    const keep = (/** @type {string[]|null} */ f) => {
      f = fit(f);
      if (!f || whole < 1) return f;
      const k = f.filter((x) => (e.doc.kind === 'bible-study' && D.get(x).kind === 'verse') || asWell(x, D.get(x), whole));
      return k.length ? k : null;
    };
    let found = keep(sentenceOriginal(e.doc.text, ex, at, O, lower, keyWords, need, quoted, rare));
    // A reprint the model found is read where it matched, when that sentence holds more of the query than the excerpt's does
          // and names an original of its own: in a topic the excerpt may be a line of another letter.
    if (typeof e.meaningStart === 'number' && e.meaningStart >= 0 && at >= 0) {
      const m = meantSentence(e.doc.text, e.meaningStart, ex, at, words);
      const f = m && keep(sentenceOriginal(e.doc.text, m.text, m.start, O, lower, keyWords, need, quoted, rare));
      if (m && f) { found = f; ex = m.text; at = m.start; }
    }
    // A quote held nearly word for word sits where its small words are too ("blessed be the name of our lord").
    if (!found && typed.length > terms.length && quoted) {
      const ex2 = matchExcerpt(e.doc.text, typed);
      const at2 = ex2 ? e.doc.text.indexOf(ex2) : -1;
      if (at2 >= 0 && at2 !== at) {
        found = keep(sentenceOriginal(e.doc.text, ex2, at2, O, lower, keyWords, need, true, rare));
        if (found) { ex = ex2; at = at2; }
      }
    }
    if (!found && at >= 0) {
      // The matched place, a little either side (its edge words may be cut), by its shingles.
      const win = kjvEncode(e.doc.text.slice(Math.max(0, at - 40), at + ex.length + 40)).slice(1, -1);
      if (words.filter((w) => win.indexOf(w) >= 0).length >= need && (!rare || rare((x) => win.indexOf(x) >= 0))) {
        /** @type {Map<string, number>} */ const votes = new Map();
        eachShingle(win, (h) => { for (const x of lower(textsUnder(SHINGLES, h))) votes.set(x, (votes.get(x) || 0) + 1); });
        for (const [x, n] of votes) if (n < 2) votes.delete(x);   // two runs shared, not one stray run at the window's edge
        if (votes.size) found = keep([...votes.keys()].sort((a, b) => /** @type {number} */ (votes.get(b)) - /** @type {number} */ (votes.get(a))));
      }
    }
    // A reprint the meaning brought up: the matched passage's own runs name its original, with no typed word to cut by.
    if (!found && typeof e.meaningStart === 'number' && e.meaningStart >= 0) {
      const from = passageFrom(e.doc.text, e.meaningStart, lower);
      if (from.length) found = keep(from);
    }
    if (!found && e.doc.kind === 'answers') {
      const id = idOf.get(e) || '';
      const src = citedOriginal(id, e.doc.text, words);
      // A quote of the Answers' own wording stays with it, when the letter words it otherwise.
      const own = src ? near(id, e.doc) : 0;
      if (src && (own < NEAR_PHRASE_MIN || asWell(src, D.get(src), own))) found = fit(lower([src]));
    }
    if (!found && (e.doc.kind === 'wtlb' || e.doc.kind === 'blessed')) {
      const id = idOf.get(e) || '';
      const srcs = condensedFrom(id, e.doc.text, tier);
      const pq = passageQuery(words);
      const share = srcs.length ? eachWording(docLemmas(id, e.doc.text), (t) => bestWindow(pq.query, t, pq.span)) : 0;
      const own = srcs.length ? near(id, e.doc) : 0;
      // The entry is cut from its letter: a letter holding as much of the query comes first (the original first, the reprint
            // second). Cut from two letters: the first of them holding it so.
      const src = share > 0 ? srcs.find((x) => holdsAsWell(x, pq, share) && (own < NEAR_PHRASE_MIN || asWell(x, D.get(x), own))) : undefined;
      if (src) found = fit([src]);
    }
    // The keys hold one run of SHINGLE words in four: a line typed as long is that run itself, and a text below that holds it
          // whole is its original.
    if (!found && whole >= 1 && typed.length >= SHINGLE) {
      const f = lower(out.slice(i + 1, ORIGINAL_REACH).map((x) => idOf.get(x) || '')).filter((x) => asWell(x, D.get(x), whole));
      if (f.length) found = fit(f);
    }
    if (!found && e.doc.kind === 'answers') {
      // A study or Holy Days text just below that holds the query as well, in one passage and in a row, is what Answers reprints;
            // a topic holding none of it (the model found it) is no measure.
            // A topic its title names by a typed word gives way to such a text only, holding what the topic holds of the rarer typed
            // words ("what about demons" is "Regarding Demons"). One its title does not name gives way to any original below holding
            // the query as well, and so does a named one when the reader typed a run of its words.
      const id = idOf.get(e) || '';
      const pq = passageQuery(words);
      const share = eachWording(docLemmas(id, e.doc.text || ''), (t) => bestWindow(pq.query, t, pq.span));
      const own = near(id, e.doc);
      const titled = !(typed.length >= RUN_MIN && own >= NEAR_PHRASE_MIN) && titleToks(e.doc).all.some((x) => words.some((w) => lemma(w) === lemma(x)));
      for (let r = i + 1; r < Math.min(out.length, i + 1 + STUDY_REACH); r++) {
        const f = out[r];
        const t = ORIGINAL_TIER[f.doc.kind];
        if (t === undefined || t >= tier || (titled && t < ORIGINAL_TIER['holy-day']) || !f.doc.text) continue;
        const fid = idOf.get(f) || '';
        if (share > 0 && eachWording(docLemmas(fid, f.doc.text), (t) => bestWindow(pq.query, t, pq.span)) >= share - REPRINT_COST && asWell(fid, f.doc, own) &&
          (!holds || holds.cov(fid) >= holds.bar) && (!titled || holdsTopic(id, e.doc, fid, f.doc, words))) {
          out.splice(r, 1);
          out.splice(i, 0, f);
          i++;
          break;
        }
      }
      continue;
    }
    if (!found || !found.length) continue;
    // The first original of all: a letter before the Words To Live By entry that condenses it.
    const top = Math.min(...found.map((x) => ORIGINAL_TIER[D.get(x).kind]));
    found = found.filter((x) => ORIGINAL_TIER[D.get(x).kind] === top);
    // The original already ranked highest, else the first that the filters allow.
    let j = -1;
    for (let r = 0; r < out.length; r++) if (found.indexOf(idOf.get(out[r]) || '') >= 0) { j = r; break; }
    if (j >= 0 && j < i) continue;
    let entry;
    if (j > i) entry = out.splice(j, 1)[0];
    else {
      const id = found.find((x) => D.has(x) && allowed(D.get(x)));
      if (!id) continue;
      entry = { score: e.score, doc: reshapeDoc(D.get(id)), terms: e.terms || [] };
      idOf.set(entry, id);
    }
    /* The verse an original quotes stays above it: the verses between the reprint and the original (or within ORIGINAL_REACH of
           one brought in from outside) that hold the quote at least as nearly as it does, by each measure, move up with it in
           their own order ("what is truth": John 18:38). One holding less of it stays below. */
    const end = j > i ? j : Math.min(out.length, ORIGINAL_REACH);
    const oid = idOf.get(entry) || '';
    const oNear = near(oid, entry.doc);
    const oCov = holds ? holds.cov(oid) : 0;
    const verses = [];
    for (let r = i + 1; r < end; r++) {
      const v = out[r];
      if (v.doc.kind !== 'verse') continue;
      const vid = idOf.get(v) || '';
      const vNear = near(vid, v.doc);
      if (vNear < oNear) continue;
      if (holds ? holds.has(vid) && holds.cov(vid) >= Math.max(holds.bar, oCov) : vNear >= NEAR_PHRASE_MIN && asWell(vid, v.doc, whole)) verses.push(v);
    }
    for (const v of verses) out.splice(out.indexOf(v), 1);
    out.splice(i, 0, ...verses);
    i += verses.length;
    out.splice(i, 0, entry);
    i++;   // the reprint now sits under it
  }
}
/* The reprint right after its original (Corbin: "The original, yes. But both should surface, with WTLB being second"): the
   first text below that holds the passage's words in a row. A verse first keeps its order: the letters quoting it are no
   reprints of it. */
/** How far below the first result a reprint of its passage is looked for. */
const REPRINT_REACH = 200;
/** Words in a row a reprint shares with the passage (fewer when the sentence is shorter, five at least). */
const REPRINT_RUN = 8;
/** The results the screen shows first (its Best Matches): a verse quoted among them is shown. */
const BEST_SHOWN = 5;
/* The verse a passage quotes, shown with it: a clause of the passage that is a verse's sentence word for word (QUOTED_KEY_MIN
   words or more, one verse's, no formula many say) comes up second, after a reprint of the passage's own words. A text
   holding only the quoted words is no reprint of the passage. */
/** Words, at least, of a clause that names the verse it quotes by its sentence. */
const QUOTED_KEY_MIN = 8;
/** The verses (one, or Matthew's two printings of it) whose sentence a passage clause is: [] when none or a formula. */
function quotedVerses(/** @type {string} */ clause) {
  const k = sentenceKey(clause);
  const O = ORIGINALS;
  const D = ORIGINAL_DOCS;
  if (!k || !O || !D || k.split(' ').length < QUOTED_KEY_MIN) return [];
  const ids = textsUnder(O, keyNumber(k)).filter((id) => D.has(id) && D.get(id).kind === 'verse');
  const where = new Set(ids.map((id) => { const f = D.get(id); return (f.bookId === 'matthew-plain' ? 'matthew' : f.bookId) + ':' + f.chapterNum + ':' + f.verseNum; }));
  return where.size === 1 ? ids : [];
}
/* An Answers topic first: the other topic printing its passage comes second, then the letter the excerpt cites by its source
   line ("~ [From “...” ~ Volume 2]"), unless it is shown already. The topic's own heading line is cut (HEADING). */
/** HEADING, one match at a time (no lastIndex carried between calls). */
const HEADING_AT = new RegExp(HEADING.source, 'i');
/**
 * @param {Array<{score:number, doc:any, placeStart?:number, terms?:string[]}>} out  ranked, best first, an Answers topic first
 * @param {number} st  where the topic opens
 * @param {number} slot  where the cited text comes (after a reprint moved up second)
 * @param {Map<any, string>} idOf
 * @param {(doc:any) => boolean} allowed
 * @returns {boolean} whether an entry was added
 */
function citedNext(out, st, slot, idOf, allowed) {
  const D = ORIGINAL_DOCS;
  const t = out[0].doc.text;
  if (!D) return false;
  const end = t.indexOf('✦', st);
  const id = citedId(t.slice(t.lastIndexOf('✦', st) + 1, end < 0 ? t.length : end));
  if (!id) return false;
  const r = out.findIndex((e) => idOf.get(e) === id);
  if (r >= 0 && r < BEST_SHOWN) return false;
  if (r > slot) { out.splice(slot, 0, out.splice(r, 1)[0]); return false; }
  const f = D.get(id);
  if (!f || !allowed({ ...f, id })) return false;
  const entry = { score: out[slot - 1].score, doc: reshapeDoc(f), terms: out[0].terms || [] };
  idOf.set(entry, id);
  out.splice(slot, 0, entry);
  return true;
}
/**
 * @param {Array<{score:number, doc:any, placeStart?:number, terms?:string[]}>} out  ranked, best first
 * @param {string[]} terms  the words a landing marks
 * @param {Map<any, string>} [idOf]  each entry's doc id (with `allowed`: the verse a passage quotes may come up)
 * @param {(doc:any) => boolean} [allowed]  the search's corpus and scope filters, and its dedup
 * @returns {boolean} whether an entry was added
 */
function reprintSecond(out, terms, idOf, allowed) {
  if (out.length < 3 || !terms.length) return false;
  const first = out[0];
  const d = first.doc;
  if (!d.text || !(d.kind === 'letter' || d.kind === 'wtlb' || d.kind === 'blessed' || (d.kind === 'answers' && idOf && allowed))) return false;
  // the passage it was found by: the sentence it opens on, else the one where the typed words sit thickest
  let st = typeof first.placeStart === 'number' && first.placeStart >= 0 ? first.placeStart : -1;
  if (st < 0) { const ex = matchExcerpt(d.text, terms, undefined, first.terms); st = ex ? d.text.indexOf(ex) : -1; }
  if (st < 0) return false;
  const topic = d.kind === 'answers';
  const spans = sentenceSpans(d.text);
  const at = spans.findIndex((x) => x.end > st);
  const sp = at >= 0 ? spans[at] : null;
  let toks = sp ? kjvEncode(sp.text) : [];
  // a topic's sentence running into the heading of the letter it prints: the topic's own line before it, else the letter's
    // words after it
  if (topic && sp) {
    const h = HEADING_AT.exec(sp.text);
    if (h) toks = kjvEncode(h.index > 0 ? sp.text.slice(0, h.index) : sp.text.slice(h[0].length));
  }
  // the verse it quotes: a clause of the reader's sentence (to its . ! or ?), whole or after a colon or opening quote
  /** @type {string[]} */ let verses = [];
  if (sp && idOf && allowed && !topic) {
    for (let j = at; j < Math.min(spans.length, at + 3) && !verses.length; j++) {
      const s = spans[j].text;
      const cut = s.search(/[:“"]/);
      verses = quotedVerses(s);
      if (!verses.length && cut > 0) {
        verses = quotedVerses(s.slice(cut + 1));
        // the passage's own words are those before the quote
        if (verses.length && j === at) toks = kjvEncode(s.slice(0, cut));
      } else if (verses.length && j === at) toks = [];
      if (/[.!?]\s*$/.test(s)) break;
    }
  }
  /* a reprint of the passage's own words: the first text below holding a run of them, the one holding the most of its runs first
       (not one sharing only the sentence's last words) */
  let slot = 1;
  if (toks.length >= 5) {
    const runs = toks.length <= REPRINT_RUN ? [toks] : [0, (toks.length - REPRINT_RUN) >> 1, toks.length - REPRINT_RUN].map((i) => toks.slice(i, i + REPRINT_RUN));
    /* Up to 200 long texts, three patterns each: a word edge looked behind for, not matched, lets the pattern start on its
           first letter, and a text stops being read once the patterns left cannot carry it past the best so far. */
    const res = runs.map((run) => new RegExp('(?<![a-z0-9])' + run.map(escapeRe).join('[^a-z0-9]+') + '(?![a-z0-9])', 'i'));
    let best = 0;
    let most = 0;
    for (let r = 1; r < Math.min(out.length, REPRINT_REACH) && most < res.length; r++) {
      const t = out[r].doc.text;
      if (!t || out[r].doc.kind === 'verse') continue;
      let n = 0;
      for (let k = 0; k < res.length && n + res.length - k > most; k++) if (res[k].test(t)) n++;
      if (n > most) { most = n; best = r; }
    }
    if (best) { if (best > 1) out.splice(1, 0, out.splice(best, 1)[0]); slot = 2; }
  }
  if (topic) return citedNext(out, st, slot, /** @type {Map<any, string>} */ (idOf), /** @type {(doc:any) => boolean} */ (allowed));
  if (!verses.length || !idOf || !allowed) return false;
  // ...and after it the verse quoted, unless it is shown already
  const r = out.findIndex((e) => verses.indexOf(idOf.get(e) || '') >= 0);
  if (r >= 0 && r < BEST_SHOWN) return false;
  if (r > slot) { out.splice(slot, 0, out.splice(r, 1)[0]); return false; }
  const D = /** @type {Map<string, any>} */ (ORIGINAL_DOCS);
  const id = verses.find((x) => allowed({ ...D.get(x), id: x }));
  if (!id) return false;
  const entry = { score: out[slot - 1].score, doc: reshapeDoc(D.get(id)), terms: first.terms || [] };
  idOf.set(entry, id);
  out.splice(slot, 0, entry);
  return true;
}
/** @type {Promise<boolean>|null} */ let building = null;
/** The edition the build under way is for. */
/** @type {string|null} */ let buildingFor = null;
let ready = false;
/** @type {Error|null} */ let buildError = null;
/** `sig`: what the index was built from (cache.js dataSignature), for the check that it still is. */
/** `restoredIn`, `builtIn`, `warmIn`, `excerptsIn`: where each was read or made, the search worker or the page. */
/** @type {{docCount?:number, buildMs?:number, collectMs?:number, insertMs?:number, cached?:boolean, translation?:string, sig?:string, restoredIn?:string, builtIn?:string, warmIn?:string, excerptsIn?:string, without?:string[]}} */ let stats = {};

function now() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

/** Pick only the contract fields onto a clean result doc. */
function reshapeDoc(r) {
  const doc = {};
  for (let i = 0; i < MS_STORE_FIELDS.length; i++) {
    const f = MS_STORE_FIELDS[i];
    doc[f] = r[f];
  }
  return doc;
}

/** Put a built or restored index in use. The caches read from the last one go with it: new texts stand behind the same ids.
    Here, not when the build starts: a search on the old index meanwhile would fill them again. */
function swapIn(/** @type {any} */ ms, /** @type {typeof stats} */ st) {
  WORKER_INDEX = null;
  STORE = null;
  TITLES = null;
  TITLE_TOKS.clear();
  PARTS.clear();
  ORIGINALS = null;
  ORIGINALS_BUILD = null;
  EXCERPTS_FOR = null;
  ORIGINAL_DOCS = null;
  SHINGLES = null;
  CITED = null;
  VERSE_IDS = null;
  REF_FACTS = null;
  UNIT_IDS = null;
  PASSAGES = null;
  LEMMA_CACHE.clear();
  EXCERPT_CACHE.clear();
  SOURCE_CACHE.clear();
  msIndex = ms;
  ready = true;
  buildError = null;
  stats = st;
  if (typeof document !== 'undefined') onIdle(() => { warmOriginals().then(() => warmExcerpts(ms)).then(passagesNow).then(yieldToPage).then(() => { const T = passagesNow(); if (T) T.named(); }).catch(() => {}); }, { timeout: 2000, fallbackDelay: 300 });
}

/* The warm index is read and parsed on the search worker (worker-client.js) and handed over in parts (index-transfer.js): in
   one piece it held the page for 250 ms. Without a worker the page reads it. The worker is given up when it sends nothing for
   RESTORE_QUIET_MS; each part starts the wait again. */
const RESTORE_QUIET_MS = 20000;
/* The next build after a rebuild() reads no cache, whichever call starts it: the cache's delete may not have landed yet. */
let coldNext = false;

/* The app's build at launch ({ background: true }) runs a chunk per idle turn (bounded by IDLE_TURN_MS). Any other init takes
   it to full speed from its next chunk. */
const IDLE_TURN_MS = 1000;
let paceIdle = false;
/** @type {null | (() => void)} ends the idle turn a background build is waiting on */
let hurryTurn = null;
/** The wait between two chunks of a build: the next task, or the next idle turn for a background build.
    @returns {Promise<any>} the idle turn's deadline when one came, else null */
function buildTurn() {
  if (!paceIdle) return new Promise((r) => setTimeout(() => r(null), 0));
  return new Promise((r) => {
    let over = false;
    const end = (deadline = /** @type {any} */ (null)) => { if (over) return; over = true; hurryTurn = null; r(deadline || null); };
    const cancel = onIdle(end, { timeout: IDLE_TURN_MS, fallbackDelay: 16 });
    hurryTurn = () => { cancel(); end(); };
  });
}
/** The cached index for `sig`, or null; `key` names it on the worker that read it.
    @returns {Promise<{ms: any, where: string, key?: string}|null>} */
async function restoreIndex(/** @type {string} */ sig) {
  const w = searchWorker();
  if (w) {
    try {
      const asm = indexAssembler(MiniSearch, buildMiniSearchOptions());
      const key = 'r' + (++buildSeq);
      const r = await w.request('restore', { sig, key, warm: warmHint() }, asm.take, RESTORE_QUIET_MS);
      // a miss is checked here too: a worker with no Cache API sees none where the page has one
      if (!r.miss && asm.ms) return { ms: asm.ms, where: 'worker', key };
    } catch { /* the page reads it */ }
  }
  const bytes = await loadKept(KEPT_INDEX, sig);
  if (!bytes) return null;
  const asm = indexAssembler(MiniSearch, buildMiniSearchOptions());
  for (const m of messagesIn(bytes)) asm.take(m);
  return { ms: asm.ms, where: 'page' };
}

/* A cold build runs on the search worker, at its own full speed beside the page: the page collects the docs (it holds the
   corpora), sends them a part at a time, and assembles the index from the parts posted back. The worker writes the warm cache
   itself. Without a worker, or when it fails part way, the page builds. */
const BUILD_PART_DOCS = 1000;
/** Names an index built or restored on the worker (buildOnWorker, restoreIndex). */
let buildSeq = 0;
/** @param {any[]} docs @param {string|null} save  the signature to keep the index under, null to keep it out
 *  @param {((done:number, total:number) => void)|undefined} onProgress
 *  @returns {Promise<{ms: any, insertMs: number, key: string}|null>} null: build it on the page */
async function buildOnWorker(docs, save, onProgress) {
  const w = searchWorker();
  if (!w) return null;
  const key = 'b' + (++buildSeq);
  try {
    for (let i = 0; i < docs.length; i += BUILD_PART_DOCS) {
      await w.request('build-add', { key, first: i === 0, docs: docs.slice(i, i + BUILD_PART_DOCS) }, undefined, RESTORE_QUIET_MS);
      if (onProgress) onProgress(Math.min(i + BUILD_PART_DOCS, docs.length), docs.length);
    }
    const asm = indexAssembler(MiniSearch, buildMiniSearchOptions());
    const r = await w.request('build-end', { key, save, warm: warmHint() }, asm.take, RESTORE_QUIET_MS);
    const ms = asm.ms;
    return ms && ms.documentCount === docs.length ? { ms, insertMs: r.insertMs || 0, key } : null;
  } catch {
    return null;
  }
}

/** Build the index for one translation, in chunks. `persist: false` keeps it out of the warm cache (a corpus failed to load). */
async function build(options) {
  options = options || {};
  const code = editionAsked(options) || 'nkjv';
  const sig = signatureOf(code);

  // Warm cache: restore the kept index instead of building it anew, unless rebuild() asked.
  const cold = coldNext;
  coldNext = false;
  if (!cold) {
    try {
      const tc = now();
      const restored = await restoreIndex(sig);
      if (restored) {
        const ms = restored.ms;
        swapIn(ms, { docCount: ms.documentCount, buildMs: Math.round(now() - tc), cached: true, translation: code, sig, restoredIn: restored.where });
        if (restored.key) WORKER_INDEX = { ms, key: restored.key };
        if (options.onProgress) options.onProgress(ms.documentCount, ms.documentCount);
        return;
      }
    } catch { /* corrupt / blocked cache — fall through to a fresh build */ }
  }

  // Cold build: collect the docs (~55 ms), then index them (2 s on the S22). The signature is read again with the docs, in the
    // same task: a corpus that arrived while the cache was read is in both or in neither.
  const t0 = now();
  const builtSig = signatureOf(code);
  const docs = buildDocs({ translation: shownEdition(code) });
  const t1 = now();
  const persist = options.persist !== false;
  const onWorker = await buildOnWorker(docs, persist ? builtSig : null, options.onProgress);
  if (onWorker) {
    const t2w = now();
    swapIn(onWorker.ms, { docCount: docs.length, buildMs: Math.round(t2w - t0), collectMs: Math.round(t1 - t0), insertMs: onWorker.insertMs, cached: false, translation: code, sig: builtSig, builtIn: 'worker' });
    WORKER_INDEX = { ms: onWorker.ms, key: onWorker.key };
    if (options.onProgress) options.onProgress(docs.length, docs.length);
    return;
  }
  const ms = new MiniSearch(buildMiniSearchOptions());
  // 2,000 at a time held a slow phone for a second. A background build adds what its idle turn has room for (SLICE_MS when the
      // turn timed out on a busy page).
  const CHUNK = 500;
  /** @type {any} */ let turn = null;
  for (let i = 0; i < docs.length;) {
    if (paceIdle) {
      const room = turn && !turn.didTimeout && typeof turn.timeRemaining === 'function' ? turn.timeRemaining() - 1 : 0;
      const end = now() + Math.max(SLICE_MS, room);
      do ms.add(docs[i++]); while (i < docs.length && now() < end);
    } else {
      ms.addAll(docs.slice(i, i + CHUNK));
      i = Math.min(i + CHUNK, docs.length);
    }
    if (options.onProgress) options.onProgress(i, docs.length);
    turn = await buildTurn();
  }
  if (options.onProgress) options.onProgress(docs.length, docs.length);
  const t2 = now();
  swapIn(ms, {
    docCount: docs.length,
    buildMs: Math.round(t2 - t0),
    collectMs: Math.round(t1 - t0), // buildDocs (tokenizer-bound)
    insertMs: Math.round(t2 - t1), // MiniSearch addAll (index-bound)
    cached: false,
    translation: code,
    sig: builtSig,
  });
  if (!persist) return;
  // Kept for the next session once the reader is not waiting on it, in shares of the page's frames (cache.js saveKept):
      // serializing the index is one long task.
  onIdle(() => { void saveKept(KEPT_INDEX, builtSig, indexParts(ms), () => msIndex === ms); }, { timeout: 15000, fallbackDelay: 3000 });
}

/* EVERY TEXT, FOR THE READER'S EDITION, BEFORE THE INDEX IS BUILT. buildDocs skips any corpus not loaded yet, so init loads
   them itself, whoever calls it, and builds for the edition asked. An index built from other data than the corpora hold now
   (the signature differs) is built again, and a build under way for other data is followed by one for this. */
/** The lazy loaders of every corpus the index reads (index.html, translations.js), each a window global. */
const CORPUS_LOADERS = ['__loadBibleCorpus', '__loadMatthewCorpus', '__loadVotCorpus', '__loadAnswersCorpus', 'loadBibleStudies'];
/** The side a reader misses when one of them did not load. */
const LOADER_SIDE = /** @type {Record<string, string>} */ ({ __loadBibleCorpus: 'scriptures', __loadVotCorpus: 'volumes', __loadAnswersCorpus: 'volumes', loadBibleStudies: 'volumes' });

/** Load every corpus and the edition's own text, then the word files. `all`: every corpus loaded; a failed load is in the
    signature, so the index is built again once it loads. `without`: the sides it left out. A background build takes one file
    at a time, lets a recording the reader asked for go first, and rests in a tab in the back. */
function loadCorpora(/** @type {string} */ code, background = false) {
  /** @type {Promise<any>} */ let turn = Promise.resolve();
  const inTurn = (/** @type {() => any} */ load) => (background ? (turn = turn.then(() => new Promise((go) => whenLineFree(() => whenSeen(() => go(null))))).then(load)) : load());
  const w = /** @type {any} */ (globalThis);
  const call = (/** @type {any} */ fn, /** @type {any[]} */ args) => inTurn(() => Promise.resolve().then(() => fn(...args)).then((r) => r !== false, () => false));
  /** @type {Set<string>} */ const without = new Set();
  const loads = CORPUS_LOADERS.filter((n) => typeof w[n] === 'function').map((n) => call(w[n], []).then((ok) => { if (!ok && LOADER_SIDE[n]) without.add(LOADER_SIDE[n]); return ok; }));
  if (code !== 'nkjv' && typeof loadTranslation === 'function') {
    loads.push(call(loadTranslation, [code]).then((ok) => ok && !!w['BIBLE_' + code.toUpperCase()]));
  }
  // what a text search waits for, not the build
  for (const load of [() => (LEXICON.start(true) || {}).done, () => (loadKjvTwin(true) || {}).done, readerWords, worthReady]) void inTurn(load);
  return Promise.all(loads).then((oks) => ({ all: oks.every(Boolean), without: [...without] }));
}

/** The Bible the New Testament is read in: the edition itself, but beside the Septuagint. @param {string} code */
const ntOf = (code) => bibleFor(code, 'john');

/* The Bible shows an edition only while its text is in memory (isTranslationLoaded), else NKJV. The docs are built from the
   edition shown; the signature names the one picked with its text absent, so the index is built again once it is there. */
/** @param {string} code */
const shownEdition = (code) => (isTranslationLoaded(code) && isTranslationLoaded(ntOf(code)) ? code : 'nkjv');
/** What an index for this edition would be built from now (cache.js). Beside the Septuagint the Bible read before it belongs
    to that. @param {string} code */
const signatureOf = (code) => dataSignature(code) + (ntOf(code) === code ? '' : '|nt:' + ntOf(code) + (isTranslationLoaded(ntOf(code)) ? 1 : 0));

/** The edition a call names. A reader of the Hebrew and Greek types English: he searches the NKJV. */
function editionAsked(/** @type {{translation?:string}|undefined} */ options) {
  return options && options.translation === 'orig' ? 'nkjv' : options && options.translation;
}

/** The edition a call means: the one it names, else the one built or being built, else NKJV. */
function editionOf(/** @type {{translation?:string}|undefined} */ options) {
  return editionAsked(options) || buildingFor || stats.translation || 'nkjv';
}

/** Whether the index in use was built for this edition from the data the corpora hold now. */
function isCurrent(/** @type {{translation?:string}|undefined} */ options) {
  const code = editionOf(options);
  return ready && stats.translation === code && stats.sig === signatureOf(code);
}

/**
 * Build (or rebuild) the index for an edition from every corpus; concurrent calls for the same data share one build. The
 * app calls it at launch with `background: true` (search/warm-at-launch.js), idle time only until another call asks.
 * @param {{translation?:string, onProgress?:(done:number,total:number)=>void, background?:boolean}} [options]
 * @returns {Promise<boolean>}
 */
function init(options) {
  const code = editionOf(options);
  setSearchEdition(code); // the tables as this edition reads them, its parse before the index too (i18n-text-n2)
  const opts = { ...options, translation: code };
  // someone is waiting for this index now: a background build goes at full speed from here
  if (!opts.background && paceIdle) { paceIdle = false; if (hurryTurn) hurryTurn(); }
  // One build at a time: this call is looked at again when it ends. A build for this edition that fails fails this call.
  if (building) return buildingFor === code ? building.then(() => init(opts)) : building.then(() => init(opts), () => init(opts));
  return loadCorpora(code, !!opts.background).then(({ all, without }) => {
    if (building) return init(opts); // another call started one while the corpora loaded
    if (isCurrent(opts)) return true;
    buildingFor = code;
    paceIdle = !!opts.background;
    building = build({ ...opts, persist: all })
      .then(() => { building = null; buildingFor = null; paceIdle = false; stats.without = without; startMeaningWhenIdle(); return true; })
      .catch((e) => { building = null; buildingFor = null; paceIdle = false; buildError = e; throw e; });
    return building;
  });
}

/** The meaning search loads once the words index is up, when the page is idle (the browser only). Its files are ~45 MB: on
 *  Data Saver, mobile data or a phone that cannot tell (download-gate bulkDownloadsOk) the first text search it was not ready
 *  for starts it, behind that search. Files already on the phone load at launch on any link: held, the first search's list
 *  was swapped a second later. */
let meaningHeld = false;
function startMeaningWhenIdle() {
  if (typeof document === 'undefined') return;
  const whenIdle = () => { onIdle(() => whenLineFree(() => whenSeen(() => { startSemantic(); })), { timeout: 20000, fallbackDelay: 5000 }); };
  if (bulkDownloadsOk()) { whenIdle(); return; }
  meaningHeld = true;
  void semanticStored().then((kept) => { if (kept && meaningHeld) { meaningHeld = false; whenIdle(); } });
}

async function ensureReady(options) {
  if (isCurrent(options)) return;
  await init(options);
}


/** The engine's own state and helpers, as the search stages read them (search/stage-*.js): passed in each run's `ctx.eng`. */
const ENGINE = {
  termExists,
  restoredNameOf,
  get NAME_FORMS() { return nameForms(); },
  searchUnit,
  prefixable,
  isStopTerm,
  searchCorrected,
  slipOf, readersWord,
  otherForm: (/** @type {string} */ w) => otherForm(REAL_WORDS, w),
  /** A word some text holds, or one that is a word all the same: no slip of a title's ("cremation", Creation). */
  isWord: (/** @type {string} */ w) => termExists(w) || realWord(REAL_WORDS, w) !== null || isTopicWord(w),
  /** The list of real words is read: a word on neither side of it is none. */
  knowsWords: () => !!REAL_WORDS,
  formMisspelt,
  alignOn: () => ALIGN_ON,
  alignLexicon: () => ALIGN_LEXICON,
  index: () => msIndex,
  storeNow,
  storeSpan,
  docFreq,
  wordingsOf,
  TWIN_SEP,
  twinRead: () => TWIN_READ,
  docTokens,
  eachWording,
  unitId,
  reshapeDoc,
  docLemmas,
  ORIGINAL_TIER,
  REPRINT_COST,
  titleToks,
  typedHeld,
  originalsFirst,
  typedAlts,
  askedNotQuoted,
  verseIds,
  passagesNow,
  RUN_MIN,
  runIds,
  rowOf,
  storeRunAt,
  tokenPlace,
  meaningLanding,
  lineAt,
  reprintSecond,
  passageQuery,
  REPRINT_REACH,
  BEST_SHOWN,
  excerptCover,
  hasTokenRun,
  namesAsVersePrints,
  oneName,
  runHolders,
  storyWindow,
  tokenRunAt,
  twinNow,
  PART_UNDER_RUN,
  PHRASE_CANDIDATES,
  RUN_LEAD_MIN,
  SMALL_RUN_MIN,
  holdsTogether,
  titlesNow,
  HEADING_ORIGINALS,
  QUOTE_NEAR_MIN,
  SWAP_NAMED_SHARE,
  TITLE_HITS,
  TITLE_NEARER,
  TITLE_ORDER_REACH,
  TITLE_REACH,
  TITLE_REORDER_MIN,
  VERSE_RUN_HELD,
};

/** A verse worth this much that says a heading's words is what they are known by ("be still, and know that I am God"). */
const LINE_WORTH = 1.5;
/**
 * The section of the Bible whose heading was typed whole ("the death of saul"), as the named passage it is: null for a heading of
 * one word, a subject's name (but one whose voted verses all stand under it), and a line a well-read verse says.
 * @param {string} query @param {string|null|undefined} bookId  the book searched in
 */
function headedPassage(query, bookId) {
  const T = passagesNow(), key = passageKey(query);
  if (!T || !key.includes(' ') || subjectOf(query)) return null;
  const bare = (/** @type {string} */ id) => id.replace('-plain', ''), secs = (T.named().get(key) || []).filter((s) => !bookId || bare(s.bookId) === bare(bookId));
  const under = (/** @type {string} */ at) => { const [b, c, v] = at.split(':'); return secs.some((s) => bare(s.bookId) === bare(b) && s.ch === +c && s.v <= +v && +v <= s.ve); };
  if (!secs.length || !topicVerses(query).every(under)) return null;
  const run = runHolders(joinApostropheS(kjvEncode(expandContractions(query))), 2);
  if (!run || [...run.keys()].some((id) => { const d = msIndex.getStoredFields(id); return d.kind === 'verse' && worthOf(d.bookId, d.chapterNum, d.verseNum) >= LINE_WORTH; })) return null;
  const s = secs[0], book = bare(s.bookId);
  return { kind: 'named-passage', bookId: book, bookTitle: (searchData().BOOK_DISPLAY || {})[book] || s.title, chapter: s.ch, chapterEnd: null, verseStart: s.v, verseEnd: s.ve, label: s.heading };
}

/** Whether a line goes on past a passage's name in small words, and only a verse elsewhere says so much: "in the beginning was
 *  the" is John 1:1, still being typed. @param {string} query @param {any} p @returns {boolean} */
function typedPast(query, p) {
  const run = joinApostropheS(kjvEncode(query)), said = run.length > RUN_MIN && isStopTerm(run[run.length - 1]) ? runHolders(run) : null;
  const verses = [...(said || new Map()).keys()].map((id) => msIndex.getStoredFields(id)).filter((/** @type {any} */ d) => d.kind === 'verse');
  return verses.length > 0 && !verses.some((/** @type {any} */ d) => inPassage(p, d.bookId, d.chapterNum, d.verseNum));
}

/**
 * Execute a search.
 * @param {string} query
 * @param {{translation?:string, useStopWords?:boolean, synonyms?:boolean, scope?:{bookId?:string,volumeId?:string,chapters?:[number,number]}|null, corpus?:string, limit?:number, perVolume?:number, allWords?:boolean, _corrected?:boolean, _apart?:boolean, _unquoted?:boolean, _printed?:boolean, _topic?:boolean, _story?:boolean, _side?:string|null, _what?:boolean, _typed?:string, signal?:{aborted:boolean}}} [options]
 *   `limit` caps the hits in all, `perVolume` each collection's own (doc.volumeId): a total alone let the Bible's verses fill it.
 *   `signal`: when it is aborted the search stops at its next turn: `aborted: true`, no results.
 *   Those with a "_" are the engine's own: the re-run of a corrected query, of a line as the texts print it (asPrinted) ...
 * @returns {Promise<{parsed:Object|null, results:Array<{score:number, doc:Object, terms?:string[], close?:boolean, placeStart?:number}>, passage?:ReturnType<typeof bestPassage>, parsedTerms?:string[], textQuery?:Object|null, capped?:string[], truncated?:boolean, corrections?:Array<{from:string, to:string}>, nearWords?:Array<{from:string, to:string}>, instead?:Array<{from:string, to:string}>, absent?:string[], lost?:string[], lacks?:{scriptures:string[], volumes:string[]}, stopWordsOnly?:boolean, unquoted?:string, aborted?:boolean, meaningLater?:boolean, speaksOf?:string, meant?:any[], place?: any, side?:string}>}
 *   `capped`: every collection that hit its cap; `truncated`: the total did.
 *   `corrections`: each typed word searched as the nearest indexed one instead ({ from: 'shephard', to: 'shepherd' }).
 *   `nearWords`: a near spelling the search did not use, to offer. `absent`: each typed word that is a real word no text holds;
 *   `instead`: a held word one of those may be a slip of. `lost`: each typed word no text holds, near none it holds.
 *   `lacks`: the typed words no verse says, and those no text of the Volumes says.
 *   `meaningLater`: the meaning model was not ready; whenMeaningReady() says when to ask again. `speaksOf`, `meant`, `place`: ofItsSubject.
 *   `passage`: the Bible story asked for (passages.js); page-order.js places it among the verses.
 *   `side`: that of the book or collection named beside the words (searchNamed).
 */
async function searchWords(query, options) {
  options = options || {};
  let limit = options.limit || 200;
  const corpus = options.corpus || 'all';

  /* The parse goes first: parseReference needs no index, and a reference answers while the index is still being built. Only a
       text query waits for it, below. */
  query = expandContractions(query);
  await readerWords(); // the named passages it may be: a small file, waited for once
  setSearchEdition(editionOf(options)); // a Spanish edition reads its own small words, synonyms and books (search-data.js)
  // (what something is, "what is pentecost", asks for no place by that name: its texts, not the card)
  let parsed = options._what ? parseTextQuery(query) : readReference(query, { corpus });
  if (!parsed) return { parsed: null, results: [] };
  // A command or a structured reference is its card's (the page's), with no text search, unless it may be words too ("rebuke
    // one": ref-parser's alsoText), which are searched under it.
  if (NAV_ONLY_KINDS.has(parsed.kind) && !parsed.alsoText) return { parsed, results: [], parsedTerms: [], textQuery: null };

  await ensureReady(options);
  await warmOriginals();
  await LEXICON.ready();
  await worthReady();
  // a search the screen moved past while it waited to start stops here
  if (options.signal && options.signal.aborted) return { parsed, results: [], aborted: true };
  // rebuild() dropped the index while this search waited: it waits for the new one
  if (!msIndex) return searchWords(query, options);
  if (parsed.kind === 'text' && !options._apart) {
    const printed = asPrinted(query);
    if (printed !== query) return searchWords(printed, { ...options, _apart: true });
  }
  /* A reference typed with words ("john 3 16 for god so loved the world") is the verse's card, and the words beside it are what
       is searched under it (`textQ`). Read here, once the index can say the verse is there. */
  if (parsed.kind === 'text') {
    const edge = edgeReading(query, { corpus }, refFacts());
    if (edge) parsed = edge;
    if (NAV_ONLY_KINDS.has(parsed.kind) && !parsed.alsoText) return { parsed, results: [], parsedTerms: [], textQuery: null };
  }
  if (parsed.kind === 'text' && !options._topic && !options._what && !options._corrected && corpus !== 'volumes' && !(options.scope && options.scope.volumeId) && !/["+]/.test(query)) {
    parsed = headedPassage(query, options.scope && options.scope.bookId) || parsed;
  }
  // inside one book, a line named in another is its words ("man shall not live by bread alone" in Deuteronomy, not Matthew's card)
  const oneBook = parsed.kind === 'named-passage' && options.scope && options.scope.bookId;
  if (oneBook && String(parsed.bookId).replace('-plain', '') !== String(oneBook).replace('-plain', '')) parsed = parseTextQuery(query);
  if (parsed.kind === 'named-passage' && typedPast(query, parsed)) parsed = parseTextQuery(query);
  const typedQ = typeof parsed.text === 'string' && parsed.text.trim() ? parsed.text : query;
  const textQ = parsed.kind === 'named-passage' ? asPrinted(undescribed(typedQ)) : undescribed(typedQ);
  /* A question read by its frame (questionFrame), for the gates that turn the meaning on. Not one some text holds word for
       word ("who do men say that i am"), nor a run too common to settle it (runHolders null), nor one with operators or quotes. */
  let frame = parsed.kind === 'text' && options.useStopWords !== false && !/["+]|(^|\s)-\S/.test(textQ) ? questionFrame(textQ) : null;
  // a topic taken out of its question (search, ask.js) is a subject still: two words or more, the meaning reads it
  const topical = !!options._topic && parsed.kind === 'text' && textQ.split(/\s+/).filter((w) => !isStopTerm(w)).length > 1;
  if (frame) {
    const hs = runHolders(joinApostropheS(kjvEncode(textQ)));
    if (!hs || hs.size) frame = null;
  }
  if (topical && !frame) frame = { frame: '', rest: textQ };

  /* A ranking gives the page a turn whenever SLICE_MS is spent (node ranks in one pass). An index swapped in meanwhile starts
       the search over on it; a search the screen has moved past (`signal` aborted) stops at its next turn. */
  const inUse = msIndex;
  const twinInUse = TWIN_READ;
  const sliced = typeof document !== 'undefined';
  let sliceEnd = now() + SLICE_MS;
  const spent = () => sliced && now() >= sliceEnd;
  /** The page's turn: null to go on, else what this search returns (stopped, or run again on the new index or wording). */
  const pause = async () => {
    await yieldToPage();
    sliceEnd = now() + SLICE_MS;
    if (options.signal && options.signal.aborted) return { parsed, results: [], aborted: true };
    if (msIndex !== inUse || TWIN_READ !== twinInUse) return searchWords(query, options);
    return null;
  };

  /* A bare book name or a passage's name keeps its card and has texts under it: Numbers, Judges, Acts, Job and Mark are words
       too. `parsed` stays the card's kind; `p` is the same query read as text. */
  const navAlso = parsed.kind !== 'text';
  const useStop = options.useStopWords !== false;
  const read = navAlso || textQ !== typedQ ? parseTextQuery(textQ) : parsed;
  /* A word beside a quoted phrase narrows it as a +word does (a small one aside); a phrase and word no text holds together
       fall back to the words unquoted. */
  let p = read.phrase && read.terms && read.terms.length
    ? { ...read, must: read.must.concat(read.terms.map(withoutPossessive).filter((t) => !(useStop && isStopTerm(t)))), terms: [] }
    : read;
  // `allWords`: the reader asked for every match under the card (SearchScreen).
  if (navAlso && !options.allWords) limit = Math.min(limit, NAV_TEXT_LIMIT);
  const D = searchData();
  const terms = (p.phrase ? p.phrase.split(/\s+/) : p.terms.map(withoutPossessive)).concat(p.must);

  // All small words: nothing to search. Not a quoted phrase ("and it was so"), which is those words in that order; one
    // small word in quotes is no run of words.
  const quotedRun = !!p.phrase && kjvEncode(p.phrase).length >= 2;
  /* ...but SMALL_RUN_MIN small words or more, unquoted, are searched as the run, as if quoted; one no text holds is the small
       words alone. */
  // (the words as typed: the parse eats "AND", "OR" and "NOT" typed in capitals as operators)
  const smallRun = useStop && !quotedRun && !p.phrase && !options._unquoted && !p.must.length && !p.mustNot.length &&
    terms.length && terms.every(isStopTerm) && kjvEncode(textQ).length >= SMALL_RUN_MIN ? String(textQ).trim() : '';
  const stopOnly = { parsed, results: [], parsedTerms: [], textQuery: null, stopWordsOnly: true };
  if (smallRun) p = { ...p, phrase: smallRun, terms: [] };
  else if (useStop && !quotedRun && terms.length && terms.every(isStopTerm)) return stopOnly;
  let filtered;
  if (!useStop || terms.length <= 4) filtered = terms.slice();
  else { filtered = terms.filter((t) => !isStopTerm(t)); if (!filtered.length) filtered = terms; }
  if (!filtered.length && !p.phrase) return { parsed, results: [], parsedTerms: filtered, textQuery: p };

  // `ctx` is the run's state, read and written by each stage
  /** @type {any} */ const ctx = { options, p, filtered, D, navAlso, spent, pause, eng: ENGINE };
  searchUnits(ctx);
  const { units } = ctx;

  /* What the reader wants found: a -word is ruled out, not typed, and a +word is its word. With the -word read as typed the
       passage quoted lost its run, and a keyword search became a passage. */
  const wanted = bareNames((p.must && p.must.length) || (p.mustNot && p.mustNot.length) ? wantedQuery(textQ) : textQ);
  /* A word or two is a keyword search, and a word in a title the strongest sign of the text meant. More is a passage or a title
       typed out, and the original of a passage comes before the texts that reprint it. */
  const STOP_TRIMMED = D.STOP_WORDS_TRIMMED;
  const contentWords = p.phrase
    ? kjvEncode(p.phrase).filter((t) => !(STOP_TRIMMED && STOP_TRIMMED.has(t))).length
    : units.filter((u) => u.literal && !isStopTerm(u.term)).length;
  const keyword = contentWords <= KEYWORD_CONTENT_WORDS && kjvEncode(p.phrase || wanted).length <= KEYWORD_WORDS;
  // One BM25 search per unit; accumulate score + coverage bitmask: search/stage-match.js
  Object.assign(ctx, { keyword, wanted, printed: !!options._printed });
  { const r = await matchWords(ctx); if (r) return r; }
  const { scoreMap, matchedTerms, docLookup } = ctx;
  // THE TYPO FALLBACK: search/stage-typo.js
  { const r = await typoFallback(ctx); if (r) return r; }
  /** @type {Array<{from: string, to: string}>} */ const corrections = ctx.corrections;
  /* A corrected query is searched as that query, with the synonyms, forms and phrase ranking it gets when typed. */
  if (corrections.length && !options._corrected) {
    const fixedQuery = applyCorrections(query, corrections);
    if (fixedQuery !== query.trim()) {
      const again = await searchWords(fixedQuery, { ...options, _corrected: true });
      return { ...again, corrections: corrections.concat(again.corrections || []) };
    }
  }

  // THE WORDS' RANKING: search/stage-rank.js
  { const r = await rankWords(ctx); if (r) return r; }
  const { rankedIds, run } = ctx;
  // a quote remembered with its slips
  { const r = await alignQuote(ctx); if (r) return r; }
  // THE VERSES THAT MATTER MOST, for a word or a topic: search/worth.js
  byWorth(ctx);

  rankedIds.sort((a, b) => scoreMap[b] - scoreMap[a]);

  // Post-ranking filters + dedup + cap.
  const out = [];
  /** @type {Map<any, string>} */ const idOf = new Map();
  const seen = Object.create(null);
  // A quoted phrase and +/- words match words, on the index's own tokens: no "art" in "heart", and "Lord’s" either way.
  const phraseToks = p.phrase ? kjvEncode(p.phrase) : null;
  const hasMust = !!(p.must && p.must.length);
  const hasMustNot = !!(p.mustNot && p.mustNot.length);
  const mustToks = hasMust ? p.must.map((t) => kjvEncode(t)) : [];
  const mustNotToks = hasMustNot ? p.mustNot.map((t) => kjvEncode(t)).filter((run) => run.length) : [];
  const scope = options.scope || null;
  const scopeBookId = scope && scope.bookId ? scope.bookId : null;
  const scopeVolumeId = scope && scope.volumeId ? scope.volumeId : null;
  const [fromCh, toCh] = (scope && scope.chapters) || [0, Infinity];
  const corpusFilter = corpus === 'all' ? null : corpus;
  const perVolume = options.perVolume || 0;
  const volCount = Object.create(null);
  const capped = Object.create(null);

  /* ONE TEST OF WHAT A SEARCH MAY SHOW: every document, those the meaning search and originalsFirst bring too, passes `allowed`
       (the reader's collection and scope, and the quoted, + and - words), shows once, and counts in its collection's cap. */
  const inScope = (/** @type {any} */ d) => (!corpusFilter || d.corpus === corpusFilter) &&
    (!scopeBookId || (d.bookId === scopeBookId && (!fromCh || (d.chapterNum >= fromCh && d.chapterNum <= toCh)))) && (!scopeVolumeId || d.volumeId === scopeVolumeId);
  /* ...read in the token store, which holds text and title; a heading and a ref are read apart, with the title, where the
       store has not the run. */
  const S = storeNow();
  const asIds = (/** @type {string[]} */ run) => run.map((t) => { const id = S && S.ids.get(t); return id === undefined || id === null ? -1 : id; });
  /** A phrase or a word as typed, and with what the texts print with a hyphen in its parts ("+bethel": Beth-el). */
  const ways = (/** @type {string[]} */ run) => [...new Set([run, inParts(run)])].map((r) => ({ run: r, ids: asIds(r) }));
  const phraseWays = phraseToks ? ways(phraseToks) : [], mustWays = mustToks.map(ways), mustNotWays = mustNotToks.map(ways);
  const holdsWords = (/** @type {any} */ d) => {
    if (!phraseToks && !hasMust && !hasMustNot) return true;
    const sid = S ? storeSpan(S, d.id) : null;
    if (!S || sid === null) {
      /* read as the store reads it: the phrase and + words in the KJV wording too */
      const own = kjvEncode((d.text || '') + ' ' + (d.title || '') + ' ' + (d.heading || '') + ' ' + (d.ref || ''));
      const twin = phraseToks || hasMust ? withKjv(msIndex, msIndex && msIndex._idToShortId.get(d.id), kjvEncode((d.text || '') + ' ' + (d.title || ''))) : [];
      const gap = twin.indexOf(TWIN_SEP);
      return wordsHeld(own, gap < 0 ? [] : twin.slice(gap), phraseToks, hasMust ? mustToks : [], mustNotToks);
    }
    /** @type {string[]|null} */ let side = null;
    const sideToks = () => side || (side = d.heading || d.ref ? kjvEncode((d.title || '') + ' ' + (d.heading || '') + ' ' + (d.ref || '')) : []);
    const holds = (/** @type {ReturnType<typeof ways>} */ typed, own = false) => typed.some(({ run, ids }) => storeWordsAt(S, sid, ids, own) >= 0 || hasTokenRun(sideToks(), run));
    if (phraseToks && !holds(phraseWays)) return false;
    if (!mustWays.every((w) => holds(w))) return false;
    // a -word in the words the card shows alone
    return !mustNotWays.some((w) => holds(w, true));
  };
  const allowed = (/** @type {any} */ d) => inScope(d) && holdsWords(d);
  /** A text not shown yet, marked shown (the dedup). */
  const fresh = (/** @type {any} */ d) => {
    const key = dedupKey(d);
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  };

  /* A text holding only the small words answers nothing ("rapture of the church" listed 1,726, most of them for "of the").
       Kept: the typed words in a row or nearly, a word in none by its other forms ("yahusha"), and a topic's own verses. */
  const { termMask, kjvMask, saidIn, runAt, nearOf } = ctx;
  const content = contentBits(units), told = content & (saidIn.scriptures | saidIn.volumes) || content;
  const small = (/** @type {string} */ id) => !!told && id in termMask && !((termMask[id] | (kjvMask[id] || 0)) & told) && !(id in runAt) && !((nearOf[id] || 0) >= NEAR_PHRASE_MIN);

  let h = 0;
  for (; h < rankedIds.length && out.length < limit; h++) {
    if (spent()) { const r = await pause(); if (r) return r; }
    const id = rankedIds[h];
    const doc = docLookup[id];
    if (!doc || !inScope(doc) || (small(id) && !(ctx.inTopic && ctx.inTopic({ doc })))) continue;
    // Before the word filters, which read the whole doc: a full collection costs nothing more to pass over. (A doc the filters
        // would have refused can mark it capped, so "400+" may mean exactly 400; never fewer.)
    const vid = doc.volumeId || '';
    if (perVolume && (volCount[vid] || 0) >= perVolume) { capped[vid] = true; continue; }
    if (!holdsWords(doc) || !fresh(doc)) continue;
    volCount[vid] = (volCount[vid] || 0) + 1;
    const entry = { score: scoreMap[id], doc: reshapeDoc(doc), terms: matchedTerms[id] || [] };
    idOf.set(entry, id);
    out.push(entry);
  }
  /** What the words found; the meaning and originalsFirst bring in more below. */
  const byWords = new Set(out);
  // THE TITLES NAMED: search/stage-titles.js
  Object.assign(ctx, { out, idOf, matchedTerms, allowed, fresh });
  titlesStage(ctx);
  // THE MEANING, fused with the words: search/stage-meaning.js
  Object.assign(ctx, { parsed, frame, corpusFilter, scopeBookId, scopeVolumeId,
    inUse, twinInUse, rerun: () => searchWords(query, options) });
  { const r = await meaningFuse(ctx); if (r) return r; }
  keepTopic(ctx);   // a known topic's verses lead the verses still (worth.js)
  /** @type {Awaited<ReturnType<typeof semanticDocs>>} */ const sem = ctx.sem;
  /** The model was not ready: the words' order stands, and says the meaning comes later. */
  const meaningLater = ctx.meaningLater;
  if (meaningLater && meaningHeld) { meaningHeld = false; void startSemantic(); }
  // the original before its reprint, the collections' caps, Matthew once ("a letter about ..." describes the letter: its
    // original leads, as for a quote)
  Object.assign(ctx, { typedQ, topical: !!options._topic && options._side !== 'volumes', inScope, perVolume, capped });
  originalsStage(ctx);
  keepTopic(ctx);   // (and once an original has taken its reprint's place)
  sureMeaning(ctx);
  // UNDER A PASSAGE OPENED BY ITS NAME, the story's own first: search/stage-passage.js
  Object.assign(ctx, { limit, told, short: navAlso && !options.allWords, story: navAlso || scope || corpus === 'volumes' ? null : storyOf(textQ) });
  if (!scope) passageStage(ctx);
  // THE RESULTS FINISHED, cut to the limit, landed and marked: search/stage-finish.js
  Object.assign(ctx, { limit, phraseToks, S, sem, byWords });
  { const r = await finishResults(ctx); if (r) return r; }
  /** Texts were left past the limit. */
  const over = ctx.over;
  /* A quoted phrase nothing holds is searched as its words, and `unquoted` names it, so the screen can say so. */
  if (smallRun) return out.length ? { parsed, results: out, parsedTerms: [], textQuery: { ...p, phrase: null, run: smallRun.trim().replace(/\s+/g, ' ').toLowerCase() }, capped: Object.keys(capped), truncated: over || (out.length >= limit && h < rankedIds.length), corrections, nearWords: ctx.nearWords || [], meaningLater } : stopOnly;
  if (p.phrase && !out.length && !options._unquoted) {
    const again = await searchWords(String(query).replace(/["\u201C\u201D\u201E\u201F]/g, ' '), { ...options, _unquoted: true });
    if (again.results && again.results.length) return { ...again, unquoted: p.phrase };
  }
  return { parsed, results: out, passage: passageFor(ctx, corpus), parsedTerms: filtered, textQuery: run ? { ...p, run } : p, capped: Object.keys(capped), truncated: over || !!ctx.leftOut || (out.length >= limit && h < rankedIds.length), corrections, nearWords: ctx.nearWords || [], absent: ctx.absent || [], lost: ctx.lost || [], instead: ctx.instead || [], lacks: lacking(ctx), speaksOf: ctx.speaksOf, meant: ctx.meant, place: ctx.place, meaningLater };
}

/** The typed words that say something, a bit each, as termMask holds them. @param {any[]} units */
const contentBits = (units) => units.reduce((m, u) => (u.literal && u.origin < 31 && !isStopTerm(u.term) ? m | (1 << u.origin) : m), 0);
/** The typed words no verse says, and those no text of the Volumes says; a word no text says (`absent`) is in neither. */
function lacking(/** @type {any} */ ctx) {
  const { saidIn, units } = ctx;
  const any = contentBits(units) & (saidIn.scriptures | saidIn.volumes);
  const of = (/** @type {number} */ said) => units.filter((/** @type {any} */ u) => u.literal && u.origin < 31 && (any & ~said) >> u.origin & 1).map((/** @type {any} */ u) => u.term);
  return { scriptures: of(saidIn.scriptures), volumes: of(saidIn.volumes) };
}

/* A book or collection named beside the words ("malachi tithes", "faith in hebrews", "sabbath volume 3"): the rest of the words
   are searched in it, beside the query as typed, and all its texts holding as many of them come first. The plain reading
   stands when its lead holds more of the words, or holds them typed in a row ("john the baptist"). */
/** How many of the place's texts lead, at most. */
const SCOPE_LIFT = 60;
/** A text's identity across two searches (each reshapes its own documents). @param {any} d */
const docKey = (d) => (d.kind === 'verse' ? 'v|' + (d.bookId === 'matthew-plain' ? 'matthew' : d.bookId) + ':' + d.chapterNum + ':' + d.verseNum
  : [d.kind, d.volumeId, d.letterId, d.studyChapterId, d.heading, d.title].join('|'));
/** A title's or a name's words, lower case, apostrophes and accents off, any other mark a space. @param {string} t */
const nameWords = (t) => foldAccents(String(t || '').toLowerCase()).replace(/['‘’]/g, '').split(/[^a-z0-9]+/).filter(Boolean).join(' ');
/** A line as the names search knows are looked up; none for one in quotes, which is those words alone. @param {string} q */
const asName = (q) => (/["\u201C-\u201F]/.test(q) ? '' : nameWords(q));

/**
 * Everyday words: "horoscope", "gambling", "purgatory" are in no letter, which say new age, covetousness and the state of the
 * dead. A search for one is a search for the other (search-words.json `everyday`), the verses the typed word's own (worth.js
 * `_typed`) or those of the topic its row names. The whole search only: inside a longer one the meaning reads the word.
 * @param {string} q @returns {[string, string?]|undefined}  the letters' word, and the verses' topic
 */
const everyday = (q) => { const of = searchData().EVERYDAY || {}, name = asName(q); return of[name] || of[isOf(name.replace(/^the /, ''))]; };
/** The passage a person or a place typed by name alone is told in (search-words.json `people`). @param {string} q */
const storyOf = (q) => (searchData().PEOPLE || {})[asName(q).replace(/^the /, '')] || null;
/** The most words of a name on the list. */
const EVERYDAY_LONGEST = 5;
/**
 * A longer line with an everyday word no text says, searched in the letters' words for it ("russia and israel" as nations and
 * israel), and as the everyday word alone when nothing else in the line is said ("horoscope and tarot") or only the one word
 * beside it ("stress at work"). `r` when it has none, or more is said beside it ("is the vaccine the mark of the beast").
 * @param {string} query @param {any} r  the line as searched @param {any} options @returns {Promise<any>}
 */
async function inTheirWords(query, r, options) {
  const o = options || {}, unsaid = [...(r.absent || []), ...(r.lost || []), ...(r.corrections || []).map((/** @type {any} */ c) => c.from)];
  if (!unsaid.length || o.asTyped || o.scope || (r.asked && r.asked.from)) return r;
  if (subjectOf(query)) return { ...r, absent: [], lost: [] };   // (a subject's own name has its letters, whatever word of it none says: "unsaved family")
  const plain = r.asked ? r.asked.topic : expandContractions(query);
  const words = asName(undone(plain)).split(' '), gone = new Set(unsaid.map(asName)), theirs = new Set(), typed = new Set(), line = [];
  for (let i = 0; i < words.length; i++) {
    let n = Math.min(words.length - i, EVERYDAY_LONGEST), run = '', to;
    for (; n && !to; n--) { run = words.slice(i, i + n).join(' '); to = words.slice(i, i + n).some((w) => gone.has(w)) ? (searchData().EVERYDAY || {})[run] : undefined; }
    if (to) { typed.add(run); if (!theirs.has(to[0])) line.push(to[0]); theirs.add(to[0]); i += n; } else if (!gone.has(words[i])) line.push(words[i]);
  }
  if (!typed.size) return r;
  const said = [...new Set([...theirs].flatMap((t) => t.split(' ')).filter((w) => !isStopTerm(w)).map(lemma))];
  const more = line.filter((w) => !theirs.has(w) && !isStopTerm(w) && !said.includes(lemma(w)) && !/^(?:vs|versus)$/.test(w)).map(lemma);
  // (two words or more beside it are said as well: "climate change and the end times" is no line of pollution alone)
  const has = (/** @type {any} */ e) => { const t = kjvEncode(e.doc.title + ' ' + e.doc.text).map(lemma); return [...said, ...(more.length > 1 ? more : [])].every((w) => t.includes(w)); };
  const [first] = typed, whole = more.length || theirs.size > 1 ? line.join(' ') : '', t = whole ? await searchTopic(whole, options) : null;
  const found = t && (t.aborted || (t.results[0] && has(t.results[0]))) ? t : more.length > 1 ? null : await searchTopic(first, options);
  if (!found || found.aborted || !found.results.length) return found && found.aborted ? found : r;
  // (the page names the words that were changed: Showing nations for "russia")
  if (found === t) return { ...t, asked: { topic: whole, side: null, says: [...theirs].join(' and '), from: [...typed].join(' and ') } };
  return { ...found, asked: { topic: found.asked ? found.asked.topic : first, side: null, from: query.trim() } };
}
/** Said by more letters than this, a word on the list is the letters' word as well, searched as typed. */
const SAID_FEW = 5;

const ASKS = /^(?:who|what) (?:is|are|was|were) /;
/** Whether a text is titled with the question typed, or nearly ("who was first": "Who Is First"): it is that text, no topic.
 *  @param {string} q @returns {boolean} */
function titleAsks(q) {
  const read = (/** @type {string} */ s) => { const t = s.toLowerCase(); return ASKS.test(t) ? kjvEncode(t.replace(ASKS, '')).filter((w) => !isStopTerm(w)) : []; };
  const typed = read(q);
  const near = (/** @type {string} */ a, /** @type {string} */ b) => { const n = Math.min(a.length, b.length); let i = 0; while (i < n && a[i] === b[i]) i++; return a === b || (n >= 4 && i >= n * 0.75); };
  for (const f of typed.length ? msIndex._storedFields.values() : []) {
    if (!f || f.kind === 'verse' || !f.title) continue;
    const t = read(f.title);
    if (t.length === typed.length && t.every((w, i) => near(w, typed[i]))) return true;
  }
  return false;
}

/** A text of the index as a result, opened where it says `words`; a verse without them where its marks are. @param {string|undefined} id @param {string} words @param {any} more */
function resultAt(id, words, more) {
  const f = id && msIndex && msIndex.getStoredFields(id);
  if (!f) return null;
  const doc = reshapeDoc(f);
  return { score: 0, doc, terms: [], ...((words || doc.kind !== 'verse') && { placeStart: Math.max(0, String(doc.text).indexOf(words)) }), ...more };
}

/**
 * A search that is a date: the letters of it, each saying its date, or the nearest (letter-dates.js); null for a year with none.
 * @param {string} query @param {import('./letter-dates.js').LetterDate} when
 */
function searchDate(query, when) {
  const { letters, exact } = lettersOf(when, searchData(), window);
  const results = letters.map((l) => resultAt(unitId(l.unit), '', { dated: l.date })).filter(Boolean);
  return results.length ? { parsed: { kind: 'text', text: query }, results, parsedTerms: [], textQuery: null, capped: [], corrections: [], dated: { label: when.label, exact, n: results.length, ...(when.end && { end: true }) } } : null;
}

/**
 * Execute a search: a question about a topic as the topic (ask.js), an everyday word as the letters' own for it, any other as
 * typed (`options.asTyped`: always so).
 * @param {string} query
 * @param {Parameters<typeof searchWords>[1] & { asTyped?: boolean }} [options]
 * @returns {Promise<Awaited<ReturnType<typeof searchWords>> & { asked?: { topic: string, side: string | null, from?: string, says?: string }, dated?: { label: string, exact: boolean, n: number, end?: boolean }, word?: { no: string, root: string, said: string, times: number, also?: { no: string, said: string }[] }, added?: boolean, without?: string[] }>}
 *   `asked`: the topic searched in place of what was typed (`from`: the everyday word it stands for) and the side it named,
 *   which the page shows first. `word`: the Hebrew or Greek word whose verses these are. `without`: the sides whose texts did not load.
 */
async function search(query, options) {
  const spoken = await inTongue(query, options);
  if (spoken) return spoken;
  const names = searchData().ORIGINAL || {}, typed = asName(query), no = numberTyped(query) || names[nameTyped(typed, names)], sought = no || (/^["\u201C-\u201F]/.test(query) ? null : askedFor(nameWords(query)));
  const word = sought ? await originalWord(sought, options) : null;
  if (!word) return inEnglish(query, options);
  if (options && options.signal && options.signal.aborted) return { parsed: null, results: [], aborted: true };
  const name = nameTyped(typed, names) || (sought === no ? '' : listedName(word.no, names));
  const r = name ? await inEnglish(name, options) : { parsed: parseTextQuery(query), results: [], parsedTerms: [], textQuery: null, capped: [], corrections: [] };
  return r.aborted ? r : word.verses ? inTheOriginal(r, word) : name ? r : { ...r, without: ['scriptures'] };
}

/** A word of the Hebrew or Greek by Strong's number or its English (original-word.js); null when there is no such word, or the Bible is not searched.
 *  No `verses`: its files did not come. @param {string|{ tongue: string, english: string }} sought @param {any} options @returns {Promise<any>} */
async function originalWord(sought, options) {
  const o = options || {}, at = o.scope || {};
  if (o.corpus === 'volumes' || (at.volumeId && at.volumeId !== 'bible')) return null;
  await ensureReady(o);
  const ids = verseIds(), bookId = at.bookId === 'matthew-plain' ? 'matthew' : at.bookId;
  const verseAt = (/** @type {[string, number, number]} */ [book, c, v]) => {
    const b = book === 'matthew-plain' ? 'matthew' : book;
    return (!bookId || b === bookId) && (!at.chapters || (c >= at.chapters[0] && c <= at.chapters[1])) ? resultAt(ids.get([b, c, v].join(':')) || '', '', {}) : null;
  };
  /** @type {any} */ let timer = 0;
  const late = new Promise((done) => { timer = setTimeout(() => done({}), COMES_MS); });
  const share = (/** @type {string} */ w) => docFreq(w) / msIndex.documentCount, found = typeof sought === 'string' ? wordsVerses(sought, verseAt, share) : wordFor(sought, verseAt, share, searchData().ORIGINAL_OF || {});
  return Promise.race([found.catch((e) => { othersFault(e); return {}; }), late]).finally(() => clearTimeout(timer));
}

/** A search of the English texts: everything but a line in another tongue, or a word of the original's.
 *  @param {string} query @param {Parameters<typeof search>[1]} [options] @returns {ReturnType<typeof search>} */
async function inEnglish(query, options) {
  // (asked first: the worker answers them before it reads what is typed for its meaning)
  /** @type {ReturnType<typeof otherBibles>} */ let others = null;
  try { others = otherBibles(query, options); } catch (e) { othersFault(e); }
  const line = await typedLine(query, options);
  // a word half typed is no word yet: those before it are searched, and what holds the line so far leads what they find
  const as = /** @type {any} */ (await searchTopic((line && line.ask) || query, line && line.ask ? { ...options, asTyped: true } : options));
  const r = as.aborted || line ? as : await ofItsSubject(query, await inTheirWords(query, as, options), options);
  if (r.aborted) return r;
  const list = line ? lineFirst(r, line) : r, without = stats.without || [];
  // (his own Bible not there, the others do not stand in for it; and a question the letters answer is no line of theirs: "is god real" is not
  // the opening of "Is God really able…")
  const answered = !line && r.asked && r.asked.from && /^(?:is|are|was|do|does|did|can|will|should|who|what|when|where|why|how)\b/i.test(query.trim());
  const found = others && !answered && !without.includes('scriptures') ? await askedOfOthers(list, others, line, query, options).catch((e) => { othersFault(e); return list; }) : list;
  const said = saidFirst(found, applyCorrections(expandContractions(query), found.corrections || []));
  return { ...said, ...(without.length && { without }) };
}

/** The Bible the last line typed in its language still waits for. @type {Promise<boolean>|null} */ let coming = null;
/** A line typed in Spanish, Greek or Hebrew, in the app's Bible of that language (other-tongues.js); null for any other.
 *  `comes`: that Bible is on its way, and the page waits for it: no English text answers in its place. `without`: it did not come.
 *  @param {string} query @param {any} options @returns {Promise<any>} */
async function inTongue(query, options) {
  coming = null;
  const o = options || {}, at = o.scope || {};
  if (o.corpus === 'volumes' || (at.volumeId && at.volumeId !== 'bible') || !bibleTyped(query, () => false)) return null;
  await ensureReady(o);
  const code = bibleTyped(query, (w) => docFreq(w) > 0), bookId = at.bookId === 'matthew-plain' ? 'matthew' : at.bookId;
  if (!code || code === editionOf(o)) return null;
  const { found, ...late } = /** @type {Awaited<ReturnType<typeof inItsBible>>} */ (await inItsBible(query, code).catch((e) => { othersFault(e); return { found: [] }; }));
  if (o.signal && o.signal.aborted) return { parsed: null, results: [], aborted: true };
  const none = { parsed: parseTextQuery(query), results: [], parsedTerms: [], textQuery: null };
  if (late.coming) { coming = late.coming; return { ...none, comes: true }; }
  if (late.gone) return { ...none, without: ['scriptures'] };
  if (!found.length && code !== 'orig') return null;
  const ids = verseIds(), here = found.filter(({ place: [b, c] }) => (!bookId || b === bookId) && (!at.chapters || (c >= at.chapters[0] && c <= at.chapters[1])));
  const results = here.slice(0, o.limit || 200).map((f) => resultAt(ids.get(f.place.join(':')) || '', '', { wording: code, words: f.text, marks: f.marks, close: true, ...(f.says && { says: true }) })).filter(Boolean);
  return { ...none, results, spoken: code };
}

/** The other translations are more, never a condition: a fault of theirs leaves the search as it was. @param {unknown} e */
function othersFault(e) { if (typeof DiagnosticLog !== 'undefined') DiagnosticLog.warn('search', 'the other translations were not asked: ' + e); }
/** The finished search with what the app's other translations say of it.
 *  @param {any} list @param {NonNullable<ReturnType<typeof otherBibles>>} others @param {Awaited<ReturnType<typeof typedLine>>} line @param {string} query @param {any} options */
async function askedOfOthers(list, others, line, query, options) {
  const signal = options && options.signal, got = await others(signal), slips = !got.late && (list.corrections || []).length > 0 && !list.corrections.some((/** @type {any} */ c) => c.from === 'un' + c.to);   // ("unanswered prayer" is no slip of "God answered prayer")
  // slips of the keys, and no Bible has it as typed (two words without their space are none): the line as it was meant
  const meant = slips && (got.found.every((f) => f.how === 'near') || list.corrections.every((/** @type {any} */ c) => c.to.replace(/ /g, '') === c.from)) ? applyCorrections(expandContractions(query), list.corrections) : '';
  const again = meant ? otherBibles(meant, options) : null;
  if (again) return inOtherBibles(list, await again(signal), null, meant, true);
  // a line typed with its book ("the lord will keep your life in psalms") is asked for without it, there
  const at = got.late || got.found.some((f) => f.how !== 'words') || (options && options.scope) ? null : scopeWord(query), books = (at && at.books) || [];
  const there = books.length ? otherBibles(/** @type {any} */ (at).rest, { ...options, scope: { bookId: books.length > 1 ? undefined : books[0] } }) : null;
  if (there) {
    const g = await there(signal), found = g.found.filter((f) => f.how !== 'words' && books.includes(f.place[0]));
    if (g.late || found.length) return inOtherBibles(list, { ...g, found }, null, /** @type {any} */ (at).rest);
  }
  // ...and a word another Bible prints is none: "shofar" was searched for suffer
  const own = slips && !meant && !line ? await searchTopic(query, { ...options, _printed: true }) : list;
  return own.aborted ? own : inOtherBibles(own, got, line, query);
}

/** The Bible whose words a restored-name edition has, as wordings.js names them. @type {Record<string, string>} */
const PLAIN_OF = { rnkjv: 'nkjv', rkjv: 'kjv' };
/** The Bible he reads, in the Old Testament and in the New. @param {any} options @returns {[string, string]} */
function readsIn(options) {
  const code = shownEdition(editionOf(options)), nt = ntOf(code);
  return [PLAIN_OF[code] || code, PLAIN_OF[nt] || nt];
}
/** What the app's other translations word as typed (other-bibles.js); null for a search that is no line of the Bible's. @param {string} query @param {any} options */
function otherBibles(query, options) {
  const o = options || {}, at = o.scope || {};
  if (o.corpus === 'volumes' || (at.volumeId && at.volumeId !== 'bible') || /^(?:ref-|command)/.test((readReference(query, o) || {}).kind || '') || (!o.asTyped && readDate(expandContractions(query)))) return null;
  const [own, ownNew] = readsIn(o);
  return askOthers({ typed: String(query).trim(), own, ownNew, small: [...searchData().STOP_WORDS_TRIMMED], book: at.bookId === 'matthew-plain' ? 'matthew' : at.bookId, chapters: at.chapters }, ALIGN_LEXICON, searchData().STOP_WORDS);
}
/**
 * The finished search with what they found (other-bibles.js withOthers).
 * @param {any} r @param {{ found: import('./other-bibles.js').Other[], late?: boolean }} got @param {Awaited<ReturnType<typeof typedLine>>} line @param {string} query @param {boolean} [mended]  `query` is not as typed: its slips are mended
 */
function inOtherBibles(r, got, line, query, mended = false) {
  if (got.late) return { ...r, othersLate: true };
  const p = r.textQuery || r.parsed || {}, quoted = !!(p.phrase || r.unquoted) && lineAsCompared(query).length > 1;
  if ((p.must || []).length || (p.mustNot || []).length) return r;   // (words left out, or insisted on, are looked for in his own; a story asked for by its name, a date, and what a reader says
    // of himself have their own answers)
  const named = r.dated || (r.asked && r.asked.from) || (r.parsed && r.parsed.kind !== 'text');
  const [first, second] = readsIn({ translation: stats.translation }), own = (/** @type {[string, number, number]} */ p) => ((searchData().NT_BOOK_IDS || []).includes(p[0]) ? second : first);
  const found = got.found.filter((f) => (f.how === 'line' ? f.in !== own(f.place) : !(named || quoted)));
  if (!found.length || !msIndex) return r;
  // (a story's name that a verse elsewhere says as well, "the first fruits of the Spirit": after the story's own)
  const story = r.parsed && r.parsed.kind === 'named-passage' ? r.parsed : null;
  const at = (/** @type {[string, number, number]} */ p) => p.join(':'), ids = verseIds();
  const content = lineAsCompared(query).filter((w) => !isStopTerm(w)).map(lemma), run = joinApostropheS(kjvEncode(expandContractions(query)));
  // the texts that say it: those the line found, else any that has the words in a row; words too common to tell are in his own
  const inRow = line || found[0].how === 'words' ? null : runHolders(rowOf(run), 2);
  if (!line && !inRow && found[0].how === 'line') return r;
  const none = (/** @type {any[]} */ ...xs) => xs.every((x) => !x || !x.length);
  const lacks = mended ? '' : !none(r.corrections, r.absent, r.lost) ? 'texts' : !none((r.lacks || {}).scriptures) ? 'verses' : '';
  // (a phrase the Study Bible's Matthew alone has is none of his own Bible's: "do not be afraid" beside the King James)
  const held = line ? line.held : new Set([...(inRow || new Map()).keys()].flatMap((id) => {
    const f = msIndex.getStoredFields(id);
    return f.kind === 'verse' && f.bookId === 'matthew' && ids.get(at(['matthew', f.chapterNum, f.verseNum])) !== id ? [] : [docKey(f)];
  }));
  if (found[0].how === 'near' && held.size) return r;   // (a text of his own says it as typed)
  // (words in quotes that only another Bible says in a row are its verses, and nothing else)
  const results = withOthers(r.unquoted ? [] : r.results, found, {
    long: run.length >= LINE_LEADS && content.length > 3,
    few: run.length < 3,
    aside: !!storyOf(query) || (!!story && !found.some((f) => inPassage(story, ...f.place))),
    words: run.length,
    telling: content.length,
    lacks,
    begins: (text, [book, , verse]) => {
      const l = lineAsCompared(query), all = openings(text, book, verse).map((t) => textAsCompared(t.split(/\s+/)).toks);
      return (all.find((t) => [0, 1].some((i) => l.every((w, k) => t[i + k] === w))) || []).length;
    },
    own,
    key: (e) => docKey(e.doc),
    keyOf: (p) => 'v|' + at(p),
    entry: (f) => {
      const id = ids.get(at(f.place));
      if (id) return resultAt(id, '', {});
      // a verse his own Bible leaves out (Acts 8:37 in the BSB): as the one before it, in the words found
      const [b, c, n] = f.place;
      let k = n - 1;
      while (k > 0 && !ids.get(at([b, c, k]))) k--;
      const beside = k > 0 ? resultAt(ids.get(at([b, c, k])), '', {}) : null;
      return beside && { ...beside, doc: { ...beside.doc, verseNum: n, ref: String(beside.doc.ref).replace(/\d+$/, String(n)), text: f.text } };
    },
    holds: (e) => held.has(docKey(e.doc)),
    all: (e) => { if (e.kjvWording) return true; const t = new Set(kjvEncode(String(e.doc.text)).map(lemma)); return content.every((w) => t.has(w)); },
    worth: (p) => worthOf(...p),
  });
  // (a word they have is no slip, and is said)
  const all = !mended && found[0].how !== 'near';
  // (a story found whole comes after a verse that is the line itself: withPassage)
  const passage = r.passage && results[0] && (results[0].wording || results[0].says) ? { ...r.passage, place: Math.max(1, r.passage.place) } : r.passage;
  return { ...r, results, passage, ...(all && { corrections: [], absent: [], lost: [], instead: [], nearWords: [], unquoted: undefined, lacks: r.lacks && { ...r.lacks, scriptures: [] } }) };
}

/**
 * The typed words as a line, and the texts that hold it (typed-line.js): null for a reference, a command, a date, a line no text
 * holds, and words too few to be more than a name.
 * @param {string} query @param {any} options
 * @returns {Promise<{ held: Map<string, { id: string, at: number, on: boolean, kjv: boolean }>, run: string[], half: string, ask: string }|null>}
 *   `half`: the words before one half typed; `ask`: those to search in place of what is typed
 */
async function typedLine(query, options) {
  const plain = expandContractions(query).trim(), o = options || {};
  // (a lone "s" is a word begun, "My s", unless an apostrophe is before it)
  const toks = kjvEncode(plain), own = / s$/i.test(plain) ? toks.pop() : '';
  let run = joinApostropheS(toks), last = own || run.pop();
  if (!last || !run.length) return null;
  const kind = (readReference(query, o) || {}).kind || '';
  if (/^(?:ref-|command)/.test(kind) || (!o.asTyped && readDate(plain))) return null;
  await ensureReady(o);
  await warmOriginals();
  if (!own) { run = [...rowOf([...run, last])]; last = /** @type {string} */ (run.pop()); }
  const S = storeNow();
  if (!S || (o.signal && o.signal.aborted)) return null;
  const ids = S.ms._documentIds, fields = S.ms._storedFields, places = verseIds();
  const next = (/** @type {number} */ sid) => {
    const f = fields.get(sid);
    if (!f || f.kind !== 'verse') return undefined;
    const b = f.bookId === 'matthew-plain' ? 'matthew' : f.bookId;
    const id = places.get(b + ':' + f.chapterNum + ':' + (f.verseNum + 1)) || places.get(b + ':' + (f.chapterNum + 1) + ':1');
    return id === undefined ? undefined : S.ms._idToShortId.get(id);
  };
  /** @type {ReturnType<typeof lineHolders>} */ const all = new Map();
  const look = (/** @type {string[]} */ words, /** @type {(word: string) => number} */ ends) => {
    const head = words.length ? runIds(S, words) : null;
    for (const [sid, h] of head ? lineHolders(S, head, ends, S.ids.get(TWIN_SEP), next) : []) if (!all.has(sid) || h.whole) all.set(sid, h);
  };
  // The last word as its letters stand, and as what it may become is read ("tw" is 2, 12 or 20, "for ev" forever). A number is
    // printed in every text; the King James's words are looked for where no text goes on so.
  const [, word = '', letters = ''] = /(?:^|[^a-z0-9'\u2018\u2019\u02bc]|([a-z]+)[\s-]+)([a-z0-9]+)$/.exec(plain.toLowerCase()) || [], begun = own || letters;
  const before = own || !begun ? run : rowOf(joinApostropheS(kjvEncode(plain.slice(0, -begun.length)))), same = before.join(' ') === run.join(' ');
  const { alone, one } = readAs(begun || last, word);
  for (const old of [false, true]) {
    const may = (/** @type {string[]} */ words) => words.filter((w) => old || /\d/.test(w)), a = may(alone), b = may(one);
    look(before, (w) => (w === begun || (same && w === last) ? 2 : +(w.startsWith(begun || last) || a.includes(w))));
    if (!same) look(run, (w) => 2 * +(w === last));
    if (b.length) look(before.slice(0, -1), (w) => +b.includes(w));
    if (all.size) break;
  }
  // (small words with one other are no name either: "then he sent", "walk in the")
  const small = run.every(isStopTerm), long = run.length + 1 >= LINE_LEADS || run.concat(last).filter((w) => !isStopTerm(w)).length < 2;
  // The last word is typed whole when a text says the line with it, it is a word of some length, or the line is a name search
    // knows ("the lions den"). A line that is a name, said whole, is ranked as one; a last word of a letter or two may go on yet.
  const size = (/[^\s\u2014-]+$/.exec(plain) || [''])[0].length;   // (as typed: "three" is read as 3)
  const two = run.length < LINE_MIN - 1, said = [...all.values()].some((h) => h.whole);
  const whole = said || kind === 'named-passage' || !!everyday(plain) || (size > 3 && !(two && small) && termExists(last));
  if (!all.size || (said && !long && size > 2)) return null;
  // (two words are a line while the second is typed, a small one with some letters of the next; "he leads" and "my peace" are one still)
  if (two && ((small && (size < 3 || isStopTerm(last))) || (whole && !SOMEONE.test(run[0])))) return null;
  const corpus = o.corpus && o.corpus !== 'all' ? o.corpus : '', at = o.scope || {}, [from, to] = at.chapters || [0, Infinity];
  /** @type {Map<string, any>} */ const held = new Map();
  for (const [sid, h] of all) {
    const f = fields.get(sid), id = ids.get(sid);
    if (!f || (corpus && f.corpus !== corpus) || (at.volumeId && f.volumeId !== at.volumeId) || (at.bookId && (f.bookId !== at.bookId || (from && (f.chapterNum < from || f.chapterNum > to))))) continue;
    held.set(docKey(f), { id, at: h.at, on: h.on, kjv: h.kjv });
  }
  // (a word whole in some text is searched as it stands)
  const half = whole ? '' : plain.replace(/[^\s\u2014-]+$/, '').trim();
  return held.size ? { held, run: run.concat(last), half, ask: two ? '' : half } : null;
}

/** The words that say who, or whose. */
const SOMEONE = /^(?:i|he|she|we|you|they|my|your|his|her|our|their)$/;
/** Texts a line brings that its words did not find ("For I ha": its whole words are in every text). */
const LINE_BRINGS = 60;
/**
 * The texts holding the line first, in the search's own order; a verse that goes on into the next before what reprints them. An
 * original that words it nearly so keeps its lead over a reprint, a title over a line, and a verse its place after another.
 * @param {any} r @param {NonNullable<Awaited<ReturnType<typeof typedLine>>>} line
 */
function lineFirst(r, { held, run, half }) {
  if (r.asked && (r.asked.from || run.length < LINE_LEADS)) return r;   // (what a reader says of himself has its own answer: ownWords; so has a question)
  const holds = (/** @type {any} */ e) => held.get(docKey(e.doc));
  const tier = (/** @type {any} */ e) => ORIGINAL_TIER[/** @type {'verse'} */ (e.doc.kind)] ?? 5;
  // (three words that say something, at least, for a text to say nearly the same; two, for a title to be what is typed)
  const tells = run.slice(0, half ? -1 : undefined).filter((w) => !isStopTerm(w)).length;
  const nearly = (/** @type {string} */ t) => tells > 2 && nearPhrase(joinApostropheS(kjvEncode(t)), run, searchData().STOP_WORDS_TRIMMED) >= NEAR_PHRASE_MIN;
  const verse = r.results[0] && r.results[0].doc.kind === 'verse' && holds(r.results[0]), best = Math.min(...r.results.filter(holds).map(tier));
  const keeps = (/** @type {any} */ e, /** @type {number} */ i) => {
    const h = i < 10 && r.results.slice(i).find(holds);
    return !!h && ((tier(e) < best && nearly(e.doc.text)) || (verse && i && e.doc.kind === 'verse' && h.doc.kind !== 'verse' && nearly(e.doc.text)) || (!i && !half && tells > 1 && e.titled));
  };
  const first = new Set(r.results.filter((/** @type {any} */ e, /** @type {number} */ i) => holds(e) || keeps(e, i)));
  /** @type {any[]} */ let lead = [...first];
  const worth = (/** @type {any} */ e) => (e.doc.kind === 'verse' ? worthOf(e.doc.bookId, e.doc.chapterNum, e.doc.verseNum) : 0);
  const inKjv = (/** @type {any} */ e) => +!!(holds(e) || {}).kjv;
  const has = new Set(lead.map((e) => docKey(e.doc)));
  const more = [...held].filter(([k, h]) => !has.has(k) && (h.on || !lead.length)).map(([, h]) => resultAt(h.id, '', {})).filter(Boolean)
    .sort((a, b) => inKjv(a) - inKjv(b) || tier(a) - tier(b) || worth(b) - worth(a)).slice(0, LINE_BRINGS);
  // (a letter that says it before what reprints it)
  lead = lead.concat(more);
  const own = lead.length && holds(lead[0]) && !lead[0].titled ? lead.slice(0, ORIGINAL_REACH).filter(holds).sort((a, b) => tier(a) - tier(b))[0] : lead[0];
  if (own !== lead[0]) lead = [own].concat(lead.filter((e) => e !== own));
  // (his own Bible's verses before those that say it in the King James's words alone: "and He m" was "And he made his grave")
  const verses = lead.filter((e) => e.doc.kind === 'verse').sort((a, b) => inKjv(a) - inKjv(b));
  lead = lead.map((e) => (e.doc.kind === 'verse' ? verses.shift() : e));
  const on = lead.filter((e) => (holds(e) || {}).on);
  if (on.length && tier(lead[0]) > 1) lead = on.concat(lead.filter((e) => !on.includes(e)));
  // (a whole line's landing is the search's own: the section headed so, before its first mention)
  for (const e of lead.slice(0, 10)) {
    const h = e.doc.kind === 'verse' || !(half || more.includes(e)) ? null : holds(e), c = h ? tokenPlace(e.doc.text, h.at) : -1;
    if (c >= 0) e.placeStart = c;
  }
  return { ...r, asked: undefined, stopWordsOnly: false, parsed: r.parsed || { kind: 'text', text: '' }, parsedTerms: r.parsedTerms || [],
    results: lead.concat(r.results.filter((/** @type {any} */ e) => !first.has(e))), passage: r.passage && { ...r.passage, place: Math.max(1, r.passage.place) } };
}

/** A search as what it asks for: a topic, a date, a feeling, or its words. @param {string} query @param {any} [options] @returns {Promise<any>} */
async function searchTopic(query, options) {
  const plain = expandContractions(query);
  // a reference and a command are answered at once: they wait for no table (but the one that says which Corinthians is meant)
  const at = readReference(query, options || {}) || {};
  if (at.twin) await worthReady();
  if (/^(?:ref-(?:bible|letter)|command)$/.test(at.kind || '')) return searchNamed(query, options);
  const scope = options && options.scope;
  // (the Answers page's box is asked in whole questions, its own words being "What does The Lord say about…")
  const free = !(options && options.asTyped) && (!scope || scope.volumeId === 'answers');
  const when = free && !scope ? readDate(plain) : null;
  // (the 25th of December is what the letters say of it, not the letters of that day)
  if (when && (when.y || !everyday(plain))) {
    await ensureReady(options);
    const r = /** @type {any} */ (searchDate(query, when));
    if (r) return r;
  }
  const inWords = free ? roundNumbers(plain) : plain;
  if (inWords !== plain) {
    // as its words, after the texts that print the digits as typed ("1000 year reign")
    const r = await searchTopic(inWords, options);
    const held = await searchWords('"' + plain.replace(/"/g, '') + '"', options);
    if (held.aborted || held.unquoted) return r;
    const has = new Set(held.results.map((e) => docKey(e.doc)));
    return { ...r, results: held.results.concat(r.results.filter((/** @type {any} */ e) => !has.has(docKey(e.doc)))) };
  }
  if (free) await Promise.all([readerWords(), worthReady()]);
  // (a passage named in a question's words is that passage: "what did jesus look like")
  const passage = (readReference(query, options || {}) || {}).kind === 'named-passage';
  let ask = free && !passage ? readAsk(plain) : null;
  const named = free ? nameSlip(plain) : null;
  const run = joinApostropheS(kjvEncode(plain));
  if (!(options && options._slip) && !passage && !storyOf(plain) && !subjectOf(plain) && (named || (free && run.length > 1 && run.some((w) => (searchData().ALIKE || {})[w])))) {
    await ensureReady(options);
    // (null: words too common to look for in a row)
    const texts = msIndex && (run.some((w) => !docFreq(w)) ? new Map() : runHolders(run, 2));
    const slip = texts && !texts.size ? named || heardSlip(run) : null;
    const mended = slip ? applyCorrections(plain, [slip]) : plain;
    // (once, and only a line it changes: "saved," read as a slip of "saved" asked the same again for ever)
    if (mended !== plain) return { ...(await searchTopic(mended, { ...options, _slip: true })), corrections: [slip] };
  }
  const after = free && !scope ? afterDeath(asName(plain)) : '';
  let self = free && !scope ? saidOf(plain) || (after ? saidOf(after) : undefined) : undefined;
  if (free && !scope && !self) {
    // (as the list asks it, when no text says it as typed)
    const so = otherWays(asName(plain)).map(saidOf).find(Boolean);
    if (so) await ensureReady(options);
    if (so && !(runHolders(run) || { size: 1 }).size) self = so;
  }
  const own = self && (await ownWords(query, plain, self, options));
  if (own) return own;
  // "my mom died when i was ten" is of a mother's death, as "my mom died" is
  const bare = free && !scope && !ask && ofSelf(plain) ? bareOf(asName(plain)) : '';
  if (bare && bare !== asName(plain) && ofSelf(bare)) {
    const r = await searchTopic(bare, options);
    if (r.aborted || (r.asked && !(runHolders(run) || { size: 1 }).size)) return r.asked ? { ...r, asked: { ...r.asked, from: query.trim() } } : r;
  }
  // a plain question ("how do i pray", "is it a sin to drink alcohol") about a topic readers voted on, or an everyday word ("is getting drunk a sin")
  const plainly = free && !ask ? plainTopics(plain) : [];
  const known = plainly.find((t) => topicVerses(t.topic).length > 2 || everyday(t.topic)) || plainly.map((t) => ({ topic: undone(t.topic), whole: false })).find((t) => topicVerses(t.topic).length > 2 || everyday(t.topic));
  // One word it is about, or an everyday one, is what is searched ("is hell real"). A longer question is asked of the letters
      // whole ("should i spank my children"), and its topic only says which verses come first.
  if (known && (everyday(known.topic) || (known.whole && known.topic.split(' ').filter((w) => !isStopTerm(w)).length < 2))) ask = { topic: known.topic, side: null, kind: 'topic' };
  const whole = ask && !isStopTerm(ask.topic) ? ask.topic : plain;
  const word = free ? everyday(whole) : undefined;
  const topic = word && word !== (searchData().EVERYDAY || {})[asName(whole)] ? isOf(whole) : whole;
  let said = word && word[0];
  // the letters that say the everyday word themselves ("sex before marriage"): two of them lead, the letters' own word next
  /** @type {any[]} */ let sayers = [];
  if (said) {
    const own = await searchNamed(topic, options);
    if (own.aborted) return own;
    const run = joinApostropheS(kjvEncode(topic));
    sayers = (own.corrections || []).length ? [] : own.results.filter((/** @type {any} */ e) => e.doc.kind !== 'verse' && hasTokenRun(joinApostropheS(kjvEncode(e.doc.title + ' ' + e.doc.text)), run));
    if (sayers.length > SAID_FEW) said = undefined;
  }
  if (said || topic !== plain) {
    await ensureReady(options);
    await warmOriginals();
    // a text holding the typed words in a row is what was typed ("what is truth"); a run too common to tell is left too
    const holders = said ? null : runHolders(joinApostropheS(kjvEncode(plain)));
    if (said || (holders && !holders.size && !(ask && ask.kind === 'what' && titleAsks(plain)))) {
      const kind = ask ? ask.kind : 'topic';
      const side = ask ? ask.side : null;
      const r = await searchNamed(said || topic, { ...options, _topic: kind === 'topic' || kind === 'what', _what: kind === 'what', _story: kind === 'story', _said: !!said, _side: side, _typed: said && word && word[1] && topicVerses(topic).length < 3 ? word[1] : topic });
      if (r.aborted) return r;
      // "letters about ..." are letters, whatever verse says it best
      const on = (/** @type {any} */ e) => sideOf(e.doc) === side;
      if (side === 'volumes') r.results = r.results.filter(on).concat(r.results.filter((e) => !on(e)));
      // ...and "the letter about ..." is a letter: one titled so comes before the topic page that quotes it
      if (side === 'volumes' && /\bletter\b/i.test(plain) && r.results[0] && r.results[0].doc.kind === 'answers') {
        const own = kjvEncode(topic).filter((w) => !isStopTerm(w) && w !== 'being').map(lemma);
        const at = own.length ? r.results.slice(0, 4).findIndex((/** @type {any} */ e) => e.doc.kind === 'letter' && own.every((w) => kjvEncode(e.doc.title).map(lemma).includes(w))) : -1;
        if (at > 0) r.results.unshift(r.results.splice(at, 1)[0]);
      }
      if (sayers.length) {
        const mine = new Set(sayers.map((e) => docKey(e.doc)));
        const rest = r.results.filter((/** @type {any} */ e) => !mine.has(docKey(e.doc)));
        r.results = [...sayers.slice(0, 2), ...rest.slice(0, 1), ...sayers.slice(2), ...rest.slice(1)];
      }
      if (r.results.length || (r.parsed && r.parsed.kind !== 'text')) return { ...(kind === 'topic' && (side !== 'scriptures' || r.results.some(on)) ? lettersFirst(r, said || topic, options, side ? 0 : 4) : r), ...(known && known === plainly[0] && !said ? {} : { asked: { topic: applyCorrections(said || topic, r.corrections || []), side, ...(said ? { from: topic } : {}) } }) };
    }
  }
  // a subject's longer name no text says is a topic too ("god seems silent")
  // the letters' word typed itself has the verses of the everyday one it stands for ("holidays of men"), when it has none of its own
  const stands = free && topicVerses(plain).length < 3 ? readers().stands.get(asName(plain)) : '';
  const about = known ? known.topic : stands ? stands : free && subjectOf(plain) && topicVerses(plain).length > 2 && msIndex && !(runHolders(joinApostropheS(kjvEncode(plain))) || { size: 1 }).size ? plain : '';
  const r = await searchNamed(query, about ? { ...options, _topic: true, _typed: about } : options);
  // a slip of an everyday word is searched as that word is ("horiscope")
  const fixed = free && r.corrections && r.corrections.length ? applyCorrections(plain, r.corrections) : '';
  if (fixed && fixed !== plain && everyday(fixed)) return { ...(await searchTopic(fixed, options)), corrections: r.corrections };
  return free && !r.aborted ? { ...lettersFirst(r, known ? known.topic : subjectOf(plain) ? plain : fixed || plain, options), ...(about && { speaksOf: '' }) } : r;
}

/** A line no text says and no list has ("my roommate steals from me"): the letters and verses of the subject it speaks of (semantic.js
 *  subjectIn), then what its words found. A text they found with the subject for its title, or a word of the line, stays first ("what if i
 *  doubt god", "Regarding Demons"). A word alone and a subject's own name have a page already ("dementia").
 *  @param {string} query @param {any} r  the line as searched @param {any} options @returns {Promise<any>} */
async function ofItsSubject(query, r, options) {
  const o = options || {}, free = r.speaksOf && !r.asked && !r.unquoted && !o.asTyped && !o.scope && /\S\s+\S/.test(query) && !subjectOf(query);
  const row = free ? subjectOf(r.speaksOf) : undefined;
  const voted = topicVerses(query);   // (verses readers chose for the very words: "alcohol consumption")
  const own = row && (await ownWords(query, expandContractions(query), row, options, voted.length > 2 ? voted : []));
  if (!own || !own.results.length) return r;
  /** @type {Map<string, any>} */ const all = new Map(), { titled, wordOf } = titles(row.name, row);
  const first = r.results.filter((/** @type {any} */ e) => sideOf(e.doc) === 'volumes').slice(0, 3).filter((/** @type {any} */ e) => titled(e) || wordOf(e, query));
  // (a verse told in his own words comes before the subject's: the first by its words and by its meaning too ("god puts lonely people in
  // families"), after the first letter where he speaks of himself; or of the first three the one he has in mind, before everything
  // ("my friends have forsaken me": Job 19:14))
  const is = (/** @type {any} */ m, /** @type {any} */ e) => !!m && [-1, 0, 1].some((n) => docKey({ ...m, verseNum: m.verseNum + n }) === docKey(e.doc));
  const order = [...first, ...own.results, ...r.results], told = r.results.filter((/** @type {any} */ e) => e.doc.kind === 'verse').slice(0, 3)
    .find((/** @type {any} */ e, /** @type {number} */ i) => (i ? [r.place] : r.meant || []).some((/** @type {any} */ m) => is(m, e)));
  if (told) order.splice(!is(r.place, told) && ofSelf(query) && sideOf(order[0].doc) === 'volumes' ? 1 : 0, 0, told);
  for (const e of order) if (!all.has(docKey(e.doc))) all.set(docKey(e.doc), e);
  return { ...r, ...own, asked: { ...own.asked, heard: true }, passage: null, absent: [], lost: [], lacks: null, results: [...all.values()] };
}

/**
 * What a reader says of himself (worth.js subjectOf): its subject's letters and verses, after the two best known verses that say the very
 * words ("whenever I am afraid"). Its words are not searched: "i want to give up" was the head of John the Baptist.
 * @param {string} query @param {string} plain @param {import('./worth.js').Subject} row @param {any} options @param {string[]} [first]  verses to go before its own
 */
async function ownWords(query, plain, row, options, first = []) {
  await ensureReady(options);
  await warmOriginals();
  if (!msIndex) return null;
  const worth = (/** @type {any} */ e) => worthOf(e.doc.bookId, e.doc.chapterNum, e.doc.verseNum);
  const say = [...(runHolders(joinApostropheS(kjvEncode(plain))) || new Map()).keys()].map((id) => resultAt(id, '', {})).filter((e) => e && e.doc.kind === 'verse' && worth(e)).sort((a, b) => worth(b) - worth(a)).slice(0, 2);
  const texts = row.texts.map(([unit, words]) => resultAt(unitId(unit), words, { byTopic: true }));
  const verses = [...first, ...versesOf(row.verses)].map((k) => resultAt(verseIds().get(k), '', { byTopic: true }));
  /** @type {Map<string, any>} */ const all = new Map();
  // (where no letter speaks of it, the verses go before a study that quotes them: "can i eat pork")
  for (const e of [...say, ...(texts.some((t) => t && t.doc.kind !== 'bible-study') ? [...texts, ...verses] : [...verses, ...texts])]) if (e && !all.has(docKey(e.doc)) && (!options || !options.corpus || options.corpus === 'all' || sideOf(e.doc) === options.corpus)) all.set(docKey(e.doc), e);
  return { parsed: { kind: 'text', text: query }, results: [...all.values()], parsedTerms: [], textQuery: null, capped: [], corrections: [], asked: { topic: row.name, side: null, from: String(query).trim() } };
}

/** The texts titled with a subject's words, and those titled so: by a topic's words anywhere in the title ("war": "Spoils of War"), for a
 *  feeling by the word alone ("The Fear of The Lord" is another); `wordOf`: titled with one word, and the line has it.
 *  @param {string} topic @param {import('./worth.js').Subject} row */
function titles(topic, row) {
  const read = (/** @type {string} */ s) => kjvEncode(s.replace(/^(?:god speaks )?(?:regarding|about) |:.*/gi, '')).filter((w) => !isStopTerm(w)).map(lemma);
  const asked = read(topic);
  const inTitle = (/** @type {any} */ e) => { const t = read(e.doc.title); return asked.every((w) => t.includes(w)); };
  const wordOf = (/** @type {any} */ e, /** @type {string} */ line) => { const t = read(e.doc.title); return t.length === 1 && read(line).includes(t[0]); };
  return { inTitle, titled: (/** @type {any} */ e) => inTitle(e) && (row.topic || read(e.doc.title).length === asked.length), wordOf };
}

/**
 * A subject's letters (worth.js subjectOf) lead the Volumes' texts, in the Volumes' places among the verses. A text whose title
 * is the subject keeps the lead, and the few that say its words in a row. Where no letter says a word of it, they are all.
 * @template {{ results: any[], parsed?: any, lacks?: any }} R
 * @param {R} r @param {string} topic @param {any} options @param {number} [at]  where they go when the Volumes had none
 * @returns {R}
 */
function lettersFirst(r, topic, options, at = 4) {
  const row = subjectOf(topic);
  if (!row || !r.parsed || !/^(?:text|named-passage)$/.test(r.parsed.kind) || (options && (options.scope || options.corpus === 'scriptures'))) return r;
  const { inTitle, titled } = titles(topic, row);
  const mine = r.results.filter((e) => sideOf(e.doc) === 'volumes');
  const lacks = r.lacks && r.lacks.volumes && r.lacks.volumes.length;
  /** @type {Map<string, any>} */ const order = new Map();
  const put = (/** @type {any} */ e) => { if (e && !order.has(docKey(e.doc))) order.set(docKey(e.doc), e); };
  const all = row.topic === 2;   // (its letters, whatever says the word: "jesus christ")
  if (!all) mine.slice(0, 3).filter(titled).forEach(put);
  const say = all ? [] : mine.filter((e) => e.says);   // a phrase a few texts say is theirs ("be still")
  if (say.length < 4) say.forEach(put);
  for (const [unit, words] of row.texts) {
    // the text its words found first keeps a place among the first; for a feeling, only one with the word in its title ("alone": "Trust in God Alone")
    if (order.size === 2 && !all) put(row.topic ? mine[0] : mine.slice(0, 3).find(inTitle));
    const e = resultAt(unitId(unit), words, { byTopic: true });
    const own = e && mine.find((x) => docKey(x.doc) === docKey(e.doc));
    put(own ? { ...own, placeStart: e.placeStart, byTopic: true } : e);
  }
  if (!lacks) mine.forEach(put);
  const texts = [...order.values()];
  // in the places the Volumes had; those left over after the first verses
  const results = r.results.map((e) => (sideOf(e.doc) === 'volumes' ? texts.shift() : e)).filter(Boolean);
  results.splice(mine.length ? results.length : at, 0, ...texts);
  return { ...r, results, ...(mine.length ? {} : { added: true }), ...(lacks ? { lacks: { ...r.lacks, volumes: [] } } : {}) };
}

/**
 * Execute a search: the words (searchWords), and a book or collection named beside them read as where they are.
 * @param {string} query
 * @param {Parameters<typeof searchWords>[1]} [options]
 * @returns {ReturnType<typeof searchWords>}
 */
async function searchNamed(query, options) {
  const plain = await searchWords(query, options);
  const front = frontPageFirst(query, options, plain) || (await chapterFirst(plain, options));
  if (front) return front;
  const o = options || {};
  const lead = plain.results && plain.results[0];
  if (!lead || o.scope || plain.aborted || plain.unquoted || (plain.corrections && plain.corrections.length) || !plain.parsed || plain.parsed.kind !== 'text') return plain;
  const sw = scopeWord(query);
  if (!sw || !msIndex) return plain;
  const want = restWords(sw.rest);
  if (!want.length || refFacts().namesTitle(query)) return plain;
  const inScope = (/** @type {any} */ d) => (sw.books ? d.kind === 'verse' && sw.books.includes(d.bookId === 'matthew-plain' ? 'matthew' : d.bookId) : (sw.volumes || []).includes(d.volumeId));
  const typed = joinApostropheS(kjvEncode(query));
  const wordsIn = (/** @type {any} */ e) => joinApostropheS(kjvEncode((e.doc.text || '') + ' ' + (e.doc.title || '')));
  // (a volume's number is no prose: the letters only cite one by it, "“The Sabbath” ~ Volume 3")
  if (typed.length >= 2 && !/^vol/.test(sw.name) && hasTokenRun(wordsIn(lead), typed)) return plain;
  /** @type {any[]} */ const lists = [];
  /** @type {any} */ let story = plain.passage && (!sw.books || sw.books.includes(plain.passage.doc.bookId)) ? plain.passage : null;
  const scopes = sw.books ? sw.books.map((b) => ({ bookId: b === 'matthew' ? 'matthew-plain' : b })) : (sw.volumes || []).map((v) => ({ volumeId: v }));
  for (const scope of scopes) {
    const r = await searchWords(sw.rest, { ...o, scope, limit: SCOPE_LIFT });
    if (r.aborted) return r;
    // (a topic's verse that does not say the word, worth.js, is no sign the book holds it)
    lists.push((r.results || []).filter((/** @type {any} */ e) => e.terms && e.terms.length));
    if (!story) story = r.passage;
  }
  // each in the order its search gave them; two books (1 and 2 Corinthians) by turns
  const kept = Array.from({ length: SCOPE_LIFT }, (_, i) => lists.map((l) => l[i]).filter(Boolean).sort((a, b) => b.score - a.score)).flat();
  if (!kept.length) return plain;
  const D = searchData();
  const isStop = (/** @type {string} */ w) => !!D.STOP_WORDS_TRIMMED && D.STOP_WORDS_TRIMMED.has(w);
  const forms = want.map((w) => new Set([w, ...wordForms(w, isStop)]));
  /** How many of the rest's words a text was found by (its own forms, or the word's start). @param {any} e */
  const held = (e) => forms.filter((f, i) => (e.terms || []).some((/** @type {string} */ t) => f.has(t) || (want[i].length >= 4 && t.startsWith(want[i])))).length;
  const top = Math.max(...kept.map(held));
  /* A letter that holds more leads still; among the verses the book's come first ("isaiah virgin birth" is Isaiah 7:14). A name
       that is a word or a man too means that where a text says it with the rest ("beast mark", "peter denied"), or the whole is a
       topic ("job loss"). */
  if (!top || (sw.wordish && topicVerses(query).length)) return plain;
  const keeps = (/** @type {any} */ e) => held(e) > top || (sw.wordish && held(e) === top && !inScope(e.doc) && sw.name.split(' ').every((w) => wordsIn(e).includes(w)));
  let at = 0;
  if (keeps(lead)) {
    at = sw.books ? plain.results.findIndex((e) => e.doc.kind === 'verse') : -1;
    if (at < 1 || keeps(plain.results[at])) return plain;
  }
  const lift = kept.filter((e) => held(e) === top).slice(0, SCOPE_LIFT);
  // a lead already in the place (its front page aside) keeps its own
  const own = !at && inScope(lead.doc) && nameWords(lead.doc.title) !== sw.name && held(lead) >= top ? docKey(lead.doc) : '';
  if (own) { const i = lift.findIndex((e) => docKey(e.doc) === own); if (i >= 0) lift.splice(i, 1); lift.unshift(lead); }
  const lifted = new Set(lift.map((e) => docKey(e.doc)));
  const rest = (/** @type {any[]} */ of) => of.filter((e) => !lifted.has(docKey(e.doc)));
  const results = rest(plain.results.slice(0, at)).concat(lift, rest(plain.results.slice(at))).slice(0, Math.max(plain.results.length, lift.length));
  // (the story found whole is the book's own; one of another book gives way)
  return { ...plain, results, passage: story, side: sw.books ? 'scriptures' : 'volumes' };
}

/* A chapter typed with a word of it ("genesis 1 light", "isaiah 53 wounds"): one who remembers where it stands and a word of it
   means that verse. The chapter's verses saying the words come first, under its card. */
/** The most of them. */
const CHAPTER_LIFT = 20;
/** @param {any} plain  the search as typed @param {any} options @returns {Promise<any>} null when no chapter was typed with words */
async function chapterFirst(plain, options) {
  const o = options || {}, p = plain.parsed || {};
  // (a verse typed is its card's; a passage's name alone is no chapter typed)
  if (!p.alsoText || !p.chapter || (p.kind === 'ref-bible' ? p.verseStart : p.text === p.label) || o.scope || plain.aborted || !msIndex) return null;
  const scope = { bookId: p.bookId === 'matthew' ? 'matthew-plain' : p.bookId, chapters: /** @type {[number, number]} */ ([p.chapter, p.chapterEnd || p.chapter]) };
  const r = await searchWords(p.text, { ...o, scope, limit: CHAPTER_LIFT, _what: true });
  if (r.aborted) return r;
  // the verses saying every word, then the rest: some of the words, or none and the topic's ("matthew 6 anxiety"); a small word alone is nothing
  const want = restWords(p.text).map(lemma);
  const all = (/** @type {any} */ e) => { const t = (e.terms || []).map(lemma); return want.every((w) => t.includes(w)); };
  const found = (r.results || []).filter((/** @type {any} */ e) => !(e.terms || []).length || e.terms.some((/** @type {string} */ t) => !isStopTerm(t)));
  const own = found.filter(all).concat(found.filter((/** @type {any} */ e) => !all(e)));
  const mine = new Set(own.map((/** @type {any} */ e) => docKey(e.doc)));
  return own.length ? { ...plain, results: own.concat(plain.results.filter((/** @type {any} */ e) => !mine.has(docKey(e.doc)))) } : null;
}

/* A collection's full name typed alone (scope-word.js collectionNamed) puts its front page first: the text titled with the
   name, else its preface, else its first letter. Not in a scope, or a corpus the collection is not in. */
/** @returns {ReturnType<typeof searchWords>|null} */
function frontPageFirst(/** @type {string} */ query, /** @type {any} */ options, /** @type {any} */ plain) {
  const o = options || {};
  if (o.scope || !msIndex || plain.aborted || !plain.parsed || plain.parsed.kind !== 'text' || !Array.isArray(plain.results)) return null;
  const named = collectionNamed(query);
  if (!named) return null;
  const vol = named.volumes[0];
  const corpus = o.corpus && o.corpus !== 'all' ? o.corpus : null;
  /** @type {any} */ let best = null;
  let rank = 0;
  for (const f of msIndex._storedFields.values()) {
    if (!f || f.kind === 'verse' || f.volumeId !== vol || (corpus && f.corpus !== corpus)) continue;
    const r = nameWords(f.title) === named.name ? 3 : / · Preface$/.test(f.ref || '') ? 2 : 1;
    const num = (/** @type {any} */ d) => d.letterNum || Infinity;
    if (!best || r > rank || (r === rank && r === 1 && num(f) < num(best))) { best = f; rank = r; }
  }
  if (!best) return null;
  const same = (/** @type {any} */ d) => d.kind === best.kind && d.volumeId === best.volumeId && d.letterId === best.letterId && (d.studyChapterId || '') === (best.studyChapterId || '');
  const at = plain.results.findIndex((/** @type {any} */ e) => same(e.doc));
  if (at === 0) { /** @type {any} */ (plain.results[0]).titled = true; return plain; }
  const entry = at > 0 ? { ...plain.results[at], titled: true } : { titled: true, score: plain.results.length ? plain.results[0].score : 0, doc: reshapeDoc(best), terms: [] };
  const results = [entry, ...plain.results.filter((/** @type {any} */ e) => !same(e.doc))];
  // A front page brought in from outside the list adds one: keep the list to the size the search was cut to.
  const cap = plain.truncated ? plain.results.length : (o.limit || 200);
  return { ...plain, results: results.length > cap ? results.slice(0, cap) : results };
}

/** Whether the index holds a word ("Try fewer words" keeps those some text holds). */
function knows(/** @type {string} */ word) {
  if (!msIndex) return false;
  const toks = kjvEncode(String(word || ''));
  return toks.length > 0 && toks.every((t) => termExists(t));
}

/**
 * The nearest texts by meaning alone, for a search that found nothing, each with its cosine (`meaning`), so the screen can show
 * those above its floor. Kept to the corpus and scope, one text per passage, at most `limit`. Empty while the model is not
 * ready, or for an index another edition swapped in meanwhile.
 * @param {string} query
 * @param {{corpus?:string, scope?:{bookId?:string, volumeId?:string}|null, limit?:number}} [options]
 * @returns {Promise<Array<{score:number, meaning:number, doc:any, terms:string[], placeStart?:number}>>}
 */
async function nearest(query, options) {
  options = options || {};
  const q = String(query || '').trim();
  if (!q || !ready || !msIndex) return [];
  const inUse = msIndex;
  const corpusFilter = options.corpus && options.corpus !== 'all' ? options.corpus : null;
  const scope = options.scope || null;
  const bookId = scope && scope.bookId ? scope.bookId : null;
  const volumeId = scope && scope.volumeId ? scope.volumeId : null;
  const sem = await semanticDocs(q, unitId, corpusFilter || bookId || volumeId ? MEANING_FILTERED : undefined);
  if (!sem || msIndex !== inUse) return [];
  const limit = options.limit || 3;
  /** @type {Array<{score:number, meaning:number, doc:any, terms:string[], placeStart?:number}>} */
  const out = [];
  const seen = new Set();
  for (const s of sem) {
    if (out.length >= limit) break;
    const f = msIndex.getStoredFields(s.id);
    // (a verse of the Study Bible's Matthew is no text of the Volumes here: page-order.js sideOf)
    if (!f || (corpusFilter && (f.corpus !== corpusFilter || (corpusFilter === 'volumes' && f.kind === 'verse'))) || (bookId && f.bookId !== bookId) || (volumeId && f.volumeId !== volumeId)) continue;
    // The whole text: letters that only open alike are no reprints.
    const key = String(f.text || '');
    if (seen.has(key)) continue;
    seen.add(key);
    const e = { score: 0, meaning: s.score, doc: reshapeDoc(f), terms: /** @type {string[]} */ ([]) };
    if (f.kind !== 'verse' && s.start >= 0) /** @type {any} */ (e).placeStart = s.start;
    out.push(e);
  }
  return out;
}

/* Study notes, chapter summaries and headings have an index of their own (notes-index.js); the screen lists them as one group
   after the collections. Made on the first call, and again only when a corpus object is replaced. */
/** @type {{ books: any, plain: any, mt: any, restored: any, searcher: Promise<Awaited<ReturnType<typeof notesSearcherAsync>>>, size: number, buildMs: number } | null} */
let NOTES = null;
/** The study notes, chapter summaries and headings holding the typed words, best first, kept to the corpus and scope.
 * @param {string} query
 * @param {{useStopWords?: boolean, corpus?: string, scope?: {bookId?: string, volumeId?: string}|null, limit?: number, translation?: string}} [options]
 * @returns {Promise<Array<{score: number, doc: any, terms: string[]}>>} */
async function searchNotes(query, options) {
  const q = String(query || '').trim();
  if (!q) return [];
  await ensureReady(options);
  const books = typeof BOOKS !== 'undefined' ? BOOKS : null;
  const mt = typeof MATTHEW !== 'undefined' ? MATTHEW : null;
  const plain = books ? books['matthew-plain'] : null;
  const restored = typeof BOOKS_RESTORED !== 'undefined' ? BOOKS_RESTORED : null;
  if (!NOTES || NOTES.books !== books || NOTES.plain !== plain || NOTES.mt !== mt || NOTES.restored !== restored) {
    const t0 = now();
    const docs = buildNoteDocs();
    const built = { books, plain, mt, restored, size: docs.length, buildMs: -1, searcher: notesSearcherAsync(docs) };
    built.searcher.then(() => { built.buildMs = Math.round(now() - t0); }, () => { if (NOTES === built) NOTES = null; });
    NOTES = built;
  }
  return (await NOTES.searcher).search(q, { ...options, isWord: (/** @type {string} */ w) => realWord(REAL_WORDS, w) !== null });
}

/** The notes index's size and build time (-1 while it builds), once asked for (benchmarks, the console). */
function notesStats() {
  return NOTES ? { docs: NOTES.size, buildMs: NOTES.buildMs } : null;
}

/** The names suggest.js offers, and what they were read from. @type {{ ms: any, worth: number, names: import('./suggest.js').Names } | null} */
let NAMES = null;
/** @type {{ ms: any, done: Promise<object|null> } | null} their reading under way */ let NAMING = null;
const knownBy = () => worthOf('john', 3, 16);   // 0 until its file is read: no verse is offered by its words before that
/** Resolves to the names of the index in use, once `suggest` offers them (null: none yet). Read when the box asks, in shares of
 *  the page's frames and after what a first search waits for. @returns {Promise<object|null>} */
function whenNamed() {
  const ms = ready ? msIndex : null;
  if (!ms || (NAMES && NAMES.ms === ms && NAMES.worth === knownBy())) return Promise.resolve(NAMES && NAMES.names);
  if (!NAMING || NAMING.ms !== ms) {
    const done = warmOriginals().then(worthReady).then(() => inShares(nameSteps(ms), () => msIndex === ms))
      .then((names) => { if (names) NAMES = { ms, worth: knownBy(), names }; })
      .catch(() => {})
      .then(() => { if (NAMING && NAMING.ms === ms) NAMING = null; return NAMES && NAMES.names; });
    NAMING = { ms, done };
  }
  return NAMING.done;
}
/**
 * What the box offers for the letters typed so far: a command after a "/", else the thing itself (search/suggest.js).
 * @param {string} query
 * @param {Pick<NonNullable<Parameters<typeof offered>[1]>, 'places'|'side'|'seen'|'where'>} [options]
 * @returns {Array<{ kind: string, label: string, hint: string, query?: string, doc?: any, go?: string }>}
 */
function suggest(query, options) {
  const q = String(query || '').trim().toLowerCase();
  if (q[0] === '/') {
    return searchData().COMMANDS.flatMap((c) => { const key = c.keys.find((/** @type {string} */ k) => k.startsWith(q)); return key ? [{ kind: 'command', label: c.label, query: key, hint: 'Command' }] : []; });
  }
  const ms = ready ? msIndex : null;
  if (ms && typeof document === 'undefined' && !(NAMES && NAMES.ms === ms && NAMES.worth === knownBy())) NAMES = { ms, worth: knownBy(), names: suggestNames(ms) };
  const list = offered(q, { ms, names: ms && NAMES && NAMES.ms === ms ? NAMES.names : null, ...options });
  // a heading typed whole has its passage's card under the list already
  const key = passageKey(q), own = list.some((s) => s.kind === 'heading' && passageKey(s.label) === key) && headedPassage(q, null);
  return own ? list.filter((s) => s.at !== own.bookId + ' ' + own.chapter + ':' + own.verseStart) : list;
}

/** Drop the in-memory index and the warm cache, and build again for the active (or given) translation. */
function rebuild(options) {
  options = options || {};
  const go = () => {
    const code = editionAsked(options) || stats.translation || 'nkjv';
    ready = false;
    msIndex = null;
    coldNext = true;
    clearCached().catch(() => {});
    return init({ translation: code });
  };
  /* A build under way is waited for first: joined, it found its index current and built nothing. */
  return building ? building.then(go, go) : go();
}

function getState() {
  return {
    ready,
    building: !!building,
    error: buildError ? buildError.message : null,
    docCount: stats.docCount || 0,
    translation: stats.translation || null,
    // the originals (originalsFirst): read, being read a slice at a time, or not yet
    originals: ORIGINALS ? 'ready' : (ORIGINALS_BUILD && ORIGINALS_BUILD.ms === msIndex ? 'building' : 'none'),
    // every verse's KJV wording (kjv-twin.js): 'ready', 'loading', 'failed' or 'none'
    kjv: kjvTwinStatus(),
  };
}

function getStats() {
  return Object.assign({}, stats);
}

/**
 * The key a result is shown once by: one text in one place. Its unit is in it: pairs of Answers topics open with the same dated
 * header. A verse has no unit: the same verse twice still folds.
 * @param {any} d
 * @returns {string}
 */
export function dedupKey(d) {
  return d.kind + '|' + (d.ref || '') + '|' + (d.kind === 'verse' ? '' : d.letterId || '') + '|' + (d.text || '').slice(0, 60);
}

/** The Answers excerpts read this session, by doc id (tests). */
export function excerptsHeld() { return EXCERPT_CACHE; }
export const VotSearchMini = {
  init,
  isCurrent,
  // the on-device meaning search: its state ({status, failure, units}), and a start for callers that need it now
  meaningStatus: semanticStatus,
  startMeaning: startSemantic,
  whenMeaningReady: semanticReady,
  // every translation's words, on the search worker (other-bibles.js): the app names the file; the benches give the Bibles read
  setWordingsSource,
  setWordings,
  readyWordings,
  whenWordings: () => coming || whenWordings(),
  rebuild,
  parse: readReference,
  search,
  // study notes, chapter summaries and headings: their own index and their own group (notes-index.js)
  searchNotes,
  notesStats,
  nearest,
  knows,
  suggest,
  whenNamed,
  snippet,
  snippetAt,
  // one place for a card's quote and its landing
  landingSpot,
  snippetAround,
  matchExcerpt,
  morePlaces,
  findPlaces,
  highlightSpans,
  // why a card the typed words did not find as typed is there: read when the card is drawn
  whyMatched: (/** @type {string} */ text, /** @type {string[]} */ terms, /** @type {string[]} */ typed, /** @type {{kjv?: boolean, meaning?: boolean}} */ how) =>
    whyMatched(text, terms, typed, { ...how, names: hisNames }),
  fuzzyBookSuggest,
  getState,
  getStats,
  // a quote remembered with its slips: setAlign(false) turns it off
  setAlign,
  // word pairs traded in quoting (lexicon.js): the app names the file (ui/_entry-d.js), the benches set one directly
  setAlignLexicon,
  setAlignLexiconSource,
  // every verse's KJV wording (kjv-twin.js): the same
  setKjvTwin,
  setKjvTwinSource,
  // what readers type for what the texts say (search-data.js): the same; readerWords() loads it for a box that reads named
    // passages without a search (the Scripture Web's)
  setReaderWordsSource,
  setReaderWords: takeReaderWords,
  // which verses matter most (worth.js): the app names its file, the benchmark gives the table
  setWorthSource,
  setWorth,
  readerWords,
};
