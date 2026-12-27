// tab B is opened in the middle of A's restore (Add) and an own entry E is only opened in its editor, nothing changed. A lands, Done; the reader opens E in A and WRITES MORE into it, Done. Then B is loaded again, as its banner asks. Are the words added in A still there?
// usage: r23.cjs <ms after the tap when B opens> ; env V SLOW EARLY=1 (B open before the restore) HIDE=1 (B only comes to the front and goes back; then A is loaded again)
const { k, L, A, pick, result, fs, DORA, br, sheet, say, slow, choose, profile, has } = require('./base.cjs');
const [ms] = process.argv.slice(2); const V = process.env.V || 'walk', W = 'ADDED IN TAB A AFTERWARDS';
(async () => {
  const dir = profile('r23', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  let b; if (process.env.EARLY) { b = await s.ctx.newPage(); await k.go(s, '', b); await a.bringToFront(); }
  await A.yourData(a); await pick(a, DORA); await slow(a, +(process.env.SLOW || 150)); await a.evaluate(() => { window.__toasts = []; const t0 = performance.now(); const see = () => { for (const t of document.querySelectorAll('[class*=toast]')) { const w = (t.innerText || '').trim(); if (w && !window.__toasts.some((x) => x.endsWith(w))) window.__toasts.push(Math.round(performance.now()) + ' ' + w); } }; new MutationObserver(see).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await a.evaluate(() => { const q = navigator.locks.request.bind(navigator.locks); navigator.locks.request = function (n, o, f) { const at = Math.round(performance.now()); const cb = typeof o === 'function' ? o : f; const opts = typeof o === 'function' ? {} : o; if (n !== 'votreader-backup-import') return typeof o === 'function' ? q(n, o) : q(n, o, f); return q(n, opts, async (l) => { window.__toasts.push(Math.round(performance.now()) + ' LOCK ' + (l ? 'had' : 'REFUSED') + ' asked ' + at); try { return await cb(l); } finally { window.__toasts.push(Math.round(performance.now()) + ' LOCK given back'); } }); }; });
  const t0 = Date.now(); await choose(a, 'add'); await k.sleep(+ms);
  if (!b) { b = await s.ctx.newPage(); await k.go(s, '', b); } else await b.bringToFront();
  k.log(V, process.env.EARLY ? '(B open before)' : '(B opened in the middle)', 'B is up at', Date.now() - t0, '| B says:', (await say(b)).slice(0, 60).replace(/\n/g, ' '));
  await k.press(b, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.press(b, /^Journal/, { optional: true, ms: 1500, quiet: true });
  const opt = (await k.names(b)).find((x) => /^Entry options/.test(x)); const title = opt.replace(/^Entry options:?\s*/, '');
  await k.press(b, opt, { exact: true, quiet: true }); await k.press(b, 'Edit', { exact: true, quiet: true }); await k.sleep(700); k.log('   B at', Date.now() - t0, 'has open:', title);
  await result(a).catch(async (e) => { k.log('A no result', e.message.slice(0, 80), '| A SAYS:', (await say(a)).slice(0,300).replace(/\n/g,' '), '| TOASTS:', JSON.stringify(await a.evaluate(() => window.__toasts || []))); }); k.log('   A done at', Date.now() - t0, br(await L.all(a))); await a.bringToFront();
  await a.locator('.merge-result button', { hasText: /^Done$/ }).last().click({ timeout: 8000 }); await k.sleep(1500);
  const opts = async () => (await k.names(a)).filter((x) => /^Entry options/.test(x)).length;
  if (await opts() < 5) { await k.press(a, 'Done', { exact: true, optional: true, ms: 1200, quiet: true }); await k.sleep(500); }
  if (await opts() < 5) { await k.press(a, 'Yours', { optional: true, ms: 1500, quiet: true }); await k.sleep(500); }
  if (await opts() < 5) { await k.press(a, /^Journal/, { optional: true, ms: 1500, quiet: true }); await k.sleep(700); }
  if (await opts() < 5) { await k.press(a, /^Back/, { optional: true, ms: 1500, quiet: true }); await k.sleep(700); }
  const row = a.getByRole('button', { name: 'Entry options: ' + title, exact: true }).first(); await row.scrollIntoViewIfNeeded({ timeout: 5000 }); await row.click(); await k.press(a, 'Edit', { exact: true, quiet: true }); await k.sleep(600);
  await A.area(a, 0).focus(); await a.keyboard.press('Control+End'); await a.keyboard.type(' ' + W, { delay: 12 }); await k.sleep(500); await k.press(a, 'Done', { exact: true, quiet: true }); await k.sleep(2500);
  k.log('   written in A; on the disk:', has(await L.all(a), W), '| A says', JSON.stringify((await say(a)).slice(0, 60)));
  await b.bringToFront(); await k.sleep(400); k.log('   B says:', (await say(b)).slice(0, 110).replace(/\n/g, ' '));
  if (process.env.HIDE) { await a.bringToFront(); await k.sleep(500); await a.reload(); await k.up(a); await k.sleep(3000); const l = await L.all(a); k.log('   A loaded again:', br(l), '| WORDS ADDED IN A ON THE DISK:', has(l, W)); }
  await b.bringToFront(); await b.reload(); await k.up(b); await k.sleep(3000); const l = await L.all(b);
  k.log('   B loaded again:', br(l), '| WORDS ADDED IN A ON THE DISK:', has(l, W), '| entry now:', JSON.stringify(((l['vot-journal'].list || []).find((e) => e.title === title) || { blocks: [] }).blocks.map((x) => (x.text || x.type).slice(-34)).slice(0, 2)));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
