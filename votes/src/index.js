/* VOTReader song votes (sync sy4, Corbin 2026-10-22 23:0x: "a voting system for songs ... Thumbs up or thumbs down,
   popular songs more likely to get show under a 'popular' tab"; DECISIONS 10-22).

   Only a thumbs-up ever reaches here. A thumbs-down is private: it lowers the song in that device's own shuffle and
   is never sent ("Thumbs down private, yes"); switching a 👍 to 👎, or clearing it, sends a clear (v 0).

     POST /v1/vote     {install, song, v: 1|0, at}   -> 204 (idempotent upsert; `traits` a client sends is ignored)
     GET  /v1/tallies  -> {generated, songs: {<id>: [liked, liked in the last 30 days]}}  (read by songs_publish.py)

   - A vote is keyed by (install, song) with the device's own timestamp: a retry or an older vote arriving late never
     changes the count, so the offline outbox can resend freely.
   - One counted like per song per network in 30 days (lw-data-24.10, security review MED 1 + LOW 2): a network is
     the IPv4 address or the IPv6 /64 (a host rotates through its /64). An install id is any string a client makes up
     and screen traits are free fields, so neither makes a second like count. A like from a network whose like already
     counts is kept, uncounted; one that counts is never taken back by another install's. Its cost: two people liking
     one song on one network (a home, a church's Wi-Fi) count once a month. The salted network hash is nulled after 30
     days (the daily cron), a clear is deleted after 90 (a vote older than that is refused, so the clear guards
     nothing), the rate rows after 2.
   - Body cap and rate limit per network: Content-Length over MAX_BODY_BYTES (4096) gets 413 before reading; streaming reads stop with 413 as soon as bytes read pass MAX_BODY_BYTES; over RATE_PER_HOUR votes an hour gets 429 before JSON parsing.
   - No play counts, no logs or analytics of its own (wrangler.toml observability off; Corbin 09-25: no usage stats).
   - CORS for the reader's two origins only: the web app and the APK's WebView. */

export const ORIGINS = ['https://votreader.github.io', 'https://appassets.androidplatform.net'];
export const MAX_BODY_BYTES = 4096;
export const RATE_PER_HOUR = 120;
export const WINDOW_MS = 30 * 24 * 3600 * 1000;
/** A vote older than this is refused; a clear (v 0) older than this is forgotten by the daily sweep (privacy-egress-n3). */
export const MAX_AGE_MS = 90 * 24 * 3600 * 1000;
/** Likes of one song that count from one network in WINDOW_MS. */
export const NETWORK_LIKES = 1;
/**
 * A like that reaches the Worker more than this long after the time it claims is kept, uncounted (lw-data-24b, review
 * MED 3). The network hash that holds a network's one like goes WINDOW_MS after the like's own time, so likes claiming
 * a month back each found their network free and all counted. An outbox that waited up to a week still counts; no
 * network gets a second counted like of a song within WINDOW_MS - LATE_MS (23 days), whatever its likes claim.
 */
export const LATE_MS = 7 * 24 * 3600 * 1000;
const SONG = /^[0-9a-f]{12}$/;
const INSTALL = /^[A-Za-z0-9_-]{16,64}$/;

/** @param {Request} req @param {Record<string, string>} [extra] */
function headers(req, extra) {
  const o = req.headers.get('Origin');
  return new Headers({
    ...(o && ORIGINS.includes(o) ? { 'Access-Control-Allow-Origin': o } : {}),
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    ...extra,
  });
}

/** @param {string} salt @param {string} text */
async function hash(salt, text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + text));
  return [...new Uint8Array(d).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The network an address belongs to: an IPv4 address as it is (also written as IPv6, ::ffff:a.b.c.d), an IPv6 address
 * as its /64 (the part a provider gives one home or phone; the rest the host picks and rotates).
 * @param {string} ip
 */
export function networkOf(ip) {
  const s = String(ip || '').trim().toLowerCase();
  if (!s.includes(':')) return s;
  const v4 = s.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1];
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? null : (tail ? tail.split(':') : []);
  const groups = t === null ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return groups.slice(0, 4).map((g) => (parseInt(g, 16) || 0).toString(16)).join(':') + '::/64';
}

/**
 * @param {Request} req
 * @param {{DB: any, SALT: string}} env
 * @param {number} [now] tests only
 */
