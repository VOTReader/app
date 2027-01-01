/* search/said-first.js — the verse that is the typed line, before the letters that quote it (2026-12-31).
   A saying everyone knows ("It is finished", "God is love", "I AM WHO I AM") stands in many letters too, and in All those led:
   John 19:30 was the page's fourth text (Corbin: "The correct search is buried at the bottom"). A verse that says the line as
   words of its own goes before them, and its side with it (page-order.js); so does one of his own Bible that begins with a line still
   being typed ("In the beginning was"). Only the first verse of the list is looked at, so a side keeps its own order; a letter
   titled with the typed words stays first. */
import { lineAsCompared, textAsCompared } from './compared.js';
import { standing } from './worth.js';
import { LINE_MIN } from './typed-line.js';

/** A word that only joins a saying to what is before it ("for God is love"). */
const JOINS = /(^|[^\p{L}\p{N}\u2019'])(?:and|but|for|so|that|because|therefore|wherefore|then|now|yet|lo|behold|o)\s*$/iu;

/** Typed words, at least, for the verse that begins with them to be the one meant. */
const BEGINS = 4;

/** Whether the words from `i` on are the line's, its last one typed as far as it goes. @param {string[]} toks @param {number} i @param {string[]} line */
const has = (toks, i, line) => line.every((w, j) => toks[i + j] === w || (j === line.length - 1 && (toks[i + j] || '').startsWith(w)));

/** Whether a text says a line as words of its own: a stop before it and after it, or an "and" that goes on. @param {string} text @param {string[]} line  lineAsCompared */
export function ownWords(text, line) {
  const printed = text.split(/\s+|(?<=\u2014)/), { toks, at } = textAsCompared(printed);
  return toks.some((_, i) => {
    const end = i + line.length, a = at[i], z = at[end - 1];
    // (a name printed in one is no line: "The-LORD-Is-My-Banner")
    if (end > toks.length || !has(toks, i, line) || at[i - 1] === a || at[end] === z) return false;
    const before = printed.slice(0, a).join(' ').replace(JOINS, '$1');
    return standing(before, printed.slice(a, z + 1).join(' ') + (end === toks.length || toks[end] === 'and' ? '.' : '')) > 1;
  });
}

/** Whether a text begins with a line, a word before it or none ("For God so loved"). @param {string} text @param {string[]} line */
const begins = (text, line) => { const { toks } = textAsCompared(text.split(/\s+/)); return has(toks, 0, line) || has(toks, 1, line); };

/** A finished search with the verse that is the typed line first. @template {{ results?: any[], parsed?: any, asked?: any }} R @param {R} r @param {string} typed @returns {R} */
export function saidFirst(r, typed) {
  const results = r.results || [], i = results.findIndex((e) => e.doc.kind === 'verse'), line = lineAsCompared(typed);
  if (i < 1 || line.length < LINE_MIN || (r.parsed && r.parsed.kind !== 'text') || (r.asked && r.asked.from)) return r;
  const title = lineAsCompared(results[0].doc.title || ''), verse = results[i], text = String(verse.words || verse.doc.text);
  if (line.every((w, j) => title.some((t) => (j === line.length - 1 ? t.startsWith(w) : t === w)))) return r;
  if (!ownWords(text, line) && (verse.wording || line.length < BEGINS || !begins(text, line))) return r;
  return { ...r, results: [verse, ...results.slice(0, i), ...results.slice(i + 1)] };
}
