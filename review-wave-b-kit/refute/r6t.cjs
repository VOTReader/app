// tab A is put to sleep in the middle of its restore (frozen: a tab in the background); tab B opened, an entry written and saved there; A wakes and goes on. Are B's words there after B is loaded again?
// usage: r6.cjs <mode> <ms after the tap when A sleeps> ; env V SLOW
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has, rendererOf, stop, cont, records } = require('./base.cjs');
const [mode, ms] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'WORDS FROM TAB B';
(async () => {
  const dir = profile('r6', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  const [pid, load] = await rendererOf(a, dir); k.log('A runs in process', pid, 'cpu', load);
  await a.evaluate(() => { window.__toasts = []; const T = () => Math.round(performance.now()); new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const t = (n.innerText || n.textContent || '').trim(); if (t && t.length < 300) window.__toasts.push(T() + ': ' + t.replace(/\s+/g, ' ').slice(0, 140)); } }).observe(document.body, { childList: true, subtree: true }); const L = navigator.locks, was = L.request.bind(L); L.request = function (name, ...r) { const cb = r.pop(); return was(name, ...r, async function (l) { if (/backup/.test(name)) window.__toasts.push(T() + ': LOCK ' + (l ? 'got' : 'refused')); return cb(l); }); }; });
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 150)); const t0 = Date.now(); await choose(a, mode); await k.sleep(+ms);
  stop(pid); k.log(V, mode, 'A asleep at', Date.now() - t0, 'ms');
  const b = await s.ctx.newPage(); await k.go(s, '', b); k.log('   B is up at', Date.now() - t0, '| B says:', await say(b), '| disk', br(await L.all(b)));
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.press(b, /^New entry/, { quiet: true }); await k.sleep(300);
  await A.area(b, 0).focus(); await b.keyboard.type(W, { delay: 15 }); await k.sleep(3500);
  k.log('   B wrote; on the disk:', has(await L.all(b), W), '| B says:', await say(b), '| chip:', await b.evaluate(() => (document.querySelector('.jrn-saved, [class*=saved]') || {}).textContent));
  if (process.env.DONE) { await k.press(b, 'Done', { exact: true, quiet: true }); await k.sleep(600); }
  cont(pid); await k.sleep(200); await a.bringToFront();
  await result(a).catch(async (e) => k.log('A no result', e.message.slice(0, 80), '| A shows', (await k.text(a)).replace(/\s+/g, ' ').slice(0, 300), '| toast', await say(a), '| records', JSON.stringify(await records(a)).slice(0, 200))); k.log('   A done at', Date.now() - t0, 'ms:', br(await L.all(a)), 'B\'s words:', has(await L.all(a), W), '| B says:', await say(b));
  k.log('   A heard:', (await a.evaluate(() => window.__toasts.slice(-14).join(' # '))).slice(0, 1200)); await b.bringToFront(); await b.reload(); await k.up(b); await k.sleep(2500); const l = await L.all(b); k.log('   B loaded again:', br(l), "WORDS OF B THERE:", has(l, W), '| draft', (await b.evaluate(() => localStorage.getItem('vot-journal-draft') || '')).slice(0, 100));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
