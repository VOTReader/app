// Whose words a song says, proved word by word.
//
// A song is laid over the Letters and the chapters it draws on, and every word it says must stand in one of them, in the
// text's own order: an excerpt, a repeated line and a passage from another Letter are fine, a word of the maker's is not.
// What cannot be laid down is returned as the words that were added, so the claim can be read and checked by eye.
import { words } from './texts.mjs';

const N = 4;                 // the runs that find a text
const SEED = 5;              // a text is a source only when the song says this many of its words in a row
const SOURCES = 40;
const JUMP = 2.6;            // to another passage, in the middle of a line: only worth it for three words or more
const JUMP_LINE = 1.6;       // ... at the start of a line or after a comma, where a song may start anywhere: two words
const SKIP = 0.6;            // on over some of the text's words (left out, not added)
const SKIP_MAX = 80;
const ADDED = 1;             // a word that is not laid down
const EXACT = 5;             // this many words on end, none left out, is quoting and not chance

/** What a voice does that is not a word. */
const SOUNDS = new Set(['o', 'ooh', 'oooh', 'oo', 'ooo', 'ohhh', 'ohoh', 'ah', 'ahh', 'ahhh', 'aah', 'mm', 'mmm', 'mmmm', 'hm', 'hmm', 'hmmm',
  'la', 'na', 'da', 'doo', 'uh', 'huh', 'eh', 'whoa', 'woah', 'woh', 'wo', 'ha', 'ay', 'aye', 'ayy', 'yeah', 'hey']);
/** A line that only says where the words come from ("Lyrics from The Volumes of Truth, Volume 7, ...": Timothy asks for it). */
const CREDIT = /volumes ?of ?truth|\btvot\b|^\W*(?:lyrics?|words|excerpts?|taken|quoted?)\s+(?:are\s+)?(?:taken\s+)?(?:from|by)\b|words to live by|^\W*(?:the )?letters? from timothy\W*$|^\W*letters to the (?:lord'?s )?(?:little )?flock\W*$/i;
/** A line that is only the place of a verse: "Psalms 50:1-23". */
const PLACE = /^\W*(?:[1-3]\s*)?[a-z]+(?:\s(?:of\s)?[a-z]+)?\s+\d{1,3}(?:\s*:\s*\d{1,3}(?:\s*[-\u2013,]\s*\d{1,3})*)?\s*(?:\(?(?:nkjv|kjv|niv|esv|web|nlt|nasb|amp|msg)\)?)?\W*$/i;
const MARKS = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
/** What a maker writes for the music and not for the voice, and what a part of a song is called. */
const STAGE = 'pre|post|final|last|soft|softly|big|intro|outro|verse|verses|chorus|hook|bridge|refrain|interlude|instrumental|break|breakdown|drop|tag|coda|ending|end|coro|verso|puente|estribillo|choir|male|female|man|woman|deep|both|duet|narrator|narration|spoken|word|sung|singing|sings|whisper|whispered|whispers|repeat|repeats|vocal|vocals|voice|solo|guitar|acoustic|piano|harp|cello|violin|strings|drum|drums|trumpet|shofar|horn|horns|bass|pads|slow|gentle|building|builds|build|swell|fade|fades|fading|out|silence|excerpt|excerpts|part|only|x\\d|\\d+x?|[ivx]+|one|two|three|four|five|six|and|then|with|the|in|to|a|of';
const STAGE_LINE = new RegExp('^\\W*(?:(?:' + STAGE + ')\\b\\W*)+$', 'i');
/** One of these must be in it: "The One" and "Of the End" are words of a Letter. */
const STAGE_WORD = /\b(?:intro|outro|verse|chorus|hook|bridge|refrain|interlude|instrumental|breakdown|coda|coro|verso|puente|estribillo|choir|spoken|sung|vocals?|solo|guitar|piano|excerpts?|repeat|final|part)\b/i;
/** What a listening program writes when the music has no words. */
const HEARD_NOTHING = /\b(?:thank you|thanks)(?: so much)? for watching\b|\bcastingwords\b|\bsee you (?:next time|in the next)|\bwell be right back\b|\bplease subscribe\b|\bsubtitles? by\b|\bsous-titrage\b|\bsociété radio-canada\b|^\W*(?:thank you|bye)\W*$/i;

/** @param {string} raw @returns {string} a line without its labels */
const unlabel = (raw) => String(raw || '').replace(MARKS, '').replace(/\[[^\]]*\]/g, ' ')
  .replace(/\(([^)]*)\)/g, (all, x) => (STAGE_LINE.test(x) && STAGE_WORD.test(x) ? ' ' : all))
  .replace(/^\W*(?:(?:pre|post|final)[- ]?)?(?:intro|outro|verse|chorus|hook|bridge|refrain|coro|verso|puente)\s*(?:\d+)?\s*:\s*/i, '');

