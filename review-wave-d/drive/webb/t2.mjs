// Back pressed while the web is still loading (CPU ×4): from Home, by a link; and the web opened again after
import { reader, check, note, done, sleep, card, line, cardUp, webUp, goTo } from './kit.mjs';
const [, , build = 'd', rate = '4'] = process.argv;
for (const way of ['home', 'link', 'verse']) {
  const r = await reader({ engine: 'chromium', build });
  const cdp = await r.ctx.newCDPSession(r.page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +rate });
  if (way === 'link') r.page.goto('/index.html?p=bible:john:3:16&web=verses:3', { waitUntil: 'commit' }).catch(() => {});
  else if (way === 'home') { await r.go('', 200); await r.press(/^(The )?Scripture Web/, { after: 0, wait: 40000 }); }
  else { await r.go('?p=bible:john:3:16', 600); await r.page.evaluate(() => window.__openScriptureWeb({ verse: { bookId: 'john', chapter: 3, verse: 16, verseEnd: 18 } })); }
  await r.page.waitForFunction(() => document.querySelector('.sw-loading'), null, { timeout: 40000, polling: 50 }).catch(() => note(way, 'never saw it loading'));
  const names = await r.page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 40)).slice(0, 6));
  const p = await r.press(/^(Back|Go back)/, { soft: true, wait: 1500, after: 0 }); await sleep(2500);
  note(way, 'loading; buttons', names, '| pressed', p, '→', await r.page.title(), await r.page.evaluate(() => location.search), line(await card(r)));
  await r.shot('webb-t2-' + way);
  for (let i = 0; i < 4 && (await card(r)).screen === 'web'; i++) { await r.press(/^(Back|Go back)$/, { soft: true, wait: 800, after: 1800 }); note(way, '  Back →', line(await card(r)), await r.page.title()); }
  await r.page.evaluate(() => window.__openScriptureWeb({ verse: { bookId: 'romans', chapter: 5, verse: 8 } })); await webUp(r, 200); await cardUp(r, 500); note(way, 'opened again at Romans 5:8 →', line(await card(r)));
  await r.press('Back', { within: '.sw-topbar', after: 1500 }); await r.press('Back', { within: '.sw-topbar', soft: true, wait: 800, after: 2000 }); note(way, 'out →', await r.page.title());
  if (r.errors.length) note('errors', r.errors.slice(0, 3));
  await r.close();
}
await done();
