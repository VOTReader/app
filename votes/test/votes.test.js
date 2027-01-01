// @vitest-environment node
/* The song votes' Worker: a like counts once for a person, one network cannot stuff a song, and nothing that names a phone is kept. */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { webcrypto } from 'node:crypto';
import { ReadableStream, CountQueuingStrategy } from 'node:stream/web';
import { handle, sweep, networkOf, ORIGINS, RATE_PER_HOUR, WINDOW_MS, MAX_AGE_MS } from '../src/index.js';

// the Worker runtime has Web Crypto; the quick vmThreads pool has not
if (!globalThis.crypto || !globalThis.crypto.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });

/** The slice of the D1 API the Worker uses, over node:sqlite. */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(join(process.cwd(), 'votes', 'schema.sql'), 'utf8'));
  const prepare = (sql) => ({
    bind: (...a) => {
      const s = db.prepare(sql);
      return { first: async () => s.get(...a) ?? null, all: async () => ({ results: s.all(...a) }), run: async () => ({ meta: { changes: Number(s.run(...a).changes) } }) };
    },
  });
  return { prepare, raw: db };
}

const BASE = 'https://votes.votreader.workers.dev', NOW = Date.UTC(2026, 9, 23, 12), DAY = 86400e3;
const SONG = 'a1b2c3d4e5f6', A = 'install-aaaaaaaaaaaa', B = 'install-bbbbbbbbbbbb', C = 'install-cccccccccccc';
const HOME = '1.2.3.4', ELSEWHERE = '5.6.7.8';
let env;
beforeEach(() => { env = { DB: d1(), SALT: 'test-salt' }; });

const post = (body, ip = HOME, now = NOW, more = {}) => handle(new Request(BASE + '/v1/vote', {
  method: 'POST', body, headers: { 'Content-Type': 'application/json', Origin: ORIGINS[0], 'CF-Connecting-IP': ip, ...(more.headers || {}) }, ...(more.init || {}),
}), env, now);
/** One vote, made at `at` and arriving at `now`. */
const vote = (install, v, at = NOW, ip = HOME, now = at, traits = { w: 412 }) => post(JSON.stringify({ install, song: SONG, v, at, traits }), ip, now);
const likes = async (now = NOW) => ((await (await handle(new Request(BASE + '/v1/tallies'), env, now)).json()).songs[SONG] || [0])[0];
const rows = (sql) => env.DB.raw.prepare(sql).all();
const counted = () => Object.fromEntries(rows('SELECT install, counted FROM votes').map((r) => [r.install, r.counted]));

describe('a like', () => {
  it('counts, for each person on his own network, and a clear takes it back', async () => {
    expect((await vote(A, 1)).status).toBe(204);
    await vote(B, 1, NOW + 1, ELSEWHERE);
    expect(await likes()).toBe(2);
    await vote(A, 0, NOW + 1000);
    expect(await likes()).toBe(1);
  });
  it('sent twice, or an older vote that comes late, changes nothing', async () => {
    await vote(A, 1);
    await vote(A, 1);
    await vote(A, 0, NOW - 5000, HOME, NOW);
    expect(await likes()).toBe(1);
  });
  it('that waited on a phone up to a week counts; one that waited longer is kept, uncounted; a clock that runs fast is set right', async () => {
    await vote(A, 1, NOW - 6 * DAY, HOME, NOW);
    await vote(B, 1, NOW - WINDOW_MS - 1, ELSEWHERE, NOW);
    expect([await likes(), counted()]).toEqual([1, { [A]: 1, [B]: 0 }]);
    await vote(C, 1, NOW + 3600e3, '9.9.9.9', NOW);
    expect([await likes(), rows("SELECT at FROM votes WHERE install = '" + C + "'")]).toEqual([2, [{ at: NOW }]]);
  });
});

