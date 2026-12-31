/* tools/build-wordings.mjs — every verse as every English translation prints it, for the search (2026-12-31).

   Writes semantic/wordings-<sha8>.bin from the app's own Bibles (books.js, matthew-plain.js, bible-<id>.js), named by its
   bytes, so a phone's kept copy is never stale, and names it where it is read (src/ui/_entry-d.js) and among the files kept
   for offline (semantic/manifest.json). src/search/wordings.js has the format and reads it. A verse's wordings stand side by side, each as what it changes in
   the nearest one before it, so twelve Bibles take what two do; the whole is gzipped (DecompressionStream reads it).
   The Geneva Bible's old spelling ("keepe", "vnto") is read as today's, taken from the same verse in the others.

   Usage:  node tools/build-wordings.mjs          (write)
           node tools/build-wordings.mjs --check  (exit 1 when the file is stale) */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { loadCorpus, ASSETS } from './search-bench/corpus.mjs';
import { translationLines } from './translation-lines.js';

const DIR = path.join(ASSETS, 'semantic'), LIST = path.join(DIR, 'manifest.json'), ENTRY = path.join(ASSETS, 'src/ui/_entry-d.js');
/** The file's name, wherever it stands. */
const NAME = /wordings-[0-9a-f]{8}\.bin/;
const nameOf = (/** @type {Buffer} */ file) => 'wordings-' + createHash('sha256').update(file).digest('hex').slice(0, 8) + '.bin';
const { NONE, ALONE, TWO, THREE, openWordings, wordingsAt, placeOf } = await import(pathToFileURL(path.join(ASSETS, 'src/search/wordings.js')).href);
const { kjvEncode } = await import(pathToFileURL(path.join(ASSETS, 'src/search/tokenize.js')).href), { bare } = await import(pathToFileURL(path.join(ASSETS, 'src/search/compared.js')).href);

/** The best known first: of wordings that say a line alike, the first is shown. */
const KNOWN = ['nkjv', 'kjv', 'bsb', 'net', 'web', 'asv', 'hnv', 'lsv', 'ylt', 'ebr', 'gnv', 'lxx'];
const here = translationLines().filter((o) => !o.base && !o.lang && o.id !== 'orig').map((o) => o.id);
/** The app's English translations, as its one list has them. */
export const IDS = [...KNOWN.filter((id) => here.includes(id)), ...here.filter((id) => !KNOWN.includes(id))];
/** The one whose spelling is its own. */
const OLD = 'gnv';

const g = /** @type {any} */ (globalThis);
const clean = (/** @type {any} */ s) => String(s || '').replace(/\s+/g, ' ').trim();

/** { id: { book: { chapter: Map(verse -> text) } } } */
function bibles() {
  loadCorpus();
  /** @type {Record<string, any>} */ const out = {};
  const nkjv = (out.nkjv = /** @type {any} */ ({}));
  for (const b of Object.values(g.BOOKS)) {
    if (!b || !b.chapters || b.id === 'matthew') continue;
    const id = b.id === 'matthew-plain' ? 'matthew' : b.id;
    nkjv[id] = {};
    for (const c of b.chapters) nkjv[id][c.num] = new Map((c.sections || []).flatMap((/** @type {any} */ s) => (s.verses || []).map((/** @type {any} */ v) => [Number(v.n), clean(v.text)])));
  }
  for (const id of IDS.slice(1)) {
    vm.runInThisContext(fs.readFileSync(path.join(ASSETS, 'src/data', `bible-${id}.js`), 'utf8'), { filename: id });
    const B = g['BIBLE_' + id.toUpperCase()], to = (out[id] = /** @type {any} */ ({}));
    for (const b of Object.keys(B)) {
      const t = (to[b.replace('-plain', '')] = /** @type {any} */ ({}));
      for (const c of Object.keys(B[b])) t[c] = new Map(B[b][c].map((/** @type {any} */ v) => [Number(v.n), clean(v.text)]));
    }
  }
  return out;
}

