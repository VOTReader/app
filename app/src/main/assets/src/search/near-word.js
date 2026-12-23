/* search/near-word.js — how near one word's spelling is to another's: what a typed word no text holds is read as, and
   what a real word no text holds may be a slip of.

   Pure: words in, words out. engine.js reads the index for it (searchCorrected, slipOf); tools/build-real-words.mjs
   reads the same rules, so what the list leaves to the engine is what the engine does. */

/**
 * The slip that turns `word` into `cand`, as a rank (search audit 2026-09-27): a
 * swapped pair (0: beleive, recieve, wrold), a letter left out (1: fxed, rightousness),
 * a letter too many (2: sond), a wrong letter (3: babilon), anything further (4). A
 * swapped pair is two edits to Levenshtein, so a word of seven letters or fewer never
 * reached its word ("wrold" and "beleive" found nothing, "recieve" became "relieve");
 * and ranking the neighbours by how many texts hold them alone chose "wrath" for
 * "erath" and "earth" for "warth".
 * @param {string} word @param {string} cand
 */
export function slipRank(word, cand) {
  const a = word.length;
  const b = cand.length;
  if (a === b) {
    const diff = [];
    for (let i = 0; i < a; i++) if (word[i] !== cand[i]) diff.push(i);
    if (diff.length === 2 && diff[1] === diff[0] + 1 && word[diff[0]] === cand[diff[1]] && word[diff[1]] === cand[diff[0]]) return 0;
    if (diff.length === 1) return 3;
    return 4;
  }
  const inside = (/** @type {string} */ s, /** @type {string} */ l) => { let i = 0; for (let j = 0; j < l.length && i < s.length; j++) if (s[i] === l[j]) i++; return i === s.length; };
  if (b === a + 1 && inside(word, cand)) return 1;
  if (a === b + 1 && inside(cand, word)) return 2;
  return 4;
}

/** nearestWord's: how many times the texts one step of slipRank is worth. */
const FAR_MORE = 40;

/** A word's consonants as heard: vowels and h dropped, a soft c an s, doubles single ("shepard" and "shepherd": sprd;
    "deciple" and "disciple": dspl). */
export function skeleton(/** @type {string} */ w) {
  return w.replace(/s?c(?=[eiy])/g, 's').replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
}

/**
 * The nearest of the words `docs` counts (word -> texts holding it) to a misspelt one: by the slip that makes it
 * (slipRank), and among words at the same slip the one in the most texts (ties alphabetical). A word a likelier slip
 * away gives way to one in FAR_MORE times as many texts for each step ("sabath" is the Sabbath, not Sabtah of Genesis
 * 10:7). Beyond one slip for a
 * word of seven letters or fewer (`budget` 1), unless it is the same word by ear: the same first letter and the same
 * three consonants or more ("shepard" is shepherd, sprd). Fewer say too little to hear a word by: "tiene" is no "then"
 * (tn), "oiga" no "og" (g) (search W2, the UX walk's Spanish, 2026-12-02).
 * @param {string} word
 * @param {Record<string, number>} docs
 * @param {number} budget  the slips allowed (engine.js searchCorrected)
 * @param {(w: string) => boolean} [accept]  only a word it accepts
 * @returns {string|null}
 */
export function nearestWord(word, docs, budget, accept) {
  let best = null;
  let bestCost = Infinity;
  for (const w in docs) {
    if (w === word || (accept && !accept(w))) continue;
    const rank = slipRank(word, w);
    if (rank === 4 && budget < 2 && !(word[0] === w[0] && skeleton(word) === skeleton(w) && skeleton(w).length >= 3)) continue;
    const cost = (rank === 4 ? 99 : rank) * Math.log(FAR_MORE) - Math.log(docs[w]);
    if (best === null || cost < bestCost || (cost === bestCost && w < best)) {
      best = w;
      bestCost = cost;
    }
  }
  return best;
}

/* THE LIST OF REAL WORDS (search-lexicon.json `words`): a space around each, and after ">" the held word it is most
   often a slip of, where there is one: " police dessert>desert york ". */
/**
 * What the list says of a word: null when it is not on it, '' when it is, or the word it is a likely slip of.
 * @param {string} list @param {string} word
 * @returns {string|null}
 */
export function realWord(list, word) {
  const at = list.indexOf(' ' + word + ' ');
  if (at >= 0) return '';
  const slip = list.indexOf(' ' + word + '>');
  return slip < 0 ? null : list.slice(slip + word.length + 2, list.indexOf(' ', slip + 1));
}

/**
 * The other form the texts say a word in where they lack it ("protection": protect), '' when the list has none: the
 * same list, a pair after its words, " protection=protect ".
 * @param {string} list @param {string} word
 */
export function otherForm(list, word) {
  const at = list.indexOf(' ' + word + '=');
  return at < 0 ? '' : list.slice(at + word.length + 2, list.indexOf(' ', at + 1));
}

/** The shortest word read as a slip by the words beside it. */
const BESIDE_MIN = 4;
/**
 * May a real word be a slip of `cand`, when the words typed beside it stand beside `cand` in some text ("pontius
 * pirate", Pontius Pilate)? The same first letter, both four letters or more, and one slip apart or the same four
 * consonants by ear ("prosecution", persecution). Never "york" for "work", "police" for "place".
 * @param {string} word @param {string} cand
 */
export function mayBeSlip(word, cand) {
  if (word === cand || word[0] !== cand[0] || word.length < BESIDE_MIN || cand.length < BESIDE_MIN) return false;
  if (slipRank(word, cand) < 4) return true;
  const s = skeleton(word);
  return s.length >= 4 && s === skeleton(cand);
}

/** Near: this many words between them at most. */
const NEAR = 6;
/**
 * How well `cand` stands among the words typed around it, in one text's words: 0 not at all, 1 near a typed word of its
 * own ("the chaff from the wheat"), else the words in a row the text holds with it, `cand` counted. Two in a row count
 * when the other is a word of its own ("pontius pilate"), three whatever they are ("in a manger").
 * @param {string[]} toks  the text's words
 * @param {string} cand
 * @param {string[]} before  the words typed before it, nearest last
 * @param {string[]} after   the words typed after it, nearest first
 * @param {(w: string) => boolean} isStop
 */
export function standsBeside(toks, cand, before, after, isStop) {
  let best = 0;
  const own = new Set(before.concat(after).filter((w) => !isStop(w)));
  for (let at = toks.indexOf(cand); at >= 0; at = toks.indexOf(cand, at + 1)) {
    let b = 0;
    while (b < before.length && toks[at - 1 - b] === before[before.length - 1 - b]) b++;
    let a = 0;
    while (a < after.length && toks[at + 1 + a] === after[a]) a++;
    let run = 1 + a + b;
    if (run === 1 || (run === 2 && isStop(b ? before[before.length - 1] : after[0]))) {
      run = 0;
      for (let i = Math.max(0, at - NEAR); i <= at + NEAR && i < toks.length && !run; i++) if (own.has(toks[i])) run = 1;
    }
    if (run > best) best = run;
  }
  return best;
}
