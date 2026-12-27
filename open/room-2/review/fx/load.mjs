/* puts a kept library (raw rows) into a copy that has never been opened, then opens the app on it */
import { readFileSync } from 'node:fs';
import { sleep } from '../h.mjs';
export async function openWith(ctx, name = 'library', change) {
  const lib = JSON.parse(readFileSync(new URL('./' + name + '.json', import.meta.url), 'utf8'));
  if (change) change(lib);
  await ctx.page.goto(ctx.base + '/offline.html', { waitUntil: 'domcontentloaded' });
  await ctx.page.evaluate(async (lib) => {
    const unpack = (v) => { if (v && v.__blob !== undefined) { const s = atob(v.__blob), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new Blob([b], { type: v.type }); } if (Array.isArray(v)) return v.map(unpack); if (v && typeof v === 'object') { const o = {}; for (const q of Object.keys(v)) o[q] = unpack(v[q]); return o; } return v; };
    for (const [n, d] of Object.entries(lib.idb)) {
      const db = await new Promise((ok, no) => { const r = indexedDB.open(n, d.version); r.onupgradeneeded = () => { for (const [s, o] of Object.entries(d.stores)) if (!r.result.objectStoreNames.contains(s)) { if (o.keyPath) r.result.createObjectStore(s, { keyPath: o.keyPath }); else r.result.createObjectStore(s); } }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      for (const s of db.objectStoreNames) await new Promise((ok) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).clear(); t.oncomplete = () => ok(0); t.onerror = () => ok(0); });
      for (const [s, o] of Object.entries(d.stores)) if (o.rows.length) await new Promise((ok, no) => { const t = db.transaction(s, 'readwrite'), st = t.objectStore(s); for (const [q, v] of o.rows) { if (o.keyPath) st.put(unpack(v)); else st.put(unpack(v), q); } t.oncomplete = () => ok(0); t.onerror = () => no(t.error); });
      db.close();
    }
    localStorage.clear(); sessionStorage.clear();
    for (const [q, v] of Object.entries(lib.ls)) localStorage.setItem(q, v);
  }, lib);
  await ctx.go();
  await ctx.wait(() => !!(window.StateStore && window.StateStore.getState() === 'loaded' && document.querySelector('#root button')));
  await sleep(900);
}
