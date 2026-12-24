/* ═══════════════════════════════════════════════════════════════════════
   search/warm-read.js — what the engine reads of an index once it is in use
   ═══════════════════════════════════════════════════════════════════════
   The originals' keys (a text's sentences, a letter's runs of words) and the token store, read from the index's
   stored fields after it swaps in, and the first search waits for them. Moved out of engine.js (search200 h8,
   2026-11-04) unchanged, so the search worker (worker-ops.js 'warm') reads them with the same code as the page:
   nothing here reads the engine's state; the KJV wording a verse is read with is passed in (`V`, kjv-twin.js). */
import { kjvEncode } from './tokenize.js';
import { twinTokens, twinSentences } from './kjv-twin.js';

/** A token no query holds, between a verse's two wordings. */
export const TWIN_SEP = '|';
/** Between a verse's two wordings: no typed run reaches across it, and a window or an alignment reads each alone
    (eachWording, wordingsOf). */
export const TWIN_GAP = new Array(12).fill(TWIN_SEP);
/** A text's tokens with its KJV wording after them (a verse worded otherwise in the KJV, in `V`); `own` as it is else. */
export function withKjvView(/** @type {import('./kjv-twin.js').KjvView|null} */ V, /** @type {any} */ ms, /** @type {number|undefined} */ sid, /** @type {string[]} */ own) {
  const kjv = V && V.ms === ms ? twinTokens(V, sid) : null;
  if (!kjv) return own;
  if (kjv.length === own.length) {
    let i = 0;
    while (i < own.length && own[i] === kjv[i]) i++;
    if (i === own.length) return own;
  }
  return own.concat(TWIN_GAP, kjv);
}
export const ORIGINAL_KINDS = new Set(['verse', 'letter', 'wtlb', 'blessed']);
/** The sentences of a text, as character spans (a sentence ends at . ! ? ; or a line's end). */
export function sentenceSpans(text) {
  const out = [];
  const re = /[^.!?;\n]+[.!?;]*/g;
  let m;
  while ((m = re.exec(text))) out.push({ start: m.index, end: m.index + m[0].length, text: m[0] });
  return out;
}
/* HIS NAME AS THE EDITIONS PRINT IT (sr11, 2026-10-15). The studies and the Matthew Study Bible restore His name
   in the verses they quote ("When YahuShua heard these things, He marveled at him"), and the edition the index
   holds prints "Jesus" (Luke 7:9): the study's sentence never met its verse's key, and the study led the verse. */
export const RESTORED_NAME = /^(?:yahushua|yeshua|yahshua|yahusha|yeshu)$/;
export const nameAsPrinted = (/** @type {string} */ t) => (RESTORED_NAME.test(t) ? 'jesus' : t);
/** A sentence's key: its words as the index reads them, His name as printed; null under five words (too common to mean one text). */
export function sentenceKey(s) {
  return tokensKey(kjvEncode(s));
}
/** The key of a sentence read as tokens (a verse's KJV wording, kjv-twin.js). */
export function tokensKey(/** @type {string[]} */ toks) {
  return toks.length >= 5 ? toks.map(nameAsPrinted).join(' ') : null;
}
/* Words To Live By cuts its excerpts mid-sentence and the Answers reprints re-punctuate, so a
   whole-sentence key misses them: a letter, Words To Live By or Blessed text is also keyed by
   runs of SHINGLE words, a content-chosen quarter of them (hash % 4 === 0), which both sides
   pick alike wherever the run falls. Verses are short: their sentence keys suffice. */
export const SHINGLE = 8;
/** FNV-1a over a run of tokens. */
export function runHash(toks, from) {
  let h = 0x811c9dc5;
  for (let i = from; i < from + SHINGLE; i++) {
    const t = toks[i];
    for (let c = 0; c < t.length; c++) h = Math.imul(h ^ t.charCodeAt(c), 16777619);
    h = Math.imul(h ^ 32, 16777619);
  }
  return h >>> 0;
}
/** @param {string[]} toks @param {(h:number) => void} each */
export function eachShingle(toks, each) {
  for (let i = 0; i + SHINGLE <= toks.length; i++) { const h = runHash(toks, i); if (h % 4 === 0) each(h); }
}
/** @template T @param {Map<any, T[]>} m @param {any} k @param {T} id */
export const addTo = (m, k, id) => {
  const list = m.get(k);
  if (!list) m.set(k, [id]);
  else if (list[list.length - 1] !== id) list.push(id);
};
/* A LETTER'S HEADING IS NO ONE'S WORDS (sr11, 2026-10-15). Every Answers excerpt opens with the heading of the letter
   it comes from ("1/29/05 From The Lord, Our God and Savior The Word of The Lord Spoken to Timothy For The Lord's
   Little Flock, and For All Those Who Have Ears to Hear"), and a letter with an addendum or a second word holds one in
   its text (Volume One's "Christmas", Volume Four's "Obey God"). Keyed, that heading's runs named "Obey God" the
   original of any Answers passage the model matched next to a heading, and it led searches about other things
   (benchmark t320 "keep watch", t401 "come out of the churches"). A heading is never keyed. */
