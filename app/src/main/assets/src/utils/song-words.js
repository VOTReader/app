// @ts-check
/* The words of a version, laid on the letter's own lines, each with the second it is sung: what lets the words stay and
   the voice change (Corbin 2026-12-24: "an intuitive feel for switching versions"). Pure: the page hands in the lyrics
   (SongParts.jsx loadSongLyrics) and the letter's paragraphs (PlayerWords.jsx unitParas).

   A line is lit, and a change of version goes on at it, only by times that were proved (`synced`); without them the words
   stand still and the other version begins at its beginning. */

/** @typedef {{ t: string, s: number, e: number }} LyricLine */
/** @typedef {{ kind: string, tight?: boolean, verse: boolean, lines: { t: string, c: number }[][] }} WordsPara its lines, each cut into the clauses
 *    that are lit; tight: the next line of the paragraph before it */
/** @typedef {{ of: string, paras: WordsPara[], clauses: string[] }} LetterLines */
/** @typedef {{ of: string, paras: WordsPara[], clauses: string[], at: { s: number, e: number, c: number }[] }} SongWords
 *    of: the letter whose lines these are ('' for the song's own); at: which clause is sung from which second, [] when not proved */

/** A part of the song named, not sung: "[Chorus]", "(Instrumental)". */
const MARK = /^\s*[[(].*[\])]\s*$/;
/** A line longer than this is prose: it is lit sentence by sentence and keeps to the left. */
const PROSE = 170;
const SENTENCE = 110;

/** @param {string} t @returns {string[]} */
const words = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ’'‘]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

/**
 * A letter's paragraphs as lines and clauses.
 * @param {string} of the letter's key
 * @param {{ kind: string, lead?: boolean, tight?: boolean, pieces: { t: string }[] }[]} paras
 * @returns {LetterLines | null} null for a letter with no words here
 */
