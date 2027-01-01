// @ts-nocheck
/* The message to the maker (ov3-mail): nothing typed is lost, a message goes once, and nothing the reader wrote elsewhere
   goes with it. fake-indexeddb is scoped to this file. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { Mailbox, MAIL_DB, MAIL_URL } from './mailbox.js';
import { DiagnosticLog } from './diagnostic-log.js';

// jsdom's Blob does not survive fake-indexeddb's copy, and its FormData refuses Node's (journal-media-store.test.js).
const jsdoms = { Blob: globalThis.Blob, File: globalThis.File, FormData: globalThis.FormData };
beforeAll(async () => {
  Object.assign(globalThis, { Blob: NodeBlob, File: NodeFile });
  globalThis.FormData = (await new Response('a=1', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).formData()).constructor;
});
afterAll(() => { Object.assign(globalThis, jsdoms); });

const dropBox = () => new Promise((ok) => { const r = indexedDB.deleteDatabase(MAIL_DB); r.onsuccess = r.onerror = r.onblocked = ok; });
const boxKeys = () => new Promise((ok) => {
  const r = indexedDB.open(MAIL_DB);
  r.onupgradeneeded = () => r.transaction.abort();
  r.onerror = (e) => { e.preventDefault(); ok(null); };
  r.onsuccess = () => { const q = r.result.transaction('box').objectStore('box').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result); }; };
});
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => globalThis.setImmediate(r)); };
/** The app closed and opened again: memory is gone, the box is not. */
const reopen = async () => { await settle(); Mailbox._reset(); await Mailbox.load(); };

let posts, status;
beforeEach(async () => {
  await settle();   // the last test's writes
  Mailbox._reset();
  await dropBox();
  sessionStorage.clear();
  DiagnosticLog.clear();
  posts = []; status = 204;
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (status === 0) throw new TypeError('Failed to fetch');
    posts.push({ url, init, m: JSON.parse(init.body.get('m')), p: init.body.getAll('p') });
    return { ok: status < 300, status };
  }));
  vi.spyOn(JournalMediaStore, 'compressImage').mockImplementation(async () => ({ blob: new NodeBlob(['drawn again'], { type: 'image/jpeg' }) }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete window.describeTab; });

describe('the draft', () => {
  it('what was typed and added is there when the app opens again', async () => {
    Mailbox.edit({ words: 'The page jumps' });
    expect(await Mailbox.addPictures([new NodeBlob(['from the camera'])])).toBe('');
    await reopen();
    expect(Mailbox.draft().words).toBe('The page jumps');
    expect(Mailbox.pictures()).toHaveLength(1);
  });

  it('words typed before the stored draft was read win over it', async () => {
    Mailbox.edit({ words: 'old' });
    await settle(); Mailbox._reset();
    const loading = Mailbox.load();
    Mailbox.edit({ words: 'new' });
    await loading;
    expect(Mailbox.draft().words).toBe('new');
  });

  it('a browser that keeps nothing is known, and the message still goes', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new Error('no storage here'); });
    Mailbox.edit({ words: 'Private window' });
    await settle();
    expect(Mailbox.keeps()).toBe(false);
    expect((await Mailbox.send([])).state).toBe('sent');
    expect(posts).toHaveLength(1);
  });
});

