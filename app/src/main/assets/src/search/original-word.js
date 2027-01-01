// @ts-check
/* search/original-word.js: a word of the Hebrew or Greek, typed by Strong's number ("G25"), by its name in our letters ("agapao") or by its
   English ("the greek word for love"): the verses it stands in (src/data/strongs-where-*.js), the best known first, in the Bible he reads.
   A tap on "142 times" under a word (ui/components/OriginalWords.jsx) searches its number. */

import { OriginalText } from '../utils/original-words.js';
import { worthOf } from './worth.js';
import { sideOf } from './page-order.js';

const NUMBER = /^(?:strong['\u2019]?s? ?(?:(?:number|no\.?) ?)?)?#?([gh]) ?0*([1-9]\d{0,3})$/i;
/** Strong's number, typed: "G25", or ''. @param {string} q */
export const numberTyped = (q) => { const m = NUMBER.exec(q.trim()); return m ? m[1].toUpperCase() + m[2] : ''; };

/** A word asked after by its name: "the greek word agape", "what does hesed mean". */
const ASKED = /^(?:what (?:does|is) )?(?:the )?(?:(?:meaning|definition) of )?(?:the )?(?:(?:greek|hebrew) )?(?:word )?(.+?)(?: (?:means?|meaning|definition|(?:in )?(?:the )?(?:greek|hebrew|bible)))?$/;
/** Its name, when it is on the list (search-words.json `original`), or ''. @param {string} q  as names are written there @param {Record<string, string>} names */
export const nameTyped = (q, names) => [q, (ASKED.exec(q) || [])[1]].find((n) => n && names[n]) || '';

/** A word asked for by its English: "the greek word for love", "peace in hebrew". */
const FOR = /^(?:whats? (?:is |was )?)?(?:the )?(?:original )?(greek|hebrew) (?:(?:words?|terms?|names?) )?(?:for|meaning|(?:that )?means?) (?:the word )?(.+)$|^(?:whats? (?:is |does )?|how do you say )?(?:the word )?(.+?) (?:means? )?in (?:the )?(?:original )?(greek|hebrew)$/;
/** @param {string} q  as names are written @returns {{ tongue: string, english: string }|null} */
export function askedFor(q) {
  const m = FOR.exec(q);
  return m && { tongue: (m[1] || m[4]) === 'greek' ? 'G' : 'H', english: m[2] || m[3] };
}

/** A word's name on the list, or ''. @param {string} no @param {Record<string, string>} names */
export const listedName = (no, names) => Object.keys(names).find((n) => names[n] === no) || '';

/** @typedef {{ no: string, root: string, said: string, times: number, also?: { no: string, said: string }[], verses: any[] }} OriginalWord  `said`: in our
 *  letters; `also`: the others that stand for the English asked after */
/**
 * The word asked for by its English, as wordsVerses gives it; null when there is none.
 * @param {{ tongue: string, english: string }} asked @param {(place: [string, number, number]) => any} verseAt @param {(word: string) => number} share
 * @param {Record<string, string>} of  the English he may ask by that the King James has not (search-data.js ORIGINAL_OF)
 */
export async function wordFor({ tongue, english }, verseAt, share, of) {
  await Promise.all([OriginalText.loadEntry(tongue), OriginalText.loadPlaces(tongue)]);
  const own = of[tongue + ' ' + english] || of[tongue + ' ' + english.replace(/s$/, '')], all = /\s/.test(english) ? [] : OriginalText.forEnglish(tongue, english, (place) => { const e = verseAt(place); return e ? e.doc.text : ''; });
  const [no, ...rest] = own ? [own, ...all.filter((n) => n !== own)] : all;
  const word = no ? await wordsVerses(no, verseAt, share) : null;
  if (!word) return null;
  // (the verses that say what he asked after, before "glory" for "praise")
  const say = word.verses.filter((e) => e.terms.some((/** @type {string} */ t) => OriginalText.alike(t, english)));
  const also = rest.map((n) => ({ no: n, said: OriginalText.entry(n).said })).filter((x, i, l) => x.said !== word.said && l.findIndex((y) => y.said === x.said) === i);
  return { ...word, verses: [...say, ...word.verses.filter((e) => !say.includes(e))], also: also.slice(0, 3) };
}

/**
 * The verses a word stands in, each marked with what his Bible has for it; null when Strong has no such word, or it stands in none.
 * @param {string} no @param {(place: [string, number, number]) => any} verseAt  a verse as a result @param {(word: string) => number} share  how much
 *   of all texts has a word @returns {Promise<OriginalWord|null>}
 */
export async function wordsVerses(no, verseAt, share) {
  await Promise.all([OriginalText.loadEntry(no), OriginalText.loadPlaces(no)]);
  const entry = OriginalText.entry(no);
  if (!entry) return null;
  const verses = OriginalText.places(no).map((place) => ({ e: verseAt(place), worth: worthOf(...place) })).filter((x) => x.e).sort((a, b) => b.worth - a.worth).map((x) => x.e);
  OriginalText.putSo(verses.map((e) => e.doc.text), entry.kjv || '', share).forEach((words, i) => { verses[i].terms = words; });
  return verses.length ? { no, root: entry.root, said: entry.said, times: Number(entry.count), verses } : null;
}

/** The search of a word's name with its verses in place of its own. The letters it found stay, unless a slip found them: "parousia" is no
 *  Parosh. @param {any} r @param {OriginalWord} word */
export function inTheOriginal(r, { verses, ...word }) {
  const slip = [r.corrections, r.absent, r.lost].some((l) => (l || []).length), letters = slip ? [] : r.results.filter((/** @type {any} */ e) => sideOf(e.doc) === 'volumes');
  const lead = !word.also && letters.length && letters[0] === r.results[0];   // (asked for by its English, it is the word he wants)
  // (no word typed: what a card marks is the English for it)
  return { ...r, parsedTerms: [], results: lead ? [...letters.slice(0, 3), ...verses, ...letters.slice(3)] : [...verses, ...letters], side: lead ? 'volumes' : 'scriptures', word,
    asked: null, passage: null, corrections: [], absent: [], lost: [], nearWords: [], instead: [], lacks: null, capped: (r.capped || []).filter((/** @type {string} */ v) => v !== 'bible') };
}
