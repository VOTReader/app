// Writes what the published catalog does not say yet (utils/song-sort-table.js): which Letter a song says that was never
// linked to one, and which songs sing only a part of their text.
//   node tools/song-sort/table.mjs --catalog catalog.json --sorted sorted.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shortPart } from '../../app/src/main/assets/src/utils/song-sort.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (/** @type {string} */ n) => process.argv[process.argv.indexOf('--' + n) + 1];
const songs = JSON.parse(fs.readFileSync(arg('catalog'), 'utf8')).songs.filter((s) => !s.hid && !s.dup);
const sorted = JSON.parse(fs.readFileSync(arg('sorted'), 'utf8')).songs;
/** @type {string[]} */ const parts = [];
/** @type {string[]} */ const from = [];
for (const s of songs) {
  const x = sorted[s.id];
  if (!x) continue;
  if (x.w === 'only' && x.k === 'letter' && x.sure && (!s.src || s.src.k === 'none') && x.from) from.push("  '" + s.id + "': '" + x.from + "',\n");
  if (x.pt && s.pt === undefined) parts.push(shortPart(s.id, x.pt));
}
fs.writeFileSync(path.join(HERE, '../../app/src/main/assets/src/utils/song-sort-table.js'), `// @ts-check
/* Written by tools/song-sort/table.mjs: what song-sort.js says of a song where the published catalog does not say it
   yet. It can go once every song that says the Word only has its source (src) and pt. */

/** A song that says a Letter and was never linked to it. @type {Readonly<Record<string, string>>} */
export const SORTED_FROM = Object.freeze({
${from.join('')}});
/** The songs that sing a part of their text, six letters each: which song, how much of it, where it begins (shortPart). */
export const SORTED_PARTS = '${parts.sort().join('')}';
`);
console.log(from.length + ' songs linked, ' + parts.length + ' that sing a part');
