/* ═══════════════════════════════════════════════════════════════════════
   search/tokenize.js — shared tokenizer + archaic-pronoun folding
   ═══════════════════════════════════════════════════════════════════════
   `kjvEncode` is the ONE tokenizer used on BOTH sides of the engine — it is
   MiniSearch's `tokenize` (and processTerm is identity, since tokenize already
   folds), so index-time and query-time tokens are identical, and it backs the
   contiguous-phrase check in ranking.js. Folding rules (ported from the
   FlexSearch engine):
     1. lowercase
     2. strip diacritics (NFD → drop combining marks) — but ONLY when a non-ASCII
        char is present, so the all-ASCII corpus skips the costly normalize at
        index time while accented queries ("resurrección") still fold
     3. punctuation/symbols → space, then split on whitespace
     4. normalize archaic pronouns (thee/thou/ye→you, thy/thine→your) so KJV/ASV
        wording matches modern-translation wording and vice versa.
     5. a number word is its digits ("Part Two" → part 2; "one" aside), "&" is "and",
        and a negative contraction its two words ("don't", "dont" → do not): search200 B2.
     6. a word is one however it is spelled: "neighbour" → neighbor, "shew" → show, "Elias" → elijah (12-31),
        and however it is printed: "for ever" → forever, "to day" → today, "can not" → cannot.
   `expandArchaicTerms` is the reverse: a query token expands to every form it
   should HIGHLIGHT/snippet on ("you" highlights "thee"/"thou"/"ye").
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * Bidirectional archaic→modern normalization, applied at index AND query time.
 * Conservative: the pronouns, and (2026-09-27) the archaic AUXILIARIES that have
 * exactly one modern form (shalt, wilt, hast, hath, doth, dost, didst, canst), so
 * a verse quoted in KJV wording ("thou shalt not", "the LORD hath") lines up with
 * the NKJV text word for word and the phrase ranking can see it. General
 * verb-form stemming (saith/says, cometh/comes) stays out: it would cost precision
 * for little gain, and search/word-forms.js reaches those families at query time.
 * A table of its own keys: a plain object turned the token 'constructor' into Object's function (sweep W24).
 * @type {Object<string,string>}
 */
export const ARCHAIC_NORMALIZE = Object.assign(Object.create(null), {
  thee: 'you',
  thou: 'you',
  ye: 'you',
  thy: 'your',
  thine: 'your',
  thyself: 'yourself',
  // the archaic auxiliaries (one modern form each)
  shalt: 'shall',
  wilt: 'will',
  hast: 'have',
  hath: 'has',
  doth: 'does',
  dost: 'do',
  didst: 'did',
  canst: 'can',
});

/* ONE WORD, HOWEVER IT IS SPELLED (2026-12-31). "counsellor", "offence" and "dishonour" found nothing in the Volumes, and a reader of the
   King James who typed "love thy neighbor" or "lo, I am with you always" was shown another Bible: his own spells them otherwise. */
const rows = (/** @type {string} */ s) => s.split(',').map((row) => row.split(' '));
/* British and American: what stands before, the British letters, the American ones, what follows. By their stems: "devour", "praise" and
   "fulfilled" are spelled so everywhere. The last rows are the King James's own ("shew", "stedfast", "vail"). */
const SPELLINGS = rows('savi?|hon|neighb|fl?av|lab|col|arm|vap|val|od|rum|[rv]ig|clam|lend|havi|parl|hum|eav|harb|ard|cand|erv|anc|tum|ucc|ean|nam ou o r|$,'
  + 'off|def|pret|lic|comp enc ens,d gem gm,worshi pp p [ei]|$,counse|counci|marve|trave|quarre|leve|shrive|appare|jewe|reve|equa|cance|^woo ll l [eio]|$,'
  + '^ enq inq,prac tis tic [ei]|$,..[aeio]l|..[aio]n|..or|ic|im|mat|pt|th|og|gn|mn|as|ard is iz e[drs]?$|eth$|ing|ation,al ys yz e[drs]?$|ing,'
  + 'cept|pulch|cent|theat|meag|lust re er s?$,fulfi|disti|insti|enro l ll (?!l),ski|wi l ll f,^pl ough ow,^gr ey ay,^s?m oul ol d|$,^wa gg g on,^sul ph f,'
  + '^sh ew ow,^fu l ll nes,^v ail eil,^ intr entr eat,^ st est ablis,^st ed ead fas,^syc om am,^bas on in s?$,mus|traff|publ ick ic s?$|l,^l oth oath e,^pl ais as ter');