export async function handle(req, env, now = Date.now()) {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: headers(req, {
      'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }) });
  }
  if (url.pathname === '/v1/tallies' && req.method === 'GET') return tallies(req, env, now);
  if (url.pathname !== '/v1/vote') return new Response(null, { status: 404, headers: headers(req) });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: headers(req, { Allow: 'POST, OPTIONS' }) });

  const len = Number(req.headers.get('Content-Length'));
  if (Number.isFinite(len) && len > MAX_BODY_BYTES) {
    return new Response(null, { status: 413, headers: headers(req) });
  }
  let t = '';
  if (req.body) {
    const reader = req.body.getReader();
    const dec = new TextDecoder();
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel().catch(() => {});
        return new Response(null, { status: 413, headers: headers(req) });
      }
      t += dec.decode(value, { stream: true });
    }
    t += dec.decode();
  }
  const iph = await hash(env.SALT, networkOf(req.headers.get('CF-Connecting-IP') || ''));
  const hour = Math.floor(now / 3600e3);
  const used = await env.DB.prepare(
    'INSERT INTO rate (iph, hour, n) VALUES (?1, ?2, 1) ON CONFLICT (iph, hour) DO UPDATE SET n = n + 1 RETURNING n',
  ).bind(iph, hour).first();
  if (used && used.n > RATE_PER_HOUR) {
    return new Response(null, { status: 429, headers: headers(req, { 'Retry-After': '3600' }) });
  }
  let b;
  try { b = JSON.parse(t); } catch { return new Response(null, { status: 400, headers: headers(req) }); }
  let at = Number(b && b.at);
  if (!b || !INSTALL.test(b.install) || !SONG.test(b.song) || (b.v !== 1 && b.v !== 0)
      || !Number.isFinite(at) || at < now - MAX_AGE_MS) {
    return new Response(null, { status: 400, headers: headers(req) });
  }
  // a phone whose clock runs ahead still counts: its vote takes the server's time (the outbox sends only each
  // song's latest state, so this cannot reorder one install's votes)
  if (at > now) at = now;
  // Newer than what this install already said about this song, or nothing changes (idempotent, order-proof). A like
  // counts unless it arrives more than LATE_MS after the time it claims, or NETWORK_LIKES other installs' likes of the
  // song from this network in the last 30 days (server time, so both sides of the claim) already do: then it is kept
  // uncounted, and theirs stand (no write here ever un-counts another install's row).
  await env.DB.prepare(
    `INSERT INTO votes (install, song, v, at, iph, trh, counted) VALUES (?1, ?2, ?3, ?4, ?5, NULL,
       CASE WHEN ?3 = 1 AND (?4 < ?8 OR (SELECT COUNT(*) FROM votes o WHERE o.song = ?2 AND o.install != ?1 AND o.iph = ?5
         AND o.v = 1 AND o.counted = 1 AND o.at > ?6) >= ?7) THEN 0 ELSE 1 END)
     ON CONFLICT (install, song) DO UPDATE SET v = ?3, at = ?4, iph = ?5, trh = NULL, counted = excluded.counted
       WHERE excluded.at > votes.at`,
  ).bind(b.install, b.song, b.v, at, iph, now - WINDOW_MS, NETWORK_LIKES, now - LATE_MS).run();
  return new Response(null, { status: 204, headers: headers(req) });
}

/** @param {Request} req @param {{DB: any}} env @param {number} now */
async function tallies(req, env, now) {
  const { results } = await env.DB.prepare(
    `SELECT song, SUM(v = 1 AND counted = 1) AS liked, SUM(v = 1 AND counted = 1 AND at > ?1) AS recent
     FROM votes GROUP BY song HAVING liked > 0`,
  ).bind(now - WINDOW_MS).all();
  /** @type {Record<string, [number, number]>} */
  const songs = {};
  for (const r of results) songs[r.song] = [r.liked, r.recent];
  return new Response(JSON.stringify({ generated: new Date(now).toISOString(), songs }), {
    headers: headers(req, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' }),
  });
}

/**
 * Daily: forget the hashes after 30 days, a clear after 90 and the rate rows after 2. A clear (v 0) only has to
 * outlast the votes it must beat, and the Worker refuses any vote older than MAX_AGE_MS, so a clear past that age
 * guards nothing and goes (privacy-egress-n3: every like taken back was kept for good).
 * @param {{DB: any}} env @param {number} [now]
 */
export async function sweep(env, now = Date.now()) {
  await env.DB.prepare('UPDATE votes SET iph = NULL, trh = NULL WHERE at < ?1 AND iph IS NOT NULL').bind(now - WINDOW_MS).run();
  await env.DB.prepare('DELETE FROM votes WHERE v = 0 AND at < ?1').bind(now - MAX_AGE_MS).run();
  await env.DB.prepare('DELETE FROM rate WHERE hour < ?1').bind(Math.floor(now / 3600e3) - 48).run();
}

export default {
  /** @param {Request} req @param {any} env */
  fetch: (req, env) => handle(req, env),
  /** @param {any} _event @param {any} env @param {any} ctx */
  scheduled: (_event, env, ctx) => ctx.waitUntil(sweep(env)),
};