export const HEADING = /(?:\d{1,2}\/\d{1,2}\/\d{2,4}\s+)?(?:From [^.!?\n]{0,80}?Savior\s+)?[^.!?\n]{0,40}?(?:to|from) Timothy\s+For [^.!?\n]{0,120}?Ears to Hear/gi;
/** Key one stored doc if it is an original: its sentences (a verse's in its KJV wording too, `V`) and, past a verse,
    its runs of words. */
export function addOriginal(/** @type {Map<number, number[]>} */ O, /** @type {Map<number, number[]>} */ S, /** @type {Map<string, any>} */ D, /** @type {string} */ id, /** @type {any} */ f,
  /** @type {import('./kjv-twin.js').KjvView|null} */ V, /** @type {number} */ sid) {
  if (!f || !ORIGINAL_KINDS.has(f.kind) || !f.text) return;
  D.set(id, f);
  const text = f.kind !== 'verse' && /ears to hear/i.test(f.text) ? f.text.replace(HEADING, '\n') : f.text;
  for (const sp of sentenceSpans(text)) {
    const k = sentenceKey(sp.text);
    if (k) addTo(O, keyNumber(k), sid);
  }
  if (f.kind !== 'verse') eachShingle(kjvEncode(text), (h) => addTo(S, h, sid));
  else if (V) for (const toks of twinSentences(V, sid)) { const k = tokensKey(toks); if (k) addTo(O, keyNumber(k), sid); }
}
/** A store being filled: `add` one stored doc, `done` the store; `V` the KJV wording its verses are read with. */
export function storeBuilder(/** @type {any} */ ms, /** @type {import('./kjv-twin.js').KjvView|null} */ V) {
  /** @type {Map<string, number>} */ const ids = new Map();
  /** @type {string[]} */ const words = [];
  /** @type {string[]} */ const keys = [];
  /** @type {number[]} */ const base = [];
  /** @type {number[]} */ const from = [];
  /** @type {number[]} */ const to = [];
  let toks = new Uint32Array(1 << 20);
  let n = 0;
  const idOf = (/** @type {string} */ key, /** @type {string} */ word, /** @type {number} */ b) => {
    let id = ids.get(key);
    if (id === undefined) { id = words.length; ids.set(key, id); words.push(word); keys.push(key); base.push(b); }
    return id;
  };
  const sId = idOf('s', 's', -1);
  return {
    add(/** @type {number} */ shortId, /** @type {any} */ f) {
      if (!f) return;
      const raw = withKjvView(V, ms, shortId, kjvEncode((f.text || '') + ' ' + (f.title || '')));
      if (n + raw.length > toks.length) {
        const t = new Uint32Array(Math.max(Math.ceil(toks.length * 1.5), n + raw.length));
        t.set(toks.subarray(0, n));
        toks = t;
      }
      const a = n;
      for (let i = 0; i < raw.length; i++) {
        const w = raw[i];
        if (w === 's' && n > a) {
          // joinApostropheS: the "s" joins the word before it
          const prev = toks[n - 1];
          toks[n - 1] = idOf(keys[prev] + "'s", words[prev] + 's', prev);
        } else {
          toks[n++] = idOf(w, w, -1);
        }
      }
      from[shortId] = a;
      to[shortId] = n;
    },
    /** @returns {import('./engine.js').TokenStore} */
    done() {
      return {
        ms, words, ids, sId,
        base: Int32Array.from(base),
        toks: (words.length < 65536 ? Uint16Array : Uint32Array).from(toks.subarray(0, n)),
        from: Uint32Array.from(from, (x) => x || 0),
        to: Uint32Array.from(to, (x) => x || 0),
      };
    },
  };
}

