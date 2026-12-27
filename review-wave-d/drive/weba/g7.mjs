/* a link into the web with KJV chosen: whose words are on the card? */
import { reader, note, done, sleep, webUp, slid } from './w.mjs';
const T = (r) => r.page.evaluate(() => ({ card: ((document.querySelector('.sw-panel .sw-verse-text') || {}).textContent || '').slice(0, 74), row: ((document.querySelector('.sw-panel .sw-vr-quote, .sw-panel .sw-vr-text') || {}).textContent || '').slice(0, 60), kjv: !!window.BIBLE_KJV }));
for (const a of process.argv.slice(2)) { const [engine, build, sw] = a.split(':');
  const r = await reader({ engine, build, sw: sw ? 'allow' : 'block', settings: { swGuideSeen: true, swTurnSeen: true, translation: 'kjv' } });
  if (sw) { await r.go('', 1000); await r.page.waitForFunction(() => !!window.BIBLE_KJV, null, { timeout: 30000 }); await sleep(9000); }
  for (let i = 0; i < 3; i++) { await r.page.goto('about:blank'); await r.page.goto('/index.html?p=bible:luke:2:10&web=verse', { waitUntil: 'load' }); await webUp(r, 300); await r.page.waitForSelector('.sw-panel .sw-verse-text', { timeout: 20000 }); await slid(r); await sleep(2500); note(a, await T(r)); }
  await r.close(); }
await done();