/* Its old spellings and names as they are written now. From the texts: the words that stand there in the ASV, the WEB and the BSB. */
const OLD_SPELLINGS = rows('alway always,throughly thoroughly,subtil subtle,subtilty subtlety,cloke cloak,jubile jubilee,brasen brazen,graffed grafted,'
  + 'morter mortar,spunge sponge,cummin cumin,lentiles lentils,carcase carcass,carcases carcasses,ax axe,jewellery jewelry,'
  + 'elias elijah,esaias isaiah,jonas jonah,osee hosea,jeremias jeremiah,noe noah,sion zion,juda judah,judaea judea,messias messiah,'
  + 'cesar caesar,cesarea caesarea,tyrus tyre,zidon sidon,melchisedec melchizedek,sara sarah,rachab rahab,booz boaz,pharez perez,'
  + 'gomorrha gomorrah,sodoma sodom,nineve nineveh,gedeon gideon,zaccheus zacchaeus,elisabeth elizabeth');
const BRITISH = new RegExp(SPELLINGS.map(([before, there, , after]) => `(?<=${before})${there}(?=${after || ''})`).join('|'));
/** @type {Object<string,string>} */ const AMERICAN = Object.fromEntries(SPELLINGS.map(([, there, here]) => [there, here]));
/** Each word met and how it is spelled: a text says its words again and again. */
const SPELT = new Map(/** @type {Array<[string, string]>} */ (OLD_SPELLINGS));
/** A word as it is spelled now, by an American: "honour" honor, "Noe" noah. @param {string} w */
export function spelt(w) {
  let s = SPELT.get(w);
  if (s === undefined) SPELT.set(w, s = w.replace(BRITISH, (m) => AMERICAN[m]));
  return s;
}
/** A word as the index has it: "thou" you, "honour" honor. @param {string} w */
export const asIndexed = (w) => ARCHAIC_NORMALIZE[w] || spelt(w);
/* The way back, for the marks: "savior" marks "Saviour", "show" marks "shew". */
/** @type {Array<[RegExp, string]>|null} */ let WAYS_BACK = null;
/** @type {Map<string, string[]>} */ const SPELLED = new Map();
/** Every way a word is spelled or printed, itself first. @param {string} w @returns {string[]} */
function spellings(w) {
  let all = SPELLED.get(w);
  if (!all) {
    WAYS_BACK ||= SPELLINGS.map(([before, there, here, after]) => [new RegExp(`(?<=${before})${here}(?=${after || ''})`), there]);
    const now = spelt(w), two = IN_TWO.flatMap(([b, ...before]) => before.filter((a) => a + b === now).map((a) => a + ' ' + b));
    SPELLED.set(w, all = [...new Set([w, now, ...two, ...OLD_SPELLINGS.filter((p) => p[1] === now).map((p) => p[0]), ...WAYS_BACK.map(([re, there]) => now.replace(re, there))])]);
  }
  return all;
}

/* A NUMBER IS ONE TOKEN HOWEVER IT IS WRITTEN (search200 B2, 2026-10-18). "Part Two" and
   "part 2" were different words, so a title typed with its number in digits (or written
   with digits and typed in words) matched only its other words and a denser neighbour led
   it. Two through twenty and the tens are their digits, first through twentieth and the
   tens' ordinals are 1st-20th, 30th...; a tens word and a units word ("twenty-four",
   "twenty-first") are one number (24, 21st); "twenty and four" stays three words, as the
   KJV writes it. Hundred and thousand stay words. "One" stays a word: it is mostly no
   number ("the one who", "no one", "one another", "the Holy One"), and as 1 it met every
   date and "Volume 1" an Answers topic cites (a sealed paraphrase lost its text so); a
   title's "One" is matched as 1 where titles are compared (ranking.js titleNumbers). */
const UNIT_WORDS = ('one two three four five six seven eight nine ten '
  + 'eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty').split(' ');
const UNIT_ORDINALS = ('first second third fourth fifth sixth seventh eighth ninth tenth '
  + 'eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth').split(' ');