/** A store without its index and with its words in one text, as it travels: a word's number is its place there, and its
    other form ("gods" of "god's") is the word without the mark. */
export function packStore(/** @type {import('./engine.js').TokenStore} */ { ms: _ms, words: _words, ids, ...rest }) {
  return { keys: [...ids.keys()].join(' '), ...rest };
}
/** The store packStore packed, but for its index. */
export function unpackStore(/** @type {ReturnType<typeof packStore>} */ { keys, ...rest }) {
  const all = keys.split(' ');
  return { ...rest, words: all.map((k) => k.replace(/'/g, '')), ids: new Map(all.map((k, i) => [k, i])) };
}

/**
 * The originals' keys and the token store of an index, in one pass over its stored fields (the search worker's read,
 * worker-ops.js): what engine.js readOriginals and readStore make of it, but the docs map, which the page makes of
 * its own stored fields.
 * @param {any} ms  an index, or what of one this reads: _storedFields, _documentIds (and _nextId, _fieldIds for `V`)
 * @param {import('./kjv-twin.js').KjvView|null} V
 */
export function readWarm(ms, V) {
  /** @type {Map<number, number[]>} */ const O = new Map();
  /** @type {Map<number, number[]>} */ const S = new Map();
  const D = new Map();
  const ids = ms._documentIds;
  const b = storeBuilder(ms, V);
  for (const [sid, f] of ms._storedFields) addOriginal(O, S, D, ids.get(sid), f, V, sid);
  for (const [sid, f] of ms._storedFields) b.add(sid, f);
  return { O, S, D, store: b.done() };
}

/* THE KEYS ARE NUMBERS (12-23). The originals' 100,000 sentence keys and the letters' runs came to the page as entries
   of strings and were made into Maps again there: 0.6 s of its time on a slow phone after every open, and 17 MB held for
   a few lookups a search. A key is one number, a text its number in the index; packed, the keys stand in order and a
   lookup halves its way to the one it asks for, so nothing is made of them on the page. */
/** What a lookup of originals is asked: the texts (their numbers in the index) under a key. @typedef {{ get: (key: number) => ArrayLike<number>|undefined }} Keys */
/** A sentence key as one number of 53 bits (cyrb53, public domain): no two of the library's 97,431 meet (looked at
    12-23; kjv-twin-shipped.test.js reads the KJV's each time). A run's key is a number already (runHash). */
export function keyNumber(/** @type {string} */ k) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < k.length; i++) {
    const c = k.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}
/** Where `want` stands among `keys`, which are in order; -1: nowhere. */
function placeOf(/** @type {Float64Array} */ keys, /** @type {number} */ want) {
  let lo = 0;
  let hi = keys.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (keys[mid] === want) return mid;
    if (keys[mid] < want) lo = mid + 1; else hi = mid - 1;
  }
  return -1;
}
/** A map of keys to texts, packed: the keys in order, and the i-th one's texts from `from[i]` to `from[i + 1]`. */
export function packKeys(/** @type {Map<number, number[]>} */ M) {
  const keys = Float64Array.from(M.keys()).sort();
  const from = new Uint32Array(keys.length + 1);
  for (const [k, sids] of M) from[placeOf(keys, k) + 1] = sids.length;
  for (let i = 0; i < keys.length; i++) from[i + 1] += from[i];
  const texts = new Uint32Array(from[keys.length]);
  for (const [k, sids] of M) texts.set(sids, from[placeOf(keys, k)]);
  return { keys, from, texts };
}
/** What packKeys packed, asked as the map it was. @param {ReturnType<typeof packKeys>} p @returns {Keys} */
export function packedKeys(p) {
  return { get(k) { const i = placeOf(p.keys, k); return i < 0 ? undefined : p.texts.subarray(p.from[i], p.from[i + 1]); } };
}
/** @typedef {Pick<Map<string, any>, 'get' | 'has'> & Iterable<[string, any]>} Docs  original doc id -> its stored fields */
/** The originals' stored fields by doc id, asked of the index itself (readWarm's `D`, with nothing held). @returns {Docs} */
export function originalDocs(/** @type {any} */ ms) {
  const isOne = (/** @type {any} */ f) => !!f && ORIGINAL_KINDS.has(f.kind) && !!f.text;
  const get = (/** @type {string} */ id) => { const f = ms._storedFields.get(ms._idToShortId.get(id)); return isOne(f) ? f : undefined; };
  return {
    get,
    has: (/** @type {string} */ id) => !!get(id),
    * [Symbol.iterator]() { for (const [sid, f] of ms._storedFields) if (isOne(f)) yield [ms._documentIds.get(sid), f]; },
  };
}

/* AN ANSWERS EXCERPT NAMES ITS LETTER (search benchmark, 2026-10-05). An Answers topic is a
   chain of letter excerpts, each closed by its source: "~ [From “The Alarm of War” ~ Volume 7]"
   (1,421 of its 1,434 excerpts name a letter, Words To Live By or Blessed text by title). A
   sentence the reader put in other words matches no sentence or run of the letter word for word,
   so the excerpt holding most of the query names the original instead (47 of the 108 open misses
   had an Answers topic first). Moved here from engine.js (search200 W7d) so the search worker reads them too. */
export const CITE = /\[\s*From\s+[“"](.+)[”"]\s*~\s*([^\]]*)\]/;
/** A citation's collection, as the corpus names it. */
export const CITE_VOLUME = /** @type {Record<string, string>} */ ({
  "the lord's rebuke": 'rebuke', "letters to the lord's little flock": 'flock', 'letters from timothy': 'timothy',
  'words to live by: part one': 'wtlb1', 'words to live by: part two': 'wtlb2', 'the blessed': 'blessed',
});
export const citeKey = (/** @type {string} */ s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9]+/g, ' ').trim();
/** The originals by title (citeKey), from a docs map (the originals' stored fields by doc id, in the index's order). */
export function citeIndex(/** @type {Docs} */ D) {
  /** @type {Map<string, string[]>} */ const C = new Map();
  for (const [id, f] of D) if (f.kind !== 'verse' && f.title) addTo(C, citeKey(f.title), id);
  return C;
}
/** The original an excerpt's citation names, or null: read with the originals `D` and their titles (`cited`, made
    when a piece first cites). */
