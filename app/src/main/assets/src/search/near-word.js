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

/* WHAT A SLIP COSTS (2026-12-25). slipRank alone took "loak up to heaven" for cloak and "love neven fails" for even. Of
   3,600 misspellings people have made (the lists of Birkbeck, Aspell and Wikipedia), each put into a search whose words
   are known, it read 71 in 100 as the word meant, and 88 in 100 of 5,400 slips of the keys. Told what people do and which
   word stands between its neighbours in the texts, 86 and 94. The numbers below are fitted on both
   (docs/SEARCH-MAINTENANCE.md, "A misspelt word"). */
/** Consonants written for one another. */
const LIKE = ['ckqs', 'sz', 'fv', 'gj', 'td', 'mn', 'bp', 'uw'];
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
/** Do two letters lie side by side on the keys? */
const keysTouch = (/** @type {string} */ a, /** @type {string} */ b) => {
  const at = [a, b].map((c) => { const row = KEYS.findIndex((r) => r.includes(c)); return [row, row < 0 ? 99 : KEYS[row].indexOf(c) + [0, 0.25, 0.75][row]]; });
  return Math.abs(at[0][0] - at[1][0]) < 2 && Math.abs(at[0][1] - at[1][1]) < 1.2;
};
/** In slips, where a letter left out, one doubled, and a vowel or a like consonant for another are 1: the key beside the
    one meant, two letters swapped, any other letter too many or wrong, and what the first letter adds. */
const KEY = 1.25, SWAP = 1, DEAR = 1.9, FIRST = 0.3;
/** nearestWord's, in slips: a word that sounds the same, e times the texts, how well it stands beside its
    neighbours. */
const ALIKE = 0.1, TEXTS = 0.1, BESIDE = 0.35;
/** What it costs to have typed `word` for `cand`. @param {string} word @param {string} cand */
export function slipCost(word, cand) {
  [word, cand] = [word, cand].map((w) => w.replace(/ph/g, 'f'));
  // the wrong letter doubled is one slip ("barrabas" is Barabbas, not Barnabas)
  const [once, twice] = [word, cand].map((w) => w.replace(/(.)\1+/g, '$1'));
  if (once === twice) return word === cand ? 0 : 1;
  const vowel = (/** @type {string} */ c) => 'aeiouy'.includes(c);
  const wrong = (/** @type {string} */ a, /** @type {string} */ b) => (a === b ? 0 : (vowel(a) && vowel(b)) || LIKE.some((l) => l.includes(a) && l.includes(b)) ? 1 : keysTouch(a, b) ? KEY : DEAR);
  /** @type {number[][]} */ const cost = [];
  for (let i = 0; i <= word.length; i++) {
    const x = word[i - 1];
    const beside = i ? [word[i - 2], word[i]].filter(Boolean) : [];
    const extra = i && (vowel(x) || x === 'h' || beside.includes(x) ? 1 : beside.some((y) => keysTouch(x, y)) ? KEY : DEAR) + (i === 1 ? FIRST : 0);
    cost.push([]);
    for (let j = 0; j <= cand.length; j++) {
      let c = i || j ? Infinity : 0;
      if (i) c = cost[i - 1][j] + extra;
      if (j) c = Math.min(c, cost[i][j - 1] + (j === 1 ? 1 + FIRST : 1));
      if (i && j) c = Math.min(c, cost[i - 1][j - 1] + wrong(x, cand[j - 1]) + (i === 1 && j === 1 && x !== cand[0] ? FIRST : 0));
      if (i > 1 && j > 1 && x === cand[j - 2] && word[i - 2] === cand[j - 1]) c = Math.min(c, cost[i - 2][j - 2] + SWAP);
      cost[i].push(c);
    }
  }
  return cost[word.length][cand.length];
}

/** A word's consonants as heard: vowels and h dropped, a soft c an s, doubles single ("shepard" and "shepherd": sprd;
    "deciple" and "disciple": dspl). */
