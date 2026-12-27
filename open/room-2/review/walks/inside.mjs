/* What goes on INSIDE every page, the two copies side by side: ears, timers, writes, files asked for, focus, history, the app's own events, observers;
   the page itself (DOM, roles, names); then Back from it, and the same again. A line counts only when it comes twice and does not come between BASE and BASE.
   node walks/inside.mjs [--wide] [--android] [--light] [from-to|name,name] */
import { start, launch, sleep, clean, lineDiff } from '../h.mjs';
import { kit } from '../kit.mjs';
import { openWith } from '../fx/load.mjs';
import { shell } from '../fx/shell.mjs';
import { P } from './pages.mjs';
import { inject, differ } from '../inner.mjs';
const flags = process.argv.slice(2).filter((x) => x.startsWith('--')), what = process.argv.slice(2).find((x) => !x.startsWith('--')) || '';
const wide = flags.includes('--wide'), droid = flags.includes('--android'), light = flags.includes('--light');
const view = wide ? { width: 1280, height: 860, deviceScaleFactor: 1 } : { width: 412, height: 915, deviceScaleFactor: 1, isMobile: true, hasTouch: true };
const browser = await launch([]); const before = [inject, ...(droid ? [shell] : [])];
const make = async (copy) => { const c = await start(copy, { browser, view, before }); c.asked = []; c.page.on('request', (r) => { const u = r.url(); if (!/^(data|blob):/.test(u)) c.asked.push(u.replace(/^http:\/\/127\.0\.0\.1:\d+/, '').replace(/[?#].*$/, '')); }); c.k = kit(c, () => {}); await openWith(c, 'library', null); await sleep(2500); c.build = await c.page.evaluate(() => localStorage.getItem('vot-last-seen-build')); console.log('build', copy, c.build); return c; };
const A = await make('wt-base'), B = await make(process.env.LANE || 'wt-now'); let C = null;
const list = /^\d+-\d+$/.test(what) ? P.slice(...what.split('-').map(Number)) : what ? P.filter(([n]) => what.split(',').includes(n)) : P;
const take = async (c) => { const i = await c.page.evaluate(() => window.__inner()); i.asked = c.asked.splice(0).filter((u) => !/semantic\//.test(u)); i.page = clean(await c.settled('body', 6000)); i.at = await c.k.screen(); return i; };
async function visit(c, [name, tab, act]) {
  c.asked.length = 0; c.errors.length = 0;
  await openWith(c, 'library', (lib) => { const st = lib.idb.votreader.stores['vot-state'].rows[0][1]; const t = { ...st.tabs[0], bookId: null, chapterNum: null, letterId: null, ...tab, scrollPositions: {}, title: name, subtitle: '' }; if (t.journalEntryId === '@0') { const J = lib.idb.votreader.stores['vot-journal'].rows.map((r) => r[1]).find((v) => v && (v.list || Array.isArray(v))); t.journalEntryId = ((J && (J.list || J)) || [])[0]?.id; } st.tabs = [t]; st.activeTabIdx = 0; st.theme = light ? 'light' : 'dark'; if (c.build) lib.ls['vot-last-seen-build'] = c.build; lib.ls['vot-state'] = JSON.stringify({ theme: st.theme, settings: { fontStyle: 'source-serif-4', fontScale: '1' } }); });
  await sleep(700); if (act) await act(c, c.k); await c.settled('body', 9000); await sleep(900);
  const here = await take(c);
  await c.page.evaluate((d) => { if (d) window.handleAndroidBack(); else history.back(); }, droid); await sleep(1500); await c.settled('body', 6000);
  const gone = await take(c); return { here, gone, errors: [...new Set(c.errors)].filter((e) => !/status of 404/.test(e)) };
}
const even = (i) => ({ ...i, ears: (i.ears || []).filter((l) => !/^IDBTransaction /.test(l)), timers: (i.timers || []).filter((l) => !/^after (0|100)$/.test(l)), asked: [] });   // the search's own launch build beats at 0 and 100 ms, and loads its files when it comes to them
const lines = (a0, b0) => { const o = []; const all = (r) => [...new Set([...r.here.asked, ...r.gone.asked])].sort(); const xa = all(a0), xb = all(b0); for (const u of xa) if (!xb.includes(u)) o.push('asked - ' + u); for (const u of xb) if (!xa.includes(u)) o.push('asked + ' + u);
  const a = { ...a0, here: even(a0.here), gone: even(a0.gone) }, b = { ...b0, here: even(b0.here), gone: even(b0.gone) }; for (const w of ['here', 'gone']) { o.push(...differ(a[w], b[w]).map((l) => w + ' | ' + l)); if (a[w].at !== b[w].at) o.push(w + ' | at ' + a[w].at + ' => ' + b[w].at); if (a[w].page !== b[w].page) lineDiff(a[w].page, b[w].page, 6, (l) => o.push(w + ' | page ' + l.trim().slice(0, 300))); } if (a.errors.join() !== b.errors.join()) o.push('errors ' + a.errors.join(' ; ') + ' => ' + b.errors.join(' ; ')); return o; };
const pair = async (x, y, p) => { const r = await Promise.all([x, y].map((c) => visit(c, p).catch((e) => ({ err: String(e.message).slice(0, 200) })))); return r[0].err || r[1].err ? [r[0].err === r[1].err ? 'NEITHER: ' + r[0].err : 'ONE THROWN: ' + r[0].err + ' || ' + r[1].err] : lines(r[0], r[1]); };
let bad = 0;
for (const p of list) {
  let d = await pair(A, B, p); const first = d.length;
  if (d.length && !/^NEITHER/.test(d[0])) { const again = new Set(await pair(A, B, p)); d = d.filter((l) => again.has(l)); }
  const twice = d.length; if (d.length && !/^NEITHER/.test(d[0])) { C = C || await make('wt-base'); const self = new Set([...await pair(A, C, p), ...await pair(C, A, p)]); d = d.filter((l) => !self.has(l)); }
  if (d.length) bad++; console.log((d.length ? '!! ' : '   ') + p[0] + ': ' + first + ' lines once, ' + twice + ' twice, ' + d.length + ' left'); d.slice(0, 40).forEach((l) => console.log('      ' + l.slice(0, 420)));
}
console.log('### inside ' + flags.join(' ') + ' ' + what + ': ' + (bad ? 'DIFFERENT on ' + bad : 'SAME') + ' of ' + list.length + ' pages');
for (const c of [A, B, C]) if (c) await c.close().catch(() => {}); await browser.close(); process.exit(0);
