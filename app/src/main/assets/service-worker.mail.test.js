// @ts-nocheck
/* The service worker's half of Send feedback (ov3-mail): the sync 'mail' sends what waits in 'votreader-mail' with the
   app closed, and takes out only what arrived. fake-indexeddb is scoped to this file. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';

const SW_SRC = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'service-worker.js'), 'utf8');
const jsdoms = { Blob: globalThis.Blob, File: globalThis.File, FormData: globalThis.FormData };
beforeAll(async () => {
  Object.assign(globalThis, { Blob: NodeBlob, File: NodeFile });
  globalThis.FormData = (await new Response('a=1', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).formData()).constructor;
});
afterAll(() => { Object.assign(globalThis, jsdoms); });

/** Boots the worker with an answer for each message by its words; a throw is no network. */
function sync(answerTo, posted = []) {
  const handlers = {};
  const self = { addEventListener: (t, fn) => { (handlers[t] = handlers[t] || []).push(fn); }, location: { origin: 'https://app.test' }, clients: {} };
  const fetchImpl = async (url, init) => { const m = JSON.parse(init.body.get('m')); posted.push([url, m, init.body.getAll('p').length]); return { status: answerTo(m.words) }; };
  new Function('self', 'caches', 'fetch', 'console', SW_SRC)(self, { open: async () => ({ put: async () => {}, match: async () => undefined }) }, fetchImpl, { log() {}, warn() {}, error() {} });
  const waits = [];
  handlers.sync.forEach((fn) => fn({ tag: 'mail', waitUntil: (p) => waits.push(p) }));
  return Promise.all(waits);
}
const open = (make) => new Promise((ok, no) => {
  const r = make ? indexedDB.open('votreader-mail', 1) : indexedDB.open('votreader-mail');
  r.onupgradeneeded = () => { if (make) r.result.createObjectStore('box'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const put = async (...items) => { const db = await open(true); await new Promise((ok) => { const tx = db.transaction('box', 'readwrite'); items.forEach((i) => tx.objectStore('box').put(i, 'out:' + i.id)); tx.objectStore('box').put({ words: 'half a tho' }, 'draft'); tx.oncomplete = ok; }); db.close(); };
const keys = async () => { const db = await open(); const k = await new Promise((ok) => { const q = db.transaction('box').objectStore('box').getAllKeys(); q.onsuccess = () => ok(q.result); }); db.close(); return k; };
const item = (id, at, more) => ({ id, words: id, helps: [['Version', 'v1']], answer: '', pics: [], at, state: 'waiting', ...more });

beforeEach(() => new Promise((ok) => { const r = indexedDB.deleteDatabase('votreader-mail'); r.onsuccess = r.onerror = r.onblocked = ok; }));

describe('Background Sync sends the messages that wait (ov3-mail)', () => {
  it('oldest first, pictures too, and leaves the draft alone', async () => {
    const posted = [];
    await put(item('b', 2), item('a', 1, { pics: [new NodeBlob(['x'], { type: 'image/jpeg' })] }));
    await sync(() => 204, posted);
    expect(posted).toEqual([
      ['https://mail.votreader.workers.dev/v1/message', { id: 'a', words: 'a', helps: [['Version', 'v1']], answer: '' }, 1],
      ['https://mail.votreader.workers.dev/v1/message', { id: 'b', words: 'b', helps: [['Version', 'v1']], answer: '' }, 0],
    ]);
    expect(await keys()).toEqual(['draft']);
  });

  it('no network, or too many at once: it stays and the sync rejects, so the browser asks again', async () => {
    await put(item('a', 1));
    await expect(sync(() => { throw new TypeError('Failed to fetch'); })).rejects.toThrow();
    await expect(sync(() => 429)).rejects.toThrow();
    expect(await keys()).toEqual(['draft', 'out:a']);
  });

  it('closed or refused: it stays for the page to tell, and the next one still goes', async () => {
    const posted = [];
    await put(item('a', 1), item('b', 2), item('c', 3, { state: 'refused' }));
    await sync((w) => (w === 'a' ? 410 : 204), posted);
    expect(posted.map((p) => p[1].id)).toEqual(['a', 'b']);
    expect(await keys()).toEqual(['draft', 'out:a', 'out:c']);
  });

  it('makes no database where nobody wrote', async () => {
    const posted = [];
    await sync(() => 204, posted);
    expect(posted).toEqual([]);
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain('votreader-mail');
  });
});
