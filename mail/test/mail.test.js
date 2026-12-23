import { ReadableStream } from 'node:stream/web';   // its own: a file run before this one in the same worker may have left jsdom's globals, which have none
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { handle, tellAgain, cleanJpeg, networkOf, letter, plain, Gate, ORIGINS, NETWORK_HOUR, NETWORK_DAY, ALL_HOUR, PINGS_HOUR, MAX_BODY_BYTES } from '../src/mail.js';

// The Worker's forms and files are the runtime's own; jsdom puts its look-alikes in their place, which Node's Request refuses.
const jsdoms = { Blob: globalThis.Blob, File: globalThis.File, FormData: globalThis.FormData };
beforeAll(async () => {
  Object.assign(globalThis, { Blob: NodeBlob, File: NodeFile });
  globalThis.FormData = (await new Response('a=1', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).formData()).constructor;
});
afterAll(() => { Object.assign(globalThis, jsdoms); });

/** The slice of the D1 API the Worker uses, over node:sqlite. */
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(join(process.cwd(), 'mail', 'schema.sql'), 'utf8'));
  const prepare = (sql) => ({
    bind: (...a) => {
      const s = db.prepare(sql);
      return {
        first: async () => s.get(...a) ?? null,
        all: async () => ({ results: s.all(...a) }),
        run: async () => ({ meta: { changes: Number(s.run(...a).changes) } }),
      };
    },
  });
  return { prepare, batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; }, raw: db };
}

