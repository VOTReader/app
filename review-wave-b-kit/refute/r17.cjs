// claim 8: what can be written between a restore and its Undo? (1) one tab: is anything behind the sheet to be reached? (2) a second tab opened after the restore: its own sheet; (3) a tab opened before it: its draft comes in at the reload, then Undo. env V
const { k, L, A, pick, result, fs, DORA, br, sheet, say, choose, profile, records, undoNow, has } = require('./base.cjs');
const V = process.env.V || 'walk', W = 'WORDS FROM TAB B';
const hit = (p, x, y) => p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.tagName + '.' + String(e.className).slice(0, 60) + ' in sheet: ' + !!e.closest('#merge-result-sheet, .merge-result')) : 'nothing'; }, [x, y]);
(async () => {
  const dir = profile('r17', V);
  const s = await k.open({ version: V, dir }); const a = s.page; await k.go(s); await k.sleep(600);
  const early = await s.ctx.newPage(); await k.go(s, '', early); await k.press(early, 'Yours', { quiet: true }); await k.press(early, /^Journal/, { quiet: true }); await k.press(early, /^New entry/, { quiet: true }); await k.sleep(300); await a.bringToFront(); await k.sleep(3000);
  await A.yourData(a); await pick(a, DORA); await choose(a, 'replace'); await result(a); k.log(V, 'restored', br(await L.all(a)));
  k.log('   the tab bar with the sheet up:', await hit(a, 40, 820), '| the page:', await hit(a, 200, 60), '| page behind inert/hidden:', await a.evaluate(() => [...document.querySelectorAll('#root, .tab-bar, .screen-scroll')].map((e) => e.className + ' inert ' + (e.inert || !!e.closest('[inert]')) + ' aria-hidden ' + (e.getAttribute('aria-hidden') || !!e.closest('[aria-hidden=true]'))).join(' ; ').slice(0, 300)));
  const late = await s.ctx.newPage(); await k.go(s, '', late); await k.sleep(1500); k.log('   a tab opened now: sheet', (await sheet(late)).slice(0, 60)); await late.close();
  await early.bringToFront(); await A.area(early, 0).focus(); await early.keyboard.type(W, { delay: 15 }); await k.sleep(2500); k.log('   the earlier tab says', (await say(early)).slice(0, 60), '; on disk', has(await L.all(early), W)); await early.reload(); await k.up(early); await k.sleep(2500);
  const l = await L.all(early); k.log('   loaded again:', br(l), 'its words there', has(l, W), '| its sheet', (await sheet(early)).slice(0, 60)); await undoNow(early); const u = await L.all(early); k.log('   UNDONE there:', br(u), 'its words there', has(u, W)); await early.reload(); await k.up(early); await k.sleep(2000); k.log('   loaded once more: words', has(await L.all(early), W));
  await s.close(); fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => { console.error('FAILED', e.message.slice(0, 600)); process.exit(1); });
