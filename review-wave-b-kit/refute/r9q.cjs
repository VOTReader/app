// an entry written in the held tab B, left at once. usage: r9q.cjs <replace|add|clear|undo> <ms when B opens> <done|back|home|stay> <ms between the last key and that>
// env V E, SLOW, EDIT=1 (an entry that was there), UNDO=1 (A undoes after B is loaded again)
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has, records } = require('./base.cjs');
const [mode, ms, leave, gap] = process.argv.slice(2); const V = process.env.V || 'fix', W = 'WORDS FROM TAB B', E = process.env.E;
(async () => {
  let dir; if (E === 'webkit') dir = k.tmp('r9q'); else dir = profile('r9q', V);
  const s = await k.open({ version: V, dir, engine: E }); const a = s.page; await k.go(s); await k.sleep(600);
  if (E === 'webkit') { await L.make(a, 'ben'); await a.reload(); await k.up(a); await k.sleep(600); }
  const b = await s.ctx.newPage();
  if (process.env.EARLY) await k.go(s, '', b);
  await a.addInitScript(() => {}); const spy = () => { window.__said = []; window.__locks = []; const T0 = performance.now(); const seen = new Set(); setInterval(() => { const w = [...document.querySelectorAll('.vot-toast, .sh-banner, [role=alert]')].map((e) => e.innerText.trim().replace(/\n/g, ' ')).filter(Boolean).join(' || '); if (w && !seen.has(w)) { seen.add(w); window.__said.push([Math.round(performance.now() - T0), w.slice(0, 160)]); } }, 60); const L = navigator.locks, was = L.request.bind(L); L.request = function (name, ...r) { const cb = r.pop(); const o = r[0] || {}; const rec = { t: Math.round(performance.now() - T0), ifA: !!o.ifAvailable }; if (/backup/.test(name)) window.__locks.push(rec); return was(name, ...r, async function (l) { rec.got = !!l; rec.from = Math.round(performance.now() - T0); try { return await cb(l); } finally { rec.to = Math.round(performance.now() - T0); } }); }; }; await a.evaluate(spy);
  await a.bringToFront(); await A.yourData(a); await pick(a, DORA); await k.sleep(+(process.env.PRE || 0)); await slow(a, +(process.env.SLOW || 250)); const t0 = Date.now(); await choose(a, mode); await k.sleep(+ms); const watch = async (w) => k.log('   A,', w, ':', JSON.stringify(await a.evaluate(() => ({ said: window.__said, locks: window.__locks, vis: document.visibilityState }))).slice(0, 1500)); if (process.env.WATCH) await watch('after the press');
  await b.bringToFront(); if (!process.env.EARLY) await k.go(s, '', b); const up = Date.now() - t0;
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true });
  if (process.env.EDIT) { const card = b.locator('.jrn-card, .jrn-entry-card, [data-entry-id]').first(); await card.click().catch(async () => { k.log('cards?', (await k.names(b)).slice(0, 14).join(' | ')); }); await k.sleep(500); await k.press(b, 'Edit', { exact: true, quiet: true }); await k.sleep(500); }
  else await k.press(b, /^New entry/, { quiet: true });
  await k.sleep(300);
  const n = (await A.vals(b)).length; const area = A.area(b, 0); await area.focus(); await b.keyboard.press('End'); await b.keyboard.type(W, { delay: 15 });
  await k.sleep(+gap);
  if (leave === 'done') await k.press(b, 'Done', { exact: true, quiet: true, after: 0 }); else if (leave === 'back') await b.goBack().catch(() => {}); else if (leave === 'home') await k.press(b, /^Home/, { optional: true, quiet: true, after: 0 });
  await k.sleep(700);
  k.log(V, E || 'chromium', mode, 'B up at', up, '| left by', leave, 'after', gap, 'ms, at', Date.now() - t0, '| B says', (await say(b)).slice(0, 60).replace(/\n/g, ' '), '| A still at it:', !/Backup (added|restored)/.test(await k.text(a)), '| draft', (await b.evaluate(() => localStorage.getItem('vot-journal-draft') || '')).includes(W));
  if (process.env.WATCH) await watch('B has written').catch((e) => k.log('A gone', e.message.slice(0, 60))); await result(a).catch(async (e) => { k.log('A no result', e.message.slice(0, 80)); if (process.env.WATCH) await watch('at the end'); }); k.log('   A done at', Date.now() - t0, br(await L.all(a)), '| words of B', has(await L.all(a), W));
  await k.sleep(1000); await b.bringToFront(); await b.reload(); await k.up(b); await k.sleep(2500); const l = await L.all(b);
  k.log('   B loaded again:', br(l), '| WORDS OF B THERE:', has(l, W));
  if (process.env.UNDO) { await a.bringToFront(); const nav = a.waitForNavigation({ timeout: 40000 }).catch(() => k.log('no reload')); await k.press(a, 'Undo', { exact: true }); await nav; await k.up(a); await k.sleep(1800); const u = await L.all(a); k.log('   A undone:', br(u), '| WORDS OF B THERE:', has(u, W), '| draft', (await a.evaluate(() => localStorage.getItem('vot-journal-draft') || '')).includes(W)); }
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
