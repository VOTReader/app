// puts a ready library into a page's IndexedDB before the app reads it: call before go()
const k = require('./kit.cjs');
/** entries -> JournalStore; other stores by key. Writes through the app's own database after its first boot, then reloads. */
async function put(page, values) {
  await page.evaluate((values) => new Promise((ok, no) => {
    const r = indexedDB.open('votreader'); r.onerror = () => no(r.error);
    r.onsuccess = () => { const db = r.result; const keys = Object.keys(values).filter((x) => db.objectStoreNames.contains(x)); const t = db.transaction(keys, 'readwrite'); keys.forEach((x) => t.objectStore(x).put(values[x], 'v')); t.oncomplete = () => { db.close(); ok(keys); }; t.onerror = () => { db.close(); no(t.error); }; };
  }), values);
}
let seq = 0;
const para = (text, id) => ({ id: id || 'b_seed_' + (++seq), type: 'p', text });
const entry = (id, title, blocks, o = {}) => ({ id, title, blocks: blocks.map((b) => typeof b === 'string' ? para(b) : b), mood: null, tags: [], notebookIds: [], pinned: false, created: Date.now() - 864e5, updated: Date.now() - 864e5, ...o });
module.exports = { put, para, entry };
