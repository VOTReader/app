// Writes the app's own copy of the sorting (utils/song-sort-table.js), for a catalog that does not carry it yet.
//   node tools/song-sort/table.mjs --catalog catalog.json --sorted sorted.json
// It holds the sound of every song, and the words only where the catalog's older fields say something else.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shortId } from '../../app/src/main/assets/src/utils/song-sort.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (/** @type {string} */ n) => process.argv[process.argv.indexOf('--' + n) + 1];
const songs = JSON.parse(fs.readFileSync(arg('catalog'), 'utf8')).songs.filter((s) => !s.hid && !s.dup);
const sorted = JSON.parse(fs.readFileSync(arg('sorted'), 'utf8')).songs;
/** @type {Record<string, string[]>} */ const words = {};
/** @type {Record<string, string[]>} */ const genres = {};
/** @type {Record<string, string>} */ const from = {};
const put = (/** @type {Record<string, string[]>} */ o, /** @type {string} */ k, /** @type {string} */ id) => { (o[k] = o[k] || []).push(shortId(id)); };
for (const s of songs) {
  const x = sorted[s.id];
  if (!x) continue;
  if (x.w) put(words, x.w + (x.k ? ':' + x.k : ''), s.id);
  if (x.g) put(genres, x.g + (x.g2 ? ':' + x.g2 : ''), s.id);
  if (x.w === 'only' && x.k === 'letter' && x.sure && (!s.src || s.src.k === 'none') && x.from) from[s.id] = x.from;
}
const block = (/** @type {string} */ name, /** @type {Record<string, string[]>} */ o) => 'export const ' + name + ' = Object.freeze({\n'
  + Object.keys(o).sort().map((k) => "  '" + k + "': '" + o[k].sort().join('') + "',\n").join('') + '});\n';
fs.writeFileSync(path.join(HERE, '../../app/src/main/assets/src/utils/song-sort-table.js'), `// @ts-check
/* Written by tools/song-sort/table.mjs: what song-sort.js says of the songs of a catalog that does not carry the sorting
   yet. Four letters to a song (shortId). It can go once every published catalog has w and g. */

/** whose words, ':', whose -> the songs. @type {Readonly<Record<string, string>>} */
` + block('SORTED_WORDS', words) + `/** the sound, ':', the next one -> the songs. @type {Readonly<Record<string, string>>} */
` + block('SORTED_GENRES', genres) + `/** A song that says a Letter and was never linked to it. @type {Readonly<Record<string, string>>} */
export const SORTED_FROM = Object.freeze(${JSON.stringify(from, null, 2).replace(/"(\w+)": "([^"]*)"/g, "'$1': '$2'").replace(/'\n}/, "',\n}")});
`);
console.log(JSON.stringify({ songs: songs.length, words: Object.fromEntries(Object.entries(words).map(([k, v]) => [k, v.length])), from: Object.keys(from).length }));
