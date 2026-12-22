#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════════════
   tools/build-real-words.mjs — the real words no text of the app holds (2026-12-22)
   ═══════════════════════════════════════════════════════════════════════
   The search reads a typed word nothing holds as a slip of the nearest word some text holds. "york" and "pork" are no
   slips, and "new york" was searched as "new work". This writes the words the search knows to be words, the `words` of
   search-lexicon.json (the file the engine already fetches beside its index): one string, a space around each word. The
   engine (searchCorrected) never searches one of them as another word, and says that no text holds it.

   A word is on the list when it is:
     common   an English word in everyday use: in WordNet in small letters, itself or its base form, and either a whole
              word of the meaning model's vocabulary (semantic/vocab.txt, the most used words of English) or one WordNet's
              own counted texts use (cntlist.rev);
     a name   of four letters or more, in WordNet and in that vocabulary (york, texas);
     newer    than WordNet and the vocabulary (NEWER below).
   and is not:
     held by a letter, a study or an Answers topic, title or text (every edition's index has those, so it is found);
     another spelling of a word some text holds: a WordNet synonym at most two letters away (colour, color);
     a name heard as a word some text holds: the same first letter and consonants, three or more (shepard, shepherd);
     typed here for a word the texts hold (MIXED_UP below): "dessert" is a slip of desert, "manager" of manger.
   A word only the Bible holds stays on the list: which verses are indexed depends on the edition, and a word the index
   holds is found before the list is asked.
   Deterministic: sorted, every step a fixed order.

   Source and license: WordNet 3.1, Princeton University (tools/build-wordnet-lex.mjs names the download, its sha256 and
   the license, which the file carries).

   Usage:  node tools/build-real-words.mjs <wordnet dict dir>            (write `words` into search-lexicon.json)
           node tools/build-real-words.mjs <wordnet dict dir> --check    (exit 1 when they are stale)
   ═══════════════════════════════════════════════════════════════════════ */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { docs as buildDocs, ASSETS } from './search-bench/corpus.mjs';

const DICT = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!DICT || !fs.existsSync(path.join(DICT, 'data.noun'))) {
  console.error('usage: node tools/build-real-words.mjs <wordnet dict dir> [--check]');
  process.exit(2);
}
const OUT = path.join(ASSETS, 'search-lexicon.json');
const mod = (/** @type {string} */ p) => import(pathToFileURL(path.join(ASSETS, 'src/search', p)).href);
const { kjvEncode } = await mod('tokenize.js');
const { joinApostropheS } = await mod('ranking.js');

/** Words in use that are newer than WordNet and the model's vocabulary. */
const NEWER = ['android', 'biden', 'bitcoin', 'chatgpt', 'coronavirus', 'covid', 'cryptocurrency', 'fentanyl', 'iphone', 'lgbtq',
  'livestream', 'netflix', 'putin', 'selfie', 'selfies', 'smartphone', 'smartphones', 'tiktok', 'transgender', 'vape',
  'vaping', 'zelensky', 'zoom'];
/** Words that are the usual slip, or another spelling, of one the texts hold (desert, manger, persecution, Halleluyah), picked by
 *  hand from the 4,848 whose nearest word would else be searched; and words the texts write as two (hell fire, after life). */
const MIXED_UP = new Set(['dessert', 'manager', 'parish', 'parishes', 'whine', 'hoarse', 'crater', 'cannon', 'warship', 'warships',
  'plaque', 'plaques', 'prefect', 'morale',
  'aisles', 'allusion', 'braking', 'capitol', 'chafe', 'chef', 'chefs', 'cubic', 'diner', 'discrete', 'elisa', 'ernest',
  'exultation', 'fiend', 'formally', 'galileo', 'gory', 'hallelujah', 'heather', 'holly', 'knight', 'knights', 'lyon',
  'massage', 'mediation', 'ordnance', 'pirate', 'posture', 'prosecute', 'prosecuted', 'prosecution', 'prostate',
  'rupture', 'seep', 'sward', 'untie', 'vary', 'waive', 'waived', 'wrenched',
  'afterlife', 'childlike', 'earthbound', 'faraway', 'freshwater', 'godforsaken', 'godlike', 'haircut', 'handmade',
  'hellfire', 'lifelike', 'lifelong', 'lifespan', 'runaway', 'saltwater', 'seagull', 'snowfall', 'someplace',
]);

