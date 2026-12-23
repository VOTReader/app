/* Writing to the maker of VOTReader (ov3-mail). Corbin 2026-12-23: "a feature so anyone using the app can anonymously
   message me with complaints, suggestions, anything, and the option to attach screenshots".

     POST /v1/message   multipart/form-data: `m` = JSON {id, words, helps: [[label, value], ...], answer}, `p` = up to 4 JPEGs
       204 kept (the same id again changes nothing, so the app's outbox resends freely)
       400 / 413 / 415 never acceptable as it is · 410 he has closed it · 429, 507, 5xx try again later

   - Nobody can read what was sent through here: there is no route that answers with a message. He reads it in his own
     Discord channel (tell(), a webhook whose address is a secret of this Worker) and with mail/mail.mjs (D1, his sign-in).
   - Anonymous: the network address is looked at only to hold back a flood, in the memory of one object (Gate), and is
     never written down, hashed or not. No logs (wrangler.toml), no counters, no cookies.
   - A picture is taken only as a JPEG whose every part is read, and is kept without the parts that can hold a place, a
     camera or a note (cleanJpeg); the app has already drawn it again before it left the phone.
   - One network: NETWORK_HOUR messages an hour, NETWORK_DAY a day. Everybody together: ALL_HOUR an hour, and STORE_BYTES
     and STORE_ROWS in all. Over PINGS_HOUR in an hour they still arrive in the channel, without a sound. */

export const ORIGINS = ['https://votreader.github.io', 'https://appassets.androidplatform.net'];
export const MAX_WORDS = 6000;
export const MAX_PICTURES = 4;
export const MAX_PICTURE_BYTES = 900 * 1024;
export const MAX_SIDE = 2000;
export const MAX_BODY_BYTES = MAX_PICTURES * MAX_PICTURE_BYTES + 64 * 1024;
export const NETWORK_HOUR = 10;
export const NETWORK_DAY = 40;
export const ALL_HOUR = 120;
export const PINGS_HOUR = 12;
export const STORE_ROWS = 5000;
export const STORE_BYTES = 350 * 1024 * 1024;
const HOUR = 3600e3;
const ID = /^[A-Za-z0-9_-]{22}$/;

/** @param {Request} req @param {number} status @param {Record<string, string>} [extra] */
function answer(req, status, extra) {
  const o = req.headers.get('Origin');
  return new Response(null, { status, headers: {
    ...(o && ORIGINS.includes(o) ? { 'Access-Control-Allow-Origin': o } : {}),
    'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', ...extra,
  } });
}

/**
 * The network an address belongs to: an IPv4 address, or an IPv6 address's /64 (what a provider gives one home or phone).
 * @param {string | null} ip
 */
export function networkOf(ip) {
  const s = String(ip || '').trim().toLowerCase();
  const v4 = s.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4 || !s.includes(':')) return v4 ? v4[1] : s;
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':');
}

/** Holds back a flood from one network. What it knows lives in memory and goes with it; `state` is never touched. */
export class Gate {
  constructor() { /** @type {Map<string, number[]>} */ this.seen = new Map(); }

  /** @param {string} network @param {number} now */
  allow(network, now) {
    for (const [k, times] of this.seen) if (times[times.length - 1] < now - 24 * HOUR) this.seen.delete(k);
    const times = (this.seen.get(network) || []).filter((t) => t > now - 24 * HOUR);
    if (times.length >= NETWORK_DAY || times.filter((t) => t > now - HOUR).length >= NETWORK_HOUR) return false;
    if (this.seen.size > 20000) this.seen.delete(this.seen.keys().next().value);
    this.seen.set(network, [...times, now]);
    return true;
  }

  /** @param {Request} req */
  async fetch(req) { return new Response(null, { status: this.allow(await req.text(), Date.now()) ? 204 : 429 }); }
}

/** The body, or null once it passes `max` (a film is dropped while it comes in). @param {Request} req @param {number} max */
async function readBody(req, max) {
  if (Number(req.headers.get('Content-Length')) > max || !req.body) return null;
  const reader = req.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); return null; }
    parts.push(value);
  }
  return join(parts, total);
}

/** @param {Uint8Array[]} parts @param {number} [total] */
function join(parts, total = parts.reduce((n, p) => n + p.byteLength, 0)) {
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}

