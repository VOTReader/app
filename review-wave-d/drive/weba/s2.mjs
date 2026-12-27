/* taps made too early: the graph takes 4 s to come, the processor is slowed */
import { reader, note, done, sleep, state, toGlass, KEEP, slid } from './w.mjs';
for (const a of process.argv.slice(2)) {
  const [engine, build] = a.split(':');
  for (const early of ['line', 'goto', 'filters', 'list', 'plus', 'back']) {
    const r = await reader({ engine, build, w: 390, h: 780, settings: { swGuideSeen: true, swTurnSeen: true }, init: KEEP }); await r.page.route(/scripture-web-data/, async (x) => { await sleep(3500); await x.continue().catch(() => {}); });
    await r.go('', 900); if (engine === 'chromium') { const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }
    await r.press(/^(The )?Scripture Web/, { after: 0, quiet: true }); await r.page.waitForSelector('.sw-root', { timeout: 30000 }); await sleep(900);
    const seen = await r.page.evaluate(() => ({ load: (document.querySelector('.sw-loading') || {}).textContent, names: [...document.querySelectorAll('.sw-root button')].filter((b) => b.getBoundingClientRect().width).map((b) => (b.getAttribute('aria-label') || b.textContent).trim() + (b.disabled ? ' (off)' : '')) }));
    if (early === 'line') { note(a, 'while it loads:', seen); if (engine === 'chromium') await r.shot('weba-loading'); }
    const tapAt = async (x, y) => { const p = await toGlass(r, x, y); await r.page.touchscreen.tap(p.x, p.y); };
    let done2 = '';
    if (early === 'line') await tapAt(200, 300); else if (early === 'goto') { done2 = await r.press(/^Go to a book/, { after: 300, soft: true, wait: 900, quiet: true }); await r.page.keyboard.type('John 3:16'); await sleep(300); note('   the box while loading:', await r.page.evaluate(() => ({ box: !!document.querySelector('.sw-goto'), typed: (document.querySelector('.sw-goto-input') || {}).value, rows: [...document.querySelectorAll('.sw-goto-row')].map((e) => e.textContent.slice(0, 50)) }))); await r.page.keyboard.press('Enter'); } else if (early === 'filters') done2 = await r.press(/^Filters/, { after: 300, soft: true, wait: 900, quiet: true }); else if (early === 'list') done2 = await r.press(/^List$/, { after: 300, soft: true, wait: 900, quiet: true }); else if (early === 'plus') done2 = await r.press(/^Zoom in/, { after: 300, soft: true, wait: 900, quiet: true }); else done2 = await r.press(/^Back$/, { after: 600, soft: true, wait: 900, quiet: true });
    const s0 = await state(r); if (early !== 'back') { await r.page.waitForFunction(() => !document.querySelector('.sw-loading'), null, { timeout: 60000 }); await sleep(1800); await slid(r, 8000); }
    const s1 = await state(r); note(a, 'early', early, 'pressed', done2, '| then:', { sheet: s0.sheet, list: s0.list, goto: s0.goto, title: s0.title }, '| loaded:', { sheet: s1.sheet, list: s1.list, goto: s1.goto, title: s1.title, live: s1.live, on: !!s1.cls }, r.errors.slice(0, 2)); await r.close();
  }
}
await done();
