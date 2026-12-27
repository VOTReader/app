// When each line of a Letter is sung, worked out from the sound: for the songs whose words were published without times, and
// for those where one published line holds several of the Letter's, with one time for all of them.
//   python tools/song-sort/hear.py --catalog catalog.json --mp3 DIR --out HEARD
//   node tools/song-sort/times.mjs --catalog catalog.json --lyrics DIR --heard HEARD[,HEARD-2] [--words OUT] [--look ID]
// Of two hearings the one that caught more of the letter's words is taken. Writes the app's table (utils/song-times-table.js),
// and with --words the words files themselves, ready to be published: once they are, the table can go. --look shows one song's
// lines and what was heard between them.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runInThisContext } from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lay } from './proof.mjs';
import { words } from './texts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../../app/src/main/assets/src');
const BREATH = 0.6;          // a rest this long, and the next word may begin a line
const EARLY = 0.15;          // a listening program gives a word's end truly and its beginning not: a line begins so much before its first word ends
const PACE = [0.2, 0.8];     // the seconds a sung word takes, at the least and at the most, where that has to be guessed
const OFF = 0.75;            // a line shared out evenly inside a published one is left alone unless one of them is this far from the sound
/** Lines that are heard and are not the letter's: between its last lines the song sings Nahum 1:2-5, which the letter goes back to. @type {Record<string, [number, number]>} */
const OTHER = { '1c8e2e3ff254': [41, 46] };

/** @typedef {{ t: string, s: number, e: number, first: boolean }} Heard */
/** @typedef {{ c: number, s: number, e: number, m: number, n: number, k: number, guess?: boolean }} Line c: which line of the letter; m of its n words were heard, the first of them its k-th */

/** Is it the same word, misheard? @param {string} a @param {string} b */
function near(a, b) {
  const n = Math.max(a.length, b.length);
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= (n > 7 ? 2 : 1);
}

/** The words a listening program wrote down, as they are compared. @param {any} heard @returns {Heard[]} */
export function heardWords(heard) {
  /** @type {Heard[]} */
  const out = [];
  for (const seg of heard.segs) seg.w.forEach((/** @type {any[]} */ [t, s, e], /** @type {number} */ i) => { words(t).forEach((x, j) => out.push({ t: x, s, e, first: i + j === 0 })); });
  return out;
}

/**
 * The letter's lines in the order they were heard.
 * @param {Heard[]} w @param {string[]} clauses @returns {Line[]}
 */
export function linesHeard(w, clauses) {
  /** @type {string[]} */ const text = [];
  /** @type {[number, number][]} */ const place = [];          // of each of its words: the line, and which word of it
  const size = clauses.map((t, c) => { const x = words(t); x.forEach((y, k) => { text.push(y); place.push([c, k]); }); return x.length; });
  const known = new Set(text), meant = new Map();
  const mean = (/** @type {string} */ x) => { if (known.has(x)) return x; if (!meant.has(x)) meant.set(x, [...known].find((y) => near(x, y)) || x); return meant.get(x); };
  const laid = lay(w.map((x) => mean(x.t)), w.map((x, i) => i === 0 || x.first || x.s - w[i - 1].e > BREATH), [text]);
  /** @type {any[]} */ const runs = [];
  let run = /** @type {any} */ (null), before = -1;
  laid.forEach((p, i) => {
    if (p < 0) return;
    const [c, k] = place[p];
    if (!run || run.c !== c || k <= run.last) { run = { c, k, i, m: 0, before }; runs.push(run); }
    run.last = k; run.m++; run.end = i; before = i;
  });
  return runs.filter((r) => r.m >= Math.min(size[r.c], 2) && (r.m / size[r.c] >= 0.4 || (r.m >= 5 && size[r.c] >= 20))).map((r) => {
    let { i, k } = r;
    for (; k > 0 && i - 1 > r.before && w[i].s - w[i - 1].e < 0.8; k--) i--;      // the words before the first one known are the line's own, misheard
    const pace = Math.min(PACE[1], Math.max(PACE[0], (w[r.end].e - w[i].e) / Math.max(1, r.last - k)));
    return { c: r.c, s: Math.max(0, w[i].e - Math.max(EARLY, 0.05 * w[i].t.length) - k * pace), e: w[r.end].e, m: r.m, n: size[r.c], k };
  });
}

/**
 * Lines the program did not catch, where there is room for them between two that it did and some words were heard there: where none were, the music plays.
 * @param {Line[]} at @param {string[]} clauses @param {Heard[]} w @returns {Line[]}
 */