/**
 * The song's words, and where a line or a breath starts.
 * @param {unknown[]} lines @param {boolean} [heard] the text was written down by a listening program, not by the maker
 * @returns {{ w: string[], start: boolean[], credit: string[] }}
 */
export function songWords(lines, heard = false) {
  const w = [], start = [], credit = [];
  for (const raw of lines) {
    const line = unlabel(raw);
    if (!line.trim() || (STAGE_LINE.test(line) && STAGE_WORD.test(line)) || (heard && HEARD_NOTHING.test(line.replace(/'/g, '')))) continue;
    if ((CREDIT.test(line) && words(line).length <= 40) || PLACE.test(line)) { credit.push(line.trim()); continue; }
    for (const piece of line.split(/(?<=[.!?;:,\u2026\u2014])\s|\s[-\u2013\u2014]\s|\u2014|[()"\u201c\u201d]|\n/)) {
      words(piece).forEach((x, i) => { w.push(x); start.push(i === 0); });
    }
  }
  return { w, start, credit };
}

/** The texts, by their runs of N words. Only the runs some song says are kept. */
export class Index {
  /** @param {import('./texts.mjs').Text[]} texts @param {Set<string>} said the runs of every song to be judged */
  constructor(texts, said) {
    this.texts = texts;
    /** @type {Map<string, number[]>} run -> the texts it stands in */
    this.at = new Map();
    texts.forEach((t, ti) => {
      const seen = new Set();
      for (let i = 0; i + N <= t.w.length; i++) {
        const g = t.w.slice(i, i + N).join(' ');
        if (!said.has(g) || seen.has(g)) continue;
        seen.add(g);
        const a = this.at.get(g);
        if (a) a.push(ti); else this.at.set(g, [ti]);
      }
    });
  }
}
/** @param {string[]} w @returns {string[]} */
export const runsOf = (w) => { const out = []; for (let i = 0; i + N <= w.length; i++) out.push(w.slice(i, i + N).join(' ')); return out; };

/** The fewest texts that together hold the song's runs, the one that holds most first; a Letter wins a tie with Scripture. */
function sourcesOf(w, index) {
  const runs = runsOf(w);
  const open = new Set(runs);
  const out = [];
  while (out.length < SOURCES && open.size) {
    const n = new Map();
    for (const g of open) for (const ti of index.at.get(g) || []) if (!out.includes(ti)) n.set(ti, (n.get(ti) || 0) + 1);
    const rank = ([ti, c]) => c + (index.texts[ti].kind === 'letter' ? 0.5 : 0);
    const next = [...n].sort((a, b) => rank(b) - rank(a)).find(([ti]) => {
      let run = 0;                                   // two runs of N on end are N + 1 words on end
      return runs.some((g) => (run = (index.at.get(g) || []).includes(ti) ? run + 1 : 0) >= SEED - N + 1);
    });
    if (!next) break;
    out.push(next[0]);
    for (const g of [...open]) if (index.at.get(g)?.includes(next[0])) open.delete(g);
  }
  return out;
}

const FAR = 1e6;
/** For each word of the song its place in a source (source * FAR + position), or -1: the cheapest way through. */
export function lay(w, start, srcs) {
  const at = new Map();
  srcs.forEach((t, si) => t.forEach((x, i) => { const p = at.get(x); if (p) p.push(si * FAR + i); else at.set(x, [si * FAR + i]); }));
  // A state is the last place laid down; -1 is none yet. An added word keeps every state and pays for the word.
  let states = new Map([[-1, 0]]);
  const back = [];                                  // per word: place -> the state it came from. A state that is not in it was held.
  for (let k = 0; k < w.length; k++) {
    let low = Infinity, lowAt = -1;
    for (const [p, v] of states) if (v < low) { low = v; lowAt = p; }
    const jump = low + (start[k] ? JUMP_LINE : JUMP);
    const near = [...states].filter(([p, v]) => p >= 0 && v + SKIP < jump).sort((a, b) => a[0] - b[0]);
    const pay = SOUNDS.has(w[k]) ? 0.02 : ADDED;
    const next = new Map(), from = new Map();
    for (const [p, v] of states) if (v + pay <= low + JUMP + pay) next.set(p, v + pay);
    for (const p of at.get(w[k]) || []) {
      let v = jump, q = lowAt;
      const on = p ? states.get(p - 1) : undefined;   // -1 is no place before the first word
      if (on !== undefined && on <= v) { v = on; q = p - 1; }
      for (const [r, rv] of near) if (r < p && p - r <= SKIP_MAX && rv + SKIP < v) { v = rv + SKIP; q = r; }
      const held = next.get(p);
      if (held === undefined || v <= held) { next.set(p, v); from.set(p, q); }
    }
    back.push(from);
    states = next;
  }
  let p = -1, low = Infinity;
  for (const [q, v] of states) if (v < low) { low = v; p = q; }
  const laid = new Array(w.length).fill(-1);
  for (let k = w.length - 1; k >= 0; k--) {
    if (!back[k].has(p)) continue;
    laid[k] = p;
    p = back[k].get(p);
  }
  return laid;
}

/** An added piece that only says again what the song has said ("Repent! Repent!") is no added word. */
function echoes(w, start, laid) {
  const said = new Set();                           // every run of up to 6 words laid down in one piece
  for (let i = 0; i < w.length; i++) {
    for (let n = 0; n < 6 && i + n < w.length && laid[i + n] >= 0 && (n === 0 || laid[i + n] === laid[i] + n); n++) said.add(w.slice(i, i + n + 1).join(' '));
  }
  const echo = new Array(w.length).fill(false);
  for (let i = 0; i < w.length; i++) {
    if (laid[i] >= 0 || (i && laid[i - 1] < 0 && !start[i])) continue;
    let j = i + 1;
    while (j < w.length && laid[j] < 0 && !start[j]) j++;
    // the whole breath is an echo, or the added words begin or end one whose rest was laid down
    if (j - i <= 6 && (start[i] || (i > 0 && w[i] === w[i - 1])) && said.has(w.slice(i, j).join(' '))) for (let k = i; k < j; k++) echo[k] = true;
  }
  return echo;
}

/**
 * @typedef {{ n: number, added: { at: number, w: string, misheard?: boolean }[], sources: { key: string, kind: string, n: number }[], letter: number,
 *   bible: number, exact: number, pieces: number, sounds: number, credit: string[] }} Proof
 *   n the song's words (sounds left out); added the ones no source says; sources with how many words each gave; exact how
 *   many stand in runs of five words or more just as the text has them; pieces how many passages were put together
 * @param {unknown[]} lines @param {Index} index @param {boolean} [heard] @returns {Proof}
 */
export function prove(lines, index, heard = false) {
  const { w, start, credit } = songWords(lines, heard);
  const ids = sourcesOf(w, index);
  const laid = lay(w, start, ids.map((ti) => index.texts[ti].w));
  const echo = echoes(w, start, laid);
  const count = new Map();
  /** @type {Proof['added']} */
  const added = [];
  let sounds = 0, n = 0, pieces = 0, last = -2, run = 0, exact = 0;
  const end = () => { if (run >= EXACT) exact += run; run = 0; };
  w.forEach((x, k) => {
    if (laid[k] < 0 && SOUNDS.has(x)) { sounds++; return; }
    n++;
    if (laid[k] < 0) { end(); if (!echo[k]) added.push({ at: k, w: x }); return; }
    if (last < 0 || laid[k] <= last || laid[k] - last > SKIP_MAX) pieces++;
    if (laid[k] !== last + 1) end();
    run++;
    last = laid[k];
    const ti = ids[Math.floor(laid[k] / FAR)];
    count.set(ti, (count.get(ti) || 0) + 1);
  });
  end();
  if (heard) misheard(w, laid, added);
  const sources = [...count].sort((a, b) => b[1] - a[1]).map(([ti, c]) => ({ key: index.texts[ti].key, kind: index.texts[ti].kind, n: c }));
  const sum = (kind) => sources.filter((s) => s.kind === kind).reduce((a, s) => a + s.n, 0);
  return { n, added, sources, letter: sum('letter'), bible: sum('bible'), exact, pieces, sounds, credit };
}

/** A listening program writes "sun" for "Son": where the text goes on past a few words the song has others for, it heard those. */
function misheard(w, laid, added) {
  const at = new Map(added.map((a) => [a.at, a]));
  for (const a of added) {
    if (at.has(a.at - 1)) continue;
    let j = a.at;
    while (at.has(j + 1)) j++;
    const before = laid[a.at - 1], after = laid[j + 1], len = j - a.at + 1;
    if (len > 5 || before === undefined || after === undefined || before < 0 || after < 0) continue;
    const gap = after - before - 1;
    if (gap >= 1 && gap <= len + 3 && len <= gap + 3) for (let i = a.at; i <= j; i++) at.get(i).misheard = true;
  }
}

/** What was added, in its place: "come all [my] children". For a person to check. */
export function showAdded(lines, proof, heard = false, around = 4) {
  const { w } = songWords(lines, heard);
  const bad = new Map(proof.added.map((a) => [a.at, a]));
  const out = [];
  for (let i = 0; i < w.length; i++) {
    if (!bad.has(i)) continue;
    let j = i;
    while (bad.has(j + 1)) j++;
    out.push((bad.get(i).misheard ? '~' : '') + w.slice(Math.max(0, i - around), i).join(' ') + ' [' + w.slice(i, j + 1).join(' ') + '] ' + w.slice(j + 1, j + 1 + around).join(' '));
    i = j;
  }
  return out;
}
