// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   original-words — the Hebrew or Greek of a passage, word by word
   ═══════════════════════════════════════════════════════════════════════
   tools/gen-original-words.py writes a file of words for each book of the
   Bible (src/data/words-<book>.js) and Strong's dictionary for each tongue
   (src/data/strongs-hebrew.js, strongs-greek.js). A book's file and its
   dictionary are put on the page the first time somebody asks for a verse of
   that book, and the verses each word stands in (strongs-where-hebrew.js,
   -greek.js) when somebody asks for those. Verses have the KJV's numbers, like
   every edition here.

   What draws it is ui/components/OriginalWords.jsx.
   ═══════════════════════════════════════════════════════════════════════ */

import { addScript } from './add-script.js';
import { tongueOf } from './book-category.js';

/** @typedef {{ text: string, sound: string, english: string, no: string, grammar: string, root?: string, said?: string,
 *   entry?: string, kjv?: string, count?: string }} OriginalWord  `no`: Strong's number ("G25"), '' for a word he gives
 *   none, as "to him" in Hebrew; from `root` on, his entry for it */

/** Its letters alone: no points, accents, stops or spaces. @param {string} text */
const letters = (text) => text.normalize('NFD').replace(/[^\u0391-\u03c9\u05d0-\u05ea]/g, '');
/** The Study Bible's Matthew has the plain Matthew's words. @param {string} id */
const wordsOf = (id) => (id === 'matthew' ? 'matthew-plain' : id);
/** Words whose past or plural has other letters, each with the one it goes by. @type {Record<string, string>} */
const IRREGULAR = Object.fromEntries('came come,went go,gone go,spake speak,spoke speak,spoken speak,saith say,said say,begat beget,begotten beget,bare bear,bore bear,born bear,borne bear,made make,gave give,given give,took take,taken take,saw see,seen see,knew know,known know,sent send,slew slay,slain slay,smote smite,fell fall,fallen fall,stood stand,sat sit,ate eat,eaten eat,brought bring,found find,left leave,kept keep,sought seek,taught teach,wrote write,written write,chose choose,chosen choose,built build,told tell,thought think,sware swear,sworn swear,men man,women woman,children child,brethren brother,feet foot,wives wife,lives life,forever ever'
  .split(',').map((x) => x.split(' ')));
/** English words, each without its ending: the King James and a plain rendering write one word two ways ("maketh", "makes"; "saviour", "savior").
 *  @param {string} text @returns {string[]} */
const stems = (text) => (text.toLowerCase().replace(/[\u2019']s\b/g, '').match(/[a-z]+/g) || [])
  .map((t) => (IRREGULAR[t] || t).replace(/^(.{2,})our/, '$1or').replace(/^(.{3,}?)(?:eth|ests?|ings?|ies|ied|ed|es|s|e|y)$/, '$1').replace(/([^aeiouls])\1$/, '$1'));
/** Words too small to ask after, unless they are all there is. */
const LITTLE = new Set(stems('a also am an and are art as at be been but by did didst do dost doth even for from had has hast hath have he her him himself his i in into is it its let may mayest me might mightest mine my nor not o of on or our out shall shalt she should so that the thee their them themselves then there therefore these they thine this those thou thy to unto up upon us was we were wert when wherefore which who whom whose will wilt with would yea ye you your'));
/** What the King James has for a word, as its entry lists it: "(be-)love(-ed)" is "love" and "beloved". @param {string} kjv */
function putBy(kjv) {
  const words = [kjv, kjv.replace(/-\) |[()-]/g, '')];
  // (and with each ending he gives: "commanded(-ment)", "save(-iour)", "right(-eous) (cause, -ly, -ness)")
  for (const [, word, ends] of kjv.matchAll(/([a-z]+)((?: ?\([^)]*-[^)]*\))+)/gi)) {
    let forms = [word];
    for (const [, group] of ends.matchAll(/\(([^)]*)\)/g)) forms = forms.concat([...group.matchAll(/(?:^|, ?)-([a-z]+)/g)].flatMap(([, end]) => forms.flatMap((f) => [f + end, stems(f)[0] + end])));
    words.push(...forms);
  }
  return new Set(stems(words.join(' ')));
}
const w = /** @type {any} */ (window);
/** A tongue's entries, a line each; undefined until its dictionary is on the page. @param {string} tongue @returns {string[]|undefined} */
const linesOf = (tongue) => w.STRONGS?.[tongue] && (w.STRONGS[tongue].entries ||= w.STRONGS[tongue].e.split('\n'));
/** @param {(done: () => void, fail: () => void) => void} put @returns {Promise<void>} */
const once = (put) => new Promise((done, fail) => put(/** @type {any} */ (done), fail));

