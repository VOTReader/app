/**
 * site-sync: words the website changed on a page the app keeps in a hand of its own (Words To Live By, The Blessed, the
 * Bible Studies). The page as it was at the revision the app was last brought level with and the page as it is now are
 * laid side by side; each change of words inside a line is found again in the app's text by the words around it, and
 * only those characters are written. A change of a style, a mark or a line, and a place that is not found once and once
 * only, is a Conflict.
 *
 *   wordEdits(was, now)            [{ before, old, now, after, site }] from two token lists (tokens.mjs)
 *   putWords(tokens, cells, edits) writes them; tokens: the app's words, each with the cell and character it stands at
 *   cellsOf(value)                 the text strings of a study, as cells and tokens
 */
import { align, differences } from './diff.mjs';
import { tokenizer, PARA } from './tokens.mjs';
import { Conflict } from './carry.mjs';
import { segmentRenderText } from '../../app/src/main/assets/src/utils/segment-dom-text.js';

/** @typedef {import('./tokens.mjs').Token} Token */
/** @typedef {{ before: string[], old: Token[], now: Token[], after: string[], site: string }} WordEdit */
/** @typedef {{ get: () => string, set: (v: string) => void }} Cell */

const AROUND = 8;
const fold = (/** @type {string} */ s) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...');
const wordsOf = (/** @type {Token[]} */ t) => t.filter((x) => x.fn === undefined).map((x) => fold(/** @type {string} */ (x.w)));
const say = (/** @type {Token[]} */ t) => t.map((x, i) => (i && x.gap ? ' ' : '') + (x.fn !== undefined ? '[note]' : x.w)).join('');

/** @param {Token[]} was @param {Token[]} now @returns {WordEdit[]} */
export function wordEdits(was, now) {
  const pairs = align(was, now), kept = new Map(pairs);
  return differences(was, now, { pairs }).map((d) => {
    let { a0, a1, b0, b1 } = d;
    if (d.kind !== 'words') throw new Conflict('the site changed a ' + d.kind + ': ' + d.app + ' > ' + d.site);
    if (a0 === a1 || b0 === b1) {                                 // words added or taken away: the word beside them says where
      if (a0 && kept.get(a0 - 1) === b0 - 1 && was[a0 - 1].fn === undefined && !(now[b0] || {}).brk && !(was[a0] && a1 > a0 && was[a0].brk)) { a0--; b0--; } else if (kept.get(a1) === b1 && was[a1].fn === undefined && !was[a1].brk === !now[b1].brk) { a1++; b1++; }
    }
    const old = was.slice(a0, a1), neu = now.slice(b0, b1);
    const cut = (/** @type {Token[]} */ t) => t.some((x, i) => x.fn !== undefined || (i > 0 && x.brk));
    if (!old.length || !neu.length || cut(old) || cut(neu) || !!old[0].brk !== !!neu[0].brk) throw new Conflict('the site changed more than words inside a line: ' + d.app + ' > ' + d.site);
    return { before: wordsOf(was.slice(0, a0)).slice(-AROUND), old, now: neu, after: wordsOf(was.slice(a1)).slice(0, AROUND), site: d.app + ' > ' + d.site };
  });
}

/**
 * @param {Token[]} tokens the app's; `ats` holds { c: cell, k: character } for each of a word's characters
 * @param {Cell[]} cells @param {WordEdit[]} edits
 */