describe('sending', () => {
  it('sends the words, the lines left on and the drawn picture, nothing else, and leaves nothing behind', async () => {
    await Mailbox.addPictures([new NodeBlob(['Exif GPS 40.76'])]);
    Mailbox.edit({ words: '  One word is wrong. ' });
    const item = await Mailbox.send([['Version', 'v1']]);
    expect(item.state).toBe('sent');
    expect(posts[0].url).toBe(MAIL_URL);
    expect(posts[0].init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer' });
    expect(posts[0].init.headers).toBeUndefined();
    expect([...posts[0].init.body.keys()]).toEqual(['m', 'p']);
    expect(posts[0].m).toEqual({ id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), words: 'One word is wrong.', helps: [['Version', 'v1']], answer: '' });
    expect(await posts[0].p[0].text()).toBe('drawn again');
    expect(Mailbox.draft().words).toBe('');
    await settle();
    expect(await boxKeys()).toEqual(['draft']);
  });

  it('offline it is kept, and goes with the same id after the app was closed', async () => {
    status = 0;
    Mailbox.edit({ words: 'Written on the train' });
    const item = await Mailbox.send([]);
    expect(item.state).toBe('waiting');
    await reopen();
    expect(Mailbox.out().map((m) => m.words)).toEqual(['Written on the train']);
    status = 204;
    await Mailbox.flush();
    expect(posts.map((p) => p.m.id)).toEqual([item.id]);
    await reopen();
    expect(Mailbox.out()).toEqual([]);
  });

  it('one the service worker sent meanwhile is not sent again', async () => {
    status = 0;
    Mailbox.edit({ words: 'Once' });
    const item = await Mailbox.send([]);
    await new Promise((ok) => { const r = indexedDB.open(MAIL_DB); r.onsuccess = () => { const tx = r.result.transaction('box', 'readwrite'); tx.objectStore('box').delete('out:' + item.id); tx.oncomplete = () => { r.result.close(); ok(); }; }; });
    status = 204;
    await Mailbox.flush();
    expect(posts).toEqual([]);
    expect(item.state).toBe('sent');
  });

  it.each([[429, 'waiting'], [507, 'waiting'], [500, 'waiting'], [410, 'closed'], [400, 'refused'], [413, 'refused'], [415, 'refused']])('%i leaves it %s, still in the box', async (code, state) => {
    status = code;
    Mailbox.edit({ words: 'Kept' });
    expect((await Mailbox.send([])).state).toBe(state);
    await reopen();
    expect(Mailbox.out()[0]).toMatchObject({ words: 'Kept', state });
  });

  it('one written while he had it closed goes when he opens it again; a refused one is not tried again', async () => {
    status = 400; Mailbox.edit({ words: 'refused' }); await Mailbox.send([]);
    status = 410; Mailbox.edit({ words: 'closed' }); await Mailbox.send([]);
    posts.length = 0; status = 204;
    await reopen();
    await Mailbox.flush();
    expect(posts.map((p) => p.m.words)).toEqual(['closed']);
  });

  it('taking one back puts it behind what is in the box, pictures and answer too', async () => {
    status = 0;
    await Mailbox.addPictures([new NodeBlob(['x'])]);
    Mailbox.edit({ words: 'first' });
    const item = await Mailbox.send([]);
    item.answer = 'me@example.com';   // one kept from when the page asked for it
    Mailbox.edit({ words: 'second' });
    await Mailbox.takeBack(item.id);
    expect(Mailbox.draft().words).toBe('second\n\nfirst\n\nme@example.com');
    expect(Mailbox.pictures()).toHaveLength(1);
    await reopen();
    expect(Mailbox.out()).toEqual([]);
    expect(Mailbox.draft().words).toBe('second\n\nfirst\n\nme@example.com');
  });
});

describe('what goes with it', () => {
  const page = async (origin, settings) => ((await Mailbox.facts(origin, settings)).find((f) => f.key === 'page') || {}).value;

  it('never the words of a search', async () => {
    window.describeTab = () => ({ title: 'Search: my trouble', subtitle: '', resolved: true });
    expect(await page({ screen: 'search', searchQuery: 'my trouble' })).toBe('Search');
  });

  describe('the problem log goes by itself', () => {
    const sent = async (helps = []) => { Mailbox.edit({ words: 'It jumps' }); return (await Mailbox.send(helps)).helps.filter(([l]) => l === 'Problem log').map(([, v]) => v); };

    it('no word of the reader\'s: what an error quotes stays out, a name out of the code stays', async () => {
      for (const m of ['SyntaxError: Unexpected token \'M\', "My prayer f"... is not valid JSON', 'JSON Parse error: Unexpected identifier "Hallelujah"', 'no entry called “Letter to Anna” for anna@example.com',
        'TypeError: Cannot read properties of undefined (reading \'length\')', "couldn't open it, the disk doesn't answer"]) DiagnosticLog.error('uncaught', m);
      const log = (await sent()).join(' ');
      expect(log).not.toMatch(/prayer|Hallelujah|Anna|anna@/);
      expect(log).toContain("(reading 'length')");
      expect(log).toContain("couldn't open it, the disk doesn't answer");
    });
  });

});