/**
 * A JPEG read part by part and put together again without its APP and comment parts (Exif, XMP, IPTC, thumbnails, color
 * profiles) and without anything after its end. null when it is not a whole JPEG, or larger than the app ever draws.
 * @param {Uint8Array} b @returns {Uint8Array | null}
 */
export function cleanJpeg(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  const parts = [b.subarray(0, 2)];
  let sized = false;
  for (let i = 2; i + 1 < b.length;) {
    const m = b[i + 1];
    if (b[i] !== 0xff) return null;
    if (m === 0xff) { i++; continue; }                                     // fill bytes before a marker
    if (m === 0xd9) return sized ? join([...parts, b.subarray(i, i + 2)]) : null;
    if (m < 0xc0 || (m >= 0xd0 && m <= 0xd8)) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    const end = i + 2 + len;
    if (!(len >= 2) || end > b.length) return null;
    if (m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {              // the frame: height, width
      const h = (b[i + 5] << 8) | b[i + 6], w = (b[i + 7] << 8) | b[i + 8];
      if (!w || !h || w > MAX_SIDE || h > MAX_SIDE) return null;
      sized = true;
    }
    // Kept of the APP parts: the plain JFIF head, and Adobe's color flag, which a decoder needs.
    if (m < 0xe0 || (m === 0xe0 && len === 16) || (m === 0xee && len === 14)) parts.push(b.subarray(i, end));
    i = end;
    if (m === 0xda) {                                                      // the picture itself, up to the next marker
      while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++;
      parts.push(b.subarray(end, i));
    }
  }
  return null;
}

/** One line of plain text: no control characters, no line breaks. @param {unknown} v @param {number} max */
const line = (v, max) => String(v ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim().slice(0, max);

/** @param {any} m @returns {{ id: string, words: string, helps: [string, string][], answer: string } | null} */
function cleanMessage(m) {
  if (!m || typeof m !== 'object' || !ID.test(m.id) || typeof m.words !== 'string' || m.words.length > MAX_WORDS) return null;
  const helps = Array.isArray(m.helps) ? m.helps.slice(0, 6).filter(Array.isArray).map((h) => /** @type {[string, string]} */ ([line(h[0], 40), line(h[1], 300)])) : [];
  return { id: m.id, words: m.words.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '').trim(), helps, answer: line(m.answer, 200) };
}

/**
 * @param {Request} req @param {any} env @param {{ waitUntil: (p: Promise<any>) => void }} ctx @param {number} [now] tests only
 */
export async function handle(req, env, ctx, now = Date.now()) {
  if (new URL(req.url).pathname !== '/v1/message') return answer(req, 404);
  if (req.method === 'OPTIONS') return answer(req, 204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
  if (req.method !== 'POST') return answer(req, 405, { Allow: 'POST, OPTIONS' });
  const gate = env.GATE.get(env.GATE.idFromName('gate'));
  const passed = await gate.fetch('https://gate/', { method: 'POST', body: networkOf(req.headers.get('CF-Connecting-IP')) });
  if (passed.status !== 204) return answer(req, 429, { 'Retry-After': '3600' });

  const store = await env.DB.prepare(`SELECT (SELECT v FROM setting WHERE k = 'closed') AS closed, COUNT(*) AS n,
    COALESCE(SUM(bytes), 0) AS bytes, COALESCE(SUM(at > ?1), 0) AS hour FROM messages`).bind(now - HOUR).first();
  if (store.closed) return answer(req, 410);
  if (store.hour >= ALL_HOUR) return answer(req, 429, { 'Retry-After': '3600' });
  if (store.n >= STORE_ROWS || store.bytes >= STORE_BYTES) return answer(req, 507);

  const body = await readBody(req, MAX_BODY_BYTES);
  if (!body) return answer(req, 413);
  let form;
  try { form = await new Response(body, { headers: { 'Content-Type': req.headers.get('Content-Type') || '' } }).formData(); } catch { return answer(req, 400); }
  let m = null;
  try { m = cleanMessage(JSON.parse(String(form.get('m')))); } catch { /* not JSON: refused below */ }
  const files = form.getAll('p');
  if (!m || files.length > MAX_PICTURES || (!m.words && !files.length)) return answer(req, 400);
  const pictures = [];
  for (const f of files) {
    if (typeof f === 'string' || f.size > MAX_PICTURE_BYTES) return answer(req, 413);
    const jpeg = cleanJpeg(new Uint8Array(await f.arrayBuffer()));
    if (!jpeg) return answer(req, 415);
    pictures.push(jpeg);
  }
  const [kept] = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO messages (id, at, words, helps, answer, bytes) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(m.id, now, m.words, JSON.stringify(m.helps), m.answer, pictures.reduce((n, p) => n + p.byteLength, 0)),
    ...pictures.map((p, n) => env.DB.prepare('INSERT OR IGNORE INTO pictures (id, n, jpeg) VALUES (?1, ?2, ?3)').bind(m.id, n, p)),
  ]);
  if (kept.meta.changes) ctx.waitUntil(tell(env, m.id, store.hour >= PINGS_HOUR));
  return answer(req, 204);
}

