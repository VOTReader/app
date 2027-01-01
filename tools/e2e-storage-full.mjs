/* A phone that will not keep what the reader writes: he is told at once, his words stay, and they are kept as soon as they can be.
 *
 *   npm run build && node tools/e2e-storage-full.mjs
 *
 * Four phones side by side, each an address of its own with its database on the disk:
 *   full      its quota is really used up (Chrome's own refusal). The reader marks words: he is told, the mark stays, a backup
 *             holds it; and when every new try has failed too, the search index, which the app can build again, makes room for it.
 *   refused   the database throws QuotaExceededError at every write, as a full one does. A note by hand, a bookmark, a journal
 *             entry and a plan are refused together and stay; when there is room and the reader comes back, all are kept.
 *   cleared   the browser throws the database away under the open app. The next save says so, and a backup still holds it.
 *   newer     a newer version of the app in another tab has taken the database over. The next save says so.
 *
 * The stores try a refused save again after 5, 10, 30 and 60 s; here the same four tries come a hundred times as fast, by the
 * list each store reads them from. */
import { KEPT_INDEX, SEARCH_CACHE_NAME } from '../app/src/main/assets/src/search/cache.js';
import { backUp, claim, done, highlight, letter, onDisk, openBrowser, phone, press, serveApp, shown, until, up, writeNote, PATIENCE } from './save-kit.mjs';
import { waitTimedOut } from './e2e-walk-lib.mjs';

const REFUSED = /couldn.t be saved|wasn.t saved/i;
const MB = 1 << 20, at = letter('christmas:1');
const { reader } = await openBrowser();

/** From here on a refused save is tried again after these, and one that waits for its turn has it now. @param {import('puppeteer').Page} page @param {number[]} waits */
const tryAgainAfter = (page, waits) => page.evaluate((waits) => {
  for (const s of /** @type {any[]} */ (Object.values(window))) {
    if (!s || !s._backgroundRetryDelays) continue;
    s._backgroundRetryDelays = waits;
    if (s._writeRetryTimer != null || s._lastWriteFailed) { clearTimeout(s._writeRetryTimer); s._writeRetryTimer = null; s._save(); }
  }
}, waits);
/** Whether this store's last save failed. @param {import('puppeteer').Page} page @param {string} store */
const refusal = (page, store) => until(page, `${store}'s save is refused`, (/** @type {any} */ s) => /** @type {any} */ (window)[s]._lastWriteFailed, store);

