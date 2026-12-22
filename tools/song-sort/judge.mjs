// The verdict on one song: whose words it says, from the proof (proof.mjs), and how sure that is.

/** The Letters as they are read out and shared: "The Word of The Lord spoken to Timothy, for ...". One may be out before the app has it. */
const LETTER_HEAD = /\bthe word of the lord,? spoken to timothy\b/i;
const LETTER_TITLE = /\bfrom (?:the lord,? our god|yahushua hamashiach)\b/i;
const ENGLISH = new Set(['the', 'and', 'of', 'to', 'in', 'is', 'my', 'you', 'your', 'for', 'that', 'shall', 'with', 'me', 'not', 'are', 'it', 'who', 'this', 'be', 'i']);

/** @param {string[]} w @returns {boolean} */
export function isEnglish(w) {
  return !w.length || w.filter((x) => ENGLISH.has(x)).length / w.length > 0.12;
}

const TONGUES = {
  en: ENGLISH,
  es: new Set(['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'mi', 'tu', 'su', 'es', 'por', 'con', 'para', 'se', 'te', 'del', 'un', 'una', 'yo', 'como', 'mis', 'sus']),
  fr: new Set(['le', 'la', 'les', 'des', 'de', 'que', 'et', 'est', 'dans', 'je', 'tu', 'vous', 'pour', 'qui', 'une', 'un', 'ce', 'du', 'mon', 'ma', 'mes', 'nous', 'avec', 'pas', 'au']),
};
/** The language it is sung in, when it is plainly one; '' for a mix, or for a song with too few words. @param {string[]} w @returns {string} */
export function languageOf(w) {
  if (w.length < 20) return '';
  const all = Object.entries(TONGUES).map(([id, set]) => ({ id, share: w.filter((x) => set.has(x)).length / w.length })).sort((a, b) => b.share - a.share);
  const [first, second] = all;
  return first.share > 0.13 && first.share > 1.5 * second.share ? first.id : '';
}

/** How many words were added, a piece that comes again counted once ("I'm a new elf", for Immanu El, stands in every chorus). @param {import('./proof.mjs').Proof} proof */
function addedOnce(proof) {
  const seen = new Set();
  let n = 0, prev = -2, piece = [];
  const end = () => { const k = piece.join(' '); if (piece.length && !seen.has(k)) { seen.add(k); n += piece.length; } piece = []; };
  for (const a of proof.added) {
    if (a.misheard) continue;
    if (a.at !== prev + 1) end();
    piece.push(a.w);
    prev = a.at;
  }
  end();
  return n;
}

/**
 * @typedef {{ w: 'only' | 'part' | 'own' | '', k: 'letter' | 'bible' | 'both' | '', sure: 0 | 1 | 2, why: string }} Verdict
 *   only: every word it says is the Lord's, nothing added. part: a song of the maker's that quotes whole lines of His Word.
 *   own: the maker's own words. '': the proof has nothing to say, and the catalog's own sorting stands.
 *   k whose: a Letter's, Scripture's, or both. sure 2: proved from the maker's own text. 1: proved but for a slip of a word or
 *   two, or for what a listening program misheard. 0: not provable here; the reason says why.
 * @param {{ t: string, bs?: string, bs2?: string }} song @param {import('./proof.mjs').Proof} proof @param {boolean} heard
 * @param {string} text the song's words as written @param {string[]} w the same, as compared @returns {Verdict}
 */
export function judge(song, proof, heard, text, w) {
  const isWord = song.bs === 'letter-words' || song.bs === 'bible-words';
  const laid = proof.letter + proof.bible;
  const k = !laid ? '' : proof.bible < 0.1 * laid ? 'letter' : proof.letter < 0.1 * laid ? 'bible' : 'both';
  /** @returns {Verdict} */
  const say = (/** @type {Verdict['w']} */ v, /** @type {0 | 1 | 2} */ sure, why = '', kind = k) => ({ w: v, k: v === 'only' || v === 'part' ? kind : '', sure, why });
  if (proof.n < 8) return say('', 0, 'too few words to tell');
  const exact = proof.exact / proof.n;
  const added = heard ? addedOnce(proof) : proof.added.length;
  if (!heard && exact >= 0.7 && added <= 0.02 * proof.n) return say('only', added ? 1 : 2, added ? 'a slip of ' + added : '');
  const missed = proof.added.filter((a) => a.misheard).length;
  if (heard && exact >= 0.6 && (added <= 0.05 * proof.n || added <= 3) && added + missed <= 0.16 * proof.n) return say('only', 1, 'written down by ear');
  if (LETTER_HEAD.test(text.slice(0, 600)) || (LETTER_TITLE.test(song.t) && /\bsays the lord\b/i.test(text))) return say('only', 0, 'a Letter the app does not have', 'letter');
  if (!isEnglish(w)) return say('', 0, isWord ? 'a translation, not provable here' : '');
  if (exact >= 0.3 || (isWord && exact >= 0.1)) return say('part', heard || exact < 0.2 ? 1 : 2);
  return isWord ? say('own', 1, 'no line of His Word stands in it') : say('', 0);
}