const POS = ['noun', 'verb', 'adj', 'adv'];
const read = (/** @type {string} */ f) => fs.readFileSync(path.join(DICT, f), 'latin1').split('\n');
/** @type {Set<string>} WordNet's words in small letters */ const common = new Set();
/** @type {Set<string>} its names, a name of several words by each */ const names = new Set();
/** @type {Map<string, Set<string>>} a word's synonyms */ const mates = new Map();
/** @type {Map<string, string[]>} an irregular form's base forms */ const irregular = new Map();
for (const p of POS) {
  for (const line of read('data.' + p)) {
    if (!line || line.startsWith('  ')) continue;
    const f = line.split(' | ')[0].split(' ');
    const words = Array.from({ length: parseInt(f[3], 16) }, (_, i) => f[4 + 2 * i].replace(/\([a-z]+\)$/, ''));
    for (const w of words) {
      if (/^[a-z]+$/.test(w)) common.add(w);
      else if (/^[A-Z][A-Za-z]*(_[A-Z][A-Za-z]*)*$/.test(w)) for (const x of w.split('_')) names.add(x.toLowerCase());
    }
    const one = words.map((w) => w.toLowerCase()).filter((w) => /^[a-z]+$/.test(w));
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
/** @type {Set<string>} words any text holds */ const held = new Set();
for (const d of await buildDocs()) {
  for (const t of joinApostropheS(kjvEncode((d.text || '') + ' ' + (d.title || '')))) { held.add(t); if (d.kind !== 'verse') own.add(t); }
}
const heard = (/** @type {string} */ w) => w[0] + w.replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
const heldBySound = new Set([...held].map(heard).filter((s) => s.length >= 4));
/** Letters apart (Levenshtein). @param {string} a @param {string} b */
const apart = (a, b) => {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
const heldBases = new Set([...held].flatMap(bases));
const otherSpelling = (/** @type {string} */ w) => bases(w).some((b) => [...(mates.get(b) || [])].some((m) => heldBases.has(m) && apart(b, m) <= 2));

const vocab = fs.readFileSync(path.join(ASSETS, 'semantic/vocab.txt'), 'utf8').split('\n').filter((w) => /^[a-z]{3,}$/.test(w));
const counted = read('cntlist.rev').map((l) => l.split('%')[0]).filter((w) => /^[a-z]{4,}$/.test(w) && common.has(w));
const isCommon = (/** @type {string} */ w) => bases(w).some((b) => common.has(b));
const words = new Set(NEWER);
for (const w of vocab.concat(counted)) {
  if (isCommon(w)) { if (!otherSpelling(w)) words.add(w); }
  else if (w.length >= 4 && names.has(w) && !heldBySound.has(heard(w))) words.add(w);
}
const kept = [...words].filter((w) => !own.has(w) && !MIXED_UP.has(w) && kjvEncode(w).length === 1 && kjvEncode(w)[0] === w).sort();

const { lexicon, words: before, ...head } = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const now = ' ' + kept.join(' ') + ' ';
if (process.argv.includes('--check')) {
  if (before !== now) { console.error('[real-words] search-lexicon.json is stale: run tools/build-real-words.mjs (its header says how)'); process.exit(1); }
  console.log(`[real-words] ${kept.length} words: current`);
} else {
  fs.writeFileSync(OUT, JSON.stringify({ ...head, generator: head.generator.replace(/(; words: .*)?$/, '; words: tools/build-real-words.mjs'), words: now, lexicon }, null, 2) + '\n');
  console.log(`[real-words] ${kept.length} real words no letter, study or topic holds, ${now.length} bytes`);
}
