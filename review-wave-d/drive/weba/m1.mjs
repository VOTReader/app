/* a link into the web when the app was last left standing in the web */
import { reader, check, note, done, sleep, openWeb, goReal } from './w.mjs';
const look = (r) => r.page.evaluate(() => ({ web: !!document.querySelector('.sw-root'), card: (document.querySelector('.sw-panel-title') || {}).textContent || null, left: (document.querySelector('.sw-left-off') || {}).textContent || null, page: document.title, url: location.search }));
const link = async (r, p, wait = 9000) => { await r.page.goto('/index.html' + p, { waitUntil: 'load' }); await r.up(); const t = Date.now(); let s; for (;;) { s = await look(r); if (s.card || Date.now() - t > wait) return { ...s, ms: Date.now() - t }; await sleep(200); } };
for (const a of process.argv.slice(2)) { const [engine, build] = a.split(':'); const set = { swGuideSeen: true, swTurnSeen: true };
  let r = await reader({ engine, build, settings: set }); // 1: left in the web, nothing chosen
  await openWeb(r); await sleep(600); let s = await link(r, '?p=bible:john:3:16&web=verse'); check(s.card === 'John 3:16', a + ' 1 left in the web, then a link to John 3:16', s); await r.close();
  r = await reader({ engine, build, settings: set }); // 2: link A, then link B
  s = await link(r, '?p=bible:luke:2:10&web=verse'); check(s.card === 'Luke 2:10', a + ' 2 link A', s); await sleep(800); s = await link(r, '?p=bible:john:3:16&web=verse'); check(s.card === 'John 3:16', a + ' 2 then link B', s); await r.shot('weba-link-b'); s = await link(r, '?p=bible:genesis:1:1&web=verse'); check(s.card === 'Genesis 1:1', a + ' 2 then link C', s); await r.close();
  r = await reader({ engine, build, settings: set }); // 3: on Home, then a link; Back home; a link again
  await r.go('', 800); s = await link(r, '?p=bible:john:3:16&web=verse'); check(s.card === 'John 3:16', a + ' 3 last on Home, then a link', s); await r.close(); }
await done();