const TENS_WORDS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const TENS_ORDINALS = ['twentieth', 'thirtieth', 'fortieth', 'fiftieth', 'sixtieth', 'seventieth', 'eightieth', 'ninetieth'];
/** @param {number} n */
const ordinal = (n) => n + ((n % 100 >= 11 && n % 100 <= 13) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
/**
 * Each number word or ordinal → its digits (index AND query time).
 * @type {Object<string,string>}
 */
export const NUMBER_FOLD = (function () {
  /** @type {Object<string,string>} */
  const m = Object.create(null);
  UNIT_WORDS.forEach((w, i) => { if (i) m[w] = String(i + 1); });   // not "one" (above)
  UNIT_ORDINALS.forEach((w, i) => { m[w] = ordinal(i + 1); });
  TENS_WORDS.forEach((w, i) => { m[w] = String(20 + 10 * i); });
  TENS_ORDINALS.forEach((w, i) => { m[w] = ordinal(20 + 10 * i); });
  return m;
})();

/* A NEGATIVE CONTRACTION IS ITS TWO WORDS (search200 B2). "don't look back" found its letter
   at #119, "do not look back" at #1 (the engine's expandContractions spells a typed one out);
   a reader types it without the apostrophe as often ("dont", sr11 t216), and the texts that
   contract (six Answers topics, two study chapters) indexed it as "don" and "t". Both sides
   now read "don't" and "dont" as "do not", "can't" and "cant" as "cannot", "won't" as "will
   not". A contraction typed bare is read so here, token by token, and the query keeps the
   word as typed: spelled out in the query string, it changed what the meaning model and the
   stop-word filter were given, and a sealed paraphrase lost its verse (sr11 saw the same).
   "wont" is no contraction here: the KJV's word ("the ox was wont to gore"). */
/** The bases a negative contraction leaves before its "nt", where they are not the word. */
const NT_BASE = Object.assign(Object.create(null), { wo: 'will', sha: 'shall', ai: 'am' });
/** The bases a contraction typed without its apostrophe is read for (never "wo": "wont"). */
const NT_BARE_BASES = 'ca do does did is are was were has have had could would should must need sha ai'.split(' ');
/** Every base a written contraction's "n't" follows ("wo" of won't too). */
const NT_BASES = NT_BARE_BASES.concat(['wo', 'might', 'ought', 'dare']);
/**
 * The words a negative contraction's base stands for: "ca" → "cannot", "do" → "do not".
 * @param {string} base  lowercase, as the contraction leaves it ("do" of don't, "wo" of won't)
 * @returns {string}
 */
export function negationOf(base) {
  return base === 'ca' ? 'cannot' : (NT_BASE[base] || base) + ' not';
}

/* A PRONOUN CONTRACTION IS ITS TWO WORDS TOO (search200 fix1). "youre the light of the world" met no
   text: "youre" is no index term, so the typo fixer made it "your" ("theyre" became "there"), and a text's
   own "you’re" indexed as "you" + "re", which "you are" never met. Both sides now read one as the reader
   means it: typed bare it is its two words, and the piece a written one leaves after its pronoun is its
   word ("you" + "re" is you are). A bare form that is a word of its own is none: "were", "well", "ill",
   "hell", "shell", "wed", "id", "its", "lets". Nor is "im" (the settle, the red team's rt1-rules): it is
   "in" one key over as often as "I’m", and "im the beginning god created" read as "i am the beginning"
   led a letter over Genesis 1:1; "I’m" written is I am. */
/** A pronoun contraction typed without its apostrophe → its words. */
export const PRONOUN_BARE = Object.assign(Object.create(null), {
  youre: 'you are', theyre: 'they are', youve: 'you have', weve: 'we have', theyve: 'they have',
  ive: 'i have', youll: 'you will', theyll: 'they will', itll: 'it will',
});
/** The piece a written pronoun contraction leaves → [the words it follows, the word it stands for]. */
export const PRONOUN_PIECE = Object.assign(Object.create(null), {
  re: [['you', 'we', 'they', 'who', 'what'], 'are'],
  ve: [['i', 'you', 'we', 'they', 'who', 'would', 'could', 'should', 'might', 'must'], 'have'],
  ll: [['i', 'you', 'he', 'she', 'it', 'we', 'they', 'that', 'there', 'who', 'what'], 'will'],
  m: [['i'], 'am'],
});
/* A CONTRACTION TYPED IS SPELLED OUT IN THE QUERY, as the text mostly has it: "don't look back" found its letter at #119,
   "do not look back" at #1. One typed without its apostrophe ("dont") is no typo: the corrector read "cant" as "chant" (sr11
   t216). It is heard here as its two words and never corrected, and the query keeps it as typed: spelled out, a sealed
   paraphrase lost its verse. */
/** The words of a contraction's base, its case kept where the base is the word ("Don't" is "Do not"). @param {string} base */
const notWords = (base) => {
  const b = base.toLowerCase();
  return negationOf(b) === b + ' not' ? base + ' not' : negationOf(b);
};
/* A pronoun contraction, bare or written, is spelled out as the reader means it ("youre", "you're" -> "you
   are"; "im", "I'm" -> "i am"; search200 fix1): typed bare it stayed one typed word, which no text holds
   whole, so a search for its words counted it once and the typo fixer still had it. */
const PRONOUN_WRITTEN = /* @__PURE__ */ (() => Object.keys(PRONOUN_PIECE).map((piece) => /** @type {[RegExp, string]} */ ([
  new RegExp('\\b(' + PRONOUN_PIECE[piece][0].join('|') + ")['\\u2019]" + piece + '\\b', 'gi'), ' ' + PRONOUN_PIECE[piece][1]])))();
const PRONOUN_TYPED_BARE = /* @__PURE__ */ (() => new RegExp('\\b(' + Object.keys(PRONOUN_BARE).join('|') + ')\\b', 'gi'))();
/** @param {string} q */
export function expandContractions(q) {
  let s = String(q).replace(/\b([a-z]+)n['\u2019]t\b/gi, (m, base) => notWords(base));
  for (const [re, word] of PRONOUN_WRITTEN) s = s.replace(re, (m, p) => p + word);
  return typedInTwo(s.replace(PRONOUN_TYPED_BARE, (m) => PRONOUN_BARE[m.toLowerCase()]));
}
/* A WORD A TEXT PRINTS IN TWO (2026-12-31). The King James prints "for ever", "to day", "every one" and "any thing", the letters "can
   not" (213 times); a reader types them as one, and of the lines of five words that hold one, half were not found first. Here the second
   word, then those before it. "From day to day" is no "today". */
const IN_TWO = rows('ever for,evermore for,day to,morrow to,night to,more any,one any every some,thing any every some,where any every some no,not can');
/** @typedef {{ to: string[], after: Object<string, string[]> }} Fold  what a word is, and what it is with the word before it */
/**
 * Every token kjvEncode folds, in one table so a plain word costs one lookup (the folds work token by token, never as a scan of
 * the string: a scan of every text for "n't" and " 000" cost a fifth more index time). `after`: the "t" of "don't", the "re" of
 * "you're", the "four" of "twenty-four", the "ever" of "for ever".
 */
const FOLD = (function () {
  /** @type {Object<string, Fold>} */ const m = Object.create(null);
  const of = (/** @type {string} */ w) => m[w] || (m[w] = { to: [w], after: Object.create(null) });
  const after = (/** @type {string} */ before, /** @type {string} */ w, /** @type {string} */ to) => { of(w).after[before] = to.split(' '); };
  for (const t of [ARCHAIC_NORMALIZE, NUMBER_FOLD, PRONOUN_BARE]) for (const w in t) of(w).to = t[w].split(' ');
  for (const b of NT_BARE_BASES) of(b + 'nt').to = negationOf(b).split(' ');
  for (const b of NT_BASES) after(b + 'n', 't', negationOf(b));
  for (const p in PRONOUN_PIECE) for (const b of PRONOUN_PIECE[p][0]) after(b, p, b + ' ' + PRONOUN_PIECE[p][1]);
  TENS_WORDS.forEach((tens, i) => { for (let u = 0; u < 9; u++) { after(tens, UNIT_WORDS[u], String(21 + 10 * i + u)); after(tens, UNIT_ORDINALS[u], ordinal(21 + 10 * i + u)); } });
  for (const [w, ...before] of IN_TWO) for (const b of before) after(b, w, b + w);
  of('000');
  return m;
})();

/** A typed line with each word typed in two as one ("for ever and ever" is "forever and ever"): its words are searched one by one. */
const typedInTwo = (/** @type {string} */ line) => line.replace(/\b(for|to|any|every|some|no|can)\s+(?=([a-z]+))/gi, (m, a, b, at) => {
  const f = FOLD[b.toLowerCase()], one = f && f.after[a.toLowerCase()];
  return one && !(one[0].startsWith('to') && line.slice(0, at).trim().toLowerCase().endsWith(b.toLowerCase())) ? a : m;
});

/* A NAME WRITTEN WITH AN INNER APOSTROPHE IS ONE WORD (search200 fix1). The letters write "Sha’ul",
   "Sh’khinah", "Tz’va’ot" and the editions "Hoshia'na", "Ba‘al": each split into two tokens ("sha" "ul"),
   so a reader's "shaul" never met them, and the letter holding "Well did My servant Sha’ul" ranked #20.
   An apostrophe between a letter and letters running to the word's end joins them, unless that tail is an
   English clitic: the "s" of a possessive, the "t" of a negative contraction, and "ll", "re", "ve", "d", "m"
   ("you’re", "I’m") stay apart, as their folds read them. */
const APOSTROPHES = /['’‘ʼ]/;
const CLITICS = new Set(['s', 't', 'll', 're', 've', 'd', 'm']);
const INNER_APOSTROPHE = /(?<=[a-z])['’‘ʼ]([a-z]+)(?![a-z0-9])/g;

/**
 * Tokenize + fold a string into normalized tokens.
 * @param {string} str
 * @param {string[]} [apart]  takes the two words of each one printed in two
 * @returns {string[]}
 */
export function kjvEncode(str, apart) {
  if (typeof str !== 'string' || !str) return [];
  let s = str.toLowerCase();
  // NFD-fold ONLY when a non-ASCII char is present (`[^ -~]` = anything outside
  // printable ASCII). The English corpus is ASCII, so this skips normalize on
  // ~every field at index time; accented queries still fold. ̀-ͯ are the
  // combining diacritical marks dropped after decomposition.
  if (/[^ -~]/.test(s)) s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (APOSTROPHES.test(s)) s = s.replace(INNER_APOSTROPHE, (m, tail) => (CLITICS.has(tail) ? m : tail));
  // A number written with thousands separators is one number: "144,000" is the
  // token 144000, as a reader types it (it split into 144 and 000). A space between
  // the thousands is a separator too ("144 000", joined below), but only before "000":
  // "psalm 119 105" is a chapter and a verse.
  if (s.indexOf(',') >= 0) s = s.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  if (s.indexOf('&') >= 0) s = s.replace(/&/g, ' and ');
  const out = [];
  foldTokens(s.replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/), out, null, null, apart);
  return out;
}

/**
 * The folds of the split words, into `out`: the loop kjvEncode and kjvEncodeAt share, so the two read the same
 * tokens. With `starts` (each split word's start in the text), each token's start goes to `outStarts`: what two
 * words make (24, 144000, "do" and "not" of "don't") starts where the first does.
 * @param {string[]} tokens @param {string[]} out @param {number[]|null} starts @param {number[]|null} outStarts @param {string[]} [apart]
 */
function foldTokens(tokens, out, starts, outStarts, apart) {
  let before = '';
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!t) continue;
    const f = FOLD[t];
    let at = starts ? starts[i] : 0;
    if (!f) { out.push(spelt(t)); if (outStarts) outStarts.push(at); before = t; continue; }
    if (t === '000' && /^\d+$/.test(out[out.length - 1])) { out[out.length - 1] += t; continue; }
    let to = f.after[before];
    if (to && !(before === 'to' && tokens[i - 2] === t)) {
      out.pop();
      if (outStarts) at = /** @type {number} */ (outStarts.pop());
      if (apart && to[0] === before + t) apart.push(before, t);
      before = '';
    } else { to = f.to; before = t; }
    for (const w of to) { out.push(w); if (outStarts) outStarts.push(at); }
  }
}

/** A thousands comma kjvEncode drops: a digit before it, three digits and no fourth after (`s[at]` the first). */
function thousandsComma(/** @type {string} */ s, /** @type {number} */ at) {
  const d = (/** @type {number} */ i) => { const c = s.charCodeAt(i); return c >= 48 && c <= 57; };
  return s.charCodeAt(at - 1) === 44 && d(at - 2) && d(at) && d(at + 1) && d(at + 2) && !d(at + 3);
}

/**
 * kjvEncode's tokens, each with where it starts in `str` (search200 B3: a run found in a text's tokens lands on
 * its place in the text). kjvEncode rewrites the string before it splits it; this reads the same rewrites in
 * place: the lowercase and accent folds through a map back to `str` when they change its length, "&" as "and",
 * and a thousands comma joining a number's two sides. The folds after the split are kjvEncode's own (foldTokens).
 * search/exact-runs.test.js holds the two to the same tokens.
 * @param {string} str
 * @returns {{tokens: string[], starts: number[]}}
 */
export function kjvEncodeAt(str) {
  /** @type {string[]} */ const tokens = [];
  /** @type {number[]} */ const starts = [];
  if (typeof str !== 'string' || !str) return { tokens, starts };
  let s = str.toLowerCase();
  /** @type {number[]|null} where each char of `s` came from in `str`; null: the same place */
  let from = null;
  // the accent fold, on the chars outside printable ASCII alone (the rest it leaves as they are)
  let moved = s.length !== str.length;
  if (!moved && /[^ -~]/.test(s)) {
    const f = s.replace(/[^ -~]/g, (c) => { const d = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); if (d.length !== 1) moved = true; return d; });
    if (!moved) s = f;
  }
  if (moved) {
    // a fold that changes the length (a mark dropped, a capital lowercased to two): a char at a time, mapped
    let f = '';
    from = [];
    for (let i = 0; i < str.length; i++) {
      let c = str[i].toLowerCase();
      if (/[^ -~]/.test(c)) c = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      f += c;
      for (let k = 0; k < c.length; k++) from.push(i);
    }
    s = f;
  }
  /** @type {string[]} */ const raw = [];
  /** @type {number[]} */ const rawAt = [];
  const re = /[a-z0-9]+|&/g;
  let end = -1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const at = m.index;
    const w = m[0];
    if (w !== '&' && raw.length && end === at - 1 && thousandsComma(s, at)) raw[raw.length - 1] += w;
    // an inner apostrophe joins a name's two sides, as kjvEncode reads it ("sha’ul" is shaul)
    else if (w !== '&' && raw.length && end === at - 1 && APOSTROPHES.test(s[at - 1]) && /^[a-z]+$/.test(w) && !CLITICS.has(w) && /[a-z]$/.test(raw[raw.length - 1])) raw[raw.length - 1] += w;
    else { raw.push(w === '&' ? 'and' : w); rawAt.push(from ? from[at] : at); }
    end = at + w.length;
  }
  foldTokens(raw, tokens, rawAt, starts);
  return { tokens, starts };
}