/** The shortest way from one wording to another: [kind, count or word][]. @param {string[]} ref @param {string[]} t */
function steps(ref, t) {
  const n = ref.length, m = t.length, W = m + 1, L = new Uint16Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * W + j] = ref[i] === t[j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
  /** @type {Array<[string, any]>} */ const out = [];
  let i = 0, j = 0;
  const add = (/** @type {string} */ k) => { const l = out[out.length - 1]; if (l && l[0] === k) l[1]++; else out.push([k, 1]); };
  while (j < m) {
    if (i < n && ref[i] === t[j]) { add('copy'); i++; j++; }
    else if (i < n && L[(i + 1) * W + j] >= L[i * W + j + 1]) { add('skip'); i++; }
    else out.push(['word', t[j++]]);
  }
  // copied to its very end: "the rest of it"
  const l = out[out.length - 1];
  if (i === n && l && l[0] === 'copy') { out.pop(); out.push(['rest', 0]); } else out.push(['end', 0]);
  return out;
}

/** The Geneva's words as they are spelled today, each from the words the other Bibles have in the same verses. @param {string[][]} rows @param {number} o */
function spellings(rows, o) {
  const cut = (/** @type {string} */ s) => s.toLowerCase().replace(/[’']/g, '').split(/[^a-z]+/).filter(Boolean);
  const said = new Set(rows.flatMap((r) => r.flatMap((s, k) => (k === o ? [] : cut(s)))));
  /** what a spelling sounds as: u and v, i and j and y are one, a last e and a doubled letter say nothing */
  const sound = (/** @type {string} */ w) => w.replace(/v/g, 'u').replace(/[jy]/g, 'i').replace(/ie/g, 'i').replace(/(.)\1+/g, '$1').replace(/e(?=s?$)/, '').replace(/ck/g, 'k').replace(/ow/g, 'o').replace(/ea/g, 'e').replace(/oo|ou/g, 'o');
  const far = (/** @type {string} */ a, /** @type {string} */ b) => {
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
    return p[b.length];
  };
  /** @type {Map<string, Map<string, number>>} */ const meets = new Map();
  /** @type {Map<string, number>} */ const times = new Map();
  for (const r of rows) {
    const mine = new Set(cut(r[o] || '').filter((w) => !said.has(w)));
    if (!mine.size) continue;
    const theirs = new Set(r.flatMap((s, k) => (k === o ? [] : cut(s))));
    for (const w of mine) {
      times.set(w, (times.get(w) || 0) + 1);
      let m = meets.get(w);
      if (!m) meets.set(w, (m = new Map()));
      for (const t of theirs) if (t[0] === w[0] || /^[uvij]/.test(w)) m.set(t, (m.get(t) || 0) + 1);
    }
  }
  const two = { shalbe: 'shall be', wilbe: 'will be' };
  /** @type {Array<[string, string]>} */ const out = [];
  for (const [w, m] of meets) {
    if (w in two) { out.push([w, two[/** @type {'shalbe'} */ (w)]]); continue; }
    let best = '', top = 0;
    for (const [t, n] of m) {
      const d = far(sound(w), sound(t));
      if (d > (w.length > 6 ? 2 : 1)) continue;
      const s = (n / /** @type {number} */ (times.get(w))) * (d ? 0.5 / d : 1) - far(w, t) * 0.02;
      if (s > top) { top = s; best = t; }
    }
    if (best && top > 0.2) out.push([w, best]);
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** The words of a text as they are printed; one printed in two ("for ever") is one here, with a no-break space in it.
 *  @param {string} text @param {(w: string) => string} today */
function printed(text, today) {
  /** @type {string[]} */ const out = [];
  const size = (/** @type {string[]} */ ...ws) => kjvEncode(ws.map(today).join(' ')).length;
  for (const w of text ? text.split(' ') : []) {
    const last = out[out.length - 1] || '', before = out[out.length - 2] || '';
    if (last && !last.includes('\u00a0') && size(before, last, w) < size(before, last) + size(w)) out[out.length - 1] = last + '\u00a0' + w;
    else out.push(w);
  }
  return out;
}

/** The Bibles' verses in the order of the file, each as every translation prints it, `cut` into its printed words, and the Geneva's `old`
 *  spellings among them as the file has them. @param {Record<string, any>} T  as bibles() has them @param {string[]} order  the books @param {string[]} ids */
function rowsOf(T, order, ids) {
  /** @type {Array<[string, number[]]>} */ const books = [];
  /** @type {string[][]} */ const rows = [];
  for (const b of order) {
    /** @type {number[]} */ const sizes = [];
    for (let c = 1; ids.some((e) => T[e][b] && T[e][b][c]); c++) {
      const at = ids.map((e) => (T[e][b] && T[e][b][c]) || new Map()), last = Math.max(...at.map((x) => Math.max(0, ...x.keys())));
      for (let n = 1; n <= last; n++) rows.push(at.map((x) => x.get(n) || ''));
      sizes.push(last);
    }
    books.push([b, sizes]);
  }
  const old = new Map(ids.includes(OLD) ? spellings(rows, ids.indexOf(OLD)) : []), today = (/** @type {string} */ w) => old.get(bare(w)) || w;
  const cut = rows.map((r) => r.map((s) => printed(s, today)));
  for (const w of new Set(cut.flat(2))) {
    const now = w.includes('\u00a0') ? w.split('\u00a0').map((x) => bare(today(x))).join('') : '';
    if (now && now !== bare(w)) old.set(bare(w), now);
  }
  return { books, cut, old: [...old].map((x) => x.join('\t')).join('\n') };
}

/** What a file, unpacked, says otherwise than the Bibles; '' when they agree. @param {Buffer} whole @param {ReturnType<typeof rowsOf>} of @param {string[]} ids */
function differs(whole, { books, cut, old }, ids) {
  const read = openWordings(/** @type {any} */ (Uint8Array.from(whole).buffer));
  let step = read.next();
  while (!step.done) step = read.next();
  const W = step.value;
  if (JSON.stringify([W.ids, W.books]) !== JSON.stringify([ids, books])) return 'it has other books, verses or translations';
  for (let v = 0; v < cut.length; v++) {
    const said = wordingsAt(W, v).map((/** @type {any} */ t) => (t ? Array.from(t, (/** @type {number} */ w) => W.words[w]).join(' ') : ''));
    const e = said.findIndex((/** @type {string} */ t, /** @type {number} */ k) => t !== cut[v][k].join(' '));
    if (e >= 0) return `${ids[e].toUpperCase()} ${placeOf(W, v).join(' ')} reads "${cut[v][e].join(' ')}", in it "${said[e]}"`;
  }
  return [...W.old].filter(([w]) => w).map((x) => x.join('\t')).join('\n') === old ? '' : 'its old spellings are others';
}

/** The file of these Bibles, unpacked. @param {Record<string, any>} T  as bibles() has them @param {string[]} order  its books @param {string[]} [ids] */
export function packOf(T, order, ids = IDS) {
  const of = rowsOf(T, order, ids), { books, cut } = of;
  /** @type {Map<string, number>} */ let rank = new Map();
  const cost = (/** @type {Array<[string, any]>} */ st) => st.reduce((n, [k, x]) => n + (k === 'word' ? ((r) => (r < TWO ? 1 : r < THREE ? 2 : 3))(rank.get(x) ?? TWO) : k === 'copy' ? Math.ceil(x / 62) : k === 'skip' ? Math.ceil(x / 16) : 1), 0);
  /** @type {Array<Array<[number, Array<[string, any]>]>>} */ let how = [];
  // twice: the words that are written out most often get the shortest codes, which changes what is worth writing out
  for (let round = 0; round < 2; round++) {
    /** @type {Map<string, number>} */ const written = new Map();
    how = cut.map((r) => {
      /** @type {number[]} */ const before = [];
      return r.map((t, e) => {
        if (!t.length) return /** @type {[number, any[]]} */ ([NONE, []]);
        /** @type {[number, Array<[string, any]>]} */ let best = [ALONE, steps([], t)];
        let least = cost(best[1]);
        for (const b of before) { const st = steps(r[b], t), c = cost(st); if (c < least) { least = c; best = [b, st]; } }
        before.push(e);
        for (const [k, x] of best[1]) if (k === 'word') written.set(x, (written.get(x) || 0) + 1);
        return best;
      });
    });
    const every = new Set(cut.flat(2));
    rank = new Map([...every].sort((a, b) => (written.get(b) || 0) - (written.get(a) || 0) || (a < b ? -1 : 1)).map((w, i) => [w, i]));
  }
  /** @type {number[]} */ const body = [];
  for (const r of how) for (const [ref, st] of r) {
    body.push(ref);
    if (ref === NONE) continue;
    for (const [k, x] of st) {
      if (k === 'rest') body.push(0);
      else if (k === 'end') body.push(1);
      else if (k === 'copy') for (let n = x; n > 0; n -= 62) body.push(Math.min(62, n) + 1);
      else if (k === 'skip') for (let n = x; n > 0; n -= 16) body.push(Math.min(16, n) + 63);
      else {
        const w = /** @type {number} */ (rank.get(x));
        if (w < TWO) body.push(80 + w);
        else if (w < THREE) body.push(208 + ((w - TWO) >> 8), (w - TWO) & 255);
        else body.push(252 + ((w - THREE) >> 16), ((w - THREE) >> 8) & 255, (w - THREE) & 255);
      }
    }
  }
  const words = Buffer.from([...rank.keys()].join('\n')), old = Buffer.from(of.old);
  const head = JSON.stringify({ made: 'tools/build-wordings.mjs: do not edit', ids, books, words: words.length, old: old.length, body: body.length });
  const whole = Buffer.concat([Buffer.from(head + '\n'), words, old, Buffer.from(body)]), wrong = differs(whole, of, ids);
  if (wrong) throw new Error('[wordings] packed wrong: ' + wrong);
  return { whole, verses: cut.length, words: rank.size };
}

/** Made from the app's own Bibles: the file as it is there is held against it, or written. */
function main() {
  const T = bibles(), order = [...g.VotSearchData.OT_BOOK_IDS, ...g.VotSearchData.NT_BOOK_IDS];
  if (process.argv.includes('--check')) {
    const name = (NAME.exec(fs.readFileSync(ENTRY, 'utf8')) || [''])[0], at = path.join(DIR, name);
    const file = name && fs.existsSync(at) ? fs.readFileSync(at) : null;
    const why = !file ? 'src/ui/_entry-d.js names no file that is there' : nameOf(file) !== name ? `${name} is not named by its bytes`
      : JSON.parse(fs.readFileSync(LIST, 'utf8')).wordings !== name ? `semantic/manifest.json does not list ${name}`
        : ((d) => d && `${name} was made from other texts (${d})`)(differs(zlib.gunzipSync(file), rowsOf(T, order, IDS), IDS));
    if (why) {
      console.error(`[wordings] ${why}: run node tools/build-wordings.mjs`);
      process.exit(1);
    }
    console.log(`[wordings] ${name} is current: every verse in it as ${IDS.length} translations print it`);
  } else {
    const { whole, verses, words } = packOf(T, order), file = zlib.gzipSync(whole, { level: 9 }), name = nameOf(file), list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
    for (const f of fs.readdirSync(DIR)) if (NAME.test(f) && f !== name) fs.rmSync(path.join(DIR, f));
    fs.writeFileSync(path.join(DIR, name), file);
    // (beside the model's files, never one of them: a phone keeps a pack it holds, and this file goes by the name the app asks for)
    list.wordings = name;
    fs.writeFileSync(LIST, JSON.stringify(list) + '\n');
    fs.writeFileSync(ENTRY, fs.readFileSync(ENTRY, 'utf8').replace(NAME, name));
    console.log(`[wordings] wrote semantic/${name}: ${verses} verses, ${IDS.length} translations, ${words} printed words, ${whole.length} bytes, ${file.length} gzipped`);
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