export const OriginalText = {
  /** Put a book's words and its dictionary on the page, once. @param {string} bookId @returns {Promise<any>} */
  load(bookId) {
    const id = wordsOf(bookId);
    return Promise.all([w.ORIGINAL_WORDS?.[id] || once((done, fail) => addScript('src/data/words-' + id + '.js', done, fail)), OriginalText.loadEntry(tongueOf(id))]);
  },

  /** Put the dictionary a word is in on the page, once. @param {string} no its number, or its tongue's name @returns {Promise<any>} */
  loadEntry: (no) => Promise.resolve(w.STRONGS?.[no[0]] || once((done, fail) => addScript('src/data/strongs-' + (no[0] === 'G' ? 'greek' : 'hebrew') + '.js', done, fail))),

  /** Strong's entry for a number ("G25"): null when he has none, undefined until its dictionary is on the page.
   *  @param {string} no @returns {any} */
  entry(no) {
    const lines = linesOf(no[0]);
    if (!lines) return undefined;
    const [root, said, entry, kjv, count] = (lines[Number(no.slice(1))] || '').split('|');
    return root ? { no, root, said, entry, kjv, count } : null;
  },

  /** Put the verses each word of a tongue stands in on the page, once. @param {string} no a word's number @returns {Promise<any>} */
  loadPlaces: (no) => Promise.resolve(w.STRONGS_WHERE?.[no[0]] || once((done, fail) => addScript('src/data/strongs-where-' + (no[0] === 'G' ? 'greek' : 'hebrew') + '.js', done, fail))),

  /** Every verse a word stands in, in the Bible's order; [] until `loadPlaces` has brought them. @param {string} no @returns {[string, number, number][]} */
  places(no) {
    const where = w.STRONGS_WHERE?.[no[0]], line = where && (where.lines ||= where.v.split('\n'))[no.slice(1)];
    if (!line) return [];
    const all = (where.verses ||= Object.entries(where.c).flatMap(([id, chapters]) => chapters.flatMap((/** @type {number} */ n, /** @type {number} */ c) => Array.from({ length: n }, (_, v) => [id, c + 1, v + 1]))));
    let at = 0;
    return line.split(' ').map((/** @type {string} */ d) => all[at += parseInt(d, 36)]);
  },

  /** The words of each text (the verses a word stands in) that put it: of those the King James has for it, the one that tells it best, being in
   *  many of these and in few others; where none is, one that many of the rest have ("sexual immorality", fornication in the King James).
   *  @param {string[]} texts @param {string} kjv @param {(word: string) => number} share how much of all texts has a word @returns {string[][]} */
  putSo(texts, kjv, share) {
    const its = putBy(kjv);
    const words = texts.map((t) => (t.match(/[a-z]+/gi) || []).map((said) => ({ said, is: stems(said)[0] })));
    const told = (/** @type {typeof words} */ lists, /** @type {(is: string) => boolean} */ may, /** @type {number} */ held, /** @type {number} */ oftener) => {
      /** @type {Map<string, number>} */ const n = new Map(), tells = new Map();
      for (const l of lists) for (const is of new Set(l.map((x) => x.is))) if (may(is)) n.set(is, (n.get(is) || 0) + 1);
      for (const [is, in_] of n) {
        if (in_ < held) continue;
        const forms = new Set(lists.flatMap((l) => l.filter((x) => x.is === is).map((x) => x.said.toLowerCase())));
        const more = in_ / lists.length / [...forms].reduce((sum, f) => sum + share(f), 0);
        if (more > (held > 1 && in_ < 3 ? 4 * oftener : oftener)) tells.set(is, in_ * Math.log(more));   // (what only two verses share is often chance)
      }
      return lists.map((l) => {
        const best = l.reduce((b, x) => ((tells.get(x.is) || 0) > (tells.get(b) || 0) ? x.is : b), '');
        return [...new Set(l.filter((x) => x.is === best).map((x) => x.said))];
      });
    };
    const put = told(words, (is) => its.has(is), 1, 3.5), rest = words.filter((_, i) => !put[i].length), others = told(rest, (is) => !LITTLE.has(is), Math.max(2, rest.length * 0.15), 20);
    return put.map((p) => (p.length ? p : /** @type {string[]} */ (others.shift())));
  },

  /** Whether two English words are one but for the ending. @param {string} a @param {string} b */
  alike: (a, b) => stems(a)[0] === stems(b)[0],

  /** The words of a tongue an English one stands for, the surest first, by their numbers: of those the King James puts so, the one most of whose
   *  verses say it in his Bible; where none does ("witchcraft"), the most used. Its entries and places are on the page.
   *  @param {string} tongue 'G' or 'H' @param {string} english @param {(place: [string, number, number]) => string} textAt @returns {string[]} */
  forEnglish(tongue, english, textAt) {
    const is = stems(english)[0] || '', like = is.slice(0, 3);
    if (!is || LITTLE.has(is)) return [];
    /** @type {Map<any, boolean>} */ const read = new Map();
    const says = (/** @type {[string, number, number]} */ place) => {
      if (!read.has(place)) { const t = textAt(place); read.set(place, t.toLowerCase().includes(like) && stems(t).includes(is)); }
      return read.get(place);
    };
    const all = (linesOf(tongue) || []).flatMap((line, n) => {
      const kjv = line.split('|')[3] || '';
      if (!kjv.toLowerCase().includes(like) || !putBy(kjv).has(is)) return [];
      const at = OriginalText.places(tongue + n), said = at.filter(says).length;
      return at.length ? [{ no: tongue + n, at: at.length, sure: said * said / at.length }] : [];
    }).sort((a, b) => b.sure - a.sure || b.at - a.at);
    return all.filter((x) => x === all[0] || x.sure > all[0].sure / 10).map((x) => x.no);
  },

  /**
   * The verses of a passage, each with its words in the order they stand; [] until `load` has brought the book.
   * @param {import('./verse-about.js').VersePart} part @returns {{ n: number, words: OriginalWord[] }[]}
   */
  verses({ bookId, chapter, verse, verseEnd }) {
    const id = wordsOf(bookId), tongue = tongueOf(id)[0], book = w.ORIGINAL_WORDS?.[id], dict = w.STRONGS?.[tongue];
    if (!book || !dict) return [];
    const words = (book.words ||= book.w.split('\n'));
    return book.c[chapter - 1].split(';').slice(verse - 1, verseEnd).map((/** @type {string} */ line, /** @type {number} */ i) => ({
      n: verse + i,
      words: line.split(' ').map((k) => {
        const [text, sound, english, no, g] = words[parseInt(k, 36)].split('|');
        return { text, sound, english, no, grammar: dict.g[g], ...(no && OriginalText.entry(tongue + no)) };
      }),
    }));
  },

  /** Which of a passage's words a place in `run` is on: some or all of its words, as they stand where they were tapped (a mark's, or
   *  unpointed). They are found by their letters; -1 when the passage does not have them.
   *  @param {OriginalWord[]} words @param {number} offset @param {string} run */
  wordAt(words, offset, run) {
    let all = '';
    const ends = words.map((w) => (all += letters(w.text)).length), said = letters(run);
    const wordOf = (/** @type {number} */ at) => ends.findIndex((e) => e > at);
    const found = [];
    for (let at = all.indexOf(said); at >= 0; at = all.indexOf(said, at + 1)) found.push(at);
    const whole = found.filter((at) => (!at || ends.includes(at)) && ends.includes(at + said.length));   // not the end of a longer word
    const from = whole.find((at) => words[wordOf(at)].text.includes(run)) ?? whole[0] ?? found[0];
    const before = letters(run.slice(0, offset)).length;
    return from >= 0 ? wordOf(from + (letters(run.charAt(offset)) ? before : Math.max(0, before - 1))) : -1;
  },

  /** Which of a passage's words the English ones chosen on the page stand for: one that has the word in its own English, else one the
   *  King James puts so. `before`, the page's words in front of them, and `after` say which of two alike. -1: none is known.
   *  @param {OriginalWord[]} words @param {{ said: string, before: string, after: string }} chosen */
  wordFor(words, { said, before, after }) {
    const all = stems(said), asked = all.filter((t) => !LITTLE.has(t)), gone = stems(before);
    const along = gone.length / Math.max(1, gone.length + all.length + stems(after).length) * words.length;
    for (const t of asked.length ? asked : all) {
      const own = words.flatMap((x, i) => (stems(x.english).includes(t) ? [i] : []));
      if (own.length) return own[Math.min(gone.filter((g) => g === t).length, own.length - 1)];
      const put = words.flatMap((x, i) => (stems(x.kjv + ' ' + (x.kjv || '').replace(/[()-]/g, '')).includes(t) ? [i] : []));   // "ever(-lasting)" is "everlasting" too
      if (put.length) return put.reduce((a, b) => (Math.abs(b - along) < Math.abs(a - along) ? b : a));
    }
    return -1;
  },
};