/**
 * Reverse-expansion map: each token → every form it should visually match.
 * Built from ARCHAIC_NORMALIZE so it's bidirectional by construction
 * ("you"→[you,thee,thou,ye]; "thee"→[thee,you,thou,ye]).
 * @type {Object<string,string[]>}
 */
export const ARCHAIC_EXPAND = /* @__PURE__ */ (function () {
  /** @type {Object<string,string[]>} */
  const m = Object.create(null);
  const pairs = Object.keys(ARCHAIC_NORMALIZE);
  for (let i = 0; i < pairs.length; i++) {
    const archaic = pairs[i];
    const modern = ARCHAIC_NORMALIZE[archaic];
    (m[modern] = m[modern] || [modern]).push(archaic);
    m[archaic] = m[archaic] || [archaic, modern];
  }
  // Second pass: every archaic form also sees its siblings (forms that map to
  // the same modern word) — so "thee" highlights "thou" too.
  for (const a in m) {
    const modernForm = ARCHAIC_NORMALIZE[a];
    if (!modernForm) continue;
    const siblings = m[modernForm];
    for (let j = 0; j < siblings.length; j++) {
      if (m[a].indexOf(siblings[j]) < 0) m[a].push(siblings[j]);
    }
  }
  // A number highlights in either spelling (B2): "6" marks "Six", "six" marks "6", and a
  // compound marks its hyphenated words ("24" marks "twenty-four").
  /** @param {string} a @param {string} b */
  const twin = (a, b) => {
    (m[a] = m[a] || [a]).push(b);
    (m[b] = m[b] || [b]).push(a);
  };
  for (const w in NUMBER_FOLD) twin(NUMBER_FOLD[w], w);
  TENS_WORDS.forEach((tw, i) => {
    for (let u = 0; u < 9; u++) {
      const n = 20 + 10 * i + u + 1;
      twin(String(n), tw + '-' + UNIT_WORDS[u]);
      twin(ordinal(n), tw + '-' + UNIT_ORDINALS[u]);
    }
  });
  return m;
})();

/**
 * Expand query terms to all forms to highlight on, deduped.
 * @param {string[]} terms
 * @returns {string[]}
 */
export function expandArchaicTerms(terms) {
  if (!terms || !terms.length) return [];
  const out = [];
  const seen = Object.create(null);
  for (let i = 0; i < terms.length; i++) {
    const t = (terms[i] || '').toLowerCase();
    if (!t) continue;
    const variants = spellings(t).flatMap((w) => ARCHAIC_EXPAND[w] || [w]);
    for (let j = 0; j < variants.length; j++) {
      if (!seen[variants[j]]) {
        seen[variants[j]] = true;
        out.push(variants[j]);
      }
    }
  }
  return out;
}
