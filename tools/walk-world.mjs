/* walk-world: what lies outside the app, as a reader online meets it: the Garden's pictures, the recordings (silence), and the songs
   with their words. walk-kit.mjs sends here whatever a page asks of another host, so nothing of the real world is ever asked and a
   walk says the same on any day. What is not known here is a 404. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ASSETS } from './e2e-read-serve.mjs';
import { appWords } from './song-sort/times.mjs';

/* ── the songs of one letter ──────────────────────────────────────────────── */

export const SUNG = { letter: 'and-he-shall-be-called-i-am', key: 'one:and-he-shall-be-called-i-am', title: 'And He Shall Be Called I AM' };
const src = { k: 'letter', id: SUNG.key, c: 'h' };
const song = (/** @type {any} */ o) => ({ v: 'Folk', dl: 'sung', lang: 'en', src, d: 400, b: 1e6, sh: 1, lyr: 2, rd: null, fs: '2026-06-01', hid: false, dup: null, vb: 1, vs: true, bs: 'letter-words', dv: 'sung', w: 'only', k: 'letter', ...o });
/** The four who sing the letter's words, in the order the app is to have them. */
export const VERSIONS = [
  song({ id: 'dddd00000001', t: SUNG.title, f: 'and-he-shall-be-called-i-am', cr: 'Ann', g: 'folk', st: ['folk'], pt: 0 }),
  song({ id: 'cccc00000001', t: 'I Am The Amen', f: 'i-am-the-amen', cr: 'Ben', g: 'pop', st: ['pop'], pt: [50, 0] }),
  song({ id: 'aaaa00000001', t: 'I AM', f: 'i-am', cr: 'Cid', g: 'rock', st: ['rock'], pt: [25, 0] }),
  song({ id: 'aaaa00000002', t: 'I AM', f: 'i-am', cr: 'Cid', g: 'metal', st: ['metal'], pt: [25, 0], lyr: 1 }),
];
const OTHERS = [
  song({ id: 'eeee00000001', t: 'You Are', f: 'you-are', cr: 'Dan', g: 'pop', st: ['pop'], w: 'own', bs: 'letter-inspired', vs: false }),
  song({ id: 'ffff00000001', t: 'YO SOY', f: 'yo-soy', cr: 'Eva', g: 'pop', st: ['pop'], lang: 'es', vs: false }),
];
const songs = [...OTHERS, VERSIONS[2], VERSIONS[3], VERSIONS[1], VERSIONS[0]];   // not in the order wanted
const families = [...new Map(songs.map((s) => [s.f, { id: s.f, t: s.t, feat: s.id, n: 1, col: 'one', src, lb: 'letter words', vs: s.vs, vfeat: s.vs ? s.id : null, nvs: 1 }])).values()];
export const CATALOG = JSON.stringify({ schema: 1, version: 'walk.1', generated: '2026-12-27T00:00:00Z', songs, families, readings: [], styles: { folk: 'Folk', pop: 'Pop', rock: 'Rock', metal: 'Metal' } });
/** How much of the letter each sings, and how many seconds a line takes it. @type {Record<string, [number, number]>} */
export const SINGS = { dddd00000001: [1, 3], cccc00000001: [0.5, 4], aaaa00000001: [0.25, 5], aaaa00000002: [0.25, 6] };
/** @type {Promise<string[]> | null} */ let lines = null;
/** The letter's own lines. @returns {Promise<string[]>} */
export const linesSung = () => (lines ??= appWords().then((/** @type {any} */ w) => w.linesOf(SUNG.key).clauses));
/** One song's words file. @param {string} id */
export async function words(id) {
  const [share, pace] = SINGS[id] || [0, 0], all = await linesSung(), sung = share ? all.slice(0, Math.round(all.length * share)) : ['My own words about it'];
  return JSON.stringify({ v: 1, id, synced: id !== 'aaaa00000002', offset: 0, source: 'suno', lines: sung.map((t, i) => ({ t, s: 2 + i * (pace || 4), e: 2 + (i + 1) * (pace || 4) })) });
}

/* ── recordings and pictures ──────────────────────────────────────────────── */

/** Silence, 4 kHz, 8-bit, one channel. @param {number} seconds */
function wav(seconds) {
  const n = 4000 * seconds, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(4000, 24); b.writeUInt32LE(4000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}
/** @type {Map<number, Buffer>} */ const made = new Map();
/** So many seconds of it, made once. */
export const sound = (/** @type {number} */ s) => { let b = made.get(s); if (!b) made.set(s, (b = wav(s))); return b; };
const picture = () => readFileSync(resolve(ASSETS, 'garden-cover.jpg'));

/** @param {string} path host and path, as "github.com/…/garden_001.jpg" @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res */
export async function answerOutside(path, req, res) {
  const send = (/** @type {number} */ code, /** @type {string} */ type, /** @type {any} */ body, /** @type {any} */ more = {}) => { res.writeHead(code, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', ...(type ? { 'Content-Type': type } : {}), ...more }); res.end(body); };
  const said = /\/songs\/lyrics\/(\w+)\.json$/.exec(path);
  if (said) return send(200, 'application/json', await words(said[1]));
  if (path.endsWith('/songs/catalog.json')) return send(200, 'application/json', CATALOG);
  if (/\.(jpe?g|png|webp)$/.test(path)) return send(200, 'image/jpeg', picture());
  if (!/\.(mp3|m4a|ogg|opus|wav)$/.test(path)) return send(404, '', '');
  const all = sound(path.includes('/songs/') ? 400 : 2100), m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  if (!m) return send(200, 'audio/wav', all, { 'Accept-Ranges': 'bytes', 'Content-Length': all.length });
  const a = Number(m[1]), z = m[2] ? Math.min(Number(m[2]), all.length - 1) : all.length - 1;
  return send(206, 'audio/wav', all.subarray(a, z + 1), { 'Accept-Ranges': 'bytes', 'Content-Length': z + 1 - a, 'Content-Range': `bytes ${a}-${z}/${all.length}` });
}