export function letterLines(of, paras) {
  const texts = paras.filter((p) => !p.lead).map((p) => ({ kind: p.kind, tight: p.tight, lines: p.pieces.map((x) => x.t).join('').split('\n').map((l) => l.trim()).filter(Boolean) }))
    .filter((p) => p.lines.length);
  if (!texts.length) return null;
  const short = texts.filter((p) => p.lines.every((l) => l.length <= SENTENCE)).length > texts.length / 2;
  /** @type {string[]} */
  const clauses = [];
  return { of, clauses, paras: texts.map((p) => {
    const verse = (short || p.lines.length > 1) && p.lines.every((l) => l.length <= PROSE);
    return { kind: p.kind, ...(p.tight ? { tight: true } : null), verse, lines: p.lines.map((l) => (verse || l.length < SENTENCE ? [l] : l.split(/(?<=[.!?;][”’"')\]]*)\s+/)).map((t) => ({ t, c: clauses.push(t) - 1 }))) };
  }) };
}

/**
 * One line of a recording found in the letter: where its words stand, near where the last one ended (`from`, -1 at first).
 * @param {string[]} line @param {string[]} text @param {number} from @returns {[number, number][] | null} [its word, the letter's word]
 */
function findLine(line, text, from) {
  let best = 0;
  /** @type {[number, number][] | null} */
  let found = null;
  for (let o = 0; o < text.length; o++) {
    if (text[o] !== line[0] && text[o] !== line[1] && text[o] !== line[2]) continue;
    /** @type {[number, number][]} */
    const map = [];
    for (let a = 0, q = o; a < line.length; a++) for (let z = q; z < Math.min(q + 4, text.length); z++) if (text[z] === line[a]) { map.push([a, z]); q = z + 1; break; }
    const share = map.length / line.length;
    const score = share + (from < 0 ? 0 : 0.3 * Math.exp(-Math.abs(o - from) / 6));
    if (share >= 0.55 && score > best) { best = score; found = map; }
  }
  return found;
}

/**
 * A recording's words. On the letter's lines when it sings them (a song of the letter's words alone is taken at its word;
 * any other must be nearly all there, or what the songwriter added would be missing), else as they were heard.
 * @param {{ synced: boolean, lines: LyricLine[] } | null | undefined} lyrics @param {LetterLines | null} letter @param {boolean} [only]
 * @returns {SongWords | null} null when there are none
 */
export function songWords(lyrics, letter, only = false) {
  const lines = ((lyrics && lyrics.lines) || []).filter((l) => !MARK.test(l.t));
  if (!lyrics || !lines.length) return null;
  /** @param {{ s: number, e: number, c: number }[]} at */
  const proved = (at) => (lyrics.synced ? at : []);
  if (letter) {
    /** @type {string[]} */
    const text = [];
    /** @type {number[]} */
    const clause = [];
    letter.clauses.forEach((t, c) => { for (const w of words(t)) { text.push(w); clause.push(c); } });
    let end = -1, hit = 0, all = 0;
    /** @type {{ s: number, e: number, c: number }[]} */
    const at = [];
    for (const l of lines) {
      const line = words(l.t);
      if (!line.length) continue;
      all += line.length;
      const map = findLine(line, text, end);
      if (!map) continue;
      hit += map.length;
      end = map[map.length - 1][1] + 1;
      let last = -1;
      for (const [a, z] of map) if (clause[z] !== last) { last = clause[z]; at.push({ s: l.s + (l.e - l.s) * (a / line.length), e: l.e, c: last }); }
    }
    if (all && hit / all >= (only ? 0.6 : 0.85)) {
      // A long letter is sung in part: only the paragraphs it goes through. A short one stands whole.
      const has = letter.paras.map((p) => p.lines.some((ln) => ln.some((x) => at.some((y) => y.c === x.c))));
      const whole = letter.paras.every((p) => p.verse || p.kind);
      return { of: letter.of, clauses: letter.clauses, paras: whole ? letter.paras : letter.paras.slice(has.indexOf(true), has.lastIndexOf(true) + 1), at: proved(at) };
    }
  }
  return { of: '', clauses: lines.map((l) => l.t), paras: [{ kind: '', verse: true, lines: lines.map((l, c) => [{ t: l.t, c }]) }], at: proved(lines.map((l, c) => ({ s: l.s, e: l.e, c }))) };
}

/** A breath before the line, so its first word is not cut. */
const LEAD = 0.15;

/**
 * Where version `b` sings what `a` sings at second `t`: the same line, the same time round. 0, its beginning, where it
 * has no such line (another language, other words) or either one's times were not proved.
 * @param {SongWords | null | undefined} a @param {number} t @param {SongWords | null | undefined} b @returns {number}
 */
export function sameLine(a, t, b) {
  if (!a || !b || !b.at.length) return 0;
  let k = -1;
  while (k + 1 < a.at.length && a.at[k + 1].s <= t + LEAD + 0.05) k++;   // begun a breath before its line, a version is at that line
  if (k < 0) return 0;
  const c = a.at[k].c;
  const round = a.at.slice(0, k).filter((x) => x.c === c).length;
  /** @type {{ s: number }[]} */
  let same = [];
  if (a.of && a.of === b.of) {
    // The line itself, or the one right after it where this version passes over it.
    for (let d = 0; d < 3 && !same.length; d++) same = b.at.filter((x) => x.c === c + d);
  } else {
    const want = new Set(words(a.clauses[c]));
    let best = 0.6;
    for (const x of b.at) {
      const got = words(b.clauses[x.c]);
      const share = got.filter((w) => want.has(w)).length / Math.max(got.length, want.size || 1);
      if (share > best + 0.001) { best = share; same = [x]; } else if (same.length && Math.abs(share - best) <= 0.001) same.push(x);
    }
  }
  return same.length ? Math.max(0, same[Math.min(round, same.length - 1)].s - LEAD) : 0;
}
