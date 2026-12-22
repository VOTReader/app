/**
 * site-sync: which revision of each page the app was last brought level with (record.json), so a run reads only the
 * pages that have changed since.
 *
 *   { letters: { "<page>": [pageid, revid] }, answers: { ... }, menu: ["<page>", ...] }
 *
 * The file is in the repository and changes with the text it speaks of. A page can also change with nothing in it that
 * the app shows ("Next Letter ..." under a letter): that is noted in the state folder, which is not in the repository,
 * and goes into the file with the next change that is. Of the two the later revision counts.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export const RECORD = 'tools/site-sync/record.json';
/** @typedef {{ letters: Record<string, [number, number]>, answers: Record<string, [number, number]>, menu: string[] }} Site */

/** @param {string} file @returns {Site} */
const read = (file) => ({ letters: {}, answers: {}, menu: [], ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}) });

/** @param {string} root @param {string} state @returns {Site} */
export function readRecord(root, state) {
  const a = read(resolve(root, RECORD)), b = read(resolve(state, 'record.json'));
  for (const k of /** @type {const} */ (['letters', 'answers'])) for (const [t, r] of Object.entries(b[k])) if (!a[k][t] || a[k][t][1] < r[1]) a[k][t] = r;
  return a;
}

/** One page a line, in the order of their names. @param {Site} r */
export function printRecord(r) {
  const list = (/** @type {Record<string, any>} */ o) => '{\n' + Object.keys(o).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(o[k])).join(',\n') + '\n }';
  return '{\n "letters": ' + list(r.letters) + ',\n "answers": ' + list(r.answers) + ',\n "menu": ' + JSON.stringify(r.menu, null, 1).replace(/\n/g, '\n ') + '\n}\n';
}
/** @param {string} root @param {Site} r */
export const writeRecord = (root, r) => writeFileSync(resolve(root, RECORD), printRecord(r));
/** @param {string} state @param {Site} r */
export function noteRecord(state, r) { mkdirSync(state, { recursive: true }); writeFileSync(resolve(state, 'record.json'), printRecord(r)); }