export function filled(at, clauses, w) {
  const out = at.slice(0, 1);
  for (const x of at.slice(1)) {
    const a = out[out.length - 1], left = [];
    for (let c = a.c + 1; c < x.c; c++) left.push({ c, n: words(clauses[c]).length });
    const all = left.reduce((n, l) => n + l.n, 0), room = x.s - a.e;
    const there = w.filter((y) => y.s > a.e - 0.2 && y.e < x.s + 0.2).length;
    if (all && all <= 40 && room >= all * PACE[0] + 0.3 && there >= all / 4) {
      const pace = Math.min(PACE[1], (room - 0.2) / all);
      let s = Math.max(a.e + 0.1, x.s - all * pace);
      for (const l of left) { out.push({ c: l.c, s, e: s + l.n * pace, m: 0, n: l.n, k: 0, guess: true }); s += l.n * pace; }
    }
    out.push(x);
  }
  for (let i = 1; i < out.length; i++) if (out[i].s <= out[i - 1].s) out[i].s = out[i - 1].s + 0.25;
  return out;
}

/** The app's own reading of a letter's lines and of a song's words, outside the browser. */
export async function appWords() {
  /** @type {any} */ const anything = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : anything), apply: () => anything, construct: () => anything });
  const g = /** @type {any} */ (globalThis);
  g.React = new Proxy({}, { get: (_t, k) => (k === 'memo' || k === 'forwardRef' ? (/** @type {any} */ f) => f : () => ({})) });
  for (const k of ['document', 'localStorage', 'ReactDOM']) if (!(k in g)) g[k] = anything;
  g.window = g.window || g;
  for (const k of ['addEventListener', 'removeEventListener']) g[k] = g[k] || (() => {});
  g.matchMedia = () => ({ matches: false, addEventListener() {} });
  const { build } = await import('esbuild');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'song-times-')), 'app.mjs');
  await build({
    stdin: { contents: "export { unitOfKey, unitParas } from './ui/components/PlayerWords.jsx';\nexport { letterLines, songWords } from './utils/song-words.js';\nexport { shortTimes } from './utils/song-times.js';\nexport * as resolution from './data/scripture-resolution.js';", resolveDir: SRC, loader: 'js' },
    bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
  });
  const app = await import(pathToFileURL(out).href);
  for (const f of fs.readdirSync(path.join(SRC, 'data')).filter((x) => /^(volume|letters|wtlb)-[a-z]+\.js$|^(the-blessed|lords-rebuke|holy-days)\.js$/.test(x))) runInThisContext(fs.readFileSync(path.join(SRC, 'data', f), 'utf8'));
  Object.assign(g, app.resolution);
  return { ...app, linesOf: (/** @type {string} */ key) => { const u = app.unitOfKey(key); return u ? app.letterLines(key, app.unitParas(u, null)) : null; } };
}

/** @param {number} x */
const cs = (x) => Math.round(x * 100) / 100;

