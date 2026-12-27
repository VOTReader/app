// plans and Undo: the reader has a plan of his own; a backup with a plan is added or put in place; then Undo. usage: b25.cjs <version> <add|replace> [tick] [rp1] ; E=webkit
// tick: after the restore he marks a day of a plan done. rp1: the file holds a plan of the oldest kind (settings.readingPlans), which a start moves into the plans
const k = require('./kit.cjs'), L = require('./lib.cjs'), A = require('./acts.cjs'), fs = require('fs'), path = require('path'); const { pick, result } = require('./b2.cjs');
const [V, mode, ...more] = process.argv.slice(2), tick = more.includes('tick'), rp1 = more.includes('rp1'), tag = ['b25', V, mode, ...more, process.env.E || 'chromium'].join('-');
const plans = async (p) => { const v = (await p.evaluate(() => window.IDBAdapter.get('vot-reading-plans', 'v'))) || []; return (Array.isArray(v) ? v : v.list || []).map((r) => r.id.slice(0, 26) + ' ' + r.plan + ' ' + r.status + ' ' + Object.keys(r.ticks || {}).length + ' read').sort(); };
const copyPlans = (p) => p.evaluate(async () => { const g = window; try { const m = await new Promise((ok, no) => { const r = indexedDB.open('vot-merge-undo'); r.onerror = () => no(r.error); r.onsuccess = () => { const db = r.result, n = db.objectStoreNames[0], q = db.transaction(n).objectStore(n), ks = q.getAllKeys(), vs = q.getAll(); vs.onsuccess = () => { db.close(); ok(ks.result.map((x, i) => [String(x), vs.result[i]])); }; }; }); return m.filter(([x]) => /reading-plans/.test(x)).map(([x, v]) => x.slice(-34) + ' = ' + JSON.stringify(v).slice(0, 160)).join(' || ') || 'no part for plans; keys ' + m.map(([x]) => x.split('#').pop()).join(' ').slice(0, 400); } catch (e) { return String(e); } });
(async () => {
  let file = path.resolve(process.env.FILE || '../files/old-anna.votbak');
  if (rp1) {
    file = path.resolve('../files/rp1.votbak');
    const s = await k.open({ version: V }), p = s.page; await k.go(s); await L.make(p, 'rob');
    await p.evaluate(async () => { window.showSaveFilePicker = undefined; const st = (await window.IDBAdapter.get('vot-state', 'v')) || {}; st.settings = { ...(st.settings || {}), readingPlans: [{ id: 'bible-year', start: '2026-10-01' }] }; await window.IDBAdapter.put('vot-state', 'v', st); });
    await A.yourData(p); await p.evaluate(async () => { const st = (await window.IDBAdapter.get('vot-state', 'v')) || {}; st.settings = { ...(st.settings || {}), readingPlans: [{ id: 'bible-year', start: '2026-10-01' }] }; await window.IDBAdapter.put('vot-state', 'v', st); });
    const dl = p.waitForEvent('download', { timeout: 30000 }); await k.press(p, 'Back up now', { after: 0 }); await (await dl).saveAs(file); k.log('file with an old-style plan:', fs.readFileSync(file).toString('latin1').includes('"readingPlans":[{"id":"bible-year"')); await s.close();
  }
  const dir = k.tmp('b25'), s = await k.open({ version: V, dir, engine: process.env.E }), p = s.page; await k.go(s, '?plan=psalms:60'); await k.sleep(700); await k.press(p, /^Start/, { quiet: true }); await k.sleep(900);
  await p.goto(s.base); await k.up(p); await k.sleep(1500); const before = await L.all(p); k.log(tag, '| his:', JSON.stringify(await plans(p)));
  await A.yourData(p); await pick(p, file); let nav = p.waitForNavigation({ timeout: 40000 });
  if (mode === 'add') await k.press(p, /^Add what is missing/, { after: 0, quiet: true }); else { await k.press(p, /^Replace/, { quiet: true }); await k.sleep(400); await k.press(p, /^Replace what is here/, { after: 0, quiet: true }); }
  await nav; await k.up(p); await result(p); await k.sleep(3000); k.log('  after it:', JSON.stringify(await plans(p)), '| settings.readingPlans', JSON.stringify((((await k.disk(p, 'vot-state')) || {}).settings || {}).readingPlans || null)); k.log('  the copy holds:', await copyPlans(p));
  if (tick) { const id = await p.evaluate(() => { const r = window.ReadingPlanStore.all()[0], it = r.tracks[0].items[0].k; window.ReadingPlanStore.put({ ...r, ticks: { ...(r.ticks || {}), [it]: '2026-12-27' }, updated: Date.now() }); return r.id; }); await k.sleep(1200); k.log('  he marks a reading done in', id.slice(0, 26), JSON.stringify(await plans(p))); }
  nav = p.waitForNavigation({ timeout: 25000 }); await k.press(p, 'Undo', { exact: true }); await nav; await k.up(p); await k.sleep(3000);
  k.log('  after Undo:', JSON.stringify(await plans(p)), '| unlike before:', L.diff(before, await L.all(p)).join(' ') || 'nothing');
  if (s.errors.length) k.log('  errors', [...new Set(s.errors)].slice(0, 3)); await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', tag, e.message.slice(0, 600)); process.exit(1); });
