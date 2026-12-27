/* everything the browser keeps for the app, as text: every row of every database (a blob by its bytes' sum), localStorage */
import { clean } from './h.mjs';
export const stored = (ctx, { raw = false, skip = [] } = {}) => ctx.page.evaluate(async (skip) => {
  const sum = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let h = 0; for (const x of u) h = (h * 31 + x) | 0; return 'blob(' + b.type + ' ' + u.length + ' ' + h + ')'; };
  const pack = async (v) => { if (v instanceof Blob) return sum(v); if (v instanceof ArrayBuffer) return 'buf' + v.byteLength; if (Array.isArray(v)) return Promise.all(v.map(pack)); if (v && typeof v === 'object' && !(v instanceof Date)) { const o = {}; for (const k of Object.keys(v).sort()) o[k] = await pack(v[k]); return o; } return typeof v === 'string' && /^[[{]/.test(v) ? (() => { try { const p = JSON.parse(v); const s = (x) => (Array.isArray(x) ? x.map(s) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, s(x[k])])) : x); return s(p); } catch (_e) { return v; } })() : v; };
  const out = {};
  for (const d of (await indexedDB.databases()).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const db = await new Promise((ok, no) => { const r = indexedDB.open(d.name); r.onsuccess = () => ok(r.result); r.onerror = no; });
    for (const s of [...db.objectStoreNames]) {
      if (skip.includes(s)) continue;
      const st = db.transaction(s).objectStore(s);
      const [ks, vs] = await Promise.all([new Promise((ok) => { const r = st.getAllKeys(); r.onsuccess = () => ok(r.result); }), new Promise((ok) => { const r = st.getAll(); r.onsuccess = () => ok(r.result); })]);
      const rows = []; for (let i = 0; i < ks.length; i++) rows.push([String(ks[i]), await pack(vs[i])]);
      if (rows.length) out[d.name + '@' + d.version + '/' + s] = rows;
    }
    db.close();
  }
  for (const k of Object.keys(localStorage).sort()) if (!skip.includes(k)) out['ls/' + k] = await pack(localStorage.getItem(k));
  return Object.entries(out).map(([k, v]) => k + ' ' + JSON.stringify(v)).join('\n');
}, skip).then((t) => (raw ? t : clean(t)));
/** say one line for each store: its length and sum; the full text goes into a snapshot so a difference is shown where it is */
export const sayStored = async (ctx, say, label, o) => { const t = await stored(ctx, o); say(label, t.split('\n').map((l) => { let h = 0; for (let i = 0; i < l.length; i++) h = (h * 31 + l.charCodeAt(i)) | 0; return l.slice(0, l.indexOf(' ')) + ':' + l.length + '#' + h; }).join(' ')); ctx.snaps.set('stored ' + label, t); return t; };