async function full() {
  const app = await serveApp();
  const page = await phone(reader, app, { at, first: async (p) => {
    // Chrome takes an origin's quota when its storage first opens, so it has to be there before the app is.
    await (await p.createCDPSession()).send('Storage.overrideQuotaForOrigin', { origin: app.origin, quotaSize: 12 * MB });
  } });
  await page.evaluate(async (cache, url, n) => (await caches.open(cache)).put(url, new Response(new Uint8Array(n))), SEARCH_CACHE_NAME, KEPT_INDEX, 6 * MB);
  /** Random bytes until not even 128 more are taken; at most so many of each size. */
  const fill = (most = 1e9) => page.evaluate(async (/** @type {number} */ most) => {
    const db = /** @type {IDBDatabase} */ (await new Promise((ok, no) => { const q = indexedDB.open('walk-filler'); q.onupgradeneeded = () => q.result.createObjectStore('s', { autoIncrement: true }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));
    for (const size of [1 << 20, 1 << 16, 1 << 12, 1 << 10, 256, 128]) {
      for (let n = 0; n < most; n++) {
        const a = new Uint8Array(size); for (let i = 0; i < size; i += 65536) crypto.getRandomValues(a.subarray(i, i + 65536));
        if (!await new Promise((ok) => { const tx = db.transaction('s', 'readwrite'); tx.objectStore('s').put(a); tx.oncomplete = () => ok(true); tx.onabort = () => ok(false); })) break;
      }
    }
    db.close();
  }, most);
  /** Waits for this with the disk kept full: Chrome tidies its files when it likes, and then there is room again for a moment and a
   *  save gets through. Never so much at a time that it takes the room the index leaves. @param {string} what @param {any} fn @param {...any} args */
  const whileFull = async (what, fn, ...args) => {
    for (const end = Date.now() + PATIENCE; !await page.evaluate(fn, ...args);) {
      if (Date.now() > end) throw waitTimedOut({ what, ms: PATIENCE });
      await fill(3);
      await page.evaluate(() => { const s = /** @type {any} */ (window).AnnotationStore; if (!s._lastWriteFailed) s._save(); });
    }
  };
  await fill();
  const mark = await highlight(page, fill);
  await whileFull('the mark is refused', () => /** @type {any} */ (window).AnnotationStore._lastWriteFailed);
  claim('full: a mark the disk has no room for is told', await shown(page, REFUSED));
  claim('full: and it stays on the words', await page.$(`[data-group-id="${mark.id}"]`));
  const file = await backUp(page);
  claim('full: a backup made now holds it', file.bytes.includes(mark.id));
  const said = await until(page, 'it says that the backup is made', () => /** @type {string[]} */ (/** @type {any} */ (window).__told).find((t) => /^Backup saved/.test(t)));
  claim('full: and says nothing is missing from it', !/missing/i.test(said), said);
  await tryAgainAfter(page, [100, 200, 400, 800]);
  await whileFull('the search index makes room', async (/** @type {string} */ c, /** @type {string} */ u) => !(await (await caches.open(c)).match(u)), SEARCH_CACHE_NAME, KEPT_INDEX);
  await tryAgainAfter(page, Array(90).fill(500));   // the room it leaves counts only when Chrome has tidied up
  await until(page, 'the mark is saved', () => !(/** @type {any} */ (window).AnnotationStore._lastWriteFailed));
  claim('full: when no try got through, the search index makes room and the mark is on the disk', await onDisk(page, mark.id));
}

/* The refusal where a browser raises it, so that everything above it runs as on a full disk. */
const canRefuse = () => {
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (/** @type {[any, any?]} */ ...a) {
    if (/** @type {any} */ (window).__refuse && this.transaction.db.name === 'votreader') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return put.apply(this, a);
  };
};
async function refused() {
  const page = await phone(reader, await serveApp(), { at, before: canRefuse });
  const stores = ['NoteStore', 'BookmarkStore', 'JournalStore', 'ReadingPlanStore'], words = ['walk-note', 'walk-bookmark', 'walk-entry', 'walk-plan'];
  await tryAgainAfter(page, [20, 20, 20, 20]);
  await page.evaluate(() => { /** @type {any} */ (window).__refuse = true; });
  await writeNote(page, null, words[0]);
  await press(page, /^Save$/, '.note-sheet-save');
  await refusal(page, 'NoteStore');
  claim('refused: a note that could not be saved is told', await shown(page, REFUSED));
  await page.evaluate(([, bookmark, entry, plan]) => {
    const w = /** @type {any} */ (window);
    w.BookmarkStore.add({ id: bookmark, hlKey: 'vol1:1:p1', label: bookmark }); w.JournalStore.add({ title: entry });
    w.ReadingPlanStore.put({ id: plan, plan: 'nt-90', status: 'running', start: '2026-12-01', segs: [], tracks: [{ items: [{ k: 'matthew:1' }] }] });
  }, words);
  for (const s of stores) await refusal(page, s);
  await until(page, 'every try is spent', (/** @type {any[]} */ stores) => stores.every((s) => { const x = /** @type {any} */ (window)[s]; return x._lastWriteFailed && x._writeRetryTimer == null && x._writeRetryAttempt >= x._backgroundRetryDelays.length; }), stores);
  await page.evaluate((stores) => Promise.all(stores.map((s) => /** @type {any} */ (window)[s].whenSaved())), stores);
  const kept = await page.evaluate(([note, bookmark, entry, plan]) => { const w = /** @type {any} */ (window); return [JSON.stringify(w.NoteStore._load()).includes(note), !!w.BookmarkStore.get(bookmark), w.JournalStore.all().some((/** @type {any} */ e) => e.title === entry), !!w.ReadingPlanStore.get(plan)]; }, words);
  claim('refused: the note, the bookmark, the entry and the plan are all still there', kept.every(Boolean), kept);
  claim('refused: and none of them is on the disk', (await Promise.all(words.map((w) => onDisk(page, w)))).every((n) => !n));
  // there is room again, and he comes back to the app
  await page.evaluate(() => { /** @type {any} */ (window).__refuse = false; document.dispatchEvent(new Event('visibilitychange')); });
  await until(page, 'what was refused is saved', (/** @type {any[]} */ stores) => stores.every((s) => !(/** @type {any} */ (window)[s]._lastWriteFailed)), stores);
  await until(page, 'the warning goes', () => !document.querySelector('.sh-banner'));
  await page.reload({ waitUntil: 'domcontentloaded' }); await up(page);
  const there = await Promise.all(words.map((w) => onDisk(page, w)));
  claim('refused: with room again and the reader back, all of it is saved, and there after a reload', there.every(Boolean), there);
}

/* A database that the browser takes away says so to whoever has it open, a moment after it is gone. */
const hearsClose = () => {
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (/** @type {[any, any?]} */ ...a) {
    const r = open.apply(this, a);
    r.addEventListener('success', () => r.result.addEventListener('close', () => { if (r.result.name === 'votreader') /** @type {any} */ (window).__closed = true; }));
    return r;
  };
};
async function cleared() {
  const app = await serveApp(), page = await phone(reader, app, { at, before: hearsClose });
  // speed-1: Chrome never answers a write whose database is taken from under it, and every later save waits behind it. This line goes with the mend.
  await until(page, 'nothing is being saved', () => /** @type {any} */ (window).IDBAdapter.delete('meta', 'walk').then(() => navigator.locks.query()).then((/** @type {any} */ q) => ![...q.held, ...q.pending].some((l) => l.name.startsWith('vot-store:'))));
  await (await page.createCDPSession()).send('Storage.clearDataForOrigin', { origin: app.origin, storageTypes: 'indexeddb' });
  await until(page, 'the database is closed', () => /** @type {any} */ (window).__closed);
  await page.evaluate(() => /** @type {any} */ (window).BookmarkStore.add({ id: 'walk-cleared', hlKey: 'vol1:1:p1', label: 'walk-cleared' }));
  claim('cleared: a save into a database that is gone is told', await shown(page, /closed|wasn.t saved|couldn|close the app/i));
  claim('cleared: and what is on screen can be backed up', await until(page, 'the banner offers a backup', () => [...document.querySelectorAll('.sh-banner button, .vot-toast button')].some((b) => /back up now|your data/i.test(b.textContent || ''))));
  claim('cleared: the backup holds it', (await backUp(page)).bytes.includes('walk-cleared'));
}

async function newer() {
  const page = await phone(reader, await serveApp(), { at });
  await page.evaluate(() => {
    const open = (/** @type {number | undefined} */ v, /** @type {(version: number) => void} */ then) => { const r = indexedDB.open('votreader', v); r.onsuccess = () => { const { version } = r.result; r.result.close(); then(version); }; };
    open(undefined, (version) => open(version + 1, () => { /** @type {any} */ (window).__taken = true; }));
  });
  await until(page, 'the newer version has the database', () => /** @type {any} */ (window).__taken);
  await page.evaluate(() => /** @type {any} */ (window).BookmarkStore.add({ id: 'walk-newer', hlKey: 'vol1:1:p1', label: 'walk-newer' }));
  claim('newer: a save into a database that another version took over is told', await shown(page, /newer|update|wasn.t saved|couldn|reload|close the app/i));
}

await Promise.all([full(), refused(), cleared(), newer()]);
done();