describe('one like a song from a network', () => {
  it('however many installs it makes up; the one that counts stays, and its place is free once it is cleared', async () => {
    for (let i = 0; i < 5; i++) await vote('install-stuff0000000' + i, 1, NOW + i, HOME, NOW + i, { w: 300 + i });
    await vote(A, 1, NOW - 60_000, HOME, NOW + 9);   // made earlier, come late
    expect([await likes(), counted()['install-stuff00000000']]).toEqual([1, 1]);
    await vote('install-stuff00000000', 0, NOW + 1000);
    expect(await likes()).toBe(0);
    await vote(B, 1, NOW + 2000);
    expect([await likes(), counted()[B]]).toEqual([1, 1]);
  });
  it('a network is an IPv4 address, or the /64 of an IPv6 one', () => {
    for (const [ip, net] of [[HOME, HOME], ['::ffff:1.2.3.4', HOME], ['2001:db8:1:2::a', '2001:db8:1:2::/64'], ['2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
      ['2001:db8::1', '2001:db8:0:0::/64'], ['::1', '0:0:0:0::/64'], ['', '']]) expect(networkOf(ip), ip).toBe(net);
  });
  it('whatever time its likes claim, the next that counts comes no sooner than 23 days after the last', async () => {
    /** @type {number[]} */ const days = [];
    for (let d = 0; d <= 40; d++) {
      const now = NOW + d * DAY, id = 'install-day' + String(d).padStart(9, '0');
      await sweep(env, now);
      // a new install each day, claiming 29 days back (its hash goes soonest) or a week back (the most that counts)
      await vote(id, 1, d % 2 ? now - 7 * DAY + 1000 : now - 29 * DAY, HOME, now);
      if (counted()[id] === 1) days.push(d);
    }
    expect(days.length).toBeGreaterThan(1);
    for (let i = 1; i < days.length; i++) expect(days[i] - days[i - 1]).toBeGreaterThanOrEqual(23);
  });
});

describe('what it keeps and what it refuses', () => {
  it('no address and nothing of the phone; the hash goes after 30 days, a clear after 90, a like stays', async () => {
    await vote(A, 1);
    const [row] = rows('SELECT * FROM votes');
    expect([JSON.stringify(row).includes(HOME), row.trh]).toEqual([false, null]);
    await sweep(env, NOW + WINDOW_MS + 1);
    expect(rows('SELECT iph FROM votes')).toEqual([{ iph: null }]);
    await vote(B, 0, NOW + 1000, ELSEWHERE);
    const later = NOW + MAX_AGE_MS + 2000;
    await vote(C, 0, later - 1000, ELSEWHERE);
    await sweep(env, later);
    expect(rows('SELECT install, v FROM votes ORDER BY install')).toEqual([{ install: A, v: 1 }, { install: C, v: 0 }]);
    expect((await vote(B, 1, NOW, ELSEWHERE, later)).status, 'older than the clear it forgot').toBe(400);
  });
  it('a malformed vote, and a thumbs-down', async () => {
    for (const [install, song, v] of [['x', SONG, 1], [A, 'nope', 1], [A, SONG, -1]]) expect((await post(JSON.stringify({ install, song, v, at: NOW }))).status).toBe(400);
    expect(rows('SELECT * FROM votes')).toEqual([]);
  });
  it('more than its share an hour from one network, whatever it sends', async () => {
    await vote(A, 1);
    env.DB.raw.exec('UPDATE rate SET n = ' + RATE_PER_HOUR);
    expect([(await vote(A, 0, NOW + 1)).status, (await post('not valid json {')).status, (await vote(B, 1, NOW, ELSEWHERE)).status]).toEqual([429, 429, 204]);
  });
  it('a body too long, whether it says so or not: no more of it is read and nothing is written', async () => {
    let pulls = 0;
    const endless = () => new ReadableStream({ pull(c) { pulls++; c.enqueue(new TextEncoder().encode('x'.repeat(2048))); } }, new CountQueuingStrategy({ highWaterMark: 0 }));
    expect((await post(endless(), HOME, NOW, { headers: { 'Content-Length': '5000' }, init: { duplex: 'half' } })).status).toBe(413);
    expect(pulls).toBe(0);
    expect((await post(endless(), HOME, NOW, { init: { duplex: 'half' } })).status).toBe(413);
    expect(pulls).toBeLessThan(4);
    expect([rows('SELECT * FROM votes'), rows('SELECT * FROM rate')]).toEqual([[], []]);
  });
  it('another site\'s page', async () => {
    const from = async (Origin) => (await handle(new Request(BASE + '/v1/tallies', { headers: { Origin } }), env, NOW)).headers.get('Access-Control-Allow-Origin');
    expect([await from(ORIGINS[0]), await from('https://evil.example')]).toEqual([ORIGINS[0], null]);
  });
});