const URL_ = 'https://mail.votreader.workers.dev/v1/message';
const NOW = Date.UTC(2026, 11, 23, 12);
const id = (n = 1) => String(n).padStart(22, 'A');
const seg = (m, bytes) => [0xff, m, (bytes.length + 2) >> 8, (bytes.length + 2) & 255, ...bytes];
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const JFIF = seg(0xe0, [...ascii('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const frame = (w, h) => seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]);
const SCAN = [...seg(0xda, [1, 1, 0, 0, 63, 0]), 1, 2, 0xff, 0, 3, 0xff, 0xd0, 4];
const jpeg = ({ extra = [], w = 720, h = 1600, tail = [] } = {}) => new Uint8Array([0xff, 0xd8, ...JFIF, ...extra, ...frame(w, h), ...SCAN, 0xff, 0xd9, ...tail]);
const EXIF = seg(0xe1, ascii('Exif\0\0GPS 40.7608 N 111.8910 W Pixel 9 Pro'));

let env, sent, waits;
const ctx = { waitUntil: (p) => waits.push(p) };
/** The multipart body a browser sends. */
const EDGE = '----WebKitFormBoundary7MA4YWxkTrZu0gW';
const multipart = (m, pics) => {
  const enc = new TextEncoder();
  const parts = [enc.encode('--' + EDGE + '\r\nContent-Disposition: form-data; name="m"\r\n\r\n' + m + '\r\n')];
  for (const p of pics) parts.push(enc.encode('--' + EDGE + '\r\nContent-Disposition: form-data; name="p"; filename="p.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'), p, enc.encode('\r\n'));
  return Buffer.concat([...parts, enc.encode('--' + EDGE + '--\r\n')]);
};
const post = async (m, { pics = [], ip = '1.2.3.4', now = NOW, origin = ORIGINS[0] } = {}) => {
  env.clock(now);
  const body = multipart(typeof m === 'string' ? m : JSON.stringify({ id: id(), words: 'The page jumps.', helps: [], answer: '', ...m }), pics);
  const res = await handle(new Request(URL_, { method: 'POST', body, headers: { Origin: origin, 'CF-Connecting-IP': ip, 'Content-Type': 'multipart/form-data; boundary=' + EDGE } }), env, ctx, now);
  await Promise.all(waits.splice(0));
  return res;
};
const rows = () => env.DB.raw.prepare('SELECT * FROM messages ORDER BY at').all();
const discord = async (i) => { const f = sent[i]; return { ...JSON.parse(f.get('payload_json')), files: [...f.entries()].filter(([k]) => k !== 'payload_json').map(([, v]) => v) }; };

beforeEach(() => {
  sent = []; waits = [];
  const gate = new Gate();
  let at = NOW;
  env = { DB: d1(), DISCORD_WEBHOOK: 'https://discord.test/hook', clock: (t) => { at = t; },
    GATE: { idFromName: (n) => n, get: () => ({ fetch: async (_u, o) => new Response(null, { status: gate.allow(o.body, at) ? 204 : 429 }) }) } };
  vi.stubGlobal('fetch', vi.fn(async (_u, o) => { sent.push(o.body); return new Response(null, { status: 204 }); }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('a message', () => {
  it('is kept, and is in his Discord with its pictures and what came with it', async () => {
    const res = await post({ words: 'In letter 3 “recieve” is wrong.', helps: [['Page', 'Volume One, letter 3'], ['App', 'Build abc']], answer: 'a_b@example.com' }, { pics: [jpeg(), jpeg()] });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGINS[0]);
    const [r] = rows();
    expect(r).toMatchObject({ words: 'In letter 3 “recieve” is wrong.', told: 1, answer: 'a_b@example.com' });
    const d = await discord(0);
    expect(d.content).toBe('In letter 3 “recieve” is wrong.\n-# Page: Volume One, letter 3\n-# App: Build abc\n-# Answer to: a\\_b@example.com\n-# mail AAAAAA');
    expect(d.files.map((f) => f.name)).toEqual(['picture-1.jpg', 'picture-2.jpg']);
    expect(d.allowed_mentions).toEqual({ parse: [] });
  });
  it('sent twice (an outbox that never heard back) is one message and one ping', async () => {
    await post({}, { pics: [jpeg()] });
    expect((await post({}, { pics: [jpeg()] })).status).toBe(204);
    expect(rows()).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });
  it('keeps nothing of who wrote: no column, no address anywhere in the database', async () => {
    await post({}, { ip: '203.0.113.77' });
    const cols = env.DB.raw.prepare("SELECT m.name AS t, p.name AS c FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table'").all().map((r) => r.t + '.' + r.c);
    expect(cols.sort()).toEqual(['messages.answer', 'messages.at', 'messages.bytes', 'messages.done', 'messages.helps', 'messages.id', 'messages.note', 'messages.told', 'messages.tries', 'messages.words',
      'pictures.id', 'pictures.jpeg', 'pictures.n', 'setting.k', 'setting.v']);
    expect(JSON.stringify(rows())).not.toContain('203.0.113');
    expect(JSON.stringify(await discord(0))).not.toContain('203.0.113');
  });
  it('that Discord does not take is kept, and goes with the cron', async () => {
    fetch.mockImplementationOnce(async () => new Response(null, { status: 503 }));
    await post({});
    expect(rows()[0]).toMatchObject({ told: 0, tries: 1 });
    await tellAgain(env, NOW + 600e3);
    expect(rows()[0]).toMatchObject({ told: 1, tries: 2 });
    await tellAgain(env, NOW + 1200e3);
    expect(sent).toHaveLength(1);
  });
  it('longer than Discord takes goes whole as a file beside its beginning', async () => {
    await post({ words: 'long * words '.repeat(400) });
    const d = await discord(0);
    expect(d.content.length).toBeLessThanOrEqual(2000);
    expect(d.content).toMatch(/all of it in message\.txt/);
    expect(await d.files[0].text()).toBe('long * words '.repeat(400).trim());
  });
  it('is plain text in Discord: no mention, no bold, no disguised link, no heading', () => {
    expect(plain('# hi\n**b** [x](http://e.vil) <@1> `c`')).toBe('\\# hi\n\\*\\*b\\*\\* \\[x\\](http://e.vil) \\<@1\\> \\`c\\`');
    expect(letter({ id: id(), words: 'x\\'.repeat(3000), helps: JSON.stringify(Array(6).fill(['*'.repeat(40), '*'.repeat(300)])), answer: '' }).content.length).toBeLessThanOrEqual(2000);
  });
});

describe('what is turned away', () => {
  it('a wrong shape: no words and no picture, a bad id, too long, not JSON, five pictures', async () => {
    for (const m of [{ words: '  ' }, { id: 'x' }, { words: 'x'.repeat(6001) }, { words: 5 }, 'nope', 'null']) expect((await post(m)).status).toBe(400);
    expect((await post({}, { ip: '9.9.9.9', pics: Array(5).fill(jpeg()) })).status).toBe(400);
    expect(rows()).toHaveLength(0);
  });
  it('a file that is not a picture, whatever it calls itself', async () => {
    const html = new TextEncoder().encode('<script>alert(1)</script>');
    for (const f of [html, new Uint8Array([0xff, 0xd8, ...html]), jpeg().subarray(0, 40), jpeg({ w: 9000 }), new Uint8Array([0x89, 0x50, 0x4e, 0x47])]) expect((await post({}, { pics: [f] })).status).toBe(415);
  });
  it('a film: stopped while it comes in', async () => {
    let pulled = 0;
    const film = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(256 * 1024)); } });
    const res = await handle(new Request(URL_, { method: 'POST', body: film, duplex: 'half', headers: { 'Content-Type': 'multipart/form-data; boundary=' + EDGE } }), env, ctx, NOW);
    expect(res.status).toBe(413);
    expect(pulled * 256 * 1024).toBeLessThan(MAX_BODY_BYTES + 1024 * 1024);
    expect((await post({}, { pics: [new Uint8Array(1024 * 1024)] })).status).toBe(413);
  });
  it('any other path or method, and no way to read a message back', async () => {
    const ask = async (path, method) => (await handle(new Request('https://mail.votreader.workers.dev' + path, { method }), env, ctx, NOW));
    await post({});
    expect((await ask('/', 'GET')).status).toBe(404);
    const get = await ask('/v1/message', 'GET');
    expect([get.status, await get.text()]).toEqual([405, '']);
    expect((await ask('/v1/message', 'OPTIONS')).status).toBe(204);
  });
  it('a stranger site gets no CORS word', async () => {
    expect((await post({}, { origin: 'https://evil.example' })).headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('everything, once he closes it', async () => {
    env.DB.raw.exec("INSERT INTO setting VALUES ('closed', '1')");
    expect((await post({})).status).toBe(410);
  });
});

describe('a flood', () => {
  it('a thousand from one network: a few are kept, everybody else still gets through', async () => {
    const got = [];
    for (let i = 0; i < 1000; i++) got.push((await post({ id: id(i + 1) })).status);
    expect(got.filter((s) => s === 204)).toHaveLength(NETWORK_HOUR);
    expect(got.filter((s) => s === 429)).toHaveLength(1000 - NETWORK_HOUR);
    expect((await post({ id: id(5000) }, { ip: '5.6.7.8' })).status).toBe(204);
  });
  it('from everywhere: held an hour, and only the first ones make a sound', async () => {
    const got = [];
    for (let i = 0; i < ALL_HOUR + 20; i++) got.push((await post({ id: id(i + 1) }, { ip: '10.0.' + (i >> 8) + '.' + (i & 255) })).status);
    expect(got.filter((s) => s === 204)).toHaveLength(ALL_HOUR);
    const flags = await Promise.all(sent.map(async (_, i) => (await discord(i)).flags));
    expect(flags.filter((f) => f === 4)).toHaveLength(PINGS_HOUR);
    expect((await post({ id: id(999) }, { ip: '10.9.9.9', now: NOW + 3601e3 })).status).toBe(204);
  });
  it('the gate forgets a network after a day', () => {
    const g = new Gate();
    let ok = 0;
    for (let h = 0; h < 24; h++) for (let i = 0; i < 20; i++) if (g.allow('a', NOW + h * 3600e3 + i)) ok++;
    expect(ok).toBe(NETWORK_DAY);
    expect(g.allow('b', NOW + 72 * 3600e3)).toBe(true);
    expect([...g.seen.keys()]).toEqual(['b']);
  });
  it('an IPv6 network is its /64', () => {
    expect(networkOf('2600:1700:abcd:12::1')).toBe(networkOf('2600:1700:ABCD:0012:ffff:1:2:3'));
    expect(networkOf('::ffff:1.2.3.4')).toBe('1.2.3.4');
    expect(networkOf('2600::1')).toBe('2600:0:0:0');
  });
});

describe('a picture', () => {
  it('loses its place, its camera, its notes and whatever hangs on its end', () => {
    const dirty = jpeg({ extra: [...EXIF, ...seg(0xe2, ascii('ICC_PROFILE')), ...seg(0xed, ascii('IPTC')), ...seg(0xfe, ascii('made by me'))], tail: ascii('PK a zip behind the picture') });
    expect(cleanJpeg(dirty)).toEqual(jpeg());
    expect(new TextDecoder('latin1').decode(cleanJpeg(dirty))).not.toMatch(/GPS|Pixel|IPTC|made by|PK/);
  });
});