export function citedIn(/** @type {string} */ piece, /** @type {() => Map<string, string[]>} */ cited, /** @type {Docs} */ D) {
  const m = piece.match(CITE);
  if (!m) return null;
  const ids = cited().get(citeKey(m[1].replace(/[”"]\s*$/, '')));
  if (!ids) return null;
  const vol = m[2].trim().toLowerCase().replace(/[’‘]/g, "'");
  const v = /^volume (\d+)$/.exec(vol);
  const want = v ? 'v' + v[1] : CITE_VOLUME[vol];
  return ids.find((x) => D.get(x).volumeId === want) || (ids.length === 1 ? ids[0] : null);
}
/** An excerpt's words, each once, and the original it cites; read whole, with its tokens kept for `lem`. */
export function excerptToks(/** @type {string} */ piece, /** @type {((piece: string) => string|null)|null} */ cite) {
  return { toks: kjvEncode(piece), src: cite ? cite(piece) : null };
}
/**
 * The Answers topics' excerpts of an index (search200 W7d): doc id -> each excerpt's tokens (in order, repeats kept)
 * and the original it cites, as engine.js excerpts() reads them on the page, which makes their lemmas only when asked.
 * @param {any} ms  an index, or its _storedFields and _documentIds
 * @param {Map<string, any>} [D]  its originals' stored fields by doc id (readWarm's), else read here
 * @returns {Map<string, Array<{toks: string[], src: string|null}>>}
 */
export function readExcerpts(ms, D) {
  const ids = ms._documentIds;
  if (!D) {
    D = new Map();
    for (const [sid, f] of ms._storedFields) if (f && ORIGINAL_KINDS.has(f.kind) && f.text) D.set(ids.get(sid), f);
  }
  const docs = D;
  /** @type {Map<string, string[]>|null} */ let C = null;
  const cite = (/** @type {string} */ p) => citedIn(p, () => C || (C = citeIndex(docs)), docs);
  /** @type {Map<string, Array<{toks: string[], src: string|null}>>} */ const X = new Map();
  for (const [sid, f] of ms._storedFields) {
    if (!f || f.kind !== 'answers' || !f.text) continue;
    X.set(ids.get(sid), f.text.split('✦').map((p) => excerptToks(p, cite)));
  }
  return X;
}
