/* search/other-tongues.js: a line typed in Spanish, Greek or Hebrew, in the app's Bible of that language (2026-12-31).

   Corbin: "Searches should also sprawl across all translations (unsure how to manage Spanish, Greek, Septuagint, heb, etc) ... if there's a
   word for word match for a different translation, that's okay and expected and should be handled with grace".

   The index holds his own Bible and the Letters, so "de tal manera amó Dios al mundo" was taken for slips of English words, and Greek or
   Hebrew found nothing. Such a line is looked for in the verses of its own Bible, loaded when one is typed and not before: word for word
   first, else the verses that have nearly all of it. What is found shows in those words and opens in that Bible (utils/found-in.js). */

import { loadTranslation } from '../data/translations.js';
import { asLine, standing, worthOf } from './worth.js';

/** Small and common Spanish words that are no English ones ("sin", "son", "come" and "once" are). */
const SPANISH = new Set(('a al algo ama amor ano anos antes aqui asi aunque cada casa cielo cielos como con conmigo contigo contra corazon cosa cosas cristo cual cuando de del dia dias dice dijo dios '
  + 'donde e el ella ellas ellos en entre era eran eres es esa ese eso espiritu esta estaba estan estas este esto estos estoy fe fue fueron gracia ha habia han hasta hay hijo hijos hombre hombres hoy jehova jesus '
  + 'la las le les lo los luz mas me mi mis mucho muerte mujer mundo muy nada ni no nos nosotros nuestra nuestro o os otro otros padre palabra para paz pero por porque principio pueblo que quien quienes '
  + 'rey santo se sea senor ser sera si sino sobre soy su sus tambien te ti tiene tienen tierra toda todas todo todos tu tus un una uno verbo vida vino vosotros vuestra vuestro vuestros y ya yo').split(' '));
/** ...of those, the ones an English line may have as well: they count beside the others, and never alone. */
const ALSO_ENGLISH = new Set(['a', 'me', 'o', 'e', 'casa', 'dice', 'sea', 'rey', 'vino', 'mi', 'jesus', 'este', 'si', 'ha', 'ti', 'te', 'mas', 'ama', 'no']);

const FINAL = /** @type {Record<string, string>} */ ({ ς: 'σ', ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' });
/** A text as its words alone, without accents, points and capitals, a space on each side. @param {string} text */
export const folded = (text) => ' ' + text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ςךםןףץ]/g, (c) => FINAL[c]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';

/**
 * The Bible in the language a line is typed in: 'orig', 'rvr', or '' for English.
 * @param {string} line @param {(word: string) => boolean} known  a word of the app's English texts
 */
export function bibleTyped(line, known) {
  const letters = line.match(/\p{L}/gu) || [];
  if (letters.filter((c) => /\p{Script=Greek}|\p{Script=Hebrew}/u.test(c)).length * 2 > letters.length) return 'orig';
  const words = folded(line).trim().split(' '), es = words.filter((w) => SPANISH.has(w)), sure = es.filter((w) => !ALSO_ENGLISH.has(w)).length;
  const marks = /[áéíóúñ¿¡]/i.test(line), strange = words.filter((w) => !SPANISH.has(w) && !known(w)).length;
  return (sure || marks) && (es.length + strange) * 3 >= words.length * 2 && (marks || sure > 1 || (sure && words.length > 2 && strange)) ? 'rvr' : '';
}

/** @typedef {{ place: [string, number, number], text: string, words: string }} Verse */
/** @type {WeakMap<object, Verse[]>} each Bible's verses, as long as the Bible itself is held */
const READ = new WeakMap();
/** The longest a line waits for its Bible (1.5 MB) to come, and no line after it does: it is found when the Bible is there (`coming`). */
export const COMES_MS = 6000;
/** The Bible a line has waited for in vain. */ let waitedFor = '';
/** @param {string} code @returns {Promise<{ verses: Verse[], coming?: Promise<boolean>, gone?: boolean }>} `gone`: the Bible did not come */
async function versesOf(code) {
  const held = () => /** @type {any} */ (globalThis)['BIBLE_' + code.toUpperCase()];
  if (!held()) {
    const load = Promise.resolve(loadTranslation(code)).then(() => !!held(), () => false).finally(() => { waitedFor = ''; });
    /** @type {any} */ let timer = 0;
    const here = await Promise.race([load, new Promise((done) => { timer = setTimeout(() => done('late'), waitedFor === code ? 0 : COMES_MS); })]);
    clearTimeout(timer);
    if (here === 'late') { waitedFor = code; return { verses: [], coming: load }; }
  }
  const bible = held();
  if (!bible) return { verses: [], gone: true };
  const had = READ.get(bible);
  if (had) return { verses: had };
  const all = /** @type {Verse[]} */ ([]);
  for (const book of Object.keys(bible)) for (const ch of Object.keys(bible[book])) for (const v of bible[book][ch]) if (v && v.text) all.push({ place: [book.replace('-plain', ''), +ch, v.n], text: v.text, words: folded(v.text) });
  READ.set(bible, all);
  return { verses: all };
}

/** How much of a line a verse holds to be shown for it, and how far behind the nearest. */
const NEARLY = 0.6, BEHIND = 0.15, NEAR_MOST = 10;
/** The small words Hebrew writes on the front of the next one ("and", "the", "in", "to"). */
const JOINED = '[ובכלמשה]{0,3}';

/** Where a verse has the typed words, for its card to mark: the line in a row, else each word that tells something, with the small ones
 *  that stand beside it as he typed them. @param {string} text @param {string[]} typed @param {boolean} says @returns {Array<[number, number]>} */
function marksIn(text, typed, says) {
  const words = [...text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length, is: folded(m[0]).trim() })), last = typed.length - 1;
  const first = new RegExp('^' + JOINED + typed[0] + (last ? '$' : ''));
  /** Is the text's word k the typed word i? @param {number} k @param {number} i */
  const same = (k, i) => !!words[k] && i <= last && (words[k].is === typed[i] || (i === last && words[k].is.startsWith(typed[i])) || (!i && first.test(words[k].is)));
  const two = (/** @type {number} */ k) => typed.some((_, i) => same(k, i) && same(k + 1, i + 1)), at = says ? words.findIndex((_, k) => typed.every((_w, i) => same(k + i, i))) : -1;
  const tells = words.map((w) => w.is.length > 3), hit = words.map((_, k) => (says ? at >= 0 && k >= at && k <= at + last : typed.some((_w, i) => same(k, i)) && (tells[k] || two(k - 1) || two(k))));
  /** @type {Array<[number, number]>} */ const out = [];
  for (let k = 0; k < words.length; k++) {
    if (!hit[k]) continue;
    const from = k;
    while (hit[k + 1]) k++;
    if (says || tells.slice(from, k + 1).some(Boolean)) out.push([words[from].from, words[k].to]);
  }
  return out;
}

