// F2 whole: a restore killed in the middle, "Keep it as it is", one of everything written (or nothing), the same file again, Undo: record by record.
// usage: b16.cjs <add|replace> <ms after the tap> <all|none|edit> ; env V, E, SECOND=cut (the second try is killed too, then its Undo from the next start), OTHER=1 (another file the second time)
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path');
const { pick, result } = require('./b2.cjs'); const V = process.env.V || 'fix', E = process.env.E;
const [mode, ms, write] = process.argv.slice(2); const tag = ['b16', mode, ms, write, V, E || 'chromium', process.env.SECOND || '', process.env.OTHER ? 'other' : ''].join('-');
const PARTS = ['vot-annotations', 'vot-notes', 'vot-bookmarks', 'vot-links', 'vot-notebooks', 'vot-journal', 'vot-journal-notebooks', 'vot-reading-plans'];
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((x) => JSON.stringify(x) + ':' + canon(v[x])).join(',') + '}' : JSON.stringify(v);
// every record of a library by name
function flat(lib) {
  const m = new Map();
  for (const n of PARTS) { const v = lib[n]; if (!v) continue;
    if (n === 'vot-annotations') { for (const [key, list] of Object.entries(v)) for (const a of list) m.set(n + ' ' + key + ' ' + a.id, a); }
    else if (n === 'vot-notes') { for (const [g, r] of Object.entries(v)) m.set(n + ' ' + g, r); }
    else for (const r of Array.isArray(v) ? v : v.list || []) m.set(n + ' ' + r.id, r); }
  for (const [id, h] of Object.entries(lib.__media || {})) m.set('photo ' + id, h);
  return m;
}
const sheet = async (p) => (await k.text(p, '#merge-result-sheet') || '(no sheet)').replace(/\n+/g, ' / ').slice(0, 200);
async function choose(p) { if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); } }
// HOLD=<part>: from the first photo on, the write of that part waits for good (another connection sits on it), so the parts before it land and it and the rest do not
const slow = (p) => process.env.HOLD ? p.evaluate((name) => {
  const was = IDBObjectStore.prototype.put; let on = false;
  const hold = () => { const r = indexedDB.open('votreader'); r.onsuccess = () => { const tx = r.result.transaction([name], 'readwrite'); const go = () => { tx.objectStore(name).get('nothing').onsuccess = go; }; go(); }; };
  IDBObjectStore.prototype.put = function (...a) { if (this.name === 'media' && !on) { on = true; hold(); } return was.apply(this, a); };
}, process.env.HOLD) : null;
(async () => {
  const dir = k.tmp('b16'); const open = () => k.open({ version: V, dir, engine: E });
  let s, p;
  if (E === 'webkit') { s = await open(); p = s.page; await k.go(s); await L.make(p, 'ben'); await p.reload(); await k.up(p); await k.sleep(800); }
  else { fs.cpSync(path.resolve('../files/prof-ben' + (V !== 'new' ? '-' + V : '')), dir, { recursive: true }); s = await open(); p = s.page; await k.go(s); await k.sleep(600); }
  const before = await L.all(p), B = flat(before);
  await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await slow(p); await choose(p); await k.sleep(+ms);
  k.kill(dir); await k.sleep(500); await s.close().catch(() => {});
  s = await open(); p = s.page; await p.addInitScript(() => { window.__locks = []; const L = navigator.locks, was = L.request.bind(L); L.request = function (name, ...r) { const cb = r.pop(); const o = r[0] || {}; const rec = { t: Math.round(performance.now()), ifA: !!o.ifAvailable }; if (/backup/.test(name)) window.__locks.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = Math.round(performance.now()); try { return await cb(l); } finally { rec.to = Math.round(performance.now()); } }); }; }); await k.go(s); await k.sleep(2500);
  const half = await L.all(p); k.log(tag, '| before:', B.size, 'records | after the kill:', flat(half).size, '| parts that are the backup\'s:', PARTS.filter((n) => canon(half[n]) !== canon(before[n])).join(' ') || 'none', '|', await sheet(p));
  await k.press(p, /^Keep it as it is/, { quiet: true, optional: true, ms: 2500 }); await k.sleep(600);
  const kept = flat(await L.all(p));
  if (write === 'all') { await L.make(p, 'zed', { ago: 1, song: 'vs-7' }); await k.sleep(300); }
  if (write === 'edit') {   // write on in an entry that stands in the half state
    const id = await p.evaluate((mode) => { const l = window.JournalStore.all(); const e = l.find((x) => x.id === (mode === 'add' ? 'j_ben_1' : 'j_dora_1')) || l[0]; window.JournalStore.update(e.id, { blocks: e.blocks.concat([{ id: 'b_mine', type: 'p', text: 'Written on in it since.' }]) }); return e.id; }, mode); await k.sleep(800); k.log('wrote on in', id); }
  const mine = flat(await L.all(p)); const M = [...mine].filter(([n, r]) => !kept.has(n) || canon(kept.get(n)) !== canon(r));
  k.log('written since:', M.length, 'records', M.length < 30 ? M.map((x) => x[0]).join(', ').slice(0, 400) : '');
  const again = async () => {
    await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, path.resolve(process.env.OTHER ? '../files/old-anna.votbak' : '../files/old-dora.votbak')); const at = await p.evaluate(() => Math.round(performance.now())); await choose(p); const said = new Set(); for (let j = 0; j < 30; j++) { await k.sleep(100); const w = await p.evaluate(() => [...document.querySelectorAll('.vot-toast')].map((e) => e.innerText.trim()).filter(Boolean).join(' || ')).catch(() => ''); if (w) said.add(w.replace(/\n/g, ' ').slice(0, 160)); } k.log('SECOND pressed at', at, 'said:', [...said].join(' ## ') || '(nothing)', '| locks', (await p.evaluate(() => JSON.stringify(window.__locks || [])).catch(() => 'gone')).slice(0, 700)); };
  if (process.env.SECOND === 'cut') { await p.goto(s.base); await k.up(p); await A.yourData(p); await pick(p, path.resolve('../files/old-dora.votbak')); await slow(p); await choose(p); await k.sleep(+ms); k.kill(dir); await k.sleep(500); await s.close().catch(() => {}); s = await open(); p = s.page; await k.go(s); await k.sleep(2500); k.log('second try cut too:', await sheet(p)); }
  else { await again(); await result(p); k.log('second try:', flat(await L.all(p)).size, 'records |', await sheet(p)); }
  const undo = async () => { const nav = p.waitForNavigation({ timeout: 25000 }).catch(() => k.log('no reload')); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(1800); };
  if (process.env.UNDOCUT) {   // the phone dies in the middle of the Undo: each part takes 150 ms, killed after UNDOCUT ms
    await p.evaluate(() => { for (const f of ['put', 'delete']) { const was = window.IDBAdapter[f]; window.IDBAdapter[f] = async function (...a) { await new Promise((r) => setTimeout(r, 150)); return was.apply(this, a); }; } });
    await k.press(p, 'Undo', { exact: true, after: 0 }); await k.sleep(+process.env.UNDOCUT); k.kill(dir); await k.sleep(500); await s.close().catch(() => {}); s = await open(); p = s.page; await k.go(s); await k.sleep(2500);
    const mid = await L.all(p); k.log('killed in the Undo:', flat(mid).size, 'records, parts as before:', PARTS.filter((n) => canon(mid[n]) === canon(before[n])).join(' ') || 'none', '|', await sheet(p)); }
  await undo(); k.log('after Undo:', await sheet(p));
  if (process.env.OTHER && /Undo/.test(await sheet(p))) { await undo(); k.log('after the second Undo:', await sheet(p)); }
  const undone = await L.all(p), U = flat(undone);
  const want = new Map([...B, ...M.filter(([n]) => !(n.startsWith('vot-journal ') && B.has(n)))]);
  const lost = [...want.keys()].filter((n) => !U.has(n)), extra = [...U.keys()].filter((n) => !want.has(n)), changed = [...want].filter(([n, r]) => U.has(n) && canon(U.get(n)) !== canon(r)).map((x) => x[0]);
  k.log(lost.length || extra.length || changed.length ? 'WRONG' : 'RIGHT', '| records', U.size, '| lost', JSON.stringify(lost.slice(0, 8)), '| too many', JSON.stringify(extra.slice(0, 8)), '| changed', JSON.stringify(changed.slice(0, 8)));
  const missing = ((undone['vot-journal'] || {}).list || []).filter((e) => e.blocks.some((b) => b.mediaId && !undone.__media[b.mediaId])).map((e) => e.id); k.log('entries without their photo:', missing.length);
  if (write === 'edit') for (const e of undone['vot-journal'].list) if (JSON.stringify(e).includes('Written on in it')) k.log('  ', e.id, e.blocks.map((b) => (b.text || '<' + b.type + '>').slice(0, 40)).join(' / ').slice(0, 700));
  const ix = (v) => canon(Object.fromEntries(Object.entries(v || {}).map(([a, b]) => [a, [...b].sort()]).filter((x) => x[1].length)));
  const was = await k.disk(p, 'vot-journal-index'); await p.evaluate(async () => { window.JournalStore.rebuildIndex(); await window.JournalIndexStore.whenSaved(); }); await k.sleep(400); const now = await k.disk(p, 'vot-journal-index');
  k.log('index as the entries say:', ix(was) === ix(now), '| keys', Object.keys(was || {}).length, '->', Object.keys(now || {}).length, ix(was) === ix(now) ? '' : ix(was).slice(0, 300) + ' <> ' + ix(now).slice(0, 300));
  if (write === 'none') k.log('whole library differs from before in:', L.diff(before, undone).map((x) => x + ' ' + Object.keys({ ...before[x], ...undone[x] }).filter((y) => canon((before[x] || {})[y]) !== canon((undone[x] || {})[y])).join('+')).join(', ') || 'nothing');
  await p.reload(); await k.up(p); await k.sleep(2000); const later = flat(await L.all(p)); k.log('one start later:', later.size, 'records, the same:', canon([...later].sort()) === canon([...U].sort()));
  await k.shot(p, tag); if (s.errors.length) k.log('errors', [...new Set(s.errors)].slice(0, 4));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 700)); process.exit(1); });
