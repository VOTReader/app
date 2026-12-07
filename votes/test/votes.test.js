import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { handle, sweep, networkOf, ORIGINS, RATE_PER_HOUR, WINDOW_MS, MAX_AGE_MS } from '../src/index.js';
import { webcrypto } from 'node:crypto';
import { ReadableStream, CountQueuingStrategy } from 'node:stream/web';

// the Worker runtime has Web Crypto; the hook's vmThreads pool (test:hook) does not
if (!globalThis.crypto || !globalThis.crypto.subtle) {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
}

/** The slice of the D1 API the Worker uses, over node:sqlite. */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(join(process.cwd(), 'votes', 'schema.sql'), 'utf8'));
  const prep = (sql) => ({
    bind: (...a) => {
      const s = db.prepare(sql.replace(/\?(\d+)/g, (_, n) => `?${n}`));
      return {
        first: async () => s.get(...a) ?? null,
        all: async () => ({ results: s.all(...a) }),
        run: async () => { const r = s.run(...a); return { meta: { changes: Number(r.changes) } }; },
      };
    },
  });
  return { prepare: prep, raw: db };
}

const BASE = 'https://votes.votreader.workers.dev';
const NOW = Date.UTC(2026, 9, 23, 12);
const SONG = 'a1b2c3d4e5f6';
const PHONE = { w: 412, h: 915, dpr: 2.625, tz: 'America/Denver' };
let env;

const vote = (body, ip = '1.2.3.4', now = NOW) => handle(new Request(BASE + '/v1/vote', {
  method: 'POST', body: JSON.stringify(body),
  headers: { 'Content-Type': 'application/json', Origin: ORIGINS[0], 'CF-Connecting-IP': ip },
}), env, now);
const tallies = async (now = NOW) => (await (await handle(new Request(BASE + '/v1/tallies'), env, now)).json()).songs;
const like = (install, at = NOW, extra = {}) => vote({ install, song: SONG, v: 1, at, traits: PHONE, ...extra });

