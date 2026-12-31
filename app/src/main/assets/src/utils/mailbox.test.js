// @ts-nocheck
/* The message to the maker (ov3-mail): nothing typed is lost, a message goes once, and nothing the reader wrote elsewhere
   goes with it. fake-indexeddb is scoped to this file. */
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { JournalMediaStore } from '../stores/journal-media-store.js';
import { Mailbox, MAIL_DB, MAIL_URL, MAIL_CRASH_KEY, browserWords } from './mailbox.js';
import { DiagnosticLog } from './diagnostic-log.js';
import { letter } from '../../../../../../mail/src/mail.js';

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
  it('a phone where nobody wrote gets no database', async () => {
    await Mailbox.load();
    await Mailbox.flush();
    expect(await boxKeys()).toBe(null);
    expect(posts).toEqual([]);
  });

  it('what was typed and added is there when the app opens again', async () => {
    Mailbox.edit({ words: 'The page jumps' });
    expect(await Mailbox.addPictures([new NodeBlob(['from the camera'])])).toBe('');
    await reopen();
    expect(Mailbox.draft().words).toBe('The page jumps');
    expect(Mailbox.pictures()).toHaveLength(1);
  });

  it('a draft kept when the page still asked for a way to answer: what was typed there stands under the words', async () => {
    Mailbox.edit({ words: 'The page jumps', answer: 'me@example.com', off: ['page'] });
    await reopen();
    expect(Mailbox.draft()).toEqual({ words: 'The page jumps\n\nme@example.com', from: undefined });
  });

  it('words typed before the stored draft was read win over it', async () => {
    Mailbox.edit({ words: 'old' });
    await settle(); Mailbox._reset();
    const loading = Mailbox.load();
    Mailbox.edit({ words: 'new' });
    await loading;
    expect(Mailbox.draft().words).toBe('new');
  });

  it('takes four pictures, and says so of a fifth and of a file that is no picture', async () => {
    expect(await Mailbox.addPictures(Array(5).fill(new NodeBlob(['x'])))).toBe('full');
    expect(Mailbox.pictures()).toHaveLength(4);
    Mailbox.removePicture(0);
    JournalMediaStore.compressImage.mockRejectedValue(new Error('Image load failed'));
    expect(await Mailbox.addPictures([new NodeBlob(['%PDF'])])).toBe('unread');
    expect(Mailbox.pictures()).toHaveLength(3);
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

  it('two messages share no id', async () => {
    Mailbox.edit({ words: 'one' }); await Mailbox.send([]);
    Mailbox.edit({ words: 'two' }); await Mailbox.send([]);
    expect(posts[0].m.id).not.toBe(posts[1].m.id);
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

  it('names the place behind Settings and About', async () => {
    window.describeTab = (o) => ({ title: o.bookId + ' ' + o.chapterNum, subtitle: 'Old Testament', resolved: true });
    const origin = { screen: 'about', returnOrigin: { screen: 'settings', returnOrigin: { screen: 'bible-ch', bookId: 'Genesis', chapterNum: 3 } } };
    expect(await page(origin, { translation: 'kjv' })).toBe('Genesis 3 · KJV');
    vi.stubGlobal('TRANSLATION_OPTIONS', [{ id: 'kjv', label: 'KJV' }, { id: 'lxx', label: 'LXX', ot: true, desc: 'Septuagint — in English' }]);
    vi.stubGlobal('StateStore', { get: () => ({ settings: { translation: 'lxx', bibleBefore: 'kjv' } }) });
    const at = (bookId) => page({ screen: 'bible-ch', bookId, chapterNum: 1 }, { translation: 'lxx' });
    expect([await at('genesis'), await at('john')], 'the Bible he was in').toEqual(['genesis 1 · LXX', 'john 1 · KJV']);
    vi.unstubAllGlobals();
  });

  it('a first page says little by itself: the text opened last goes with it', async () => {
    const gear = { screen: 'settings', returnOrigin: { screen: 'home' } };
    expect((await Mailbox.facts(gear, {}, 'Leviticus 1')).find((f) => f.key === 'page').value).toBe('The Read page · last open: Leviticus 1');
    expect(await page(gear, {})).toBe('The Read page');
    for (const [screen, name] of [['audio-library', 'The Listen page'], ['library', 'The Yours page']]) {
      expect((await Mailbox.facts({ screen: 'settings', returnOrigin: { screen } }, {}, 'Leviticus 1')).find((f) => f.key === 'page').value).toBe(name + ' · last open: Leviticus 1');
    }
  });

  it('never the words of a search', async () => {
    window.describeTab = () => ({ title: 'Search: my trouble', subtitle: '', resolved: true });
    expect(await page({ screen: 'search', searchQuery: 'my trouble' })).toBe('Search');
  });

  it('keeps the name of the letter it was begun at, until that text is loaded again', async () => {
    const origin = { screen: 'letter', letterId: 'x1' };
    window.describeTab = () => ({ title: 'Chosen by God', subtitle: 'Volume One', resolved: true });
    expect(await page(origin)).toBe('Chosen by God · Volume One');
    Mailbox.edit({ words: 'here' });
    await reopen();
    window.describeTab = () => ({ title: 'Letter', subtitle: 'Volume One', resolved: false });
    expect(await page(origin)).toBe('Chosen by God · Volume One');
  });

  it('says what went wrong after a crash, until that message is sent', async () => {
    window.describeTab = () => ({ title: '', subtitle: '', resolved: false });
    sessionStorage.setItem(MAIL_CRASH_KEY, 'TypeError: x is not a function · bible-ch genesis 5');
    expect((await Mailbox.facts(null, {}))[0]).toEqual({ key: 'crash', label: 'What went wrong', value: 'TypeError: x is not a function · bible-ch genesis 5' });
    sessionStorage.setItem(MAIL_CRASH_KEY, 'SyntaxError: "My prayer f"... is not valid JSON');
    expect((await Mailbox.facts(null, {}))[0].value).not.toContain('prayer');
    Mailbox.edit({ words: 'It broke' });
    await Mailbox.send([]);
    expect((await Mailbox.facts(null, {})).map((f) => f.key)).not.toContain('crash');
  });

  describe('the problem log goes by itself', () => {
    const sent = async (helps = []) => { Mailbox.edit({ words: 'It jumps' }); return (await Mailbox.send(helps)).helps.filter(([l]) => l === 'Problem log').map(([, v]) => v); };

    it('nothing of it when nothing went wrong: how long a thing took is no problem', async () => {
      DiagnosticLog.timing('corpus', 'bundle-a-vot', 312);
      expect(await sent([['App version', 'v1']])).toEqual([]);
      expect(posts[0].m.helps).toEqual([['App version', 'v1']]);
    });

    it('the newest first, the same thing once with how often', async () => {
      DiagnosticLog.warn('sw', 'registration failed: timeout');
      DiagnosticLog.warn('store', 'IDB write failed: notes — QuotaExceededError');
      DiagnosticLog.warn('store', 'IDB write failed: notes — QuotaExceededError');
      expect(await sent()).toEqual(['just now, store: IDB write failed: notes — QuotaExceededError (2 times); just now, sw: registration failed: timeout']);
      expect(posts[0].m.helps.map(([l]) => l)).toEqual(['Problem log']);
    });

    it('no word of the reader\'s: what an error quotes stays out, a name out of the code stays', async () => {
      for (const m of ['SyntaxError: Unexpected token \'M\', "My prayer f"... is not valid JSON', 'JSON Parse error: Unexpected identifier "Hallelujah"', 'no entry called “Letter to Anna” for anna@example.com',
        'TypeError: Cannot read properties of undefined (reading \'length\')', "couldn't open it, the disk doesn't answer"]) DiagnosticLog.error('uncaught', m);
      const log = (await sent()).join(' ');
      expect(log).not.toMatch(/prayer|Hallelujah|Anna|anna@/);
      expect(log).toContain("(reading 'length')");
      expect(log).toContain("couldn't open it, the disk doesn't answer");
    });

    it('as much of it as his channel shows beside the rest', async () => {
      for (let i = 0; i < 40; i++) DiagnosticLog.error('render', 'TypeError number ' + i + ' ' + 'x'.repeat(i * 9));
      const helps = [['What went wrong', 'TypeError: ' + 'y'.repeat(180)], ['Page you were on', 'The Read page · last open: Leviticus 1 · KJV'], ['App version', 'v1.0.2-84df57240f · c84'], ['Device type', 'Chrome 159 on Windows · 1920 × 862 · text 110% · dark']];
      expect((await sent(helps)).join('')).toContain('TypeError number 39');
      const { m } = posts[0];
      expect(m.helps.length).toBeLessThanOrEqual(6);
      expect(m.helps.every(([l, v]) => l.length <= 40 && v.length <= 300)).toBe(true);
      const last = m.helps[m.helps.length - 1][1];
      expect(letter({ id: m.id, words: m.words, helps: JSON.stringify(m.helps), answer: m.answer }).content.replace(/\\/g, '')).toContain(last);
    });
  });

  it('the browser by name and number, not the phone', () => {
    expect(browserWords('Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.7000.12 Mobile Safari/537.36')).toBe('Chrome 156 on Android');
    expect(browserWords('Mozilla/5.0 (Linux; Android 15; SM-S901U) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0 Mobile Safari/537.36')).toBe('Samsung Internet 29 on Android');
    expect(browserWords('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1')).toBe('Safari 18.5 on iOS');
    expect(browserWords('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', true)).toBe('Safari 18.5 on iPad');
  });
});