export function skeleton(/** @type {string} */ w) {
  return w.replace(/s?c(?=[eiy])/g, 's').replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
}

/* A NAME AS IT IS HEARD (2026-12-25). "sinagog", "zakeus" and "malkizedek" are three and four letters off: too far for a
   slip, and "sinagog" was searched as "shunning". Two words sound alike when their consonants do (ph and f, ch and k, z
   and s are one), with vowels between the same ones: "zakeus" is Zacchaeus, never "sakes". */
/** The fewest consonants a word is told by. */
const SOUND_MIN = 3;
/** How a word sounds: its consonants, and a dot for the vowels between two of them; '' for a word of too few. @param {string} w */
export function sound(w) {
  let s = w.replace(/([^aeiouyl])le(?=s?$)/, '$1el').replace(/^(?:kn|gn|pn)/, 'n').replace(/^wr/, 'r').replace(/^p(?=[st])/, '').replace(/^x/, 's').replace(/^gh/, 'g').replace(/gh/g, '')
    .replace(/ph/g, 'f').replace(/[cst]i(?=[ao]|en)/g, 's').replace(/t?ch|cch|ck|q/g, 'k').replace(/x/g, 'ks').replace(/s?c(?=[eiy])/g, 's')
    .replace(/c/g, 'k').replace(/z|sh/g, 's').replace(/th/g, 't').replace(/gg+/g, 'G').replace(/d?g(?=[eiy])/g, 'j').replace(/G/g, 'g').replace(/v/g, 'f');
  // an e not said ("caves"), the vowels a name ends on ("gethsemany"), an h inside it
  s = s.slice(0, 1) + s.slice(1).replace(/h/g, '').replace(/([^aeiouysj])e(?=s$)/, '$1').replace(/[aeiouyw]+$/, '');
  s = (/^[yw][aeiou]/.test(s) ? s[0] : '') + s.replace(/^[yw](?=[aeiou])/, '').replace(/[aeiouyw]+/g, '.');
  s = s.replace(/([a-z])\1+/g, '$1');
  return s.replace(/\./g, '').length < SOUND_MIN ? '' : s;
}

/**
 * The nearest of the words `docs` counts (word -> texts holding it) to a misspelt one: by what the slip costs (slipCost),
 * how many texts hold it ("sabath" is the Sabbath, not Sabtah of Genesis 10:7) and how it stands beside the words typed
 * around it. Beyond one slip for a word of seven letters or fewer (`budget` 1), unless it is the same word by ear: the
 * same first letter and the same three consonants or more ("shepard" is shepherd, sprd). Fewer say too little to hear a
 * word by: "tiene" is no "then" (tn), "oiga" no "og" (g) (search W2, the UX walk's Spanish, 2026-12-02).
 * @param {string} word
 * @param {Record<string, number>} docs
 * @param {number} budget  the slips allowed (engine.js searchCorrected)
 * @param {(w: string) => boolean} [accept]  only a word it accepts
 * @param {(w: string) => number} [beside]  how well it stands beside its neighbours, in the logarithm of the times it does
 * @returns {string|null}
 */
export function nearestWord(word, docs, budget, accept, beside) {
  let best = null;
  let bestCost = Infinity;
  const said = sound(word);
  for (const w in docs) {
    // (a word with a beginning put to it is another: "repentant" is not unrepentant; and "gentials" are the Gentiles)
    if (w === word || w === 'genitals' || (w.length > word.length + 1 && w.endsWith(word)) || (accept && !accept(w))) continue;
    const alike = !!said && sound(w) === said;
    if (!alike && budget < 2 && slipRank(word, w) === 4 && !(word[0] === w[0] && skeleton(word) === skeleton(w) && skeleton(w).length >= 3)) continue;
    // a word that sounds the same is nearer ("salomon" is Solomon, not salmon)
    const cost = slipCost(word, w) - (alike ? ALIKE : 0) - Math.log(docs[w]) * TEXTS - (beside ? beside(w) * BESIDE : 0);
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
