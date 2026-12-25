#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════
   tools/build-real-words.mjs — the real words no text of the app holds (2026-12-22)
   ═══════════════════════════════════════════════════════════════════════
   The search reads a typed word nothing holds as a slip of the nearest word some text holds. "york" and "pork" are no
   slips, and "new york" was searched as "new work". This writes the words the search knows to be words, the `words` of
   search-lexicon.json (the file the engine already fetches beside its index): one string, a space around each word. The
   engine (searchCorrected) never searches one of them as another word, and says that no text holds it.
   Some are typed by a reader who meant a word the texts do hold ("dessert", desert). Those carry it, "dessert>desert"
   (read by search/near-word.js realWord), and the page offers it: "Search desert instead".

   A word is on the list when it is:
     common   an English word in everyday use: in WordNet in small letters, itself or its base form, and either a whole
              word of the meaning model's vocabulary (semantic/vocab.txt, the most used words of English) or one WordNet's
              own counted texts use (cntlist.rev);
     a name   of four letters or more, in WordNet and in that vocabulary (york, texas);
     newer    than WordNet and the vocabulary (NEWER below);
     a start  of a word some text holds, among the USED most used words ("jim", "cat").
   and is not:
     held by a letter, a study or an Answers topic, title or text (every edition's index has those, so it is found);
     another spelling of a word some text holds: a WordNet synonym at most two letters away, heard the same (colour, color);
     a name heard as a word some text holds: the same first letter and consonants, three or more (shepard, shepherd),
     unless it is among the MEANT most used words (texas, no taxes);
     a word of praise in the other spelling (hallelujah, the texts' Halleluyah);
     another form of the held word it would be searched as (FORMS below): "repentant" is searched as repentance.
   The word it is most often a slip of (SLIPS below) is a held word that sounds the same (whine, wine), or is a letter
   or so away (satin, satan), where the held word is in many texts and the typed one is little used.
   A word only the Bible holds stays on the list: which verses are indexed depends on the edition, and a word the index
   holds is found before the list is asked.
   After them come the words the Bible or the letters say only in another form, each with it: "protection=protect", "revival=revive"
   (read by search/near-word.js otherForm; 2026-12-23). The letters say "protect" and "revived": a search for the noun
   found none of them. A pair is a word and one WordNet derives from it at once, no opposite, their endings alone
   different (TAIL below).
   Deterministic: sorted, every step a fixed order.

   Source and license: WordNet 3.1, Princeton University (tools/build-wordnet-lex.mjs names the download, its sha256 and
   the license, which the file carries). How words sound: the CMU Pronouncing Dictionary, Carnegie Mellon University
   (BSD license), https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict, put into the same folder;
   only read here, none of it is in the file.

   Usage:  node tools/build-real-words.mjs <wordnet dict dir>            (write `words` into search-lexicon.json)
           node tools/build-real-words.mjs <wordnet dict dir> --check    (exit 1 when they are stale)
   ═══════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { docs as buildDocs, loadCorpus, ASSETS } from './search-bench/corpus.mjs';

const DICT = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!DICT || !fs.existsSync(path.join(DICT, 'data.noun')) || !fs.existsSync(path.join(DICT, 'cmudict.dict'))) {
  console.error('usage: node tools/build-real-words.mjs <wordnet dict dir, with cmudict.dict in it> [--check]');
  process.exit(2);
}
const OUT = path.join(ASSETS, 'search-lexicon.json');
const mod = (/** @type {string} */ p) => import(pathToFileURL(path.join(ASSETS, 'src/search', p)).href);
const { kjvEncode } = await mod('tokenize.js');
const { joinApostropheS } = await mod('ranking.js');
const { nearestWord } = await mod('near-word.js');
const { wordForms } = await mod('word-forms.js');
const { MS_SEARCH_DEFAULTS } = await mod('search-config.js');

/** Words in use that are newer than WordNet and the model's vocabulary. */
const NEWER = ['android', 'biden', 'bitcoin', 'chatgpt', 'coronavirus', 'covid', 'cryptocurrency', 'fentanyl', 'iphone', 'lgbtq',
  'livestream', 'netflix', 'putin', 'selfie', 'selfies', 'smartphone', 'smartphones', 'tiktok', 'transgender', 'vape',
  'vaping', 'zelensky', 'zoom'];

const POS = ['noun', 'verb', 'adj', 'adv'];
/** @type {Record<string, string>} */ const LETTER = { n: 'noun', v: 'verb', a: 'adj', s: 'adj', r: 'adv' };
const read = (/** @type {string} */ f) => fs.readFileSync(path.join(DICT, f), 'latin1').split('\n');
/** @type {Set<string>} WordNet's words in small letters */ const common = new Set();
/** @type {Set<string>} its names, a name of several words by each */ const names = new Set();
/** @type {Map<string, Set<string>>} a word's synonyms */ const mates = new Map();
/** @type {Map<string, string[]>} an irregular form's base forms */ const irregular = new Map();
/** @type {Map<string, string[]>} a synset's words */ const synsets = new Map();
/** @type {Array<[string[], string[], string]>} each synset's words, the synsets it is linked with as a word's form, its gloss */ const links = [];
let verbsFrom = 0;
let adjectivesFrom = 0;
let adverbsFrom = 0;
for (const p of POS) {
  if (p === 'verb') verbsFrom = links.length;
  if (p === 'adj') adjectivesFrom = links.length;
  if (p === 'adv') adverbsFrom = links.length;
  for (const line of read('data.' + p)) {
    if (!line || line.startsWith('  ')) continue;
    const f = line.split(' | ')[0].split(' ');
    const words = Array.from({ length: parseInt(f[3], 16) }, (_, i) => f[4 + 2 * i].replace(/\([a-z]+\)$/, ''));
    for (const w of words) {
      if (/^[a-z]+$/.test(w)) common.add(w);
      else if (/^[A-Z][A-Za-z]*(_[A-Z][A-Za-z]*)*$/.test(w)) for (const x of w.split('_')) names.add(x.toLowerCase());
    }
    const one = words.map((w) => w.toLowerCase()).filter((w) => /^[a-z]+$/.test(w));
    synsets.set(p + f[0], one);
    /** derived from, of the noun, an attribute, the opposite, similar */ const to = [];
    for (let k = 4 + 2 * words.length, n = +f[k++]; n > 0; n--, k += 4) if ('+\\=!&'.includes(f[k])) to.push(LETTER[f[k + 2]] + f[k + 1]);
    links.push([one, to, line.slice(line.indexOf(' | ') + 3).split(/[;:"]/)[0].toLowerCase()]);
    for (const w of one) {
      if (!mates.has(w)) mates.set(w, new Set());
      for (const x of one) if (x !== w) /** @type {Set<string>} */ (mates.get(w)).add(x);
    }
  }
  for (const line of read(p + '.exc')) {
    const [w, ...base] = line.trim().split(' ');
    if (/^[a-z]+$/.test(w)) irregular.set(w, (irregular.get(w) || []).concat(base));
  }
}
const ENDINGS = [['s', ''], ['es', ''], ['ies', 'y'], ['ed', ''], ['ed', 'e'], ['ied', 'y'], ['ing', ''], ['ing', 'e'],
  ['er', ''], ['er', 'e'], ['ier', 'y'], ['est', ''], ['est', 'e'], ['iest', 'y'], ['men', 'man']];
/** A word and the base forms it may be a form of. @param {string} w */
const bases = (w) => {
  const out = [w, ...(irregular.get(w) || [])];
  for (const [end, base] of ENDINGS) if (w.endsWith(end) && w.length - end.length + base.length >= 3) out.push(w.slice(0, -end.length) + base);
  const doubled = /^(.+?)([^aeiou])\2(?:ed|ing|er|est)$/.exec(w);
  if (doubled) out.push(doubled[1] + doubled[2]);
  return out;
};

/** @type {Set<string>} words the texts beside the Bible hold */ const own = new Set();
/** @type {Set<string>} words the Bible holds */ const inBible = new Set();
/** @type {Map<string, number>} words any text holds, by how many hold it */ const held = new Map();
for (const d of await buildDocs()) {
  for (const t of new Set(joinApostropheS(kjvEncode((d.text || '') + ' ' + (d.title || ''))))) { held.set(t, (held.get(t) || 0) + 1); (d.kind === 'verse' ? inBible : own).add(t); }
}
const heard = (/** @type {string} */ w) => w[0] + w.replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
const heldBySound = new Set([...held.keys()].map(heard).filter((s) => s.length >= 4));
/** Letters apart (Levenshtein; `swaps`: a swapped pair is one), or 9 past `most`. @param {string} a @param {string} b */
const apart = (a, b, most = 2, swaps = false) => {
  if (Math.abs(a.length - b.length) > most) return 9;
  /** @type {number[]} */ let last = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    /** @type {number[]} */ const next = new Array(b.length + 1).fill(9);
    if (i <= most) next[0] = i;
    let least = next[0];
    for (let j = Math.max(1, i - most); j <= Math.min(b.length, i + most); j++) {
      let d = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (swaps && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, last[j - 2] + 1);
      next[j] = d;
      if (d < least) least = d;
    }
    if (least > most) return 9;
    last = row;
    row = next;
  }
  return row[b.length] > most ? 9 : row[b.length];
};
/** @type {Set<string>} the held words and all they begin with */ const begins = new Set();
for (const h of held.keys()) for (let n = 3; n <= h.length; n++) begins.add(h.slice(0, n));
const heldBases = new Set([...held.keys()].flatMap(bases));
/** A word as heard, whichever way its s, c, k or f is written ("defence", "sceptic", "sulphur"). */
const written = (/** @type {string} */ w) => heard(w.replace(/ph/g, 'f').replace(/[ckqz]/g, 's'));
const otherSpelling = (/** @type {string} */ w) => bases(w).some((b) => [...(mates.get(b) || [])].some((m) => heldBases.has(m) && apart(b, m) <= 2 && written(b) === written(m))) || (w.includes('j') && held.has(w.replace(/j/g, 'y')));

const isCommon = (/** @type {string} */ w) => bases(w).some((b) => common.has(b));

/* FORMS. Is a word a form of the held word it would be searched as (repentant: repentance)? The engine may then go on
   searching it so. WordNet links a word with those derived from it, its opposite, its attribute and its synonyms, and
   its gloss says the word another is made of ("with modesty"); a link counts between two words that begin alike, or are
   the same after a prefix. Two links are followed at most; a third only between words that are mostly the same
   (productive, production; not communists, community). */
const PREFIXES = ['un', 'in', 'im', 'ir', 'il', 'dis', 'non', 'mis', 'over', 'under', 're', 'anti', 'inter', 'super'];
const sameStart = (/** @type {string} */ a, /** @type {string} */ b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };
const alike = (/** @type {string} */ a, /** @type {string} */ b) => {
  const same = sameStart(a, b);
  const short = Math.min(a.length, b.length);
  return same >= 4 ? same >= short * 0.6 : same >= 3 && same >= short - 1;
};
const prefixed = (/** @type {string} */ a, /** @type {string} */ b) => PREFIXES.some((p) => a === p + b || b === p + a);
/** @type {Map<string, Set<string>>} */ const family = new Map();
const link = (/** @type {string} */ a, /** @type {string} */ b) => {
  if (a === b || !(alike(a, b) || prefixed(a, b))) return;
  for (const [x, y] of [[a, b], [b, a]]) (family.get(x) || /** @type {any} */ (family.set(x, new Set()).get(x))).add(y);
};
for (const [ws, to, gloss] of links) {
  const near = ws.concat(...to.map((k) => synsets.get(k) || []));
  for (const a of ws) {
    for (const b of near) link(a, b);
    for (const g of gloss.match(/[a-z]+/g) || []) for (const b of bases(g)) if (common.has(b) && alike(a, b)) link(a, b);
  }
}
/** @type {Set<string>} */ const adjectives = new Set(links.slice(adjectivesFrom, adverbsFrom).flatMap((l) => l[0]));
/** A word and the words it is an inflection of: "-er" and "-est" only of an adjective ("narrower"; "ledger" is no ledge). */
const roots = (/** @type {string} */ w) => bases(w).filter((b) => b === w || (common.has(b) && (!/e(r|st)$/.test(w) || (irregular.get(w) || []).includes(b) || adjectives.has(b))));
/** What turns a word into its opposite: "reliable" is not searched as unreliable. */
const NOT = ['un', 'in', 'im', 'ir', 'il', 'dis', 'non', 'mis'];
/** @type {Set<string>} "again" words, the verb after "re" one of its own and the gloss saying so ("reunite", unite again);
    recreation is play before it is a second creation */
const anew = new Set();
const verbs = new Set(links.slice(verbsFrom, adjectivesFrom).flatMap((l) => l[0]));
for (const [ws, , gloss] of links.slice(verbsFrom, adjectivesFrom)) {
  if (/\b(again|anew|newly|new|once more|back)\b/.test(gloss)) for (const w of ws) if (w.startsWith('re') && verbs.has(w.slice(2))) anew.add(w);
}
const again = (/** @type {string} */ w, /** @type {string} */ h) => w === 're' + h && w !== 'recreation' && roots(w).some((x) => anew.has(x) || [...(family.get(x) || [])].some((y) => anew.has(y)));
/** An ending that makes a new word of the whole one before it (profitable, profitably; option, optional). */
const ADDED = ['ly', 'ally', 'al', 'ness', 'ful', 'less', 'ist', 'ists', 'ism', 'ship', 'hood'];
/** The same whole word before two such endings (christianity, christianize). */
const whole = (/** @type {string} */ w) => ADDED.concat('ity', 'ize').filter((e) => w.endsWith(e) && w.length - e.length >= 6 && (isCommon(w.slice(0, -e.length)) || names.has(w.slice(0, -e.length)))).map((e) => w.slice(0, -e.length));
const added = (/** @type {string} */ w, /** @type {string} */ h) => h.length >= 5 && (ADDED.some((e) => w === h + e) || (h.endsWith('le') && w === h.slice(0, -1) + 'y') || (h.endsWith('y') && w === h.slice(0, -1) + 'ily'));
const isForm = (/** @type {string} */ w, /** @type {string} */ h) => {
  if (NOT.some((p) => h.startsWith(p) && !w.startsWith(p) && alike(h.slice(p.length), w))) return false;
  if (again(w, h) || whole(w).some((x) => whole(h).includes(x))) return true;
  if (added(w, h) || added(h, w) || (w.startsWith('un') && held.has(w.slice(2)) && w.slice(2) === h)) return true;
  const goal = new Set(roots(h));
  const seen = new Set(roots(w));
  // to tease is to tear to pieces, and no form of it: most of the shorter word is the same
  if (sameStart(w, h) < 0.6 * Math.min(w.length, h.length) && ![...seen].some((x) => goal.has(x)) && !prefixed(w, h)) return false;
  let now = [...seen];
  for (let step = 0; ; step++) {
    if (now.some((x) => goal.has(x))) return step < 2 || (sameStart(w, h) >= 5 && (step < 3 || sameStart(w, h) >= 0.8 * Math.min(w.length, h.length)));
    if (step === 3) return false;
    /** @type {string[]} */ const next = [];
    for (const x of now) {
      for (const y of family.get(x) || []) {
        for (const b of roots(y)) if (!seen.has(b) && (alike(w, b) || prefixed(w, b))) { seen.add(b); next.push(b); }
      }
    }
    now = next;
  }
};

/** A word among this many most used is meant as typed ("the scene of the crime", "texas"). */
const MEANT = 3500;
/** ...and one among this many that a held word begins with, whatever it is ("jim", "cat"): the engine asks whether a
    finished word is one at all (stage-typo.js), and "wat", "tak" and "hom" are not. */
const USED = 20000;
const vocabulary = fs.readFileSync(path.join(ASSETS, 'semantic/vocab.txt'), 'utf8').split('\n');
/** @type {Map<string, number>} how much a word is used, 1 the most (the vocabulary's own order) */ const use = new Map(vocabulary.map((w, i) => [w, i + 1]));
const vocab = vocabulary.filter((w) => /^[a-z]{3,}$/.test(w));
const counted = read('cntlist.rev').map((l) => l.split('%')[0]).filter((w) => /^[a-z]{4,}$/.test(w) && common.has(w));
const words = new Set(NEWER);
for (const w of vocab.concat(counted)) {
  if (isCommon(w)) { if (!otherSpelling(w)) words.add(w); }
  else if (w.length >= 4 && names.has(w) && ((use.get(w) || MEANT) < MEANT || !heldBySound.has(heard(w)))) words.add(w);
}
for (const w of vocab) if (begins.has(w) && !held.has(w) && /** @type {number} */ (use.get(w)) < USED && (isCommon(w) || !heldBySound.has(heard(w)))) words.add(w);
const listed = [...words].filter((w) => !own.has(w) && kjvEncode(w).length === 1 && kjvEncode(w)[0] === w).sort();

/** The letters a word has, a bit each. */ const letters = (/** @type {string} */ w) => { let m = 0; for (const c of w) m |= 1 << (c.charCodeAt(0) - 97); return m; };
const bits = (/** @type {number} */ m) => { let n = 0; for (; m; m &= m - 1) n++; return n; };
/** @type {Map<number, Array<[string, number]>>} held words by length, each with its letters */ const byLength = new Map();
for (const h of held.keys()) if (/^[a-z]{3,}$/.test(h)) (byLength.get(h.length) || /** @type {any} */ (byLength.set(h.length, []).get(h.length))).push([h, letters(h)]);
/** The held words that may be within two letters of `w` (an edit changes two of its letters at most). @param {string} w */
const around = (w) => {
  const mine = letters(w);
  /** @type {string[]} */ const out = [];
  for (let n = w.length - 2; n <= w.length + 2; n++) for (const [h, m] of byLength.get(n) || []) if (bits(m ^ mine) <= 4) out.push(h);
  return out;
};
/** The word the engine would search it as (searchCorrected, its budget 1 or 2). @param {string} w */
const searchedAs = (w) => {
  const budget = Math.max(1, Math.min(MS_SEARCH_DEFAULTS.maxFuzzy, Math.round(w.length * 0.2)));
  /** @type {Record<string, number>} */ const near = {};
  const far = Math.min(budget + 1, MS_SEARCH_DEFAULTS.maxFuzzy);
  for (const h of around(w)) if (apart(w, h, far) <= far) near[h] = held.get(h) || 0;
  return nearestWord(w, near, budget);
};

/* SLIPS. How likely a reader who typed `w` meant `h`: the more texts hold h and the less w is used, the likelier; less
   the way from one to the other. Words that sound the same are the surest (whine, wine), then a letter doubled, a pair
   swapped, a vowel for a vowel or beside one; the same consonants in long words with all their letters but one
   (prosecution, persecution; marital is no mortal); a consonant dropped, an r or l after another first (fiend, friend),
   or added, a letter too many less often than one left out. The longer the words, the less likely they are near by
   chance. A consonant for a consonant (pirate, Pilate) is no evidence by itself: the engine reads that by the words
   typed beside it. SLIP_FLOOR was chosen by eye over the whole list: under it most pairs are chance. */
const SLIP_FLOOR = 3.3;
const SOUND_FLOOR = 2.6;
/** @type {Map<string, Set<string>>} */ const sounds = new Map();
for (const line of fs.readFileSync(path.join(DICT, 'cmudict.dict'), 'utf8').split('\n')) {
  const m = /^([a-z]+)(?:\(\d\))? ([^#]+)/.exec(line);
  // stress aside, and every unstressed vowel but "ee" and "er" the same one
  if (m) (sounds.get(m[1]) || /** @type {any} */ (sounds.set(m[1], new Set()).get(m[1]))).add(m[2].trim().replace(/\b(?:AH|IH|EH|UH|AE|AA|AO)0\b/g, '@').replace(/\d/g, ''));
}
const soundsSame = (/** @type {string} */ a, /** @type {string} */ b) => { const to = sounds.get(b); return !!to && [...(sounds.get(a) || [])].some((s) => to.has(s)); };
/** How many of a word's letters the other lacks. @param {string} a @param {string} b */
const surplus = (a, b) => { const rest = [...b]; let n = 0; for (const c of a) { const at = rest.indexOf(c); if (at < 0) n++; else rest.splice(at, 1); } return n; };
const vowel = (/** @type {string} */ c) => 'aeiouy'.includes(c);
const single = (/** @type {string} */ w) => w.replace(/(.)\1/g, '$1');
const consonants = (/** @type {string} */ w) => single(w.replace(/[aeiouy]/g, ''));
loadCorpus();
/** @type {Set<string>} */ const small = /** @type {any} */ (globalThis).window.VotSearchData.STOP_WORDS;
/** How much stands against it, and the floor to clear; null: no slip of it. @param {string} w @param {string} h @returns {[number, number]|null} */
const against = (w, h) => {
  if (w[0] !== h[0] && w.slice(1) !== h && h.slice(1) !== w) return null;
  const far = apart(w, h, 2, true);
  if (far > 2) return null;
  if (soundsSame(w, h)) return [0, SOUND_FLOOR];
  if (w[0] !== h[0] || Math.min(w.length, h.length) < 4) return null;
  const least = Math.min(w.length, h.length);
  const short = least <= 4 ? 0.9 : least === 5 ? 0.7 : 0;
  if (single(w) === single(h)) return [0.2 + short / 2, SOUND_FLOOR];
  if (far === 1) {
    const [a, b] = w.length <= h.length ? [w, h] : [h, w];
    const at = sameStart(a, b);
    if (a.length === b.length) return a[at] === b[at + 1] && a[at + 1] === b[at] ? [0.4 + short, SLIP_FLOOR] : vowel(a[at]) && vowel(b[at]) ? [0.5 + short, SLIP_FLOOR] : null;
    const more = w.length > h.length ? 0.3 : 0;
    const blend = 'rl'.includes(b[at]) && at > 0 && !vowel(b[at - 1]);
    return [(vowel(b[at]) || b[at] === 'h' || blend ? 0.5 : 0.9) + more + short, SLIP_FLOOR];
  }
  return least >= 6 && consonants(w) === consonants(h) && consonants(w).length >= 4 && surplus(w, h) <= 1 && surplus(h, w) <= 1 ? [0.6, SLIP_FLOOR] : null;
};
const slipFor = (/** @type {string} */ w) => {
  if ((use.get(w) || MEANT) < MEANT) return '';
  let best = '';
  let bestScore = 0;
  for (const h of around(w)) {
    if (h === w || small.has(h)) continue;
    const cost = against(w, h);
    if (!cost) continue;
    const score = Math.log10(held.get(h) || 1) + 2 * Math.log10((use.get(w) || 30000) / 1000) - cost[0] + 0.15 * Math.max(0, Math.min(w.length, h.length) - 6);
    if (score >= cost[1] && (score > bestScore || (score === bestScore && h < best))) { best = h; bestScore = score; }
  }
  return best;
};

/** @type {string[]} */ const kept = [];
let forms = 0;
let slips = 0;
for (const w of listed) {
  // a word some text holds, or begins a held word with ("agent", agents), or whose own forms one holds ("materials",
  // material), is found and never asked about here
  if (begins.has(w) || wordForms(w, (/** @type {string} */ x) => small.has(x)).some((/** @type {string} */ x) => held.has(x))) { kept.push(w); continue; }
  const as = searchedAs(w);
  if (as && isForm(w, as)) { forms++; if (process.env.SHOW) console.log('form', w, as); continue; }
  const slip = slipFor(w);
  if (slip) { slips++; if (process.env.SHOW) console.log('slip', w, slip); }
  kept.push(slip ? w + '>' + slip : w);
}

/** What a word and another form of it may each end in, past the start they share: "protect-ion", "reviv-al" and "reviv-e". */
const TAIL = /^(?:|e|s|y|ed|es|al|ly|ing|ion|ate|ism|ist|ity|ive|ize|ise|ous|ful|ies|ied|able|ible|ance|ence|ancy|ency|ment|ness|ings|ions|ates|ated|ists|ives|ized|ised|ally|ation|ative|ating|ments|ations|iness|ily|i|ious|eous|ial|ical|ic|ian)$/;
/** One who does a thing, a thing without it, one like it: no other form of the word. */
const ELSE = /(?:er|or|ers|ors|less|like|ship|man|men)$/;
const isSmall = (/** @type {string} */ x) => small.has(x);
/** @type {Map<Set<string>, Set<string>>} what each side's words begin with */ const starts = new Map([own, inBible].map((side) => [side, new Set([...side].flatMap((h) => Array.from({ length: Math.max(0, h.length - 4) }, (_, i) => h.slice(0, 5 + i))))]));
/** Whether a side holds a word, a form of it or a longer one: what a search for it finds. */
const says = (/** @type {Set<string>} */ side, /** @type {string} */ w) => side.has(w) || /** @type {Set<string>} */ (starts.get(side)).has(w) || wordForms(w, isSmall).some((/** @type {string} */ x) => side.has(x));
const TOPICS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vendor/openbible-topic-votes/topic-scores.txt');
const topics = fs.readFileSync(TOPICS, 'utf8').split('\n').slice(1).map((l) => l.split('\t')[0].trim().toLowerCase());
/** @type {string[]} */ const other = [];
for (const w of [...new Set([...words, ...topics, ...inBible])].filter((x) => /^[a-z]{5,}$/.test(x) && isCommon(x)).sort()) {
  const lacking = [own, inBible].filter((side) => !says(side, w));
  let best = '';
  let most = 0;
  for (const y of lacking.length ? new Set(roots(w).flatMap((x) => [...(family.get(x) || [])]).flatMap(roots)) : []) {
    if (y === w || y.length < 3 || small.has(y) || wordForms(w).includes(y) || ELSE.test(w.replace(/ness$/, '')) !== ELSE.test(y) || NOT.some((n) => y.startsWith(n) !== w.startsWith(n))) continue;
    const said = lacking.filter((side) => says(side, y));
    let same = sameStart(w, y);
    while (same >= 3 && !(TAIL.test(w.slice(same)) && TAIL.test(y.slice(same)))) same--;
    if (!said.length || same < 3) continue;
    // the nearest, one the letters say before one the Bible does, the shortest ("protect", not "protecting")
    const score = same * 10 - y.length + (said.includes(own) ? 5 : 0);
    if (score > most || (score === most && y < best)) { best = y; most = score; }
  }
  if (best) { other.push(w + '=' + best); if (process.env.SHOW) console.log('other', w, best); }
}

const { lexicon, words: before, ...head } = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const now = ' ' + kept.concat(other).join(' ') + ' ';
if (process.argv.includes('--check')) {
  if (before !== now) { console.error('[real-words] search-lexicon.json is stale: run tools/build-real-words.mjs (its header says how)'); process.exit(1); }
  console.log(`[real-words] ${kept.length} words, ${other.length} said in another form: current`);
} else {
  fs.writeFileSync(OUT, JSON.stringify({ ...head, generator: head.generator.replace(/(; words: .*)?$/, '; words: tools/build-real-words.mjs'), words: now, lexicon }, null, 2) + '\n');
  console.log(`[real-words] ${kept.length} real words no letter, study or topic holds, ${slips} with the word they may be a slip of (${forms} left out as a form of a held one), ${other.length} said in another form, ${now.length} bytes`);
}