export function putWords(tokens, cells, edits) {
  const mine = tokens.filter((t) => t.fn === undefined), W = wordsOf(mine);
  const places = edits.map((e) => {
    const old = wordsOf(e.old), now = wordsOf(e.now);
    const find = (/** @type {string[]} */ words, /** @type {number} */ n) => {
      const b = e.before.slice(-n), all = [...b, ...words, ...e.after.slice(0, n)], hits = [];
      for (let i = 0; i + all.length <= W.length; i++) if (all.every((w, k) => W[i + k] === w)) hits.push(i + b.length);
      if (hits.length > 1) throw new Conflict('these words stand in the app more than once: ' + say(e.old) + ' (' + e.site + ')');
      return hits;
    };
    for (let n = AROUND; n >= 2; n--) {                          // the most words around it that the app still has
      if (find(now, n).length) return null;                      // carried already, by hand
      const hits = find(old, n);
      if (hits.length) return { e, at: hits[0], n: old.length };
    }
    throw new Conflict('the app does not have these words: ' + e.site);
  }).filter((x) => x !== null);
  for (const { e, at, n } of places.sort((x, y) => y.at - x.at)) {
    const ats = mine.slice(at, at + n).flatMap((t) => /** @type {any[]} */ (t.ats)), from = ats[0], to = ats[ats.length - 1];
    const cell = cells[from.c], v = cell.get(), was = v.slice(from.k, to.k + 1);
    const beside = ats.every((p) => p.c === from.c) && besideAStyle(say(e.old), say(e.now), was);
    if (beside) { cell.set(v.slice(0, from.k) + beside + v.slice(to.k + 1)); continue; }
    if (ats.some((p) => p.c !== from.c) || fold(was).replace(/\s+/g, ' ') !== fold(say(e.old))) throw new Conflict('the words run across a style or a note in the app: ' + e.site);
    cell.set(v.slice(0, from.k) + say(e.now) + v.slice(to.k + 1));
  }
}

/**
 * What stands between two words changed where the second begins a style ("as I am true... _Let none" > "as I am true—_Let none"):
 * the style's own sign stays where it is. null when anything else about the words is different.
 * @param {string} old @param {string} now @param {string} was the app's text of `old`, its signs in it @returns {string | null}
 */
function besideAStyle(old, now, was) {
  let p = 0, s = 0;
  while (p < old.length && p < now.length && old[p] === now[p]) p++;
  while (s < old.length - p && s < now.length - p && old[old.length - 1 - s] === now[now.length - 1 - s]) s++;
  const mid = old.slice(p, old.length - s), tail = old.slice(old.length - s);
  if (!mid || !fold(was).startsWith(fold(old.slice(0, p) + mid)) || !fold(was).endsWith(fold(tail))) return null;
  const sign = was.slice(p + mid.length, was.length - tail.length);
  return /^[_*]+$/.test(sign) ? was.slice(0, p) + now.slice(p, now.length - s) + sign + was.slice(was.length - tail.length) : null;
}

const TEXT = new Set(['v', 'text', 'label', 'title', 'subtitle', 'heading', 'intro', 'note', 'caption']);
/** The text strings of a value, in reading order. @param {any} value @returns {{ cells: Cell[], tokens: Token[] }} */
export function cellsOf(value) {
  /** @type {Cell[]} */ const cells = [];
  const t = tokenizer();
  const walk = (/** @type {any} */ v, /** @type {string} */ key, /** @type {any} */ inside) => {
    if (typeof v === 'string') {
      if (!TEXT.has(key) || inside.t === 'fn' || !v.trim()) return;
      const c = cells.length;
      cells.push({ get: () => inside[key], set: (x) => { inside[key] = x; } });
      t.break(PARA);
      t.text(v, 't', (/** @type {number} */ k) => ({ c, k }));
    } else if (Array.isArray(v) && v.some((x) => x && typeof x.t === 'string' && typeof x.v === 'string')) {
      v.forEach((s, i) => {                                       // a run of styles, with the spaces the reader draws between them
        if (s.t === 'fn' || typeof s.v !== 'string') { if (s.label) walk(s.label, 'label', s); return; }
        const c = cells.length, drawn = segmentRenderText(v, i), lead = drawn.length - s.v.length;
        cells.push({ get: () => s.v, set: (x) => { s.v = x; } });
        t.text(drawn, 't', (/** @type {number} */ k) => ({ c, k: k - lead }));
      });
    } else if (Array.isArray(v)) v.forEach((x) => { t.break(PARA); walk(x, key, v); });
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], k, v);
  };
  walk(value, '', null);
  return { cells, tokens: t.out };
}
