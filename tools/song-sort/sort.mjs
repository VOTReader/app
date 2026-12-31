// Sorts the songs: whose words each one says (proof.mjs, judge.mjs) and what it sounds like (genre.mjs).
//
//   node tools/song-sort/sort.mjs --catalog catalog.json --lyrics DIR [--sound sound.jsonl] [--styles styles.json] --out sorted.json
//
// catalog.json   the songs' catalog, or the publisher's draft of it (songs[]: id, t, st, bs, bs2, hid, dup)
// DIR            <id>.json per song: lines[{t}], text_source ('whisper...' when a listening program wrote it down)
// sound.jsonl    listen.py's file
// styles.json    { id: the maker's style text }
// sorted.json    { songs: { id: { w, k, g, g2, lang, pt, ... } } }: the publisher copies w, k, g, g2, lang and pt onto the
//                catalog's song, and may link an 'only' song that has no source yet to the Letter in from
//                pt, of a song that says the Word only, in English: 0 when it sings the whole text, [40, 25] when it sings 40 hundredths of
//                it and begins a quarter of the way in (part.mjs)
// reviewed.json (beside this file) holds what a person has looked at; it wins.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTexts } from './texts.mjs';
import { Index, prove, runsOf, showAdded, songWords } from './proof.mjs';
import { judge, languageOf } from './judge.mjs';
import { genreOf } from './genre.mjs';
import { partIn } from './part.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(HERE, '../../app/src/main/assets/src/data');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\ufeff/, ''));

/**
 * @param {{ songs: any[], lyrics: (id: string) => { lines: { t: string }[], text_source?: string } | null, sound?: Map<string, Record<string, number>>,
 *   styles?: Record<string, string>, reviewed?: Record<string, any>, texts: import('./texts.mjs').Text[] }} input
 * @returns {Record<string, any>} id -> its sorting
 */
export function sortSongs({ songs, lyrics, sound = new Map(), styles = {}, reviewed = {}, texts }) {
  const rows = songs.filter((s) => !s.hid && !s.dup).map((s) => {
    const l = lyrics(s.id);
    const lines = l && Array.isArray(l.lines) ? l.lines.map((x) => (x && x.t) || '') : [];
    return { s, lines, heard: /whisper/.test((l && l.text_source) || '') };
  });
  const said = new Set();
  for (const r of rows) for (const g of runsOf(songWords(r.lines, r.heard).w)) said.add(g);
  const index = new Index(texts, said);
  /** @type {Record<string, any>} */
  const out = {};
  for (const { s, lines, heard } of rows) {
    const proof = prove(lines, index, heard), w = songWords(lines, heard).w;
    const v = { ...judge(s, proof, heard, lines.join('\n'), w), ...(reviewed[s.id] || {}) };
    const lang = languageOf(w);
    const g = genreOf(sound.get(s.id), styles[s.id] || '', s.st || []);
    const src = proof.sources[0];
    const at = s.src && s.src.id && s.src.c !== 'l' ? s.src.id : v.from || (src && src.key) || '';
    const part = (v.w === 'only' || s.w === 'only') && (!lang || lang === 'en') && lines.length ? partIn(songWords(lines, heard), texts, at) : null;
    out[s.id] = {
      ...(v.w ? { w: v.w } : {}), ...(v.k ? { k: v.k } : {}), ...(g ? { g: g.g, ...(g.g2 ? { g2: g.g2 } : {}) } : {}),
      ...(lang ? { lang } : {}), ...(v.pt !== undefined ? { pt: v.pt } : part ? { pt: part.pt || 0 } : {}), sure: v.sure, ...(v.why ? { why: v.why } : {}), ...(g ? { gsure: g.sure } : {}),
      n: proof.n, exact: proof.exact, ...(v.from || src ? { from: v.from || src.key } : {}),
      ...(proof.added.length && v.w === 'only' ? { added: showAdded(lines, proof, heard).slice(0, 20) } : {}),
    };
  }
  return out;
}

/** @param {string} file @returns {Map<string, Record<string, number>>} */
export function readSound(file) {
  const out = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); out.set(r.id, r.s); }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (/** @type {string} */ name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : ''; };
  const [catalog, dir, out] = [arg('catalog'), arg('lyrics'), arg('out')];
  if (!catalog || !dir || !out) { console.error('usage: sort.mjs --catalog FILE --lyrics DIR --out FILE [--sound FILE] [--styles FILE]'); process.exit(64); }
  const sorted = sortSongs({
    songs: readJson(catalog).songs, texts: loadTexts(DATA), reviewed: readJson(path.join(HERE, 'reviewed.json')),
    lyrics: (id) => { const p = path.join(dir, id + '.json'); return fs.existsSync(p) ? readJson(p) : null; },
    sound: arg('sound') ? readSound(arg('sound')) : undefined, styles: arg('styles') ? readJson(arg('styles')) : undefined,
  });
  fs.writeFileSync(out, JSON.stringify({ songs: sorted }, null, 1));
  const n = (/** @type {string} */ w) => Object.values(sorted).filter((x) => x.w === w).length;
  console.log(JSON.stringify({ songs: Object.keys(sorted).length, only: n('only'), part: n('part'), own: n('own') }));
}