/** @typedef {{ place: Verse['place'], text: string, says: boolean, marks: Array<[number, number]> }} Found */
/**
 * The verses that have a line: word for word, the best known first, else those with nearly all its words. `marks`: where.
 * `coming`: the Bible is not there yet, and resolves when it is; `gone`: it did not come.
 * @param {string} line @param {string} code @returns {Promise<{ found: Found[], coming?: Promise<boolean>, gone?: boolean }>}
 */
export async function inItsBible(line, code) {
  const { verses, ...late } = await versesOf(code);
  return { found: verses.length ? foundIn(line, verses) : [], ...late };
}

/** @param {string} line @param {Verse[]} verses @returns {Found[]} */
function foundIn(line, verses) {
  const typed = folded(line), run = typed.trimEnd(), words = run.trim().split(' ');
  if (!words[0]) return [];
  const shown = (/** @type {Verse} */ v, /** @type {boolean} */ says) => ({ place: v.place, text: v.text, says, marks: marksIn(v.text, words, says) });
  /** @param {Verse} v */
  const rank = (v) => {
    const at = v.words.indexOf(run), before = at < 0 ? 0 : v.words.slice(0, at).split(' ').length - 1, all = v.text.split(/\s+/);
    return asLine(worthOf(...v.place), words.length, all.length, at === 0, standing(all.slice(0, before).join(' '), all.slice(before, before + words.length).join(' ')));
  };
  const best = (/** @type {Verse[]} */ list) => list.map((v) => ({ v, r: rank(v) })).sort((a, b) => b.r - a.r).map((x) => x.v);
  // (the last word may be half typed: the verses that have it whole come first)
  const has = verses.filter((v) => v.words.includes(run)), whole = has.filter((v) => v.words.includes(typed));
  const joined = /^ [א-ת]/.test(run) ? new RegExp(' ' + JOINED + run.slice(1)) : null, more = joined ? verses.filter((v) => !v.words.includes(run) && joined.test(v.words)) : [];
  const says = [...best(whole), ...best(has.filter((v) => !v.words.includes(typed))), ...best(more)];
  if (says.length || words.length < 2) return says.map((v) => shown(v, true));
  /* ITS WORDS, NOT ALL OF THEM: each weighs by how few verses have it, and two that stand together there as he typed them count once
     more ("el señor es mi pastor" is Psalm 23:1, which says Jehová, not a verse that has the five apart). */
  const held = words.map((w, i) => { const as = i < words.length - 1 ? ' ' + w + ' ' : ' ' + w; return new Set(verses.filter((v) => v.words.includes(as))); });
  const weight = held.map((h) => Math.log((verses.length + 1) / (h.size + 1))), sum = (/** @type {number[]} */ l) => l.reduce((a, b) => a + b, 0);
  const two = weight.slice(1).map((w, i) => w + weight[i]);
  const near = verses.map((v) => ({ v, has: sum(weight.filter((_, i) => held[i].has(v))) / sum(weight) })).filter((x) => x.has >= (words.length > 2 ? NEARLY : 1))
    .map(({ v, has }) => ({ v, has: has + sum(two.filter((_, i) => v.words.includes(' ' + words[i] + ' ' + words[i + 1]))) / sum(two) })).sort((a, b) => b.has - a.has || worthOf(...b.v.place) - worthOf(...a.v.place));
  return near.filter((x) => near[0].has - x.has <= BEHIND).slice(0, NEAR_MOST).map(({ v }) => shown(v, false));
}