async function main() {
  const arg = (/** @type {string} */ n) => { const i = process.argv.indexOf('--' + n); return i < 0 ? '' : process.argv[i + 1]; };
  const json = (/** @type {string} */ f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const app = await appWords(), look = arg('look');
  const songs = json(arg('catalog')).songs.filter((/** @type {any} */ s) => !s.hid && !s.dup && s.w === 'only' && s.src && s.src.k === 'letter' && (!s.lang || s.lang === 'en'));
  /** @type {string[]} */ const whole = [];
  /** @type {string[]} */ const parts = [];
  const sum = { whole: 0, wholeLines: 0, guessed: 0, inside: 0, insideLines: 0, right: 0, unheard: 0 };
  if (arg('words')) fs.mkdirSync(arg('words'), { recursive: true });
  for (const s of songs) {
    if (look && s.id !== look) continue;
    const letter = app.linesOf(s.src.id), lyrics = json(path.join(arg('lyrics'), s.id + '.json'));
    if (!letter) continue;
    if (lyrics && lyrics.offset) for (const l of lyrics.lines) { l.s = cs(l.s + lyrics.offset); l.e = cs(l.e + lyrics.offset); }
    const [best] = arg('heard').split(',').map((dir) => json(path.join(dir, s.id + '.json'))).filter(Boolean)
      .map((h) => { const words = heardWords(h), [from, to] = OTHER[s.id] || [1, 0], lines = linesHeard(words, letter.clauses).filter((x) => x.c < from || x.c > to); return { words, lines, n: lines.reduce((n, x) => n + x.m, 0) }; }).sort((a, b) => b.n - a.n);
    if (!best) { sum.unheard++; continue; }
    const w = best.words, at = best.lines;
    const timed = lyrics && lyrics.synced && s.lyr === 2;
    /** @type {{ t: string, s: number, e: number }[]} */ let made = [];
    if (!timed) {
      const all = filled(at, letter.clauses, w);
      if (!all.length) continue;
      sum.whole++; sum.wholeLines += all.length; sum.guessed += all.filter((x) => x.guess).length;
      whole.push(app.shortTimes(s.id, letter.clauses.length, all));
      made = all.map((x, i) => ({ t: letter.clauses[x.c], s: cs(x.s), e: cs(Math.min(x.e, all[i + 1] ? all[i + 1].s : x.e)) }));
      if (look) show(all, w, letter.clauses);
    } else {
      const theirs = app.songWords(lyrics, letter, true), inside = theirs && theirs.of ? placed(theirs.at, lyrics.lines, at) : [];
      if (!inside.length) continue;
      const off = Math.max(...inside.map((x) => Math.abs(x.s - x.even)));
      if (look) for (const x of inside) console.log(x.s.toFixed(1).padStart(7), (x.s - x.even > 0 ? '+' : '') + (x.s - x.even).toFixed(1), x.sure ? ' ' : '?', letter.clauses[x.c].slice(0, 90));
      if (off <= OFF) { sum.right++; continue; }
      sum.inside++; sum.insideLines += inside.length;
      parts.push(app.shortTimes(s.id, letter.clauses.length, inside.map((x, i) => ({ c: i, s: x.s }))));
      made = cut(lyrics.lines, inside);
    }
    if (arg('words')) fs.writeFileSync(path.join(arg('words'), s.id + '.json'), JSON.stringify({ v: 1, id: s.id, synced: true, offset: 0, source: 'heard', lines: made }));
  }
  if (look) return;
  fs.writeFileSync(path.join(SRC, 'utils/song-times-table.js'), `// @ts-check
/* Written by tools/song-sort/times.mjs, read by song-times.js. A song's piece can go once its words file is published with a time
   for every line of the letter. */
export const SUNG_LINES = '${whole.sort().join(' ')}';
export const SUNG_INSIDE = '${parts.sort().join(' ')}';
`);
  console.log(JSON.stringify(sum), whole.join(' ').length + ' and ' + parts.join(' ').length + ' letters');
}

/** What a published line is made of: its words as the app compares them. @param {string} t */
const said = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u2019'\u2018]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

/**
 * The letter's lines that begin inside a published one, each where it was heard; between two that were, by their words.
 * @param {{ s: number, e: number, c: number }[]} at the app's own reading (songWords) @param {{ t: string, s: number, e: number }[]} lines what was published
 * @param {Line[]} heard @returns {{ c: number, s: number, even: number, a: number, line: number, sure: boolean }[]} a: before which of the published line's words it begins
 */
export function placed(at, lines, heard) {
  /** @type {any[]} */ const out = [];
  lines.forEach((l, line) => {
    const n = said(l.t).length, word = (/** @type {number} */ s) => (n * (s - l.s)) / (l.e - l.s);
    const mine = at.filter((x) => x.e === l.e && word(x.s) > 0.5 && Math.abs(word(x.s) - Math.round(word(x.s))) < 1e-6).map((x) => ({ c: x.c, even: x.s, a: Math.round(word(x.s)), line, s: 0, sure: false }));
    if (!mine.length) return;
    let t = l.s, a = 0, open = /** @type {any[]} */ ([]);
    /** @param {number} s @param {number} b */
    const share = (s, b) => { for (const x of open) x.s = t + ((s - t) * (x.a - a)) / Math.max(1, b - a); open = []; };
    for (const x of mine) {
      const y = heard.find((h) => h.c === x.c && h.s > t + 0.3 && h.s < l.e - 0.3 && h.m / h.n >= 0.5);
      if (!y) { open.push(x); continue; }
      x.s = y.s; x.sure = true;
      share(x.s, x.a); t = x.s; a = x.a;
    }
    if (open.length) { const pace = a ? (t - l.s) / a : 9; share(Math.min(l.e, t + (n - a) * Math.max(PACE[0], pace)), n); }
    out.push(...mine);
  });
  return out;
}

/** The published lines, each cut where a line of the letter begins inside it. */
function cut(lines, inside) {
  /** @type {{ t: string, s: number, e: number }[]} */ const out = [];
  lines.forEach((l, line) => {
    const marks = inside.filter((x) => x.line === line), bits = l.t.split(/(?<=\s)/);
    let n = 0, t = '', s = l.s;
    for (const b of bits) {
      const m = marks.find((x) => x.a === n);
      if (m && t.trim()) { out.push({ t: t.trim(), s: cs(s), e: cs(m.s) }); t = ''; s = m.s; }
      t += b; n += said(b).length;
    }
    if (t.trim()) out.push({ t: t.trim(), s: cs(s), e: l.e });
  });
  return out;
}

/** One song's lines, and what was heard between them. */
function show(at, w, clauses) {
  let end = 0, last = -1;
  for (const x of at) {
    const between = w.filter((y) => y.e > end + 0.05 && y.e < x.s).map((y) => y.t).join(' ');
    if (x.s - end > 4 || between) console.log('          (' + (x.s - end).toFixed(1) + ' s) ' + between.slice(0, 150));
    console.log(x.s.toFixed(1).padStart(7), (x.c === last + 1 ? ' ' : x.c > last ? '>' : '<') + String(x.c).padStart(3), x.guess ? 'GUESS' : (x.m + '/' + x.n + (x.k ? ' k' + x.k : '')).padEnd(5), clauses[x.c].slice(0, 100));
    end = x.e; last = x.c;
  }
  const rest = w.filter((y) => y.s > end).map((y) => y.t).join(' ');
  if (rest) console.log('          (after) ' + rest.slice(0, 200));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