/** A stranger's words as plain text in Discord: no bold, no headings, no link that says one thing and opens another. @param {string} s */
export const plain = (s) => s.replace(/[\\*_~`|[\]<>]/g, '\\$&').replace(/^(\s*)([#+-])/gm, '$1\\$2');

/** What he reads: the words, then in small letters what came with them and the handle mail.mjs takes. @param {any} row */
export function letter(row) {
  const small = [...JSON.parse(row.helps).map((/** @type {string[]} */ h) => h[0] + ': ' + h[1]), ...(row.answer ? ['Answer to: ' + row.answer] : [])]
    .map((s) => '\n-# ' + plain(s)).join('').slice(0, 900) + '\n-# mail ' + plain(row.id.slice(0, 6));
  const words = plain(row.words) || '(pictures only)';
  const room = 1960 - small.length;   // Discord takes 2000
  const long = words.length > room;
  return { content: (long ? words.slice(0, room).replace(/\\+$/, '') + ' … (all of it in message.txt)' : words) + small, long };
}

/**
 * Put one kept message in his Discord channel, pictures and all. What Discord does not take now stays told = 0 for the cron.
 * @param {any} env @param {string} id @param {boolean} [quiet] arrives without a sound
 */
export async function tell(env, id, quiet = false) {
  if (!env.DISCORD_WEBHOOK) return;
  const row = await env.DB.prepare('SELECT * FROM messages WHERE id = ?1').bind(id).first();
  if (!row || row.told) return;
  const { results } = await env.DB.prepare('SELECT n, jpeg FROM pictures WHERE id = ?1 ORDER BY n').bind(id).all();
  const { content, long } = letter(row);
  const form = new FormData();
  // Nobody can be pinged by a stranger's words, and a link in them draws no preview (4); 4096 = no sound.
  form.set('payload_json', JSON.stringify({ content, allowed_mentions: { parse: [] }, flags: 4 + (quiet ? 4096 : 0) }));
  results.forEach((/** @type {any} */ p, /** @type {number} */ i) => form.set('files[' + i + ']', new Blob([new Uint8Array(p.jpeg)], { type: 'image/jpeg' }), 'picture-' + (i + 1) + '.jpg'));
  if (long) form.set('files[' + results.length + ']', new Blob([row.words], { type: 'text/plain' }), 'message.txt');
  let ok = false;
  try { ok = (await fetch(env.DISCORD_WEBHOOK, { method: 'POST', body: form })).ok; } catch { /* the cron tries again */ }
  await env.DB.prepare('UPDATE messages SET told = ?2, tries = tries + 1 WHERE id = ?1').bind(id, ok ? 1 : 0).run();
}

/** Every 10 minutes: what has waited a minute and is not in the channel yet. @param {any} env @param {number} [now] tests only */
export async function tellAgain(env, now = Date.now()) {
  const { results } = await env.DB.prepare('SELECT id FROM messages WHERE told = 0 AND done = 0 AND tries < 300 AND at < ?1 ORDER BY at LIMIT 5').bind(now - 60e3).all();
  for (const r of results) await tell(env, r.id);
}

export default {
  /** @param {Request} req @param {any} env @param {any} ctx */
  fetch: (req, env, ctx) => handle(req, env, ctx),
  /** @param {any} _event @param {any} env @param {any} ctx */
  scheduled: (_event, env, ctx) => ctx.waitUntil(tellAgain(env)),
};