describe('song votes (sync sy4)', () => {
  beforeEach(() => { env = { DB: d1(), SALT: 'test-salt' }; });

  it('a like counts, and a clear takes it back', async () => {
    expect((await like('install-aaaaaaaaaaaa')).status).toBe(204);
    expect(await tallies()).toEqual({ [SONG]: [1, 1] });
    await vote({ install: 'install-aaaaaaaaaaaa', song: SONG, v: 0, at: NOW + 1000 }, '1.2.3.4', NOW + 1000);
    expect(await tallies()).toEqual({});
  });

  it('a retry or an older vote arriving late changes nothing', async () => {
    await like('install-aaaaaaaaaaaa', NOW);
    await like('install-aaaaaaaaaaaa', NOW);                      // the outbox resent it
    await vote({ install: 'install-aaaaaaaaaaaa', song: SONG, v: 0, at: NOW - 5000 });  // an older clear, late
    expect(await tallies()).toEqual({ [SONG]: [1, 1] });
  });

  it('two people on two networks count twice', async () => {
    await like('install-aaaaaaaaaaaa');
    await vote({ install: 'install-bbbbbbbbbbbb', song: SONG, v: 1, at: NOW + 1, traits: PHONE }, '5.6.7.8');
    expect((await tallies())[SONG][0]).toBe(2);
  });

  it('the same phone reinstalled counts once, whichever like arrives first', async () => {
    await like('install-aaaaaaaaaaaa', NOW);
    await like('install-bbbbbbbbbbbb', NOW + 60_000);
    expect((await tallies())[SONG][0]).toBe(1);
    env = { DB: d1(), SALT: 'test-salt' };
    await like('install-bbbbbbbbbbbb', NOW + 60_000);              // the newer like lands first
    await like('install-aaaaaaaaaaaa', NOW);                       // the older one late
    expect((await tallies())[SONG][0]).toBe(1);
  });

  it('a like that waited in an outbox up to a week counts; one that waited longer is kept, uncounted', async () => {
    // lw-data-24b (review MED 3): a like may claim any time in the last 90 days, and the network's one like was judged
    // by that claim: likes backdated 30 days apart from one network each counted. Only a week's wait counts now.
    await like('install-aaaaaaaaaaaa', NOW - 6 * 86400e3);
    expect(await tallies()).toEqual({ [SONG]: [1, 1] });
    await vote({ install: 'install-bbbbbbbbbbbb', song: SONG, v: 1, at: NOW - WINDOW_MS - 1, traits: PHONE }, '5.6.7.8');
    expect(await tallies()).toEqual({ [SONG]: [1, 1] });
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM votes').get().n).toBe(2);   // kept all the same
  });

  it('refuses a malformed vote and never accepts a thumbs-down', async () => {
    for (const bad of [{ install: 'x', song: SONG, v: 1, at: NOW }, { install: 'install-aaaaaaaaaaaa', song: 'nope', v: 1, at: NOW },
      { install: 'install-aaaaaaaaaaaa', song: SONG, v: -1, at: NOW }]) {
      expect((await vote(bad)).status).toBe(400);
    }
    expect(await tallies()).toEqual({});
  });

  it('a phone whose clock runs fast still counts, at the server time', async () => {
    expect((await like('install-aaaaaaaaaaaa', NOW + 3600e3)).status).toBe(204);
    expect(await tallies()).toEqual({ [SONG]: [1, 1] });
    expect(env.DB.raw.prepare('SELECT at FROM votes').get().at).toBe(NOW);
  });

  it('rate-limits one address', async () => {
    for (let i = 0; i < RATE_PER_HOUR; i++) await vote({ install: 'install-aaaaaaaaaaaa', song: SONG, v: i % 2, at: NOW + i });
    expect((await vote({ install: 'install-aaaaaaaaaaaa', song: SONG, v: 1, at: NOW + 999 })).status).toBe(429);
    expect((await vote({ install: 'install-cccccccccccc', song: SONG, v: 1, at: NOW }, '5.6.7.8')).status).toBe(204);
  });

  it('keeps no raw address, and forgets the hashes after 30 days', async () => {
    await like('install-aaaaaaaaaaaa', NOW);
    const row = env.DB.raw.prepare('SELECT * FROM votes').get();
    expect(JSON.stringify(row)).not.toContain('1.2.3.4');
    await sweep(env, NOW + WINDOW_MS + 1);
    const after = env.DB.raw.prepare('SELECT iph, trh FROM votes').get();
    expect(after).toEqual({ iph: null, trh: null });
  });

  it('answers CORS for the reader only', async () => {
    const r = await vote({ install: 'install-aaaaaaaaaaaa', song: SONG, v: 1, at: NOW });
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGINS[0]);
    const other = await handle(new Request(BASE + '/v1/tallies', { headers: { Origin: 'https://evil.example' } }), env, NOW);
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('a network is an IPv4 address, or the /64 of an IPv6 one', () => {
    expect(networkOf('1.2.3.4')).toBe('1.2.3.4');
    expect(networkOf('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(networkOf('2001:db8:1:2::a')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('::1')).toBe('0:0:0:0::/64');
    expect(networkOf('')).toBe('');
  });

  // lw-data-7 (audit privacy-egress-n3): a clear (v 0) was kept for good, a record of every like taken back. Past
  // MAX_AGE_MS it can go: the Worker refuses any vote older than that, so no late vote can need it to lose.
  it('the daily sweep forgets a clear older than 90 days, and keeps newer clears and every like', async () => {
    const A = 'install-aaaaaaaaaaaa', B = 'install-bbbbbbbbbbbb', C = 'install-cccccccccccc';
    await like(A, NOW);
    await vote({ install: A, song: SONG, v: 0, at: NOW + 1000 }, '1.2.3.4', NOW + 1000);        // A's clear, old by the sweep
    await vote({ install: B, song: SONG, v: 0, at: NOW + 5000 }, '5.6.7.8', NOW + 5000);
    await like(C, NOW + 2000);
    const later = NOW + MAX_AGE_MS + 2000;
    await vote({ install: B, song: SONG, v: 0, at: later - 1000 }, '5.6.7.8', later - 1000);       // B's clear, recent
    await sweep(env, later);
    const rows = env.DB.raw.prepare('SELECT install, v FROM votes ORDER BY install').all();
    expect(rows).toEqual([{ install: B, v: 0 }, { install: C, v: 1 }]);
    expect(await tallies(later)).toEqual({ [SONG]: [1, 0] });
  });

  it('after the sweep, a vote old enough to have lost to the forgotten clear is still refused', async () => {
    const A = 'install-aaaaaaaaaaaa';
    await like(A, NOW);
    await vote({ install: A, song: SONG, v: 0, at: NOW + 1000 }, '1.2.3.4', NOW + 1000);
    const later = NOW + MAX_AGE_MS + 2000;
    await sweep(env, later);
    expect((await vote({ install: A, song: SONG, v: 1, at: NOW }, '1.2.3.4', later)).status).toBe(400);
    expect(await tallies(later)).toEqual({});
  });

});

// lw-data-24.10 (security review MED 1 + LOW 2): one client could stuff likes. Traits are free client fields (any new
// `w` made a "different phone"), an install id is any string, and an IPv6 host rotates through its /64 (each address
// its own rate limit). And a like from a shared network un-counted the like of another person on it.
describe('song votes: one like per song per network', () => {
  beforeEach(() => { env = { DB: d1(), SALT: 'test-salt' }; });
  const A = 'install-aaaaaaaaaaaa', B = 'install-bbbbbbbbbbbb', C = 'install-cccccccccccc';
  const counted = () => Object.fromEntries(env.DB.raw.prepare('SELECT install, counted FROM votes ORDER BY install').all().map((r) => [r.install, r.counted]));

  it('new installs with made-up traits on one address count once', async () => {
    for (let i = 0; i < 20; i++) {
      await vote({ install: 'install-stuff' + String(i).padStart(8, '0'), song: SONG, v: 1, at: NOW + i, traits: { ...PHONE, w: 300 + i } });
    }
    expect((await tallies())[SONG][0]).toBe(1);
  });

  it('addresses in one IPv6 /64 are one network: one like, one rate limit', async () => {
    await vote({ install: A, song: SONG, v: 1, at: NOW, traits: PHONE }, '2001:db8:1:2::a');
    await vote({ install: B, song: SONG, v: 1, at: NOW + 1, traits: { ...PHONE, w: 360 } }, '2001:db8:1:2:ffff:1:2:3');
    expect((await tallies())[SONG][0]).toBe(1);
    await vote({ install: C, song: SONG, v: 1, at: NOW + 2, traits: PHONE }, '2001:db8:1:3::a');   // the next /64
    expect((await tallies())[SONG][0]).toBe(2);
    for (let i = 0; i < RATE_PER_HOUR; i++) await vote({ install: A, song: SONG, v: i % 2, at: NOW + 10 + i }, '2001:db8:9:9::' + (i + 1).toString(16));
    expect((await vote({ install: A, song: SONG, v: 1, at: NOW + 999 }, '2001:0db8:0009:0009:0:0:0:ffff')).status).toBe(429);
  });

  it('an IPv4 address written as IPv6 is the same address', async () => {
    await like(A);
    await vote({ install: B, song: SONG, v: 1, at: NOW + 1, traits: PHONE }, '::ffff:1.2.3.4');
    expect((await tallies())[SONG][0]).toBe(1);
  });

  it('a like from a shared network never takes back the like that counts: the newer one is kept uncounted', async () => {
    await like(A, NOW);
    await like(B, NOW + 60_000);
    expect(counted()).toEqual({ [A]: 1, [B]: 0 });
    env = { DB: d1(), SALT: 'test-salt' };
    await like(B, NOW + 60_000);          // the newer like lands first
    await like(A, NOW);                   // the older one late
    expect(counted()).toEqual({ [A]: 0, [B]: 1 });
    expect((await tallies())[SONG][0]).toBe(1);
  });

  it('once the counted like is cleared, the next like from that network counts', async () => {
    await like(A, NOW);
    await vote({ install: A, song: SONG, v: 0, at: NOW + 1000 }, '1.2.3.4', NOW + 1000);
    await vote({ install: B, song: SONG, v: 1, at: NOW + 2000, traits: PHONE }, '1.2.3.4', NOW + 2000);
    expect((await tallies(NOW + 2000))[SONG][0]).toBe(1);
  });

  it('an uncounted like does not hold the place: after the counted one is cleared a new like counts', async () => {
    await like(A, NOW);
    await like(B, NOW + 500);              // uncounted
    await vote({ install: A, song: SONG, v: 0, at: NOW + 1000 }, '1.2.3.4', NOW + 1000);
    await vote({ install: C, song: SONG, v: 1, at: NOW + 2000, traits: PHONE }, '1.2.3.4', NOW + 2000);
    expect((await tallies(NOW + 2000))[SONG][0]).toBe(1);
  });

  it('a newer like from the install whose like counts keeps counting', async () => {
    await like(A, NOW);
    await vote({ install: A, song: SONG, v: 1, at: NOW + 5000, traits: PHONE }, '1.2.3.4', NOW + 5000);
    expect((await tallies(NOW + 5000))[SONG][0]).toBe(1);
  });

  it('a like 30 days after the one that counts counts again', async () => {
    await like(A, NOW);
    const later = NOW + WINDOW_MS + 1000;
    await vote({ install: B, song: SONG, v: 1, at: later, traits: PHONE }, '1.2.3.4', later);
    expect((await tallies(later))[SONG][0]).toBe(2);
  });

  it('one install liking again after its own clear still counts', async () => {
    await like(A, NOW);
    await vote({ install: A, song: SONG, v: 0, at: NOW + 1000 }, '1.2.3.4', NOW + 1000);
    await vote({ install: A, song: SONG, v: 1, at: NOW + 2000, traits: PHONE }, '1.2.3.4', NOW + 2000);
    expect((await tallies(NOW + 2000))[SONG][0]).toBe(1);
  });

  it('likes backdated a month apart from one network count once, not three times', async () => {
    const DAY = 86400e3;
    await like(A, NOW - 89 * DAY);
    await like(B, NOW - 59 * DAY);
    await like(C, NOW - 29 * DAY);
    expect((await tallies())[SONG]).toBeUndefined();   // none was made in the last week: none counts
    await like('install-dddddddddddd', NOW - 6 * DAY);
    expect((await tallies())[SONG][0]).toBe(1);
  });

  it('whatever time its likes claim, the next counted like of a network comes no sooner than 23 days after the last', async () => {
    const DAY = 86400e3;
    /** @type {number[]} */
    const days = [];
    for (let d = 0; d <= 40; d++) {
      const now = NOW + d * DAY;
      const id = 'install-day' + String(d).padStart(9, '0');
      await sweep(env, now);
      // a new install each day, claiming 29 days back (its hash goes soonest) or a week back (the most that counts)
      await vote({ install: id, song: SONG, v: 1, at: d % 2 ? now - 7 * DAY + 1000 : now - 29 * DAY, traits: PHONE }, '1.2.3.4', now);
      if (counted()[id] === 1) days.push(d);
    }
    expect(days.length).toBeGreaterThan(0);
    for (let i = 1; i < days.length; i++) expect(days[i] - days[i - 1]).toBeGreaterThanOrEqual(23);
  });

  it('a missed daily sweep changes nothing: 24 days after the like that counts, one sent a week late counts', async () => {
    const DAY = 86400e3;
    await like(A, NOW - 7 * DAY + 1000);                       // counted, arrived at NOW
    const later = NOW + 24 * DAY;
    await vote({ install: B, song: SONG, v: 1, at: later - 7 * DAY + 1000, traits: PHONE }, '1.2.3.4', later);
    expect(counted()).toEqual({ [A]: 1, [B]: 1 });
  });

  it('stores no trait hash: the traits decide nothing', async () => {
    await like(A, NOW);
    expect(env.DB.raw.prepare('SELECT trh FROM votes').get().trh).toBeNull();
  });
});

describe('body size and rate order', () => {
  beforeEach(() => { env = { DB: d1(), SALT: 'test-salt' }; });
  const rawVote = (rawBody, extraHeaders = {}, ip = '1.2.3.4', now = NOW) => handle(new Request(BASE + '/v1/vote', {
    method: 'POST', body: rawBody,
    headers: { 'Content-Type': 'application/json', Origin: ORIGINS[0], 'CF-Connecting-IP': ip, ...extraHeaders },
  }), env, now);

  it('refuses a body over 4096 bytes with 413 and writes no votes row and no rate row', async () => {
    const big = JSON.stringify({ install: 'install-aaaaaaaaaaaa', song: SONG, v: 1, at: NOW, pad: 'x'.repeat(4097) });
    expect((await rawVote(big)).status).toBe(413);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM votes').get().n).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM rate').get().n).toBe(0);
  });

  it('refuses a body over 4096 bytes even when Content-Length lies and says 20', async () => {
    const big = JSON.stringify({ install: 'install-aaaaaaaaaaaa', song: SONG, v: 1, at: NOW, pad: 'x'.repeat(4097) });
    expect((await rawVote(big, { 'Content-Length': '20' })).status).toBe(413);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM votes').get().n).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM rate').get().n).toBe(0);
  });

  it('rate-limits before parsing JSON: a non-JSON body from an over-limit network gets 429, not 400', async () => {
    for (let i = 0; i < RATE_PER_HOUR; i++) {
      await vote({ install: 'install-aaaaaaaaaaaa', song: SONG, v: i % 2, at: NOW + i });
    }
    expect((await rawVote('not valid json {')).status).toBe(429);
  });

  it('refuses Content-Length over MAX_BODY_BYTES with 413 without reading the body stream', async () => {
    let pulls = 0;
    const body = new ReadableStream({
      pull(controller) {
        pulls++;
        controller.enqueue(new TextEncoder().encode('{"install":"install-aaaaaaaaaaaa"}'));
        controller.close();
      },
    }, new CountQueuingStrategy({ highWaterMark: 0 }));
    const res = await handle(new Request(BASE + '/v1/vote', {
      method: 'POST', body, duplex: 'half',
      headers: { 'Content-Type': 'application/json', Origin: ORIGINS[0], 'CF-Connecting-IP': '1.2.3.4', 'Content-Length': '5000' },
    }), env, NOW);
    expect(res.status).toBe(413);
    expect(pulls).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM votes').get().n).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM rate').get().n).toBe(0);
  });

  it('caps a chunked stream with no Content-Length while reading and stops pulling past MAX_BODY_BYTES', async () => {
    let pulls = 0;
    const enc = new TextEncoder();
    const chunks = [
      enc.encode('{"install":"install-aaaaaaaaaaaa","song":"' + SONG + '","v":1,"at":' + NOW + ',"pad":"'),
      enc.encode('x'.repeat(2048)),
      enc.encode('y'.repeat(2048)),
      enc.encode('z'.repeat(2048) + '"}'),
    ];
    const body = new ReadableStream({
      pull(controller) {
        const next = chunks[pulls++];
        if (next) controller.enqueue(next);
        else controller.close();
      },
    }, new CountQueuingStrategy({ highWaterMark: 0 }));
    const res = await handle(new Request(BASE + '/v1/vote', {
      method: 'POST', body, duplex: 'half',
      headers: { 'Content-Type': 'application/json', Origin: ORIGINS[0], 'CF-Connecting-IP': '1.2.3.4' },
    }), env, NOW);
    expect(res.status).toBe(413);
    expect(pulls).toBeLessThan(4);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM votes').get().n).toBe(0);
    expect(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM rate').get().n).toBe(0);
  });
});
